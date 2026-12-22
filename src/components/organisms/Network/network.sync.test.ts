import type { MissingUser } from '@synonymdev/pubky-indexer';
import { describe, expect, it } from 'vitest';
import { indexerStatusOf } from '@/test-utils/indexer';
import { formatSyncAge, retriesSoon, serverId, STALE_AFTER_MS, syncOf } from './network.sync';

const NOW = Date.UTC(2026, 11, 1, 12);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const lena: MissingUser = {
  user: 'lena-pubky',
  reason: 'homeserverFailing',
  homeserver: 'hs-lena',
  error: 'timed out',
  triedAt: NOW,
  retryAt: null,
};

const kindOf = (overrides: Parameters<typeof indexerStatusOf>[0], online = true) =>
  syncOf(indexerStatusOf(overrides), online, NOW).kind;

describe('syncOf', () => {
  it('says Syncing while the first sync reads, with the share of it in whole percent', () => {
    const view = syncOf(
      indexerStatusOf({
        state: 'syncing',
        firstSyncPending: true,
        syncedBefore: false,
        progress: {
          stage: 'users',
          asked: false,
          again: false,
          steps: [
            { done: 1, total: 1 },
            { done: 18, total: 32 },
          ],
          reach: 3,
          share: 0.386,
          files: { done: 0, total: 0 },
        },
      }),
      true,
      NOW,
    );
    expect(view).toMatchObject({ kind: 'syncing', state: 'reading', percent: 38 });
  });

  it('says Syncing while the tab opens what it holds', () => {
    expect(kindOf({ answering: false })).toBe('syncing');
  });

  it('says Feed ready while files of posts and tags are fetched, with their share', () => {
    const view = syncOf(
      indexerStatusOf({
        state: 'syncing',
        bodiesPending: true,
        asOf: NOW,
        progress: {
          stage: 'files',
          asked: false,
          again: false,
          steps: [],
          reach: 3,
          share: null,
          files: { done: 8055, total: 37085 },
        },
      }),
      true,
      NOW,
    );
    expect(view).toMatchObject({ kind: 'feedReady', percent: 21 });
  });

  it('says Synced up to date, and stale once no sync ran for ten intervals', () => {
    expect(kindOf({ asOf: NOW - MINUTE })).toBe('synced');
    expect(kindOf({ asOf: NOW - STALE_AFTER_MS })).toBe('synced');
    expect(kindOf({ asOf: NOW - 17 * HOUR })).toBe('stale');
    expect(syncOf(indexerStatusOf({ asOf: NOW - 17 * HOUR }), true, NOW)).toMatchObject({
      percent: null,
      asOf: NOW - 17 * HOUR,
    });
  });

  it('says delayed when people other than the account could not be read', () => {
    expect(kindOf({ asOf: NOW, missingUsers: 1 })).toBe('delayed');
    expect(kindOf({ asOf: NOW, missingUsers: 2, seedMissing: lena })).toBe('delayed');
  });

  it('says the homeserver changed when the account’s pubky points to one that holds none of its data', () => {
    expect(kindOf({ asOf: NOW, missingUsers: 1, seedMissing: { ...lena, reason: 'notOnHomeserver' } })).toBe('changed');
  });

  it('says stale for the account’s own data missing otherwise, and for files that could not be fetched', () => {
    expect(kindOf({ asOf: NOW, missingUsers: 1, seedMissing: lena })).toBe('stale');
    expect(kindOf({ asOf: NOW, bodiesFailing: ['hs-1'] })).toBe('stale');
  });

  it('says stale whenever this device cannot sync now: offline, paused, failing or stopped for a newer version', () => {
    expect(kindOf({ asOf: NOW - MINUTE }, false)).toBe('stale');
    expect(kindOf({ asOf: NOW - MINUTE, held: true })).toBe('stale');
    expect(kindOf({ asOf: NOW - MINUTE, syncFailed: true })).toBe('stale');
    expect(kindOf({ asOf: NOW - MINUTE, outdated: true })).toBe('stale');
  });

  it('keeps saying Syncing when nothing was ever synced, as nothing saved can show', () => {
    expect(kindOf({ asOf: null }, false)).toBe('syncing');
    expect(kindOf({ asOf: null, syncFailed: true })).toBe('syncing');
  });
});

describe('formatSyncAge', () => {
  it('gives the age in narrow units, a minute at least', () => {
    expect(formatSyncAge(NOW - 17 * HOUR, NOW, 'en-US')).toBe('17h');
    expect(formatSyncAge(NOW - 5 * MINUTE, NOW, 'en-US')).toBe('5m');
    expect(formatSyncAge(NOW - 2 * 24 * HOUR, NOW, 'en-US')).toBe('2d');
    expect(formatSyncAge(NOW - 10_000, NOW, 'en-US')).toBe('1m');
  });
});

describe('retriesSoon', () => {
  it('holds while everyone is read at the next sync or retried within a minute', () => {
    expect(retriesSoon([lena], NOW)).toBe(true);
    expect(retriesSoon([{ ...lena, retryAt: NOW + 30_000 }], NOW)).toBe(true);
    expect(retriesSoon([lena, { ...lena, retryAt: NOW + 2 * HOUR }], NOW)).toBe(false);
  });
});

describe('serverId', () => {
  it('shows a key’s ends upper case with one ellipsis', () => {
    expect(serverId('8um7abcdefghij1dty')).toBe('8UM7…1DTY');
  });
});
