import type { RuntimeStatus } from '@/libs/indexer';

/** The local index's status, with what this browser lacks to run it. */
export type IndexerStatus = RuntimeStatus & {
  /**
   * This browser cannot verify Ed25519, so no signed packet naming a user's homeserver can be checked and every lookup
   * fails: users are read only where a saved index placed them. No relay failing looks like this.
   */
  packetsUnverifiable: boolean;
};
