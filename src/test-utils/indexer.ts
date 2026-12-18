import type { RuntimeStatus } from '@synonymdev/pubky-indexer';
import type { RecordCounts, SocialStats } from '@synonymdev/pubky-indexer/social';
import type { IndexerStatus } from '@/services/indexer/indexer.types';

/** A whole local index status for tests: the reading tab, idle, its last sync complete; `overrides` on top. */
export const runtimeStatusOf = (overrides: Partial<RuntimeStatus> = {}): RuntimeStatus => ({
  state: 'idle',
  seed: 'viewer-pubky',
  reader: 'this',
  paused: false,
  held: false,
  outdated: false,
  indexedElsewhere: false,
  progress: {
    stage: null,
    asked: false,
    again: false,
    steps: [
      { done: 1, total: 1 },
      { done: 2, total: 2 },
      { done: 1, total: 1 },
    ],
    reach: 3,
    share: null,
    files: { done: 0, total: 0 },
  },
  networkUnreachable: false,
  missingUsers: 0,
  seedMissing: null,
  windowDays: 30,
  lastSyncAt: null,
  lastSync: null,
  lastFill: null,
  lastError: null,
  stats: {
    usersPerHop: [1, 2, 1],
    homeserversSeen: 1,
    homeserversFailed: 0,
    lookups: 4,
    streamRequests: 9,
    bodyRequests: 16,
    events: 25,
  },
  firstSyncPending: false,
  syncedBefore: true,
  bodiesPending: false,
  bodiesFailing: [],
  failedHomeservers: [],
  unresolvedUsers: [],
  syncFailed: false,
  asOf: null,
  storage: null,
  ...overrides,
});

export const indexerStatusOf = (overrides: Partial<IndexerStatus> = {}): IndexerStatus => ({
  ...runtimeStatusOf(overrides),
  answering: true,
  packetsUnverifiable: false,
  indexKeyMissing: false,
  relays: [],
  ...overrides,
});

const MB = 1024 * 1024;

/** Record counts holding nothing but their size. */
export const recordCountsOf = (estimatedBytes: number, windowedBytes = 0): RecordCounts => ({
  posts: 0,
  replies: 0,
  reposts: 0,
  postTags: 0,
  userTags: 0,
  otherTags: 0,
  follows: 0,
  profiles: 0,
  files: 0,
  waiting: 0,
  older: 0,
  tombstones: 0,
  estimatedBytes,
  windowedBytes,
});

/** The production network of 2026-12-01 in round numbers: 55 people followed, 431 two hops out, 1,500 one further. */
export const socialStatsOf = (overrides: Partial<SocialStats> = {}): SocialStats => ({
  seed: 'viewer-pubky',
  atMs: Date.UTC(2026, 11, 1, 12),
  people: 487,
  totals: recordCountsOf(3 * MB, 2 * MB),
  hops: [
    { hop: 0, people: 1, records: recordCountsOf(20_000) },
    { hop: 1, people: 55, records: recordCountsOf(MB) },
    { hop: 2, people: 431, records: recordCountsOf(2 * MB) },
  ],
  next: { hop: 3, people: 1500, unknown: 0, capped: false },
  persons: [],
  homeservers: [],
  feeds: [],
  visits: { kinds: [], records: recordCountsOf(0) },
  leftover: recordCountsOf(0),
  ...overrides,
});
