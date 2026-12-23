import type { PubchiAnswerV1 } from '@/libs/pubchi/schemas/answer';
import type { Pubky } from '@/models/models.types';
import type { PubchiDraftPostRecord } from '@/models/pubchi/draft-post.schema';
import type { PubchiTagApplicationRecord } from '@/models/pubchi/tag-application.schema';

const MAX_APPLICATION_AGE_SECONDS = 600;

/** What an approval needs from a stored answer, whether it proposes tags or a post. */
export type StoredAnswerBinding = {
  owner: Pubky;
  bot: Pubky;
  servedPurpose: 'ask';
  question: string;
  response: PubchiAnswerV1;
  submitted_at: number;
  responseRunId: string;
  responseSha256: string;
};

export function storedAnswerBinding(
  record: PubchiTagApplicationRecord | PubchiDraftPostRecord,
): StoredAnswerBinding | undefined {
  const response = record.response as PubchiAnswerV1;
  if (response.run_id !== record.response_run_id || response.owner !== record.owner || response.bot !== record.bot)
    return undefined;
  return {
    owner: record.owner,
    bot: record.bot,
    servedPurpose: record.served_purpose,
    question: record.question,
    submitted_at: record.submitted_at,
    responseRunId: record.response_run_id,
    responseSha256: record.response_sha256 ?? '',
    response,
  };
}

/** The answer still belongs to the request this browser signed and stored. */
export function matchesStoredAnswer(binding: StoredAnswerBinding): boolean {
  const answer = binding.response;
  if (answer.owner !== binding.owner || answer.bot !== binding.bot) return false;
  if (binding.responseRunId !== answer.run_id || !binding.responseSha256) return false;
  if (answer.purpose !== binding.servedPurpose || answer.question !== binding.question) return false;
  return answer.run_id.length > 0 && Number.isFinite(binding.submitted_at);
}

/** Checks the clock of the service and the one of this browser. */
export function isStoredAnswerRecent(binding: StoredAnswerBinding, nowSeconds: number): boolean {
  if (Math.abs(nowSeconds - binding.response.generated_at) > MAX_APPLICATION_AGE_SECONDS) return false;
  return Math.abs(Date.now() - binding.submitted_at) <= MAX_APPLICATION_AGE_SECONDS * 1000;
}
