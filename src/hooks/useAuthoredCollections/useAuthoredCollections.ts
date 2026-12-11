'use client';

import { useState } from 'react';
import { COLLECTIONS_SECTION_PAGE_SIZE } from '@/config/collections';
import { PostController } from '@/controllers/post/post';
import { useLocalFirstQuery } from '@/hooks/useLocalFirstQuery/useLocalFirstQuery';
import { useSharedLiveQuery } from '@/hooks/useLocalFirstQuery/useSharedLiveQuery';
import { useStreamPagination } from '@/hooks/useStreamPagination/useStreamPagination';
import type { CollectionPost } from '@/models/post/collection/collectionPost.types';
import { buildAuthorCollectionsStreamId } from '@/models/stream/post/postStream.types';
import { useAuthStore } from '@/stores/auth/auth.store';

type AuthoredCollections = CollectionPost[];

type UseAuthoredCollectionsResult = {
  collections: AuthoredCollections;
  isLoading: boolean;
  /** The `localReadVersion` whose local read `collections` reflects. */
  readVersion: number;
};

export function useAuthoredCollections(enabled = true, localReadVersion = 0): UseAuthoredCollectionsResult {
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);

  const { data, isLoading } = useLocalFirstQuery<AuthoredCollections>({
    key: ['post.authoredCollections', currentUserPubky, localReadVersion],
    queryFn: () => PostController.getAuthoredCollections({ authorId: currentUserPubky! }),
    fetchFn: () => PostController.fetchAuthoredCollections({ authorId: currentUserPubky!, viewerId: currentUserPubky }),
    deps: [currentUserPubky, localReadVersion],
    enabled: enabled && !!currentUserPubky,
  });

  // A completed write can precede its live-query notification. A new version
  // forces a local read; keep the existing rows mounted while that read resolves.
  const [snapshot, setSnapshot] = useState({ viewerId: currentUserPubky, data, version: localReadVersion });
  if (snapshot.viewerId !== currentUserPubky) {
    setSnapshot({ viewerId: currentUserPubky, data: undefined, version: localReadVersion });
  } else if (data !== undefined && snapshot.data !== data) {
    // Keyed by the read's identity: the render that bumps the version still sees the
    // previous lifetime's rows, which must not be stamped with the new version.
    setSnapshot({ viewerId: currentUserPubky, data, version: localReadVersion });
  }
  const previousData = enabled && snapshot.viewerId === currentUserPubky ? snapshot.data : undefined;
  const showsPrevious = data === undefined && localReadVersion > 0;

  return {
    collections: (showsPrevious ? previousData : data) ?? [],
    isLoading,
    readVersion: showsPrevious ? snapshot.version : localReadVersion,
  };
}

/**
 * Whether one of the signed-in user's cached collections holds the post, under any of its `postUris` spellings. Every
 * caller shares one read of the items of all the user's collections and re-renders only when its own answer changes,
 * so a feed of cards costs one read and a collections change renders only the cards it adds or removes. It never
 * fetches: the collections come from the cache, filled by whatever lists them (an open save picker, the collections
 * pages).
 */
export function useIsInOwnCollection(postUris: readonly string[]): boolean {
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);

  return useSharedLiveQuery(
    currentUserPubky ? `post.ownCollectionItems:${currentUserPubky}` : null,
    async () => {
      const collections = await PostController.getAuthoredCollections({ authorId: currentUserPubky! });
      return new Set(collections?.flatMap((collection) => collection.content.items ?? []));
    },
    (items) => items !== undefined && postUris.some((uri) => items.has(uri)),
  );
}

type UseAuthoredCollectionsPaginationOptions = {
  /**
   * Whether the paginated surface is actually mounted (e.g. the save picker is
   * open). While false the hook is inert and fetches nothing.
   */
  enabled?: boolean;
  /** Called when a page fetch fails, for surface-level UX (e.g. a toast). */
  onError?: (error: unknown) => void;
};

type UseAuthoredCollectionsPaginationResult = {
  /** Whether the stream has more collections past the ones already loaded. */
  hasMore: boolean;
  /** Whether the first page is in flight (the sentinel must stay disarmed). */
  isLoading: boolean;
  isLoadingMore: boolean;
  loadMore: () => Promise<void>;
};

/**
 * Load-more driver for the signed-in user's authored-collections stream.
 *
 * There is no second source of truth here: this paginates the same
 * `<pubky>:author:collection` stream `useAuthoredCollections` reads (and the one
 * `MyCollections` paginates). Every page it fetches is persisted into that
 * shared local stream, so the live read grows and the picker renders the new
 * rows without any extra plumbing. Page size matches the collections landing
 * (`COLLECTIONS_SECTION_PAGE_SIZE`) so both surfaces page on the same offsets.
 *
 * Inert while `enabled` is false: `streamId` is undefined, so the pagination
 * hook neither loads nor reports `hasMore`. That keeps the call unconditional
 * for a consumer mounted once per post (the picker) without paginating the
 * stream for every feed row.
 */
export function useAuthoredCollectionsPagination({
  enabled = true,
  onError,
}: UseAuthoredCollectionsPaginationOptions = {}): UseAuthoredCollectionsPaginationResult {
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);
  const isEnabled = enabled && Boolean(currentUserPubky);

  const { hasMore, loading, loadingMore, loadMore } = useStreamPagination({
    streamId: isEnabled && currentUserPubky ? buildAuthorCollectionsStreamId(currentUserPubky) : undefined,
    limit: COLLECTIONS_SECTION_PAGE_SIZE,
    // The picker renders this stream from `useAuthoredCollections`'s local-first read, so
    // its own load must never drop the shared row: `prepareStreamForInitialLoad` can delete
    // it before fetching the replacement, which would blank the picker's cached collection
    // targets whenever Nexus is unavailable.
    preserveCachedStream: true,
    onError,
  });

  return {
    hasMore,
    isLoading: loading,
    isLoadingMore: loadingMore,
    loadMore,
  };
}
