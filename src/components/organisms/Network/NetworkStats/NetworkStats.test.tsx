import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { HomeserverFacts, IndexEvent, LogEntry, MissingUser } from '@/libs/indexer';
import type { PersonStats, RecordCounts, SocialStats } from '@/libs/indexer/social';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { indexerStatusOf } from '@/test-utils/indexer';
import { NetworkStats } from './NetworkStats';

const fake = vi.hoisted(() => ({
  status: null as unknown,
  stats: null as unknown,
  log: [] as unknown[],
  missing: [] as unknown[],
  homeservers: [] as unknown[],
  statusListeners: new Set<() => void>(),
  changeListeners: new Set<() => void>(),
  logListeners: new Set<() => void>(),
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
    subscribeLocalIndexLog: vi.fn((listener: () => void) => {
      fake.logListeners.add(listener);
      return () => fake.logListeners.delete(listener);
    }),
    getLocalIndexLog: vi.fn(() => fake.log),
    getLocalIndexMissing: vi.fn(() => fake.missing),
    getLocalIndexName: vi.fn(() => null),
    getLocalIndexHomeservers: vi.fn(() => fake.homeservers),
    getLocalIndexDiagnostics: vi.fn(() => Promise.resolve({ log: fake.log })),
    getLocalIndexStats: vi.fn(() => Promise.resolve(fake.stats)),
    getDeviceStorageUsage: vi.fn(() => Promise.resolve(3 * 1024 * 1024)),
    syncLocalIndexNow: vi.fn(),
    retryLocalIndexUsers: vi.fn(),
    getLocalIndexActivity: vi.fn(() => null),
    // A visitor's page: no controls.
    getLocalIndexSettings: vi.fn(() => null),
    fetchNookWriter: vi.fn(() => Promise.resolve(null)),
    startNookEnrollment: vi.fn(),
  },
}));
const nook = vi.hoisted(() => ({ url: undefined as string | undefined }));
vi.mock('@/libs/runtime-config/runtime-config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/libs/runtime-config/runtime-config')>()),
  getNookUrl: () => nook.url,
}));
vi.mock('@/organisms/AvatarWithFallback/AvatarWithFallback', () => ({ AvatarWithFallback: () => null }));
const copied = vi.hoisted(() => vi.fn((_text: string) => Promise.resolve(true)));
// Relative times are read against the fixtures' clock.
vi.mock('../useNow', () => ({ useNow: () => Date.UTC(2026, 11, 1, 12) }));
vi.mock('@/hooks/useCopyToClipboard/useCopyToClipboard', () => ({
  useCopyToClipboard: () => ({ copyToClipboard: copied }),
}));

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
  older: 0,
  tombstones: 0,
  estimatedBytes: 0,
  windowedBytes: 0,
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
  next: { hop: 2, people: 40, unknown: 0, capped: false },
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

const DEVELOPER_KEY = 'pubky-network-developer-details';

const statusOf = (overrides: Partial<IndexerStatus> = {}): IndexerStatus =>
  indexerStatusOf({ seed: 'viewer', lastSyncAt: NOW, asOf: NOW, ...overrides });

const entry = (at: number, event: IndexEvent, seq = at): LogEntry => ({ ...event, at, seq });

const names = () => screen.getAllByTestId('network-person-name').map((name) => name.textContent);

describe('NetworkStats', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fake.status = null;
    fake.stats = STATS;
    fake.log = [];
    fake.missing = [];
    fake.homeservers = [];
    fake.statusListeners.clear();
    fake.changeListeners.clear();
    nook.url = undefined;
    // The developer's sections, as a person who opened their fold once finds them
    window.localStorage.setItem(DEVELOPER_KEY, 'open');
  });

  it('says so while this tab runs no index, and counts nothing', () => {
    render(<NetworkStats />);

    expect(screen.getByText('This tab is not reading your network.')).toBeInTheDocument();
    expect(IndexerController.getLocalIndexStats).not.toHaveBeenCalled();
  });

  it('shows the headline figures, the hops and the state in the index’s words', async () => {
    fake.status = statusOf({ unresolvedUsers: ['bob'], missingUsers: 1 });
    render(<NetworkStats />);
    expect(screen.getByTestId('network-stats-loading')).toBeInTheDocument();

    // People leave the account out, as every surface counts them; what is stored is what the limit governs.
    expect(await screen.findByTestId('network-figure-people')).toHaveTextContent('2');
    expect(screen.getByTestId('network-figures')).toHaveTextContent('and you, on 1 homeserver');
    expect(screen.getByTestId('network-figure-posts')).toHaveTextContent('8');
    expect(screen.getByTestId('network-figure-tags')).toHaveTextContent('5');
    expect(screen.getByTestId('network-figure-stored')).toHaveTextContent('4 KB');
    expect(screen.getByTestId('network-figures')).toHaveTextContent('no storage limit');
    expect(screen.getByTestId('network-state')).toHaveTextContent('Partial, 1 person missing');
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
      fake.status = statusOf({
        state: 'syncing',
        firstSyncPending: true,
        syncedBefore: false,
        asOf: null,
        progress: {
          stage: 'users',
          asked: false,
          again: false,
          steps: [
            { done: 1, total: 1 },
            { done: 1, total: 2 },
          ],
          reach: 3,
          share: 0.5,
          files: { done: 0, total: 0 },
        },
      });
      render(<NetworkStats />);
      await act(async () => {
        await vi.runOnlyPendingTimersAsync();
      });
      expect(IndexerController.getLocalIndexStats).toHaveBeenCalledOnce();
      expect(screen.getByTestId('network-state')).toHaveTextContent('Reading your network, step 2 of 3');
      expect(screen.getByTestId('network-activity-now')).toHaveTextContent(
        'Step 2 of 3: People you follow, 1 of 2 read',
      );

      act(() => {
        for (const listener of fake.changeListeners) listener();
        for (const listener of fake.changeListeners) listener();
      });
      expect(screen.getByTestId('network-figure-people')).toHaveTextContent('2');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
      expect(IndexerController.getLocalIndexStats).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('links the sections for people, then one fold for developers', async () => {
    fake.status = statusOf();
    render(<NetworkStats />);
    const anchors = () =>
      Array.from(screen.getByTestId('network-section-nav').querySelectorAll('a'), (a) => a.getAttribute('href'));
    expect(anchors()).toEqual(['#what-works', '#overview', '#controls', '#activity', '#missing', '#developer']);

    await screen.findByTestId('network-people');
    for (const href of anchors()) expect(document.getElementById(href?.slice(1) ?? '')).not.toBeNull();
  });

  it('offers the deploy\u2019s Nook to a signed-in user, after Missing', async () => {
    nook.url = 'https://nook.example.com';
    fake.status = statusOf();
    render(<NetworkStats />);
    const anchors = () =>
      Array.from(screen.getByTestId('network-section-nav').querySelectorAll('a'), (a) => a.getAttribute('href'));
    expect(anchors()).toEqual([
      '#what-works',
      '#overview',
      '#controls',
      '#activity',
      '#missing',
      '#nook',
      '#developer',
    ]);

    expect(await screen.findByTestId('network-nook-connect')).toBeTruthy();
    expect(IndexerController.fetchNookWriter).toHaveBeenCalledOnce();
  });

  it('offers no Nook to a visitor, nor on a deploy without one', () => {
    nook.url = 'https://nook.example.com';
    fake.status = statusOf({ seed: null });
    const { unmount } = render(<NetworkStats />);
    expect(screen.queryByTestId('network-section-nook')).toBeNull();
    unmount();

    nook.url = undefined;
    fake.status = statusOf();
    render(<NetworkStats />);
    expect(screen.queryByTestId('network-section-nook')).toBeNull();
    expect(IndexerController.fetchNookWriter).not.toHaveBeenCalled();
  });

  it('keeps the developer fold closed until opened, then as the person left it', async () => {
    window.localStorage.removeItem(DEVELOPER_KEY);
    fake.status = statusOf();
    const { unmount } = render(<NetworkStats />);
    expect(screen.queryByTestId('network-log')).toBeNull();
    expect(screen.getByTestId('network-developer-toggle')).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(screen.getByTestId('network-developer-toggle'));
    expect(await screen.findByTestId('network-log')).toBeInTheDocument();
    unmount();

    render(<NetworkStats />);
    expect(await screen.findByTestId('network-log')).toBeInTheDocument();
  });

  it('says how many could not be read, names the first, and links to the page that shows each', async () => {
    const missing: MissingUser[] = ['bob', 'ghost', 'shade'].map((user) => ({
      user,
      reason: 'noPacket',
      homeserver: null,
      error: null,
      triedAt: NOW,
      retryAt: null,
    }));
    fake.missing = missing;
    fake.status = statusOf({ unresolvedUsers: ['bob', 'ghost', 'shade'], missingUsers: 3 });
    render(<NetworkStats />);
    await screen.findByTestId('network-people');

    expect(screen.getByTestId('network-missing')).toHaveTextContent(
      '3 people could not be read: Bob, GHOST and 1 more.',
    );
    expect(screen.getByTestId('network-missing-open')).toHaveAttribute('href', '/settings/network/missing');
  });

  it('says so when everyone could be read, in the tab that reads and in the others alike', () => {
    fake.status = statusOf();
    const { unmount } = render(<NetworkStats />);
    expect(screen.getByTestId('network-missing')).toHaveTextContent('Everyone in your network could be read');
    unmount();

    fake.status = statusOf({ reader: 'tab' });
    render(<NetworkStats />);
    expect(screen.getByTestId('network-missing')).toHaveTextContent('Everyone in your network could be read');
    expect(screen.getByTestId('network-activity-now')).toHaveTextContent('Another tab on this device does the reading');
  });

  it('adds when each homeserver last answered, how fast, and an error still standing', async () => {
    const facts: HomeserverFacts[] = [
      {
        homeserver: 'hs-one',
        users: 3,
        lastReadAt: NOW - 60_000,
        lastError: 'timeout',
        lastErrorAt: NOW - 30_000,
        lastRefusedAt: null,
        medianMs: 140,
        backoffUntil: null,
        answering: false,
      },
    ];
    fake.homeservers = facts;
    fake.status = statusOf();
    render(<NetworkStats />);

    const row = await screen.findByTestId('network-homeserver');
    expect(row).toHaveTextContent('read 1 minute ago');
    expect(row).toHaveTextContent('median 140 ms');
    expect(screen.getByTestId('network-homeserver-error')).toHaveTextContent('timeout');
  });

  it('lists the lookup relays, one asked to slow down, and a homeserver that refused lately', async () => {
    fake.homeservers = [
      {
        homeserver: 'hs-one',
        users: 3,
        lastReadAt: NOW - 5_000,
        lastError: null,
        lastErrorAt: null,
        lastRefusedAt: NOW - 10_000,
        medianMs: 140,
        backoffUntil: null,
        answering: true,
      },
    ] satisfies HomeserverFacts[];
    fake.status = statusOf({
      relays: [
        { relay: 'https://pkarr.one', refusing: false, nextAt: null },
        { relay: 'https://pkarr.two', refusing: true, nextAt: NOW + 4_000 },
      ],
    });
    render(<NetworkStats />);

    const relays = await screen.findAllByTestId('network-relay');
    expect(relays.map((row) => row.textContent)).toEqual([
      expect.stringContaining('pkarr.oneAnswering'),
      expect.stringContaining('pkarr.twoAsked to slow down'),
    ]);
    expect(screen.getByTestId('network-homeserver')).toHaveTextContent('asked to slow down just now');
  });

  it('says the saved copy is refused for this session', async () => {
    const error = Object.assign(new Error('your storage refused this session (401)'), { name: 'StorageRefusedError' });
    fake.status = statusOf({
      savedIndex: {
        appliedFiles: 0,
        refusedFiles: 0,
        pendingFiles: 1,
        lastSavedAt: null,
        error,
        knownBytes: 0,
        loading: false,
      },
    });
    render(<NetworkStats />);

    expect(await screen.findByTestId('network-saved-copy')).toHaveTextContent('Your storage refused this session');
  });

  it('shows the log newest first, filters it, and copies the diagnostics', async () => {
    fake.log = [
      entry(NOW - 3000, { kind: 'sync.started', asked: false }, 1),
      entry(NOW - 2000, { kind: 'homeserver.failed', homeserver: 'hs-two-key', error: 'refused', retryAt: null }, 2),
      entry(
        NOW - 1000,
        {
          kind: 'sync.ended',
          ok: true,
          people: 2,
          homeservers: 2,
          failedHomeservers: 1,
          unresolvedUsers: 0,
          requests: 12,
          durationMs: 2000,
        },
        3,
      ),
    ];
    // The last sync rows are the reading tab's report, which carries the entry its log closed.
    fake.status = statusOf({ lastSync: fake.log[2] as IndexerStatus['lastSync'] });
    render(<NetworkStats />);

    const kinds = () => screen.getAllByTestId('network-log-entry').map((row) => row.getAttribute('data-kind'));
    expect(kinds()).toEqual(['sync.ended', 'homeserver.failed', 'sync.started']);
    expect(screen.getAllByTestId('network-log-entry')[0]).toHaveTextContent(
      'Sync ended in 2 s: 2 people and you on 2 homeservers, 1 not answering, 12 requests',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Homeservers' }));
    expect(kinds()).toEqual(['homeserver.failed']);

    fireEvent.click(screen.getByRole('button', { name: 'Copy diagnostics' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(copied).toHaveBeenCalledOnce();
    expect(JSON.parse(String(copied.mock.lastCall?.[0]))).toEqual({ log: JSON.parse(JSON.stringify(fake.log)) });
    expect(screen.getByTestId('network-activity-last')).toHaveTextContent('Requests in last sync12');
  });

  it('keeps the raw counters folded until asked', () => {
    fake.status = statusOf();
    render(<NetworkStats />);
    expect(screen.queryByTestId('local-index-stats')).toBeNull();

    fireEvent.click(screen.getByTestId('network-advanced-toggle'));
    expect(screen.getByTestId('local-index-stats')).toHaveTextContent('Stream requests9');
    expect(screen.getByTestId('local-index-stats')).toHaveTextContent('Store generation');
  });
});
