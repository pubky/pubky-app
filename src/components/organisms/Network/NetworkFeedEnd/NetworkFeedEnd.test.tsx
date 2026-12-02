import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { indexerStatusOf } from '@/test-utils/indexer';
import { NetworkFeedEnd } from './NetworkFeedEnd';

const fake = vi.hoisted(() => ({ status: null as unknown }));

vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    getLocalIndexStatus: vi.fn(() => fake.status),
    subscribeLocalIndexStatus: vi.fn(() => () => undefined),
  },
}));

const noLoad = async () => {};

describe('NetworkFeedEnd', () => {
  it('says more posts arrive while a first read runs, with how far it got', () => {
    fake.status = indexerStatusOf({
      state: 'syncing',
      firstSyncPending: true,
      syncedBefore: false,
      asOf: null,
      progress: {
        stage: 'window',
        asked: false,
        again: false,
        resumed: false,
        steps: [
          { done: 1, total: 1 },
          { done: 12, total: 55 },
        ],
        reach: 3,
        share: 0.4,
        files: { done: 0, total: 0 },
      },
    });

    render(<NetworkFeedEnd kind="arriving" scope="network" onLoadOlder={noLoad} />);

    expect(screen.getByText('More posts arrive as your network is read')).toBeInTheDocument();
    expect(screen.getByText('Reading your network, step 2 of 3')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says what holds the posts while reading is paused, in the monitor’s words', () => {
    fake.status = indexerStatusOf({
      state: 'syncing',
      firstSyncPending: true,
      syncedBefore: false,
      asOf: null,
      held: true,
    });

    render(<NetworkFeedEnd kind="arriving" scope="network" onLoadOlder={noLoad} />);

    expect(screen.getByText('More posts arrive once reading resumes')).toBeInTheDocument();
    expect(screen.getByText('Paused on this device')).toBeInTheDocument();
    expect(screen.getByTestId('network-state-mark')).toHaveAttribute('data-mark', 'paused');
  });

  it('says a feed over the network, or one person’s posts, is all there is', () => {
    fake.status = indexerStatusOf();
    const { rerender } = render(<NetworkFeedEnd kind="everything" scope="network" onLoadOlder={noLoad} />);
    expect(screen.getByText('That is everything from your network')).toBeInTheDocument();

    rerender(<NetworkFeedEnd kind="everything" scope="person" onLoadOlder={noLoad} />);
    expect(screen.getByText('That is everything they posted')).toBeInTheDocument();
  });

  it('claims only what is true while reading is paused or someone is missing', () => {
    fake.status = indexerStatusOf({ held: true });
    const paused = render(<NetworkFeedEnd kind="everything" scope="network" onLoadOlder={noLoad} />);
    expect(screen.getByText('That is everything read before reading paused')).toBeInTheDocument();
    paused.unmount();

    fake.status = indexerStatusOf({ unresolvedUsers: ['ghost'], missingUsers: 1 });
    render(<NetworkFeedEnd kind="everything" scope="network" onLoadOlder={noLoad} />);
    expect(screen.getByText('That is everything that could be read from your network')).toBeInTheDocument();
  });

  it('offers to load older posts, and waits for the load before offering it again', async () => {
    let finish: () => void = () => undefined;
    const onLoadOlder = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    render(<NetworkFeedEnd kind="older" scope="person" onLoadOlder={onLoadOlder} />);

    expect(screen.getByText('Older posts are not loaded yet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load older' }));

    expect(onLoadOlder).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Loading older posts' })).toBeDisabled();
    await act(async () => finish());
    expect(screen.getByRole('button', { name: 'Load older' })).toBeEnabled();
  });
});
