import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexerController } from '@/controllers/indexer/indexer';
import { useLocalIndexKeptElsewhere } from '@/hooks/useReadSources/useReadSources';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { indexerStatusOf, socialStatsOf } from '@/test-utils/indexer';
import { NetworkSections } from './NetworkSections';

const NOW = Date.UTC(2026, 11, 1, 12);
const fake = vi.hoisted(() => ({
  status: null as unknown,
  stats: null as unknown,
  settings: { hops: 2, windowDays: 30, storageLimitMb: 50, savedCopy: true, paused: false },
}));

vi.mock('@/hooks/useReadSources/useReadSources', () => ({ useLocalIndexKeptElsewhere: vi.fn(() => false) }));
vi.mock('@/hooks/useNetworkStatus/useNetworkStatus', () => ({ useNetworkStatus: () => true }));
vi.mock('../useNow', () => ({ useNow: () => Date.UTC(2026, 11, 1, 12) }));
vi.mock('../useNetworkStats', () => ({
  useNetworkStats: () => ({ stats: fake.stats, deviceBytes: null, countMs: 1, counting: false, refresh: () => {} }),
}));
vi.mock('@/libs/utils/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/libs/utils/utils')>()),
  copyToClipboard: vi.fn(async () => {}),
}));
vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    getLocalIndexStatus: vi.fn(() => fake.status),
    subscribeLocalIndexStatus: vi.fn(() => () => undefined),
    getLocalIndexSettings: vi.fn(() => fake.settings),
    getLocalIndexMissing: vi.fn(() => []),
    getLocalIndexName: vi.fn(() => null),
    getLocalIndexTies: vi.fn(() => new Map()),
    getLocalIndexActivity: vi.fn(() => null),
    getLocalIndexDiagnostics: vi.fn(async () => ({ state: 'idle' })),
    syncLocalIndexNow: vi.fn(async () => {}),
    retryLocalIndexUsers: vi.fn(async () => {}),
    updateLocalIndexSettings: vi.fn(),
    clearLocalIndex: vi.fn(async () => {}),
    deleteLocalIndexSavedCopy: vi.fn(async () => {}),
  },
}));

function renderSections(overrides: Partial<IndexerStatus> = {}) {
  fake.status = indexerStatusOf({ asOf: NOW - 60_000, ...overrides });
  return render(<NetworkSections />);
}

const section = (id: string) => screen.getByTestId(`network-section-${id}`);

describe('NetworkSections', () => {
  beforeEach(() => {
    fake.stats = socialStatsOf();
    fake.settings = { hops: 2, windowDays: 30, storageLimitMb: 50, savedCopy: true, paused: false };
    vi.mocked(useLocalIndexKeptElsewhere).mockReturnValue(false);
  });

  it('shows the seven details of the sync details, each under its own anchor', () => {
    renderSections();
    const ids = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(ids).toEqual([
      'Reach',
      'History',
      'Storage',
      'Saved copy',
      'Sync activity',
      'What works in P2P',
      'Developer details',
    ]);
    for (const id of ['reach', 'history', 'storage', 'saved-copy', 'activity', 'what-works', 'developer']) {
      expect(section(id)).toHaveAttribute('id', id);
    }
  });

  it('says how many people are in reach, and checks while the first sync finds them', () => {
    const { unmount } = renderSections();
    const reach = within(section('reach'));
    // The title, and the current choice's figure under its radio
    expect(reach.getAllByText('486 people').map((node) => node.tagName)).toContain('B');
    expect(reach.getByText('You follow 55 people. They follow 431 other people.')).toBeInTheDocument();
    expect(reach.getByText('Your network')).toBeInTheDocument();
    unmount();

    fake.stats = null;
    renderSections({ state: 'syncing', firstSyncPending: true, asOf: null });
    expect(within(section('reach')).getByText('Checking your network')).toBeInTheDocument();
  });

  it('asks before reading one step further', () => {
    renderSections();
    fireEvent.click(within(section('reach')).getByRole('radio', { name: /And one step further/ }));
    const dialog = screen.getByRole('dialog', { name: 'Read one step further?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Read further' }));
    expect(IndexerController.updateLocalIndexSettings).toHaveBeenCalledWith({ hops: 3 });
  });

  it('keeps the last days of history, the choice in days', () => {
    renderSections();
    const history = within(section('history'));
    expect(history.getByText('Last 30 days')).toBeInTheDocument();
    expect(
      history.getByText('Older posts load as you scroll. A shorter history makes the first sync faster.'),
    ).toBeInTheDocument();
  });

  it('rebuilds the local index only once confirmed, Cancel first', async () => {
    renderSections();
    fireEvent.click(within(section('storage')).getByRole('button', { name: 'Rebuild local index…' }));
    const dialog = screen.getByRole('dialog', { name: 'Rebuild local index?' });
    expect(
      within(dialog).getByText(
        'Pubky will reload your feed on this device. Your posts, settings and saved copy will stay intact.',
      ),
    ).toBeInTheDocument();
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
    const rebuild = within(dialog).getByRole('button', { name: 'Rebuild index' });
    expect(cancel.compareDocumentPosition(rebuild) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(IndexerController.clearLocalIndex).not.toHaveBeenCalled();

    fireEvent.click(within(section('storage')).getByRole('button', { name: 'Rebuild local index…' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Rebuild index' }));
    });
    expect(IndexerController.clearLocalIndex).toHaveBeenCalledOnce();
  });

  it('says who keeps the saved copy: this device, or the always-on indexer', () => {
    const { unmount } = renderSections();
    const saved = within(section('saved-copy'));
    expect(
      saved.getByText('A private copy of your index on your homeserver helps new devices load your feed faster.'),
    ).toBeInTheDocument();
    expect(saved.getByText('What’s included')).toBeInTheDocument();
    unmount();

    vi.mocked(useLocalIndexKeptElsewhere).mockReturnValue(true);
    renderSections();
    expect(within(section('saved-copy')).getByText('Kept by your always-on indexer')).toBeInTheDocument();
  });

  it('says what works in P2P in three groups', () => {
    renderSections();
    const works = within(section('what-works'));
    expect(works.getByText('Ready to use')).toBeInTheDocument();
    expect(works.getByText('In your network')).toBeInTheDocument();
    expect(works.getByText('Still limited')).toBeInTheDocument();
    expect(works.queryByText(/prototype/)).toBeNull();
  });

  it('shows the counters and copies the diagnostics', async () => {
    renderSections();
    const developer = within(section('developer'));
    expect(developer.getByTestId('local-index-stats')).toHaveTextContent('First syncDone');
    await act(async () => {
      fireEvent.click(developer.getByRole('button', { name: 'Copy diagnostics' }));
    });
    expect(developer.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });
});
