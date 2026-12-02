// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { type IndexState, indexState, isFirstRead, isReading, tagsMayGrow } from './indexState';
import type { RuntimeStatus } from './runtime.types';

const idle: RuntimeStatus = {
  state: 'idle',
  seed: 'alice',
  reader: 'this',
  paused: false,
  held: false,
  progress: {
    stage: null,
    asked: false,
    users: { done: 5, total: 5 },
    window: { done: 5, total: 5 },
    files: { done: 3, total: 3 },
  },
  networkUnreachable: false,
  missingUsers: 0,
  windowDays: 30,
  lastSyncAt: 1,
  lastError: null,
  stats: {
    usersPerHop: [1, 4],
    homeserversSeen: 2,
    homeserversFailed: 0,
    lookups: 5,
    streamRequests: 9,
    bodyRequests: 3,
    events: 20,
  },
  firstSyncPending: false,
  bodiesPending: false,
  bodiesFailing: [],
  failedHomeservers: [],
  unresolvedUsers: [],
  syncFailed: false,
  asOf: 1,
  storage: null,
};

const first = { firstSyncPending: true, asOf: null, state: 'syncing' as const };
const scope = (users: { done: number; total: number }, asked = false) => ({
  ...idle.progress,
  stage: 'users' as const,
  asked,
  users,
});

const CASES: Array<[name: string, patch: Partial<RuntimeStatus>, online: boolean, expected: IndexState]> = [
  ['up to date', {}, true, 'upToDate'],
  ['the app says the device is offline, whatever runs', { ...first }, false, 'offline'],
  ['the last sync reached no homeserver and no resolver', { networkUnreachable: true }, true, 'offline'],
  ['paused by the user', { paused: true }, true, 'paused'],
  ['another tab crawls, idle: what it last read', { reader: 'tab', failedHomeservers: ['hs2'] }, true, 'partial'],
  [
    'another tab crawls, reading what someone asked for',
    { reader: 'tab', progress: scope({ done: 2, total: 5 }, true) },
    true,
    'reading',
  ],
  ['the lock passes between tabs', { reader: 'none' }, true, 'upToDate'],
  ['held by the user, in a tab another reads for', { reader: 'tab', held: true }, true, 'paused'],
  ['stopped', { state: 'stopped' }, true, 'paused'],
  [
    'a first sync before the seed’s graph is read',
    { ...first, progress: scope({ done: 0, total: 1 }) },
    true,
    'starting',
  ],
  [
    'a first sync waiting for the saved index',
    { ...first, progress: { ...idle.progress, users: { done: 0, total: 0 } } },
    true,
    'starting',
  ],
  ['a first sync with people to read', { ...first, progress: scope({ done: 12, total: 40 }) }, true, 'reading'],
  ['a sync someone asked for', { state: 'syncing', progress: scope({ done: 1, total: 40 }, true) }, true, 'reading'],
  [
    'a fill with files left',
    { state: 'syncing', progress: { ...idle.progress, stage: 'files', files: { done: 2, total: 9 } } },
    true,
    'reading',
  ],
  ['a sync the interval brought', { state: 'syncing', progress: scope({ done: 1, total: 40 }) }, true, 'upToDate'],
  [
    'a session’s first sync over a store already synced',
    { state: 'syncing', firstSyncPending: true, asOf: 5, progress: scope({ done: 1, total: 40 }) },
    true,
    'upToDate',
  ],
  [
    'a fill with nothing left to try',
    { state: 'syncing', progress: { ...idle.progress, stage: 'files', files: { done: 9, total: 9 } } },
    true,
    'upToDate',
  ],
  ['the last sync threw', { syncFailed: true }, true, 'error'],
  ['the runtime or view failed', { state: 'error', lastError: new Error('view') }, true, 'error'],
  [
    'reading wins over an earlier error',
    { syncFailed: true, state: 'syncing', progress: scope({ done: 1, total: 4 }, true) },
    true,
    'reading',
  ],
  ['a homeserver failed', { failedHomeservers: ['hs2'] }, true, 'partial'],
  ['a user has no homeserver', { unresolvedUsers: ['ghost'] }, true, 'partial'],
  ['files of a homeserver failed', { bodiesFailing: ['hs2'] }, true, 'partial'],
  ['an error is worse than a gap', { syncFailed: true, failedHomeservers: ['hs2'] }, true, 'error'],
];

describe('indexState', () => {
  it.each(CASES)('%s', (_name, patch, online, expected) => {
    expect(indexState({ ...idle, ...patch }, { online })).toBe(expected);
  });

  it('calls a running fill reading only while it has files left', () => {
    const filling = (done: number) => ({
      ...idle,
      progress: { ...idle.progress, stage: 'files' as const, files: { done, total: 4 } },
    });
    expect(isReading(filling(3))).toBe(true);
    expect(isReading(filling(4))).toBe(false);
  });

  it('calls only a store’s first sync, with no saved copy loaded, a first read', () => {
    expect(isFirstRead({ ...idle, ...first })).toBe(true);
    expect(isFirstRead({ ...idle, firstSyncPending: true, asOf: 5 })).toBe(false);
    expect(isFirstRead(idle)).toBe(false);
  });

  it('lets tags grow during a first read or while a fill runs or is due, and not after', () => {
    expect(tagsMayGrow({ ...idle, ...first })).toBe(true);
    expect(tagsMayGrow({ ...idle, bodiesPending: true })).toBe(true);
    expect(tagsMayGrow({ ...idle, firstSyncPending: true, asOf: 5 })).toBe(false);
    // Files that keep failing are missing, not arriving: the partial state says so.
    expect(tagsMayGrow({ ...idle, bodiesFailing: ['hs2'] })).toBe(false);
    expect(tagsMayGrow(idle)).toBe(false);
  });
});
