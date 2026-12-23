import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ARTICLE_TITLE_MAX_CHARACTER_LENGTH } from '@/config/posts';
import type { PubchiAnswerV1 } from '@/libs/pubchi/schemas/answer';
import {
  canRejectDraftPost,
  commitContentForDraftPost,
  DRAFT_POST_RECEIPT_MAX_BYTES,
  draftPostPreview,
  draftPostPublishProblem,
  truncateDraftPostReceiptContent,
} from './draft-post';

const article = (content: string) => JSON.parse(commitContentForDraftPost({ kind: 'long', content }).content);

describe('draft post content', () => {
  it('uses the first line as title when a body follows', () => {
    expect(article('Title line\nBody line')).toEqual({ title: 'Title line', body: 'Body line' });
    expect(article('Title line\r\n\r\nBody line\n\nMore')).toEqual({ title: 'Title line', body: 'Body line\n\nMore' });
  });

  it('uses a single line as the title and as the body', () => {
    expect(article('Just a body')).toEqual({ title: 'Just a body', body: 'Just a body' });
    expect(article('Just a body\n\n')).toEqual({ title: 'Just a body', body: 'Just a body' });
  });

  it('publishes every word of a first paragraph that is too long for a title', () => {
    const paragraph = Array.from({ length: 60 }, (_, index) => `word${index}`).join(' ');
    const content = `${paragraph}\n\nSecond paragraph.`;

    const { title, body } = article(content);

    expect(body).toBe(content);
    expect(title.length).toBeLessThanOrEqual(ARTICLE_TITLE_MAX_CHARACTER_LENGTH);
    expect(title.endsWith('…')).toBe(true);
    expect(paragraph.startsWith(`${title.slice(0, -1)} `)).toBe(true);
    expect(article(paragraph).body).toBe(paragraph);
  });

  it('cuts a title without spaces between whole characters', () => {
    const { title, body } = article(`${'a'.repeat(98)}😀${'b'.repeat(20)}\nBody`);

    expect(title).toBe(`${'a'.repeat(98)}…`);
    expect(body).toContain('😀');
  });

  it('keeps a title of exactly the maximum length whole', () => {
    const title = 'T'.repeat(ARTICLE_TITLE_MAX_CHARACTER_LENGTH);
    expect(article(`${title}\nBody`)).toEqual({ title, body: 'Body' });
  });

  it('publishes a short draft as it is', () => {
    expect(commitContentForDraftPost({ kind: 'short', content: 'Short post' })).toEqual({
      content: 'Short post',
      isArticle: false,
    });
  });

  it('previews the same title and body that get published, and the post being answered', () => {
    const parentUri = `pubky://${owner}/pub/social/v1/posts/0033SSE3B1FQ0`;
    const draft = { kind: 'long' as const, content: 'Headline\nParagraph', parent_uri: parentUri };

    const preview = draftPostPreview(draft);

    expect(preview).toEqual({ kind: 'long', title: 'Headline', body: 'Paragraph', parentUri });
    expect(commitContentForDraftPost(draft)).toEqual({
      content: JSON.stringify({ title: preview.title, body: preview.body }),
      isArticle: true,
    });
    expect(draftPostPreview({ kind: 'short', content: 'Short post' })).toEqual({ kind: 'short', body: 'Short post' });
  });
});

describe('draft post receipt truncation', () => {
  it('keeps content that already fits', () => {
    expect(truncateDraftPostReceiptContent({ schema: 'pubchi-draft-post' }, 'hello')).toBe('hello');
  });

  it('truncates so the encoded receipt stays within 64 KiB', () => {
    const oversized = '你'.repeat(22_000);
    const truncated = truncateDraftPostReceiptContent(
      { schema: 'pubchi-draft-post', version: 1, rationale: 'x'.repeat(120) },
      oversized,
    );
    expect(truncated.length).toBeLessThan(oversized.length);
    const encoded = new TextEncoder().encode(
      JSON.stringify({ schema: 'pubchi-draft-post', version: 1, rationale: 'x'.repeat(120), content: truncated }),
    );
    expect(encoded.byteLength).toBeLessThanOrEqual(DRAFT_POST_RECEIPT_MAX_BYTES);
  });
});

const owner = '4bfmrcuwfq4ksqoupn6wcfxrh5enr1izdeyszmhfrntuf1mzoh5o';
const bot = 'wnpkm7d4c7caym93kzhpamjkn11hu8jdz4m9o3y1x9huopniwuay';
const evidenceUri = `pubky://${owner}/pub/social/v1/profile.json`;

const answer = {
  schema: 'pubchi-answer',
  version: 1,
  bot,
  owner,
  generated_at: 1_800_000_000,
  run_id: 'run-1',
  purpose: 'ask',
  question: 'Draft a short post about Pubky',
  summary: 'A short post you can publish as yourself.',
  evidence: [
    {
      kind: 'user',
      label: 'Owner profile',
      uri: evidenceUri,
      claimants: [],
      claimant_count: 0,
      in_your_graph: true,
    },
  ],
  sources: [],
  tool_trace_summary: { tools: [], call_count: 0, truncated: false },
  policy_version: 1,
  section: 'draft_post',
  draft_post: {
    content: 'Pubky keeps public social state on your homeserver.',
    kind: 'short',
    tags: ['pubky-app'],
    rationale: 'Matches the public profile evidence.',
    evidence: [evidenceUri],
  },
} satisfies PubchiAnswerV1;

const binding = {
  owner,
  bot,
  servedPurpose: 'ask' as const,
  question: answer.question,
  submitted_at: 1_800_000_000_000,
  responseRunId: answer.run_id,
  responseSha256: 'b'.repeat(64),
  response: answer,
};

const session = {
  info: { capabilities: ['/pub/social/v1/:rw', '/priv/app.pubchi/v1/:rw'] },
};

describe('draft post apply binding', () => {
  beforeEach(() => vi.setSystemTime(1_800_000_000_000));
  afterEach(() => vi.useRealTimers());

  it('accepts the exact stored response binding with both capability gates', () => {
    expect(draftPostPublishProblem(binding, session, 1_800_000_000)).toBeUndefined();
    expect(canRejectDraftPost(binding, session)).toBe(true);
  });

  it.each([
    { ...answer, owner: bot },
    { ...answer, question: 'different' },
    { ...answer, run_id: 'different' },
    { ...answer, section: 'tag_suggestions' as const, draft_post: undefined },
  ])('rejects answer fields that differ from the stored signed request binding', (response) => {
    expect(draftPostPublishProblem({ ...binding, response }, session, 1_800_000_000)).toBe('SCHEMA_INVALID');
    expect(canRejectDraftPost({ ...binding, response }, session)).toBe(false);
  });

  it('reports either stale service or local age as expired, and still allows Reject', () => {
    const old = { ...binding, submitted_at: 1_800_000_000_000 - 601_000 };
    expect(draftPostPublishProblem(binding, session, 1_800_000_601)).toBe('PROPOSAL_EXPIRED');
    expect(draftPostPublishProblem(old, session, 1_800_000_000)).toBe('PROPOSAL_EXPIRED');
    expect(canRejectDraftPost(old, session)).toBe(true);
  });

  it('checks each write a draft needs before publishing', () => {
    const oldGrant = { info: { capabilities: ['/pub/pubky.app/:rw', '/priv/app.pubchi/v1/:rw'] } };
    const postGrant = { info: { capabilities: ['/pub/social/v1/posts/:w', '/priv/app.pubchi/v1/:rw'] } };
    expect(draftPostPublishProblem(binding, oldGrant, 1_800_000_000)).toBe('PATH_FORBIDDEN');
    expect(draftPostPublishProblem(binding, postGrant, 1_800_000_000)).toBe('PATH_FORBIDDEN');
    const draft = binding.response.draft_post;
    const untagged = { ...binding, response: { ...binding.response, draft_post: { ...draft, tags: [] } } };
    expect(draftPostPublishProblem(untagged, postGrant, 1_800_000_000)).toBeUndefined();
  });

  it('requires public and private capability to publish and only private to reject', () => {
    const privateOnly = { info: { capabilities: ['/priv/app.pubchi/v1/:rw'] } };
    const publicOnly = { info: { capabilities: ['/pub/social/v1/:rw'] } };
    expect(draftPostPublishProblem(binding, privateOnly, 1_800_000_000)).toBe('PATH_FORBIDDEN');
    expect(draftPostPublishProblem(binding, publicOnly, 1_800_000_000)).toBe('PATH_FORBIDDEN');
    expect(canRejectDraftPost(binding, privateOnly)).toBe(true);
    expect(canRejectDraftPost(binding, publicOnly)).toBe(false);
  });
});
