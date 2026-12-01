import type { RuntimeStatus } from '@/libs/indexer';
import type { SocialDiagnostics } from '@/libs/indexer/social';
import type { RelayState } from './indexer.pkarr';

export type { RelayState };

/** The local index's status, with what this browser lacks to run it. */
export type IndexerStatus = RuntimeStatus & {
  /**
   * This browser cannot verify Ed25519, so no signed packet naming a user's homeserver can be checked and every lookup
   * fails: users are read only where a saved index placed them. No relay failing looks like this.
   */
  packetsUnverifiable: boolean;
  /** The PKARR relays lookups ask, each with whether this tab paces it after it refused or did not answer. */
  relays: RelayState[];
};

/** What a bug report about the local index carries: the indexer's own diagnostics and this build's. */
export type IndexerDiagnostics = SocialDiagnostics & {
  app: { version: string; packetsUnverifiable: boolean; userAgent: string | null };
};
