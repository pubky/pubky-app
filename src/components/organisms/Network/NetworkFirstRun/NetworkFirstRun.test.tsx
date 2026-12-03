import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { indexerStatusOf } from '@/test-utils/indexer';
import { NetworkFirstRun } from './NetworkFirstRun';

const fake = vi.hoisted(() => ({ status: null as unknown }));

vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    getLocalIndexStatus: vi.fn(() => fake.status),
    subscribeLocalIndexStatus: vi.fn(() => () => undefined),
    getLocalIndexSettings: vi.fn(() => null),
  },
}));

describe('NetworkFirstRun', () => {
  it('names each step of the network and how far it got, each against the people it holds', () => {
    fake.status = indexerStatusOf({
      state: 'syncing',
      firstSyncPending: true,
      syncedBefore: false,
      asOf: null,
      progress: {
        stage: 'window',
        asked: false,
        again: false,
        steps: [
          { done: 1, total: 1 },
          { done: 12, total: 55 },
        ],
        reach: 3,
        share: 0.4,
        files: { done: 0, total: 0 },
      },
    });

    render(<NetworkFirstRun />);

    expect(screen.getByRole('heading', { name: 'Reading your network' })).toBeInTheDocument();
    const stages = screen.getAllByTestId('network-first-run-stage');
    expect(stages.map((stage) => stage.textContent)).toEqual([
      'You1 of 1 person',
      'People you follow12 of 55 people',
      'People they followWaiting',
      'TagsWaiting',
    ]);
    expect(stages.map((stage) => stage.dataset.active)).toEqual(['false', 'true', 'false', 'false']);
    expect(within(stages[1]).getByRole('progressbar', { name: 'People you follow' })).toBeInTheDocument();
  });

  it('shows no stage before this tab runs an index', () => {
    fake.status = null;

    render(<NetworkFirstRun />);

    expect(screen.getByRole('heading', { name: 'Reading your network' })).toBeInTheDocument();
    expect(screen.queryByTestId('network-first-run-stage')).not.toBeInTheDocument();
  });
});
