import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { RecordCounts, SocialStats } from '@/libs/indexer/social';
import type { LocalIndexSettings } from '@/services/indexer/indexer.settings';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { indexerStatusOf } from '@/test-utils/indexer';
import { NetworkControls } from './NetworkControls';

const MB = 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 1, 12);

const fake = vi.hoisted(() => ({ settings: null as unknown, listeners: new Set<() => void>() }));

vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    getLocalIndexSettings: vi.fn(() => fake.settings),
    subscribeLocalIndexStatus: vi.fn((listener: () => void) => {
      fake.listeners.add(listener);
      return () => fake.listeners.delete(listener);
    }),
    updateLocalIndexSettings: vi.fn(),
    clearLocalIndex: vi.fn(() => Promise.resolve()),
    deleteLocalIndexSavedCopy: vi.fn(() => Promise.resolve()),
  },
}));

const SETTINGS: LocalIndexSettings = { hops: 2, windowDays: 30, storageLimitMb: 50, savedCopy: true, paused: false };

const counts = (estimatedBytes: number, windowedBytes = 0): RecordCounts => ({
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
  estimatedBytes,
  windowedBytes,
});

/** The production network of 2026-12-01 in round numbers: 55 people followed, 431 two hops out. */
const STATS: SocialStats = {
  seed: 'viewer',
  atMs: NOW,
  people: 487,
  totals: counts(3 * MB, 2 * MB),
  hops: [
    { hop: 0, people: 1, records: counts(20_000) },
    { hop: 1, people: 55, records: counts(MB) },
    { hop: 2, people: 431, records: counts(2 * MB) },
  ],
  next: { hop: 3, people: 1500, unknown: 0, capped: false },
  persons: [],
  homeservers: [],
  feeds: [],
  visits: { kinds: [], records: counts(0) },
  leftover: counts(0),
};

const statusOf = (overrides: Partial<IndexerStatus> = {}) =>
  indexerStatusOf({ seed: 'viewer', lastSyncAt: NOW - 60_000, asOf: NOW - 60_000, ...overrides });

const show = (status = statusOf(), stats: SocialStats | null = STATS) =>
  render(<NetworkControls status={status} stats={stats} deviceBytes={12 * MB} nowMs={NOW} />);

const control = (id: string) => screen.getByTestId(`network-control-${id}`);
const dialog = () => screen.getByRole('dialog');

describe('NetworkControls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fake.settings = SETTINGS;
  });

  it('renders nothing for a visitor, who has no settings', () => {
    fake.settings = null;
    const { container } = show();
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the people at each reach, counted where read and estimated one hop past it', () => {
    show();
    const reach = control('reach');
    expect(within(reach).getByRole('radio', { name: 'And the people they follow' })).toBeChecked();
    expect(reach).toHaveTextContent('55 people');
    expect(reach).toHaveTextContent('486 people');
    expect(reach).toHaveTextContent('About 1,986 people');
  });

  it('asks before reading one step further, with what it costs, and changes nothing on cancel', () => {
    show();
    fireEvent.click(screen.getByRole('radio', { name: 'And one step further' }));

    expect(dialog()).toHaveTextContent('About 1,986 people in reach, 1,500 more than now, about 7 MB more here');
    expect(dialog()).toHaveTextContent('can take a long time');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    expect(IndexerController.updateLocalIndexSettings).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('radio', { name: 'And one step further' }));
    fireEvent.click(screen.getByTestId('network-control-confirm'));
    expect(IndexerController.updateLocalIndexSettings).toHaveBeenCalledWith({ hops: 3 });
  });

  it('narrows the reach and the history at once, saying what it does until the next sync', () => {
    show();
    fireEvent.click(screen.getByRole('radio', { name: 'People you follow' }));
    expect(IndexerController.updateLocalIndexSettings).toHaveBeenCalledWith({ hops: 1 });
    expect(screen.getByTestId('network-controls-status')).toHaveTextContent('Removing people more than 1 hop away');

    fireEvent.click(screen.getByRole('radio', { name: '90 days' }));
    expect(IndexerController.updateLocalIndexSettings).toHaveBeenLastCalledWith({ windowDays: 90 });
  });

  it('estimates each history from the posts held, and shows the days the limit keeps', () => {
    show(
      statusOf({
        storage: { limitBytes: 50 * MB, keptFromMs: NOW - 12 * DAY_MS, usedBytes: 44 * MB, overBytes: 0, at: NOW },
      }),
    );
    const history = control('history');
    expect(within(history).getByTestId('network-control-history-figure')).toHaveTextContent('12 of 30 days');
    expect(screen.getByTestId('network-controls-status')).toHaveTextContent('The limit keeps 12 days of the 30 ready');
    expect(control('storage')).toHaveTextContent('44 MB of 50 MB');
  });

  it('asks before a limit smaller than what is held, saying about how much goes', async () => {
    show(statusOf({ storage: { limitBytes: 50 * MB, keptFromMs: null, usedBytes: 30 * MB, overBytes: 0, at: NOW } }));
    fireEvent.click(screen.getByRole('radio', { name: '25 MB' }));

    expect(dialog()).toHaveTextContent('About 7.5 MB goes at the next sync');
    fireEvent.click(screen.getByTestId('network-control-confirm'));
    expect(IndexerController.updateLocalIndexSettings).toHaveBeenCalledWith({ storageLimitMb: 25 });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('radio', { name: 'No limit' }));
    expect(IndexerController.updateLocalIndexSettings).toHaveBeenLastCalledWith({ storageLimitMb: null });
  });

  it('pauses and keeps the saved copy from the switches', () => {
    show();
    fireEvent.click(screen.getByRole('switch', { name: 'Pause' }));
    expect(IndexerController.updateLocalIndexSettings).toHaveBeenCalledWith({ paused: true });
    fireEvent.click(screen.getByRole('switch', { name: 'Saved copy' }));
    expect(IndexerController.updateLocalIndexSettings).toHaveBeenLastCalledWith({ savedCopy: false });
  });

  it('clears this device and deletes the saved copy only once confirmed', async () => {
    show();
    fireEvent.click(screen.getByTestId('network-control-clear-button'));
    expect(dialog()).toHaveTextContent('It reads it again from the start, from your saved copy first');
    fireEvent.click(screen.getByTestId('network-control-confirm'));
    expect(IndexerController.clearLocalIndex).toHaveBeenCalledOnce();

    await waitFor(() => expect(screen.getByTestId('network-control-saved-delete')).toBeEnabled());
    fireEvent.click(screen.getByTestId('network-control-saved-delete'));
    fireEvent.click(await screen.findByTestId('network-control-confirm'));
    expect(IndexerController.deleteLocalIndexSavedCopy).toHaveBeenCalledOnce();
  });
});
