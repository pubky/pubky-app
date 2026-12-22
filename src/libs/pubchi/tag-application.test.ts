import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PubchiAnswerV1 } from '@/libs/pubchi/schemas/answer';
import { tagSuggestionApplyProblem } from './tag-application';

const owner = '4bfmrcuwfq4ksqoupn6wcfxrh5enr1izdeyszmhfrntuf1mzoh5o';
const bot = 'wnpkm7d4c7caym93kzhpamjkn11hu8jdz4m9o3y1x9huopniwuay';
const target = {
  kind: 'user' as const,
  uri: `pubky://${owner}/pub/social/v1/profile.json`,
  snapshot_sha256: 'a'.repeat(64),
};

const answer: PubchiAnswerV1 = {
  schema: 'pubchi-answer',
  version: 1,
  bot,
  owner,
  generated_at: 1_800_000_000,
  run_id: 'run-1',
  purpose: 'ask',
  question: 'Suggest tags for this user',
  summary: 'One suggestion.',
  evidence: [],
  sources: [],
  tool_trace_summary: { tools: [], call_count: 0, truncated: false },
  policy_version: 1,
  section: 'tag_suggestions',
  target,
  tag_suggestions: [
    {
      label: 'pubky-app',
      rationale: 'Public profile evidence.',
      evidence: [target.uri],
      already_applied: false,
      source: 'vocab',
    },
  ],
};

const binding = {
  owner,
  bot,
  servedPurpose: 'ask' as const,
  question: answer.question,
  target,
  submitted_at: 1_800_000_000_000,
  responseRunId: answer.run_id,
  responseSha256: 'b'.repeat(64),
  response: answer,
};

const session = {
  info: { capabilities: ['/pub/social/v1/:rw', '/priv/app.pubchi/v1/:rw'] },
};

describe('tag suggestion apply binding', () => {
  beforeEach(() => vi.setSystemTime(1_800_000_000_000));
  afterEach(() => vi.useRealTimers());

  it('accepts the exact stored response binding with both capability gates', () => {
    expect(tagSuggestionApplyProblem(binding, 0, session, 1_800_000_000)).toBeUndefined();
  });

  it.each([
    { ...answer, target: { ...target, uri: 'pubky://other/pub/social/v1/profile.json' } },
    { ...answer, owner: bot },
    { ...answer, question: 'different' },
    { ...answer, run_id: 'different' },
  ])('rejects answer fields that differ from the stored signed request binding', (response) => {
    expect(tagSuggestionApplyProblem({ ...binding, response }, 0, session, 1_800_000_000)).toBe('SCHEMA_INVALID');
  });

  it('reports either stale service or local age as expired', () => {
    const old = { ...binding, submitted_at: 1_800_000_000_000 - 601_000 };
    expect(tagSuggestionApplyProblem(binding, 0, session, 1_800_000_601)).toBe('PROPOSAL_EXPIRED');
    expect(tagSuggestionApplyProblem(old, 0, session, 1_800_000_000)).toBe('PROPOSAL_EXPIRED');
  });

  it.each([
    [['/pub/pubky.app/:rw', '/priv/app.pubchi/v1/:rw'], 'PATH_FORBIDDEN'],
    [['/priv/app.pubchi/v1/:rw'], 'PATH_FORBIDDEN'],
    [['/pub/social/v1/:rw'], 'PATH_FORBIDDEN'],
    [['/pub/social/v1/tags/:w', '/priv/app.pubchi/v1/:rw'], undefined],
  ])('requires v1 tag writes and private receipt writes: %j', (capabilities, problem) => {
    expect(tagSuggestionApplyProblem(binding, 0, { info: { capabilities } }, 1_800_000_000)).toBe(problem);
  });
});
