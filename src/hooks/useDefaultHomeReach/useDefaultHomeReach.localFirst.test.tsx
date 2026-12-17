import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useStreamIdFromFilters } from '@/hooks/useStreamIdFromFilters/useStreamIdFromFilters';
import { PostStreamTypes } from '@/models/stream/post/postStream.types';
import type { NexusUserCounts } from '@/services/nexus/nexus.types';
import type { AuthStore } from '@/stores/auth/auth.types';
import { useHomeStore } from '@/stores/home/home.store';
import { homeInitialState, REACH } from '@/stores/home/home.types';
import { mockSession } from '@/test-utils/pubky';
import { mockAuthStore } from '@/test-utils/stores';

// Home's stream through the real counts hooks: only the local database, the fetch and the index are stood in for.
const local = vi.hoisted(() => ({ counts: undefined as NexusUserCounts | null | undefined }));

vi.mock('@/hooks/useLocalFirstQuery/useSharedLiveQuery', () => ({
  useSharedLiveQuery: (key: string | null) => (key === null ? null : local.counts),
}));

vi.mock('@/controllers/user/user', () => ({
  UserController: {
    getCounts: vi.fn(() => Promise.resolve(local.counts ?? null)),
    fetchCounts: vi.fn(() => new Promise(() => {})),
  },
}));

vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: { subscribeLocalIndexAnswers: () => () => {} },
}));

vi.mock('@/stores/notification/notification.store', () => ({
  useNotificationStore: (selector: (state: { selectUnread: () => number }) => number) =>
    selector({ selectUnread: () => 0 }),
}));

vi.mock('@/hooks/useReachGates/useReachGates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useReachGates/useReachGates')>()),
  useReachGates: () => new Map(),
}));

vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: (selector: (state: AuthStore) => unknown) =>
    selector(
      mockAuthStore({
        currentUserPubky: 'viewer-pubky',
        hasHydrated: true,
        session: mockSession(),
        restoreStatus: 'ready',
      }),
    ),
}));

const counts = (following: number): NexusUserCounts =>
  ({
    tagged: 0,
    tags: 0,
    unique_tags: 0,
    posts: 0,
    replies: 0,
    collections: 0,
    following,
    followers: 0,
    friends: 0,
  }) as NexusUserCounts;

describe('Home stream and the default reach, through the local-first counts', () => {
  beforeEach(() => {
    local.counts = undefined;
    useHomeStore.setState({ ...homeInitialState, hasHydrated: true });
  });

  it('reads no stream while the local read of the counts is pending', () => {
    const { result } = renderHook(() => useStreamIdFromFilters());

    expect(result.current).toBeUndefined();
  });

  it('reads All at once when the counts are not stored and their fetch never settles', () => {
    local.counts = null;

    const { result } = renderHook(() => useStreamIdFromFilters());

    expect(result.current).toBe(PostStreamTypes.TIMELINE_ALL_ALL);
  });

  it('reads My network first when the stored counts qualify', () => {
    local.counts = counts(5);

    const { result } = renderHook(() => useStreamIdFromFilters());

    expect(useHomeStore.getState().reach).toBe(REACH.NETWORK);
    expect(result.current).toBeDefined();
    expect(result.current).not.toBe(PostStreamTypes.TIMELINE_ALL_ALL);
  });

  it('switches to My network when qualifying counts are stored after All was read', () => {
    local.counts = null;
    const { result, rerender } = renderHook(() => useStreamIdFromFilters());
    expect(result.current).toBe(PostStreamTypes.TIMELINE_ALL_ALL);

    local.counts = counts(5);
    rerender();

    expect(useHomeStore.getState().reach).toBe(REACH.NETWORK);
    expect(result.current).not.toBe(PostStreamTypes.TIMELINE_ALL_ALL);
  });
});
