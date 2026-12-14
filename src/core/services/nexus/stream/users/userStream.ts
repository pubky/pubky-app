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

/**
 * Nexus User Stream Service
 *
 * Handles fetching user stream data from Nexus API.
 */
export class NexusUserStreamService {
  /**
   * Follow-graph stream keys (`${userId}:${source}`) whose next page-1 fetch must pass
   * `force: true` to `queryNexus` so a response that was already in flight when the
   * follow/unfollow completed cannot reset `isInvalidated` and serve stale data.
   */
  private static readonly forceNextPageOne = new Set<string>();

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

    let forceKey: string | null = null;
    if (
      (params.skip ?? 0) === 0 &&
      (reach === UserStreamSource.FOLLOWING ||
        reach === UserStreamSource.FOLLOWERS ||
        reach === UserStreamSource.FRIENDS)
    ) {
      const userId = (apiParams as TUserStreamWithUserIdParams).user_id;
      const key = `${userId}:${reach}`;
      if (this.forceNextPageOne.has(key)) {
        this.forceNextPageOne.delete(key);
        forceKey = key;
      }
    }

    if (!forceKey) {
      return await queryNexus<NexusUserIdsStream>({ url });
    }

    try {
      return await queryNexus<NexusUserIdsStream>({ url, force: true });
    } catch (error) {
      this.forceNextPageOne.add(forceKey);
      throw error;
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

  /**
   * Marks cached Nexus follow-graph stream queries stale so the next read
   * revalidates instead of serving a pre-mutation response from `staleTime`.
   */
  static async invalidateFollowStreams({ follower, followee }: TInvalidateFollowStreamsParams): Promise<void> {
    this.forceNextPageOne.add(`${follower}:${UserStreamSource.FOLLOWING}`);
    this.forceNextPageOne.add(`${followee}:${UserStreamSource.FOLLOWERS}`);
    this.forceNextPageOne.add(`${follower}:${UserStreamSource.FRIENDS}`);
    this.forceNextPageOne.add(`${followee}:${UserStreamSource.FRIENDS}`);

    await nexusQueryClient.invalidateQueries({
      refetchType: 'none',
      predicate: (query) => {
        const [prefix, url] = query.queryKey;
        if (prefix !== 'nexus' || typeof url !== 'string') return false;

        let parsedUrl: URL;
        try {
          parsedUrl = new URL(url, 'http://nexus.local');
        } catch {
          return false;
        }

        if (!parsedUrl.pathname.endsWith(`/${USER_STREAM_PREFIX.USER_IDS}`)) return false;

        const source = parsedUrl.searchParams.get('source');
        const userId = parsedUrl.searchParams.get('user_id');

        if (source === UserStreamSource.FOLLOWING) return userId === follower;
        if (source === UserStreamSource.FOLLOWERS) return userId === followee;
        if (source === UserStreamSource.FRIENDS) return userId === follower || userId === followee;
        return false;
      },
    });
  }
}
