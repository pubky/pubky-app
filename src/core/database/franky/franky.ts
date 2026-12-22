import Dexie from 'dexie';
import {
  DB_CLOSE_RECHECK_DELAYS_MS,
  DB_INIT_MAX_ATTEMPTS,
  DB_INIT_RETRY_BASE_DELAY_MS,
  DB_NAME,
  DB_VERSION,
} from '@/config/database';
import { TRANSIENT_INDEXED_DB_ERROR_NAMES } from '@/database/franky/franky.constants';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { Logger } from '@/libs/logger/logger';
import { type BookmarkModelSchema, bookmarkTableSchema } from '@/models/bookmark/bookmark.schema';
import { type DraftModelSchema, draftTableSchema } from '@/models/draft/draft.schema';
import { type FeedModelSchema, feedTableSchema } from '@/models/feed/feed.schema';
import { type FileDetailsModelSchema, fileDetailsTableSchema } from '@/models/file/fileDetails.schema';
import { type HotTagsModelSchema, hotTagsTableSchema } from '@/models/hot/hot.schema';
import { type LockModelSchema, lockTableSchema } from '@/models/locks/locks.schema';
import type { Pubky } from '@/models/models.types';
import { type ModerationModelSchema, moderationTableSchema } from '@/models/moderation/moderation.schema';
import { notificationTableSchema } from '@/models/notification/notification.schema';
import type { FlatNotification } from '@/models/notification/notification.types';
import { type PostCountsModelSchema, postCountsTableSchema } from '@/models/post/counts/postCounts.schema';
import { type PostDetailsModelSchema, postDetailsTableSchema } from '@/models/post/details/postDetails.schema';
import {
  type PostRelationshipsModelSchema,
  postRelationshipsTableSchema,
} from '@/models/post/relationships/postRelationships.schema';
import { type PostTtlModelSchema, postTtlTableSchema } from '@/models/post/ttl/postTtl.schema';
import { type TagCollectionModelSchema, tagCollectionTableSchema } from '@/models/shared/tag/tag.schema';
import { type PostStreamModelSchema, postStreamTableSchema } from '@/models/stream/post/postStream.schema';
import { type TagStreamModelSchema, tagStreamTableSchema } from '@/models/stream/tag/tagStream.schema';
import { type UserStreamModelSchema, userStreamTableSchema } from '@/models/stream/user/userStream.schema';
import {
  type UserConnectionsModelSchema,
  userConnectionsTableSchema,
} from '@/models/user/connections/userConnections.schema';
import { type UserCountsModelSchema, userCountsTableSchema } from '@/models/user/counts/userCounts.schema';
import { type UserDetailsModelSchema, userDetailsTableSchema } from '@/models/user/details/userDetails.schema';
import {
  type UserRelationshipsModelSchema,
  userRelationshipsTableSchema,
} from '@/models/user/relationships/userRelationships.schema';
import { type UserTtlModelSchema, userTtlTableSchema } from '@/models/user/ttl/userTtl.schema';

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * WebKit/iOS Safari throws these (often as the `cause` of a wrapped AppError) when an
 * IndexedDB connection is severed mid-operation rather than because of a real data problem.
 * These failures are typically transient and recover on a fresh open attempt.
 */
const TRANSIENT_INDEXED_DB_ERROR_PATTERNS = [
  'connection to indexed database server lost',
  'database deleted by request of the user',
  'transaction aborted',
  'in-progress transaction',
];

/** Browsers expose a named quota error; Dexie can wrap it in `inner` and AppError in `cause`. */
export function isIndexedDbQuotaError(error: unknown): boolean {
  const pending = [error];
  const seen = new Set<object>();
  while (pending.length) {
    const current = pending.pop();
    if (!current || typeof current !== 'object' || seen.has(current)) continue;
    seen.add(current);
    if ('name' in current && current.name === 'QuotaExceededError') return true;
    if ('inner' in current) pending.push(current.inner);
    if ('cause' in current) pending.push(current.cause);
  }
  return false;
}

/**
 * Walks the `cause` chain of a thrown value and reports whether any link looks like a
 * transient IndexedDB failure (as opposed to a deterministic schema/logic error).
 *
 * Used by `initialize()` below; exported (not module-private) for direct unit testing and
 * for reuse on the post-init write path (see PUBKY-APP-34).
 */
export function isTransientIndexedDbError(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;

  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current);

    const name = typeof (current as { name?: unknown }).name === 'string' ? (current as { name: string }).name : '';
    const message =
      typeof (current as { message?: unknown }).message === 'string' ? (current as { message: string }).message : '';
    const haystack = `${name} ${message}`.toLowerCase();

    if (
      TRANSIENT_INDEXED_DB_ERROR_NAMES.has(name) ||
      TRANSIENT_INDEXED_DB_ERROR_PATTERNS.some((pattern) => haystack.includes(pattern))
    ) {
      return !isIndexedDbQuotaError(error);
    }

    current = (current as { cause?: unknown }).cause;
  }

  return false;
}

interface InitializeOptions {
  /**
   * Whether a stored-version mismatch may delete and recreate the database once this page has
   * already done so. `true` for the page's own start-up and the user's retry (default); `false`
   * when re-initializing after an unexpected close, so a tab running another build cannot take
   * turns with this one recreating the database (ADR-0019). The `false` path also probes without
   * `Dexie.exists()`; see `runInitializeAfterClose`.
   */
  allowRecreate?: boolean;
}

export class AppDatabase extends Dexie {
  private static readonly DEXIE_VERSION_MULTIPLIER = 10;

  /** Set once this page has deleted and recreated the database (`recreateDatabase`) in its lifetime. */
  private recreatedThisPageLifetime = false;

  /**
   * Set when another connection's delete or upgrade closed ours (`versionchange`); read and cleared by `initialize()`,
   * and cleared again when that run settles.
   * A forced close (storage eviction, cleared site data) closes the connection without it.
   */
  private closedByOtherConnection = false;

  // User
  user_counts!: Dexie.Table<UserCountsModelSchema>;
  user_details!: Dexie.Table<UserDetailsModelSchema>;
  user_relationships!: Dexie.Table<UserRelationshipsModelSchema>;
  user_tags!: Dexie.Table<TagCollectionModelSchema<Pubky>>;
  user_connections!: Dexie.Table<UserConnectionsModelSchema>;
  user_ttl!: Dexie.Table<UserTtlModelSchema>;
  notifications!: Dexie.Table<FlatNotification>;
  // Post
  post_counts!: Dexie.Table<PostCountsModelSchema>;
  post_details!: Dexie.Table<PostDetailsModelSchema>;
  post_relationships!: Dexie.Table<PostRelationshipsModelSchema>;
  post_tags!: Dexie.Table<TagCollectionModelSchema<string>>;
  post_ttl!: Dexie.Table<PostTtlModelSchema>;
  // File
  file_details!: Dexie.Table<FileDetailsModelSchema>;
  // Streams
  post_streams!: Dexie.Table<PostStreamModelSchema>;
  unread_post_streams!: Dexie.Table<PostStreamModelSchema>;
  user_streams!: Dexie.Table<UserStreamModelSchema>;
  tag_streams!: Dexie.Table<TagStreamModelSchema>;
  // Bookmarks
  bookmarks!: Dexie.Table<BookmarkModelSchema>;
  // Hot tags
  hot_tags!: Dexie.Table<HotTagsModelSchema>;
  // Feeds
  feeds!: Dexie.Table<FeedModelSchema>;
  // Composer drafts
  drafts!: Dexie.Table<DraftModelSchema>;
  // Moderation
  moderation!: Dexie.Table<ModerationModelSchema>;
  locks!: Dexie.Table<LockModelSchema>;

  constructor(databaseName: string = DB_NAME) {
    super(databaseName);

    try {
      this.version(DB_VERSION).stores({
        // User related tables
        user_counts: userCountsTableSchema,
        user_details: userDetailsTableSchema,
        user_relationships: userRelationshipsTableSchema,
        user_connections: userConnectionsTableSchema,
        user_ttl: userTtlTableSchema,
        user_tags: tagCollectionTableSchema,
        notifications: notificationTableSchema,
        // Post related tables
        post_counts: postCountsTableSchema,
        post_details: postDetailsTableSchema,
        post_relationships: postRelationshipsTableSchema,
        post_tags: tagCollectionTableSchema,
        post_ttl: postTtlTableSchema,
        // File related tables
        file_details: fileDetailsTableSchema,
        // Streams
        post_streams: postStreamTableSchema,
        unread_post_streams: postStreamTableSchema,
        user_streams: userStreamTableSchema,
        tag_streams: tagStreamTableSchema,
        // Bookmarks
        bookmarks: bookmarkTableSchema,
        // Hot tags
        hot_tags: hotTagsTableSchema,
        // Feeds
        feeds: feedTableSchema,
        // Composer drafts
        drafts: draftTableSchema,
        // Moderation
        moderation: moderationTableSchema,
        locks: lockTableSchema,
      });
    } catch (error) {
      throw Err.database(DatabaseErrorCode.SCHEMA_ERROR, 'Failed to initialize database schema of indexedDB', {
        service: ErrorService.Local,
        operation: 'constructor',
        cause: error,
      });
    }

    // Dexie runs the newest `versionchange` subscriber first, so this one runs before Dexie's own listener closes
    // the connection, which is where DatabaseProvider's close handler starts the re-initialization.
    this.on('versionchange', () => {
      this.closedByOtherConnection = true;
    });
  }

  /**
   * Reads the stored native version, or `null` when the database does not exist. A versionless open never
   * upgrades an existing database, so it never fires `versionchange` at another connection; when the database is
   * missing, the upgrade it would start is aborted, so nothing is created and nothing has to be deleted again
   * (unlike `Dexie.exists()`, whose stub delete closes another tab's connection, ADR-0019).
   */
  private async getExistingDbVersion(): Promise<number | null> {
    return new Promise((resolve, reject) => {
      try {
        if (typeof indexedDB === 'undefined') {
          resolve(null);
          return;
        }

        let isMissing = false;
        const request = indexedDB.open(this.name);

        request.onupgradeneeded = () => {
          isMissing = true;
          request.transaction?.abort();
          request.result.close();
        };

        request.onerror = (event) => {
          if (isMissing && !isIndexedDbQuotaError(request.error)) {
            // Our own abort above, not a failure: the database does not exist.
            event.preventDefault();
            resolve(null);
            return;
          }

          if (request.error) {
            reject(request.error);
            return;
          }

          resolve(null);
        };

        request.onsuccess = () => {
          const version = request.result.version;
          request.result.close();
          resolve(typeof version === 'number' ? version : null);
        };
      } catch (error) {
        reject(error);
      }
    });
  }

  private normalizeStoredVersion(version: number | null): number | null {
    if (version === null) {
      return null;
    }

    // Dexie always multiplies the version by 10 internally
    // If the version is >= 10, it's been multiplied by Dexie, so divide it back
    if (version >= AppDatabase.DEXIE_VERSION_MULTIPLIER) {
      return version / AppDatabase.DEXIE_VERSION_MULTIPLIER;
    }

    // If version is < 10, it's the raw user version (shouldn't happen in practice)
    return version;
  }

  private async recreateDatabase(currentVersion: number | null, rawVersion?: number | null) {
    try {
      this.close();

      if (typeof indexedDB !== 'undefined') {
        await new Promise<void>((resolve, reject) => {
          const deleteRequest = indexedDB.deleteDatabase(this.name);

          deleteRequest.onblocked = () => {
            Logger.warn(
              'Database deletion is blocked by open connections. Please close all other tabs/windows using this application.',
              {
                databaseName: this.name,
                hint: 'Close other browser tabs or windows that may be using this database',
              },
            );
          };

          deleteRequest.onsuccess = () => resolve();
          deleteRequest.onerror = () => reject(deleteRequest.error ?? new Error('Failed to delete database'));
        });
      } else {
        // Use Dexie.delete() which coordinates with other Dexie contexts
        await Dexie.delete(this.name);
      }
    } catch (error) {
      throw Err.database(DatabaseErrorCode.DELETE_FAILED, 'Failed to delete outdated database, indexedDB', {
        service: ErrorService.Local,
        operation: 'recreateDatabase',
        context: {
          currentVersion,
          rawVersion,
          expectedVersion: DB_VERSION,
          databaseName: this.name,
        },
        cause: error,
      });
    }

    try {
      // Note: expected new DB version is already set in the constructor this.version(DB_VERSION)
      await this.open();
      Logger.info('Database recreated with new schema');
    } catch (error) {
      throw Err.database(DatabaseErrorCode.INIT_FAILED, 'Failed to open database after recreation', {
        service: ErrorService.Local,
        operation: 'recreateDatabase',
        context: {
          version: DB_VERSION,
          rawVersion,
          databaseName: this.name,
        },
        cause: error,
      });
    }
  }

  /** Every recreate goes through here, so the loop-breaker's flag cannot be missed on any path. */
  private async recreateForThisPage(currentVersion: number | null, rawVersion: number | null) {
    await this.recreateDatabase(currentVersion, rawVersion);
    this.recreatedThisPageLifetime = true;
    return { wasDbReset: true };
  }

  async initialize({ allowRecreate = true }: InitializeOptions = {}): Promise<{ wasDbReset: boolean }> {
    const wasClosedByOtherConnection = this.closedByOtherConnection;
    this.closedByOtherConnection = false;

    try {
      return await this.initializeWithRetries(allowRecreate, wasClosedByOtherConnection);
    } finally {
      // A `versionchange` during this run closes the connection without a re-initialization of its own
      // (DatabaseProvider ignores closes while initializing), so it must not carry over to the next run.
      this.closedByOtherConnection = false;
    }
  }

  private async initializeWithRetries(
    allowRecreate: boolean,
    wasClosedByOtherConnection: boolean,
  ): Promise<{ wasDbReset: boolean }> {
    if (typeof indexedDB === 'undefined') {
      Logger.warn('IndexedDB is not available in this environment. Skipping database initialization.');
      return { wasDbReset: false };
    }

    for (let attempt = 1; ; attempt++) {
      try {
        const result = allowRecreate
          ? await this.runInitialize()
          : await this.runInitializeAfterClose(wasClosedByOtherConnection);

        // A prior retry may have called this.close(), which disables Dexie's auto-open.
        // The version-match paths of both run* methods return without opening, so guarantee the
        // connection is open before reporting success — otherwise queries would throw
        // DatabaseClosedError even though initialization "succeeded". A transient failure
        // here is caught below and retried like any other.
        if (!this.isOpen()) {
          await this.open();
        }

        return result;
      } catch (error) {
        const isLastAttempt = attempt >= DB_INIT_MAX_ATTEMPTS;

        // iOS Safari / in-app browsers can drop the IndexedDB connection mid-open.
        // Reset Dexie's internal state and retry before surfacing a hard failure.
        if (!isLastAttempt && isTransientIndexedDbError(error)) {
          Logger.warn('Transient IndexedDB error during initialization. Retrying...', {
            attempt,
            maxAttempts: DB_INIT_MAX_ATTEMPTS,
          });
          this.close();
          // Backoff grows quadratically (150ms -> 600ms across the two retries
          // allowed by DB_INIT_MAX_ATTEMPTS = 3): Safari evicts the DB under
          // storage pressure and needs real time to release the handles, so a
          // linear 150ms step gave up too early (PUBKY-APP-2Q).
          await delay(DB_INIT_RETRY_BASE_DELAY_MS * attempt * attempt);
          continue;
        }

        if (error instanceof Error && error.name === 'AppError') throw error;

        throw Err.database(DatabaseErrorCode.INIT_FAILED, 'Failed to initialize database, indexedDB', {
          service: ErrorService.Local,
          operation: 'initialize',
          cause: error,
        });
      }
    }
  }

  private async runInitialize(): Promise<{ wasDbReset: boolean }> {
    const dbExists = await Dexie.exists(this.name);

    if (!dbExists) {
      Logger.info('Creating new database...');
      await this.open();
      return { wasDbReset: true };
    }

    let rawVersion: number | null = null;
    let currentVersion: number | null = null;

    try {
      rawVersion = await this.getExistingDbVersion();
      currentVersion = this.normalizeStoredVersion(rawVersion);
    } catch (error) {
      // Neither a full disk nor an interrupted connection means the stored version is corrupt.
      if (isIndexedDbQuotaError(error) || isTransientIndexedDbError(error)) throw error;

      Logger.warn('Failed to determine current database version. Recreating database...', {
        error,
      });
    }

    if (currentVersion === null) {
      Logger.warn('Unable to determine current database version. Recreating database...');
      return this.recreateForThisPage(currentVersion, rawVersion);
    }

    if (currentVersion !== DB_VERSION) {
      Logger.info(`Database version mismatch. Current: ${currentVersion}, Expected: ${DB_VERSION}`, {
        rawVersion,
        normalizedVersion: currentVersion,
        expectedVersion: DB_VERSION,
        expectedInternalVersion: DB_VERSION * AppDatabase.DEXIE_VERSION_MULTIPLIER,
      });
      return this.recreateForThisPage(currentVersion, rawVersion);
    }

    Logger.debug('Database version is current');
    return { wasDbReset: false };
  }

  /**
   * The `allowRecreate: false` path: our connection was closed, usually by another tab deleting or upgrading the
   * database. That tab may be between its delete and its reopen, so this path never calls `Dexie.exists()` (its probe
   * of a missing database creates a stub and deletes it again, and that delete closes the other tab's connection in
   * turn). It reads the version with the passive `getExistingDbVersion()` and looks again while the database is
   * missing (ADR-0019). Dexie's auto-open stays off meanwhile, so no query on this page creates the database at our
   * version in the other tab's gap.
   *
   * Once this page has recreated the database, another version is another build at work, and so is a missing or
   * unreadable database when another connection's `versionchange` closed ours: a second recreate would hand the turn
   * back to that tab, and creating the missing database at our version would let an old build's open fall back to it.
   * The database stays closed and `VERSION_CONFLICT` is thrown. Otherwise (no recreate yet, or a forced close that lost
   * the database) the path behaves like start-up.
   */
  private async runInitializeAfterClose(wasClosedByOtherConnection: boolean): Promise<{ wasDbReset: boolean }> {
    // Dexie fires `close` before its own `close()` re-enables auto-open, so disable it once that call has returned.
    // Every successful branch below opens explicitly (initialize() reopens on the version-match path).
    await Promise.resolve();
    this.close();

    let rawVersion: number | null = null;
    let probeError: unknown;
    let isUnreadable = false;

    try {
      rawVersion = await this.getExistingDbVersionAfterClose();
    } catch (error) {
      // Preserve the database under the same conditions as the startup probe.
      if (isIndexedDbQuotaError(error) || isTransientIndexedDbError(error)) throw error;

      probeError = error;
      isUnreadable = true;
    }

    const currentVersion = this.normalizeStoredVersion(rawVersion);

    if (currentVersion === DB_VERSION) {
      Logger.debug('Database version is current');
      return { wasDbReset: false };
    }

    if (this.recreatedThisPageLifetime && (currentVersion !== null || wasClosedByOtherConnection)) {
      this.close();
      throw Err.database(DatabaseErrorCode.VERSION_CONFLICT, 'Another tab is running a different app version', {
        service: ErrorService.Local,
        operation: 'initialize',
        context: { currentVersion, expectedVersion: DB_VERSION },
        cause: probeError,
      });
    }

    if (isUnreadable) {
      Logger.warn('Failed to determine current database version. Recreating database...', { error: probeError });
      return this.recreateForThisPage(currentVersion, rawVersion);
    }

    if (currentVersion === null) {
      Logger.info('Creating new database...');
      await this.open();
      return { wasDbReset: true };
    }

    Logger.info(`Database version mismatch. Current: ${currentVersion}, Expected: ${DB_VERSION}`, {
      rawVersion,
      normalizedVersion: currentVersion,
      expectedVersion: DB_VERSION,
      expectedInternalVersion: DB_VERSION * AppDatabase.DEXIE_VERSION_MULTIPLIER,
    });
    return this.recreateForThisPage(currentVersion, rawVersion);
  }

  /**
   * `getExistingDbVersion()` for the unexpected-close path. A missing database there is usually another tab between
   * deleting it and opening it again (a tab of this build reopens it at our version, a tab of another build at its
   * own), so look again after each of `DB_CLOSE_RECHECK_DELAYS_MS` before reporting it missing.
   */
  private async getExistingDbVersionAfterClose(): Promise<number | null> {
    let rawVersion = await this.getExistingDbVersion();
    for (const waitMs of DB_CLOSE_RECHECK_DELAYS_MS) {
      if (rawVersion !== null) break;
      await delay(waitMs);
      rawVersion = await this.getExistingDbVersion();
    }
    return rawVersion;
  }
}

export const db = new AppDatabase();
