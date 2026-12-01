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
      asOf: null,
      progress: {
        stage: 'window',
        asked: false,
        users: { done: 56, total: 56 },
        window: { done: 12, total: 55 },
        files: { done: 0, total: 0 },
      },
    });

    render(<NetworkFeedEnd kind="arriving" scope="network" onLoadOlder={noLoad} />);

    expect(screen.getByText('More posts arrive as your network is read')).toBeInTheDocument();
    expect(screen.getByText('Reading posts, 12 of 55 people')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says a feed over the network, or one person’s posts, is all there is', () => {
    const { rerender } = render(<NetworkFeedEnd kind="everything" scope="network" onLoadOlder={noLoad} />);
    expect(screen.getByText('That is everything from your network')).toBeInTheDocument();

    rerender(<NetworkFeedEnd kind="everything" scope="person" onLoadOlder={noLoad} />);
    expect(screen.getByText('That is everything they posted')).toBeInTheDocument();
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
