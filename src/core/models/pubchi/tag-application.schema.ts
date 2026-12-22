import type { Pubky } from '@/models/models.types';

export type PubchiTagSuggestionStatus =
  'proposed' | 'applying' | 'applied' | 'superseded' | 'failed' | 'reverted' | 'reconciliation-pending';

/** One answer with tag suggestions. Each per-suggestion map is keyed by the suggestion's position in it. */
export type PubchiTagApplicationRecord = {
  id: string;
  owner: Pubky;
  bot: Pubky;
  served_purpose: 'ask';
  question: string;
  target: { kind: 'post' | 'user'; uri: string };
  submitted_at: number;
  response_run_id: string;
  response: unknown;
  response_sha256?: string;
  statuses?: Record<number, PubchiTagSuggestionStatus>;
  operations?: Record<number, 'apply' | 'revert'>;
  already_existed?: Record<number, boolean | null>;
  tag_document_sha256?: Record<number, string | null>;
  updated_at: number;
};

export type PubchiTagSuggestionChange = {
  status?: PubchiTagSuggestionStatus;
  operation?: 'apply' | 'revert';
  alreadyExisted?: boolean | null;
  tagDocumentSha256?: string | null;
};

export const pubchiTagApplicationTableSchema = 'id, owner, status, updated_at';
