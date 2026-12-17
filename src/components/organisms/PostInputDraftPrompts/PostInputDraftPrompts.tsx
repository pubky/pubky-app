'use client';

import { useTranslations } from 'next-intl';
import { DRAFTS_MAX_SAVED } from '@/config/drafts';
import { DialogConfirmDelete } from '@/molecules/DialogConfirmDelete/DialogConfirmDelete';
import { DialogSaveDraft } from '@/molecules/DialogSaveDraft/DialogSaveDraft';
import type { PostInputDraftPromptsProps } from './PostInputDraftPrompts.types';

/** The questions a composer asks about its drafts: save before loading another, and delete the oldest at the limit. */
export function PostInputDraftPrompts({
  draftToLoad,
  resolveDraftLoad,
  trimPromptCount,
  answerTrimPrompt,
}: PostInputDraftPromptsProps) {
  const ui = useTranslations('PostInput');
  return (
    <>
      <DialogSaveDraft
        open={draftToLoad !== null}
        onOpenChange={(open) => {
          if (!open) void resolveDraftLoad('cancel');
        }}
        onSave={() => resolveDraftLoad('save')}
        onDiscard={() => resolveDraftLoad('discard')}
      />

      <DialogConfirmDelete
        open={trimPromptCount !== null}
        onOpenChange={(open) => {
          if (!open) answerTrimPrompt(false);
        }}
        onConfirm={() => {
          answerTrimPrompt(true);
          // The answer already closed the prompt, so the dialog must not answer again with false
          return false;
        }}
        title={ui('draftsFullTitle')}
        description={ui('draftsFullDescription', { max: DRAFTS_MAX_SAVED, count: trimPromptCount ?? 0 })}
      />
    </>
  );
}
