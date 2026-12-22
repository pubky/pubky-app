import { SOCIAL_V1_POSTS_DIRECTORY, SOCIAL_V1_TAGS_DIRECTORY } from '@/config/auth';
import { ARTICLE_TITLE_MAX_CHARACTER_LENGTH } from '@/config/posts';
import { PUBCHI_PRIVATE_DIRECTORY, sessionCovers } from '@/libs/pubchi/capabilities';
import type { PubchiErrorCode } from '@/libs/pubchi/errors';
import type { PubchiAnswerV1, PubchiDraftPost } from '@/libs/pubchi/schemas/answer';
import type { Pubky } from '@/models/models.types';
import type { PubchiDraftPostRecord } from '@/models/pubchi/draft-post.schema';

export const DRAFT_POST_RECEIPT_MAX_BYTES = 64 * 1024;
const MAX_APPLICATION_AGE_SECONDS = 600;
const UNTITLED_ARTICLE_TITLE = 'Untitled';

export type DraftPostBinding = {
  owner: Pubky;
  bot: Pubky;
  servedPurpose: 'ask';
  question: string;
  response: PubchiAnswerV1;
  submitted_at: number;
  responseRunId: string;
  responseSha256: string;
};

type SessionLike = { info?: { capabilities?: string[] } };

export function draftPostBinding(record: PubchiDraftPostRecord): DraftPostBinding | undefined {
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

function matchesStoredAnswer(binding: DraftPostBinding): boolean {
  const answer = binding.response;
  if (!answer.draft_post) return false;
  if (answer.owner !== binding.owner || answer.bot !== binding.bot) return false;
  if (binding.responseRunId !== answer.run_id || !binding.responseSha256) return false;
  if (answer.purpose !== binding.servedPurpose || answer.question !== binding.question) return false;
  if (answer.section !== 'draft_post' || answer.run_id.length === 0 || !Number.isFinite(binding.submitted_at))
    return false;
  return true;
}

function withinAge(binding: DraftPostBinding, nowSeconds: number): boolean {
  if (Math.abs(nowSeconds - binding.response.generated_at) > MAX_APPLICATION_AGE_SECONDS) return false;
  return Math.abs(Date.now() - binding.submitted_at) <= MAX_APPLICATION_AGE_SECONDS * 1000;
}

/** Why this draft cannot be published now, or `undefined` when it can. */
export function draftPostPublishProblem(
  binding: DraftPostBinding,
  currentSession: SessionLike | null | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): PubchiErrorCode | undefined {
  if (!matchesStoredAnswer(binding)) return 'SCHEMA_INVALID';
  if (!withinAge(binding, nowSeconds)) return 'PROPOSAL_EXPIRED';
  const capabilities = currentSession?.info?.capabilities ?? [];
  const covered =
    sessionCovers(capabilities, SOCIAL_V1_POSTS_DIRECTORY) &&
    sessionCovers(capabilities, PUBCHI_PRIVATE_DIRECTORY) &&
    (!binding.response.draft_post?.tags?.length || sessionCovers(capabilities, SOCIAL_V1_TAGS_DIRECTORY));
  return covered ? undefined : 'PATH_FORBIDDEN';
}

export function canRejectDraftPost(binding: DraftPostBinding, currentSession: SessionLike | null | undefined): boolean {
  if (!matchesStoredAnswer(binding)) return false;
  return sessionCovers(currentSession?.info?.capabilities ?? [], PUBCHI_PRIVATE_DIRECTORY);
}

export type DraftPostPreview = {
  kind: PubchiDraftPost['kind'];
  /** Only an article (`kind: 'long'`) has one. */
  title?: string;
  body: string;
  /** The post this draft replies to. */
  parentUri?: string;
};

/** Exactly what approving the draft publishes. The card and the write both read it from here. */
export function draftPostPreview(draft: Pick<PubchiDraftPost, 'kind' | 'content' | 'parent_uri'>): DraftPostPreview {
  return {
    kind: draft.kind,
    ...(draft.kind === 'long' ? splitArticle(draft.content) : { body: draft.content }),
    ...(draft.parent_uri ? { parentUri: draft.parent_uri } : {}),
  };
}

/** The first line becomes the title only when all of it fits. Otherwise the body keeps every word. */
function splitArticle(content: string): { title: string; body: string } {
  const text = content.replace(/\r\n/g, '\n').trim();
  const newline = text.indexOf('\n');
  const firstLine = (newline === -1 ? text : text.slice(0, newline)).trim();
  if (firstLine.length > ARTICLE_TITLE_MAX_CHARACTER_LENGTH) return { title: excerpt(firstLine), body: text };
  if (newline === -1) return { title: UNTITLED_ARTICLE_TITLE, body: text };
  return { title: firstLine, body: text.slice(newline).replace(/^\n+/, '') };
}

function excerpt(line: string): string {
  const cut = line.slice(0, ARTICLE_TITLE_MAX_CHARACTER_LENGTH - 1);
  const lastSpace = cut.lastIndexOf(' ');
  // Drop half of a surrogate pair when there is no space to cut at.
  const words = lastSpace > 0 ? cut.slice(0, lastSpace) : cut.replace(/[\uD800-\uDBFF]$/, '');
  return `${words.trimEnd()}…`;
}

export function commitContentForDraftPost(draft: Pick<PubchiDraftPost, 'kind' | 'content'>): {
  content: string;
  isArticle: boolean;
} {
  const { title, body } = draftPostPreview(draft);
  if (title === undefined) return { content: body, isArticle: false };
  return { content: JSON.stringify({ title, body }), isArticle: true };
}

export function truncateDraftPostReceiptContent(receipt: Record<string, unknown>, content: string): string {
  const encoder = new TextEncoder();
  const sizeWith = (value: string) => encoder.encode(JSON.stringify({ ...receipt, content: value })).byteLength;
  if (sizeWith(content) <= DRAFT_POST_RECEIPT_MAX_BYTES) return content;
  let lo = 0;
  let hi = content.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (sizeWith(content.slice(0, mid)) <= DRAFT_POST_RECEIPT_MAX_BYTES) lo = mid;
    else hi = mid - 1;
  }
  return content.slice(0, lo);
}
