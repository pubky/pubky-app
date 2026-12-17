import type { UsePostInputReturn } from '@/hooks/usePostInput/usePostInput.types';

export type PostInputDraftPromptsProps = Pick<
  UsePostInputReturn,
  'draftToLoad' | 'resolveDraftLoad' | 'trimPromptCount' | 'answerTrimPrompt'
>;
