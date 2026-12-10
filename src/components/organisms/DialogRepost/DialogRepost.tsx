'use client';

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/atoms/Dialog/Dialog';
import { useConfirmableDialog } from '@/hooks/useConfirmableDialog/useConfirmableDialog';
import { DialogSaveDraft } from '@/molecules/DialogSaveDraft/DialogSaveDraft';
import { POST_INPUT_VARIANT } from '@/organisms/PostInput/PostInput.constants';
import { PostInput } from '../PostInput/PostInput';
import type { PostInputDraftActions } from '../PostInput/PostInput.types';
import type { DialogRepostProps } from './DialogRepost.types';

export function DialogRepost({ postId, open, onOpenChangeAction, config }: DialogRepostProps) {
  const ui = useTranslations('DialogRepost');
  const { showConfirmDialog, setShowConfirmDialog, resetKey, handleContentChange, handleOpenChange, handleDiscard } =
    useConfirmableDialog({
      onClose: () => onOpenChangeAction(false),
    });
  const draftActionsRef = useRef<PostInputDraftActions>(null);

  const title = config?.title ?? ui('repost');

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent avoidKeyboard className="w-3xl" hiddenTitle={title}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">{ui('titleDialog', { title: String(title) })}</DialogDescription>
        </DialogHeader>
        <Container className="gap-3">
          {/* Repost input - repost preview is rendered inside PostInput */}
          <PostInput
            active={open}
            dataCy="repost-post-input"
            key={resetKey}
            variant={POST_INPUT_VARIANT.REPOST}
            originalPostId={postId}
            submitLabel={config?.submitLabel}
            submitIcon={config?.submitIcon}
            successToastTitle={config?.successToastTitle}
            isCollectionShare={config?.isCollectionShare}
            onSuccess={() => {
              onOpenChangeAction(false);
            }}
            showThreadConnector={false}
            expanded={true}
            onContentChange={handleContentChange}
            draftActionsRef={draftActionsRef}
            layoutOverride="inline"
          />
        </Container>
        {/* Nested inside parent dialog to avoid mobile touch event issues with sibling portals */}
        <DialogSaveDraft
          open={showConfirmDialog}
          onOpenChange={() => setShowConfirmDialog(false)}
          onSave={() => {
            // A failed save keeps the composer open, so its work is not lost
            void draftActionsRef.current?.save().then((saved) => saved && handleDiscard());
          }}
          onDiscard={() => {
            void draftActionsRef.current?.discard();
            handleDiscard();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
