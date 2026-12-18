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

vi.mock('@/hooks/useReadSources/useReadSources', () => ({
  useLocalIndexKeptElsewhere: vi.fn(() => false),
  useReadSources: vi.fn(() => ['local']),
}));
vi.mock('@/hooks/useNetworkStatus/useNetworkStatus', () => ({ useNetworkStatus: () => true }));
vi.mock('@/organisms/SessionUpgradePanel/SessionUpgradePanel', () => ({
  SessionUpgradePanel: ({ requiredCapabilities }: { requiredCapabilities?: readonly string[] }) => (
    <div data-testid="session-upgrade-panel">{requiredCapabilities?.join(',')}</div>
  ),
}));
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
    getLocalIndexHomeservers: vi.fn(() => []),
    getLocalIndexLog: vi.fn(() => []),
    subscribeLocalIndexLog: vi.fn(() => () => undefined),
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
    vi.mocked(IndexerController.getLocalIndexMissing).mockReturnValue([]);
    vi.mocked(IndexerController.updateLocalIndexSettings).mockClear();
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

  it('says the saved copy waits for the encryption key the sign-in did not grant, and asks the signer for it', () => {
    renderSections({ indexKeyMissing: true });
    const saved = within(section('saved-copy'));
    expect(saved.getByText('Kept on this device only')).toBeInTheDocument();
    expect(
      saved.getByText(
        'The saved copy is encrypted with a key from your signer, and this sign-in did not share it. Allow it to keep an encrypted copy your other devices can open.',
      ),
    ).toBeInTheDocument();
    expect(saved.queryByTestId('session-upgrade-panel')).toBeNull();

    fireEvent.click(saved.getByTestId('network-saved-copy-allow-key'));
    expect(saved.getByTestId('session-upgrade-panel')).toHaveTextContent('/priv/app.pubky/v1/index/:e');
  });

  it('asks for no key while this device keeps no saved copy', () => {
    fake.settings = { ...fake.settings, savedCopy: false };
    renderSections({ indexKeyMissing: true });
    const saved = within(section('saved-copy'));
    expect(saved.getByText('Not kept from this device. Your other devices may still keep one.')).toBeInTheDocument();
    expect(saved.queryByTestId('network-saved-copy-allow-key')).toBeNull();
  });

  it('says what works in P2P in three groups, then feature by feature', () => {
    renderSections();
    const works = within(section('what-works'));
    expect(works.getByText('Ready to use')).toBeInTheDocument();
    expect(works.getAllByText('In your network').length).toBeGreaterThan(0);
    expect(works.getByTestId('network-capability-list')).toBeInTheDocument();
    expect(works.getAllByTestId('network-capability-name').length).toBeGreaterThan(0);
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

  it('links each section from the row of anchors at the top of the page', () => {
    renderSections();
    const nav = within(screen.getByTestId('network-section-nav'));
    expect(nav.getByRole('link', { name: 'Reach' })).toHaveAttribute('href', '#reach');
    expect(nav.getByRole('link', { name: 'Developer details' })).toHaveAttribute('href', '#developer');
  });

  it('syncs now and pauses from Sync activity, with why and what runs', () => {
    renderSections();
    const activity = within(section('activity'));
    expect(activity.getByTestId('network-activity-reason')).toBeInTheDocument();
    expect(activity.getByTestId('network-activity-now')).toBeInTheDocument();
    expect(activity.getByTestId('network-activity-graph')).toBeInTheDocument();
    fireEvent.click(activity.getByRole('button', { name: 'Sync now' }));
    expect(IndexerController.syncLocalIndexNow).toHaveBeenCalled();
    fireEvent.click(activity.getByTestId('network-activity-pause'));
    expect(IndexerController.updateLocalIndexSettings).toHaveBeenCalledWith({ paused: true });
  });

  it('resumes from Sync activity while paused', () => {
    renderSections({ held: true, paused: true });
    const pause = within(section('activity')).getByTestId('network-activity-pause');
    expect(pause).toHaveTextContent('Resume');
    fireEvent.click(pause);
    expect(IndexerController.updateLocalIndexSettings).toHaveBeenCalledWith({ paused: false });
  });

  it('leads from Sync activity to who could not be read and why', () => {
    vi.mocked(IndexerController.getLocalIndexMissing).mockReturnValue([
      { user: 'p1', reason: 'noPacket', homeserver: null, error: null, triedAt: NOW, retryAt: null },
    ] as never);
    renderSections({ missingUsers: 1, asOf: NOW - 59_000 });
    const link = within(section('activity')).getByRole('link', { name: 'See who and why' });
    expect(link).toHaveAttribute('href', '/settings/network/missing');
  });

  it('says what a change does under the control that made it', () => {
    renderSections();
    fireEvent.click(within(section('history')).getByRole('radio', { name: /90 days/ }));
    expect(IndexerController.updateLocalIndexSettings).toHaveBeenCalledWith({ windowDays: 90 });
    expect(within(section('history')).getByTestId('network-control-change')).toHaveTextContent('Reading 60 more days');
  });

  it('shows depth and people under Reach, feeds under History, what is stored under Storage', () => {
    renderSections();
    expect(within(section('reach')).getByTestId('network-reach-depth')).toBeInTheDocument();
    expect(within(section('reach')).getByTestId('network-reach-people')).toBeInTheDocument();
    expect(within(section('history')).getByTestId('network-history-feeds')).toBeInTheDocument();
    expect(within(section('storage')).getByTestId('network-storage-stored')).toBeInTheDocument();
    expect(within(section('saved-copy')).getByTestId('network-saved-copy-facts')).toBeInTheDocument();
  });

  it('counts again from Storage, saying when it last counted', () => {
    renderSections();
    const storage = within(section('storage'));
    expect(storage.getByTestId('network-as-of').textContent).toMatch(/^As of /);
    expect(storage.getByRole('button', { name: 'Refresh' })).toBeEnabled();
  });

  it('keeps homeservers, on demand and the log under Developer details, with no link to the page it is on', () => {
    renderSections();
    const developer = within(section('developer'));
    expect(developer.getByTestId('network-developer-homeservers')).toBeInTheDocument();
    expect(developer.getByTestId('network-developer-on-demand')).toBeInTheDocument();
    expect(developer.getByTestId('network-log')).toBeInTheDocument();
    expect(developer.queryByTestId('network-developer-open-page')).toBeNull();
  });
});
