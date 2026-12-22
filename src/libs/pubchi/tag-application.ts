import { SOCIAL_V1_TAGS_DIRECTORY } from '@/config/auth';
import { PUBCHI_PRIVATE_DIRECTORY, sessionCovers } from '@/libs/pubchi/capabilities';
import type { PubchiErrorCode } from '@/libs/pubchi/errors';
import type { PubchiAnswerV1 } from '@/libs/pubchi/schemas/answer';
import type { PubchiTarget } from '@/libs/pubchi/schemas/ask-body';
import type { Pubky } from '@/models/models.types';
import type { PubchiTagApplicationRecord } from '@/models/pubchi/tag-application.schema';

const MAX_APPLICATION_AGE_SECONDS = 600;

export type TagApplicationBinding = {
  owner: Pubky;
  bot: Pubky;
  servedPurpose: 'ask';
  question: string;
  response: PubchiAnswerV1;
  target: PubchiTarget;
  submitted_at: number;
  responseRunId: string;
  responseSha256: string;
};

type SessionLike = { info?: { capabilities?: string[] } };

export function tagApplicationBinding(record: PubchiTagApplicationRecord): TagApplicationBinding | undefined {
  const response = record.response as PubchiAnswerV1;
  if (response.run_id !== record.response_run_id || response.owner !== record.owner || response.bot !== record.bot)
    return undefined;
  return {
    owner: record.owner,
    bot: record.bot,
    servedPurpose: record.served_purpose,
    question: record.question,
    target: record.target,
    submitted_at: record.submitted_at,
    responseRunId: record.response_run_id,
    responseSha256: record.response_sha256 ?? '',
    response,
  };
}

/** Why this suggestion cannot be applied now, or `undefined` when it can. */
export function tagSuggestionApplyProblem(
  binding: TagApplicationBinding,
  suggestionIndex: number,
  currentSession: SessionLike | null | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): PubchiErrorCode | undefined {
  const answer = binding.response;
  const suggestion = answer.tag_suggestions?.[suggestionIndex];
  if (!suggestion || suggestion.already_applied || !answer.target?.snapshot_sha256) return 'SCHEMA_INVALID';
  if (answer.owner !== binding.owner || answer.bot !== binding.bot) return 'SCHEMA_INVALID';
  if (binding.responseRunId !== answer.run_id || !binding.responseSha256) return 'SCHEMA_INVALID';
  if (answer.purpose !== binding.servedPurpose || answer.question !== binding.question) return 'SCHEMA_INVALID';
  if (answer.target.kind !== binding.target.kind || answer.target.uri !== binding.target.uri) return 'SCHEMA_INVALID';
  if (answer.run_id.length === 0 || !Number.isFinite(binding.submitted_at)) return 'SCHEMA_INVALID';
  if (
    Math.abs(nowSeconds - answer.generated_at) > MAX_APPLICATION_AGE_SECONDS ||
    Math.abs(Date.now() - binding.submitted_at) > MAX_APPLICATION_AGE_SECONDS * 1000
  ) {
    return 'PROPOSAL_EXPIRED';
  }
  const capabilities = currentSession?.info?.capabilities ?? [];
  const covered =
    sessionCovers(capabilities, SOCIAL_V1_TAGS_DIRECTORY) && sessionCovers(capabilities, PUBCHI_PRIVATE_DIRECTORY);
  return covered ? undefined : 'PATH_FORBIDDEN';
}
