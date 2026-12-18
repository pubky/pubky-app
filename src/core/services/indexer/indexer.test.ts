import type { Session } from '@synonymdev/pubky';
import {
  type BrowserCoordination,
  createBrowserCoordination,
  type LogEntry,
  storeName,
  storeNames,
} from '@synonymdev/pubky-indexer';
import { createIdbStore } from '@synonymdev/pubky-indexer/idb';
import { createSocialIndexer, type SocialChange } from '@synonymdev/pubky-indexer/social';
import { legacySocialTree } from '@synonymdev/pubky-indexer/social/legacy';
import { createWorkerStore } from '@synonymdev/pubky-indexer/worker';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TagCacheApplication } from '@/application/tag/tag-cache';
import { INDEXER_FILES_PATH } from '@/config/indexer';
import { TtlApplication } from '@/application/ttl/ttl';
import { db } from '@/database/franky/franky';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import type { Pubky } from '@/models/models.types';
import { PostTagsModel } from '@/models/post/tags/postTags';
import { UserStreamTypes } from '@/models/stream/user/userStream.types';
import { UserTagsModel } from '@/models/user/tags/userTags';
import { TagNormalizer } from '@/pipes/tag/tag.normalizer';
import { UserNormalizer } from '@/pipes/user/user.normalizer';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { LocalProfileService } from '@/services/local/profile/profile';
import { postStreamDirtyRegistry } from '@/services/local/stream/posts/postStreamDirtyRegistry';
import { LocalStreamUsersService } from '@/services/local/stream/users/users';
import { LocalUserService } from '@/services/local/user/user';
import type { NexusUser } from '@/services/nexus/nexus.types';
import { NexusUserStreamService } from '@/services/nexus/stream/users/userStream';
import { NexusUserService } from '@/services/nexus/user/user';
import { mockNexusUserWire } from '@/test-utils/nexus';
import { asOpaque } from '@/test-utils/type-assertions';
import { IndexerService } from './indexer';
import { serveLocalMedia } from './indexer.media';
import { canVerifyPackets } from './indexer.pkarr';
import { STORE_OPTIONS } from './indexer.store';
import { createIndexerSealer } from './indexer.transport';
import type { LocalIndexReach } from './indexer.types';

const fakes = vi.hoisted(() => ({
  indexers: [] as Array<{
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    hold: ReturnType<typeof vi.fn>;
    pause: ReturnType<typeof vi.fn>;
    refresh: ReturnType<typeof vi.fn>;
    setExcluded: ReturnType<typeof vi.fn>;
    stats: ReturnType<typeof vi.fn>;
    request: ReturnType<typeof vi.fn>;
    change: (change: SocialChange) => void;
    report: (status: { state: string }) => void;
    logged: (entry: LogEntry) => void;
  }>,
  writeListeners: new Set<(path: string) => void>(),
  stores: [] as Array<{ name: string; close: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn> }>,
  workers: [] as Array<{ url: string; options: WorkerOptions | undefined }>,
  /** What the service hands the index to seal the saved copy. */
  sealer: { seal: async (bytes: Uint8Array) => bytes, open: async (bytes: Uint8Array) => bytes },
}));

/** Stands in for the page's `Worker`, which jsdom lacks: records what it was asked to run. */
class FakeWorker {
  constructor(url: URL, options?: WorkerOptions) {
    fakes.workers.push({ url: url.href, options });
  }
}

vi.mock('@synonymdev/pubky-indexer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@synonymdev/pubky-indexer')>()),
  browserApis: () => null,
  createBrowserCoordination: vi.fn(() => null),
}));
vi.mock('@synonymdev/pubky-indexer/idb', () => ({
  createIdbStore: vi.fn((name: string) => {
    const store = { name, close: vi.fn(), destroy: vi.fn().mockResolvedValue(undefined) };
    fakes.stores.push(store);
    return store;
  }),
}));
vi.mock('@synonymdev/pubky-indexer/worker', () => ({
  createWorkerStore: vi.fn((_worker: unknown, name: string) => {
    const store = { name, close: vi.fn(), destroy: vi.fn().mockResolvedValue(undefined) };
    fakes.stores.push(store);
    return store;
  }),
}));
vi.mock('@synonymdev/pubky-indexer/social', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@synonymdev/pubky-indexer/social')>()),
  createSocialIndexer: vi.fn(() => {
    const listeners = new Set<(change: SocialChange) => void>();
    const statusListeners = new Set<(status: { state: string }) => void>();
    const logListeners = new Set<(entry: LogEntry) => void>();
    const indexer = {
      start: vi.fn(),
      stop: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      hold: vi.fn(),
      refresh: vi.fn().mockResolvedValue(undefined),
      setExcluded: vi.fn(),
      stats: vi.fn().mockResolvedValue({ people: 3 }),
      request: vi.fn(),
      ready: () => Promise.resolve(),
      whenSynced: () => Promise.resolve(),
      onChange: (listener: (change: SocialChange) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      change: (change: SocialChange) => {
        for (const listener of listeners) listener(change);
      },
      status: () => ({ state: 'idle' }),
      onStatus: (listener: (status: { state: string }) => void) => {
        statusListeners.add(listener);
        return () => statusListeners.delete(listener);
      },
      report: (status: { state: string }) => {
        for (const listener of statusListeners) listener(status);
      },
      onLog: (listener: (entry: LogEntry) => void) => {
        logListeners.add(listener);
        return () => logListeners.delete(listener);
      },
      logged: (entry: LogEntry) => {
        for (const listener of logListeners) listener(entry);
      },
      diagnostics: vi.fn().mockResolvedValue({ log: [], stats: null }),
    };
    fakes.indexers.push(indexer);
    return indexer;
  }),
}));
vi.mock('./indexer.transport', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./indexer.transport')>()),
  createIndexerTransport: vi.fn(() => ({})),
  createIndexerSealer: vi.fn(() => fakes.sealer),
  indexerRelays: vi.fn(() => []),
}));
vi.mock('./indexer.pkarr', () => ({ canVerifyPackets: vi.fn().mockResolvedValue(true), relayStates: vi.fn(() => []) }));
vi.mock('./indexer.media', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./indexer.media')>()),
  serveLocalMedia: vi.fn(() => () => {}),
}));
vi.mock('@/services/homeserver/homeserver', () => ({
  HomeserverService: {
    subscribeOwnedWrites: vi.fn((listener: (path: string) => void) => {
      fakes.writeListeners.add(listener);
      return () => fakes.writeListeners.delete(listener);
    }),
  },
}));

const write = (path: string) => {
  for (const listener of fakes.writeListeners) listener(path);
};

const WINDOW_ENV = 'PUBKY_RUNTIME_INDEXER_WINDOW_MS';
const LEGACY_TREE_ENV = 'PUBKY_RUNTIME_INDEXER_LEGACY_TREE';

/** Starts `owner`'s index with the older social tree setting given. */
function startWithLegacyTree(owner: Pubky | null, value: string) {
  process.env[LEGACY_TREE_ENV] = value;
  resetRuntimeConfigForTests();
  try {
    IndexerService.start(owner);
  } finally {
    delete process.env[LEGACY_TREE_ENV];
    resetRuntimeConfigForTests();
  }
}

/** The media sources the last start handed the service worker bridge. */
const mediaSources = () => vi.mocked(serveLocalMedia).mock.calls.at(-1)?.[0];

const MB = 1024 * 1024;
/** What the index reads under the default settings of a device, with the window given. */
const crawler = (windowDays = 30) => ({ hops: 2, windowDays, storageLimitBytes: 50 * MB });

const ALICE = 'alice-pubky' as Pubky;
const BOB = 'bob-pubky' as Pubky;

describe('IndexerService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fakes.indexers.length = 0;
    fakes.stores.length = 0;
    fakes.workers.length = 0;
    fakes.writeListeners.clear();
    vi.stubGlobal('Worker', FakeWorker);
  });

  afterEach(() => {
    IndexerService.stop();
    vi.unstubAllGlobals();
  });

  it('runs one index per tab, in a database named by the store generation and the account, seeded with it', () => {
    IndexerService.start(ALICE);
    IndexerService.start(ALICE);

    const name = storeName('pubky-index-', ALICE);
    expect(name).toMatch(/^pubky-index-\d+-alice-pubky$/);
    expect(createSocialIndexer).toHaveBeenCalledOnce();
    // The store runs in a worker of the tab's own, which makes it from the database's name and the options sent.
    expect(fakes.workers).toEqual([
      {
        url: expect.stringMatching(/\/indexer\.store\.worker\.ts(\?|$)/),
        options: { name: 'index-store' },
      },
    ]);
    expect(createWorkerStore).toHaveBeenCalledExactlyOnceWith(expect.any(FakeWorker), name, STORE_OPTIONS);
    expect(createIdbStore).not.toHaveBeenCalled();
    expect(createSocialIndexer).toHaveBeenCalledWith(
      expect.objectContaining({ options: { savedIndex: fakes.sealer, indexerLock: true, crawler: crawler() } }),
    );
    // Its tabs' lock and channel take the database's name, so a build of another generation shares neither.
    expect(createBrowserCoordination).toHaveBeenCalledWith(null, name);
    expect(fakes.indexers[0].start).toHaveBeenCalledExactlyOnceWith(ALICE);
    expect(IndexerService.current()).toBe(fakes.indexers[0]);
  });

  it('marks when the account’s index starts, is ready and settles its first sync, for the e2e phase log', async () => {
    performance.clearMarks();
    IndexerService.start(ALICE);
    await Promise.resolve();
    await Promise.resolve();

    expect(performance.getEntriesByName('pubky:local index started', 'mark')).toHaveLength(1);
    expect(performance.getEntriesByName('pubky:local index ready', 'mark')).toHaveLength(1);
    expect(performance.getEntriesByName('pubky:local index first sync', 'mark')).toHaveLength(1);
  });

  it('runs a visitor’s index in the tab’s memory, with no tab coordination and no write refresh', () => {
    IndexerService.start(null);
    IndexerService.start(null);

    expect(createSocialIndexer).toHaveBeenCalledOnce();
    expect(createWorkerStore).not.toHaveBeenCalled();
    expect(fakes.workers).toEqual([]);
    expect(createSocialIndexer).toHaveBeenCalledWith(
      expect.objectContaining({ options: { savedIndex: null, indexerLock: true, crawler: crawler() } }),
    );
    expect(createBrowserCoordination).not.toHaveBeenCalled();
    expect(HomeserverService.subscribeOwnedWrites).not.toHaveBeenCalled();
    expect(fakes.indexers[0].start).toHaveBeenCalledExactlyOnceWith(null);
    expect(IndexerService.current()).toBe(fakes.indexers[0]);
  });

  it('hands the index the configured window of recent activity, in days', () => {
    process.env[WINDOW_ENV] = String(6 * 60 * 60 * 1000);
    resetRuntimeConfigForTests();
    try {
      IndexerService.start(ALICE);
    } finally {
      delete process.env[WINDOW_ENV];
      resetRuntimeConfigForTests();
    }

    expect(createSocialIndexer).toHaveBeenCalledWith(
      expect.objectContaining({ options: { savedIndex: fakes.sealer, indexerLock: true, crawler: crawler(0.25) } }),
    );
  });

  describe('device settings', () => {
    beforeEach(() => localStorage.clear());

    it('runs under the settings this device stored for the account', () => {
      localStorage.setItem(
        'pubky-index-settings:alice-pubky',
        JSON.stringify({ hops: 3, windowDays: 90, storageLimitMb: null, savedCopy: false, paused: true }),
      );
      IndexerService.start(ALICE);

      expect(createSocialIndexer).toHaveBeenCalledWith(
        expect.objectContaining({
          options: {
            savedIndex: null,
            indexerLock: true,
            crawler: { hops: 3, windowDays: 90, storageLimitBytes: null },
          },
        }),
      );
      expect(fakes.indexers[0].hold).toHaveBeenCalledWith(true);
      expect(IndexerService.settings()).toMatchObject({ hops: 3, paused: true });
    });

    it('falls back to the defaults for anything stored that is not a choice', () => {
      localStorage.setItem('pubky-index-settings:alice-pubky', JSON.stringify({ hops: 9, windowDays: 'all' }));
      IndexerService.start(ALICE);
      expect(IndexerService.settings()).toEqual({
        hops: 2,
        windowDays: 30,
        storageLimitMb: 50,
        savedCopy: true,
        paused: false,
      });
    });

    it('holds the running index for a pause, and starts a new one on the same store for anything else', () => {
      IndexerService.start(ALICE);
      IndexerService.updateSettings({ paused: true });
      expect(fakes.indexers).toHaveLength(1);
      expect(fakes.indexers[0].hold).toHaveBeenLastCalledWith(true);

      IndexerService.updateSettings({ windowDays: 7 });
      expect(fakes.indexers).toHaveLength(2);
      expect(fakes.indexers[0].stop).toHaveBeenCalledOnce();
      expect(createSocialIndexer).toHaveBeenLastCalledWith(
        expect.objectContaining({ options: { savedIndex: fakes.sealer, indexerLock: true, crawler: crawler(7) } }),
      );
      expect(fakes.indexers[1].hold).toHaveBeenCalledWith(true);
      expect(fakes.indexers[1].start).toHaveBeenCalledWith(ALICE);
    });

    it('applies a change another tab of the device stored', () => {
      IndexerService.start(ALICE);
      localStorage.setItem('pubky-index-settings:alice-pubky', JSON.stringify({ hops: 1 }));
      window.dispatchEvent(new StorageEvent('storage', { key: 'pubky-index-settings:alice-pubky' }));
      expect(fakes.indexers).toHaveLength(2);
      expect(createSocialIndexer).toHaveBeenLastCalledWith(
        expect.objectContaining({
          options: { savedIndex: fakes.sealer, indexerLock: true, crawler: { ...crawler(), hops: 1 } },
        }),
      );
    });

    it('keeps a tab hidden paused across a restart', () => {
      IndexerService.start(ALICE);
      IndexerService.pause();
      IndexerService.updateSettings({ hops: 1 });
      expect(fakes.indexers[1].pause).toHaveBeenCalledOnce();
      IndexerService.resume();
    });

    it('clears the account’s database and media, tells the other tabs, and starts again', async () => {
      IndexerService.start(ALICE);
      await IndexerService.clearIndex();

      expect(fakes.stores.at(-2)?.destroy).toHaveBeenCalledOnce();
      expect(localStorage.getItem('pubky-index-cleared:alice-pubky')).not.toBeNull();
      expect(fakes.indexers).toHaveLength(2);
      expect(fakes.indexers[1].start).toHaveBeenCalledWith(ALICE);
    });

    it('starts again when another tab cleared the account’s index', () => {
      IndexerService.start(ALICE);
      window.dispatchEvent(new StorageEvent('storage', { key: 'pubky-index-cleared:alice-pubky' }));
      expect(fakes.indexers).toHaveLength(2);
    });
  });

  describe('the account’s session', () => {
    /** A session of `owner`, as the app holds it, with the user's keys of `scopes`; `null` for a bare grant. */
    const sessionOf = (owner: Pubky, scopes: string[] | null = [INDEXER_FILES_PATH]) =>
      asOpaque<Session>({
        info: { publicKey: { z32: () => owner } },
        grant: { encryptionKeys: scopes === null ? undefined : { scopes, free: vi.fn() } },
      });
    const savedIndexOfRun = (run: number) => vi.mocked(createSocialIndexer).mock.calls[run][0].options?.savedIndex;
    /** The auth state the coordinator hands down while ALICE is signed in or restoring. */
    const auth = (session: Session | null, restoring = true) => ({ session, account: ALICE, restoring });

    beforeEach(() => {
      localStorage.clear();
      IndexerService.setAuth(auth(null));
    });

    afterEach(() => IndexerService.setAuth({ session: null, account: null, restoring: true }));

    it('holds the account’s index until the app holds its session, so a restore never waits on its crawl', () => {
      IndexerService.start(ALICE);
      expect(fakes.indexers[0].hold).toHaveBeenLastCalledWith(true);

      IndexerService.setAuth(auth(sessionOf(BOB)));
      expect(fakes.indexers[0].hold).toHaveBeenLastCalledWith(true);

      IndexerService.setAuth(auth(sessionOf(ALICE)));
      expect(fakes.indexers[0].hold).toHaveBeenLastCalledWith(false);
      expect(fakes.indexers).toHaveLength(1);
    });

    it('releases the account’s index once a restore failed for now, so the crawl runs while it is retried', () => {
      IndexerService.start(ALICE);
      expect(fakes.indexers[0].hold).toHaveBeenLastCalledWith(true);

      IndexerService.setAuth(auth(null, false));
      expect(fakes.indexers[0].hold).toHaveBeenLastCalledWith(false);

      IndexerService.setAuth(auth(null, true));
      expect(fakes.indexers[0].hold).toHaveBeenLastCalledWith(true);
      expect(fakes.indexers).toHaveLength(1);
    });

    it('starts released once the session is there, and stays held for a pause the device stored', () => {
      IndexerService.setAuth(auth(sessionOf(ALICE)));
      IndexerService.start(ALICE);
      expect(fakes.indexers[0].hold).not.toHaveBeenCalled();

      IndexerService.updateSettings({ paused: true });
      expect(fakes.indexers[0].hold).toHaveBeenLastCalledWith(true);
      IndexerService.setAuth(auth(null));
      IndexerService.setAuth(auth(sessionOf(ALICE)));
      expect(fakes.indexers[0].hold).toHaveBeenLastCalledWith(true);
    });

    it('seals the saved copy under the session’s key, and keeps the index on the device when it holds none', () => {
      IndexerService.setAuth(auth(sessionOf(ALICE)));
      IndexerService.start(ALICE);
      expect(savedIndexOfRun(0)).toBe(fakes.sealer);
      expect(createIndexerSealer).toHaveBeenCalledExactlyOnceWith(ALICE, expect.anything());
      expect(IndexerService.status()?.indexKeyMissing).toBe(false);

      // A sign-in whose signer did not grant the key, or a bare grant: the run is made again without a saved copy.
      IndexerService.setAuth(auth(sessionOf(ALICE, [])));
      expect(fakes.indexers).toHaveLength(2);
      expect(fakes.indexers[0].stop).toHaveBeenCalledOnce();
      expect(savedIndexOfRun(1)).toBeNull();
      expect(IndexerService.status()?.indexKeyMissing).toBe(true);
      IndexerService.setAuth(auth(sessionOf(ALICE, null)));
      expect(fakes.indexers).toHaveLength(2);
      expect(IndexerService.status()?.indexKeyMissing).toBe(true);
    });

    it('makes the run again with the saved copy once the user grants the key', () => {
      IndexerService.setAuth(auth(sessionOf(ALICE, null)));
      IndexerService.start(ALICE);
      expect(savedIndexOfRun(0)).toBeNull();
      expect(createIndexerSealer).not.toHaveBeenCalled();

      IndexerService.setAuth(auth(sessionOf(ALICE)));
      expect(fakes.indexers).toHaveLength(2);
      expect(savedIndexOfRun(1)).toBe(fakes.sealer);
      expect(IndexerService.status()?.indexKeyMissing).toBe(false);
    });

    it('keeps the run made while the session is restored when it comes back with the key', () => {
      IndexerService.start(ALICE);
      expect(savedIndexOfRun(0)).toBe(fakes.sealer);

      IndexerService.setAuth(auth(sessionOf(ALICE, ['/priv/app.pubky/v1/'])));
      expect(fakes.indexers).toHaveLength(1);
      expect(fakes.indexers[0].hold).toHaveBeenLastCalledWith(false);
    });

    it('needs no key while this device keeps no saved copy, and says the key is missing all the same', () => {
      localStorage.setItem('pubky-index-settings:alice-pubky', JSON.stringify({ savedCopy: false }));
      IndexerService.start(ALICE);
      IndexerService.setAuth(auth(sessionOf(ALICE, ['/priv/app.pubky/v1/other/'])));

      expect(fakes.indexers).toHaveLength(1);
      expect(savedIndexOfRun(0)).toBeNull();
      expect(IndexerService.status()?.indexKeyMissing).toBe(true);
    });

    it('never holds a visitor’s index, which has no session to wait for', () => {
      IndexerService.start(null);
      IndexerService.setAuth(auth(sessionOf(ALICE)));
      IndexerService.setAuth(auth(null));

      expect(fakes.indexers[0].hold).not.toHaveBeenCalled();
    });
  });

  it('reads neither the older social tree nor its media unless set', () => {
    IndexerService.start(ALICE);

    expect(vi.mocked(createSocialIndexer).mock.calls[0][0]).not.toHaveProperty('legacyTree');
    expect(mediaSources()).not.toHaveProperty('readLegacyFile');
  });

  it.each([ALICE, null])('hands the index the older social tree and its media when set, for %s', (owner) => {
    startWithLegacyTree(owner, 'true');

    expect(createSocialIndexer).toHaveBeenCalledWith(expect.objectContaining({ legacyTree: legacySocialTree }));
    expect(mediaSources()?.readLegacyFile).toBeTypeOf('function');
  });

  it('keeps the older social tree out when set to false', () => {
    startWithLegacyTree(ALICE, 'false');

    expect(vi.mocked(createSocialIndexer).mock.calls[0][0]).not.toHaveProperty('legacyTree');
  });

  it('stops the visitor’s index when an account starts', () => {
    IndexerService.start(null);
    IndexerService.start(ALICE);

    expect(fakes.indexers[0].stop).toHaveBeenCalledOnce();
    expect(fakes.indexers[1].start).toHaveBeenCalledExactlyOnceWith(ALICE);
  });

  it('keeps the account’s database when a visitor’s index follows it', () => {
    IndexerService.start(ALICE);
    IndexerService.start(null);

    expect(fakes.indexers[0].stop).toHaveBeenCalledOnce();
    expect(fakes.stores.every((store) => store.destroy.mock.calls.length === 0)).toBe(true);
    expect(fakes.indexers[1].start).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('refreshes the account after each of its public writes, until it stops', () => {
    IndexerService.start(ALICE);

    write('/pub/social/v1/posts/0033');
    write('/priv/app.pubky/v1/settings.json');
    IndexerService.stop();
    write('/pub/social/v1/posts/0034');

    expect(HomeserverService.subscribeOwnedWrites).toHaveBeenCalledOnce();
    expect(fakes.indexers[0].refresh).toHaveBeenCalledExactlyOnceWith([ALICE]);
  });

  describe('post stream invalidation', () => {
    const ALL = 'timeline:all:all';
    const FOLLOWING = 'timeline:following:all';
    const FRIENDS = 'timeline:friends:all';
    const change = (...kinds: SocialChange['kinds']): SocialChange => ({
      authors: [BOB],
      membersChanged: false,
      kinds,
      counts: [],
      tagged: { users: [], posts: [] },
    });

    beforeEach(() => {
      postStreamDirtyRegistry.reset();
      IndexerService.start(ALICE);
    });

    afterEach(() => {
      postStreamDirtyRegistry.reset();
    });

    it('marks every cached post stream dirty when posts or tags change, until it stops', () => {
      expect(postStreamDirtyRegistry.isDirty(ALL)).toBe(false);

      fakes.indexers[0].change(change('activity'));
      expect(postStreamDirtyRegistry.isDirty(ALL)).toBe(true);
      expect(postStreamDirtyRegistry.isDirty(FOLLOWING)).toBe(true);

      postStreamDirtyRegistry.markReconciled(ALL);
      IndexerService.stop();
      fakes.indexers[0].change(change('activity'));
      expect(postStreamDirtyRegistry.isDirty(ALL)).toBe(false);
    });

    it('marks only the streams that follow the graph when only follows change', () => {
      fakes.indexers[0].change(change('graph'));

      expect(postStreamDirtyRegistry.isDirty(FOLLOWING)).toBe(true);
      expect(postStreamDirtyRegistry.isDirty(FRIENDS)).toBe(true);
      expect(postStreamDirtyRegistry.isDirty(ALL)).toBe(false);
    });

    it('marks no post stream when only a profile changes', () => {
      fakes.indexers[0].change(change('profile'));

      expect(postStreamDirtyRegistry.isDirty(ALL)).toBe(false);
      expect(postStreamDirtyRegistry.isDirty(FOLLOWING)).toBe(false);
    });
  });

  it('reads again from the index the counts it keeps of users a change counts for, and only those', async () => {
    const DAN = 'dan-pubky-counts' as Pubky;
    const ERIN = 'erin-pubky-counts' as Pubky;
    const counts = {
      tagged: 0,
      tags: 0,
      unique_tags: 0,
      posts: 1,
      replies: 0,
      collections: 0,
      following: 0,
      followers: 0,
      friends: 0,
    };
    await LocalProfileService.upsertCounts(DAN, counts);
    IndexerService.start(ALICE);
    fakes.indexers[0].request.mockResolvedValue({ status: 200, json: { ...counts, followers: 1, friends: 1 } });

    fakes.indexers[0].change({
      authors: [ERIN],
      membersChanged: false,
      kinds: ['graph'],
      counts: [DAN, ERIN],
      tagged: { users: [], posts: [] },
    });

    await vi.waitFor(async () => {
      expect(await LocalUserService.readCounts({ userId: DAN })).toMatchObject({ followers: 1, friends: 1 });
    });
    // Erin's counts were never kept: nothing reads them
    expect(fakes.indexers[0].request).toHaveBeenCalledExactlyOnceWith({
      url: `/v1/user/${DAN}/counts`,
      method: 'GET',
    });
  });

  it('makes stale the kept tags of the posts and users a change tagged, and keeps nothing of the others', async () => {
    const KEPT_POST = 'kept-author:0035KEPTPOST1';
    const OTHER_POST = 'other-author:0035OTHERPOST';
    const KEPT_USER = 'kept-user-pubky' as Pubky;
    const cache = { cursor: 0, exhausted: true, fetchedAt: Date.now(), revision: 3, viewerId: ALICE };
    await PostTagsModel.table.put({ id: KEPT_POST, tags: [], cache });
    await UserTagsModel.table.put({ id: KEPT_USER, tags: [], cache });
    IndexerService.start(ALICE);

    fakes.indexers[0].change({
      authors: [ALICE],
      membersChanged: false,
      kinds: ['activity'],
      counts: [],
      tagged: { users: [KEPT_USER], posts: [KEPT_POST, OTHER_POST] },
    });

    const stale = { ...cache, exhausted: false, fetchedAt: 0, retryAt: undefined, revision: 4 };
    await vi.waitFor(async () => {
      expect((await PostTagsModel.table.get(KEPT_POST))?.cache).toEqual(stale);
      expect((await UserTagsModel.table.get(KEPT_USER))?.cache).toEqual(stale);
    });
    expect(await PostTagsModel.table.get(OTHER_POST)).toBeUndefined();
  });

  it('refuses kept tags fetched before a change moved them, so the next read brings the new ones', async () => {
    const TAGGED = 'tagged-user-pubky' as Pubky;
    const before = { label: 'old', taggers: [BOB], taggers_count: 1 };
    const after = { label: 'mine', taggers: [ALICE], taggers_count: 1 };
    const cache = { cursor: 1, exhausted: true, fetchedAt: 1, revision: 1, viewerId: ALICE };
    await UserTagsModel.table.put({ id: TAGGED, tags: [{ ...before, relationship: false }], cache });
    const batch = Promise.withResolvers<NexusUser[]>();
    const fetchUsers = vi.spyOn(NexusUserStreamService, 'fetchByIds').mockReturnValue(batch.promise);
    const fetchTags = vi
      .spyOn(NexusUserService, 'tags')
      .mockResolvedValue([before, after].map((tag) => TagNormalizer.fromNexus(tag)));
    IndexerService.start(ALICE);

    // A TTL refresh asks before the viewer's tag reaches the index
    const refresh = TtlApplication.forceRefreshUsersByIds({ userIds: [TAGGED], viewerId: ALICE });
    await vi.waitFor(() => expect(fetchUsers).toHaveBeenCalled());
    fakes.indexers[0].change({
      authors: [ALICE],
      membersChanged: false,
      kinds: ['activity'],
      counts: [],
      tagged: { users: [TAGGED], posts: [] },
    });
    await vi.waitFor(async () => expect((await UserTagsModel.table.get(TAGGED))?.cache?.fetchedAt).toBe(0));
    batch.resolve([UserNormalizer.fromNexus(mockNexusUserWire({ id: TAGGED, tags: [before] }))]);
    await refresh;

    expect((await UserTagsModel.table.get(TAGGED))?.cache?.fetchedAt).toBe(0);
    await TagCacheApplication.refreshStale({ kind: 'user', id: TAGGED, viewerId: ALICE }, 1000);
    expect((await UserTagsModel.table.get(TAGGED))?.tags.map(({ label }) => label)).toEqual(['old', 'mine']);
    fetchUsers.mockRestore();
    fetchTags.mockRestore();
  });

  it('writes the kept counts a change moved in one write, and none it left as they were', async () => {
    const GUS = 'gus-pubky-counts' as Pubky;
    const HAL = 'hal-pubky-counts' as Pubky;
    const counts = {
      tagged: 0,
      tags: 0,
      unique_tags: 0,
      posts: 1,
      replies: 0,
      collections: 0,
      following: 0,
      followers: 0,
      friends: 0,
    };
    await LocalProfileService.upsertCounts(GUS, counts);
    await LocalProfileService.upsertCounts(HAL, counts);
    const bulk = vi.spyOn(LocalProfileService, 'upsertBulkCounts');
    const single = vi.spyOn(LocalProfileService, 'upsertCounts');
    IndexerService.start(ALICE);
    fakes.indexers[0].request.mockImplementation(({ url }: { url: string }) =>
      Promise.resolve({ status: 200, json: url.includes(GUS) ? { ...counts, followers: 2 } : counts }),
    );

    fakes.indexers[0].change({
      authors: [GUS],
      membersChanged: false,
      kinds: ['graph'],
      counts: [GUS, HAL],
      tagged: { users: [], posts: [] },
    });

    await vi.waitFor(() => expect(bulk).toHaveBeenCalledOnce());
    expect(bulk).toHaveBeenCalledWith([[GUS, { ...counts, followers: 2 }]]);
    expect(single).not.toHaveBeenCalled();
    expect(await LocalUserService.readCounts({ userId: GUS })).toMatchObject({ followers: 2 });
    bulk.mockRestore();
    single.mockRestore();
  });

  it('stops the previous account’s index before starting another', () => {
    IndexerService.start(ALICE);
    IndexerService.start(BOB);

    expect(fakes.indexers[0].stop).toHaveBeenCalledOnce();
    expect(fakes.stores[0].close).toHaveBeenCalledOnce();
    expect(fakes.indexers[1].start).toHaveBeenCalledExactlyOnceWith(BOB);
    expect(IndexerService.current()).toBe(fakes.indexers[1]);
  });

  it('keeps the account’s muted users out of the index, following each change of them', async () => {
    await db.initialize();
    await LocalStreamUsersService.upsert({ streamId: UserStreamTypes.MUTED, stream: [BOB] });
    IndexerService.start(ALICE);

    await vi.waitFor(() => expect(fakes.indexers[0].setExcluded).toHaveBeenLastCalledWith([BOB]));
    await LocalStreamUsersService.upsert({ streamId: UserStreamTypes.MUTED, stream: [] });
    await vi.waitFor(() => expect(fakes.indexers[0].setExcluded).toHaveBeenLastCalledWith([]));
  });

  it('excludes no one from a visitor’s index', async () => {
    await db.initialize();
    await LocalStreamUsersService.upsert({ streamId: UserStreamTypes.MUTED, stream: [BOB] });
    IndexerService.start(null);
    await LocalStreamUsersService.findById(UserStreamTypes.MUTED);

    expect(fakes.indexers[0].setExcluded).not.toHaveBeenCalled();
  });

  it('closes the tab coordination after the index stops', () => {
    const close = vi.fn();
    vi.mocked(createBrowserCoordination).mockReturnValueOnce(asOpaque<BrowserCoordination>({ close }));
    IndexerService.start(ALICE);
    expect(close).not.toHaveBeenCalled();

    IndexerService.stop();

    expect(close).toHaveBeenCalledOnce();
    expect(fakes.indexers[0].stop.mock.invocationCallOrder[0]).toBeLessThan(close.mock.invocationCallOrder[0]);
  });

  it('passes on the running index’s log entries, and none once it stops', () => {
    const listener = vi.fn();
    const unsubscribe = IndexerService.subscribeLog(listener);
    IndexerService.start(ALICE);
    const entry: LogEntry = { kind: 'leader', leading: true, seq: 0, at: 1 };

    fakes.indexers[0].logged(entry);
    IndexerService.stop();
    fakes.indexers[0].logged(entry);
    unsubscribe();

    expect(listener).toHaveBeenCalledExactlyOnceWith(entry);
  });

  it('adds this build’s version and whether it verifies packets to the diagnostics', async () => {
    expect(await IndexerService.diagnostics()).toBeNull();
    IndexerService.start(ALICE);

    expect(await IndexerService.diagnostics()).toMatchObject({
      log: [],
      stats: null,
      app: { version: expect.any(String), packetsUnverifiable: false },
    });
  });

  it('reports the running index’s status, the same object until it changes, and none once it stops', () => {
    const listener = vi.fn();
    const unsubscribe = IndexerService.subscribeStatus(listener);
    expect(IndexerService.status()).toBeNull();

    IndexerService.start(ALICE);
    expect(IndexerService.status()).toEqual({
      state: 'idle',
      packetsUnverifiable: false,
      indexKeyMissing: false,
      relays: [],
    });
    expect(IndexerService.status()).toBe(IndexerService.status());

    fakes.indexers[0].report({ state: 'syncing' });
    expect(IndexerService.status()).toEqual({
      state: 'syncing',
      packetsUnverifiable: false,
      indexKeyMissing: false,
      relays: [],
    });

    IndexerService.stop();
    expect(IndexerService.status()).toBeNull();
    fakes.indexers[0].report({ state: 'idle' });
    expect(IndexerService.status()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
  });

  it('says so in its status once this browser proves it cannot verify the packets naming homeservers', async () => {
    vi.mocked(canVerifyPackets).mockResolvedValueOnce(false);
    IndexerService.start(ALICE);
    await Promise.resolve();
    await Promise.resolve();

    expect(IndexerService.status()).toEqual({
      state: 'idle',
      packetsUnverifiable: true,
      indexKeyMissing: false,
      relays: [],
    });
    fakes.indexers[0].report({ state: 'syncing' });
    expect(IndexerService.status()).toEqual({
      state: 'syncing',
      packetsUnverifiable: true,
      indexKeyMissing: false,
      relays: [],
    });
  });

  it('syncs the running index’s scope on refresh, and does nothing without one', async () => {
    await IndexerService.refresh();
    IndexerService.start(ALICE);

    await IndexerService.refresh();

    expect(fakes.indexers[0].refresh).toHaveBeenCalledExactlyOnceWith();
  });

  it('counts what the running index holds, and tells each change of it until the index stops', async () => {
    expect(await IndexerService.stats()).toBeNull();
    const listener = vi.fn();
    const unsubscribe = IndexerService.subscribeChanges(listener);
    IndexerService.start(ALICE);

    expect(await IndexerService.stats()).toEqual({ people: 3 });
    fakes.indexers[0].change({
      authors: [BOB],
      membersChanged: false,
      kinds: ['activity'],
      counts: [],
      tagged: { users: [], posts: [] },
    });
    expect(listener).toHaveBeenCalledOnce();

    IndexerService.stop();
    fakes.indexers[0].change({
      authors: [BOB],
      membersChanged: false,
      kinds: ['activity'],
      counts: [],
      tagged: { users: [], posts: [] },
    });
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
  });

  it('tells whom its answers may now differ for: everyone as an index starts or replaces another, then whom each change names', () => {
    const CAROL = 'carol-pubky' as Pubky;
    const DAN = 'dan-pubky' as Pubky;
    const ERIN = 'erin-pubky' as Pubky;
    const reaches: LocalIndexReach[] = [];
    const unsubscribe = IndexerService.subscribeAnswers((reach) => reaches.push(reach));
    const change = (membersChanged: boolean): SocialChange => ({
      authors: [BOB],
      membersChanged,
      kinds: ['activity'],
      counts: [CAROL],
      tagged: { users: [DAN], posts: [`${ERIN}:0034ABCDEF000`] },
    });

    IndexerService.start(null);
    IndexerService.start(ALICE);
    expect(reaches).toEqual(['everyone', 'everyone']);

    fakes.indexers[1].change(change(false));
    expect(reaches[2]).toEqual(new Set([BOB, CAROL, DAN, ERIN]));
    fakes.indexers[1].change(change(true));
    expect(reaches[3]).toBe('everyone');

    IndexerService.stop();
    fakes.indexers[1].change(change(false));
    expect(reaches).toHaveLength(4);
    unsubscribe();
  });

  it('keeps the database on stop and runs nothing afterwards', () => {
    IndexerService.start(ALICE);
    IndexerService.stop();

    expect(fakes.indexers[0].stop).toHaveBeenCalledOnce();
    expect(fakes.stores[0].destroy).not.toHaveBeenCalled();
    expect(IndexerService.current()).toBeNull();
  });

  it('stops the running index and deletes its database on clear, every generation’s', async () => {
    IndexerService.start(ALICE);

    await IndexerService.clear(ALICE);

    expect(fakes.indexers[0].stop).toHaveBeenCalledOnce();
    expect(fakes.stores.at(-1)).toMatchObject({ name: storeName('pubky-index-', ALICE) });
    expect(fakes.stores.at(-1)?.destroy).toHaveBeenCalledOnce();
    const destroyed = fakes.stores.filter((store) => store.destroy.mock.calls.length > 0).map(({ name }) => name);
    expect(destroyed).toEqual(storeNames('pubky-index-', ALICE));
    expect(destroyed).toContain(storeName('pubky-index-', ALICE, 11));
    expect(IndexerService.current()).toBeNull();
  });

  it('deletes the media cache of the service worker with the database', async () => {
    const deleteCache = vi.fn().mockResolvedValue(true);
    Object.defineProperty(globalThis, 'caches', { configurable: true, value: { delete: deleteCache } });
    try {
      await IndexerService.clear(ALICE);
    } finally {
      Reflect.deleteProperty(globalThis, 'caches');
    }

    expect(deleteCache).toHaveBeenCalledExactlyOnceWith('pubky-local-media');
  });

  it('deletes another account’s database without touching the running index', async () => {
    IndexerService.start(ALICE);

    await IndexerService.clear(BOB);

    expect(fakes.indexers[0].stop).not.toHaveBeenCalled();
    expect(fakes.stores.at(-1)).toMatchObject({ name: storeName('pubky-index-', BOB) });
    expect(IndexerService.current()).toBe(fakes.indexers[0]);
  });
});
