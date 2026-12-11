import type { Activity, HomeserverFacts, LogEntry, MissingUser } from '@/libs/indexer';
import type { SocialStats, Ties } from '@/libs/indexer/social';
import type { Pubky } from '@/models/models.types';
import { IndexerService } from '@/services/indexer/indexer';
import { NookService } from '@/services/indexer/indexer.nook';
import type { TNookEnrollment } from '@/services/indexer/indexer.nook.types';
import type { LocalIndexSettings } from '@/services/indexer/indexer.settings';
import type {
  IndexerDiagnostics,
  IndexerStatus,
  LocalIndexReach,
  LocalUserFacts,
} from '@/services/indexer/indexer.types';

/** The local index's lifecycle: the account it crawls for or a visitor, page visibility and sign-out. */
export class IndexerApplication {
  private constructor() {}

  /** Starts the account's index, or a signed-out visitor's for `null`. */
  static start(pubky: Pubky | null): void {
    IndexerService.start(pubky);
  }

  static stop(): void {
    IndexerService.stop();
  }

  static pause(): void {
    IndexerService.pause();
  }

  static resume(): void {
    IndexerService.resume();
  }

  static getSettings(): LocalIndexSettings | null {
    return IndexerService.settings();
  }

  static updateSettings(patch: Partial<LocalIndexSettings>): void {
    IndexerService.updateSettings(patch);
  }

  static async clearIndex(): Promise<void> {
    await IndexerService.clearIndex();
  }

  static async deleteSavedCopy(): Promise<void> {
    await IndexerService.deleteSavedCopy();
  }

  static async savedWriters(): Promise<string[] | null> {
    return await IndexerService.savedWriters();
  }

  static async startNookEnrollment(nookUrl: string): Promise<TNookEnrollment> {
    return await NookService.startEnrollment(nookUrl);
  }

  static getStatus(): IndexerStatus | null {
    return IndexerService.status();
  }

  static subscribeStatus(listener: () => void): () => void {
    return IndexerService.subscribeStatus(listener);
  }

  static subscribeChanges(listener: () => void): () => void {
    return IndexerService.subscribeChanges(listener);
  }

  static subscribeAnswers(listener: (reach: LocalIndexReach) => void): () => void {
    return IndexerService.subscribeAnswers(listener);
  }

  static subscribeLog(listener: (entry: LogEntry) => void): () => void {
    return IndexerService.subscribeLog(listener);
  }

  static getLog(): LogEntry[] {
    return IndexerService.log();
  }

  static getHomeservers(): HomeserverFacts[] {
    return IndexerService.homeservers();
  }

  static getMissing(): MissingUser[] {
    return IndexerService.missing();
  }

  static getName(user: string): string | null {
    return IndexerService.nameOf(user);
  }

  static getTies(users: readonly string[]): Map<string, Ties> {
    return IndexerService.ties(users);
  }

  static getActivity(): Activity | null {
    return IndexerService.activity();
  }

  static getUserFacts(user: string): LocalUserFacts | null {
    return IndexerService.userFacts(user);
  }

  static getPostKnownAbsent(compositeId: string): boolean | null {
    return IndexerService.postKnownAbsent(compositeId);
  }

  static getNetworkHistoryComplete(): boolean | null {
    return IndexerService.networkHistoryComplete();
  }

  static getNetworkHasPosts(): boolean | null {
    return IndexerService.networkHasPosts();
  }

  static async getDiagnostics(): Promise<IndexerDiagnostics | null> {
    return IndexerService.diagnostics();
  }

  static async retry(users: readonly string[]): Promise<void> {
    await IndexerService.retry(users);
  }

  static async getStats(): Promise<SocialStats | null> {
    return IndexerService.stats();
  }

  static async getDeviceUsage(): Promise<number | null> {
    return IndexerService.deviceUsage();
  }

  static async refresh(): Promise<void> {
    await IndexerService.refresh();
  }

  /** Deletes the account's index database, or a visitor's for `null`, as sign-out deletes the app's own. */
  static async clear(pubky: Pubky | null): Promise<void> {
    await IndexerService.clear(pubky);
  }
}
