'use client';

import { useTranslations } from 'next-intl';
import { useDeletePost } from '@/hooks/useDeletePost/useDeletePost';

/**
 * Keep header and toast Undo actions consistent while removing only the repost.
 * The toast's Undo passes `outlivesOwner`: it is clicked after the repost dialog has closed.
 */
export function useUndoRepost(isCollectionShare = false, options?: { outlivesOwner?: boolean }) {
  const ui = useTranslations('useUndoRepost');
  const { deletePost, isDeleting } = useDeletePost({
    outlivesOwner: options?.outlivesOwner,
    toastMessages: isCollectionShare
      ? { deleted: ui('shareRemoved'), deleteFailed: ui('shareFailed') }
      : { deleted: ui('repostRemoved'), deleteFailed: ui('repostFailed') },
  });

  return { undoRepost: deletePost, isUndoing: isDeleting };
}
