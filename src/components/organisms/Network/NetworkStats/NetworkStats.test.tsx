import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { PersonStats, RecordCounts, SocialStats } from '@/libs/indexer/social';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { NetworkStats } from './NetworkStats';

const fake = vi.hoisted(() => ({
  status: null as unknown,
  stats: null as unknown,
  statusListeners: new Set<() => void>(),
  changeListeners: new Set<() => void>(),
}));

vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    getLocalIndexStatus: vi.fn(() => fake.status),
    subscribeLocalIndexStatus: vi.fn((listener: () => void) => {
      fake.statusListeners.add(listener);
      return () => fake.statusListeners.delete(listener);
    }),
    subscribeLocalIndexChanges: vi.fn((listener: () => void) => {
      fake.changeListeners.add(listener);
      return () => fake.changeListeners.delete(listener);
    }),
    getLocalIndexStats: vi.fn(() => Promise.resolve(fake.stats)),
    getDeviceStorageUsage: vi.fn(() => Promise.resolve(3 * 1024 * 1024)),
    syncLocalIndexNow: vi.fn(),
  },
}));
vi.mock('@/organisms/AvatarWithFallback/AvatarWithFallback', () => ({ AvatarWithFallback: () => null }));

const counts = (overrides: Partial<RecordCounts> = {}): RecordCounts => ({
  posts: 0,
  replies: 0,
  reposts: 0,
  postTags: 0,
  userTags: 0,
  otherTags: 0,
  follows: 0,
  profiles: 0,
  files: 0,
  waiting: 0,
  tombstones: 0,
  estimatedBytes: 0,
  ...overrides,
});

const person = (
  user: string,
  name: string,
  hop: number,
  records: Partial<RecordCounts>,
  state: PersonStats['state'] = 'ok',
): PersonStats => ({
  user,
  hop,
  homeserver: 'hs-one',
  name,
  records: counts(records),
  oldestMs: null,
  newestMs: null,
  historyComplete: true,
  state,
});

const NOW = Date.UTC(2026, 11, 1, 12);

const STATS: SocialStats = {
  seed: 'viewer',
  atMs: NOW,
  people: 3,
  totals: counts({
    posts: 5,
    replies: 2,
    reposts: 1,
    postTags: 4,
    userTags: 1,
    follows: 3,
    profiles: 3,
    estimatedBytes: 4096,
  }),
  hops: [
    { hop: 0, people: 1, records: counts({ posts: 1, follows: 2, profiles: 1 }) },
    {
      hop: 1,
      people: 2,
      records: counts({ posts: 4, replies: 2, reposts: 1, postTags: 4, userTags: 1, follows: 1, profiles: 2 }),
    },
  ],
  persons: [
    person('viewer', 'Viewer', 0, { posts: 1, follows: 2, profiles: 1, estimatedBytes: 600 }),
    person('alice', 'Alice', 1, { posts: 3, replies: 2, postTags: 1, profiles: 1, estimatedBytes: 2500 }),
    person(
      'bob',
      'Bob',
      1,
      { posts: 1, reposts: 1, postTags: 3, userTags: 1, follows: 1, profiles: 1, estimatedBytes: 996 },
      'unreachable',
    ),
  ],
  homeservers: [
    {
      homeserver: 'hs-one',
      people: 3,
      records: 22,
      state: 'ok',
      failures: 0,
      retryAtMs: null,
      newestEventMs: NOW - 3 * 60_000,
    },
  ],
  feeds: [
    { feed: 'me', posts: 1 },
    { feed: 'following', posts: 5 },
  ],
  visits: { kinds: [{ kind: 'user', held: 2, limit: 50 }], records: counts({ posts: 4 }) },
  leftover: counts(),
};

const statusOf = (overrides: Partial<IndexerStatus> = {}): IndexerStatus => ({
  state: 'idle',
  seed: 'viewer',
  lastSyncAt: null,
  lastError: null,
  stats: {
    usersPerHop: [1, 2],
    homeserversSeen: 1,
    homeserversFailed: 0,
    lookups: 3,
    streamRequests: 2,
    bodyRequests: 9,
    events: 30,
  },
  firstSyncPending: false,
  bodiesPending: false,
  bodiesFailing: [],
  failedHomeservers: [],
  unresolvedUsers: [],
  syncFailed: false,
  asOf: NOW,
  packetsUnverifiable: false,
  ...overrides,
});

const names = () => screen.getAllByTestId('network-person-name').map((name) => name.textContent);

describe('NetworkStats', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fake.status = null;
    fake.stats = STATS;
    fake.statusListeners.clear();
    fake.changeListeners.clear();
  });

  it('says so while this tab runs no index, and counts nothing', () => {
    render(<NetworkStats />);

    expect(screen.getByText('The local index is not running in this tab.')).toBeInTheDocument();
    expect(IndexerController.getLocalIndexStats).not.toHaveBeenCalled();
  });

  it('shows the headline figures, the hops and the state in the index’s words', async () => {
    fake.status = statusOf();
    render(<NetworkStats />);
    expect(screen.getByTestId('network-stats-loading')).toBeInTheDocument();

    expect(await screen.findByTestId('network-figure-people')).toHaveTextContent('3');
    expect(screen.getByTestId('network-figure-posts')).toHaveTextContent('8');
    expect(screen.getByTestId('network-figure-tags')).toHaveTextContent('5');
    expect(screen.getByTestId('network-figure-device')).toHaveTextContent('3 MB');
    expect(screen.getByTestId('network-state')).toHaveTextContent('Up to date, 1 person unreachable');
    expect(screen.getByTestId('network-hop-1')).toHaveTextContent('People you follow');
    expect(screen.getByTestId('network-hop-1')).toHaveTextContent('2 people');
    expect(
      screen.getByRole('img', { name: /You: \d+% of records, People you follow: \d+% of records/ }),
    ).toBeInTheDocument();
  });

  it('sorts people by size by default, by hop, and finds them by name', async () => {
    fake.status = statusOf();
    render(<NetworkStats />);
    await screen.findByTestId('network-people');

    expect(names()).toEqual(['Alice', 'Bob', 'Viewer']);
    expect(screen.getByText('Unreachable')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hop' }));
    expect(names()).toEqual(['Viewer', 'Alice', 'Bob']);

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search people' }), { target: { value: 'bo' } });
    expect(names()).toEqual(['Bob']);
    expect(screen.getByText('Showing 1 of 1')).toBeInTheDocument();
  });

  it('counts again a few seconds after the index changes, keeping the last count on screen', async () => {
    vi.useFakeTimers();
    try {
      fake.status = statusOf({ state: 'syncing' });
      render(<NetworkStats />);
      await act(async () => {
        await vi.runOnlyPendingTimersAsync();
      });
      expect(IndexerController.getLocalIndexStats).toHaveBeenCalledOnce();
      expect(screen.getByTestId('network-state')).toHaveTextContent('Reading your network, 3 people so far');

      act(() => {
        for (const listener of fake.changeListeners) listener();
        for (const listener of fake.changeListeners) listener();
      });
      expect(screen.getByTestId('network-figure-people')).toHaveTextContent('3');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
      expect(IndexerController.getLocalIndexStats).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
