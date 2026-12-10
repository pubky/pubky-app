'use client';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { MuteFilter } from '@/application/stream/posts/muting/mute-filter';
import { TIMELINE_FEED_VARIANT, type TimelineFeedVariant } from '@/config/feed';
import { PostController } from '@/controllers/post/post';
import { StreamPostsController } from '@/controllers/stream/posts/posts';
import { useIsScrolledFromTop } from '@/hooks/useIsScrolledFromTop/useIsScrolledFromTop';
import { useUnreadPosts } from '@/hooks/useUnreadPosts/useUnreadPosts';
import { Logger } from '@/libs/logger/logger';
import type { Pubky } from '@/models/models.types';
import type { PostStreamId } from '@/models/stream/post/postStream.types';
import { NewPostsButton } from '@/molecules/NewPostsButton/NewPostsButton';
import { toast } from '@/molecules/Toaster/toast';
import { postBelongsToStream } from '@/stores/home/home.utils';

interface NewPostsSectionProps {
  streamId: PostStreamId;
  variant: TimelineFeedVariant;
  postIds: string[];
  mutedUserIdSet: Set<Pubky>;
  mutedUsersLoading: boolean;
  loading: boolean;
  prependPosts: (postIds: string | string[]) => Promise<void>;
  /**
   * Shows new posts as they arrive, without the button, while the reader is at the top: for a feed the local index
   * fills on its first read.
   */
  autoShow?: boolean;
}

/**
 * NewPostsSection
 *
 * Isolated component for the "New Posts" button.
 * Owns useIsScrolledFromTop and useUnreadPosts so neither scroll events
 * nor coordinator polls propagate re-renders to the parent feed content.
 *
 * Bookmarks: unread "new posts" counts must not apply the mute list, so bookmarked
 * posts from muted authors stay consistent with the feed (#1804).
 *
 * Content filter: `prependPosts` only updates the feed's in-memory post list (see
 * `useStreamPagination`) — it does not choose which stream a post belongs to in
 * Dexie. Before prepending, we drop ids whose `kind` does not match the active
 * `streamId` content filter so a post never flashes at the top of the wrong tab.
 * Acknowledgement persists the selected unread ids into the stream; this gate is UI-only.
 */
export function NewPostsSection({
  streamId,
  variant,
  postIds,
  mutedUserIdSet,
  mutedUsersLoading,
  loading,
  prependPosts,
  autoShow = false,
}: NewPostsSectionProps) {
  const ui = useTranslations('NewPostsSection');
  const { unreadPostIds } = useUnreadPosts({ streamId });
  const isScrolled = useIsScrolledFromTop();

  const displayedPostIds = new Set(postIds);
  const notDisplayed = unreadPostIds.filter((id) => !displayedPostIds.has(id));
  const actualNewPostIds =
    variant === TIMELINE_FEED_VARIANT.BOOKMARKS
      ? notDisplayed
      : mutedUsersLoading
        ? []
        : MuteFilter.filterPostsSafe(notDisplayed, mutedUserIdSet);
  const actualNewCount = actualNewPostIds.length;

  const showNewPosts = async (scrollToTop: boolean) => {
    try {
      // Pending details and posts arriving after this render remain unread.
      await StreamPostsController.markUnreadPostsAsRead({ streamId, postIds: actualNewPostIds });

      const existingPosts = await StreamPostsController.filterDeletedPosts(actualNewPostIds);
      const displayedPostIdsSet = new Set(postIds);
      let postsToAdd = existingPosts.filter((id) => !displayedPostIdsSet.has(id));

      /*
        Gate optimistic prepend by content kind (e.g. do not show a `short` post
        after "New posts" on `timeline:…:collection`). `!kind` keeps cache misses
        so a not-yet-indexed post can still appear; mirrors `usePostInput`.
        Intentionally NOT gated by WoT source (unlike `usePostInput`, #2308):
        unread ids come from polling this exact stream, so they belong in it.
      */
      if (postsToAdd.length > 0) {
        const details = await PostController.getDetailsByIds({ compositeIds: postsToAdd });
        postsToAdd = postsToAdd.filter((id, index) => {
          const detail = details[index];
          return !detail?.kind || postBelongsToStream(detail, streamId);
        });
      }

      if (postsToAdd.length > 0) {
        prependPosts(postsToAdd);
      }

      if (scrollToTop) window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      Logger.error('Failed to load new posts:', error);
      toast({
        variant: 'error',
        description: ui('couldNotLoadNewPosts'),
      });
    }
  };

  // One automatic show at a time: the next waits for the posts it marked read to leave the unread list.
  const showingRef = useRef(false);
  const showAutomatically = autoShow && !isScrolled && !loading && actualNewCount > 0;
  useEffect(() => {
    if (!showAutomatically || showingRef.current) return;
    showingRef.current = true;
    void showNewPosts(false).finally(() => {
      showingRef.current = false;
    });
    // `showNewPosts` reads this render's ids; the count says when there are new ones.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showAutomatically, actualNewCount]);

  return (
    <NewPostsButton
      count={actualNewCount}
      onClick={() => void showNewPosts(true)}
      visible={actualNewCount > 0 && !loading && !showAutomatically}
      isScrolled={isScrolled}
    />
  );
}
