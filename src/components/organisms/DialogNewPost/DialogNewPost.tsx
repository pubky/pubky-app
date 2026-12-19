'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/atoms/Dialog/Dialog';
import { useConfirmableDialog } from '@/hooks/useConfirmableDialog/useConfirmableDialog';
import { DialogConfirmDiscard } from '@/molecules/DialogConfirmDiscard/DialogConfirmDiscard';
import { DialogFullscreenToggle } from '@/molecules/DialogFullscreenToggle/DialogFullscreenToggle';
import { DialogSaveDraft } from '@/molecules/DialogSaveDraft/DialogSaveDraft';
import { POST_INPUT_VARIANT } from '@/organisms/PostInput/PostInput.constants';
import { PostInput } from '../PostInput/PostInput';
import type { PostInputDraftActions } from '../PostInput/PostInput.types';

interface DialogNewPostProps {
  open: boolean;
  onOpenChangeAction: (open: boolean) => void;
  /**
   * Optional side effect run after a post is created, before the dialog closes.
   * Receives the new post's composite id. Used by the FAB to save the post to a
   * collection / bookmarks and trigger an optimistic feed insert.
   */
  onPostCreated?: (createdPostId: string) => void | Promise<void>;
  /** Text the composer opens with, such as the link of an external resource to post about. */
  initialContent?: string;
}

export function DialogNewPost({ open, onOpenChangeAction, onPostCreated, initialContent }: DialogNewPostProps) {
  const ui = useTranslations('DialogNewPost');
  const [isArticle, setIsArticle] = useState(false);
  const [isLockEnabled, setIsLockEnabled] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // A locked post is never an article, so the lock title wins.
  let title = ui('newPost');
  if (isLockEnabled) {
    title = ui('newLocked');
  } else if (isArticle) {
    title = ui('newArticle');
  }
  const draftActionsRef = useRef<PostInputDraftActions>(null);
  const { showConfirmDialog, setShowConfirmDialog, resetKey, handleContentChange, handleOpenChange, handleDiscard } =
    useConfirmableDialog({
      onClose: () => onOpenChangeAction(false),
      // With the lock switch on, the written body is held in lock state and the composer only shows
      // the (possibly empty) teaser — flag it so closing still prompts before discarding the draft.
      // An article title or body typed within the debounce has not reached `handleContentChange` yet.
      hasContent: () => isLockEnabled || Boolean(draftActionsRef.current?.hasContent()),
    });

  const handlePostSuccess = (createdPostId: string) => {
    void onPostCreated?.(createdPostId);
    onOpenChangeAction(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {/* Articles get a wider dialog so the editor toolbar fits on one row on large displays */}
      <DialogContent avoidKeyboard className={isArticle ? 'w-4xl' : 'w-3xl'} hiddenTitle={title}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">{ui('titleDialog', { title: String(title) })}</DialogDescription>
        </DialogHeader>
        <Container className="gap-3">
          <PostInput
            // The composer remounted while the dialog closes must not restore the autosave a save is
            // still clearing
            active={open}
            dataCy="new-post-input"
            key={resetKey}
            variant={POST_INPUT_VARIANT.POST}
            onSuccess={handlePostSuccess}
            expanded={true}
            initialContent={initialContent}
            onContentChange={handleContentChange}
            draftActionsRef={draftActionsRef}
            onArticleModeChange={setIsArticle}
            hideFullscreenToggle
            onLockModeChange={setIsLockEnabled}
            onSubmittingChange={setIsSubmitting}
            layoutOverride="inline"
          />
        </Container>
        {/* After the composer so it never takes the dialog's initial focus */}
        <DialogFullscreenToggle enabled={isArticle} disabled={isSubmitting} />
        {/* Nested inside parent dialog to avoid mobile touch event issues with sibling portals */}
        {/* A lock holds its body outside the composer, so it cannot be kept as a draft */}
        {isLockEnabled ? (
          <DialogConfirmDiscard
            open={showConfirmDialog}
            onOpenChange={() => setShowConfirmDialog(false)}
            onConfirm={() => {
              void draftActionsRef.current?.discard();
              handleDiscard();
            }}
          />
        ) : (
          <DialogSaveDraft
            open={showConfirmDialog}
            onOpenChange={() => setShowConfirmDialog(false)}
            onSave={async () => {
              // A failed save keeps the composer open, so its work is not lost
              if (await draftActionsRef.current?.save()) handleDiscard();
            }}
            onDiscard={async () => {
              await draftActionsRef.current?.discard();
              handleDiscard();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
