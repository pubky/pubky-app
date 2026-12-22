import { describe, expect, it } from 'vitest';
import { effectiveTier, effectiveTierReason } from './effective-tier';

describe('effectiveTier', () => {
  it.each([
    ['read-only', 'read-only', true, 'read-only'],
    ['assisted', 'assisted', true, 'assisted'],
    ['autonomous', 'assisted', true, 'assisted'],
    ['assisted', 'assisted', false, 'read-only'],
    ['autonomous', 'assisted', false, 'read-only'],
  ] as const)('caps %s at %s with session coverage=%s', (desired, ceiling, sessionCoversPubchi, expected) => {
    expect(effectiveTier({ desired, ceiling, sessionCoversPubchi })).toBe(expected);
  });

  it.each([
    ['assisted', true, undefined],
    ['read-only', false, undefined],
    ['assisted', false, 'needs-approval'],
    ['autonomous', true, 'not-available'],
  ] as const)('explains a lower level for %s with session coverage=%s', (desired, sessionCoversPubchi, reason) => {
    expect(effectiveTierReason({ desired, ceiling: 'assisted', sessionCoversPubchi })).toBe(reason);
  });
});
