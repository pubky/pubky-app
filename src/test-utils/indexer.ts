import type { RuntimeStatus } from '@/libs/indexer';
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
  relays: [],
  ...overrides,
});
