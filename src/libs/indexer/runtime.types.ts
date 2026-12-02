import type { Activity, ActivityCounts, ActivitySample } from './activity';
import type { Schedule } from './concurrency';
import type { HomeserverFacts, MissingUser } from './crawler.facts';
import type {
  BackfillResult,
  Count,
  CrawlerOptions,
  CrawlerStats,
  LeafRequest,
  StorageUse,
  StoreChange,
} from './crawler.types';
import type { Domain } from './domain.types';
import type { LogEntry } from './runtime.log';
import type { IndexStore } from './store.types';
import type { IndexerTransport } from './transport.types';

/**
 * Seals each saved index file after it is compressed and before it is written, and opens it after it is read, for
 * example with a key only the user holds (`createIndexSealer`). `path` is the file's path in the index folder.
 */
export interface IndexSealer {
  seal(bytes: Uint8Array, path: string): Promise<Uint8Array>;
  open(bytes: Uint8Array, path: string): Promise<Uint8Array>;
}

export type { Schedule } from './concurrency';

/** Pause between the end of a scope sync and the next one. */
export const SYNC_INTERVAL_MS = 60 * 1000;
/** Deadline of one index file call: a file may be as large as the folder's budget, so it gets longer than a read. */
export const INDEX_FILE_TIMEOUT_MS = 2 * 60 * 1000;

export interface RuntimeOptions {
  /**
   * Keeps the index in a folder of the user's storage that every device of theirs shares (`savedIndex.ts`), and
   * starts from it: a new device, or one that lost its local store, starts warm. Needs a store with meta values.
   */
  savedIndex: boolean;
  /** Least time between two saves after scope syncs; the save when pausing waits for none. */
  saveMinIntervalMs: number;
  /** Seals the saved index files; a file that does not open is refused, and never overwritten. */
  sealer?: IndexSealer;
  /**
   * Longest the crawls wait at start for the saved index's first files, `hot` and the deltas: a few times what a
   * healthy read takes, about a second, so a folder that hangs or fails delays the first sync by no more.
   */
  loadWaitMs: number;
  /**
   * Most visits the store keeps per kind, `user` for `ensureUser` and `leaf` for `ensureLeaf` unless it names another:
   * past one, the least recently asked visit ends in every tab. A kind not named ends by age alone.
   */
  visitLimits: Readonly<Record<string, number>>;
  crawler: Partial<CrawlerOptions>;
}

export const DEFAULT_RUNTIME_OPTIONS: Readonly<RuntimeOptions> = Object.freeze({
  savedIndex: false,
  saveMinIntervalMs: 60 * 1000,
  loadWaitMs: 3 * 1000,
  visitLimits: Object.freeze({ user: 50, leaf: 500 }),
  crawler: {},
});

/** One crawler operation, as it is queued and sent between tabs. */
export type CrawlRequest =
  | { kind: 'scope' }
  | { kind: 'users'; users: string[]; force?: boolean }
  | { kind: 'leaf'; leaf: LeafRequest }
  | { kind: 'backfill'; author: string; group: string; pages: number };

/** What runtimes of one store tell each other. */
export type CoordinationMessage =
  /** The sender committed this to the shared store. */
  | { type: 'changed'; change: StoreChange }
  /** The sender now crawls for the seed; requests still unanswered go to it. */
  | { type: 'leader'; seed: string }
  /** Asks the crawling tab of the seed to run a crawl and answer with `settled`. */
  | { type: 'request'; seed: string; id: string; request: CrawlRequest }
  | { type: 'settled'; id: string; error: string | null; backfill?: BackfillResult }
  /**
   * The sender finished a scope sync of the seed at `at` (ms), its fill still to come when `bodiesPending`, without
   * reading `failedHomeservers` nor the users of `unresolvedUsers`. `at` is `null` when the sync ended in an error.
   */
  | {
      type: 'synced';
      seed: string;
      at: number | null;
      bodiesPending: boolean;
      failedHomeservers: string[];
      unresolvedUsers: string[];
    }
  /** What the crawling tab's stored records lack changed: files pending, and the homeservers failing with some. */
  | { type: 'bodies'; seed: string; pending: boolean; failing: string[] }
  /** Asks the crawling tab of the seed for a whole `reading`, sent by a tab that starts without the lock. */
  | { type: 'hello'; seed: string }
  /**
   * The crawling tab's progress and the seconds of activity since its last report, at most once a second while
   * anything changes, every second kept in answer to `hello`; `reading` false once it stepped down.
   */
  | {
      type: 'reading';
      seed: string;
      reading: boolean;
      progress: Progress;
      firstSyncPending: boolean;
      samples: ActivitySample[];
      totals: ActivityCounts;
      open: number;
    };

/** How runtimes in several tabs share one store: one crawls, the others listen. */
export interface Coordination {
  /** Runs `task` holding the named lock across tabs, after waiting for it; the lock is held until `task` settles. */
  runExclusive(name: string, task: () => Promise<void>): Promise<void>;
  /** Delivers to every other tab, never back to the sender. */
  post(message: CoordinationMessage): void;
  subscribe(listener: (message: CoordinationMessage) => void): () => void;
}

export type RuntimeState = 'idle' | 'syncing' | 'stopped' | 'error';

/**
 * Who reads the store: `this` tab, holding the lock or running alone; another `tab` of this device, which told this one
 * so; or `none`, while stopped or paused, or while the lock passes from one tab to another.
 */
export type Reader = 'this' | 'tab' | 'none';

export interface SavedIndexStatus {
  /** Saved files by outcome (`FileOutcome`) since start; pending ones are read again after the next scope sync. */
  appliedFiles: number;
  refusedFiles: number;
  pendingFiles: number;
  /** When this tab last saved (ms): wrote its delta, or folded, or found nothing to write. */
  lastSavedAt: number | null;
  /** The last failed load or save, cleared by the next save that succeeds. */
  error: Error | null;
  /** What the files of the folder this run read or wrote held when it last read or wrote each: about the folder's size. */
  knownBytes: number;
}

/**
 * What this tab's work is doing: `users` while the scope sync follows links, `window` while it reads the activity of
 * those it reached, `files` while a fill runs beside neither, `null` when none runs. The counts are the crawler's
 * (`CrawlProgress`): a sync's steps and share never go down until the next sync starts.
 */
export interface Progress {
  stage: 'users' | 'window' | 'files' | null;
  /** The scope sync running was asked for, by `refresh()`, rather than due. */
  asked: boolean;
  /** The steps the scope sync reached, the seed's first, each its users read of those it holds; the last sync's after. */
  steps: Count[];
  /** The steps a sync reads at most: the seed's, then one per hop of reach. */
  reach: number;
  /** Share of the running scope sync done, 0 to 1, `null` while none runs. */
  share: number | null;
  files: Count;
}

export interface RuntimeStatus {
  /** `syncing` while this tab runs a crawl or a fill, or has one due, or its crawls wait for the saved index. */
  state: RuntimeState;
  seed: string | null;
  reader: Reader;
  /** `pause()` was called and `resume()` not since. */
  paused: boolean;
  /** `hold(true)` was called and `hold(false)` not since: this tab reads only what someone waits for. */
  held: boolean;
  /** This tab's progress, or the crawling tab's as it last told this one, once a second at most. */
  progress: Progress;
  /** This tab's last scope sync reached no homeserver and no resolver. */
  networkUnreachable: boolean;
  /** Users of this tab's last scope sync nothing could be read of (`IndexerRuntime.missing`). */
  missingUsers: number;
  /** Age of the history windowed groups hold before a backfill. */
  windowDays: number;
  /** When the last scope sync of this tab finished without error (ms). */
  lastSyncAt: number | null;
  /** The last failed crawl's error, cleared by a successful scope sync. */
  lastError: Error | null;
  stats: CrawlerStats;
  /**
   * True from `start` until the first scope sync of this run settles, failed included, in this tab or in the
   * crawling one: answers until then come from a partial scope. A tab that never crawls learns it from the crawling
   * tab's next sync.
   */
  firstSyncPending: boolean;
  /**
   * True while the crawling tab's fill runs or is due: answers that count or list what stored records add, such as
   * tags, may still grow. A tab that does not crawl hears it from the crawling one.
   */
  bodiesPending: boolean;
  /**
   * The homeservers whose files the last fill could not get, failing, backing off or answering 404 for a record whose
   * newest event is a PUT, while files of theirs are missing. The fill after the next scope sync tries them again.
   */
  bodiesFailing: string[];
  /**
   * The homeservers the last scope sync could not read, in this tab or the crawling one: records of members on them may
   * be missing until a sync reads them.
   */
  failedHomeservers: string[];
  /**
   * The users of the last scope sync with no homeserver, in this tab or the crawling one: none was stored and the
   * lookup missed or failed, so nothing of theirs was read and their links are unknown. Asked again next sync.
   */
  unresolvedUsers: string[];
  /**
   * The last scope sync, in this tab or the crawling one, ended in an error: the scope may be missing anything until a
   * sync succeeds.
   */
  syncFailed: boolean;
  /**
   * When the data behind the answers was last synced (ms): the newest of this run's scope syncs, in any tab, the
   * previous session's last one kept in the store, and the loaded index files; `null` when none is known.
   */
  asOf: number | null;
  /**
   * With a storage limit, what it keeps as the crawling tab's last scope sync measured it, in this tab or from the
   * store; `null` without a limit, or until a sync of this store measured it under this one.
   */
  storage: StorageUse | null;
  /** Present while `savedIndex` is on. */
  savedIndex?: SavedIndexStatus;
}

/** `RuntimeStatus` as JSON can carry it: each error as its message. */
export type RuntimeStatusJson = Omit<RuntimeStatus, 'lastError' | 'savedIndex'> & {
  lastError: string | null;
  savedIndex?: Omit<SavedIndexStatus, 'error'> & { error: string | null };
};

/** Everything a bug report needs from this tab, JSON-serializable: no key, sealer or token is in it. */
export interface RuntimeDiagnostics {
  at: number;
  /** The store generation and the saved index's format version this build reads and writes. */
  formats: { storeGeneration: number; savedFormat: number };
  status: RuntimeStatusJson;
  activity: Activity;
  homeservers: HomeserverFacts[];
  missing: MissingUser[];
  /** This tab's log, oldest first. */
  log: LogEntry[];
}

export interface RuntimeParams<D> {
  transport: IndexerTransport;
  store: IndexStore<D>;
  domain: Domain<D>;
  /** Wall clock in ms. */
  now: () => number;
  /** Timers, request deadlines included; `setTimeout` by default. */
  schedule?: Schedule;
  /** Without it the runtime crawls as if it were the only tab. Its owner closes it: the runtime never does. */
  coordination?: Coordination | null;
  options?: Partial<RuntimeOptions>;
}

/**
 * Keeps a seed's scope synced into the store. Requests run one at a time, and the scope sync beside them: at every
 * homeserver the requests' calls go first, so a request never waits for a scope sync and never aborts one. With
 * coordination only the tab holding the lock crawls; the others send it their requests and report the changes it
 * announces.
 */
export interface IndexerRuntime {
  /**
   * Syncs the scope now and then every interval. Starting with another seed stops the current one first. With `null`
   * it runs in visitor mode: no scope sync and no saved index, only the on-demand crawls, in every tab on its own.
   */
  start(seed: string | null): void;
  /** Aborts the running crawl, rejects queued requests and clears timers. Safe to call twice. */
  stop(): void;
  /**
   * Lets the running crawl finish and starts nothing else; with coordination it hands crawling to another tab. The
   * crawling tab writes its delta first when anything changed.
   */
  pause(): void;
  resume(): void;
  /**
   * Held, the run reads nothing on its own, in whichever tab crawls: no saved index load or save, scope sync or fill,
   * only the requests someone waits for, so a page still loads what it shows. What is due runs once released. Each tab
   * sets its own; the crawling tab's apply.
   */
  hold(held: boolean): void;
  /** Syncs the whole scope, or only these users. Resolves once committed. */
  refresh(users?: readonly string[]): Promise<void>;
  /** Syncs these users now, asking their homeservers even while backing off, as `refresh(users)` otherwise. */
  retry(users: readonly string[]): Promise<void>;
  /**
   * Visits the user, a visit of kind `user`, then syncs them; a call within 5 min of one shares it. The store holds
   * them until the visit ends, by its kind's limit or a day without a call.
   */
  ensureUser(user: string): Promise<void>;
  /**
   * Visits the leaf, of `kind` (`leaf` by default), then syncs it; as `ensureUser` otherwise. `at`, now by default, is
   * when it counts as asked for: an earlier time puts it first to end when its kind's limit is passed.
   */
  ensureLeaf(leaf: LeafRequest, kind?: string, at?: number): Promise<void>;
  /**
   * Shares a call while one for the same author and group is pending, and settles at once with `null`, doing nothing,
   * within 30 s after one finished, unless `force`: each finished backfill moves further back.
   * Otherwise settles with the step, once committed.
   */
  backfill(author: string, group: string, pages: number, options?: { force?: boolean }): Promise<BackfillResult | null>;
  /**
   * Leaves these users out of the scope from the next scope sync on, and whoever is reached only through them. Each
   * tab sets its own; the crawling tab's apply.
   */
  setExcluded(users: Iterable<string>): void;
  /** Called after commits, from this tab or another, merged and at most once per 250 ms. */
  onChange(listener: (change: StoreChange) => void): () => void;
  status(): RuntimeStatus;
  onStatus(listener: (status: RuntimeStatus) => void): () => void;
  /** What this tab's crawls learned of each homeserver this session. */
  homeservers(): HomeserverFacts[];
  /** The users of this tab's last scope sync nothing could be read of, with why. */
  missing(): MissingUser[];
  /** The reading tab's requests, events, files and bytes per second, and since it started (`activity.ts`). */
  activity(): Activity;
  /** This tab's events, oldest first, the last `LOG_CAPACITY` of them. */
  log(): LogEntry[];
  onLog(listener: (entry: LogEntry) => void): () => void;
  diagnostics(): RuntimeDiagnostics;
}
