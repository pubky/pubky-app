import type { THotGetOrFetchParams } from '@/application/hot/hot.types';
import { UserStreamApplication } from '@/application/stream/users/users';
import { Logger } from '@/libs/logger/logger';
import { buildHotTagsId } from '@/models/hot/hot.helper';
import type { Pubky } from '@/models/models.types';
import { LocalHotService } from '@/services/local/hot/hot';
import { NexusHotService } from '@/services/nexus/hot/hot';
import { type NexusHotTag, UserStreamTimeframe } from '@/services/nexus/nexus.types';

const TOP_TAGS_TO_FETCH_USERS = 3;

export class HotApplication {
  private constructor() {}

  /**
   * Get or fetch hot tags with cache-first strategy
   *
   * 1. Build stream ID from timeframe and reach parameters
   * 2. Check local cache first (skip if pagination)
   * 3. Return cached data immediately if found
   * 4. Fetch from Nexus API on cache miss
   * 5. Store fetched data in IndexedDB for future requests
   * 6. Fetch missing tagger user details in background
   *
   * @param params - Parameters for fetching hot tags (includes reach, timeframe, skip, limit)
   * @param params.viewerId - Signed-in viewer, used for tagger relationship data (not sent to the hot-tags endpoint)
   * @returns Array of hot tags
   */
  static async getOrFetch(
    { viewerId, ...params }: THotGetOrFetchParams,
    isCurrent?: () => boolean,
  ): Promise<NexusHotTag[]> {
    try {
      // Build composite ID from params: timeframe:reach
      const timeframe = params.timeframe || UserStreamTimeframe.THIS_MONTH;
      const reach = params.reach || 'all';

      const id = buildHotTagsId(timeframe, reach);

      // Skip cache for pagination
      if (params.skip && params.skip > 0) {
        Logger.debug('Fetching hot tags from Nexus (pagination)', { id, skip: params.skip });
        const tags = await NexusHotService.fetch(params);

        // Fetch missing tagger users
        await this.fetchUsersForTags(tags.slice(0, TOP_TAGS_TO_FETCH_USERS), viewerId, isCurrent);

        return isCurrent && !isCurrent() ? [] : tags;
      }

      // Check cache first
      const cached = await LocalHotService.findById(id).catch((error) => {
        Logger.warn('Could not read the hot tags cache', { id, error });
        return null;
      });
      if (isCurrent && !isCurrent()) return [];

      if (cached && cached.tags.length > 0) {
        Logger.debug('Hot tags cache hit', { id, count: cached.tags.length });

        // Apply limit if specified
        const tags = params.limit ? cached.tags.slice(0, params.limit) : cached.tags;

        // Refresh the cache in the background (fire and forget)
        void this.refresh({ viewerId, ...params }, isCurrent);

        // Fetch missing tagger users
        await this.fetchUsersForTags(tags.slice(0, TOP_TAGS_TO_FETCH_USERS), viewerId, isCurrent);

        return isCurrent && !isCurrent() ? [] : tags;
      }

      // Cache miss - fetch from Nexus without limit so the full tag set is cached.
      // This prevents cache pollution when multiple consumers with different limits
      // share the same cache entry (e.g., HotTagsCardsSection with limit=5 vs HotTagsOverview with limit=50).
      Logger.debug('Hot tags cache miss, fetching from Nexus', { id });
      const { limit, ...fetchParams } = params;
      const tags = await NexusHotService.fetch(fetchParams);

      if (tags.length > 0) {
        // Fetch and persist users first, then persist hot tags.
        // This prevents excessive rerender where liveQuery triggers before users are cached
        const taggersReady = await this.fetchUsersForTags(tags.slice(0, TOP_TAGS_TO_FETCH_USERS), viewerId, isCurrent);
        if (isCurrent && !isCurrent()) return [];
        if (taggersReady) {
          await LocalHotService.upsert(id, tags).catch((error) =>
            Logger.warn('Could not cache hot tags', { id, error }),
          );
        }
        if (isCurrent && !isCurrent()) return [];
      }

      // Apply caller's limit only on return, not on what gets cached
      return limit ? tags.slice(0, limit) : tags;
    } catch (error) {
      Logger.error('Error in HotApplication.getOrFetch:', error);
      return [];
    }
  }

  /**
   * Fetches hot tags past the cache and stores them, for a caller that knows the source has changed since the cache
   * was written; `getOrFetch` runs it in the background on a cache hit. Persists users first, then hot tags, to
   * prevent race conditions. Resolves to the fresh tags, `null` when the fetch failed or the viewer changed.
   *
   * @param params - Parameters for fetching hot tags
   * @param params.viewerId - Signed-in viewer for tagger relationship data
   */
  static async refresh(
    { viewerId, ...params }: THotGetOrFetchParams,
    isCurrent?: () => boolean,
  ): Promise<NexusHotTag[] | null> {
    const id = buildHotTagsId(params.timeframe || UserStreamTimeframe.THIS_MONTH, params.reach || 'all');
    try {
      // Strip limit so the full tag set is fetched and cached, preventing cache pollution
      // when different consumers request different limits for the same cache entry.
      const { limit, ...fetchParams } = params;

      // Fetch and persist users first, then persist hot tags
      // This prevents excessive rerender where liveQuery triggers before users are cached
      const tags = await NexusHotService.fetch(fetchParams);
      if (tags.length > 0) {
        const taggersReady = await this.fetchUsersForTags(tags.slice(0, TOP_TAGS_TO_FETCH_USERS), viewerId, isCurrent);
        if (isCurrent && !isCurrent()) return null;
        // Tags whose taggers could not load are still shown, but not cached
        if (taggersReady) {
          await LocalHotService.upsert(id, tags).catch((error) =>
            Logger.warn('Could not cache hot tags', { id, error }),
          );
        }
        if (isCurrent && !isCurrent()) return null;
      }
      return limit ? tags.slice(0, limit) : tags;
    } catch (error) {
      Logger.error('Failed to refresh hot tags', { id, error });
      return null;
    }
  }

  /**
   * Fetches missing tagger user details in background
   * Only fetches taggers for the top 3 most scored tags (used for featured cards display).
   * Tags are already sorted by score from Nexus API.
   *
   * @private
   * @param tags - Array of hot tags containing tagger IDs (sorted by score)
   * @param viewerId - Signed-in viewer so persisted relationships are viewer-relative
   */
  private static async fetchUsersForTags(tags: NexusHotTag[], viewerId?: Pubky | null, isCurrent?: () => boolean) {
    const userIds = [...new Set(tags.flatMap((tag) => tag.taggers_id))];
    if (userIds.length === 0) {
      return true;
    }

    try {
      await UserStreamApplication.getOrFetchUsers({ userIds, viewerId: viewerId ?? undefined, isCurrent });
      return true;
    } catch (error) {
      Logger.warn('Could not load profiles for hot tags', { error });
      return false;
    }
  }
}
