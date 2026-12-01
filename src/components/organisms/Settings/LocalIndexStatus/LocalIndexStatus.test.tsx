import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { LocalIndexStatus } from './LocalIndexStatus';

const fake = vi.hoisted(() => ({
  status: null as unknown,
  listeners: new Set<() => void>(),
}));

vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    getLocalIndexStatus: vi.fn(() => fake.status),
    subscribeLocalIndexStatus: vi.fn((listener: () => void) => {
      fake.listeners.add(listener);
      return () => fake.listeners.delete(listener);
    }),
    syncLocalIndexNow: vi.fn(),
  },
}));

const statusOf = (overrides: Partial<IndexerStatus> = {}): IndexerStatus => ({
  state: 'idle',
  seed: 'alice-pubky',
  lastSyncAt: null,
  lastError: null,
  stats: {
    usersPerHop: [1, 12, 140],
    homeserversSeen: 4,
    homeserversFailed: 1,
    lookups: 153,
    streamRequests: 30,
    bodyRequests: 210,
    events: 980,
  },
  firstSyncPending: false,
  bodiesPending: false,
  bodiesFailing: [],
  failedHomeservers: [],
  unresolvedUsers: [],
  syncFailed: false,
  asOf: null,
  packetsUnverifiable: false,
  ...overrides,
});

function report(status: IndexerStatus | null) {
  fake.status = status;
  for (const listener of fake.listeners) listener();
}

const valueOf = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

describe('LocalIndexStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fake.status = null;
    fake.listeners.clear();
  });

  it('says so while this tab runs no index', () => {
    render(<LocalIndexStatus />);

    expect(screen.getByText('The local index is not running in this tab.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sync now/i })).not.toBeInTheDocument();
  });

  it('shows what the index read, per hop, and updates as it syncs', () => {
    fake.status = statusOf();
    render(<LocalIndexStatus />);

    expect(valueOf('State')).toBe('Idle');
    expect(valueOf('First sync')).toBe('Done');
    expect(valueOf('Tags and counts')).toBe('Done');
    expect(valueOf('Last sync')).toBe('Never');
    expect(valueOf('Users at hop 0')).toBe('1');
    expect(valueOf('Users at hop 2')).toBe('140');
    expect(valueOf('Homeservers found')).toBe('4');
    expect(valueOf('Homeservers failed')).toBe('1');
    expect(valueOf('Users not resolved')).toBe('0');
    expect(valueOf('Lookups')).toBe('153');
    expect(valueOf('Stream requests')).toBe('30');
    expect(valueOf('File fetches')).toBe('210');
    expect(valueOf('Events')).toBe('980');
    expect(screen.queryByText('Saved index written')).not.toBeInTheDocument();

    act(() =>
      report(
        statusOf({
          state: 'syncing',
          firstSyncPending: true,
          bodiesPending: true,
          stats: { ...statusOf().stats, events: 1200 },
        }),
      ),
    );

    expect(valueOf('State')).toBe('Syncing');
    expect(valueOf('First sync')).toBe('Running');
    expect(valueOf('Tags and counts')).toBe('Loading');
    expect(valueOf('Events')).toBe('1200');

    act(() => report(statusOf({ bodiesPending: true, bodiesFailing: ['hs-a', 'hs-b'] })));
    expect(valueOf('State')).toBe('Idle');
    expect(valueOf('Tags and counts')).toBe('Missing from 2 failing homeservers, tried each sync');
  });

  it('shows the last sync time, the last error and the saved index files applied, pending and refused', () => {
    const lastSyncAt = Date.UTC(2026, 10, 25, 12, 0, 0);
    fake.status = statusOf({
      state: 'error',
      lastSyncAt,
      lastError: new Error('homeserver unreachable'),
      savedIndex: { appliedFiles: 2, refusedFiles: 1, pendingFiles: 3, lastSavedAt: null, error: null },
    });
    render(<LocalIndexStatus />);

    expect(valueOf('State')).toBe('Error');
    expect(valueOf('Last sync')).toBe(new Date(lastSyncAt).toLocaleString('en-US'));
    expect(valueOf('Last error')).toBe('homeserver unreachable');
    expect(valueOf('Saved index written')).toBe('Never');
    expect(valueOf('Saved index files applied')).toBe('2');
    expect(valueOf('Saved index files pending')).toBe('3');
    expect(valueOf('Saved index files refused')).toBe('1');
  });

  it('says apart from any relay failing when this browser cannot check the packets naming homeservers', () => {
    fake.status = statusOf({ state: 'syncing', unresolvedUsers: ['bob-pubky'] });
    render(<LocalIndexStatus />);
    expect(screen.queryByText('Homeserver lookups')).not.toBeInTheDocument();

    act(() => report(statusOf({ state: 'syncing', unresolvedUsers: ['bob-pubky'], packetsUnverifiable: true })));
    expect(valueOf('Homeserver lookups')).toBe('Not supported by this browser');
  });

  it('syncs now on click, and not while a sync runs', () => {
    fake.status = statusOf();
    render(<LocalIndexStatus />);

    fireEvent.click(screen.getByRole('button', { name: /sync now/i }));
    expect(IndexerController.syncLocalIndexNow).toHaveBeenCalledOnce();

    act(() => report(statusOf({ state: 'syncing' })));
    expect(screen.getByRole('button', { name: /syncing/i })).toBeDisabled();
  });
});
