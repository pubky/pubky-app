import type {
  TFetchStreamFromNexusParams,
  TFetchUserStreamChunkParams,
  TGetOrFetchUsersParams,
  TMissingUsersParams,
  TUserStreamChunkResponse,
} from '@/application/stream/users/users.types';
import { NEXUS_USER_STREAM_MAX_LIMIT, NEXUS_USERS_PER_PAGE } from '@/config/nexus';
import { Logger } from '@/libs/logger/logger';
import type { Pubky } from '@/models/models.types';
import { buildUserCompositeId, USER_STREAM_ID_DELIMITER } from '@/models/stream/user/userStream.helper';
import type { UserStreamId } from '@/models/stream/user/userStream.types';
import { LocalStreamUsersService } from '@/services/local/stream/users/users';
import type { TCacheUserStreamParams } from '@/services/local/stream/users/users.types';
import { LocalTagCacheService } from '@/services/local/tag/tag-cache';
import { LocalUserService } from '@/services/local/user/user';
import { UserStreamReach } from '@/services/nexus/nexus.types';
import { NexusUserStreamService } from '@/services/nexus/stream/users/userStream';

const FOLLOW_GRAPH_REACHES = new Set<string>([
  UserStreamReach.FOLLOWERS,
  UserStreamReach.FOLLOWING,
  UserStreamReach.FRIENDS,
]);

/**
 * Internal type for fetchStreamFromNexus parameters
 * Extends the internal fetch params type with optional cached stream data
 */

/**
 * User Stream Application
 *
 * Manages user stream data flow between Nexus API and local cache.
 * Handles followers, following, friends, and other user stream types with cache-first strategy.
 */
export class UserStreamApplication {
  private constructor() {}

  /**
   * Get or fetch a slice of a user stream (followers, following, friends, etc.)
   * Uses cache-first strategy with fallback to Nexus API
   *
   * @param streamId - User stream identifier (e.g., 'user123:followers', 'influencers:today:all')
   * @param skip - Number of users to skip (for pagination)
   * @param limit - Number of users to return
   * @param viewerId - The current authenticated user (for relationship data)
   * @returns Next page of user IDs, cache miss IDs, and pagination offset
   */
  static async getOrFetchStreamSlice({
    streamId,
    skip,
    limit,
    viewerId,
    isCurrent,
    allowPartialCache,
  }: TFetchUserStreamChunkParams): Promise<TUserStreamChunkResponse> {
    // Try cache first
    const cachedStream = await LocalStreamUsersService.findById(streamId);
    if (cachedStream) {
      const nextPageIds = this.getStreamFromCache({ skip, limit, cachedStream, allowPartial: allowPartialCache });
      if (nextPageIds) {
        // Cache hit - return undefined skip to signal cache source
        return {
          nextPageIds,
          cacheMissUserIds: await this.getNotPersistedUsersInCache(nextPageIds, viewerId),
          skip: undefined,
          isExhausted: false,
        };
      }
    }

    // Cache miss - fetch from Nexus
    return await this.fetchStreamFromNexus({
      streamId,
      skip,
      limit,
      viewerId,
      cachedStream,
      isCurrent,
      replaceCache: skip === 0 && this.isFollowGraphStream(streamId),
    });
  }

  /**
   * Refresh a user stream slice from Nexus and persist it locally.
   *
   * Unlike `getOrFetchStreamSlice`, this always hits the network. It still reads the cached
   * stream first so that non-initial pages can be merged/deduped against existing entries
   * (and so that `skip === 0` can replace the cache atomically).
   *
   * Use this when the caller intentionally needs fresh candidates instead of the
   * cache-first `getOrFetchStreamSlice` behavior.
   */
  static async refreshStreamSlice({
    streamId,
    skip,
    limit,
    viewerId,
    isCurrent,
  }: TFetchUserStreamChunkParams): Promise<TUserStreamChunkResponse> {
    const cachedStream = await LocalStreamUsersService.findById(streamId);

    return await this.fetchStreamFromNexus({
      streamId,
      skip,
      limit,
      viewerId,
      isCurrent,
      cachedStream,
      replaceCache: skip === 0,
    });
  }

  /**
   * Fetch missing user details from Nexus
   * Called in background to populate cache with full user data
   *
   * @param cacheMissUserIds - Array of user IDs that need to be fetched
   * @param viewerId - Optional viewer ID for relationship data
   */
  static async fetchMissingUsersFromNexus({
    cacheMissUserIds,
    viewerId,
    isCurrent,
    force,
  }: TMissingUsersParams): Promise<void> {
    if (cacheMissUserIds.length === 0) {
      return;
    }

    try {
      if (isCurrent && !isCurrent()) return;
      const fetchStartedAt = Date.now();
      const revisions = await LocalTagCacheService.captureRevisions('user', cacheMissUserIds);
      const userBatch = await NexusUserStreamService.fetchByIds({
        user_ids: cacheMissUserIds,
        force,
        viewer_id: viewerId,
      });
      await LocalStreamUsersService.persistUsers(userBatch, { revisions, isCurrent, viewerId, fetchStartedAt });
    } catch (error) {
      Logger.warn('Failed to fetch missing users from Nexus:', { error });
    }
  }

  /**
   * Fetches user IDs from Nexus API and persists stream to cache
   * Returns IDs and identifies which users need full details fetched
   *
   * @private
   */
  private static async fetchStreamFromNexus({
    streamId,
    skip = 0,
    limit = NEXUS_USERS_PER_PAGE,
    viewerId,
    isCurrent,
    cachedStream,
    replaceCache = false,
  }: TFetchStreamFromNexusParams): Promise<TUserStreamChunkResponse> {
    // Fetch user IDs from Nexus. A `limit` above the Nexus cap still sizes the cache read above;
    // the request itself is clamped, and a page is exhausted against what was actually asked for.
    const pageLimit = Math.min(limit, NEXUS_USER_STREAM_MAX_LIMIT);
    const rawUserIds = await NexusUserStreamService.fetch({
      streamId,
      params: { skip, limit: pageLimit, viewer_id: viewerId },
    });

    if (isCurrent && !isCurrent())
      return { nextPageIds: [], cacheMissUserIds: [], skip: undefined, isExhausted: false };
    const isExhausted = rawUserIds.length < pageLimit;

    // For the viewer's own following list on page-1 replace, drop IDs with an explicit local
    // `following === false` row so a lagging Nexus response before indexing cannot refill
    // Dexie back up to page size and stick as a cache hit on later mounts.
    let userIds = rawUserIds;
    if (
      replaceCache &&
      viewerId &&
      streamId === buildUserCompositeId({ userId: viewerId, reach: UserStreamReach.FOLLOWING }) &&
      rawUserIds.length > 0
    ) {
      const relationships = await LocalUserService.readBulkRelationships({ userIds: rawUserIds });
      if (isCurrent && !isCurrent())
        return { nextPageIds: [], cacheMissUserIds: [], skip: undefined, isExhausted: false };
      userIds = rawUserIds.filter((id) => relationships.get(id)?.following !== false);
    }

    // Handle empty response
    if (userIds.length === 0) {
      if (replaceCache) {
        await LocalStreamUsersService.upsert({ streamId, stream: [] });
      }
      return { nextPageIds: [], cacheMissUserIds: [], skip: undefined, isExhausted };
    }

    // Upsert stream (append to existing or create new)
    let stream = userIds;
    if (cachedStream && !replaceCache) {
      // Filter out duplicates before appending
      const newUserIds = userIds.filter((id) => !cachedStream.stream.includes(id));
      stream = [...cachedStream.stream, ...newUserIds];
    }
    await LocalStreamUsersService.upsert({ streamId, stream });

    // Identify users missing from cache that need full details fetched
    const cacheMissUserIds = await this.getNotPersistedUsersInCache(userIds, viewerId);

    // Calculate next skip value for pagination
    const nextSkip = skip + rawUserIds.length;

    return { nextPageIds: userIds, cacheMissUserIds, skip: nextSkip, isExhausted };
  }

  /**
   * Get user stream slice from cache
   * Returns null if cache doesn't have sufficient data
   *
   * @private
   */
  private static getStreamFromCache({
    skip = 0,
    limit,
    cachedStream,
    allowPartial = false,
  }: TCacheUserStreamParams): Pubky[] | null {
    // Check if cache has enough data for the requested range
    const endIndex = skip + limit;
    if (cachedStream.stream.length >= endIndex) {
      return cachedStream.stream.slice(skip, endIndex);
    }

    if (allowPartial && cachedStream.stream.length > skip) {
      return cachedStream.stream.slice(skip);
    }

    // Not enough data in cache
    return null;
  }

  /**
   * Ensures user details are available in cache for the given IDs.
   * Checks which users are missing from IndexedDB and fetches them from Nexus.
   *
   * @param userIds - Array of user IDs to ensure are cached
   * @param viewerId - Optional viewer ID for relationship data
   */
  static async getOrFetchUsers({ userIds, viewerId, isCurrent }: TGetOrFetchUsersParams): Promise<void> {
    if (userIds.length === 0) return;

    const cacheMissUserIds = await this.getNotPersistedUsersInCache(userIds, viewerId);
    if (cacheMissUserIds.length === 0) return;

    await this.fetchMissingUsersFromNexus({ cacheMissUserIds, viewerId, isCurrent });
  }

  /**
   * Read the cached user IDs of a stream from local database only (no network).
   * Returns `null` when the stream has never been cached so callers can distinguish
   * an uncached stream from an explicitly empty one.
   *
   * @param streamId - User stream identifier (e.g., 'user123:following')
   */
  static async getCachedStream(streamId: UserStreamId): Promise<Pubky[] | null> {
    const cached = await LocalStreamUsersService.findById(streamId);
    return cached?.stream ?? null;
  }

  /**
   * Read the cached user IDs of a stream from local database only (no network).
   * Resolves to an empty array when the stream has never been cached.
   *
   * @param streamId - User stream identifier (e.g., 'user123:following')
   */
  static async getStreamUserIds(streamId: UserStreamId): Promise<Pubky[]> {
    return (await this.getCachedStream(streamId)) ?? [];
  }

  private static isFollowGraphStream(streamId: UserStreamId): boolean {
    const parts = streamId.split(USER_STREAM_ID_DELIMITER);
    if (parts.length === 2) return FOLLOW_GRAPH_REACHES.has(parts[1]);
    if (parts.length === 3) return FOLLOW_GRAPH_REACHES.has(parts[0]);
    return false;
  }

  /**
   * Find which users are not yet persisted in cache
   * Used to identify missing user data that needs to be fetched
   *
   * @private
   */
  private static async getNotPersistedUsersInCache(userIds: Pubky[], viewerId?: Pubky): Promise<Pubky[]> {
    return await LocalStreamUsersService.getNotPersistedUsersInCache(userIds, viewerId);
  }
}
