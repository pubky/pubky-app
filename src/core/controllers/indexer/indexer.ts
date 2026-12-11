import { IndexerApplication } from '@/application/indexer/indexer';
import { isNookWriter } from '@/config/indexer';
import type { Activity, HomeserverFacts, LogEntry, MissingUser } from '@/libs/indexer';
import type { SocialStats, Ties } from '@/libs/indexer/social';
import { Logger } from '@/libs/logger/logger';
import { getNookUrl } from '@/libs/runtime-config/runtime-config';
import type { Pubky } from '@/models/models.types';
import type { TNookEnrollment } from '@/services/indexer/indexer.nook.types';
import type { LocalIndexSettings } from '@/services/indexer/indexer.settings';
import type {
  IndexerDiagnostics,
  IndexerStatus,
  LocalIndexReach,
  LocalUserFacts,
} from '@/services/indexer/indexer.types';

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

  /** This device's settings of the signed-in account's index; `null` for a visitor or when none runs. */
  static getLocalIndexSettings(): LocalIndexSettings | null {
    return IndexerApplication.getSettings();
  }

  /** Changes this device's settings of the account's index; every tab of the device applies them. */
  static updateLocalIndexSettings(patch: Partial<LocalIndexSettings>): void {
    IndexerApplication.updateSettings(patch);
  }

  /** Deletes this device's index of the account and reads the network again; settles once it started again. */
  static async clearLocalIndex(): Promise<void> {
    await IndexerApplication.clearIndex();
  }

  /** Stops keeping the saved copy on this device and deletes it from the account's storage. */
  static async deleteLocalIndexSavedCopy(): Promise<void> {
    await IndexerApplication.deleteSavedCopy();
  }

  /**
   * The Nook that keeps the signed-in user's saved copy, its writer id, once it folded: `null` while none did, or when
   * no account's index runs here. A read that fails rejects.
   */
  static async fetchNookWriter(): Promise<string | null> {
    const writers = await IndexerApplication.savedWriters();
    return writers?.find(isNookWriter) ?? null;
  }

  /**
   * Asks the deploy's Nook (`PUBKY_RUNTIME_NOOK_URL`) for the link the user approves to enroll: `unavailable` without
   * one, or when it fails, which is logged; the page offers to try again.
   */
  static async startNookEnrollment(): Promise<TNookEnrollment> {
    const nookUrl = getNookUrl();
    if (nookUrl === undefined) return { status: 'unavailable' };
    try {
      return await IndexerApplication.startNookEnrollment(nookUrl);
    } catch (error) {
      Logger.error('Could not start a Nook enrollment', { error, nookUrl });
      return { status: 'unavailable' };
    }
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

  /**
   * Calls `listener` with whom the local index's answers may now differ for: everyone as an index starts, then whom each
   * change names.
   */
  static subscribeLocalIndexAnswers(listener: (reach: LocalIndexReach) => void): () => void {
    return IndexerApplication.subscribeAnswers(listener);
  }

  /** Calls `listener` with each event the local index of this tab logs. */
  static subscribeLocalIndexLog(listener: (entry: LogEntry) => void): () => void {
    return IndexerApplication.subscribeLog(listener);
  }

  /** This tab's local index events, oldest first. */
  static getLocalIndexLog(): LogEntry[] {
    return IndexerApplication.getLog();
  }

  /** What this tab's crawls learned of each homeserver this session. */
  static getLocalIndexHomeservers(): HomeserverFacts[] {
    return IndexerApplication.getHomeservers();
  }

  /** The people of the last sync nothing could be read of, with why. */
  static getLocalIndexMissing(): MissingUser[] {
    return IndexerApplication.getMissing();
  }

  /** The name a person's stored profile gives, `null` without one. */
  static getLocalIndexName(user: string): string | null {
    return IndexerApplication.getName(user);
  }

  /** What ties the account to each of these people in the local index: follows, replies, shares, mentions, tags. */
  static getLocalIndexTies(users: readonly string[]): Map<string, Ties> {
    return IndexerApplication.getTies(users);
  }

  /** What the local index says of one person now: in the network or not, how far back, readable or not. */
  static getLocalIndexUserFacts(user: Pubky): LocalUserFacts | null {
    return IndexerApplication.getUserFacts(user);
  }

  /** Whether the local index proves a post gone, not only unloaded; `null` when this tab runs no index. */
  static getLocalIndexPostKnownAbsent(compositeId: string): boolean | null {
    return IndexerApplication.getPostKnownAbsent(compositeId);
  }

  /** Whether every member's posts are loaded back to their first; `null` when this tab runs no index. */
  static getLocalIndexNetworkHistoryComplete(): boolean | null {
    return IndexerApplication.getNetworkHistoryComplete();
  }

  /** Whether any member of the network has a post the index holds; `null` when this tab runs no index. */
  static getLocalIndexNetworkHasPosts(): boolean | null {
    return IndexerApplication.getNetworkHasPosts();
  }

  /** Status, homeservers, missing people, log and a stats summary, as JSON; `null` when this tab runs none. */
  static async getLocalIndexDiagnostics(): Promise<IndexerDiagnostics | null> {
    return IndexerApplication.getDiagnostics();
  }

  /** Reads these people again now, past any backoff; settles once read or failed, never rejects. */
  static retryLocalIndexUsers(users: readonly string[]): Promise<void> {
    return IndexerApplication.retry(users).catch((error: unknown) =>
      Logger.debug('Local index retry ended', { error }),
    );
  }

  /** What the local index's store holds, counted now; `null` when this tab runs none. */
  static async getLocalIndexStats(): Promise<SocialStats | null> {
    return IndexerApplication.getStats();
  }

  /** Bytes this site stores on the device, from the browser's estimate; `null` where it gives none. */
  static async getDeviceStorageUsage(): Promise<number | null> {
    return IndexerApplication.getDeviceUsage();
  }

  /**
   * Syncs the local index now, in the tab that reads for this one when another does; settles once the sync ended or
   * failed, never rejects: the status shows how it went.
   */
  static syncLocalIndexNow(): Promise<void> {
    return IndexerApplication.refresh().catch((error: unknown) => Logger.debug('Local index sync ended', { error }));
  }

  /** The reading tab's requests, events, files and bytes per second and in total; `null` when this tab runs none. */
  static getLocalIndexActivity(): Activity | null {
    return IndexerApplication.getActivity();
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
