import type { CapabilityId } from '@/libs/indexer/social';
import type { PostStreamId } from '@/models/stream/post/postStream.types';

export interface UseStreamPaginationOptions {
  /**
   * Stream ID to fetch posts from. `undefined` makes the hook inert: it never
   * loads, reports an empty settled result (`hasMore: false`, `loading: false`)
   * and no-ops its actions. Lets a consumer that is only sometimes mounted for
   * real (e.g. a picker that paginates while open) keep the hook call
   * unconditional without paginating the stream while it is closed.
   */
  streamId: PostStreamId | undefined;
  /**
   * Optional limit for posts per page (defaults to NEXUS_POSTS_PER_PAGE)
   */
  limit?: number;
  /**
   * Whether to reset state when streamId changes
   */
  resetOnStreamChange?: boolean;
  /**
   * Keep the cached stream row on the initial load instead of letting
   * `prepareStreamForInitialLoad` drop it (invalidated, or a head without details), or
   * revalidate it when aged.
   *
   * A feed's own first load may reset its cache: that surface renders from the
   * pagination result, so the refetched page replaces what was dropped. A consumer that
   * paginates a stream *another* surface owns and renders from a local-first read of the
   * shared row must not: the reset deletes the row before the replacement page arrives,
   * so an unavailable Nexus turns cached rows into an empty surface. With this flag the
   * initial load is additive — it resumes from the cached tail and only writes pages on
   * top of the rows already there.
   *
   * Defaults to false.
   */
  preserveCachedStream?: boolean;
  /**
   * Optional callback invoked when a stream slice fetch fails. Fires after
   * the internal `error` state is set but before the `loading` / `loadingMore`
   * flags clear. Intended for surface-level UX (e.g. firing a toast in the
   * caller component) without forcing every consumer to subscribe to the
   * `error` field via `useEffect`.
   *
   * Defaults to a no-op, so existing callers are unaffected.
   *
   * @param error  The original thrown value from `getOrFetchStreamSlice`
   *               (not coerced to `Error` — may be an `AppError` or unknown).
   */
  onError?: (error: unknown) => void;
}

export interface OptimisticPostRemoval {
  commit: () => void;
  rollback: () => void;
}

export interface UseStreamPaginationResult {
  /**
   * Array of post IDs in the current stream
   */
  postIds: string[];
  /**
   * Whether the initial load is in progress
   */
  loading: boolean;
  /**
   * Whether loading more posts (pagination)
   */
  loadingMore: boolean;
  /**
   * Error message if fetch failed
   */
  error: string | null;
  /**
   * The feature the local index cannot offer for this stream, when that is why it has nothing; never an error
   */
  unavailable: CapabilityId | null;
  /**
   * Whether there are more posts to load
   */
  hasMore: boolean;
  /**
   * Function to trigger loading more posts
   */
  loadMore: () => Promise<void>;
  /**
   * Function to manually trigger a refresh
   */
  refresh: () => Promise<void>;
  /**
   * Asks again below the last post after the stream said it ended, without a loading state: for a source whose end can
   * move, such as a local index still reading the network. A no-op while a load runs.
   */
  resume: () => Promise<void>;
  /**
   * Takes in posts the source holds now that sort inside what the feed shows, in place, and below its last post once the
   * stream ended: for a source that keeps bringing posts, such as a local index. Newer posts are left to the new-posts
   * head.
   */
  follow: () => Promise<void>;
  /**
   * Function to add post(s) to the timeline, sorted by timestamp
   * @param postIds - A single post ID or array of post IDs to add
   */
  prependPosts: (postIds: string | string[]) => Promise<void>;
  /**
   * Function to show membership-ordered posts at the top without timestamp sorting.
   * Used by bookmarks and single-collection optimistic inserts where membership
   * order differs from post creation time.
   *
   * This does not affect pagination cursors.
   *
   * @param postIds - A single post ID or array of post IDs to add
   */
  prependOptimisticPosts: (postIds: string | string[]) => void;
  /**
   * Function to permanently remove post(s) from the timeline.
   * @param postIds - A single post ID or array of post IDs to remove
   */
  removePosts: (postIds: string | string[]) => void;
  /**
   * Function to hide post(s) immediately while persistence is pending.
   * The returned transaction must be committed or rolled back.
   */
  removePostsOptimistically: (postIds: string | string[]) => OptimisticPostRemoval;
}
