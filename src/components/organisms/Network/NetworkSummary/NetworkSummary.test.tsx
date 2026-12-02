import { act, fireEvent, render, screen, within } from '@testing-library/react';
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
  sync: null as null | (() => void),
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
    syncLocalIndexNow: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          fake.sync = resolve;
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
  });

  it('says the state, why, the step named with its own count, the library’s share, and the live activity', () => {
    summaryOf({ state: 'syncing', firstSyncPending: true, asOf: null, progress: PEOPLE_STAGE(212, 487) });

    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Reading your network, step 2 of 3');
    expect(reason()).toBe('First read of your network on this device. Posts show up as they arrive.');
    const progress = screen.getByTestId('network-summary-progress');
    expect(progress).toHaveTextContent('Step 2 of 3: People you follow');
    expect(progress).toHaveTextContent('212 of 487');
    expect(within(progress).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
    expect(screen.getByTestId('network-summary-sync')).toHaveTextContent('Syncing');
    expect(screen.getByTestId('network-activity-graph')).toBeInTheDocument();
  });

  it('names the tags as the work moves on, and why', () => {
    summaryOf({
      progress: { ...PEOPLE_STAGE(0, 0), stage: 'files', share: null, files: { done: 30, total: 120 } },
      state: 'syncing',
    });

    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Reading tags, 30 of 120 files');
    expect(reason()).toBe('Fetching the posts and tags that new events point to.');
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
      },
    });

    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Partial, 6 people unreachable');
    expect(reason()).toMatch(/^Some people could not be read/);
    expect(screen.queryByTestId('network-summary-progress')).toBeNull();
    expect(facts()).toEqual(['Older than 30 days loads when you scroll', 'Saved to your storage 5 minutes ago']);
    expect(screen.getByTestId('network-summary').textContent).not.toMatch(/synced|syncing/i);
  });

  it('says a quiet check runs while up to date', () => {
    summaryOf({ state: 'syncing' });
    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Up to date, 2 minutes ago');
    expect(reason()).toMatch(/^Checking the people you follow/);
  });

  it('says another tab reads, never paused, and shows its sync running', () => {
    summaryOf({ reader: 'tab', state: 'idle', progress: PEOPLE_STAGE(3, 9, true) });

    expect(screen.getByTestId('network-summary').dataset.state).toBe('reading');
    expect(screen.getByTestId('network-summary-reader')).toHaveTextContent(
      'Another tab on this device is reading. This tab shows what it reads.',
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
    expect(reason()).toBe('This device is offline. You see what it already holds.');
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
      },
    });

    expect(facts()).toEqual([
      'A lookup relay asks to slow down, so some people wait',
      'Another device is updating the saved copy. This one saves next time',
      'A homeserver asked to slow down, so reading it takes longer',
      'Older than 30 days loads when you scroll',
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
      fake.sync?.();
    });
    expect(sync).toHaveTextContent('Sync now');
    expect(sync).toBeEnabled();
  });

  it('tries the people it could not read again, named apart from a whole sync', async () => {
    fake.missing = [{ user: 'bob' } as MissingUser];
    summaryOf({ missingUsers: 1, unresolvedUsers: ['bob'] });
    expect(screen.getByTestId('network-summary-retry')).toHaveTextContent('Retry 1 person');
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
