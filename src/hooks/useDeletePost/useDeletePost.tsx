'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { LocksController } from '@/controllers/locks/locks';
import { PostController } from '@/controllers/post/post';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import type { OptimisticPostRemoval } from '@/hooks/useStreamPagination/useStreamPagination.types';
import { ErrorService } from '@/libs/error/error.types';
import { isAppError, isAuthError } from '@/libs/error/error.utils';
import { Logger } from '@/libs/logger/logger';
import { isPostDeleted } from '@/libs/utils/utils';
import type { PostDetailsModelSchema } from '@/models/post/details/postDetails.schema';
import { toast } from '@/molecules/Toaster/toast';
import { useTimelineFeedContext } from '@/organisms/Timeline/Feed/TimelineFeed/TimelineFeedContext';
import { useLocalFilesStore } from '@/stores/localFiles/localFiles.store';
import type { UseDeletePostOptions, UseDeletePostResult } from './useDeletePost.types';

/** The Lock Server refused the lock deletion for want of a valid Locks session: a sign-in, not a retry, fixes it. */
function isLocksAuthFailure(error: unknown): boolean {
  return isAppError(error) && error.service === ErrorService.Locks && isAuthError(error);
}

/** Null unless the Lock Server refused the lock deletion; a rejected Locks session needs a sign-in, not a retry. */
function lockFailureDescription(error: unknown): string | null {
  if (!isAppError(error) || error.service !== ErrorService.Locks) return null;
  return isLocksAuthFailure(error)
    ? 'Sign in to the Lock Server to delete this post.'
    : 'Could not delete the locked content. Try again.';
}

/**
 * Hook to handle post deletion with optimistic UI updates and error recovery.
 *
 * Features:
 * - Optimistic UI updates (removes post immediately)
 * - Error recovery (restores post if deletion fails and post still exists)
 * - Local-first write handling (handles cases where local DB deletion succeeds but sync fails)
 * - User feedback via toast notifications
 *
 * @returns Object with isDeleting state and deletePost function
 *
 * @example
 * ```tsx
 * const { deletePost, isDeleting } = useDeletePost();
 *
 * <button onClick={() => deletePost(postId)} disabled={isDeleting}>
 *   {isDeleting ? 'Deleting...' : 'Delete Post'}
 * </button>
 * ```
 */
export function useDeletePost(options?: UseDeletePostOptions): UseDeletePostResult {
  const ui = useTranslations('useDeletePost');
  const [isDeleting, setIsDeleting] = useState(false);
  const [needsLocksSignIn, setNeedsLocksSignIn] = useState(false);
  const inFlight = useRef(false);
  const timelineFeed = useTimelineFeedContext();
  const { waitForAuth } = useRequireAuth(options?.active ?? true, { outlivesOwner: options?.outlivesOwner });

  // Resolve toast copy with caller overrides so callers like CollectionCard /
  // CollectionHero can swap in collection-specific copy without forking the hook.
  // Missing fields fall back to the generic `toast.post.*` strings.
  const deletedTitle = options?.toastMessages?.deleted ?? ui('postDeleted');
  const deleteFailedDesc = options?.toastMessages?.deleteFailed ?? 'Could not delete post. Try again.';

  const deletePost = async (postId: string) => {
    if (inFlight.current) {
      Logger.warn('[useDeletePost] Delete already in progress, ignoring request', { postId });
      return false;
    }
    setNeedsLocksSignIn(false);

    if (!postId || !postId.trim()) {
      Logger.error('[useDeletePost] Invalid post ID provided', { postId });
      toast({
        variant: 'error',
        description: ui('invalidPostTryAgain'),
      });
      return false;
    }

    inFlight.current = true;
    setIsDeleting(true);
    if (!(await waitForAuth())) {
      inFlight.current = false;
      setIsDeleting(false);
      return false;
    }

    let removal: OptimisticPostRemoval | undefined;
    let removed = false;

    try {
      // A lock announcement takes its lock down first: once the post is gone nothing points at the
      // lock any more, so a lock that failed to delete would be stranded. Failing here keeps the post.
      // The bulk read skips moderation enrichment, which a delete does not need.
      const [details] = await PostController.getDetailsByIds({ compositeIds: [postId] });
      // The row stays in the feed until the Lock Server accepts: removing it would unmount the caller
      // (its menu, the confirm dialog and the sign-in offer below) before a failure can reach it.
      if (details?.lock) await LocksController.deleteLockContent({ lockUrl: details.lock });

      // Optimistically remove the post as a transaction: the commit path also decrements
      // skip-stream offsets (content search, engagement, collections), so the next page
      // doesn't skip one live row once Nexus drops the deleted post. The plain removePosts
      // fallback covers providers that don't expose the transactional API.
      removal = timelineFeed?.removePostsOptimistically?.(postId);
      if (!removal) {
        timelineFeed?.removePosts(postId);
      }
      removed = true;

      await PostController.commitDelete({ compositePostId: postId });
      // Clear the optimistic attachment cache so its blob URLs are revoked and
      // don't shadow the tombstone for the rest of the session
      useLocalFilesStore.getState().setPostAttachments(postId, []);
      useLocalFilesStore.getState().setArticleCover(postId, null);
      removal?.commit();
      Logger.info('[useDeletePost] Post deleted successfully', { postId });
      toast({
        title: deletedTitle,
        dismissButton: true,
      });
      return true;
    } catch (error) {
      Logger.error('[useDeletePost] Failed to delete post', {
        postId,
        error,
        errorMessage: error instanceof Error ? error.message : String(error),
      });

      if (removed) await settleRemoval(postId, removal);

      setNeedsLocksSignIn(isLocksAuthFailure(error));
      toast({
        variant: 'error',
        description: lockFailureDescription(error) ?? deleteFailedDesc,
      });
      return false;
    } finally {
      inFlight.current = false;
      setIsDeleting(false);
    }
  };

  /** After a failed delete, keep or undo the optimistic removal depending on what the local write left behind. */
  const settleRemoval = async (postId: string, removal: OptimisticPostRemoval | undefined) => {
    // Decide whether to restore the optimistic removal. After the
    // `LocalPostService.delete` tombstone refactor, a successful local-first
    // write leaves a tombstoned row (the `deleted` flag, or the legacy
    // `content === '[DELETED]'`) rather than removing the row, so an
    // existence check alone can no longer distinguish "local-first
    // succeeded, homeserver sync failed" from "local-first never
    // committed." We have to look at the row's deleted state too:
    //   - row gone (null)           → local hard-delete committed (legacy)  → don't restore
    //   - row exists, tombstoned    → local soft-delete committed           → don't restore
    //   - row exists, live content  → local-first never committed           → restore
    //   - check threw ('unknown')   → couldn't verify                       → restore optimistically
    // Restoring a tombstoned row would just pop a `PostUnavailable` /
    // `CollectionDeleted` molecule back into the timeline where the user's
    // post used to be, which is more confusing than the error toast alone.
    let postStillExists: PostDetailsModelSchema | null | 'unknown' = 'unknown';
    try {
      postStillExists = await PostController.getDetails({ compositeId: postId });
      Logger.debug('[useDeletePost] Post existence check completed', {
        postId,
        exists: postStillExists !== null,
        tombstoned: postStillExists !== null && isPostDeleted(postStillExists),
      });
    } catch (detailsError) {
      Logger.warn('[useDeletePost] Failed to verify post existence after delete failure', {
        postId,
        detailsError,
        errorMessage: detailsError instanceof Error ? detailsError.message : String(detailsError),
      });
      // Keep postStillExists as 'unknown' to restore optimistically
    }

    const localWriteCommitted =
      postStillExists === null || (postStillExists !== 'unknown' && isPostDeleted(postStillExists));

    if (localWriteCommitted) {
      // Local-first write succeeded (row gone or tombstoned). Keep the removal —
      // committing also applies the cursor decrement, matching local state; the
      // homeserver retry can resync later. Clear the optimistic attachment cache
      // too, because the post renders as deleted and its blob URLs are dead weight.
      useLocalFilesStore.getState().setPostAttachments(postId, []);
      useLocalFilesStore.getState().setArticleCover(postId, null);
      removal?.commit();
      Logger.warn('[useDeletePost] Local write committed; not restoring to timeline', {
        postId,
        state: postStillExists === null ? 'row_removed' : 'tombstoned',
        note: 'Homeserver sync failed; user can retry to resync',
      });
    } else {
      // Either we couldn't verify, or the row exists with original content
      // (local-first never committed). Put the card back: rollback reveals it in
      // place; the prepend fallback re-inserts it for non-transactional providers.
      if (removal) {
        removal.rollback();
      } else {
        timelineFeed?.prependPosts(postId);
      }
      Logger.info('[useDeletePost] Post restored to timeline after failed deletion', {
        postId,
        reason: postStillExists === 'unknown' ? 'could_not_verify' : 'local_write_did_not_commit',
      });
    }
  };

  return {
    isDeleting,
    needsLocksSignIn,
    clearLocksSignIn: () => setNeedsLocksSignIn(false),
    deletePost,
  };
}
