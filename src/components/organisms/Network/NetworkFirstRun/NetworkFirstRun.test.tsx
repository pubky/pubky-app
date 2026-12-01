import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { indexerStatusOf } from '@/test-utils/indexer';
import { NetworkFirstRun } from './NetworkFirstRun';

const fake = vi.hoisted(() => ({ status: null as unknown }));

vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    getLocalIndexStatus: vi.fn(() => fake.status),
    subscribeLocalIndexStatus: vi.fn(() => () => undefined),
  },
}));

describe('NetworkFirstRun', () => {
  it('names what is read and how far each stage got, from the crawl’s own counts', () => {
    fake.status = indexerStatusOf({
      state: 'syncing',
      firstSyncPending: true,
      asOf: null,
      progress: {
        stage: 'window',
        asked: false,
        users: { done: 56, total: 487 },
        window: { done: 12, total: 55 },
        files: { done: 0, total: 0 },
      },
    });

    render(<NetworkFirstRun />);

    expect(screen.getByRole('heading', { name: 'Reading your network' })).toBeInTheDocument();
    const stages = screen.getAllByTestId('network-first-run-stage');
    expect(stages.map((stage) => stage.textContent)).toEqual([
      'People56 of 487 people',
      'Posts12 of 55 people',
      'TagsWaiting',
    ]);
    expect(stages.map((stage) => stage.dataset.active)).toEqual(['false', 'true', 'false']);
    expect(within(stages[1]).getByRole('progressbar', { name: 'Posts' })).toBeInTheDocument();
  });

  it('shows no stage before this tab runs an index', () => {
    fake.status = null;

    render(<NetworkFirstRun />);

    expect(screen.getByRole('heading', { name: 'Reading your network' })).toBeInTheDocument();
    expect(screen.queryByTestId('network-first-run-stage')).not.toBeInTheDocument();
  });
});
