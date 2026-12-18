import type { Session, StorageLock } from '@synonymdev/pubky';
import {
  createIndexSealer,
  HomeserverUnreachableError,
  IndexerError,
  type IndexSealer,
  type IndexerTransport,
  type IndexFileLock,
  IndexFileLockedError,
  IndexFileLockLostError,
  type IndexFiles,
  InvalidIndexInputError,
  type Priority,
  RateLimitedError,
  StorageFullError,
  StorageRefusedError,
} from '@synonymdev/pubky-indexer';
import {
  INDEXER_FILE_SEGMENT_PATTERN,
  INDEXER_FILES_PATH,
  INDEXER_READ_TIMEOUT_MS,
  INDEXER_RECORD_MAX_BYTES,
} from '@/config/indexer';
import { getPkarrRelays, getTestnet } from '@/config/network';
import { isAppError } from '@/libs/error/error';
import { AuthErrorCode, ClientErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { getRetryAfter, hasHttpStatus } from '@/libs/error/error.utils';
import { HttpStatusCode } from '@/libs/http/http.types';
import type { Pubky } from '@/models/models.types';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { resolveSignedHomeserver } from './indexer.pkarr';
import type { LocalIndexAuthSource } from './indexer.types';

/** The relay the SDK's testnet client asks, on the testnet's host. */
const TESTNET_PKARR_RELAY = 'http://localhost:15411';

/**
 * The library throws only its own errors across the transport: a 429 becomes `RateLimitedError` with the
 * homeserver's `retry-after`, anything else `HomeserverUnreachableError`, which the crawl retries, then backs off on.
 */
function toIndexerError(homeserver: string, error: unknown): IndexerError {
  if (hasHttpStatus(error, HttpStatusCode.TOO_MANY_REQUESTS)) {
    const retryAfterSeconds = getRetryAfter(error);
    return new RateLimitedError(homeserver, retryAfterSeconds === undefined ? undefined : retryAfterSeconds * 1000, {
      cause: error,
    });
  }
  return new HomeserverUnreachableError(homeserver, { cause: error });
}

/** The status a refusal of the session carries: a token the homeserver no longer takes, or a scope it does not cover. */
function refusedStatus(error: unknown): number | null {
  if (!isAppError(error)) return null;
  if (error.code === AuthErrorCode.SESSION_EXPIRED || error.code === AuthErrorCode.UNAUTHORIZED) {
    return HttpStatusCode.UNAUTHORIZED;
  }
  return error.code === AuthErrorCode.FORBIDDEN ? HttpStatusCode.FORBIDDEN : null;
}

/**
 * As `toIndexerError`, a session the storage refused, or a full storage, saying so rather than an unreachable
 * homeserver.
 */
function toIndexFilesError(owner: Pubky, error: unknown): IndexerError {
  if (hasHttpStatus(error, HttpStatusCode.INSUFFICIENT_STORAGE)) return new StorageFullError(owner, { cause: error });
  const status = refusedStatus(error);
  return status === null ? toIndexerError(owner, error) : new StorageRefusedError(owner, status, { cause: error });
}

/** A path of the index's own folder: segments a path carries unescaped, none of them a dot segment. */
function isIndexFilePath(path: string, prefix: boolean): boolean {
  const segments = path.split('/');
  // A prefix names a folder: empty, or ending in `/`.
  if (prefix && segments.pop() !== '') return false;
  return segments.every((segment) => INDEXER_FILE_SEGMENT_PATTERN.test(segment) && segment !== '.' && segment !== '..');
}

function indexFileUrl(owner: Pubky, path: string, prefix = false): string {
  if (!isIndexFilePath(path, prefix)) throw new InvalidIndexInputError(`invalid index file path: ${path}`);
  return `pubky://${owner}${INDEXER_FILES_PATH}${path}`;
}

/** The homeserver's lock on one index file. */
class AccountIndexLock implements IndexFileLock {
  constructor(
    readonly path: string,
    readonly url: string,
    readonly storage: StorageLock,
  ) {}
}

/** The account lock behind a lock the library hands back: it only ever holds the ones this transport made. */
function accountLock(lock: IndexFileLock): AccountIndexLock {
  if (!(lock instanceof AccountIndexLock)) throw new InvalidIndexInputError(`not a lock of this account: ${lock.path}`);
  return lock;
}

/**
 * The index's own files in `owner`'s private tree, written with the session. A failure crosses as the library's error,
 * so the crawler's gate paces these calls after a 429 as it does its own.
 */
function accountIndexFiles(owner: Pubky, auth: LocalIndexAuthSource): IndexFiles {
  const files = sessionIndexFiles(owner, auth);
  const crossing = async <T>(call: () => Promise<T>): Promise<T> => {
    try {
      return await call();
    } catch (error) {
      throw error instanceof IndexerError ? error : toIndexFilesError(owner, error);
    }
  };
  return {
    list: (prefix) => crossing(() => files.list(prefix)),
    read: (path) => crossing(() => files.read(path)),
    write: (path, bytes, lock) => crossing(() => files.write(path, bytes, lock)),
    delete: (path, lock) => crossing(() => files.delete(path, lock)),
    lock: (path, seconds) => crossing(() => files.lock(path, seconds)),
    refresh: (lock, seconds) => crossing(() => files.refresh(lock, seconds)),
    unlock: (lock) => crossing(() => files.unlock(lock)),
  };
}

/**
 * `owner`'s session, once the app holds it (`auth`). The index starts as a saved session starts restoring, before the
 * session is back: its files wait for it, since a read without it is an anonymous one the storage refuses. The wait
 * ends unanswered once the app no longer restores that session (another account, a failed restore, a sign-out), so
 * no listener outlives it; the library tries the files again later.
 */
function sessionOf(owner: Pubky, auth: LocalIndexAuthSource): Promise<Session> {
  const owned = (): Session | null => {
    const { session } = auth.current();
    return session?.info?.publicKey?.z32?.() === owner ? session : null;
  };
  const coming = (): boolean => {
    const { account, restoring } = auth.current();
    return account === owner && restoring;
  };
  const abandoned = () => new HomeserverUnreachableError(owner, { cause: new Error('no session for this account') });
  const now = owned();
  if (now !== null) return Promise.resolve(now);
  if (!coming()) return Promise.reject(abandoned());
  return new Promise((resolve, reject) => {
    const stop = auth.subscribe(() => {
      const session = owned();
      if (session !== null) {
        stop();
        resolve(session);
      } else if (!coming()) {
        stop();
        reject(abandoned());
      }
    });
  });
}

function sessionIndexFiles(owner: Pubky, auth: LocalIndexAuthSource): IndexFiles {
  const root = `pubky://${owner}${INDEXER_FILES_PATH}`;
  return {
    async list(prefix) {
      const session = await sessionOf(owner, auth);
      const urls = await HomeserverService.listAll({ baseDirectory: indexFileUrl(owner, prefix, true), session });
      // Every file at any depth; a folder entry ends in `/` and names no file.
      return urls
        .filter((url) => url.startsWith(root) && !url.endsWith('/'))
        .map((url) => url.slice(root.length))
        .filter((path) => isIndexFilePath(path, false));
    },
    async read(path) {
      const file = await HomeserverService.getBytesIfExists(indexFileUrl(owner, path), await sessionOf(owner, auth));
      return file?.bytes ?? null;
    },
    async write(path, bytes, lock) {
      await sessionOf(owner, auth);
      const url = indexFileUrl(owner, path);
      if (lock === undefined) await HomeserverService.putBlob({ url, blob: bytes });
      else if (!(await HomeserverService.putBytesLocked(url, accountLock(lock).storage, bytes))) {
        throw new IndexFileLockLostError(path);
      }
    },
    async delete(path, lock) {
      await sessionOf(owner, auth);
      const url = indexFileUrl(owner, path);
      if (lock === undefined) {
        if ((await HomeserverService.deleteUnlessLocked(url)) === 'locked') throw new IndexFileLockedError(path);
      } else if (!(await HomeserverService.deleteLocked(url, accountLock(lock).storage))) {
        throw new IndexFileLockLostError(path);
      }
    },
    async lock(path, seconds) {
      await sessionOf(owner, auth);
      const url = indexFileUrl(owner, path);
      const granted = await HomeserverService.lockOwned(url, seconds);
      // Without locks nothing keeps another device out, so the path counts as held and only own deltas get written.
      if (granted === 'locked' || granted === 'unsupported') throw new IndexFileLockedError(path);
      return new AccountIndexLock(path, url, granted);
    },
    async refresh(lock, seconds) {
      const { path, url, storage } = accountLock(lock);
      if (!(await HomeserverService.refreshLock(url, storage, seconds))) throw new IndexFileLockLostError(path);
    },
    async unlock(lock) {
      const { url, storage } = accountLock(lock);
      await HomeserverService.unlockOwned(url, storage);
    },
  };
}

const noStorage = (): never => {
  throw new InvalidIndexInputError('a visitor has no storage for index files');
};

/** A visitor has no storage: nothing to list or read, and the indexer saves no index for one. */
const VISITOR_INDEX_FILES: IndexFiles = {
  list: async () => [],
  read: async () => null,
  write: async () => noStorage(),
  delete: async () => noStorage(),
  lock: async () => noStorage(),
  refresh: async () => noStorage(),
  unlock: async () => noStorage(),
};

/**
 * Nobody waits for a background or idle read: sent at low priority, it lets the page's own requests, a route's chunks,
 * start first, as the browser holds low ones back while the network is slow.
 */
const fetchPriority = (priority: Priority): RequestPriority => (priority === 'foreground' ? 'auto' : 'low');

/** The PKARR relays lookups ask. */
/**
 * Whether `session` holds the user's key of the index's folder: a signed approval with `e` on it, or on a folder
 * above it. A bare grant, or an approval the user gave without it, holds none.
 */
export function holdsIndexKey(session: Session): boolean {
  const keys = session.grant?.encryptionKeys;
  if (keys === undefined) return false;
  try {
    return keys.scopes.some((scope) => scope.endsWith('/') && INDEXER_FILES_PATH.startsWith(scope));
  } finally {
    keys.free();
  }
}

/**
 * Seals the saved index under the user's key of each file's full path, which any device or program the user grants
 * `e` on the folder derives alike. The key is read from `owner`'s session when a file is first sealed or opened.
 */
export function createIndexerSealer(owner: Pubky, auth: LocalIndexAuthSource): IndexSealer {
  return createIndexSealer(async (path) => {
    const keys = (await sessionOf(owner, auth)).grant?.encryptionKeys;
    if (keys === undefined) {
      throw Err.auth(AuthErrorCode.FORBIDDEN, 'The session holds no key of the local index', {
        service: ErrorService.Local,
        operation: 'indexKey',
      });
    }
    try {
      return await keys.deriveCryptoKeyForPath(INDEXER_FILES_PATH + path);
    } finally {
      keys.free();
    }
  });
}

export const indexerRelays = (): string[] => (getTestnet() ? [TESTNET_PKARR_RELAY] : getPkarrRelays());

/**
 * The local index's way out: anonymous public reads of any homeserver, and the index's own files in `owner`'s
 * private tree, none for a visitor (`null`), read under the account's session from `auth`. Every request goes through
 * `HomeserverService`.
 */
export function createIndexerTransport(owner: Pubky | null, auth: LocalIndexAuthSource): IndexerTransport {
  return {
    indexFiles: owner === null ? VISITOR_INDEX_FILES : accountIndexFiles(owner, auth),
    resolveHomeserver: (user) => resolveSignedHomeserver(user, indexerRelays()),
    async readEvents({ homeserver, users, paths, limit, reverse, priority, signal, onReceived }) {
      try {
        const events = await HomeserverService.readPublicEventPage({
          homeserverZ32: homeserver,
          users: users.map(({ user, cursor }) => ({ userZ32: user, cursor: cursor === null ? null : String(cursor) })),
          paths,
          limit,
          reverse,
          priority: fetchPriority(priority),
          signal,
          onReceived,
        });
        return events.map(({ owner: author, eventType, path, cursor, contentHash }) => ({
          type: eventType,
          author,
          path,
          cursor: BigInt(cursor),
          ...(contentHash === undefined ? {} : { hash: contentHash }),
        }));
      } catch (error) {
        throw toIndexerError(homeserver, error);
      }
    },
    async getPublic({ homeserver, author, path, priority, signal }) {
      try {
        // Addressed to the homeserver itself, never where the author's packet points: the record is that log's. A
        // homeserver serving path-addressed storage gets a simple GET, with no preflight.
        return await HomeserverService.getPublicFileBytes({
          url: `https://${homeserver}/storage/${author}${path}`,
          maxBytes: INDEXER_RECORD_MAX_BYTES,
          timeoutMs: INDEXER_READ_TIMEOUT_MS,
          priority: fetchPriority(priority),
          signal,
        });
      } catch (error) {
        // Too large for any record: a file the crawl never takes, and no failure of the homeserver.
        if (isAppError(error) && error.code === ClientErrorCode.PAYLOAD_TOO_LARGE) return 'too-large';
        throw toIndexerError(homeserver, error);
      }
    },
  };
}
