'use client';

import { Dispatch, SetStateAction, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/atoms/Dialog/Dialog';
import { LocksController } from '@/controllers/locks/locks';
import { useConfirmableDialog } from '@/hooks/useConfirmableDialog/useConfirmableDialog';
import { usePostDetails } from '@/hooks/usePostDetails/usePostDetails';
import { useRepostInfo } from '@/hooks/useRepostInfo/useRepostInfo';
import { isArticleContent } from '@/libs/post/articleContent';
import { DialogConfirmDiscard } from '@/molecules/DialogConfirmDiscard/DialogConfirmDiscard';
import { DialogFullscreenToggle } from '@/molecules/DialogFullscreenToggle/DialogFullscreenToggle';
import { POST_INPUT_VARIANT } from '@/organisms/PostInput/PostInput.constants';
import { PostInput } from '../PostInput/PostInput';

interface DialogEditPostProps {
  open: boolean;
  onOpenChangeAction: Dispatch<SetStateAction<boolean>>;
  postId: string;
}

export function DialogEditPost({ open, onOpenChangeAction, postId }: DialogEditPostProps) {
  const ui = useTranslations('DialogEditPost');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { showConfirmDialog, setShowConfirmDialog, resetKey, handleContentChange, handleOpenChange, handleDiscard } =
    useConfirmableDialog({
      onClose: () => onOpenChangeAction(false),
    });

  const { postDetails } = usePostDetails(postId);
  // The external resource the post embeds (or none), read only while open: the composer seeds from it once,
  // so it waits for it
  const {
    isRepost,
    isReply,
    embedUrl,
    isLoading: isEmbedLoading,
    hasError: isEmbedUnknown,
  } = useRepostInfo(open ? postId : '');

  if (!postDetails || (open && isEmbedLoading)) return null;

  const lockUrl = postDetails.lock;
  // Same parse the reader uses. Editing a lock post as plain text would store content the reader
  // cannot parse, and the post would render as nothing for everyone.
  const teaser = lockUrl ? LocksController.getLockContent(postDetails.content) : null;
  const teaserBody = teaser ? teaser.teaser_description : postDetails.content;
  const isArticle = postDetails.kind === 'long' && isArticleContent(postDetails.content);
  const title = isArticle ? ui('editArticle') : ui('editPost');
  // A note's edit shows its embed and may change it, as the new-post composer does. A repost, a reply
  // (its composer embeds nothing), an article, a lock announcement and a post whose relationships are
  // unknown keep their stored embed.
  const editEmbedUrl = isRepost || isReply || isArticle || lockUrl || isEmbedUnknown ? undefined : embedUrl;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {/* Articles get a wider dialog so the editor toolbar fits on one row on large displays */}
      <DialogContent avoidKeyboard className={isArticle ? 'w-4xl' : 'w-3xl'} hiddenTitle={title}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>

          <DialogDescription className="sr-only">{ui(isArticle ? 'articleDialog' : 'postDialog')}</DialogDescription>
        </DialogHeader>

        {/* The composer seeds from the post once per mount (#2877): a discard and a different post each
            take a fresh one, so a seed can never be saved under another post's id. */}
        <PostInput
          active={open}
          dataCy="edit-post-input"
          key={`${postDetails.id}-${resetKey}`}
          variant={POST_INPUT_VARIANT.EDIT}
          onSuccess={() => onOpenChangeAction(false)}
          expanded={true}
          autoFocusTextarea={!isArticle}
          onContentChange={handleContentChange}
          editPostId={postDetails.id}
          editContent={teaserBody}
          editIsArticle={isArticle}
          editAttachments={postDetails.attachments ?? []}
          editLock={
            lockUrl ? { lockUrl, title: teaser?.lock_title ?? '', contentKind: teaser?.content_kind } : undefined
          }
          editEmbedUrl={editEmbedUrl}
          layoutOverride="inline"
          hideFullscreenToggle
          onSubmittingChange={setIsSubmitting}
        />
        {/* After the composer so it never takes the dialog's initial focus */}
        <DialogFullscreenToggle enabled={isArticle} disabled={isSubmitting} />
        {/* Nested inside parent dialog to avoid mobile touch event issues with sibling portals */}
        <DialogConfirmDiscard
          open={showConfirmDialog}
          onOpenChange={() => setShowConfirmDialog(false)}
          onConfirm={handleDiscard}
        />
      </DialogContent>
    </Dialog>
  );
}
