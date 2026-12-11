import { APP_PRIVATE_PATH } from '@/config/app-files';

/**
 * The local index: the read model this browser builds from the homeservers of the signed-in user's scope, used
 * when `PUBKY_RUNTIME_INDEXER_SOURCES` includes `local`. Fixed values, not configurable via env.
 */

/** The index's own files, in the app's private tree (covered by `SOCIAL_V1_APP_CAPABILITIES`). */
export const INDEXER_FILES_PATH = `${APP_PRIVATE_PATH}index/`;

/** Each segment of a path in the index's folder: only characters a path segment carries unescaped. */
export const INDEXER_FILE_SEGMENT_PATTERN = /^[A-Za-z0-9._~-]+$/;

/**
 * How long one anonymous read of the crawl (a page of events, one file) may take. A page is a bounded, non-live
 * request, so a homeserver that holds it longer is treated as unreachable and backed off.
 */
export const INDEXER_READ_TIMEOUT_MS = 20_000;

/**
 * The largest file the crawl reads. Every file it needs is a small JSON record, a few hundred bytes, so anything over
 * 1 MiB is no record: the crawl never reads it into memory, and never asks for it again.
 */
export const INDEXER_RECORD_MAX_BYTES = 1024 * 1024;

/**
 * Each account keeps its index in its own IndexedDB database, named by this prefix, the store's generation and its
 * public key (`storeName`).
 */
export const INDEXER_DATABASE_PREFIX = 'pubky-index-';

/** Pages of an author's older activity loaded when a local answer asks for more. */
export const INDEXER_HINT_BACKFILL_PAGES = 1;

/**
 * Authors whose older activity one round loads for a stream page that came back short. A feed of many authors names
 * every one whose loaded history the page reached; loading them all on each scroll would crawl the whole network.
 */
export const INDEXER_PAGE_BACKFILL_AUTHORS = 3;

/**
 * Rounds of older activity one stream page request may run, a safety net only: the outcome of each step ends the
 * extension (history complete, a step skipped, failed or reading nothing). 20 rounds read up to 2000 events per
 * author, so the cap fires only on a history that sparse or on steps that never report an end.
 */
export const INDEXER_PAGE_BACKFILL_MAX_ROUNDS = 20;

/** This device's settings of an account's index, in local storage under this prefix and the account's key. */
export const INDEXER_SETTINGS_PREFIX = 'pubky-index-settings:';

/** Set to the time a tab cleared an account's index, so the other tabs of the device start it again. */
export const INDEXER_CLEARED_PREFIX = 'pubky-index-cleared:';

/** How far the index reads: the people followed, the people they follow, one step further. */
export const INDEXER_REACH_CHOICES: readonly number[] = [1, 2, 3];

/** Days of activity the index keeps ready. */
export const INDEXER_HISTORY_CHOICES: readonly number[] = [7, 30, 90, 365];

/**
 * Most megabytes of records the index keeps, `null` for no limit. Two hops and 30 days of production held about 3 MB
 * of records on 2026-12-01; three hops several times that.
 */
export const INDEXER_STORAGE_CHOICES_MB: ReadonlyArray<number | null> = [10, 25, 50, 100, null];

export const INDEXER_DEFAULT_STORAGE_LIMIT_MB: number | null = 50;

/**
 * A Nook writes its delta as `d/nook-<name>` and names that writer in the `hot` it folds; the app takes a writer with
 * this prefix for a Nook, whatever its name.
 */
export const NOOK_WRITER_PREFIX = 'nook-';

/** Whether `writer`, a delta's writer id, is a Nook's. */
export const isNookWriter = (writer: string): boolean => writer.startsWith(NOOK_WRITER_PREFIX);
