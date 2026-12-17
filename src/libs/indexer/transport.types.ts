import type { Priority } from './concurrency';
import type { Cursor, StreamEvent } from './indexer.types';

/** A stream event with the user whose path it touched. */
export type AuthoredStreamEvent = StreamEvent & { author: string };

export interface ReadEventsRequest {
  homeserver: string;
  /** Per user, the cursor to read after; `null` starts at the stream start (or at the end when `reverse`). */
  users: Array<{ user: string; cursor: Cursor | null }>;
  /** Path prefixes to keep. */
  paths: string[];
  limit: number;
  reverse: boolean;
  /** As `GetPublicRequest.priority`. */
  priority: Priority;
  signal?: AbortSignal;
  /** Called with the size of the response body once read, by a transport that knows it. */
  onReceived?: (bytes: number) => void;
}

/**
 * A user's homeserver as their signed PKARR packet names it, with the time the packet was signed (microseconds): of two
 * answers for one user, the one signed later is the current one.
 */
export interface ResolvedHomeserver {
  homeserver: string;
  signedAt: number;
  /**
   * A resolver asked failed or gave no answer, so a packet signed later may sit there: the lookup is used and kept, and
   * asked again within minutes rather than hours. A resolver the transport skipped to keep its own pace is no failure.
   */
  partial?: boolean;
}

export interface GetPublicRequest {
  /** The homeserver whose event stream named the record: its file is read there, wherever its author points now. */
  homeserver: string;
  author: string;
  path: string;
  /**
   * The read's place in the library's queue (`Priority`): nobody waits for a `background` or `idle` read, so a transport
   * may send it behind the host's other requests, as a browser's `fetch` priority `low` does. A transport may ignore it.
   */
  priority: Priority;
  signal?: AbortSignal;
}

/** A lock the homeserver granted on one index file. Opaque to the library: only the transport reads what it holds. */
export interface IndexFileLock {
  readonly path: string;
}

/**
 * The index's own files, at paths relative to the index's folder in the user's storage, such as `6/g1a2b3/hot`. Each
 * PUT replaces a file whole. A lock is an exclusive write lock on one path that expires on its own: while it lives,
 * only writes presenting it land there.
 */
export interface IndexFiles {
  /** Every file under `prefix` (`''` or ending in `/`), at any depth; empty when there is none. */
  list(prefix: string): Promise<string[]>;
  /** The file's bytes, or `null` when there is no file at the path. */
  read(path: string): Promise<Uint8Array | null>;
  /** With `lock`, throws `IndexFileLockLostError` once that lock is gone, and nothing lands. */
  write(path: string, bytes: Uint8Array, lock?: IndexFileLock): Promise<void>;
  /**
   * A missing file counts as deleted. Without `lock`, throws `IndexFileLockedError` while another holder has the path,
   * deleting nothing; with it, as `write`.
   */
  delete(path: string, lock?: IndexFileLock): Promise<void>;
  /**
   * Throws `IndexFileLockedError` while another holder has the path, and always on a storage without locks, where
   * nothing keeps another writer out. The homeserver may grant less than `seconds`.
   */
  lock(path: string, seconds: number): Promise<IndexFileLock>;
  /** Restarts the lock's lifetime; throws `IndexFileLockLostError` once it is gone. */
  refresh(lock: IndexFileLock, seconds: number): Promise<void>;
  /** Best effort: a lock that is gone already counts as released. */
  unlock(lock: IndexFileLock): Promise<void>;
}

/**
 * Everything the indexer needs from outside, injected by the app. Network methods throw
 * `HomeserverUnreachableError` or `RateLimitedError` from `indexer.errors` so callers branch on the class.
 * `indexFiles` keeps the indexer's saved index in the user's storage.
 */
export interface IndexerTransport {
  /**
   * The homeserver the user's packet names, `null` when the resolvers hold no packet naming one (a miss). A failed
   * lookup throws: a miss and a failure prove nothing, so neither is ever stored. `RateLimitedError` says the resolvers
   * that could hold the packet refused for now, with when to ask again: the lookup waits and asks again.
   */
  resolveHomeserver(user: string): Promise<ResolvedHomeserver | null>;
  readEvents(request: ReadEventsRequest): Promise<AuthoredStreamEvent[]>;
  /**
   * The public file's bytes, `null` when the homeserver answers 404, `too-large` for a file larger than any record,
   * which is never read whole.
   */
  getPublic(request: GetPublicRequest): Promise<Uint8Array | null | 'too-large'>;
  indexFiles: IndexFiles;
}
