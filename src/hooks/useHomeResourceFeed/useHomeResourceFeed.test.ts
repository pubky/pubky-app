import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TAGGED_AS_FILTER_KEY } from '@/config/feed';
import { useSelectedReachFilter } from '@/hooks/useSelectedReachFilter/useSelectedReachFilter';
import { useHomeStore } from '@/stores/home/home.store';
import { CONTENT, REACH, type ReachType, SORT } from '@/stores/home/home.types';
import { useHomeResourceFeed } from './useHomeResourceFeed';

// A signed-in viewer, unless a case signs out
const viewer = vi.hoisted(() => ({ isAuthenticated: true }));
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({ isAuthenticated: viewer.isAuthenticated }),
}));

// A configured Pinakes, serving My network (`wot_2`) unless a case turns either off
const pinakes = vi.hoisted(() => ({ configured: true, reachSetServed: true }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => pinakes.configured,
  isPinakesReachSetServed: () => pinakes.configured && pinakes.reachSetServed,
}));

describe('useHomeResourceFeed', () => {
  beforeEach(() => {
    viewer.isAuthenticated = true;
    pinakes.configured = true;
    pinakes.reachSetServed = true;
  });

  afterEach(() => {
    useHomeStore.setState({
      reach: REACH.ALL,
      sort: SORT.TIMELINE,
      taggedAsActive: false,
      profileTags: [],
      content: CONTENT.ALL,
    });
  });

  it('defaults External resources with Reach = All to Popular (total_engagement) instead of timeline', () => {
    useHomeStore.setState({ reach: REACH.ALL, sort: SORT.TIMELINE });

    expect(renderHook(() => useHomeResourceFeed()).result.current).toEqual({
      tags: [],
      reach: REACH.ALL,
      sort: SORT.ENGAGEMENT,
    });
  });

  it('keeps the Home sort for narrower reaches such as Following or My network', () => {
    useHomeStore.setState({ reach: REACH.FOLLOWING, sort: SORT.ENGAGEMENT });
    expect(renderHook(() => useHomeResourceFeed()).result.current).toEqual({
      tags: [],
      reach: REACH.FOLLOWING,
      sort: SORT.ENGAGEMENT,
    });

    useHomeStore.setState({ reach: REACH.FOLLOWING, sort: SORT.TIMELINE });
    expect(renderHook(() => useHomeResourceFeed()).result.current).toEqual({
      tags: [],
      reach: REACH.FOLLOWING,
      sort: SORT.TIMELINE,
    });
  });

  it('reads Tagged as over My network as All, which the filter shows', () => {
    useHomeStore.setState({ reach: REACH.NETWORK, taggedAsActive: true, profileTags: ['dev'] });
    expect(renderHook(() => useHomeResourceFeed()).result.current.reach).toBe(REACH.ALL);

    useHomeStore.setState({ taggedAsActive: false });
    expect(renderHook(() => useHomeResourceFeed()).result.current.reach).toBe(REACH.NETWORK);
  });

  it.each<ReachType>([REACH.FOLLOWING, REACH.FRIENDS])(
    'reads Tagged as over %s as All, and keeps the post selection for the way back',
    (priorReach) => {
      const { setReach, setTaggedAsActive, addProfileTag, setContent } = useHomeStore.getState();
      act(() => {
        setReach(priorReach);
        setTaggedAsActive(true);
        addProfileTag('dev');
        setContent(CONTENT.RESOURCES);
      });

      expect(renderHook(() => useHomeResourceFeed()).result.current).toMatchObject({
        reach: REACH.ALL,
        sort: SORT.ENGAGEMENT,
      });

      act(() => setContent(CONTENT.ALL));
      expect(useHomeStore.getState()).toMatchObject({ reach: priorReach, taggedAsActive: true, profileTags: ['dev'] });
      expect(renderHook(() => useSelectedReachFilter()).result.current).toBe(TAGGED_AS_FILTER_KEY);
    },
  );

  it('reads Me, which the resource search has no counterpart for, as All', () => {
    useHomeStore.setState({ reach: REACH.ME });
    expect(renderHook(() => useHomeResourceFeed()).result.current.reach).toBe(REACH.ALL);
  });

  it('reads My network as All where Pinakes does not serve it', () => {
    pinakes.reachSetServed = false;
    useHomeStore.setState({ reach: REACH.NETWORK });
    expect(renderHook(() => useHomeResourceFeed()).result.current.reach).toBe(REACH.ALL);
  });

  it('reads every reach as All without Pinakes, whose stream is from everyone', () => {
    pinakes.configured = false;
    useHomeStore.setState({ reach: REACH.FOLLOWING });
    expect(renderHook(() => useHomeResourceFeed()).result.current.reach).toBe(REACH.ALL);
  });
});
