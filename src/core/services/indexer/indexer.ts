import {
  type Activity,
  browserApis,
  type BrowserCoordination,
  createBrowserCoordination,
  createMemoryStore,
  deleteSavedIndex,
  type HomeserverFacts,
  type IndexStore,
  type LogEntry,
  type MissingUser,
  storeName,
  storeNames,
  type ViewedStatus,
} from '@synonymdev/pubky-indexer';
import { createIdbStore } from '@synonymdev/pubky-indexer/idb';
import {
  createSocialDomain,
  createSocialIndexer,
  postKnownAbsent,
  type SocialChange,
  type SocialData,
  type SocialIndexer,
  type SocialStats,
  type Ties,
  tiesWith,
} from '@synonymdev/pubky-indexer/social';
import { legacySocialTree, readLegacyFile } from '@synonymdev/pubky-indexer/social/legacy';
import { createWorkerStore } from '@synonymdev/pubky-indexer/worker';
import { liveQuery } from 'dexie';
import { INDEXER_DATABASE_PREFIX } from '@/config/indexer';
import { NEXUS_API_VERSION } from '@/config/nexus';
import { LOCAL_MEDIA_MAX_BYTES, LOCAL_MEDIA_READ_TIMEOUT_MS } from '@/config/pwa';
import { Env } from '@/libs/env/env';
import { Logger } from '@/libs/logger/logger';
import { getIndexerLegacyTree } from '@/libs/runtime-config/runtime-config';
import { markPhase } from '@/libs/timing/timing';
import type { Pubky } from '@/models/models.types';
import { parseCompositeId } from '@/models/models.utils';
import { UserStreamTypes } from '@/models/stream/user/userStream.types';
import { UserCountsModel } from '@/models/user/counts/userCounts';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { LocalProfileService } from '@/services/local/profile/profile';
import { postStreamDirtyRegistry } from '@/services/local/stream/posts/postStreamDirtyRegistry';
import { LocalStreamUsersService } from '@/services/local/stream/users/users';
import { LocalTagCacheService } from '@/services/local/tag/tag-cache';
import { LocalUserService } from '@/services/local/user/user';
import type { NexusUserCounts } from '@/services/nexus/nexus.types';
import { clearLocalMedia, serveLocalMedia } from './indexer.media';
import { canVerifyPackets, relayStates } from './indexer.pkarr';
import {
  announceLocalIndexCleared,
  defaultLocalIndexSettings,
  type LocalIndexSettings,
  readLocalIndexSettings,
  subscribeLocalIndexCleared,
  subscribeLocalIndexSettings,
  writeLocalIndexSettings,
} from './indexer.settings';
import { STORE_OPTIONS } from './indexer.store';
import { createIndexerSealer, createIndexerTransport, holdsIndexKey, indexerRelays } from './indexer.transport';
import type {
  IndexerDiagnostics,
  IndexerStatus,
  LocalIndexAuth,
  LocalIndexAuthSource,
  LocalIndexReach,
  LocalUserFacts,
} from './indexer.types';

const databaseName = (owner: Pubky) => storeName(INDEXER_DATABASE_PREFIX, owner);

/** Deletes every generation's database of `owner` on the device, this build's and any an older one left. */
const deleteDatabases = (owner: Pubky) =>
  Promise.all(storeNames(INDEXER_DATABASE_PREFIX, owner).map((name) => createIdbStore<SocialData>(name).destroy()));

const PUBLIC_PATH_PREFIX = '/pub/';

const MB = 1024 * 1024;

/** What the index reads under the device's settings: how far, how far back, and how much it keeps. */
const crawlerOf = ({ hops, windowDays, storageLimitMb }: LocalIndexSettings) => ({
  hops,
  windowDays,
  storageLimitBytes: storageLimitMb === null ? null : storageLimitMb * MB,
});

/** A change of these needs a new runtime: the crawl, the store's limit and the saved copy are made with them. */
const sameRun = (a: LocalIndexSettings, b: LocalIndexSettings) =>
  a.hops === b.hops &&
  a.windowDays === b.windowDays &&
  a.storageLimitMb === b.storageLimitMb &&
  a.savedCopy === b.savedCopy;

type RunningIndex = {
  /** `null` for a signed-out visitor. */
  owner: Pubky | null;
  /** The device's settings it runs under; a visitor's are the defaults. */
  settings: LocalIndexSettings;
  /** Whether the account's session holds the key of the saved copy; `null` while the app holds no session of it. */
  indexKey: boolean | null;
  indexer: SocialIndexer;
  store: IndexStore<SocialData>;
  /** Closes the store; what it holds stays for the account's next start. */
  closeStore: () => void;
  coordination: BrowserCoordination | null;
  unsubscribe: () => void;
  /** Set once this browser proved it cannot verify the packets that name users' homeservers. */
  packetsUnverifiable: boolean;
  /** Whether the run is held: paused by the device's settings, or an account's while its session is being restored. */
  held: boolean;
};

/** Whether a restore of `owner`'s session runs: the app does not hold it yet, and has not given up for now. */
const restoringSessionOf = (owner: Pubky, { session, restoring }: LocalIndexAuth): boolean =>
  session?.info?.publicKey?.z32?.() !== owner && restoring;

/** Whether `owner`'s session holds the key of the saved copy; `null` while the app holds no session of the account. */
const indexKeyOf = (owner: Pubky | null, { session }: LocalIndexAuth): boolean | null =>
  owner !== null && session !== null && session.info?.publicKey?.z32?.() === owner ? holdsIndexKey(session) : null;

/**
 * Whether a run keeps the saved copy. It is sealed under the user's key, so without the key there is none and the
 * index stays on the device. A run made before the session is back is made with it: a held run does no saved copy work,
 * and the run is made again should the session hold no key.
 */
const keepsSavedCopy = (settings: LocalIndexSettings, indexKey: boolean | null): boolean =>
  settings.savedCopy && indexKey !== false;

/**
 * Whether a run reads on its own: not while paused, and an account's not while its session is being restored, so a
 * restore never waits behind its crawl, its saved copy or its fill. A restore that failed for now releases it: the
 * crawl needs no session, and the saved copy's calls wait or fail on their own. A page's own reads still run against
 * what it stored.
 */
const isHeld = (owner: Pubky | null, settings: LocalIndexSettings, auth: LocalIndexAuth): boolean =>
  settings.paused || (owner !== null && restoringSessionOf(owner, auth));

/**
 * Marks dirty the cached post streams a change of the index can reach; each rebuilds on its next initial load and
 * mounted feeds keep their position. Posts and tags can land anywhere in any stream, so `activity` marks
 * `local_index`, a scope of every stream. Follows alone reach only the streams whose membership follows the graph. A
 * profile reaches no post stream. A change of members carries both kinds, so it marks every stream as `activity` does.
 */
function invalidatePostStreams({ kinds }: SocialChange): void {
  if (kinds.includes('activity')) {
    postStreamDirtyRegistry.markDirty('local_index');
  } else if (kinds.includes('graph')) {
    postStreamDirtyRegistry.markDirty('follow_graph');
    postStreamDirtyRegistry.markDirty('friends');
  }
}

/** Whom a change's answers may differ for: the users it names, and the authors of the posts it tagged. */
function reachOf({ membersChanged, authors, counts, tagged }: SocialChange): LocalIndexReach {
  if (membersChanged) return 'everyone';
  const users = new Set([...authors, ...counts, ...tagged.users]);
  for (const post of tagged.posts) {
    try {
      users.add(parseCompositeId(post).pubky);
    } catch {
      // Not a post key: names no one.
    }
  }
  return users;
}

/** Whether a kept counts row already holds these counts. */
function holdsCounts(kept: NexusUserCounts, counts: NexusUserCounts): boolean {
  const before = UserCountsModel.toRowCounts(kept);
  const after = UserCountsModel.toRowCounts(counts);
  return (Object.keys(after) as Array<keyof typeof after>).every((field) => before[field] === after[field]);
}

/**
 * Reads again from the index the counts the app keeps of users the change counts for, those it keeps at all: a
 * profile's counts then come from the same view as its lists. A user the index cannot count keeps what it had. The
 * counts that moved land in one write: each write of the app's database wakes every live query of the page.
 */
async function refreshKeptCounts(indexer: SocialIndexer, { counts }: SocialChange): Promise<void> {
  if (counts.length === 0) return;
  const kept = await LocalUserService.readBulkCounts({ userIds: counts });
  const moved: Array<[Pubky, NexusUserCounts]> = [];
  for (const [user, before] of kept) {
    try {
      const url = `/${NEXUS_API_VERSION}/user/${encodeURIComponent(user)}/counts`;
      const response = await indexer.request({ url, method: 'GET' });
      const after = response.json as NexusUserCounts;
      if (response.status === 200 && !holdsCounts(before, after)) moved.push([user, after]);
    } catch (error) {
      Logger.debug('Counts not read again from the local index', { user, error });
    }
  }
  if (moved.length > 0) await LocalProfileService.upsertBulkCounts(moved);
}

/**
 * Makes stale the kept tag windows of the posts and users whose tags the change moved, the viewer's own tags as they
 * land included: the TTL refresh reads them again from the index once they show, and settles an optimistic tag against
 * the index's answer. A fetch already in flight with the older answer is refused, so it cannot mark them fresh again.
 */
async function expireKeptTags({ tagged }: SocialChange): Promise<void> {
  try {
    await Promise.all([
      LocalTagCacheService.expire('post', tagged.posts),
      LocalTagCacheService.expire('user', tagged.users),
    ]);
  } catch (error) {
    Logger.debug('Kept tags not marked stale for the local index', { error });
  }
}

/**
 * Keeps the account's muted users, and whoever the index reaches only through them, out of its answers. The local
 * muted stream is where a mute, its rollback and the homeserver poll all land, so watching it follows each of them.
 */
function excludeMutedUsers(indexer: SocialIndexer): () => void {
  const subscription = liveQuery(() => LocalStreamUsersService.findById(UserStreamTypes.MUTED)).subscribe({
    next: (muted) => indexer.setExcluded(muted?.stream ?? []),
    error: (error: unknown) => Logger.debug('Muted users not read for the local index', { error }),
  });
  return () => subscription.unsubscribe();
}

/**
 * The local index of the signed-in account: one `SocialIndexer` per tab, crawling the account's social scope from
 * homeservers into its own IndexedDB database and answering Nexus reads from it. Tabs of one account share the
 * database; only the tab holding the browser lock crawls. A signed-out visitor gets an index without a scope, which
 * loads the posts and profiles opened, in each tab's own memory.
 */
export class IndexerService {
  private constructor() {}

  private static running: RunningIndex | null = null;

  /** The running index's last status, kept so readers get the same object until it changes. */
  private static latestStatus: IndexerStatus | null = null;

  private static readonly statusListeners = new Set<() => void>();

  private static readonly changeListeners = new Set<() => void>();

  private static readonly answerListeners = new Set<(reach: LocalIndexReach) => void>();

  private static readonly logListeners = new Set<(entry: LogEntry) => void>();

  /** Whether the coordinator paused this tab, hidden: kept across a restart for new settings. */
  private static tabPaused = false;

  /** The auth state the coordinator last handed down; as the app starts, nobody signed in and a restore yet to run. */
  private static auth: LocalIndexAuth = { session: null, account: null, restoring: true };

  private static readonly authListeners = new Set<() => void>();

  /** What the transport reads the session from. */
  private static readonly authSource: LocalIndexAuthSource = {
    current: () => this.auth,
    subscribe: (listener) => {
      this.authListeners.add(listener);
      return () => {
        this.authListeners.delete(listener);
      };
    },
  };

  /**
   * Takes the auth state the index runs under: it holds an account's run while its session is being restored, and makes
   * the run again when the session gains or lacks the key of the saved copy.
   */
  static setAuth(auth: LocalIndexAuth): void {
    const { session, account, restoring } = this.auth;
    if (auth.session === session && auth.account === account && auth.restoring === restoring) return;
    this.auth = auth;
    if (this.running !== null) this.applyKey(this.running);
    if (this.running !== null) this.applyHold(this.running);
    for (const listener of [...this.authListeners]) listener();
  }

  private static applyKey(running: RunningIndex): void {
    const { owner, settings } = running;
    const indexKey = indexKeyOf(owner, this.auth);
    if (owner === null || indexKey === null || indexKey === running.indexKey) return;
    if (keepsSavedCopy(settings, indexKey) !== keepsSavedCopy(settings, running.indexKey)) {
      this.restart(owner);
      return;
    }
    running.indexKey = indexKey;
    this.publishStatus(running.indexer.status());
  }

  private static publishStatus(status: ViewedStatus | null): void {
    this.latestStatus =
      status === null
        ? null
        : {
            ...status,
            packetsUnverifiable: this.running?.packetsUnverifiable ?? false,
            indexKeyMissing: this.running?.indexKey === false,
            // Every lookup changes the crawl's stats, so the relays are read again with each.
            relays: relayStates(indexerRelays()),
          };
    for (const listener of this.statusListeners) listener();
  }

  /** Starts `owner`'s index, or a visitor's for `null`, keeping it when it already runs; another index stops first. */
  static start(owner: Pubky | null): void {
    if (this.running !== null && this.running.owner === owner) return;
    this.stop();
    const settings = owner === null ? defaultLocalIndexSettings() : readLocalIndexSettings(owner);
    const indexKey = indexKeyOf(owner, this.auth);
    // A visitor's tabs each load on their own, so each keeps its own store and evicts only from it. An account's tabs
    // each run the database in a worker of their own, so a commit holds that thread and never the page's.
    const database =
      owner === null
        ? null
        : createWorkerStore<SocialData>(
            new Worker(new URL('./indexer.store.worker.ts', import.meta.url), { name: 'index-store' }),
            databaseName(owner),
            STORE_OPTIONS,
          );
    const store: IndexStore<SocialData> = database ?? createMemoryStore<SocialData>(STORE_OPTIONS);
    // Named as the database: tabs of two accounts, or of builds of two store generations, never hear each other; a tab
    // of an older protocol on the same database stops once a newer one opens.
    const coordination = owner === null ? null : createBrowserCoordination(browserApis(), databaseName(owner));
    // Authors who have not moved to social v1 yet are read from their older tree too; the app still writes v1 only.
    const legacy = getIndexerLegacyTree();
    const indexer = createSocialIndexer({
      transport: createIndexerTransport(owner, this.authSource),
      store,
      now: () => Date.now(),
      coordination,
      // The account's other devices start warm from the files this one saves, sealed, under its private tree; a visitor
      // has none. While another writer holds the account's indexer lock, it keeps the saved copy and this device only
      // reads it.
      options: {
        savedIndex:
          owner !== null && keepsSavedCopy(settings, indexKey) ? createIndexerSealer(owner, this.authSource) : null,
        indexerLock: true,
        crawler: crawlerOf(settings),
      },
      ...(legacy ? { legacyTree: legacySocialTree } : {}),
    });
    // Every app write lands through HomeserverService; a refresh of the account makes it part of the answers.
    const stopRefreshing =
      owner === null
        ? () => {}
        : HomeserverService.subscribeOwnedWrites((path) => {
            if (!path.startsWith(PUBLIC_PATH_PREFIX)) return;
            void indexer
              .refresh([owner])
              .catch((error: unknown) => Logger.debug('Local index refresh ended', { error }));
          });
    const stopInvalidating = indexer.onChange((change) => {
      invalidatePostStreams(change);
      void refreshKeptCounts(indexer, change);
      void expireKeptTags(change);
    });
    const stopExcluding = owner === null ? () => {} : excludeMutedUsers(indexer);
    // Without Nexus, avatars and attachments are same-origin paths the service worker asks this page to fill.
    const readFile = (uri: string) =>
      HomeserverService.getPublicFileBytes({
        url: uri,
        maxBytes: LOCAL_MEDIA_MAX_BYTES,
        timeoutMs: LOCAL_MEDIA_READ_TIMEOUT_MS,
      });
    const stopServingMedia = serveLocalMedia({
      profile: (user) => indexer.view().profile(user),
      ensureProfile: (user) => indexer.ensureProfile(user),
      readFile,
      ...(legacy ? { readLegacyFile: (uri: string) => readLegacyFile(uri, readFile) } : {}),
    });
    const stopReporting = indexer.onStatus((status) => this.publishStatus(status));
    const stopAnnouncing = indexer.onChange((change) => {
      for (const listener of this.changeListeners) listener();
      this.announceAnswers(reachOf(change));
    });
    const stopLogging = indexer.onLog((entry) => {
      for (const listener of this.logListeners) listener(entry);
    });
    // Settings changed in any tab of this device apply here: a pause at once, the rest with a new runtime on the store.
    const stopFollowing =
      owner === null
        ? () => {}
        : (() => {
            const stopSettings = subscribeLocalIndexSettings((changed) => {
              if (changed === owner) this.applySettings(owner);
            });
            const stopCleared = subscribeLocalIndexCleared((cleared) => {
              if (cleared === owner) this.restart(owner);
            });
            return () => {
              stopSettings();
              stopCleared();
            };
          })();
    const startedAt = Date.now();
    if (owner !== null) markPhase('local index started');
    const held = isHeld(owner, settings, this.auth);
    if (held) indexer.hold(true);
    if (this.tabPaused) indexer.pause();
    indexer.start(owner);
    // Timings of a start, which say whether a slow first page waited on the index or on something else
    void indexer.ready().then(() => {
      markPhase(owner === null ? 'visitor index ready' : 'local index ready');
      Logger.debug('Local index ready', { owner, ms: Date.now() - startedAt });
    });
    void indexer.whenSynced().then(() => {
      if (owner !== null) markPhase('local index first sync');
      Logger.debug('Local index first sync settled', {
        owner,
        ms: Date.now() - startedAt,
        stats: indexer.status().stats,
      });
    });
    this.running = {
      owner,
      settings,
      indexKey,
      indexer,
      store,
      closeStore: () => database?.close(),
      coordination,
      unsubscribe: () => {
        stopFollowing();
        stopRefreshing();
        stopInvalidating();
        stopExcluding();
        stopServingMedia();
        stopReporting();
        stopAnnouncing();
        stopLogging();
      },
      packetsUnverifiable: false,
      held,
    };
    this.publishStatus(indexer.status());
    void canVerifyPackets().then((verifies) => {
      const { running } = this;
      if (verifies || running === null || running.indexer !== indexer) return;
      running.packetsUnverifiable = true;
      this.publishStatus(indexer.status());
    });
    // A read that failed or found nothing before, or while another index answered, may get an answer now.
    this.announceAnswers('everyone');
  }

  private static announceAnswers(reach: LocalIndexReach): void {
    for (const listener of this.answerListeners) listener(reach);
  }

  /** Stops the running index and closes its database and tab channel; what it stored stays for the next start. */
  static stop(): void {
    const running = this.running;
    if (!running) return;
    this.running = null;
    running.unsubscribe();
    running.indexer.stop();
    // The indexer never closes the coordination it was given.
    running.coordination?.close();
    running.closeStore();
    this.publishStatus(null);
  }

  /** The running index's status, the same object until it changes; `null` when this tab runs none. */
  static status(): IndexerStatus | null {
    return this.latestStatus;
  }

  /** Calls `listener` after each status change of the running index, and when an index starts or stops. */
  static subscribeStatus(listener: () => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  /** Calls `listener` after each change of what the running index holds. */
  static subscribeChanges(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }

  /**
   * Calls `listener` with whom the local index's answers may now differ for: everyone when an index starts, here or in
   * place of another, and the users each change of the running index names.
   */
  static subscribeAnswers(listener: (reach: LocalIndexReach) => void): () => void {
    this.answerListeners.add(listener);
    return () => {
      this.answerListeners.delete(listener);
    };
  }

  /** Calls `listener` with each event the running index logs. */
  static subscribeLog(listener: (entry: LogEntry) => void): () => void {
    this.logListeners.add(listener);
    return () => {
      this.logListeners.delete(listener);
    };
  }

  /** This tab's index events, oldest first; empty when it runs none. */
  static log(): LogEntry[] {
    return this.running?.indexer.log() ?? [];
  }

  static homeservers(): HomeserverFacts[] {
    return this.running?.indexer.homeservers() ?? [];
  }

  static missing(): MissingUser[] {
    return this.running?.indexer.missing() ?? [];
  }

  /** The name a person's profile in the local index gives, `null` without one or when this tab runs no index. */
  static nameOf(user: string): string | null {
    return this.running?.indexer.view().profile(user)?.name ?? null;
  }

  /**
   * What ties the account to each of `users` in the local index: the follow, who in the network follows them, the
   * account's replies, shares, mentions and tags; empty for a visitor or when this tab runs none.
   */
  static ties(users: readonly string[]): Map<string, Ties> {
    const owner = this.running?.owner ?? null;
    if (owner === null || this.running === null) return new Map();
    return tiesWith(this.running.indexer.view(), owner, users);
  }

  /** The reading tab's activity, this one's or the tab reading for it; `null` when this tab runs none. */
  static activity(): Activity | null {
    return this.running?.indexer.activity() ?? null;
  }

  /** What the running index says of `user` now; `null` when this tab runs none. */
  static userFacts(user: string): LocalUserFacts | null {
    const indexer = this.running?.indexer;
    if (indexer === undefined) return null;
    const view = indexer.view();
    const missing = indexer.missing().find((entry) => entry.user === user) ?? null;
    const homeserver = missing?.homeserver ?? null;
    const lastReadAt =
      homeserver === null
        ? null
        : (indexer.homeservers().find((facts) => facts.homeserver === homeserver)?.lastReadAt ?? null);
    return { membership: view.membershipOf(user), history: view.historyOf(user), missing, lastReadAt };
  }

  /**
   * Whether the running index proves the post `compositeId` names gone, rather than only not loaded; `null` when this
   * tab runs no index.
   */
  static postKnownAbsent(compositeId: string): boolean | null {
    const indexer = this.running?.indexer;
    if (indexer === undefined) return null;
    let parsed: { pubky: Pubky; id: string };
    try {
      parsed = parseCompositeId(compositeId);
    } catch {
      return null;
    }
    return postKnownAbsent(indexer.view(), parsed.pubky, parsed.id);
  }

  /**
   * Whether every member's posts are loaded back to their first, so a feed over the network that ends has shown all
   * of it; `null` when this tab runs no index.
   */
  static networkHistoryComplete(): boolean | null {
    const indexer = this.running?.indexer;
    if (indexer === undefined) return null;
    const view = indexer.view();
    return view.authors.every((author) => view.historyOf(author).complete);
  }

  /** Whether any member of the network has a post the view holds; `null` when this tab runs no index. */
  static networkHasPosts(): boolean | null {
    const indexer = this.running?.indexer;
    if (indexer === undefined) return null;
    const view = indexer.view();
    return view.authors.some((author) => view.postsBy(author).length > 0);
  }

  /** Everything a bug report needs, as JSON; `null` when this tab runs no index. */
  static async diagnostics(): Promise<IndexerDiagnostics | null> {
    const running = this.running;
    if (running === null) return null;
    const diagnostics = await running.indexer.diagnostics();
    return {
      ...diagnostics,
      app: {
        version: Env.NEXT_PUBLIC_APP_VERSION,
        packetsUnverifiable: running.packetsUnverifiable,
        userAgent: typeof navigator === 'undefined' ? null : navigator.userAgent,
      },
    };
  }

  /** Reads these users again now, past their homeservers' backoff; settles at once when none runs. */
  static async retry(users: readonly string[]): Promise<void> {
    await this.running?.indexer.retry(users);
  }

  /** What the running index's store holds, counted now; `null` when this tab runs none. */
  static async stats(): Promise<SocialStats | null> {
    return (await this.running?.indexer.stats()) ?? null;
  }

  /** What this site stores on the device, all databases and caches together; `null` where the browser does not say. */
  static async deviceUsage(): Promise<number | null> {
    if (typeof navigator === 'undefined' || navigator.storage?.estimate === undefined) return null;
    return navigator.storage
      .estimate()
      .then(({ usage }) => usage ?? null)
      .catch(() => null);
  }

  /** Syncs the running index's whole scope now; settles at once when none runs. */
  static async refresh(): Promise<void> {
    await this.running?.indexer.refresh();
  }

  /** Lets the running crawl finish and starts no other until `resume`; with other tabs open, one of them crawls. */
  static pause(): void {
    this.tabPaused = true;
    this.running?.indexer.pause();
  }

  static resume(): void {
    this.tabPaused = false;
    this.running?.indexer.resume();
  }

  /** This device's settings of the running account's index; `null` for a visitor or when none runs. */
  static settings(): LocalIndexSettings | null {
    const owner = this.running?.owner ?? null;
    return owner === null ? null : readLocalIndexSettings(owner);
  }

  /** Changes this device's settings of the running account's index, in every tab of it. */
  static updateSettings(patch: Partial<LocalIndexSettings>): void {
    const owner = this.running?.owner ?? null;
    if (owner !== null) writeLocalIndexSettings(owner, patch);
  }

  /** Applies the account's settings as they are stored now: a pause at once, anything else by a restart. */
  private static applySettings(owner: Pubky): void {
    const running = this.running;
    if (running === null || running.owner !== owner) return;
    const next = readLocalIndexSettings(owner);
    if (!sameRun(running.settings, next)) {
      this.restart(owner);
      return;
    }
    running.settings = next;
    this.applyHold(running);
  }

  private static applyHold(running: RunningIndex): void {
    const held = isHeld(running.owner, running.settings, this.auth);
    if (held === running.held) return;
    running.held = held;
    running.indexer.hold(held);
  }

  /** A new runtime for the account on the same store, under the settings stored now. */
  private static restart(owner: Pubky): void {
    if (this.running?.owner !== owner) return;
    this.stop();
    this.start(owner);
  }

  /**
   * Deletes this device's index of the running account and starts it again empty, in every tab: the database goes
   * once each tab's connection closes, which a deletion makes it do, and the others start again when told. The saved
   * copy stays, so a new first sync starts from it when this device keeps one.
   */
  static async clearIndex(): Promise<void> {
    const owner = this.running?.owner ?? null;
    if (owner === null) return;
    this.stop();
    try {
      await Promise.all([deleteDatabases(owner), clearLocalMedia()]);
    } finally {
      announceLocalIndexCleared(owner);
      this.start(owner);
    }
  }

  /**
   * Stops keeping the saved copy on this device and deletes it from the account's storage. Another device that keeps
   * one writes its own part again at its next save.
   */
  static async deleteSavedCopy(): Promise<void> {
    const owner = this.running?.owner ?? null;
    if (owner === null) return;
    writeLocalIndexSettings(owner, { savedCopy: false });
    const running = this.running;
    if (running === null || running.owner !== owner) return;
    await deleteSavedIndex({
      files: createIndexerTransport(owner, this.authSource).indexFiles,
      store: running.store,
      domain: createSocialDomain(getIndexerLegacyTree() ? legacySocialTree : undefined),
      seed: owner,
    });
  }

  /**
   * Deletes `owner`'s index databases, every generation's, and the media the service worker kept, stopping the index
   * first when it runs; a visitor's index, for `null`, keeps nothing past its tab.
   */
  static async clear(owner: Pubky | null): Promise<void> {
    if (this.running?.owner === owner) this.stop();
    await Promise.all([...(owner === null ? [] : [deleteDatabases(owner)]), clearLocalMedia()]);
  }

  /** The running index, a visitor's included, `null` when this tab runs none. */
  static current(): SocialIndexer | null {
    return this.running?.indexer ?? null;
  }
}
