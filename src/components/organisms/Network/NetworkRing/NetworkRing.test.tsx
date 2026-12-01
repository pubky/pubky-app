import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hasLocalIndexSource } from '@/config/nexus';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { indexerStatusOf } from '@/test-utils/indexer';
import { NetworkRing } from './NetworkRing';

const fake = vi.hoisted(() => ({ status: null as unknown, online: true }));

vi.mock('@/config/nexus', () => ({ hasLocalIndexSource: vi.fn(() => true) }));
vi.mock('@/hooks/useNetworkStatus/useNetworkStatus', () => ({ useNetworkStatus: () => fake.online }));
vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    getLocalIndexStatus: vi.fn(() => fake.status),
    subscribeLocalIndexStatus: vi.fn(() => () => undefined),
    syncLocalIndexNow: vi.fn(),
  },
}));

const reading = (done: number, total: number): Partial<IndexerStatus> => ({
  state: 'syncing',
  firstSyncPending: true,
  asOf: null,
  progress: {
    stage: 'users',
    asked: false,
    users: { done, total },
    window: { done: 0, total },
    files: { done: 0, total: 0 },
  },
});

function renderRing(overrides: Partial<IndexerStatus> | null, panel: 'popover' | 'sheet' = 'popover') {
  fake.status = overrides === null ? null : indexerStatusOf(overrides);
  return render(
    <NetworkRing panel={panel}>
      <a href="/profile" data-testid="avatar">
        {'avatar'}
      </a>
    </NetworkRing>,
  );
}

const ring = () => screen.getByTestId('network-ring');
const button = () => screen.queryByTestId('network-ring-button');

describe('NetworkRing', () => {
  beforeEach(() => {
    fake.online = true;
    vi.mocked(hasLocalIndexSource).mockReturnValue(true);
  });

  it('is the avatar alone on a build without a local index', () => {
    vi.mocked(hasLocalIndexSource).mockReturnValue(false);
    renderRing(reading(1, 4));

    expect(screen.getByTestId('avatar')).toBeInTheDocument();
    expect(screen.queryByTestId('network-ring')).toBeNull();
  });

  it('shows nothing at all while this tab runs no index, or once up to date', () => {
    const { unmount } = renderRing(null);
    expect(ring()).toHaveAttribute('data-network-state', 'none');
    expect(button()).toBeNull();
    unmount();

    renderRing({});
    expect(ring()).toHaveAttribute('data-network-state', 'none');
    expect(ring().querySelector('svg')).toBeNull();
    expect(button()).toBeNull();
  });

  it('moves a lime arc while starting, with nothing to measure yet', () => {
    renderRing(reading(0, 1));

    expect(ring()).toHaveAttribute('data-network-state', 'starting');
    expect(screen.getByTestId('network-ring-arc')).toHaveAttribute('data-percent', 'moving');
    expect(screen.getByTestId('network-ring-arc').querySelector('circle')).toHaveClass('stroke-brand');
    expect(button()).toHaveAccessibleName('Reading your network');
  });

  it('grows the arc with the people read, in steps, and names the progress', () => {
    renderRing(reading(21, 50));

    expect(ring()).toHaveAttribute('data-network-state', 'reading');
    expect(screen.getByTestId('network-ring-arc')).toHaveAttribute('data-percent', '42');
    expect(button()).toHaveAccessibleName('Reading your network, 21 of 50 people');
    expect(button()?.querySelector('span')).toHaveClass('bg-brand');
  });

  it('draws a thin muted ring when partial, and no lime', () => {
    renderRing({ unresolvedUsers: ['ghost'], missingUsers: 6 });

    expect(ring()).toHaveAttribute('data-network-state', 'partial');
    expect(screen.queryByTestId('network-ring-arc')).toBeNull();
    expect(ring().querySelector('circle')).toHaveAttribute('stroke-width', '1');
    expect(ring().innerHTML).not.toContain('brand');
    expect(button()).toHaveAccessibleName('Up to date, 6 people unreachable');
  });

  it('draws a dashed muted ring when the device is offline', () => {
    fake.online = false;
    renderRing({});

    expect(ring()).toHaveAttribute('data-network-state', 'offline');
    expect(ring().querySelector('circle')).toHaveAttribute('stroke-dasharray', '2.5 2.5');
    expect(button()).toHaveAccessibleName('Offline. Showing what this device has');
  });

  it('draws a muted ring when another tab reads', () => {
    renderRing({ leading: false });

    expect(ring()).toHaveAttribute('data-network-state', 'paused');
    expect(ring().querySelector('circle')).toHaveClass('stroke-muted-foreground/40');
    expect(button()).toHaveAccessibleName('Paused');
  });

  it('shows a destructive dot and no ring on an error', () => {
    renderRing({ syncFailed: true, state: 'error' });

    expect(ring()).toHaveAttribute('data-network-state', 'error');
    expect(ring().querySelector('svg')).toBeNull();
    expect(button()?.querySelector('span')).toHaveClass('bg-destructive');
    expect(button()).toHaveAccessibleName('Something failed. Retrying');
  });

  it('opens the summary from its dot and leaves the avatar its own link', () => {
    renderRing(reading(21, 50));

    expect(screen.getByTestId('avatar')).toHaveAttribute('href', '/profile');
    expect(button()?.closest('a')).toBeNull();
    fireEvent.click(button() as HTMLElement);

    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Reading your network, 21 of 50 people');
  });

  it('opens the summary as a bottom sheet from the phone footer', () => {
    renderRing({ unresolvedUsers: ['ghost'], missingUsers: 2 }, 'sheet');
    fireEvent.click(button() as HTMLElement);

    expect(screen.getByRole('dialog')).toHaveTextContent('Up to date, 2 people unreachable');
  });
});
