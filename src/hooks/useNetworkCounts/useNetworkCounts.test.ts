import { describe, expect, it } from 'vitest';
import { networkCountsOf } from './useNetworkCounts';

describe('networkCountsOf', () => {
  it('counts followers over the network for its members and the account itself', () => {
    expect(networkCountsOf('member', false)).toBe('counts');
    expect(networkCountsOf('visited', true)).toBe('counts');
    // Nothing loaded yet: the counts that do come are of the network
    expect(networkCountsOf(null, false)).toBe('counts');
  });

  it('knows no follower count of someone outside the network', () => {
    expect(networkCountsOf('visited', false)).toBe('outside.graph');
    expect(networkCountsOf('referenced', false)).toBe('outside.graph');
  });
});
