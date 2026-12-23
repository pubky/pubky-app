import type { PubchiAnswerV1 } from './schemas/answer';

/**
 * The text of an answer without what is not true in it. The service has no follower counts for quiet accounts and
 * writes "(0 followers)" after every name, so that goes when none of the evidence has a count.
 */
export function correctedSummary({ summary, evidence, tool_trace_summary: trace }: PubchiAnswerV1): string {
  const missingCounts =
    trace.tools.includes('stale_follows') && evidence.every(({ claimant_count: count }) => count === 0);
  return missingCounts ? summary.replaceAll(' (0 followers)', '') : summary;
}
