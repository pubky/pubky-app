import type { Query } from '@tanstack/react-query';
import { NEXUS_USERS_BY_IDS_MAX_IDS } from '@/config/nexus';
import { ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import type { Pubky } from '@/models/models.types';
import { UserNormalizer } from '@/pipes/user/user.normalizer';
import { createInFlightByIdsQuery } from '@/services/nexus/nexus.by-ids';
import { nexusQueryClient } from '@/services/nexus/nexus.query-client';
import type { NexusUser, NexusUserIdsStream, NexusUserWire } from '@/services/nexus/nexus.types';
import {
  buildNexusQueryKey,
  getNexusResponseStartedAt,
  mapNexusResponse,
  markNexusResponseStartedAt,
  queryNexus,
} from '@/services/nexus/nexus.utils';
import { userStreamApi } from '@/services/nexus/stream/users/userStream.api';
import {
  type TFetchUserStreamParams,
  type TInvalidateFollowStreamsParams,
  type TUserStreamBase,
  type TUserStreamInfluencersParams,
  type TUserStreamStarterPackParams,
  type TUserStreamUsersByIdsParams,
  type TUserStreamWithUserIdParams,
  USER_STREAM_PREFIX,
  UserStreamSource,
} from '@/services/nexus/stream/users/userStream.types';
import { createUserStreamParams } from '@/services/nexus/stream/users/userStream.utils';

const queryUsersByIds = createInFlightByIdsQuery<NexusUserWire>((user) => user.details.id);
const invalidatedInFlightQueries = new WeakMap<Query, Promise<unknown>>();

/**
 * Nexus User Stream Service
 *
 * Handles fetching user stream data from Nexus API.
 */
export class NexusUserStreamService {
  /**
   * Fetches user IDs from Nexus API user stream endpoint
   *
   * @param streamId - Composite stream identifier (e.g., 'user123:followers', 'influencers:today:all')
   * @param params - Pagination parameters (skip, limit)
   * @returns Array of user IDs
   */
  static async fetch({ streamId, params }: TFetchUserStreamParams): Promise<Pubky[]> {
    const { reach, apiParams } = createUserStreamParams(streamId, params);

    let url: string;

    // Type-safe dispatch - apiParams type is correctly mapped via UserStreamApiParamsMap
    switch (reach) {
      case 'followers':
      case 'following':
      case 'friends':
      case 'recommended':
        url = userStreamApi[reach](apiParams as TUserStreamWithUserIdParams);
        break;
      case 'influencers':
        url = userStreamApi.influencers(apiParams as TUserStreamInfluencersParams);
        break;
      case 'most_followed':
        url = userStreamApi.mostFollowed(apiParams as TUserStreamBase);
        break;
      case 'starter_pack':
        url = userStreamApi.starterPack(apiParams as TUserStreamStarterPackParams);
        break;
      default: {
        const exhaustiveCheck: never = reach;
        throw Err.validation(
          ValidationErrorCode.INVALID_INPUT,
          `Unsupported user stream source: ${String(exhaustiveCheck)}`,
          {
            service: ErrorService.Nexus,
            operation: 'fetch',
            context: { streamId },
          },
        );
      }
    }

    const pending = nexusQueryClient.getQueryCache().find({ queryKey: buildNexusQueryKey({ url }), exact: true });
    const force = pending !== undefined && invalidatedInFlightQueries.has(pending);

    return await queryNexus<NexusUserIdsStream>({ url, ...(force ? { force: true } : {}) });
  }

  /**
   * Marks cached Nexus follow-graph user stream queries (following, followers, and friends)
   * stale for the affected users so a subsequent read fetches fresh data instead of serving
   * a pre-mutation response from `nexusQueryClient`'s stale window.
   */
  static invalidateFollowStreams({ follower, followee }: TInvalidateFollowStreamsParams): void {
    const predicate = (query: Query) => {
      const [scope, url] = query.queryKey;
      if (scope !== 'nexus' || typeof url !== 'string') return false;

      let parsed: URL;
      try {
        parsed = new URL(url, 'http://localhost');
      } catch {
        return false;
      }

      if (!parsed.pathname.endsWith(`/${USER_STREAM_PREFIX.USER_IDS}`)) return false;

      const source = parsed.searchParams.get('source');
      const userId = parsed.searchParams.get('user_id');

      if (source === UserStreamSource.FOLLOWING) return userId === follower;
      if (source === UserStreamSource.FOLLOWERS) return userId === followee;
      if (source === UserStreamSource.FRIENDS) return userId === follower || userId === followee;
      return false;
    };

    const matchingQueries = nexusQueryClient.getQueryCache().findAll({ predicate });
    for (const query of matchingQueries) {
      query.invalidate();
      const pendingPromise = query.promise;
      if (query.state.fetchStatus === 'fetching' && pendingPromise) {
        invalidatedInFlightQueries.set(query, pendingPromise);
        void pendingPromise.then(
          () => {
            if (invalidatedInFlightQueries.get(query) === pendingPromise) {
              invalidatedInFlightQueries.delete(query);
              query.invalidate();
            }
          },
          () => {
            if (invalidatedInFlightQueries.get(query) === pendingPromise) {
              invalidatedInFlightQueries.delete(query);
            }
          },
        );
      }
    }
  }

  /**
   * Fetches full user details for the provided user IDs
   *
   * @param params - User IDs to fetch, optional viewer ID for relationship data
   * @returns Array of full user objects with details, counts, tags, and relationships, past the read boundary
   */
  static async fetchByIds({
    force,
    ...params
  }: TUserStreamUsersByIdsParams & { force?: boolean }): Promise<NexusUser[]> {
    if (params.user_ids.length === 0) {
      return [];
    }
    // Canonicalize (sorted user_ids) so identical concurrent batches share one query key and
    // coalesce in the query cache instead of racing the rate-limited by_ids endpoint (PUBKY-APP-B3).
    const sortedIds = [...params.user_ids].sort();
    const fetchSlice = async (user_ids: Pubky[]) => {
      const { url, body } = userStreamApi.usersByIds({ ...params, user_ids });
      const users = await queryUsersByIds({ url, body, force });
      return mapNexusResponse(users, (user) => UserNormalizer.fromNexus(user));
    };
    // Preserve the slice's start evidence, including when it combines overlapping batches.
    if (sortedIds.length <= NEXUS_USERS_BY_IDS_MAX_IDS) {
      return await fetchSlice(sortedIds);
    }
    // Nexus takes at most NEXUS_USERS_BY_IDS_MAX_IDS ids per request, so a longer list goes in
    // sequential slices; the merged response carries the earliest start time of its parts.
    const users: NexusUser[] = [];
    let startedAt = Infinity;
    for (let start = 0; start < sortedIds.length; start += NEXUS_USERS_BY_IDS_MAX_IDS) {
      const page = await fetchSlice(sortedIds.slice(start, start + NEXUS_USERS_BY_IDS_MAX_IDS));
      startedAt = Math.min(startedAt, getNexusResponseStartedAt(page) ?? 0);
      users.push(...page);
    }
    if (startedAt > 0 && Number.isFinite(startedAt)) {
      markNexusResponseStartedAt(users, startedAt);
    }
    return users;
  }
}
