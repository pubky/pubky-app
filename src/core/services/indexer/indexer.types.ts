import type { Session } from '@synonymdev/pubky';
import type { MissingUser, ViewedStatus } from '@synonymdev/pubky-indexer';
import type { History, Membership, SocialDiagnostics } from '@synonymdev/pubky-indexer/social';
import type { Pubky } from '@/models/models.types';
import type { RelayState } from './indexer.pkarr';

export type { RelayState };

/** The local index's status, with what this browser lacks to run it. */
export type IndexerStatus = ViewedStatus & {
  /**
   * This browser cannot verify Ed25519, so no signed packet naming a user's homeserver can be checked and every lookup
   * fails: users are read only where a saved index placed them. No relay failing looks like this.
   */
  packetsUnverifiable: boolean;
  /**
   * The account's session holds no key of the saved copy: the sign-in did not grant it, so the index stays on this
   * device until the user allows it.
   */
  indexKeyMissing: boolean;
  /** The PKARR relays lookups ask, each with whether this tab paces it after it refused or did not answer. */
  relays: RelayState[];
};

/** What a bug report about the local index carries: the indexer's own diagnostics and this build's. */
export type IndexerDiagnostics = SocialDiagnostics & {
  app: { version: string; packetsUnverifiable: boolean; userAgent: string | null };
};

/** What the local index can say of one person, for the lines their profile shows. */
export interface LocalUserFacts {
  /** `member` of the network, `visited` read on demand, `referenced` known through a post, `null` nothing loaded. */
  membership: Membership | null;
  /** How far back their posts are loaded. */
  history: History;
  /** Why the last sync could not read them, `null` when it could. */
  missing: MissingUser | null;
  /** When this tab last read their homeserver, `null` when it has not this session. */
  lastReadAt: number | null;
}

/** Whom the local index's answers may now differ for: `everyone`, as when an index starts or its members change. */
export type LocalIndexReach = 'everyone' | ReadonlySet<string>;

/** The auth state the local index runs under, as `IndexerCoordinator` hands it down. */
export interface LocalIndexAuth {
  /** The session the app holds, whichever account's it is. */
  session: Session | null;
  /** The account signed in or being restored. */
  account: Pubky | null;
  /** Whether the saved session is being restored or yet to be: not held, and not given up on for now. */
  restoring: boolean;
}

/** Where the transport reads the auth state the index runs under, and hears it change. */
export interface LocalIndexAuthSource {
  current: () => LocalIndexAuth;
  subscribe: (listener: () => void) => () => void;
}
