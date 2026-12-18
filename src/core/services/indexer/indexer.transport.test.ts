import type { Session, StorageLock } from '@synonymdev/pubky';
import {
  HomeserverUnreachableError,
  IndexFileLockedError,
  IndexFileLockLostError,
  InvalidIndexInputError,
  RateLimitedError,
  StorageRefusedError,
} from '@synonymdev/pubky-indexer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { INDEXER_FILES_PATH, INDEXER_READ_TIMEOUT_MS, INDEXER_RECORD_MAX_BYTES } from '@/config/indexer';
import { AuthErrorCode, ClientErrorCode, RateLimitErrorCode, ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { HttpStatusCode } from '@/libs/http/http.types';
import type { Pubky } from '@/models/models.types';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { asOpaque } from '@/test-utils/type-assertions';
import { resolveSignedHomeserver } from './indexer.pkarr';
import { createIndexerSealer, createIndexerTransport, holdsIndexKey } from './indexer.transport';
import type { LocalIndexAuthSource } from './indexer.types';

vi.mock('./indexer.pkarr', () => ({ resolveSignedHomeserver: vi.fn() }));

/** The auth state the coordinator hands down: the owner's session, or none while a saved one is restoring. */
const auth = {
  ownerSession: asOpaque<Session>({ info: { publicKey: { z32: () => 'owner-pubky' } } }),
  session: null as Session | null,
  currentUserPubky: 'owner-pubky' as string | null,
  restoreStatus: 'restoring',
  listeners: new Set<() => void>(),
};

const authSource: LocalIndexAuthSource = {
  current: () => ({
    session: auth.session,
    account: auth.currentUserPubky as Pubky | null,
    restoring: auth.restoreStatus === 'idle' || auth.restoreStatus === 'restoring',
  }),
  subscribe: (listener) => {
    auth.listeners.add(listener);
    return () => {
      auth.listeners.delete(listener);
    };
  },
};

vi.mock('@/services/homeserver/homeserver', () => ({
  HomeserverService: {
    readPublicEventPage: vi.fn(),
    getPublicFileBytes: vi.fn(),
    listAll: vi.fn(),
    getBytesIfExists: vi.fn(),
    putBlob: vi.fn(),
    deleteUnlessLocked: vi.fn(),
    lockOwned: vi.fn(),
    putBytesLocked: vi.fn(),
    deleteLocked: vi.fn(),
    refreshLock: vi.fn(),
    unlockOwned: vi.fn(),
  },
}));

const OWNER = 'owner-pubky' as Pubky;
const FILES = `pubky://${OWNER}/priv/app.pubky/v1/index/`;
const params = { service: ErrorService.Homeserver, operation: 'test' };

describe('createIndexerTransport', () => {
  const transport = createIndexerTransport(OWNER, authSource);

  beforeEach(() => {
    vi.clearAllMocks();
    auth.session = auth.ownerSession;
    auth.currentUserPubky = OWNER;
    auth.restoreStatus = 'restoring';
  });

  describe('public reads', () => {
    it('resolves a homeserver through the relays, with the time its packet was signed', async () => {
      vi.mocked(resolveSignedHomeserver).mockResolvedValue({ homeserver: 'hs', signedAt: 5 });

      await expect(transport.resolveHomeserver('alice')).resolves.toEqual({ homeserver: 'hs', signedAt: 5 });
      expect(resolveSignedHomeserver).toHaveBeenCalledWith('alice', expect.arrayContaining([expect.any(String)]));
    });

    it('reads a page with string cursors and returns events with bigint cursors and their authors', async () => {
      vi.mocked(HomeserverService.readPublicEventPage).mockResolvedValue([
        { owner: 'alice', cursor: '18446744073709551615', eventType: 'PUT', path: '/pub/a', contentHash: 'aA==' },
        { owner: 'bob', cursor: '3', eventType: 'DEL', path: '/pub/b' },
      ]);
      const signal = new AbortController().signal;
      const onReceived = vi.fn();

      const events = await transport.readEvents({
        homeserver: 'hs',
        users: [
          { user: 'alice', cursor: BigInt(10) },
          { user: 'bob', cursor: null },
        ],
        paths: ['/pub/'],
        limit: 1000,
        reverse: false,
        priority: 'foreground',
        signal,
        onReceived,
      });

      expect(HomeserverService.readPublicEventPage).toHaveBeenCalledWith({
        homeserverZ32: 'hs',
        users: [
          { userZ32: 'alice', cursor: '10' },
          { userZ32: 'bob', cursor: null },
        ],
        paths: ['/pub/'],
        limit: 1000,
        reverse: false,
        priority: 'auto',
        signal,
        onReceived,
      });
      expect(events).toEqual([
        { type: 'PUT', author: 'alice', path: '/pub/a', cursor: BigInt('18446744073709551615'), hash: 'aA==' },
        { type: 'DEL', author: 'bob', path: '/pub/b', cursor: BigInt(3) },
      ]);
    });

    it('maps a 429 to a rate limit carrying retry-after in milliseconds, and anything else to unreachable', async () => {
      const throttled = Err.rateLimit(RateLimitErrorCode.RATE_LIMITED, 'Too Many Requests', {
        ...params,
        context: { statusCode: HttpStatusCode.TOO_MANY_REQUESTS, retryAfter: 7 },
      });
      vi.mocked(HomeserverService.readPublicEventPage)
        .mockRejectedValueOnce(throttled)
        .mockRejectedValueOnce(Err.client(ClientErrorCode.BAD_REQUEST, 'nope', params));
      const request = {
        homeserver: 'hs',
        users: [],
        paths: [],
        limit: 1,
        reverse: false,
        priority: 'foreground' as const,
      };

      const limited = await transport.readEvents(request).catch((caught: unknown) => caught);
      const failed = await transport.readEvents(request).catch((caught: unknown) => caught);

      expect(limited).toBeInstanceOf(RateLimitedError);
      expect(limited).toMatchObject({ homeserver: 'hs', retryAfterMs: 7000 });
      expect(failed).toBeInstanceOf(HomeserverUnreachableError);
    });

    it('fetches a public file from the homeserver whose log named it, null when it is gone', async () => {
      vi.mocked(HomeserverService.getPublicFileBytes)
        .mockResolvedValueOnce(new Uint8Array([1]))
        .mockResolvedValueOnce(null);

      await expect(
        transport.getPublic({
          homeserver: 'hs',
          author: 'alice',
          path: '/pub/social/v1/profile.json',
          priority: 'foreground',
        }),
      ).resolves.toEqual(new Uint8Array([1]));
      await expect(
        transport.getPublic({ homeserver: 'hs', author: 'alice', path: '/pub/x', priority: 'foreground' }),
      ).resolves.toBeNull();
      expect(HomeserverService.getPublicFileBytes).toHaveBeenCalledWith({
        url: 'https://hs/storage/alice/pub/social/v1/profile.json',
        maxBytes: INDEXER_RECORD_MAX_BYTES,
        timeoutMs: INDEXER_READ_TIMEOUT_MS,
        priority: 'auto',
        signal: undefined,
      });
    });

    it('sends the reads nobody waits for at low fetch priority, so the page’s own requests go first', async () => {
      vi.mocked(HomeserverService.getPublicFileBytes).mockResolvedValue(null);
      vi.mocked(HomeserverService.readPublicEventPage).mockResolvedValue([]);
      const page = { homeserver: 'hs', users: [], paths: [], limit: 1, reverse: false };

      for (const priority of ['idle', 'background', 'foreground'] as const) {
        await transport.getPublic({ homeserver: 'hs', author: 'alice', path: '/pub/a', priority });
        await transport.readEvents({ ...page, priority });
      }

      const sent = (calls: Array<[{ priority?: RequestPriority }]>) => calls.map(([read]) => read.priority);
      expect(sent(vi.mocked(HomeserverService.getPublicFileBytes).mock.calls)).toEqual(['low', 'low', 'auto']);
      expect(sent(vi.mocked(HomeserverService.readPublicEventPage).mock.calls)).toEqual(['low', 'low', 'auto']);
    });

    it('answers a file over the record cap as too large, apart from a missing one, without failing its homeserver', async () => {
      vi.mocked(HomeserverService.getPublicFileBytes).mockRejectedValueOnce(
        Err.client(ClientErrorCode.PAYLOAD_TOO_LARGE, 'too large', params),
      );

      await expect(
        transport.getPublic({
          homeserver: 'hs',
          author: 'alice',
          path: '/pub/social/v1/posts/x',
          priority: 'foreground',
        }),
      ).resolves.toBe('too-large');
      expect(INDEXER_RECORD_MAX_BYTES).toBe(1024 * 1024);
    });
  });

  describe('index files', () => {
    const HOT = '3/gbb13a/hot';

    it('keeps them in the app’s private index directory, listing every file under a prefix', async () => {
      vi.mocked(HomeserverService.listAll).mockResolvedValue([
        `${FILES}3/gbb13a/d/w1`,
        `${FILES}3/gbb13a/d/`,
        `${FILES}3/gbb13a/hot`,
        `${FILES}old.idx`,
      ]);
      vi.mocked(HomeserverService.getBytesIfExists).mockResolvedValue(null);

      await expect(transport.indexFiles.list('')).resolves.toEqual(['3/gbb13a/d/w1', HOT, 'old.idx']);
      await expect(transport.indexFiles.read(HOT)).resolves.toBeNull();
      await transport.indexFiles.write('old.idx', new Uint8Array([2]));
      await transport.indexFiles.delete('old.idx');

      expect(HomeserverService.listAll).toHaveBeenCalledWith({ baseDirectory: FILES, session: auth.ownerSession });
      expect(HomeserverService.getBytesIfExists).toHaveBeenCalledWith(`${FILES}${HOT}`, auth.ownerSession);
      expect(HomeserverService.putBlob).toHaveBeenCalledWith({ url: `${FILES}old.idx`, blob: new Uint8Array([2]) });
      expect(HomeserverService.deleteUnlessLocked).toHaveBeenCalledWith(`${FILES}old.idx`);
    });

    it('waits for the session a cold start restores, and reads the saved copy with it, never without', async () => {
      auth.session = null;
      vi.mocked(HomeserverService.listAll).mockResolvedValue([`${FILES}${HOT}`]);
      vi.mocked(HomeserverService.getBytesIfExists).mockResolvedValue({ bytes: new Uint8Array([7]), modifiedAt: null });

      const listed = transport.indexFiles.list('');
      const read = transport.indexFiles.read(HOT);
      await Promise.resolve();
      expect(HomeserverService.listAll).not.toHaveBeenCalled();
      expect(HomeserverService.getBytesIfExists).not.toHaveBeenCalled();

      // Another account's session is not the owner's: still waiting.
      auth.session = asOpaque<Session>({ info: { publicKey: { z32: () => 'someone-else' } } });
      auth.listeners.forEach((listener) => listener());
      await Promise.resolve();
      expect(HomeserverService.listAll).not.toHaveBeenCalled();

      auth.session = auth.ownerSession;
      auth.listeners.forEach((listener) => listener());
      await expect(listed).resolves.toEqual([HOT]);
      await expect(read).resolves.toEqual(new Uint8Array([7]));
      expect(HomeserverService.listAll).toHaveBeenCalledWith({ baseDirectory: FILES, session: auth.ownerSession });
      expect(HomeserverService.getBytesIfExists).toHaveBeenCalledWith(`${FILES}${HOT}`, auth.ownerSession);
      expect(auth.listeners.size).toBe(0);
    });

    it('stops waiting for the session once another account signs in or the restore fails, and stops listening', async () => {
      const notify = () => auth.listeners.forEach((listener) => listener());
      auth.session = null;

      const switched = transport.indexFiles.read(HOT);
      auth.currentUserPubky = 'someone-else';
      notify();
      expect(auth.listeners.size).toBe(0);
      await expect(switched).rejects.toBeInstanceOf(HomeserverUnreachableError);

      auth.currentUserPubky = OWNER;
      const failed = transport.indexFiles.list('');
      auth.restoreStatus = 'reauth-required';
      notify();
      expect(auth.listeners.size).toBe(0);
      await expect(failed).rejects.toBeInstanceOf(HomeserverUnreachableError);

      // A call made after the restore failed does not wait at all.
      await expect(transport.indexFiles.read(HOT)).rejects.toBeInstanceOf(HomeserverUnreachableError);
      expect(auth.listeners.size).toBe(0);
      expect(HomeserverService.listAll).not.toHaveBeenCalled();
      expect(HomeserverService.getBytesIfExists).not.toHaveBeenCalled();
    });

    it('writes and deletes under the homeserver’s lock, and maps a held or lost lock to the library’s errors', async () => {
      const storageLock = {} as StorageLock;
      vi.mocked(HomeserverService.lockOwned).mockResolvedValueOnce(storageLock).mockResolvedValueOnce('locked');
      vi.mocked(HomeserverService.putBytesLocked).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      vi.mocked(HomeserverService.deleteLocked).mockResolvedValueOnce(false);
      vi.mocked(HomeserverService.refreshLock).mockResolvedValueOnce(false);

      const lock = await transport.indexFiles.lock(HOT, 30);
      await transport.indexFiles.write(HOT, new Uint8Array([1]), lock);
      await expect(transport.indexFiles.write(HOT, new Uint8Array([1]), lock)).rejects.toBeInstanceOf(
        IndexFileLockLostError,
      );
      await expect(transport.indexFiles.delete(HOT, lock)).rejects.toBeInstanceOf(IndexFileLockLostError);
      await expect(transport.indexFiles.refresh(lock, 30)).rejects.toBeInstanceOf(IndexFileLockLostError);
      await transport.indexFiles.unlock(lock);
      await expect(transport.indexFiles.lock(HOT, 30)).rejects.toBeInstanceOf(IndexFileLockedError);

      expect(HomeserverService.lockOwned).toHaveBeenCalledWith(`${FILES}${HOT}`, 30);
      expect(HomeserverService.putBytesLocked).toHaveBeenCalledWith(`${FILES}${HOT}`, storageLock, new Uint8Array([1]));
      expect(HomeserverService.unlockOwned).toHaveBeenCalledWith(`${FILES}${HOT}`, storageLock);
      expect(HomeserverService.putBlob).not.toHaveBeenCalled();
    });

    it('maps a failed call to the library’s errors, a 429 to a rate limit, so the crawl paces it', async () => {
      const throttled = Err.rateLimit(RateLimitErrorCode.RATE_LIMITED, 'Too Many Requests', {
        ...params,
        context: { statusCode: HttpStatusCode.TOO_MANY_REQUESTS, retryAfter: 2 },
      });
      vi.mocked(HomeserverService.getBytesIfExists).mockRejectedValueOnce(throttled);
      vi.mocked(HomeserverService.putBlob).mockRejectedValueOnce(new Error('503'));

      const limited = await transport.indexFiles.read(HOT).catch((caught: unknown) => caught);
      const failed = await transport.indexFiles.write(HOT, new Uint8Array([1])).catch((caught: unknown) => caught);

      expect(limited).toBeInstanceOf(RateLimitedError);
      expect(limited).toMatchObject({ homeserver: OWNER, retryAfterMs: 2000 });
      expect(failed).toBeInstanceOf(HomeserverUnreachableError);
    });

    it('says the storage refused the session for a 401 or 403, never that the homeserver is unreachable', async () => {
      vi.mocked(HomeserverService.listAll).mockRejectedValueOnce(
        Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session expired', params),
      );
      vi.mocked(HomeserverService.putBlob).mockRejectedValueOnce(
        Err.auth(AuthErrorCode.FORBIDDEN, 'Forbidden', params),
      );

      const listed = await transport.indexFiles.list('6/').catch((caught: unknown) => caught);
      const written = await transport.indexFiles.write(HOT, new Uint8Array([1])).catch((caught: unknown) => caught);

      expect(listed).toBeInstanceOf(StorageRefusedError);
      expect(listed).toMatchObject({ status: 401, homeserver: OWNER });
      expect(written).toMatchObject({ name: 'StorageRefusedError', status: 403 });
      // Still unanswered to the library: the saved index tries it again later.
      expect(written).toBeInstanceOf(HomeserverUnreachableError);
    });

    it('says the storage is full for a 507, which no retry fixes, never that the homeserver is unreachable', async () => {
      vi.mocked(HomeserverService.putBlob).mockRejectedValueOnce(
        Err.server(ServerErrorCode.INTERNAL_ERROR, 'Disk space quota exceeded', {
          ...params,
          context: { statusCode: HttpStatusCode.INSUFFICIENT_STORAGE },
        }),
      );

      const written = await transport.indexFiles.write(HOT, new Uint8Array([1])).catch((caught: unknown) => caught);

      expect(written).toMatchObject({ name: 'StorageFullError', homeserver: OWNER });
      expect(written).not.toBeInstanceOf(HomeserverUnreachableError);
    });

    it('refuses an unlocked delete of a path another holder has locked as held, which is how a lock is looked at', async () => {
      vi.mocked(HomeserverService.deleteUnlessLocked).mockResolvedValueOnce('locked').mockResolvedValueOnce('deleted');

      await expect(transport.indexFiles.delete('indexer.lock')).rejects.toBeInstanceOf(IndexFileLockedError);
      await expect(transport.indexFiles.delete('indexer.lock')).resolves.toBeUndefined();
      expect(HomeserverService.deleteUnlessLocked).toHaveBeenCalledWith(`${FILES}indexer.lock`);
    });

    it('grants no lock on a homeserver without locks, so no fold writes or deletes a shared file there', async () => {
      vi.mocked(HomeserverService.lockOwned).mockResolvedValueOnce('unsupported');

      await expect(transport.indexFiles.lock(HOT, 30)).rejects.toBeInstanceOf(IndexFileLockedError);
    });

    it('refuses a path that leaves the folder or is no plain path', async () => {
      for (const path of ['../settings.json', '3/../../x', '3//hot', '3/hot/', 'a b']) {
        await expect(transport.indexFiles.write(path, new Uint8Array())).rejects.toBeInstanceOf(InvalidIndexInputError);
      }
      await expect(transport.indexFiles.list('3/hot')).rejects.toBeInstanceOf(InvalidIndexInputError);
      expect(HomeserverService.putBlob).not.toHaveBeenCalled();
      expect(HomeserverService.listAll).not.toHaveBeenCalled();
    });

    it('has none for a visitor, who has no storage', async () => {
      const visitor = createIndexerTransport(null, authSource);

      await expect(visitor.indexFiles.list('')).resolves.toEqual([]);
      await expect(visitor.indexFiles.read(HOT)).resolves.toBeNull();
      await expect(visitor.indexFiles.write(HOT, new Uint8Array([2]))).rejects.toBeInstanceOf(InvalidIndexInputError);
      await expect(visitor.indexFiles.delete(HOT)).rejects.toBeInstanceOf(InvalidIndexInputError);
      await expect(visitor.indexFiles.lock(HOT, 30)).rejects.toBeInstanceOf(InvalidIndexInputError);
      expect(HomeserverService.listAll).not.toHaveBeenCalled();
      expect(HomeserverService.putBlob).not.toHaveBeenCalled();
      expect(HomeserverService.lockOwned).not.toHaveBeenCalled();
    });
  });
});

/**
 * The user's keys as a session holds them: one per full path, derived from the user's secret, as the SDK derives them
 * from the user's identity. Records the paths asked and whether each copy was freed.
 */
function keysOf(secret: number, scopes: string[] = [INDEXER_FILES_PATH]) {
  const asked: string[] = [];
  const freed = vi.fn();
  const root = crypto.subtle.importKey('raw', new Uint8Array(32).fill(secret), 'HKDF', false, ['deriveKey']);
  const keys = {
    scopes,
    free: freed,
    deriveCryptoKeyForPath: async (path: string) => {
      asked.push(path);
      return crypto.subtle.deriveKey(
        { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: new TextEncoder().encode(path) },
        await root,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
      );
    },
  };
  return { keys, asked, freed };
}

const sessionWith = (keys: unknown) =>
  asOpaque<Session>({ info: { publicKey: { z32: () => OWNER } }, grant: { encryptionKeys: keys } });

/** One device of the user: the auth state it runs under, holding `session`. */
const deviceWith = (session: Session): LocalIndexAuthSource => ({
  current: () => ({ session, account: OWNER, restoring: false }),
  subscribe: () => () => {},
});

describe('the saved index key', () => {
  const HOT = '8/gbb13a/hot';
  const bytes = new Uint8Array([31, 139, 8, 0, 1, 2, 3]);

  it('is held by a signed approval with the key of the folder or of one above it, and by nothing else', () => {
    expect(holdsIndexKey(sessionWith(keysOf(1).keys))).toBe(true);
    expect(holdsIndexKey(sessionWith(keysOf(1, ['/priv/app.pubky/']).keys))).toBe(true);
    expect(holdsIndexKey(sessionWith(keysOf(1, []).keys))).toBe(false);
    expect(holdsIndexKey(sessionWith(keysOf(1, ['/priv/app.pubky/v1/index']).keys))).toBe(false);
    expect(holdsIndexKey(sessionWith(keysOf(1, ['/priv/app.pubky/v1/indexes/']).keys))).toBe(false);
    expect(holdsIndexKey(sessionWith(undefined))).toBe(false);
    const { keys, freed } = keysOf(1);
    holdsIndexKey(sessionWith(keys));
    expect(freed).toHaveBeenCalledOnce();
  });

  it('seals each file under the key of its full path, which another device of the user opens', async () => {
    const first = keysOf(7);
    const sealed = await createIndexerSealer(OWNER, deviceWith(sessionWith(first.keys))).seal(bytes, HOT);

    expect(first.asked).toEqual([`${INDEXER_FILES_PATH}${HOT}`]);
    expect(first.freed).toHaveBeenCalledOnce();
    expect(sealed).toHaveLength(12 + bytes.length + 16);
    const other = createIndexerSealer(OWNER, deviceWith(sessionWith(keysOf(7).keys)));
    await expect(other.open(sealed, HOT)).resolves.toEqual(bytes);
  });

  it('refuses a file moved to another path, and one sealed under another user’s key', async () => {
    const sealed = await createIndexerSealer(OWNER, deviceWith(sessionWith(keysOf(7).keys))).seal(bytes, HOT);
    const sameUser = createIndexerSealer(OWNER, deviceWith(sessionWith(keysOf(7).keys)));
    const otherUser = createIndexerSealer(OWNER, deviceWith(sessionWith(keysOf(8).keys)));

    await expect(sameUser.open(sealed, '8/gbb13a/d/wx')).rejects.toThrow();
    await expect(otherUser.open(sealed, HOT)).rejects.toThrow();
  });

  it('seals nothing under a session that holds no key', async () => {
    const sealer = createIndexerSealer(OWNER, deviceWith(sessionWith(undefined)));

    await expect(sealer.seal(bytes, HOT)).rejects.toMatchObject({ code: AuthErrorCode.FORBIDDEN });
  });
});
