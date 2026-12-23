import { describe, expect, it } from 'vitest';
import { asOpaque } from '@/test-utils/type-assertions';
import { correctedSummary } from './corrected-summary';
import type { PubchiAnswerV1 } from './schemas/answer';

const answer = (tool: string, count: number) =>
  asOpaque<PubchiAnswerV1>({
    summary: 'Quiet accounts: Alice (0 followers), Bob (0 followers).',
    evidence: [{ claimant_count: count }],
    tool_trace_summary: { tools: [tool], call_count: 1, truncated: false },
  });

describe('correctedSummary', () => {
  it('drops the counts that the service does not have', () => {
    expect(correctedSummary(answer('stale_follows', 0))).toBe('Quiet accounts: Alice, Bob.');
  });

  it.each([
    ['another tool, where zero is a count', answer('rank_users', 0)],
    ['quiet accounts with real counts', answer('stale_follows', 5)],
  ])('keeps the text for %s', (_name, given) => {
    expect(correctedSummary(given)).toBe(given.summary);
  });
});
