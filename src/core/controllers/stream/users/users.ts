import { UserStreamApplication } from '@/application/stream/users/users';
import type {
  TGetOrFetchUsersParams,
  TReadUserStreamChunkParams,
  TReadUserStreamChunkResponse,
} from '@/application/stream/users/users.types';
import { NEXUS_USERS_PER_PAGE } from '@/config/nexus';
import { captureViewerSession } from '@/controllers/tag/tag-cache.utils';
import type { Pubky } from '@/models/models.types';
import type { UserStreamId } from '@/models/stream/user/userStream.types';
import { useAuthStore } from '@/stores/auth/auth.store';

/**
 * Stream User Controller
 *
 * Handles user stream requests from the UI layer.
 * Coordinates between application layer and manages background data fetching.
 * Supports followers, following, friends, and other user stream types.
 */
export class StreamUserController {
  private constructor() {}

  /**
   * Get or fetch a slice of a user stream (followers, following, friends, etc.)
   *
   * @param streamId - Composite user stream identifier (userId:reach) e.g., 'user123:followers'
   * @param skip - Number of users to skip (for pagination)
   * @param limit - Number of users to return
   * @returns Next page of user IDs and pagination offset
   */
  static async getOrFetchStreamSlice({
    streamId,
    limit = NEXUS_USERS_PER_PAGE,
    skip,
    allowPartialCache,
  }: TReadUserStreamChunkParams): Promise<TReadUserStreamChunkResponse> {
    // selectCurrentUserPubky() throws an error when user is not authenticated;
    // access currentUserPubky directly to get null instead (unauthenticated users can view profile followers/following)
    const viewerId = useAuthStore.getState().currentUserPubky;
    const isCurrent = captureViewerSession();

    const {
      nextPageIds,
      cacheMissUserIds,
      skip: nextSkip,
      isExhausted,
    } = await UserStreamApplication.getOrFetchStreamSlice({
      streamId,
      skip,
      limit,
      viewerId: viewerId ?? undefined,
      isCurrent,
      ...(allowPartialCache !== undefined && { allowPartialCache }),
    });

    // Background fetch for missing users (non-blocking)
    if (cacheMissUserIds.length > 0) {
      // TODO: When TTL is implemented, we can return to void
      await UserStreamApplication.fetchMissingUsersFromNexus({
        cacheMissUserIds,
        viewerId: viewerId ?? undefined,
        isCurrent,
      });
    }

    return { nextPageIds, skip: nextSkip, isExhausted };
  }

  /**
   * Refresh a slice of a user stream from Nexus and update the local cache.
   *
   * Always hits the network; the application layer still reads the cached stream so
   * non-initial pages are merged/deduped with existing entries. Missing user details
   * are hydrated as a follow-up, mirroring `getOrFetchStreamSlice`.
   *
   * Named `refresh*` rather than `fetch*` because the implementation consults local
   * cache as a merge source — `fetch*` is reserved for network-only paths per
   * `AGENTS.md`.
   */
  static async refreshStreamSlice({
    streamId,
    limit = NEXUS_USERS_PER_PAGE,
    skip,
  }: TReadUserStreamChunkParams): Promise<TReadUserStreamChunkResponse> {
    const viewerId = useAuthStore.getState().currentUserPubky;
    const isCurrent = captureViewerSession();

    const {
      nextPageIds,
      cacheMissUserIds,
      skip: nextSkip,
      isExhausted,
    } = await UserStreamApplication.refreshStreamSlice({
      streamId,
      skip,
      limit,
      viewerId: viewerId ?? undefined,
      isCurrent,
    });

    if (cacheMissUserIds.length > 0) {
      await UserStreamApplication.fetchMissingUsersFromNexus({
        cacheMissUserIds,
        viewerId: viewerId ?? undefined,
        isCurrent,
      });
    }

    return { nextPageIds, skip: nextSkip, isExhausted };
  }

  /**
   * Ensures user details are cached for the given IDs.
   * Checks local cache and fetches any missing users from Nexus.
   *
   * @param userIds - Array of user IDs to ensure are cached
   */
  static async getOrFetchUsers({ userIds }: Pick<TGetOrFetchUsersParams, 'userIds'>): Promise<void> {
    const viewerId = useAuthStore.getState().currentUserPubky;
    const isCurrent = captureViewerSession();

    await UserStreamApplication.getOrFetchUsers({
      userIds,
      viewerId: viewerId ?? undefined,
      isCurrent,
    });
  }

  /**
   * Read the cached user IDs of a stream (local only, never hits the network).
   * Resolves to `null` when the stream has never been cached so callers can
   * distinguish a missing row from an explicitly cached empty stream.
   *
   * @param streamId - User stream identifier (e.g., 'user123:following')
   */
  static async getCachedStream(streamId: UserStreamId): Promise<Pubky[] | null> {
    return await UserStreamApplication.getCachedStream(streamId);
  }

  /**
   * Read the cached user IDs of a stream (local only, never hits the network).
   * Suited to `useLiveQuery` so consumers react to local follow/unfollow writes.
   *
   * @param streamId - User stream identifier (e.g., 'user123:following')
   * @returns Cached user IDs, empty when the stream was never cached
   */
  static async getStreamUserIds(streamId: UserStreamId): Promise<Pubky[]> {
    return await UserStreamApplication.getStreamUserIds(streamId);
  }
}
