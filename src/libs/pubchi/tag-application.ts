import { SOCIAL_V1_TAGS_DIRECTORY } from '@/config/auth';
import { PUBCHI_PRIVATE_DIRECTORY, sessionCovers } from '@/libs/pubchi/capabilities';
import type { PubchiErrorCode } from '@/libs/pubchi/errors';
import type { PubchiTarget } from '@/libs/pubchi/schemas/ask-body';
import {
  isStoredAnswerRecent,
  matchesStoredAnswer,
  type StoredAnswerBinding,
  storedAnswerBinding,
} from '@/libs/pubchi/stored-answer';
import type { PubchiTagApplicationRecord } from '@/models/pubchi/tag-application.schema';

export type TagApplicationBinding = StoredAnswerBinding & { target: PubchiTarget };

type SessionLike = { info?: { capabilities?: string[] } };

export function tagApplicationBinding(record: PubchiTagApplicationRecord): TagApplicationBinding | undefined {
  const binding = storedAnswerBinding(record);
  return binding && { ...binding, target: record.target };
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
  if (!matchesStoredAnswer(binding)) return 'SCHEMA_INVALID';
  if (answer.target.kind !== binding.target.kind || answer.target.uri !== binding.target.uri) return 'SCHEMA_INVALID';
  if (!isStoredAnswerRecent(binding, nowSeconds)) return 'PROPOSAL_EXPIRED';
  const capabilities = currentSession?.info?.capabilities ?? [];
  const covered =
    sessionCovers(capabilities, SOCIAL_V1_TAGS_DIRECTORY) && sessionCovers(capabilities, PUBCHI_PRIVATE_DIRECTORY);
  return covered ? undefined : 'PATH_FORBIDDEN';
}
