import { describe, expect, it } from 'vitest';
import { TAGGED_AS_FILTER_KEY } from '@/config/feed';
import { REACH, type ReachFilterValue } from '@/stores/home/home.types';
import { servableReach } from './useReachGates';

describe('servableReach', () => {
  const gated = new Map<ReachFilterValue, true>([
    [REACH.NETWORK, true],
    [TAGGED_AS_FILTER_KEY, true],
  ]);

  it('shows All in place of a reach the setting cannot serve', () => {
    expect(servableReach(REACH.NETWORK, gated)).toBe(REACH.ALL);
    expect(servableReach(TAGGED_AS_FILTER_KEY, gated)).toBe(REACH.ALL);
  });

  it('keeps every reach the setting serves', () => {
    expect(servableReach(REACH.FOLLOWING, gated)).toBe(REACH.FOLLOWING);
    expect(servableReach(REACH.NETWORK, new Map())).toBe(REACH.NETWORK);
  });
});
