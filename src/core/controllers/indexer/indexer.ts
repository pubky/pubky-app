import { IndexerApplication } from '@/application/indexer/indexer';
import type { SocialStats } from '@/libs/indexer/social';
import { Logger } from '@/libs/logger/logger';
import type { Pubky } from '@/models/models.types';
import type { IndexerStatus } from '@/services/indexer/indexer.types';

/** Entry point of the local index's lifecycle for `IndexerCoordinator`, and of its status for the UI. */
export class IndexerController {
  private constructor() {}

  /** Starts the account's local index, or a signed-out visitor's for `null`; a no-op while that one already runs. */
  static startLocalIndex(pubky: Pubky | null): void {
    IndexerApplication.start(pubky);
  }

  static stopLocalIndex(): void {
    IndexerApplication.stop();
  }

  static pauseLocalIndex(): void {
    IndexerApplication.pause();
  }

  static resumeLocalIndex(): void {
    IndexerApplication.resume();
  }

  /** The running local index's status, `null` when this tab runs none; the same object until it changes. */
  static getLocalIndexStatus(): IndexerStatus | null {
    return IndexerApplication.getStatus();
  }

  static subscribeLocalIndexStatus(listener: () => void): () => void {
    return IndexerApplication.subscribeStatus(listener);
  }

  /** Calls `listener` after each change of what the local index holds. */
  static subscribeLocalIndexChanges(listener: () => void): () => void {
    return IndexerApplication.subscribeChanges(listener);
  }

  /** What the local index's store holds, counted now; `null` when this tab runs none. */
  static async getLocalIndexStats(): Promise<SocialStats | null> {
    return IndexerApplication.getStats();
  }

  /** Bytes this site stores on the device, from the browser's estimate; `null` where it gives none. */
  static async getDeviceStorageUsage(): Promise<number | null> {
    return IndexerApplication.getDeviceUsage();
  }

  /** Syncs the local index now; never waited on, never throws, the status shows how it went. */
  static syncLocalIndexNow(): void {
    void IndexerApplication.refresh().catch((error: unknown) => Logger.debug('Local index sync ended', { error }));
  }

  /**
   * Deletes an index database, the account's or a visitor's for `null`, left from a deploy that read from the local
   * index; never waited on, never throws.
   */
  static discardLocalIndex(pubky: Pubky | null): void {
    void IndexerApplication.clear(pubky).catch((error: unknown) =>
      Logger.debug('Leftover local index not deleted', { error }),
    );
  }
}
