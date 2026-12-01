import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { indexerStatusOf } from '@/test-utils/indexer';
import { NetworkSummary } from './NetworkSummary';

const NOW = Date.UTC(2026, 11, 1, 12);
const fake = vi.hoisted(() => ({ status: null as unknown, online: true }));

vi.mock('@/hooks/useNetworkStatus/useNetworkStatus', () => ({ useNetworkStatus: () => fake.online }));
vi.mock('../useNow', () => ({ useNow: () => Date.UTC(2026, 11, 1, 12) }));
vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    getLocalIndexStatus: vi.fn(() => fake.status),
    subscribeLocalIndexStatus: vi.fn(() => () => undefined),
    syncLocalIndexNow: vi.fn(),
  },
}));

const summaryOf = (overrides: Partial<IndexerStatus>, onNavigate = vi.fn()) => {
  fake.status = indexerStatusOf({ asOf: NOW - 2 * 60_000, ...overrides });
  render(<NetworkSummary onNavigate={onNavigate} />);
  return onNavigate;
};

const facts = () =>
  within(screen.getByTestId('network-summary'))
    .queryAllByRole('listitem')
    .map((item) => item.textContent);

const PEOPLE_STAGE = (done: number, total: number, asked = false): IndexerStatus['progress'] => ({
  stage: 'users',
  asked,
  users: { done, total },
  window: { done: 0, total },
  files: { done: 0, total: 0 },
});

describe('NetworkSummary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fake.online = true;
  });

  it('says the state, one bar for the stage named, and the facts that apply while reading', () => {
    summaryOf({ state: 'syncing', firstSyncPending: true, asOf: null, progress: PEOPLE_STAGE(212, 487) });

    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Reading your network, 212 of 487 people');
    const progress = screen.getByTestId('network-summary-progress');
    expect(progress).toHaveTextContent('People');
    expect(progress).toHaveTextContent('212 of 487');
    expect(within(progress).getByRole('progressbar')).toHaveAttribute('aria-valuenow', String((212 / 487) * 100));
    expect(facts()).toEqual(['Older than 30 days loads when you scroll']);
  });

  it('names the posts and then the tags as the work moves on', () => {
    summaryOf({
      progress: { ...PEOPLE_STAGE(0, 0, true), stage: 'files', files: { done: 30, total: 120 } },
      state: 'syncing',
    });

    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Reading tags, 30 of 120');
    expect(screen.getByTestId('network-summary-progress')).toHaveTextContent('Tags');
  });

  it('shows no bar and never says synced or syncing once nothing runs', () => {
    summaryOf({
      unresolvedUsers: ['ghost'],
      missingUsers: 6,
      savedIndex: {
        appliedFiles: 0,
        refusedFiles: 0,
        pendingFiles: 0,
        lastSavedAt: NOW - 5 * 60_000,
        error: null,
        knownBytes: 0,
      },
    });

    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Up to date, 6 people unreachable');
    expect(screen.queryByTestId('network-summary-progress')).toBeNull();
    // The sentence names the people already.
    expect(facts()).toEqual(['Older than 30 days loads when you scroll', 'Saved to your storage 5 minutes ago']);
    expect(screen.getByTestId('network-summary').textContent).not.toMatch(/synced|syncing/i);
  });

  it('says when it was last up to date', () => {
    summaryOf({});
    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Up to date, 2 minutes ago');
  });

  it('keeps to three facts and shows no counter or key', () => {
    summaryOf({
      leading: false,
      packetsUnverifiable: true,
      missingUsers: 4,
      bodiesFailing: ['hs-two-key'],
      savedIndex: { appliedFiles: 2, refusedFiles: 0, pendingFiles: 0, lastSavedAt: NOW, error: null, knownBytes: 0 },
    });

    expect(screen.getByTestId('network-summary-sentence')).toHaveTextContent('Paused');
    expect(facts()).toEqual([
      'This browser cannot check where people keep their data',
      'Another tab is reading your network',
      '4 people unreachable',
    ]);
    expect(screen.getByTestId('network-summary').textContent).not.toContain('hs-two-key');
  });

  it('says a relay asks to slow down and the storage refused this session, before the rest', () => {
    const refused = Object.assign(new Error('your storage refused this session (401)'), {
      name: 'StorageRefusedError',
    });
    summaryOf({
      relays: [
        { relay: 'https://a.relay', refusing: false, nextAt: null },
        { relay: 'https://b.relay', refusing: true, nextAt: NOW + 2000 },
      ],
      savedIndex: {
        appliedFiles: 0,
        refusedFiles: 0,
        pendingFiles: 1,
        lastSavedAt: null,
        error: refused,
        knownBytes: 0,
      },
    });

    expect(facts()).toEqual([
      'A lookup relay asks to slow down, so some people wait',
      'Your storage refused this session, so the saved copy waits',
      'Older than 30 days loads when you scroll',
    ]);
  });

  it('syncs now, but not while a sync someone asked for runs or another tab reads', () => {
    summaryOf({});
    fireEvent.click(screen.getByTestId('network-summary-sync'));
    expect(IndexerController.syncLocalIndexNow).toHaveBeenCalledOnce();
  });

  it('disables syncing while another tab reads', () => {
    summaryOf({ leading: false });
    expect(screen.getByTestId('network-summary-sync')).toBeDisabled();
  });

  it('disables syncing while an asked sync runs', () => {
    summaryOf({ state: 'syncing', progress: PEOPLE_STAGE(1, 4, true) });
    expect(screen.getByTestId('network-summary-sync')).toBeDisabled();
  });

  it('leads to the Network page and closes', () => {
    const onNavigate = summaryOf({});
    const link = screen.getByTestId('network-summary-settings');

    expect(link).toHaveAttribute('href', '/settings/network');
    fireEvent.click(link);
    expect(onNavigate).toHaveBeenCalledOnce();
  });
});
