import type { RuntimeStatus } from '@/libs/indexer';
import type { IndexerStatus } from '@/services/indexer/indexer.types';

/** A whole local index status for tests: the reading tab, idle, its last sync complete; `overrides` on top. */
export const runtimeStatusOf = (overrides: Partial<RuntimeStatus> = {}): RuntimeStatus => ({
  state: 'idle',
  seed: 'viewer-pubky',
  reader: 'this',
  paused: false,
  held: false,
  progress: {
    stage: null,
    asked: false,
    users: { done: 4, total: 4 },
    window: { done: 4, total: 4 },
    files: { done: 0, total: 0 },
  },
  networkUnreachable: false,
  missingUsers: 0,
  windowDays: 30,
  lastSyncAt: null,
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
  packetsUnverifiable: false,
  relays: [],
  ...overrides,
});
