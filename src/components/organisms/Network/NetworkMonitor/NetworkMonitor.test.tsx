import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useReadReason, useReadsLocalIndex } from '@/hooks/useReadSources/useReadSources';
import type { Activity } from '@/libs/indexer';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { indexerStatusOf } from '@/test-utils/indexer';
import { NetworkMonitor } from './NetworkMonitor';

const NOW = Date.UTC(2026, 11, 1, 12);
const fake = vi.hoisted(() => ({
  status: null as unknown,
  online: true,
  activity: null as unknown,
  auth: {
    session: {} as unknown,
    sessionReference: null as unknown,
    restoreStatus: 'ready',
    currentUserPubky: 'viewer-pubky' as string | null,
  },
}));

vi.mock('@/hooks/useReadSources/useReadSources', () => ({
  useReadsLocalIndex: vi.fn(() => true),
  useReadReason: vi.fn(() => 'build'),
}));
vi.mock('@/hooks/useNetworkStatus/useNetworkStatus', () => ({ useNetworkStatus: () => fake.online }));
vi.mock('../useNow', () => ({ useNow: () => Date.UTC(2026, 11, 1, 12) }));
vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: (select: (state: typeof fake.auth) => unknown) => select(fake.auth),
}));
vi.mock('../NetworkSummary/NetworkSummary', () => ({
  NetworkSummary: () => <div data-testid="network-summary" />,
}));
vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    getLocalIndexStatus: vi.fn(() => fake.status),
    subscribeLocalIndexStatus: vi.fn(() => () => undefined),
    getLocalIndexActivity: vi.fn(() => fake.activity),
  },
}));

const second = (at: number, items: number) => ({ at, requests: 2, events: items, files: 0, bytes: 1024 });

function activityOf(items: number[]): Activity {
  const last = Math.floor(NOW / 1000) * 1000 - 1000;
  return {
    from: 'this',
    samples: items.map((value, i) => second(last - (items.length - 1 - i) * 1000, value)),
    totals: { requests: 10, events: 100, files: 5, bytes: 4096 },
    since: NOW - 60_000,
    open: 0,
  };
}

const reading: Partial<IndexerStatus> = {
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
      { done: 211, total: 486 },
    ],
    reach: 3,
    share: 0.44,
    files: { done: 0, total: 0 },
  },
};

function renderMonitor(overrides: Partial<IndexerStatus> | null, placement: 'header' | 'mobile' = 'header') {
  fake.status = overrides === null ? null : indexerStatusOf({ asOf: NOW - 2 * 60_000, ...overrides });
  return render(<NetworkMonitor placement={placement} />);
}

const monitor = () => screen.getByTestId('network-monitor');

describe('NetworkMonitor', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['setInterval', 'clearInterval', 'Date'] });
    fake.online = true;
    fake.auth = { session: {}, sessionReference: null, restoreStatus: 'ready', currentUserPubky: 'viewer-pubky' };
    fake.activity = activityOf([0, 4, 12, 30]);
    vi.mocked(useReadsLocalIndex).mockReturnValue(true);
    vi.mocked(useReadReason).mockReturnValue('build');
  });

  afterEach(() => {
    vi.useRealTimers();
    window.innerWidth = 1024;
  });

  it('renders nothing when Nexus is the source', () => {
    vi.mocked(useReadsLocalIndex).mockReturnValue(false);
    const { container } = renderMonitor(reading);
    expect(container).toBeEmptyDOMElement();
  });

  it('says why it reads from this device: the build, the user’s choice, or the Pubky indexer not answering', () => {
    const { unmount } = renderMonitor(reading);
    expect(monitor()).toHaveAttribute('data-read-reason', 'build');
    expect(monitor()).not.toHaveAccessibleName(/Pubky indexer/);
    unmount();

    vi.mocked(useReadReason).mockReturnValue('choice');
    const chosen = renderMonitor(reading);
    expect(monitor()).toHaveAttribute('data-read-reason', 'choice');
    expect(monitor()).toHaveAccessibleName(/The app reads only from its own index on this device\./);
    chosen.unmount();

    vi.mocked(useReadReason).mockReturnValue('failover');
    renderMonitor(reading);
    expect(monitor()).toHaveAttribute('data-read-reason', 'failover');
    expect(monitor()).toHaveAccessibleName(/The Pubky indexer is not answering/);
    expect(monitor()).toHaveAttribute('title', expect.stringContaining('The Pubky indexer is not answering'));
  });

  it('renders nothing for a visitor, whose index has no network to report', () => {
    renderMonitor({ seed: null }, 'mobile');
    expect(screen.queryByTestId('network-monitor')).toBeNull();
  });

  it('keeps its room in the header before the status arrives', () => {
    const { container } = renderMonitor(null);
    expect(screen.queryByTestId('network-monitor')).toBeNull();
    expect(container.firstElementChild).toHaveClass('w-56');
  });

  it('shows the account’s index while its session is restored, and none of another account or without one', () => {
    fake.auth = { session: null, sessionReference: {}, restoreStatus: 'restoring', currentUserPubky: 'viewer-pubky' };
    const restoring = renderMonitor(reading);
    expect(screen.getByTestId('network-monitor')).toBeInTheDocument();
    restoring.unmount();

    fake.auth = { session: null, sessionReference: {}, restoreStatus: 'restoring', currentUserPubky: 'other-pubky' };
    const other = renderMonitor(reading);
    expect(screen.queryByTestId('network-monitor')).toBeNull();
    other.unmount();

    fake.auth = { session: null, sessionReference: null, restoreStatus: 'idle', currentUserPubky: null };
    renderMonitor(reading);
    expect(screen.queryByTestId('network-monitor')).toBeNull();
  });

  it('says it starts before the seed’s graph is read, and opens the summary by name', () => {
    // Nothing stored yet: the view has nothing to answer from until the seed's graph lands.
    renderMonitor({
      ...reading,
      answering: false,
      progress: {
        stage: 'users',
        asked: false,
        again: false,
        steps: [{ done: 0, total: 1 }],
        reach: 3,
        share: 0,
        files: { done: 0, total: 0 },
      },
    });

    expect(monitor()).toHaveAttribute('data-network-state', 'starting');
    expect(screen.getByTestId('network-monitor-word')).toHaveTextContent('Starting');
    expect(screen.getByTestId('network-monitor-detail')).toHaveTextContent('First read');
    expect(monitor()).toHaveAccessibleName(/Open the network summary/);
  });

  it('shows how far a read got by step, and the share of the sync from the library', () => {
    renderMonitor(reading);
    expect(screen.getByTestId('network-monitor-detail')).toHaveTextContent('Step 2 of 3');
    expect(screen.getByTestId('network-monitor-progress')).toHaveAttribute('data-percent', '44');
    // The rate is the mean of the last five seconds, (0 + 4 + 12 + 30) / 4, with its unit
    expect(screen.getByTestId('network-monitor-rate')).toHaveTextContent('12 items/s');
    expect(screen.getByTestId('network-graph-spark')).toHaveAttribute('data-peak', '30');
  });

  it('moves the progress line by a scale, which needs no layout or paint per frame', () => {
    renderMonitor(reading);
    const line = screen.getByTestId('network-monitor-progress');
    expect(line.style.transform).toBe('scaleX(0.44)');
    expect(line.style.width).toBe('');
    expect(line).toHaveClass('origin-left', 'transition-transform');
    expect(line).not.toHaveClass('transition-[width]');
  });

  it('glides each step of the progress line in a short transition, so the compositor rests between steps', () => {
    renderMonitor(reading);
    expect(screen.getByTestId('network-monitor-progress')).toHaveClass('duration-150');
  });

  it('measures a fill of tags by its files, the bar staying until they are tried', () => {
    renderMonitor({
      ...reading,
      bodiesPending: true,
      progress: {
        stage: 'files',
        asked: false,
        again: false,
        steps: [],
        reach: 3,
        share: null,
        files: { done: 12, total: 161 },
      },
    });

    // 12 of 161 files, in steps of 2 percent
    expect(screen.getByTestId('network-monitor-progress')).toHaveAttribute('data-percent', '8');
    expect(screen.getByTestId('network-monitor-detail')).toHaveTextContent('Files 12/161');
  });

  it('mounts one placement per viewport: the header’s wide, the phone’s narrow', () => {
    fake.status = indexerStatusOf({ asOf: NOW - 2 * 60_000 });
    const both = () => (
      <>
        <NetworkMonitor placement="header" />
        <NetworkMonitor placement="mobile" />
      </>
    );
    const wide = render(both());
    expect(screen.getAllByTestId('network-monitor')).toHaveLength(1);
    expect(monitor()).toHaveAttribute('data-placement', 'header');
    wide.unmount();

    window.innerWidth = 380;
    render(both());
    expect(screen.getAllByTestId('network-monitor')).toHaveLength(1);
    expect(monitor()).toHaveAttribute('data-placement', 'mobile');
  });

  it('says the same word and line on a phone, leaving the rate and the graph to the sheet', () => {
    window.innerWidth = 380;
    const { unmount } = renderMonitor(reading, 'mobile');
    expect(screen.getByTestId('network-monitor-detail')).toHaveTextContent('Step 2 of 3');
    expect(screen.getByTestId('network-monitor-progress')).toHaveAttribute('data-percent', '44');
    expect(screen.queryByTestId('network-monitor-rate')).toBeNull();
    expect(screen.queryByTestId('network-graph-spark')).toBeNull();
    expect(monitor()).toHaveClass('h-11');
    unmount();

    renderMonitor({ held: true }, 'mobile');
    expect(screen.getByTestId('network-monitor-detail')).toHaveTextContent('By you');
  });

  it('shows requests out as work while nothing answered yet', () => {
    const quiet = activityOf([0, 0, 0, 0, 0]);
    fake.activity = { ...quiet, samples: quiet.samples.map((sample) => ({ ...sample, requests: 0 })), open: 3 };
    renderMonitor(reading);
    expect(screen.getByTestId('network-monitor-rate')).toHaveTextContent('3 pending');
  });

  it('shrinks to a quiet up to date with the time of the last sync, still clickable', () => {
    const idle = activityOf([0, 0, 0]);
    fake.activity = { ...idle, samples: idle.samples.map((sample) => ({ ...sample, requests: 0, bytes: 0 })) };
    renderMonitor({});

    expect(monitor()).toHaveAttribute('data-network-state', 'upToDate');
    expect(screen.getByTestId('network-monitor-word')).toHaveTextContent('Up to date');
    expect(screen.getByTestId('network-monitor-detail')).toHaveTextContent('2 min ago');
    expect(screen.queryByTestId('network-monitor-progress')).toBeNull();
    expect(screen.queryByTestId('network-monitor-rate')).toBeNull();
    expect(monitor()).toBeEnabled();
  });

  it('is never paused because another tab reads, and is paused when the person paused it', () => {
    const { unmount } = renderMonitor({ reader: 'tab' });
    expect(monitor()).toHaveAttribute('data-network-state', 'upToDate');
    unmount();

    // Pages still load while paused: their reads show no rate or line beside the word
    fake.activity = { ...activityOf([4, 12, 30]), open: 2 };
    renderMonitor({ held: true });
    expect(screen.getByTestId('network-monitor-word')).toHaveTextContent('Paused');
    expect(screen.getByTestId('network-monitor-detail')).toHaveTextContent('By you');
    expect(screen.queryByTestId('network-monitor-rate')).toBeNull();
    expect(screen.queryByTestId('network-graph-spark')).toBeNull();
  });

  it('says up to date alone while a quiet check and page loads run, with no second state beside it', () => {
    fake.activity = { ...activityOf([4, 12, 30]), open: 2 };
    renderMonitor({ state: 'syncing', firstSyncPending: false, syncedBefore: true });
    expect(monitor()).toHaveAttribute('data-network-state', 'upToDate');
    expect(screen.getByTestId('network-monitor-detail')).not.toHaveTextContent('Checking');
    expect(screen.queryByTestId('network-monitor-rate')).toBeNull();
  });

  it('says partial with who is missing, offline, and an error', () => {
    const partial = renderMonitor({ missingUsers: 6, unresolvedUsers: ['a'] });
    expect(screen.getByTestId('network-monitor-word')).toHaveTextContent('Partial');
    expect(screen.getByTestId('network-monitor-detail')).toHaveTextContent('6 missing');
    expect(monitor()).toHaveAccessibleName('Partial, 6 people missing. Open the network summary');
    expect(screen.getByTestId('network-state-mark')).toHaveAttribute('data-mark', 'partial');
    partial.unmount();

    fake.online = false;
    const offline = renderMonitor({});
    expect(screen.getByTestId('network-monitor-word')).toHaveTextContent('Offline');
    offline.unmount();

    fake.online = true;
    renderMonitor({ state: 'error', syncFailed: true });
    expect(screen.getByTestId('network-monitor-word')).toHaveTextContent('Error');
  });

  it('moves its line every second while activity comes in', () => {
    renderMonitor(reading);
    fake.activity = activityOf([4, 12, 30, 80]);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('network-graph-spark')).toHaveAttribute('data-peak', '80');
  });

  it('opens the summary on click', () => {
    vi.useRealTimers();
    renderMonitor({});
    fireEvent.click(monitor());
    expect(screen.getByTestId('network-summary')).toBeInTheDocument();
  });
});
