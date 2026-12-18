import type { MissingUser } from '@synonymdev/pubky-indexer';
import type { Ties } from '@synonymdev/pubky-indexer/social';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexerController } from '@/controllers/indexer/indexer';
import { useReadReason, useReadsLocalIndex } from '@/hooks/useReadSources/useReadSources';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { indexerStatusOf, socialStatsOf } from '@/test-utils/indexer';
import { NetworkSync } from './NetworkSync';

const NOW = Date.UTC(2026, 11, 1, 12);
const MINUTE = 60_000;
const fake = vi.hoisted(() => ({
  status: null as unknown,
  missing: [] as unknown[],
  online: true,
  auth: {
    session: {} as unknown,
    sessionReference: null as unknown,
    restoreStatus: 'ready',
    currentUserPubky: 'viewer-pubky' as string | null,
  },
  names: new Map<string, string>(),
  ties: new Map<string, unknown>(),
  settings: { hops: 2, windowDays: 30, storageLimitMb: 50, savedCopy: true, paused: false },
}));

vi.mock('@/hooks/useReadSources/useReadSources', () => ({
  useReadsLocalIndex: vi.fn(() => true),
  useReadReason: vi.fn(() => 'build'),
  useLocalIndexKeptElsewhere: vi.fn(() => false),
  useReadSourceChoice: vi.fn(() => 'auto'),
  useReadSources: vi.fn(() => ['local']),
}));
// A plain anchor: the details close on the click, the navigation is the router's.
vi.mock('next/link', () => ({
  default: ({ children, href, onClick, ...rest }: React.ComponentProps<'a'>) => (
    <a
      {...rest}
      href={String(href)}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
      }}
    >
      {children}
    </a>
  ),
}));
vi.mock('@/hooks/useNetworkStatus/useNetworkStatus', () => ({ useNetworkStatus: () => fake.online }));
vi.mock('../useNow', () => ({ useNow: () => Date.UTC(2026, 11, 1, 12) }));
vi.mock('../useNetworkStats', () => ({
  useNetworkStats: () => ({
    stats: socialStatsOf(),
    deviceBytes: null,
    countMs: 1,
    counting: false,
    refresh: () => {},
  }),
}));
vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: (select: (state: typeof fake.auth) => unknown) => select(fake.auth),
}));
vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    getLocalIndexStatus: vi.fn(() => fake.status),
    subscribeLocalIndexStatus: vi.fn(() => () => undefined),
    getLocalIndexSettings: vi.fn(() => fake.settings),
    getLocalIndexMissing: vi.fn(() => fake.missing),
    getLocalIndexName: vi.fn((user: string) => fake.names.get(user) ?? null),
    getLocalIndexTies: vi.fn(() => fake.ties),
    getLocalIndexActivity: vi.fn(() => null),
    getLocalIndexHomeservers: vi.fn(() => []),
    getLocalIndexLog: vi.fn(() => []),
    subscribeLocalIndexLog: vi.fn(() => () => undefined),
    getLocalIndexDiagnostics: vi.fn(async () => ({ state: 'idle' })),
    syncLocalIndexNow: vi.fn(async () => {}),
    retryLocalIndexUsers: vi.fn(async () => {}),
    updateLocalIndexSettings: vi.fn(),
    clearLocalIndex: vi.fn(async () => {}),
  },
}));

const missingOf = (user: string, overrides: Partial<MissingUser> = {}): MissingUser => ({
  user,
  reason: 'homeserverFailing',
  homeserver: 'hs-dead',
  error: null,
  triedAt: NOW,
  retryAt: null,
  ...overrides,
});

const followed: Ties = {
  followed: true,
  followedAtMs: null,
  followsYou: false,
  followers: [],
  replies: [],
  shares: [],
  mentions: [],
  tags: [],
  last: null,
  held: { complete: true, sinceMs: null, held: false },
};

const syncing: Partial<IndexerStatus> = {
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
      { done: 18, total: 32 },
    ],
    reach: 3,
    share: 0.44,
    files: { done: 0, total: 0 },
  },
};
const feedReady: Partial<IndexerStatus> = {
  state: 'syncing',
  bodiesPending: true,
  asOf: NOW,
  progress: {
    stage: 'files',
    asked: false,
    again: false,
    steps: [],
    reach: 3,
    share: null,
    files: { done: 8055, total: 37085 },
  },
};
const synced: Partial<IndexerStatus> = { asOf: NOW - 2 * MINUTE };
const delayed: Partial<IndexerStatus> = { asOf: NOW - MINUTE, missingUsers: 1 };
const stale: Partial<IndexerStatus> = { asOf: NOW - 17 * 60 * MINUTE };
const changed: Partial<IndexerStatus> = {
  asOf: NOW - MINUTE,
  missingUsers: 1,
  seedMissing: missingOf('viewer-pubky', {
    reason: 'notOnHomeserver',
    homeserver: 'oqhyabcdefghhuoo',
    previous: '8um7abcdefgh1dty',
  }),
};

function renderSync(
  overrides: Partial<IndexerStatus> | null,
  placement: 'header' | 'mobile' = 'header',
  missing: MissingUser[] = overrides === delayed ? [missingOf('lena-pubky')] : [],
) {
  fake.missing = missing;
  fake.status = overrides === null ? null : indexerStatusOf({ asOf: NOW - 2 * MINUTE, ...overrides });
  return render(<NetworkSync placement={placement} />);
}

const indicator = () => screen.getByTestId('network-sync');
const open = () => fireEvent.click(indicator());
const escape = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

describe('NetworkSync', () => {
  beforeEach(() => {
    fake.online = true;
    fake.names = new Map([['lena-pubky', 'Lena']]);
    fake.ties = new Map([['lena-pubky', followed]]);
    fake.auth = { session: {}, sessionReference: null, restoreStatus: 'ready', currentUserPubky: 'viewer-pubky' };
    vi.mocked(useReadsLocalIndex).mockReturnValue(true);
    vi.mocked(useReadReason).mockReturnValue('build');
  });

  afterEach(() => {
    window.innerWidth = 1024;
  });

  it('shows nothing while Nexus reads', () => {
    vi.mocked(useReadsLocalIndex).mockReturnValue(false);
    const { container } = renderSync(synced);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows nothing for an index that is not the signed-in account’s', () => {
    fake.auth = { ...fake.auth, currentUserPubky: 'someone-else' };
    renderSync(synced);
    expect(screen.queryByTestId('network-sync')).toBeNull();
  });

  it.each<[string, Partial<IndexerStatus>, string, string]>([
    ['syncing', syncing, 'syncing', 'Syncing'],
    ['feed ready', feedReady, 'feedReady', 'Feed ready'],
    ['synced', synced, 'synced', 'Synced'],
    ['missing updates', delayed, 'delayed', 'Some updates are delayed'],
    ['stale feed', stale, 'stale', 'Last synced 17h ago'],
    ['server change', changed, 'changed', 'Your homeserver changed'],
  ])('names the %s state on the ring button', (_name, status, kind, title) => {
    renderSync(status);
    expect(indicator()).toHaveAttribute('data-sync-state', kind);
    expect(screen.getByTestId('network-sync-ring')).toHaveAttribute('data-kind', kind);
    expect(indicator()).toHaveAccessibleName(`${title}. Open sync details`);
  });

  it('maps a device that cannot sync now onto the stale feed: offline, paused, stopped or outdated', () => {
    fake.online = false;
    const { unmount } = renderSync(synced);
    expect(indicator()).toHaveAttribute('data-sync-state', 'stale');
    expect(indicator()).toHaveAttribute('data-network-state', 'offline');
    unmount();
    fake.online = true;
    for (const status of [{ held: true }, { state: 'error' as const }, { outdated: true }]) {
      const view = renderSync({ ...synced, ...status });
      expect(indicator()).toHaveAttribute('data-sync-state', 'stale');
      view.unmount();
    }
  });

  it('exposes the ring’s progress while syncing, and none once synced', () => {
    const { unmount } = renderSync(syncing);
    const bar = screen.getByRole('progressbar', { name: 'Reading your network' });
    expect(bar).toHaveAttribute('aria-valuenow', '44');
    expect(screen.getByTestId('network-sync-ring')).toHaveAttribute('data-percent', '44');
    unmount();
    renderSync(synced);
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('says why it reads the local index in its name, by choice or because the Pubky indexer is not answering', () => {
    vi.mocked(useReadReason).mockReturnValue('failover');
    renderSync(synced);
    expect(indicator()).toHaveAttribute('data-read-reason', 'failover');
    expect(indicator()).toHaveAccessibleName(
      'Synced. The Pubky indexer is not answering, so the app reads from the local index on this device until it is back. Open sync details',
    );
    open();
    expect(screen.getByTestId('network-sync-detail').textContent).toMatch(
      /^Your feed is up to date\. The Pubky indexer/,
    );
  });

  it('opens the sync details as a region, the name saying how to close them', () => {
    renderSync(synced);
    open();
    expect(screen.getByRole('region', { name: 'Sync details' })).toBeInTheDocument();
    expect(indicator()).toHaveAccessibleName('Synced. Close sync details');
    expect(screen.getByTestId('network-sync-title')).toHaveTextContent('Synced');
    expect(screen.getByTestId('network-sync-detail')).toHaveTextContent('Your feed is up to date.');
  });

  it('lists the seven details under Show details, each with its value', () => {
    renderSync(synced);
    open();
    const toggle = screen.getByRole('button', { name: 'Show details' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Hide details' })).toHaveAttribute('aria-expanded', 'true');
    const list = screen.getByRole('region', { name: 'Network details' });
    const rows = within(list).getAllByTestId('network-sync-row');
    expect(rows.map((row) => row.getAttribute('data-row'))).toEqual([
      'reach',
      'history',
      'storage',
      'saved-copy',
      'activity',
      'what-works',
      'developer',
    ]);
    expect(rows[0]).toHaveTextContent('Reach486 people');
    expect(rows[1]).toHaveTextContent('History30 days');
    expect(rows[3]).toHaveTextContent('Saved copyOn');
    expect(rows[5]).toHaveTextContent('What works in P2P');
  });

  it('steps back one layer per Escape: the screen, then the list, then the details, focus returning each time', () => {
    renderSync(synced);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }));
    fireEvent.click(screen.getAllByTestId('network-sync-row')[1]);
    const heading = screen.getByRole('heading', { name: 'History' });
    expect(heading).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Back to Network details' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close sync details' })).toBeInTheDocument();

    escape();
    expect(screen.queryByRole('heading', { name: 'History' })).toBeNull();
    const history = screen.getAllByTestId('network-sync-row')[1];
    expect(history).toHaveFocus();

    escape();
    expect(screen.getByRole('button', { name: 'Show details' })).toHaveFocus();

    escape();
    expect(screen.queryByRole('region', { name: 'Sync details' })).toBeNull();
  });

  it('closes from any screen with its close button', () => {
    renderSync(synced);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }));
    fireEvent.click(screen.getAllByTestId('network-sync-row')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Close sync details' }));
    expect(screen.queryByRole('region', { name: 'Sync details' })).toBeNull();
  });

  it('syncs now and pauses one level down, in Sync activity', () => {
    renderSync(synced);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }));
    fireEvent.click(screen.getAllByTestId('network-sync-row')[4]);
    expect(screen.getByRole('heading', { name: 'Sync activity' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));
    expect(IndexerController.syncLocalIndexNow).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('network-activity-pause'));
    expect(IndexerController.updateLocalIndexSettings).toHaveBeenCalledWith({ paused: true });
  });

  it('opens the whole Network page from Developer details, closing the details', () => {
    renderSync(synced);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }));
    fireEvent.click(screen.getAllByTestId('network-sync-row')[6]);
    const link = screen.getByRole('link', { name: 'Open the Network page' });
    expect(link).toHaveAttribute('href', '/settings/network');
    fireEvent.click(link);
    expect(screen.queryByRole('region', { name: 'Sync details' })).toBeNull();
  });

  it('dims the page under the details on a phone only', () => {
    window.innerWidth = 390;
    const { unmount } = renderSync(synced, 'mobile');
    expect(indicator()).toHaveAttribute('data-placement', 'mobile');
    open();
    expect(screen.getByTestId('network-sync-shade')).toBeInTheDocument();
    unmount();
    window.innerWidth = 1024;
    renderSync(synced, 'header');
    open();
    expect(screen.queryByTestId('network-sync-shade')).toBeNull();
  });

  it('mounts one indicator per viewport', () => {
    window.innerWidth = 1024;
    const { container } = renderSync(synced, 'mobile');
    expect(container).toBeEmptyDOMElement();
  });

  describe('the state’s action', () => {
    it('retries the person missing, says when, and names them on their own screen', () => {
      renderSync(delayed);
      open();
      expect(screen.getByTestId('network-sync-detail')).toHaveTextContent(
        'Couldn’t reach Lena’s server. We will retry automatically in a minute.',
      );
      fireEvent.click(screen.getByRole('button', { name: 'Retry now' }));
      expect(IndexerController.retryLocalIndexUsers).toHaveBeenCalledWith(['lena-pubky']);

      fireEvent.click(screen.getByRole('button', { name: 'View details' }));
      expect(screen.getByRole('heading', { name: 'Lena’s updates' })).toHaveFocus();
      expect(screen.getByRole('button', { name: 'Back to sync details' })).toBeInTheDocument();
      expect(screen.getByText('You follow Lena')).toBeInTheDocument();
      expect(
        screen.getByText('We couldn’t reach their homeserver. You can still read their saved posts.'),
      ).toBeInTheDocument();
      expect(screen.getByText('We’ll try again in a minute.')).toBeInTheDocument();

      escape();
      expect(screen.getByRole('button', { name: 'View details' })).toHaveFocus();
    });

    it('promises no retry in a minute while someone waits out a longer backoff', () => {
      renderSync(delayed, 'header', [missingOf('lena-pubky', { retryAt: NOW + 30 * MINUTE })]);
      open();
      expect(screen.getByTestId('network-sync-detail')).toHaveTextContent('Couldn’t reach Lena’s server.');
      expect(screen.getByTestId('network-sync-detail')).not.toHaveTextContent('in a minute');
      fireEvent.click(screen.getByRole('button', { name: 'View details' }));
      expect(screen.queryByText('Next check')).toBeNull();
    });

    it('counts several people missing, listing each by name or key', () => {
      renderSync(delayed, 'header', [missingOf('lena-pubky'), missingOf('river-pubky')]);
      open();
      expect(screen.getByTestId('network-sync-detail')).toHaveTextContent('Couldn’t reach the servers of 2 people.');
      fireEvent.click(screen.getByRole('button', { name: 'View details' }));
      expect(screen.getByRole('heading', { name: 'Updates from 2 people' })).toBeInTheDocument();
      const people = screen.getByTestId('network-sync-people');
      expect(people).toHaveTextContent('Lena');
      expect(people).toHaveTextContent('RIVE…UBKY');
    });

    it('checks now on a stale feed, and cannot while offline', () => {
      renderSync(stale);
      open();
      expect(screen.getByTestId('network-sync-detail')).toHaveTextContent(
        'You’re seeing saved posts. Newer posts may be missing.',
      );
      fireEvent.click(screen.getByRole('button', { name: 'Check now' }));
      expect(IndexerController.syncLocalIndexNow).toHaveBeenCalled();
    });

    it('cannot check now while offline', () => {
      fake.online = false;
      renderSync(synced);
      open();
      expect(screen.getByRole('button', { name: 'Check now' })).toBeDisabled();
    });

    it('reviews a homeserver change: the previous server, the current one, and what to check first', () => {
      renderSync(changed);
      open();
      expect(screen.getByTestId('network-sync-detail')).toHaveTextContent(
        'You’re seeing saved posts. Check your new server before posting.',
      );
      fireEvent.click(screen.getByRole('button', { name: 'Review connection' }));
      expect(screen.getByRole('region', { name: 'Review connection' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Back to sync details' })).toHaveFocus();
      expect(screen.getAllByTestId('network-sync-server-id').map((id) => id.textContent)).toEqual([
        '8UM7…1DTY',
        'OQHY…HUOO',
      ]);
      expect(screen.getByText('Before you post')).toBeInTheDocument();
      escape();
      expect(screen.getByRole('button', { name: 'Review connection' })).toHaveFocus();
    });
  });
});
