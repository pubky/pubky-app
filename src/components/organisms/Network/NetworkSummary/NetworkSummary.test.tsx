import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { HomeserverFacts, MissingUser } from '@/libs/indexer';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { indexerStatusOf } from '@/test-utils/indexer';
import { NetworkSummary } from './NetworkSummary';

const NOW = Date.UTC(2026, 11, 1, 12);
const fake = vi.hoisted(() => ({
  status: null as unknown,
  online: true,
  missing: [] as unknown[],
  homeservers: [] as unknown[],
  sync: null as null | { resolve: () => void },
  names: new Map<string, string>(),
  reason: 'build',
}));

vi.mock('@/hooks/useReadSources/useReadSources', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useReadSources/useReadSources')>()),
  useReadReason: () => fake.reason,
}));

vi.mock('@/hooks/useNetworkStatus/useNetworkStatus', () => ({ useNetworkStatus: () => fake.online }));
vi.mock('../useNow', () => ({ useNow: () => Date.UTC(2026, 11, 1, 12) }));
vi.mock('../NetworkActivityGraph/NetworkActivityGraph', () => ({
  NetworkActivityGraph: () => <div data-testid="network-activity-graph" />,
}));
vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    getLocalIndexStatus: vi.fn(() => fake.status),
    subscribeLocalIndexStatus: vi.fn(() => () => undefined),
    getLocalIndexMissing: vi.fn(() => fake.missing),
    getLocalIndexHomeservers: vi.fn(() => fake.homeservers),
    getLocalIndexName: vi.fn((user: string) => fake.names.get(user) ?? null),
    syncLocalIndexNow: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          fake.sync = { resolve };
        }),
    ),
    retryLocalIndexUsers: vi.fn(() => Promise.resolve()),
    updateLocalIndexSettings: vi.fn(),
  },
}));

const summaryOf = (overrides: Partial<IndexerStatus>, onNavigate = vi.fn()) => {
  fake.status = indexerStatusOf({ asOf: NOW - 2 * 60_000, ...overrides });
  render(<NetworkSummary onNavigate={onNavigate} />);
  return onNavigate;
};

const facts = () =>
  within(screen.getByTestId('network-summary'))
    .queryAllByRole('listitem')
    .map((item) => item.textContent);

/** A sync on its second step: the seed read, `done` of the `total` people they follow. */
const PEOPLE_STAGE = (done: number, total: number, asked = false): IndexerStatus['progress'] => ({
  stage: 'users',
  asked,
  again: false,
  steps: [
    { done: 1, total: 1 },
    { done, total },
  ],
  reach: 3,
  share: 0.4,
  files: { done: 0, total: 0 },
});

const reason = () => screen.getByTestId('network-summary-reason').textContent;

describe('NetworkSummary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fake.online = true;
    fake.missing = [];
    fake.homeservers = [];
    fake.names = new Map();
    fake.reason = 'build';
  });

  it('says why the app reads from this device when the user chose it or the Pubky indexer is not answering', () => {
    summaryOf({});
    expect(screen.queryByTestId('network-summary-source')).toBeNull();
    cleanup();

    fake.reason = 'choice';
    summaryOf({});
    expect(screen.getByTestId('network-summary-source')).toHaveTextContent(
      'The app reads only from its own index on this device.',
    );
    cleanup();

    fake.reason = 'failover';
    summaryOf({});
    expect(screen.getByTestId('network-summary-source')).toHaveTextContent(
      'The Pubky indexer is not answering, so the app reads from its own index on this device until it is back.',
    );
  });

  it('says the state, why, the step with its own count apart from the bar, the bar’s share, and the activity', () => {
    summaryOf({
      state: 'syncing',
      firstSyncPending: true,
      syncedBefore: false,
      asOf: null,
      progress: PEOPLE_STAGE(212, 487),
    });

    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Reading your network, step 2 of 3');
    expect(reason()).toBe('First read of your network on this device. Posts show up as they arrive.');
    const progress = screen.getByTestId('network-summary-progress');
    expect(screen.getByTestId('network-summary-stage')).toHaveTextContent(
      'Step 2 of 3: People you follow, 212 of 487 read',
    );
    // The figure beside the bar is the bar's own, labelled as the whole sync's share, so the step's count never reads
    // as its share
    expect(screen.getByTestId('network-summary-share')).toHaveTextContent('40% of this sync');
    const bar = within(progress).getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '40');
    expect(bar).toHaveAccessibleName('40% of this sync');
    const sync = screen.getByTestId('network-summary-sync');
    expect(sync).toHaveTextContent('Syncing');
    expect(sync).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('network-activity-graph')).toBeInTheDocument();
  });

  it('names a second pass of the sync, its bar counted again from zero', () => {
    summaryOf({ state: 'syncing', progress: { ...PEOPLE_STAGE(0, 2, true), again: true, share: 0.1 } });
    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Reading your network again, step 2 of 3');
    expect(reason()).toMatch(/reads it all once more/);
    expect(screen.getByTestId('network-summary-stage')).toHaveTextContent('Again, step 2 of 3');
    expect(within(screen.getByTestId('network-summary-progress')).getByRole('progressbar')).toHaveAccessibleName(
      '10% of the second pass',
    );
  });

  it('names the tags as the work moves on, and why', () => {
    summaryOf({
      progress: { ...PEOPLE_STAGE(0, 0), stage: 'files', share: null, files: { done: 30, total: 120 } },
      state: 'syncing',
      bodiesPending: true,
    });

    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Reading tags, 30 of 120 files');
    expect(reason()).toBe('Fetching the posts and tags that new events point to.');
    // The bar measures the files the line counts
    expect(screen.getByTestId('network-summary-share')).toHaveTextContent('25% of the tags');
  });

  it('shows no bar and never says synced or syncing once nothing runs', () => {
    summaryOf({
      unresolvedUsers: ['ghost'],
      missingUsers: 6,
      savedIndex: {
        appliedFiles: 0,
        refusedFiles: 0,
        pendingFiles: 0,
        lastSavedAt: NOW - 5 * 60_000,
        error: null,
        knownBytes: 0,
        loading: false,
      },
    });

    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Partial, 6 people missing');
    expect(reason()).toMatch(/^Some people could not be read/);
    expect(screen.queryByTestId('network-summary-progress')).toBeNull();
    expect(facts()).toEqual(['Posts older than 30 days load when you scroll', 'Saved copy updated 5 minutes ago']);
    expect(screen.getByTestId('network-summary').textContent).not.toMatch(/synced|syncing/i);
  });

  it('stays up to date while a quiet check runs, with no second state in its sentence or reason', () => {
    summaryOf({ state: 'syncing', progress: PEOPLE_STAGE(1, 9) });
    expect(screen.getByTestId('network-summary-sentence').textContent).toMatch(/^Up to date/);
    expect(screen.getByTestId('network-summary-sentence').textContent).not.toMatch(/checking/i);
    expect(reason()).toMatch(/^This device holds everything your network published/);
  });

  it('says another tab reads, never paused, and shows its sync running', () => {
    summaryOf({ reader: 'tab', state: 'idle', progress: PEOPLE_STAGE(3, 9, true) });

    expect(screen.getByTestId('network-summary').dataset.state).toBe('reading');
    expect(screen.getByTestId('network-summary-reader')).toHaveTextContent(
      'Another tab on this device does the reading. This tab shows what it reads.',
    );
    expect(screen.getByTestId('network-summary').textContent).not.toMatch(/paused/i);
    expect(screen.getByTestId('network-summary-sync')).toHaveTextContent('Syncing');
  });

  it('says the person paused it and offers to resume', () => {
    summaryOf({ held: true });

    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Paused on this device');
    expect(reason()).toBe('You paused reading on this device. Pages still load what you open.');
    expect(screen.queryByTestId('network-summary-sync')).toBeNull();
    fireEvent.click(screen.getByTestId('network-summary-pause'));
    expect(IndexerController.updateLocalIndexSettings).toHaveBeenCalledWith({ paused: false });
  });

  it('pauses reading on this device', () => {
    summaryOf({});
    const pause = screen.getByTestId('network-summary-pause');
    expect(pause).toHaveTextContent('Pause');
    fireEvent.click(pause);
    expect(IndexerController.updateLocalIndexSettings).toHaveBeenCalledWith({ paused: true });
  });

  it('says an error with its message', () => {
    summaryOf({ state: 'error', lastError: new Error('homeserver said 500'), syncFailed: true });
    expect(reason()).toBe('The last sync failed: homeserver said 500. It tries again within a minute.');
  });

  it('says offline when the device is, and offers no sync', () => {
    fake.online = false;
    summaryOf({});
    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Offline');
    // The reason adds what comes next, never the sentence again
    expect(reason()).toBe('New posts load when this device is back online.');
    expect(screen.getByTestId('network-summary-sync')).toBeDisabled();
  });

  it('says a homeserver and a relay ask to slow down, and another device holds the saved copy', () => {
    const locked = Object.assign(new Error('locked'), { name: 'IndexFileLockedError' });
    fake.homeservers = [{ homeserver: 'hs', lastRefusedAt: NOW - 10_000 } as HomeserverFacts];
    summaryOf({
      relays: [{ relay: 'https://b.relay', refusing: true, nextAt: NOW + 2000 }],
      savedIndex: {
        appliedFiles: 0,
        refusedFiles: 0,
        pendingFiles: 0,
        lastSavedAt: null,
        error: locked,
        knownBytes: 0,
        loading: false,
      },
    });

    expect(facts()).toEqual([
      'A lookup relay asks to slow down, so some people wait',
      'Another device is updating the saved copy. This one saves next time',
      'A homeserver asked to slow down, so reading it takes longer',
      'Posts older than 30 days load when you scroll',
    ]);
  });

  it('answers a click on Sync now at once, and again when the sync ends', async () => {
    summaryOf({});
    const sync = screen.getByTestId('network-summary-sync');
    fireEvent.click(sync);

    expect(IndexerController.syncLocalIndexNow).toHaveBeenCalledOnce();
    expect(sync).toHaveTextContent('Syncing');
    expect(sync).toBeDisabled();
    await act(async () => {
      fake.sync?.resolve();
    });
    expect(sync).toHaveTextContent('Sync now');
    expect(sync).toBeEnabled();
  });

  it('names who it could not read, the first two and how many more, with the actions in one row', () => {
    fake.missing = ['bob', 'carol', 'dan', 'erin'].map((user) => ({ user }) as MissingUser);
    fake.names = new Map([['bob', 'Bob']]);
    summaryOf({ missingUsers: 4, unresolvedUsers: ['bob', 'carol', 'dan', 'erin'] });
    // A key with no profile on this device reads as the app shows keys everywhere else
    expect(screen.getByTestId('network-summary-missing')).toHaveTextContent('Could not read Bob, CAROL and 2 more.');
    expect(screen.getByTestId('network-summary-missing-open')).toHaveAttribute('href', '/settings/network/missing');
    expect(screen.getByTestId('network-summary-actions')).toHaveClass('grid-cols-3');
  });

  it('says the account’s own homeserver holds none of its data, naming both, and lists only the others', () => {
    const own: MissingUser = {
      user: 'viewer-pubky',
      reason: 'notOnHomeserver',
      homeserver: 'oqhyge5tk4n9wh99mf8j6d7kk7r9q14ahsnaahee45bd9dgbhuoo',
      previous: '8um71us3fyw6h8wbcxb5ar3rwusy1a6u49956ikzojg3gcwd1dty',
      error: null,
      triedAt: NOW,
      retryAt: null,
    };
    fake.missing = [own];
    summaryOf({ missingUsers: 1, seedMissing: own });

    expect(screen.getByTestId('network-summary')).toHaveAttribute('data-state', 'partial');
    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent(
      'Partial, your homeserver holds none of your data',
    );
    const reason = screen.getByTestId('network-summary-reason');
    expect(reason.textContent).toMatch(/^Your pubky now points to the homeserver \S+, which holds none of your data\./);
    expect(reason.textContent).toMatch(/What shows is what your previous homeserver \S+ served\./);
    expect(reason).toHaveTextContent('What you post now goes there, and it does not know this sign-in.');
    expect(screen.queryByText(/This device holds everything/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('network-summary-missing')).not.toBeInTheDocument();
  });

  it('tries the people it could not read again, named apart from a whole sync', async () => {
    fake.missing = [{ user: 'bob' } as MissingUser];
    summaryOf({ missingUsers: 1, unresolvedUsers: ['bob'] });
    expect(screen.getByTestId('network-summary-retry')).toHaveAccessibleName('Retry 1 person');
    expect(screen.getByTestId('network-summary-actions-line')).toHaveTextContent(
      'Sync now reads everyone again. Retry reads only the 1 person who could not be read.',
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('network-summary-retry'));
    });
    expect(IndexerController.retryLocalIndexUsers).toHaveBeenCalledWith(['bob']);
  });

  it('leads to the Network page and closes', () => {
    const onNavigate = summaryOf({});
    const link = screen.getByTestId('network-summary-settings');

    expect(link).toHaveAttribute('href', '/settings/network');
    expect(link).toHaveTextContent('Open the Network page');
    fireEvent.click(link);
    expect(onNavigate).toHaveBeenCalledOnce();
  });
});
