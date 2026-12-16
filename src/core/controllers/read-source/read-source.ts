import { ReadSourceApplication } from '@/application/read-source/read-source';
import type { IndexerSource } from '@/libs/runtime-config/runtime-config.schema';
import type { Pubky } from '@/models/models.types';
import type { ReadReason, ReadSourceChoice } from '@/services/read-source/read-source';

/** Where the app's reads come from now, for the UI and the coordinators, and the user's say in it. */
export class ReadSourceController {
  private constructor() {}

  /** The sources reads are asked of now, in order; the same array until the pick changes. */
  static getReadSources(): readonly IndexerSource[] {
    return ReadSourceApplication.sources();
  }

  /** Why reads come from the sources they do now: Nexus, the build, the user's choice or a failover. */
  static getReadReason(): ReadReason {
    return ReadSourceApplication.reason();
  }

  /** Whether Nexus is unreachable and the user has not said yet whether to read from the local index meanwhile. */
  static getFailoverOffered(): boolean {
    return ReadSourceApplication.failoverOffered();
  }

  /** Whether another writer holding the indexer lock keeps the account's local index, as its index last said here. */
  static getLocalIndexKeptElsewhere(): boolean {
    return ReadSourceApplication.keptElsewhere();
  }

  /** Keeps what the account's running index says of who keeps it. */
  static setLocalIndexKeptElsewhere(owner: Pubky, elsewhere: boolean): void {
    ReadSourceApplication.setKeptElsewhere(owner, elsewhere);
  }

  /** The user's choice that applies now, the account's on this device or a visitor's. */
  static getReadSourceChoice(): ReadSourceChoice {
    return ReadSourceApplication.choice();
  }

  /** Makes the account's choice apply, a visitor's for `null`. */
  static setReadSourceOwner(owner: Pubky | null): void {
    ReadSourceApplication.setOwner(owner);
  }

  /** Lets the app read from Nexus, or keeps it to the local index alone. */
  static setUseNexus(useNexus: boolean): void {
    ReadSourceApplication.setUseNexus(useNexus);
  }

  /** Keeps whether the app may read from the local index while Nexus is unreachable, asked once. */
  static answerFailover(accepted: boolean): void {
    ReadSourceApplication.answerFailover(accepted);
  }

  /** How many times this tab's reads moved to other sources, each after the cache let go of the earlier answers. */
  static getReadSourceGeneration(): number {
    return ReadSourceApplication.generation();
  }

  /** Calls `listener` after any input of the read source changed. */
  static subscribeReadSource(listener: () => void): () => void {
    return ReadSourceApplication.subscribe(listener);
  }
}
