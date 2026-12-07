'use client';

import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Heading } from '@/atoms/Heading/Heading';
import { COLLECTIONS_SECTION_PAGE_SIZE, COLLECTIONS_SECTION_SKELETON_COUNT } from '@/config/collections';
import { BookmarkController } from '@/controllers/bookmark/bookmark';
import { StreamPostsController } from '@/controllers/stream/posts/posts';
import { resolveResumeAnchor } from '@/controllers/stream/posts/posts.utils';
import { Logger } from '@/libs/logger/logger';
import { isPostDeleted } from '@/libs/utils/utils';
import { parseCompositeId } from '@/models/models.utils';
import { PostStreamTypes } from '@/models/stream/post/postStream.types';
import { AvatarStack } from '@/molecules/AvatarStack/AvatarStack';
import { AvatarStackSkeleton } from '@/molecules/AvatarStack/AvatarStack.skeleton';
import { toast } from '@/molecules/Toaster/toast';
import { CollectionCard } from '@/organisms/Collections/CollectionCard/CollectionCard';
import { CollectionCardSkeleton } from '@/organisms/Collections/CollectionCard/CollectionCard.skeleton';
import { uniqueAuthors } from '@/organisms/Collections/collections.utils';
import { useAuthStore } from '@/stores/auth/auth.store';

const COLLECTION_KIND_STRING = 'collection';

interface SeedCursor {
  lastPostId: string | undefined;
  streamTail: number;
}

const EMPTY_CURSOR: SeedCursor = { lastPostId: undefined, streamTail: 0 };
const EMPTY_IDS: string[] = [];

/**
 * FollowedCollections
 *
 * "Followed Collections" section. Two-track architecture:
 *
 *   1. **Seed track** — paginated walk of the local bookmarks stream
 *      `timeline:bookmarks:all`, which bootstrap rebuilds from the
 *      homeserver listing (bookmarks are private, ADR-0028). We only care
 *      about the hydration side effect: each slice fetches the details of
 *      the bookmarked posts not cached yet, so the live query can tell
 *      which bookmarks are collections.
 *
 *   2. **Render track** — `useLiveQuery` joining the local `bookmarks`
 *      table with `post_details.kind === 'collection'`. Sorted by
 *      bookmark `created_at` desc. Sliced to the current `pagesShown`
 *      window so the visible count grows in lockstep with "Show more"
 *      clicks (always a multiple of `COLLECTIONS_SECTION_PAGE_SIZE`).
 *
 * The walk hydrates every bookmark, posts included, so a slice can surface
 * no collection at all: it keeps walking on its own while the window is not
 * full and the stream has more. "Show more" renders when the live query holds
 * more collections than the window, or the stream has more and either the
 * window is full or the user widened it. No button while the automatic
 * initial walk fills a window that is not full; the button stays, disabled,
 * while a walk the user started fills the widened window.
 *
 * Live-reactive: a Follow / Unfollow performed anywhere in the app
 * pushes a card into / out of this section without a reload.
 */
export function FollowedCollections() {
  const ui = useTranslations('FollowedCollections');
  // Gate the seed fetch on auth hydration. `StreamPostsController.getOrFetchStreamSlice`
  // reads `viewerId` from the auth store synchronously for the viewer-relative post
  // hydration, and the bookmarks stream is the signed-in viewer's. If we fire
  // pre-hydration the slice returns empty, `reachedEnd` flips to `true`, and the seed
  // never re-fires (so the user gets no collections until a manual refresh).
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const streamId = PostStreamTypes.TIMELINE_BOOKMARKS_ALL;

  const [pagesShown, setPagesShown] = useState(1);
  const cursorRef = useRef<SeedCursor>(EMPTY_CURSOR);
  // Visible ids the seed walk has served, so the cache walk can re-anchor after the anchor
  // post is un-bookmarked (its id leaves the cached row) instead of restarting at the head.
  const walkedIdsRef = useRef<string[]>([]);
  const [reachedEnd, setReachedEnd] = useState(false);
  const [seedLoading, setSeedLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const initialFetchRef = useRef(false);

  /** Walk one more slice of the bookmarks stream, hydrating the posts it names. */
  const fetchNextSeedSlice = async ({ isInitial }: { isInitial: boolean }) => {
    try {
      if (isInitial) {
        await StreamPostsController.prepareStreamForInitialLoad({ streamId });
        const cachedTail = await StreamPostsController.getCachedLastPostTimestamp({ streamId });
        cursorRef.current = { lastPostId: undefined, streamTail: cachedTail };
        walkedIdsRef.current = [];
      }

      const result = await StreamPostsController.getOrFetchStreamSlice({
        streamId,
        lastPostId: cursorRef.current.lastPostId,
        visiblePostIds: cursorRef.current.lastPostId === undefined ? undefined : walkedIdsRef.current,
        streamTail: cursorRef.current.streamTail,
        limit: COLLECTIONS_SECTION_PAGE_SIZE,
      });
      walkedIdsRef.current = [...walkedIdsRef.current, ...result.nextPageIds];

      // A fully-filtered slice (e.g. a run of bookmarked collections, which the bookmarks
      // feed drops on read) must still advance the cache walk, so the anchor resolves from
      // the raw scan.
      const previousAnchor = cursorRef.current.lastPostId;
      cursorRef.current = {
        lastPostId: resolveResumeAnchor(result) ?? previousAnchor,
        streamTail: result.nextCursor ?? cursorRef.current.streamTail,
      };
      // A slice that scanned nothing and did not move the anchor would be requested again
      // verbatim by the automatic walk below: treat it as the end of the walk.
      const progressed = (result.rawScannedCount ?? 0) > 0 || cursorRef.current.lastPostId !== previousAnchor;
      setReachedEnd(result.reachedEnd === true || !progressed);
    } catch (error) {
      Logger.error('[FollowedCollections] Failed to seed bookmark slice', { error });
      // Mirror `MyCollections`' `useStreamPagination({ onError })` toast so the
      // three Collections sections fail consistently from the user's POV.
      toast({
        variant: 'error',
        description: ui('failedToLoadCollectionsPleaseTryAgain'),
      });
      setReachedEnd(true);
    }
  };

  // Initial seed fetch — once per mount, AFTER auth hydrates so the
  // bookmarks slice hydrates with the real viewer pubky.
  useEffect(() => {
    if (!hasHydrated) return;
    if (initialFetchRef.current) return;
    initialFetchRef.current = true;
    setSeedLoading(true);
    void fetchNextSeedSlice({ isInitial: true }).finally(() => setSeedLoading(false));
    // `fetchNextSeedSlice` is intentionally excluded: it is recreated on every
    // render, so including it would re-fire this once-per-mount seed effect and
    // re-trigger the seed fetch on every state update. `hasHydrated` is the only
    // intended trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasHydrated]);

  // Visible-count cap; live query slices its result to this many rows (one more is read to
  // tell whether there is more to show).
  const visibleLimit = pagesShown * COLLECTIONS_SECTION_PAGE_SIZE;

  // Live query: bookmarks table ∩ collection-kind post details, newest first.
  // One controller read (`BookmarkController.getAllWithPostDetails()`), which delegates
  // down the Application/Service/Model chain, so all data access stays inside the
  // layered architecture per AGENTS.md. It reads both tables in one Dexie transaction:
  // a second read issued after an `await` can escape the live query's observation when
  // a non-async querier runs beside it, and the section would then never follow the
  // details the walk hydrates (reproduced in `FollowedCollections.integration.test.tsx`;
  // the dev-server stall of F-QA6-2 matches that symptom).
  const liveIds = useLiveQuery(async () => {
    try {
      const bookmarked = await BookmarkController.getAllWithPostDetails();
      if (bookmarked.length === 0) return EMPTY_IDS;
      const collectionIds: string[] = [];
      for (const { id, details } of bookmarked) {
        // Filter out deleted collections (content === '[DELETED]'). Mirrors
        // the timeline's `isPostDeleted` guard in `useVisualFeedTiles`. The
        // live query observes `post_details`, so deleting flips visibility
        // immediately without a refresh.
        if (details && details.kind === COLLECTION_KIND_STRING && !isPostDeleted(details)) {
          collectionIds.push(id);
          if (collectionIds.length > visibleLimit) break;
        }
      }
      return collectionIds;
    } catch (error) {
      Logger.error('[FollowedCollections] Live query failed', { error });
      return EMPTY_IDS;
    }
  }, [visibleLimit]);
  const visibleIds = (liveIds ?? EMPTY_IDS).slice(0, visibleLimit);
  const hasMoreCollections = (liveIds ?? EMPTY_IDS).length > visibleLimit;

  // Keep walking while the window has room and the stream has more: a slice of the bookmarks
  // stream can hydrate only posts, and a collection bookmarked before them would otherwise
  // never be reached. Waits for the live query to read the last slice's hydration first.
  useEffect(() => {
    if (liveIds === undefined || seedLoading || loadingMore || reachedEnd) return;
    if (liveIds.length >= visibleLimit) return;
    setLoadingMore(true);
    void fetchNextSeedSlice({ isInitial: false }).finally(() => setLoadingMore(false));
    // `fetchNextSeedSlice` is recreated on every render; the state below is what decides a walk.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveIds, visibleLimit, seedLoading, loadingMore, reachedEnd]);

  const handleShowMore = () => {
    if (loadingMore) return;
    // A wider window walks on by itself (above) when the cached collections do not fill it.
    setPagesShown((p) => p + 1);
  };

  const headerPubkys = uniqueAuthors(visibleIds);

  // The initial window walks on by itself (above) while it is not full, so a button there would only
  // flash in and out; a window the user widened keeps its button, disabled, through its walk.
  const isWindowFull = visibleIds.length >= visibleLimit;
  const userWidened = pagesShown > 1;
  const showShowMore =
    visibleIds.length > 0 && !seedLoading && (hasMoreCollections || (!reachedEnd && (isWindowFull || userWidened)));
  // Skeletons while nothing is shown yet and the walk goes on — warm-cache visits paint the
  // live-query result immediately.
  const showSkeletons = visibleIds.length === 0 && (seedLoading || !reachedEnd);

  // Hide the entire section (title + empty copy) once the walk ended with nothing to show.
  if (!seedLoading && reachedEnd && visibleIds.length === 0) {
    return null;
  }

  return (
    <Container overrideDefaults data-cy="followed-collections-section" className="flex w-full flex-col gap-4">
      <Container overrideDefaults className="flex items-center gap-3">
        <Heading level={2} size="lg" className="font-light text-muted-foreground">
          {ui('followedCollections')}
        </Heading>
        {showSkeletons ? <AvatarStackSkeleton count={3} size="md" /> : <AvatarStack pubkys={headerPubkys} />}
      </Container>

      {showSkeletons ? (
        <Container overrideDefaults className="grid w-full grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-6">
          {Array.from({ length: COLLECTIONS_SECTION_SKELETON_COUNT }).map((_, index) => (
            <CollectionCardSkeleton key={`followed-collections-skeleton-${index}`} />
          ))}
        </Container>
      ) : (
        <Container overrideDefaults className="grid w-full grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-6">
          {visibleIds.map((compositeId) => {
            const { pubky, id } = parseCompositeId(compositeId);
            // Every card in this section is, by definition, a followed
            // collection. Seed the bookmark hook so the CTA renders as
            // "Unfollow" on the first paint instead of briefly flashing
            // "Follow" while the async existence check resolves.
            return <CollectionCard key={compositeId} authorPubky={pubky} postId={id} />;
          })}
        </Container>
      )}

      {showShowMore && (
        <Container overrideDefaults className="flex w-full justify-center">
          <Button variant="default" size="sm" onClick={handleShowMore} disabled={loadingMore}>
            {loadingMore && <Loader2 className="size-4 animate-spin" />}
            {ui('showMore')}
          </Button>
        </Container>
      )}
    </Container>
  );
}
