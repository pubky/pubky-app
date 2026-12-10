'use client';
import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/atoms/Dialog/Dialog';
import { useConfirmableDialog } from '@/hooks/useConfirmableDialog/useConfirmableDialog';
import { DialogSaveDraft } from '@/molecules/DialogSaveDraft/DialogSaveDraft';
import { PostPreviewCard } from '@/molecules/PostPreviewCard/PostPreviewCard';
import { POST_INPUT_VARIANT } from '@/organisms/PostInput/PostInput.constants';
import { PostInput } from '../PostInput/PostInput';
import type { PostInputDraftActions } from '../PostInput/PostInput.types';
import type { DialogReplyProps } from './DialogReply.types';

export function DialogReply({ postId, open, onOpenChangeAction }: DialogReplyProps) {
  const ui = useTranslations('DialogReply');
  const { showConfirmDialog, setShowConfirmDialog, resetKey, handleContentChange, handleOpenChange, handleDiscard } =
    useConfirmableDialog({
      onClose: () => onOpenChangeAction(false),
    });
  const draftActionsRef = useRef<PostInputDraftActions>(null);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        avoidKeyboard
        className="flex max-h-[calc(100dvh-2rem)] w-3xl flex-col"
        hiddenTitle={ui('replyToPost')}
      >
        <DialogHeader>
          <DialogTitle>{ui('reply')}</DialogTitle>
          <DialogDescription className="sr-only">{ui('replyDialog')}</DialogDescription>
        </DialogHeader>
        <Container className="min-h-0 flex-1 gap-3 overflow-x-hidden overscroll-contain pr-1">
          {/* Post being replied to — never a link, so the route cannot change behind the open modal */}
          <PostPreviewCard postId={postId} navigable={false} />

          {/* Reply input */}
          <Container className="relative w-full min-w-0 pl-6" overrideDefaults>
            <PostInput
              active={open}
              dataCy="reply-post-input"
              id="reply-post-input"
              key={resetKey}
              autoFocusTextarea
              variant={POST_INPUT_VARIANT.REPLY}
              postId={postId}
              onSuccess={() => {
                onOpenChangeAction(false);
              }}
              showThreadConnector={true}
              expanded={true}
              onContentChange={handleContentChange}
              draftActionsRef={draftActionsRef}
              layoutOverride="inline"
            />
          </Container>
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
