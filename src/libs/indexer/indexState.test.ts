// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  type IndexState,
  indexState,
  isFirstRead,
  isReading,
  tagsArriving,
  tagsMayGrow,
  type ViewedStatus,
} from './indexState';

const idle: ViewedStatus = {
  state: 'idle',
  seed: 'alice',
  reader: 'this',
  paused: false,
  held: false,
  indexedElsewhere: false,
  outdated: false,
  progress: {
    stage: null,
    asked: false,
    again: false,
    steps: [
      { done: 1, total: 1 },
      { done: 4, total: 4 },
    ],
    reach: 3,
    share: null,
    files: { done: 3, total: 3 },
  },
  networkUnreachable: false,
  missingUsers: 0,
  seedMissing: null,
  windowDays: 30,
  lastSyncAt: 1,
  lastSync: null,
  lastFill: null,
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
  syncedBefore: true,
  bodiesPending: false,
  bodiesFailing: [],
  failedHomeservers: [],
  unresolvedUsers: [],
  syncFailed: false,
  asOf: 1,
  storage: null,
  answering: true,
};

const first = { firstSyncPending: true, syncedBefore: false, asOf: null, state: 'syncing' as const };
/** A scope sync that reached `users` in all: the seed alone, or the seed and one hop more. */
const scope = (users: { done: number; total: number }, asked = false) => ({
  ...idle.progress,
  stage: 'users' as const,
  asked,
  steps:
    users.total <= 1
      ? [users]
      : [
          { done: Math.min(users.done, 1), total: 1 },
          { done: Math.max(users.done - 1, 0), total: users.total - 1 },
        ],
  share: users.done / users.total,
});

const CASES: Array<[name: string, patch: Partial<ViewedStatus>, online: boolean, expected: IndexState]> = [
  ['up to date', {}, true, 'upToDate'],
  ['a store that says up to date, before the view answers', { answering: false }, true, 'starting'],
  ['paused before the view answers', { answering: false, held: true }, true, 'paused'],
  [
    'a view that failed for good before it answered',
    { answering: false, state: 'error', lastError: new Error('mismatch') },
    true,
    'error',
  ],
  ['the app says the device is offline, whatever runs', { ...first }, false, 'offline'],
  ['the last sync reached no homeserver and no resolver', { networkUnreachable: true }, true, 'offline'],
  ['paused by the user', { held: true }, true, 'paused'],
  ['a tab in the background, still reading', { ...first, paused: true }, true, 'reading'],
  ['a tab in the background, its reading over', { paused: true, reader: 'none' }, true, 'upToDate'],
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
  ['a newer build opened in another tab, offline too', { state: 'stopped', outdated: true }, false, 'outdated'],
  [
    'a first sync before its view answers',
    { ...first, answering: false, progress: scope({ done: 0, total: 1 }) },
    true,
    'starting',
  ],
  [
    'a first sync whose view answers, the seed’s graph still unread',
    { ...first, progress: scope({ done: 0, total: 1 }) },
    true,
    'reading',
  ],
  ['a first sync with people to read', { ...first, progress: scope({ done: 12, total: 40 }) }, true, 'reading'],
  ['a sync someone asked for', { state: 'syncing', progress: scope({ done: 1, total: 40 }, true) }, true, 'reading'],
  [
    'a fill with files left',
    {
      state: 'syncing',
      bodiesPending: true,
      progress: { ...idle.progress, stage: 'files', files: { done: 2, total: 9 } },
    },
    true,
    'reading',
  ],
  ['a sync the interval brought', { state: 'syncing', progress: scope({ done: 1, total: 40 }) }, true, 'upToDate'],
  [
    'a sync the interval brought while a fill still has files to fetch',
    {
      state: 'syncing',
      bodiesPending: true,
      progress: { ...scope({ done: 1, total: 40 }), files: { done: 19, total: 161 } },
    },
    true,
    'reading',
  ],
  [
    'a sync the interval brought after a fill stopped short of its files',
    { state: 'syncing', progress: { ...scope({ done: 1, total: 40 }), files: { done: 10, total: 100 } } },
    true,
    'upToDate',
  ],
  [
    'a first sync on this device over a saved copy it loaded',
    { state: 'syncing', firstSyncPending: true, syncedBefore: false, asOf: 5, progress: scope({ done: 1, total: 40 }) },
    true,
    'reading',
  ],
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
      state: 'syncing' as const,
      bodiesPending: true,
      progress: { ...idle.progress, stage: 'files' as const, files: { done, total: 4 } },
    });
    expect(isReading(filling(3))).toBe(true);
    expect(isReading(filling(4))).toBe(false);
  });

  it('calls only a store’s first sync, with no saved copy loaded, a first read', () => {
    expect(isFirstRead({ ...idle, ...first })).toBe(true);
    expect(isFirstRead({ ...idle, firstSyncPending: true, asOf: 5 })).toBe(false);
    expect(isFirstRead(idle)).toBe(false);
    const opening = {
      appliedFiles: 0,
      refusedFiles: 0,
      pendingFiles: 0,
      lastSavedAt: null,
      error: null,
      knownBytes: 0,
    };
    expect(isFirstRead({ ...idle, ...first, savedIndex: { ...opening, loading: true } })).toBe(false);
    expect(isFirstRead({ ...idle, ...first, savedIndex: { ...opening, loading: false } })).toBe(true);
  });

  it('lets tags grow during a first read or while a fill runs or is due, and not after', () => {
    expect(tagsMayGrow({ ...idle, ...first })).toBe(true);
    expect(tagsMayGrow({ ...idle, bodiesPending: true })).toBe(true);
    expect(tagsMayGrow({ ...idle, firstSyncPending: true, asOf: 5 })).toBe(false);
    // Files that keep failing are missing, not arriving: the partial state says so.
    expect(tagsMayGrow({ ...idle, bodiesFailing: ['hs2'] })).toBe(false);
    expect(tagsMayGrow(idle)).toBe(false);
  });

  it('shows tags arriving only while the state says reading: not up to date, paused, offline or failed', () => {
    const filling = {
      ...idle,
      bodiesPending: true,
      progress: { ...idle.progress, stage: 'files' as const, files: { done: 1, total: 4 } },
    };
    expect(tagsArriving(filling, { online: true })).toBe(true);
    // Every queued file tried: Up to date, and a post without tags has none
    const tried = { ...filling, progress: { ...filling.progress, files: { done: 4, total: 4 } } };
    expect(indexState(tried, { online: true })).toBe('upToDate');
    expect(tagsArriving(tried, { online: true })).toBe(false);
    expect(tagsArriving({ ...filling, held: true }, { online: true })).toBe(false);
    expect(tagsArriving(filling, { online: false })).toBe(false);
    expect(tagsArriving({ ...tried, syncFailed: true }, { online: true })).toBe(false);
    expect(tagsArriving(idle, { online: true })).toBe(false);
  });
});
