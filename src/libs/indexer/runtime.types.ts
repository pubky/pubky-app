import type { Activity, ActivityCounts, ActivitySample } from './activity';
import type { Priority, Schedule } from './concurrency';
import type { HomeserverFacts, MissingUser } from './crawler.facts';
import type {
  BackfillResult,
  Count,
  CrawlerOptions,
  CrawlerStats,
  LeafRequest,
  StepCount,
  StorageUse,
  StoreChange,
} from './crawler.types';
import type { Domain } from './domain.types';
import { SAVED_BUDGET_BYTES } from './indexFile';
import type { MainThread } from './mainThread';
import type { LogEntry, LogEntryOf } from './runtime.log';
import type { SavedLeaf } from './savedIndex';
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

/**
 * Hears a change of the store; a promise it returns settles once it took the change in, anything else means it did at
 * once (`IndexerRuntime.onChange`).
 */
export type ChangeListener = (change: StoreChange) => unknown;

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
   * Largest the saved index folder aims for, packed and sealed, 8 MB by default. It lives in the user's storage, whose
   * quota the homeserver's operator sets and a scoped session cannot read, so the host passes what it knows of it: a
   * fold briefly holds two layouts of the packs, and the user's own files need the rest. Pointers are kept first and
   * data fills what they leave, the nearest hop's and newest first.
   */
  savedBudgetBytes: number;
  /**
   * Whether the saved index keeps the data of records the domain renders from, a post's or a profile's file
   * (`SavedIndexParams.content`), true when unset. Off, it keeps pointers, hashes and tags' data, and a device that
   * starts from it fetches the rest from the authors' homeservers before it shows them.
   */
  savedContent?: boolean;
  /**
   * Longest the crawls wait at start for the read of the saved index's `hot` to answer: a few times what a healthy read
   * takes, about a second, so a folder that hangs or fails delays the first sync by no more. Once it answered, they wait
   * for its apply, this device's own work.
   */
  loadWaitMs: number;
  /**
   * Checks the indexer lock (`indexerLock.ts`) with `savedIndex` on: while another writer, such as an always-on
   * indexer of the user's, holds it, the run crawls nothing of its own and reads the files again every
   * `LOCK_CHECK_INTERVAL_MS`.
   */
  indexerLock: boolean;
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
  savedBudgetBytes: SAVED_BUDGET_BYTES,
  loadWaitMs: 3 * 1000,
  indexerLock: false,
  visitLimits: Object.freeze({ user: 50, leaf: 500 }),
  crawler: {},
});

/**
 * How a backfill is asked for. `priority` (`foreground` by default) is where its reads queue: `background` for a step
 * nobody waits for yet, as a read ahead. A call that joins a running step leaves that step at its own priority.
 */
export interface BackfillOptions {
  force?: boolean;
  priority?: Priority;
}

/** One crawler operation, as it is queued and sent between tabs. */
export type CrawlRequest =
  | { kind: 'scope' }
  | { kind: 'users'; users: string[]; force?: boolean }
  | { kind: 'leaf'; leaf: LeafRequest; priority?: Priority }
  | { kind: 'backfill'; author: string; group: string; pages: number; priority?: Priority };

/**
 * The version of what tabs tell each other and of the lock they share, apart from the store's rows: a change of a message
 * bumps it and costs no device a read of its network. A tab that hears a newer one stops reading and asks for a reload.
 */
export const TAB_PROTOCOL = 6;

/** What runtimes of one store tell each other, each with the `TAB_PROTOCOL` of its sender. */
export type CoordinationMessage = CoordinationBody & { protocol: number };

/** A message between tabs, before the sender's protocol is put on it. */
export type CoordinationBody =
  /** The sender committed this to the shared store. */
  | { type: 'changed'; change: StoreChange }
  /** The sender now crawls for the seed; requests still unanswered go to it. */
  | { type: 'leader'; seed: string }
  /** Asks the crawling tab of the seed to run a crawl and answer with `settled`. */
  | { type: 'request'; seed: string; id: string; request: CrawlRequest }
  | { type: 'settled'; id: string; error: string | null; backfill?: BackfillResult }
  /** Asks the crawling tab of the seed for a whole `reading`, sent by a tab that starts without the lock. */
  | { type: 'hello'; seed: string }
  /**
   * Whether the sending tab waits for the lock to read: sent as it starts or stops waiting, and again to a tab that
   * joins or starts to read. A reading tab in the background hands the lock on at once while one waits.
   */
  | { type: 'waiting'; seed: string; tab: string; waiting: boolean }
  /**
   * What the crawling tab knows (`report`) and the seconds of activity since its last report, the second under way
   * included, with its totals since `since`: whole in answer to `hello` and as it starts to read, then at most once a
   * second while anything changes; `reading` false once it stepped down, and again as it lets the lock go. `epoch` rises
   * with each tab that starts to read, so a report of a reader before it never overwrites a later one.
   */
  | {
      type: 'reading';
      seed: string;
      epoch: number;
      reading: boolean;
      report: ReaderReportJson;
      samples: ActivitySample[];
      totals: ActivityCounts;
      since: number;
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
  /**
   * When this device last saved (ms), in any tab or session: wrote its delta, or folded, or found nothing to write;
   * `null` when the store holds no such time.
   */
  lastSavedAt: number | null;
  /** The last failed load or save, cleared by the next save that succeeds. */
  error: Error | null;
  /** What the files of the folder this run read or wrote held when it last read or wrote each: about the folder's size. */
  knownBytes: number;
  /** `hot` is read or applied: a saved copy may show in a moment. */
  loading: boolean;
}

/**
 * What the reading tab's work is doing: `users` while the scope sync follows links, `window` while it reads the activity
 * of those it reached, `files` while a fill runs beside neither, `null` when none runs. The counts are the crawler's
 * (`CrawlProgress`): steps and share never go down during a pass; a second pass (`again`) counts from zero.
 */
export interface Progress {
  stage: 'users' | 'window' | 'files' | null;
  /** The scope sync running was asked for, by `refresh()`, rather than due. */
  asked: boolean;
  /** The scope sync running reads everything a second time, as a homeserver changed under its first pass. */
  again: boolean;
  /** The steps the scope sync reached, the seed's first, each its users read of those it holds; the last sync's after. */
  steps: StepCount[];
  /** The steps a sync reads at most: the seed's, then one per hop of reach. */
  reach: number;
  /**
   * Share of the running pass of the scope sync done, 0 to 1, `null` while none runs and until it reached someone left
   * to read: who a sync since the last one ended brought current, in any tab, counts read from the start.
   */
  share: number | null;
  files: Count;
}

/**
 * The status of the store as this tab shows it: who reads and this tab's own controls, and what the reading tab knows
 * (`ReaderReport`), so every tab shows the same. This tab is the reading one while it leads or runs alone; else it shows
 * what the tab reading for it last reported, and with none, what it last knew, its own or heard, with no work running.
 */
export interface RuntimeStatus {
  /**
   * `syncing` while the reading tab runs a crawl or a fill, or has one due, or its crawls wait for the saved index;
   * `error` when its last crawl failed; `stopped` once this tab's run stopped.
   */
  state: RuntimeState;
  seed: string | null;
  reader: Reader;
  /** `pause()` was called and `resume()` not since. */
  paused: boolean;
  /** `hold(true)` was called and `hold(false)` not since: this tab reads only what someone waits for. */
  held: boolean;
  /** A tab of a newer `TAB_PROTOCOL` opened: this one stopped and reads nothing until it is reloaded. */
  outdated: boolean;
  progress: Progress;
  /** The last scope sync reached no homeserver and no resolver. */
  networkUnreachable: boolean;
  /** Users of the last scope sync nothing could be read of (`IndexerRuntime.missing`). */
  missingUsers: number;
  /**
   * The seed's own entry of `missing`, `null` when the last scope sync read them: the account's own records could not
   * be read where its packet points, so what shows of it, if anything, is what an earlier homeserver served.
   */
  seedMissing: MissingUser | null;
  /** Age of the history windowed groups hold before a backfill. */
  windowDays: number;
  /** When the last scope sync finished without error (ms). */
  lastSyncAt: number | null;
  /** The reading tab's last scope sync and burst of fills as its log closed them, `null` before the first. */
  lastSync: LogEntryOf<'sync.ended'> | null;
  lastFill: LogEntryOf<'fill.ended'> | null;
  /** The reading tab's last failed crawl's error, cleared by a successful scope sync. */
  lastError: Error | null;
  stats: CrawlerStats;
  /**
   * True from `start` until the first scope sync of this run settles, failed included, in this tab or in the
   * crawling one: answers until then come from a partial scope.
   */
  firstSyncPending: boolean;
  /**
   * A scope sync of this store ended before this run started, as the store's meta says: false on a device that never
   * read the network, whatever saved copy it loaded; `null` until the meta is read.
   */
  syncedBefore: boolean | null;
  /**
   * True while the crawling tab's fill runs or is due: answers that count or list what stored records add, such as
   * tags, may still grow.
   */
  bodiesPending: boolean;
  /**
   * The homeservers whose files the last fill could not get, failing, backing off or answering 404 for a record whose
   * newest event is a PUT, while files of theirs are missing. The fill after the next scope sync tries them again.
   */
  bodiesFailing: string[];
  /** The homeservers the last scope sync could not read: records of members on them may be missing until one does. */
  failedHomeservers: string[];
  /**
   * The users of the last scope sync with no homeserver: none was stored and the lookup missed or failed, so nothing
   * of theirs was read and their links are unknown. Asked again next sync.
   */
  unresolvedUsers: string[];
  /** The last scope sync ended in an error: the scope may be missing anything until a sync succeeds. */
  syncFailed: boolean;
  /**
   * When the data behind the answers was last synced (ms): the newest of this run's scope syncs, in any tab, the
   * previous session's last one kept in the store, and the loaded index files; `null` when none is known.
   */
  asOf: number | null;
  /**
   * With a storage limit, what it keeps as the last scope sync measured it, or as the store's meta says; `null`
   * without a limit, or until a sync of this store measured it under this one.
   */
  storage: StorageUse | null;
  /** Present while `savedIndex` is on. */
  savedIndex?: SavedIndexStatus;
  /**
   * Another writer, such as an always-on indexer of the user's, holds the indexer lock: the reading tab loads the files
   * and runs no scope sync of its own.
   */
  indexedElsewhere: boolean;
}

/** The fields of the status that are this tab's own, whoever reads. */
type OwnStatusField =
  'state' | 'seed' | 'reader' | 'paused' | 'held' | 'outdated' | 'windowDays' | 'missingUsers' | 'seedMissing';

/**
 * What the reading tab knows, the one record every tab of the store shows: the status less each tab's own fields, with
 * the users nothing could be read of and what it knows of each homeserver. Its state is never `stopped`: a reader that
 * stops is one nobody reads after. The reading tab builds it from its run; the others take it whole, and a tab that
 * starts to read takes it in.
 */
export type ReaderReport = Omit<RuntimeStatus, OwnStatusField> & {
  state: Exclude<RuntimeState, 'stopped'>;
  missing: MissingUser[];
  homeservers: HomeserverFacts[];
};

/** An error as a message between tabs carries it: its name decides how it reads, as a refused storage does. */
export interface ErrorJson {
  name: string;
  message: string;
}

/** `ReaderReport` as a message between tabs carries it. */
export type ReaderReportJson = Omit<ReaderReport, 'lastError' | 'savedIndex'> & {
  lastError: ErrorJson | null;
  savedIndex?: Omit<SavedIndexStatus, 'error'> & { error: ErrorJson | null };
};

/** `RuntimeStatus` as JSON can carry it: each error as its message. */
export type RuntimeStatusJson = Omit<RuntimeStatus, 'lastError' | 'savedIndex'> & {
  lastError: string | null;
  savedIndex?: Omit<SavedIndexStatus, 'error'> & { error: string | null };
};

/** Everything a bug report needs from this tab, JSON-serializable: no key, sealer or token is in it. */
export interface RuntimeDiagnostics {
  at: number;
  /** The store generation, the tabs' protocol and the saved index's format version this build reads and writes. */
  formats: { storeGeneration: number; tabProtocol: number; savedFormat: number };
  status: RuntimeStatusJson;
  activity: Activity;
  homeservers: HomeserverFacts[];
  missing: MissingUser[];
  /** This tab's log, oldest first. */
  log: LogEntry[];
  /** The page's long tasks over the last 5 minutes, whatever ran them; `null` where the browser does not report them. */
  mainThread: MainThread | null;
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
  /** `SavedIndexParams.onLeaves`: the leaves a saved file names, which the domain's reader may fetch. */
  onSavedLeaves?: (leaves: readonly SavedLeaf[]) => void;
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
   * Lets the running scope sync finish and starts nothing else of its own, still running the requests someone waits
   * for until it ends; then, with coordination, it hands crawling to another tab. The crawling tab writes its delta
   * first when anything changed.
   */
  pause(): void;
  resume(): void;
  /**
   * Held, the run reads nothing on its own, in whichever tab crawls: no saved index load or save, scope sync or fill,
   * only the requests someone waits for, so a page still loads what it shows. A scope sync running stops, and every
   * scope sync asked of this tab settles with `IndexerAbortedError`; what is due runs once released. Each tab sets its
   * own; the crawling tab's apply.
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
   * when it counts as asked for: an earlier time puts it first to end when its kind's limit is passed. `priority`,
   * `foreground` by default, is that of its reads: `idle` for a leaf nobody waits for, which reads as the fill does.
   */
  ensureLeaf(leaf: LeafRequest, kind?: string, at?: number, priority?: Priority): Promise<void>;
  /**
   * Shares a call while one for the same author and group is pending, and settles at once with `null`, doing nothing,
   * within 30 s after one finished, unless `force`: each finished backfill moves further back.
   * Otherwise settles with the step, once committed.
   */
  backfill(author: string, group: string, pages: number, options?: BackfillOptions): Promise<BackfillResult | null>;
  /**
   * Leaves these users out of the scope from the next scope sync on, and whoever is reached only through them. Each
   * tab sets its own; the crawling tab's apply.
   */
  setExcluded(users: Iterable<string>): void;
  /**
   * Called after commits, from this tab or another, merged and at most once per 250 ms. A listener may return when it
   * took the change in, as a view built from it: the saved index applies its deltas and packs once every listener took
   * in what `hot` changed, so what it builds first reads the store behind none of their commits.
   */
  onChange(listener: ChangeListener): () => void;
  status(): RuntimeStatus;
  onStatus(listener: (status: RuntimeStatus) => void): () => void;
  /** What the reading tab knows of each homeserver, as `missing`: this tab's own while it reads. */
  homeservers(): HomeserverFacts[];
  /** The users of the last scope sync nothing could be read of, with why, as the status reports them. */
  missing(): MissingUser[];
  /** The reading tab's requests, events, files and bytes per second, and since it started (`activity.ts`). */
  activity(): Activity;
  /** This tab's events, oldest first, the last `LOG_CAPACITY` of them. */
  log(): LogEntry[];
  onLog(listener: (entry: LogEntry) => void): () => void;
  diagnostics(): RuntimeDiagnostics;
}
