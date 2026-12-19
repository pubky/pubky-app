import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TAGGED_AS_FILTER_KEY } from '@/config/feed';
import { REACH, type ReachType } from '@/stores/home/home.types';
import { useSelectedReachFilter } from './useSelectedReachFilter';

const mockState = {
  reach: REACH.ALL as ReachType,
  taggedAsActive: false,
  profileTags: [] as string[],
  isAuthenticated: true,
};

vi.mock('@/stores/home/home.store', () => ({
  useHomeStore: (selector: (state: typeof mockState) => unknown) => selector(mockState),
}));

vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({ isAuthenticated: mockState.isAuthenticated }),
}));

// A configured Pinakes that does not serve My network (`wot_2`), unless a case turns it off
const pinakes = vi.hoisted(() => ({ configured: true }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => pinakes.configured,
  isPinakesReachSetServed: () => false,
}));

describe('useSelectedReachFilter', () => {
  beforeEach(() => {
    mockState.reach = REACH.ALL;
    mockState.taggedAsActive = false;
    mockState.profileTags = [];
    mockState.isAuthenticated = true;
    pinakes.configured = true;
  });

  it('returns the persisted reach', () => {
    mockState.reach = REACH.NETWORK;

    const { result } = renderHook(() => useSelectedReachFilter());

    expect(result.current).toBe(REACH.NETWORK);
  });

  it('returns Tagged as while the tagged-as filter is active with profile tags', () => {
    mockState.reach = REACH.NETWORK;
    mockState.taggedAsActive = true;
    mockState.profileTags = ['bitcoiner'];

    const { result } = renderHook(() => useSelectedReachFilter());

    expect(result.current).toBe(TAGGED_AS_FILTER_KEY);
  });

  it('ignores tagged-as without profile tags', () => {
    mockState.reach = REACH.FRIENDS;
    mockState.taggedAsActive = true;

    const { result } = renderHook(() => useSelectedReachFilter());

    expect(result.current).toBe(REACH.FRIENDS);
  });

  it('forces All for signed-out visitors', () => {
    mockState.isAuthenticated = false;
    mockState.reach = REACH.NETWORK;
    mockState.taggedAsActive = true;
    mockState.profileTags = ['bitcoiner'];

    const { result } = renderHook(() => useSelectedReachFilter());

    expect(result.current).toBe(REACH.ALL);
  });

  describe('for External resources', () => {
    it('keeps a reach they are searched in', () => {
      mockState.reach = REACH.FRIENDS;

      expect(renderHook(() => useSelectedReachFilter({ resources: true })).result.current).toBe(REACH.FRIENDS);
    });

    it.each([
      ['Tagged as', { reach: REACH.FOLLOWING, taggedAsActive: true, profileTags: ['bitcoiner'] }],
      ['Me', { reach: REACH.ME }],
      ['My network, which this Pinakes does not serve', { reach: REACH.NETWORK }],
    ])('reads %s as All, the selection kept for posts', (_label, state) => {
      Object.assign(mockState, state);

      expect(renderHook(() => useSelectedReachFilter({ resources: true })).result.current).toBe(REACH.ALL);
      expect(renderHook(() => useSelectedReachFilter()).result.current).not.toBe(REACH.ALL);
    });

    it('reads every reach as All without Pinakes', () => {
      pinakes.configured = false;
      mockState.reach = REACH.FOLLOWING;

      expect(renderHook(() => useSelectedReachFilter({ resources: true })).result.current).toBe(REACH.ALL);
    });
  });
});
