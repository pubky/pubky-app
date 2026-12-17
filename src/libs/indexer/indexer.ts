import {
  type Activity,
  type ActivityCounts,
  type ActivitySample,
  createActivityMeter,
  denseSamples,
  mergeSamples,
  NO_COUNTS,
} from './activity';
import { timerSchedule } from './concurrency';
import { createCrawler, missedKey, parseStorageUse, storageKey, syncedKey } from './crawler';
import type { MissingUser } from './crawler.facts';
import {
  type BackfillResult,
  type Count,
  type Crawler,
  DEFAULT_CRAWLER_OPTIONS,
  type HydrateResult,
  type StorageUse,
  type StoreChange,
  type UsersOutcome,
} from './crawler.types';
import { asError, IndexerAbortedError, IndexerError, IndexerNotStartedError } from './indexer.errors';
import { heldElsewhere, LOCK_CHECK_INTERVAL_MS } from './indexerLock';
import { INDEX_FILE_VERSION } from './indexFile';
import { mainThread, watchMainThread } from './mainThread';
import { coalesced } from './notify';
import { createEventLog, type LogEntryOf } from './runtime.log';
import { createEnsured, createRequestQueue, type QueuedRequest, type Settled, type Task } from './runtime.queue';
import { createSavedIndexDriver, type FilesFound } from './runtime.saved';
import {
  canCrawl,
  committed,
  crawlEnded,
  filesLanded,
  fillAhead,
  fillEnded,
  intervalElapsed,
  led,
  loadEnded,
  loadWaitEnded,
  lockChecked,
  phaseOf,
  plan,
  rereadDue,
  type RunState,
  scopeSettled,
  scopeStopped,
  startRun,
  steppedDown,
  STOPPED,
  stopRun,
  type Work,
} from './runtime.state';
import {
  type ChangeListener,
  type Coordination,
  type CoordinationBody,
  type CoordinationMessage,
  type CrawlRequest,
  DEFAULT_RUNTIME_OPTIONS,
  type ErrorJson,
  INDEX_FILE_TIMEOUT_MS,
  type IndexerRuntime,
  type Progress,
  type Reader,
  type ReaderReport,
  type ReaderReportJson,
  type RuntimeDiagnostics,
  type RuntimeParams,
  type RuntimeStatus,
  type RuntimeStatusJson,
  SYNC_INTERVAL_MS,
  TAB_PROTOCOL,
} from './runtime.types';
import { byId, STORE_GENERATION } from './store.helpers';
import type { Visit } from './store.types';

const LOCK_PREFIX = 'reader:';
/** How long a finished `ensureUser` or `ensureLeaf` satisfies the same call again. */
const ENSURE_TTL_MS = 5 * 60 * 1000;
/** Least time between two backfills of one author's group, unless forced. */
const BACKFILL_MIN_INTERVAL_MS = 30 * 1000;
/** The reading tab tells the others its progress and activity at most once per this period, the last change always. */
const REPORT_MS = 1000;

/** Both changes in one, each scope and seed once. */
function mergeChanges(a: StoreChange, b: StoreChange): StoreChange {
  const merged: StoreChange = { scopes: byId(a.scopes, b.scopes), seeds: [...new Set([...a.seeds, ...b.seeds])] };
  const forgotten = byId(a.forgotten ?? [], b.forgotten ?? []);
  const written = [...(a.written ?? []), ...(b.written ?? [])];
  return {
    ...merged,
    ...(forgotten.length === 0 ? {} : { forgotten }),
    ...(written.length === 0 ? {} : { written }),
  };
}

/** The kinds of visit the runtime makes, each with its own limit (`RuntimeOptions.visitLimits`). */
export const USER_VISIT = 'user';
const LEAF_VISIT = 'leaf';

const userKey = (user: string) => JSON.stringify(['user', user]);
const leafKey = (author: string, group: string) => JSON.stringify(['leaf', author, group]);
const backfillKey = (author: string, group: string) => JSON.stringify(['backfill', author, group]);

/** Whether stored records lack files, and the homeservers that keep the missing ones from a fill. */
interface Bodies {
  pending: boolean;
  failing: readonly string[];
}

const NO_BODIES: Bodies = Object.freeze({ pending: false, failing: Object.freeze([]) });

/** What a scope sync could not read: homeservers that failed, users that resolved to none, all of it, or anything. */
export interface SyncMissed {
  failedHomeservers: readonly string[];
  unresolvedUsers: readonly string[];
  syncFailed: boolean;
  networkUnreachable: boolean;
}

/**
 * What the last scope sync missed, once a sync of some users read them: a homeserver one of them lives on that
 * answered now, and a user resolved now, are missed no longer. The rest stands until the next scope sync.
 */
export function missedAfterUsers(missed: SyncMissed, { homeservers, failedHomeservers }: UsersOutcome): SyncMissed {
  const answered = new Set([...homeservers.values()].filter((homeserver) => homeserver !== null));
  for (const failed of failedHomeservers) answered.delete(failed);
  const resolved = new Set([...homeservers].filter(([, homeserver]) => homeserver !== null).map(([user]) => user));
  return {
    ...missed,
    failedHomeservers: missed.failedHomeservers.filter((homeserver) => !answered.has(homeserver)),
    unresolvedUsers: missed.unresolvedUsers.filter((user) => !resolved.has(user)),
  };
}

const NOTHING_MISSED: SyncMissed = Object.freeze({
  failedHomeservers: [],
  unresolvedUsers: [],
  syncFailed: false,
  networkUnreachable: false,
});

const MISSING_REASONS: ReadonlySet<string> = new Set([
  'noPacket',
  'lookupFailed',
  'lookupRefused',
  'homeserverFailing',
  'notOnHomeserver',
]);

/** What a session keeps of who its syncs could not read, for the next one. */
interface StoredMissed {
  failedHomeservers: string[];
  unresolvedUsers: string[];
  missing: MissingUser[];
}

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');
const isTime = (value: unknown): value is number | null => value === null || typeof value === 'number';

function isMissingUser(value: unknown): value is MissingUser {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.user === 'string' &&
    typeof entry.reason === 'string' &&
    MISSING_REASONS.has(entry.reason) &&
    (entry.homeserver === null || typeof entry.homeserver === 'string') &&
    (entry.error === null || typeof entry.error === 'string') &&
    typeof entry.triedAt === 'number' &&
    isTime(entry.retryAt) &&
    (entry.previous === undefined || typeof entry.previous === 'string')
  );
}

/** The stored value, or `null` for one this build cannot read. */
function parseStoredMissed(value: string | null): StoredMissed | null {
  if (value === null) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const { failedHomeservers, unresolvedUsers, missing } = parsed as Record<string, unknown>;
    if (!isStrings(failedHomeservers) || !isStrings(unresolvedUsers)) return null;
    if (!Array.isArray(missing) || !missing.every(isMissingUser)) return null;
    return { failedHomeservers, unresolvedUsers, missing };
  } catch {
    return null;
  }
}

const messageOf = (error: Error | null): string | null => (error === null ? null : error.message);

/** The status as JSON carries it. */
export function statusJson({ lastError, savedIndex, ...rest }: RuntimeStatus): RuntimeStatusJson {
  return {
    ...rest,
    lastError: messageOf(lastError),
    ...(savedIndex === undefined ? {} : { savedIndex: { ...savedIndex, error: messageOf(savedIndex.error) } }),
  };
}

const clamped = ({ done, total }: Count): Count => ({ done: Math.min(done, total), total });

/** The people a sync reached past the seed's own step, the seed being `you` to whoever reads the count. */
const peopleReached = (steps: readonly Count[]) => steps.slice(1).reduce((sum, { total }) => sum + total, 0);

const errorJson = (error: Error | null): ErrorJson | null =>
  error === null ? null : { name: error.name, message: error.message };

function errorOf(json: ErrorJson | null): Error | null {
  if (json === null) return null;
  const error = new Error(json.message);
  error.name = json.name;
  return error;
}

function reportJson({ lastError, savedIndex, ...rest }: ReaderReport): ReaderReportJson {
  return {
    ...rest,
    lastError: errorJson(lastError),
    ...(savedIndex === undefined ? {} : { savedIndex: { ...savedIndex, error: errorJson(savedIndex.error) } }),
  };
}

function reportOf({ lastError, savedIndex, ...rest }: ReaderReportJson): ReaderReport {
  return {
    ...rest,
    lastError: errorOf(lastError),
    ...(savedIndex === undefined ? {} : { savedIndex: { ...savedIndex, error: errorOf(savedIndex.error) } }),
    // A tab from before the indexer lock says nothing of it.
    indexedElsewhere: rest.indexedElsewhere === true,
  };
}

/** What a report says once nobody reads: what was known stands, and no work runs. */
const atRest = (report: ReaderReport): ReaderReport => ({
  ...report,
  state: report.state === 'syncing' ? 'idle' : report.state,
  progress: { ...report.progress, stage: null, asked: false, again: false, share: null },
});

/** Stands in for the step of a crawling tab that settled a backfill without one. */
const NO_STEP: BackfillResult = Object.freeze({ tail: null, pages: 0, events: 0, files: 0 });

const done = (settled: Promise<Settled>): Promise<void> => settled.then(() => undefined);

/**
 * What the reading tab last told this one: what it knows, as JSON too so a report that changes nothing is seen as such,
 * and its activity since it started; `live` while it still reads, `epoch` its reading's.
 */
interface Heard {
  epoch: number;
  live: boolean;
  report: ReaderReport;
  json: string;
  samples: ActivitySample[];
  totals: ActivityCounts;
  since: number;
  open: number;
}

/** The later measured of two: a tab that crawled once keeps its own, which another tab's sync may have outdated. */
const newerUse = (a: StorageUse | null, b: StorageUse | null): StorageUse | null =>
  a === null ? b : b === null || a.at >= b.at ? a : b;

/**
 * The runtime: one `RunState` (`runtime.state.ts`) changed only through its transitions, and the effects they call for:
 * crawls, fills, the saved index (`runtime.saved.ts`), timers, the lock and the messages between tabs.
 */
export function createIndexerRuntime<D>(params: RuntimeParams<D>): IndexerRuntime {
  const { store, domain, now } = params;
  const schedule = params.schedule ?? timerSchedule;
  const coordination = params.coordination ?? null;
  // A tester's diagnostics then say how the page's main thread fared while the index ran.
  watchMainThread();
  const options = { ...DEFAULT_RUNTIME_OPTIONS, ...params.options };
  const checksLock = options.savedIndex && options.indexerLock;
  const log = createEventLog(now);
  const meter = createActivityMeter(now, () => scheduleReport());
  const crawler: Crawler = createCrawler({
    onEvent: log.add,
    onActivity: meter.add,
    onOpened: meter.opened,
    // Until this tab's first scope sync measures the store, the window starts where the store's meta says.
    storedUse: () => storedUse,
    transport: params.transport,
    store,
    domain,
    now,
    schedule,
    options: options.crawler,
    visitLimits: options.visitLimits,
    // A member whose runs wait in a saved pack is read on from it, not from their stream start.
    savedRunsOf: (user, history) => saved.pendingFor(user, history),
  });
  const crawlerOptions = { ...DEFAULT_CRAWLER_OPTIONS, ...options.crawler };
  const tab = Math.random().toString(36).slice(2);
  /** Users out of scope from now on: the crawl skips them from its next sync, and nobody calls them missing at once. */
  let excluded: ReadonlySet<string> = new Set(crawlerOptions.excluded);

  let state: RunState = STOPPED;
  /** The coordination this run uses: none in visitor mode, which crawls on demand in every tab. */
  let shared: Coordination | null = null;
  /** Aborted by a stop: every crawl and saved index call of the run. */
  let controller = new AbortController();
  /** The work running, which a step down lets end before it hands the lock on. */
  const inFlight = new Set<Promise<void>>();
  /** The load running, so that a timer or an outcome of an earlier one changes nothing. */
  let currentLoad: object | null = null;
  let stopFill: AbortController | null = null;
  let cancelTimer: (() => void) | null = null;
  /** The next check of the indexer lock, while this tab reads. */
  let cancelCheck: (() => void) | null = null;
  /** Scope syncs asked while another writer keeps the files: each settles once the next load of them ends. */
  let rereadWaiters: Task[] = [];
  let releaseLock: (() => void) | null = null;
  /** The lock a step down still holds while what runs ends: a tab that reads again before then keeps it. */
  let handingOver: { release: () => void } | null = null;
  /** Aborts the running scope sync alone, as a hold does: a request someone waits for runs on. */
  let stopScope: AbortController | null = null;
  /** What the reading tab last told this one, kept once it stops reading; `null` once this tab leads. */
  let heard: Heard | null = null;
  /** The epoch of this tab's reading, the last it started: higher than any it heard of before. */
  let epoch = 0;
  /** The other tabs that said they wait for the lock and did not say they stopped. */
  const waitingTabs = new Set<string>();
  /** A tab of a newer protocol opened: this runtime stopped for good. */
  let outdated = false;
  let cancelReport: (() => void) | null = null;
  /** The newest second of activity this tab told the others of. */
  let reportedUpTo = Number.NEGATIVE_INFINITY;
  let unsubscribe: (() => void) | null = null;
  // What the status reports beside the state.
  let lastError: Error | null = null;
  let firstSyncPending = false;
  let asOf: number | null = null;
  /** What the storage limit keeps as the store's meta or the reading tab last said, for a tab that has not measured it. */
  let storedUse: StorageUse | null = null;
  /** The homeservers whose files the last fill could not get. */
  let fillFailing: string[] = [];
  /** What the last scope sync could not read, this tab's or the one it took on as it started to read. */
  let syncMissed: SyncMissed = NOTHING_MISSED;
  /** Whether the running scope sync was asked for. */
  let scopeAsked = false;
  /** A scope sync of the store ended before this run, as its meta says. */
  let syncedBefore: boolean | null = null;
  /** The last scope sync and fills the log closed, this tab's or the ones it took on as it started to read. */
  let lastSync: LogEntryOf<'sync.ended'> | null = null;
  let lastFill: LogEntryOf<'fill.ended'> | null = null;
  log.subscribe((entry) => {
    if (entry.kind === 'sync.ended') lastSync = entry;
    if (entry.kind === 'fill.ended') lastFill = entry;
  });
  /** The fills since the last one logged: they come in bursts beside a scope sync, and log as one once all end. */
  let fills = {
    fetched: 0,
    remaining: 0,
    failed: 0,
    startedAt: null as number | null,
    absent: new Map<string, [number, number]>(),
  };
  const requests = createRequestQueue(tab);
  const waitingFor = new Set<string>();
  const ensured = createEnsured<void>(now);
  const backfills = createEnsured<BackfillResult>(now);
  /** Visits asked for in this turn, committed together, and the time of the last one. */
  let asked: Visit[] = [];
  let visiting: Promise<void> | null = null;
  let lastVisitAt = 0;
  const changeListeners = new Set<ChangeListener>();
  const statusListeners = new Set<(status: RuntimeStatus) => void>();

  const saved = createSavedIndexDriver({
    store,
    domain,
    crawler,
    indexFiles: params.transport.indexFiles,
    now,
    schedule,
    hops: crawlerOptions.hops,
    windowDays: crawlerOptions.windowDays,
    options,
    announce,
    membersFromHot: () => state.reading,
    heard: () => {
      flushNow();
      return takenIn;
    },
    log: log.add,
    onFiles: (found) => {
      landed(found);
      pump();
      emitStatus();
    },
    onSaved: () => emitStatus(),
    onLeaves: params.onSavedLeaves,
  });

  /** Runs `work` as part of what a step down waits for. */
  function track(work: Promise<void>): void {
    inFlight.add(work);
    void work.then(() => inFlight.delete(work));
  }

  /** What runs now, with the saved index's delta, pack and save work, settled once all of it is; `null` when none. */
  function busy(): Promise<void> | null {
    const work = [...inFlight, saved.busy(), crawler.currentWrite()].filter(
      (running): running is Promise<void> => running !== null,
    );
    return work.length === 0 ? null : Promise.all(work).then(() => undefined);
  }

  /** What this tab knows of the files its stored records lack: a fill runs or is due, or the last one left some. */
  const ownBodies = (): Bodies =>
    !state.started ? NO_BODIES : { pending: fillAhead(state), failing: [...fillFailing] };

  /** Who reads: this tab, another tab that told this one so, or none, while the lock passes or nobody may read. */
  const reader = (): Reader => (state.leading ? 'this' : shared !== null && heard?.live === true ? 'tab' : 'none');

  function ownProgress(): Progress {
    const { traversing, again, steps, reach, share, files } = crawler.progress();
    const stage = state.scope ? (traversing ? 'users' : 'window') : state.fill ? 'files' : null;
    return {
      stage,
      asked: state.scope && scopeAsked,
      again: state.scope && again,
      steps: steps.map((step) => ({ ...step, ...clamped(step) })),
      reach,
      share: state.scope ? share : null,
      files: clamped(files),
    };
  }

  /** What this tab's own run knows: the report it sends while it reads. */
  function ownReport(): ReaderReport {
    const { pending, failing } = ownBodies();
    return {
      state: phaseOf(state, lastError !== null),
      progress: ownProgress(),
      networkUnreachable: syncMissed.networkUnreachable,
      missing: crawler.missing(),
      homeservers: crawler.homeservers(),
      lastSyncAt: state.lastSyncAt,
      lastSync,
      lastFill,
      lastError,
      stats: crawler.stats(),
      firstSyncPending,
      syncedBefore,
      bodiesPending: pending,
      bodiesFailing: [...failing],
      failedHomeservers: [...syncMissed.failedHomeservers],
      unresolvedUsers: [...syncMissed.unresolvedUsers],
      syncFailed: syncMissed.syncFailed,
      asOf,
      storage: crawlerOptions.storageLimitBytes === null ? null : newerUse(crawler.storageUse(), storedUse),
      ...(options.savedIndex ? { savedIndex: saved.status() } : {}),
      indexedElsewhere: state.reading,
    };
  }

  /**
   * The one record every surface of this tab shows: this tab's own while it reads, the reading tab's while one reads
   * for it, and else the last one known, heard or its own, with no work running.
   */
  function report(): ReaderReport {
    if (state.leading || heard === null) return ownReport();
    return heard.live ? heard.report : atRest(heard.report);
  }

  /** Who the last scope sync could not read, less who is excluded now: someone out of scope is missing nothing. */
  const missingNow = (): MissingUser[] => report().missing.filter(({ user }) => !excluded.has(user));

  /**
   * The status as of the last event that changed it, made once per change: every change of what it reports emits, and
   * a read between two changes takes the record kept, whatever asks how often.
   */
  let kept: RuntimeStatus | null = null;
  const status = (): RuntimeStatus => {
    kept ??= Object.freeze(statusNow());
    return kept;
  };
  const statusNow = (): RuntimeStatus => {
    const { missing: _missing, homeservers: _homeservers, ...known } = report();
    const missing = missingNow();
    return {
      ...known,
      unresolvedUsers: known.unresolvedUsers.filter((user) => !excluded.has(user)),
      state: state.started ? known.state : 'stopped',
      seed: state.seed,
      reader: reader(),
      paused: state.paused,
      held: state.held,
      outdated,
      missingUsers: missing.length,
      seedMissing: missing.find(({ user }) => user === state.seed) ?? null,
      windowDays: crawlerOptions.windowDays,
    };
  };

  function emitStatus() {
    kept = null;
    const snapshot = status();
    for (const listener of statusListeners) listener(snapshot);
    scheduleReport();
  }
  crawler.subscribe(emitStatus);

  /** Tells the other tabs, within `REPORT_MS`, what this tab knows now and its activity since the last report. */
  function scheduleReport() {
    if (cancelReport !== null || shared === null || !state.leading) return;
    cancelReport = schedule(() => {
      cancelReport = null;
      tell(false);
    }, REPORT_MS);
  }

  /**
   * Sends this tab's report, with the seconds since the last one the others have whole, or every second kept when
   * `whole`, for a tab that just joined or as this tab starts to read; a step down says this tab no longer reads.
   */
  function tell(whole: boolean) {
    const { seed } = state;
    if (shared === null || seed === null) return;
    const samples = meter.since(whole ? Number.NEGATIVE_INFINITY : reportedUpTo);
    reportedUpTo = meter.closedUpTo();
    post({
      type: 'reading',
      seed,
      epoch,
      reading: state.leading,
      report: reportJson(ownReport()),
      samples,
      totals: meter.totals(),
      since: meter.startedAt,
      open: meter.open(),
    });
  }

  /** Posts to the other tabs, with this build's protocol. */
  function post(body: CoordinationBody) {
    shared?.post({ ...body, protocol: TAB_PROTOCOL } as CoordinationMessage);
  }

  /** Tells the other tabs whether this one waits for the lock to read. */
  function sayWaiting() {
    const { seed } = state;
    if (shared === null || seed === null) return;
    const waiting = state.started && !state.paused && !state.leading && waitingFor.size > 0;
    post({ type: 'waiting', seed, tab, waiting });
  }

  /** Settles once the listeners took in the change delivered last, as each says by what it returns. */
  let takenIn: Promise<void> = Promise.resolve();

  /** Listeners hear the changes at most once per `NOTIFY_MS`, merged. */
  const changeOut = coalesced<StoreChange>(
    (change) => {
      const takes = [...changeListeners].map((listener) => listener(change));
      takenIn = Promise.allSettled(takes).then(() => undefined);
    },
    { schedule, fold: mergeChanges },
  );

  /** Reports the changes now, so that a status saying a fill ended follows every change it made. */
  const flushNow = () => changeOut.flush();

  function noteChange(change: StoreChange) {
    // A forgotten scope loads again on the next ensure, in every tab.
    for (const { author, group } of change.forgotten ?? []) {
      ensured.delete(domain.groups.some(({ id }) => id === group) ? userKey(author) : leafKey(author, group));
    }
    changeOut.tell(change);
  }

  /**
   * Every commit's change, a crawl's or the saved files', with whether it stored records without the files they need:
   * then a fill is due, and starts now beside what runs rather than when it ends.
   */
  function announce(change: StoreChange, filesLeft: boolean) {
    noteChange(change);
    post({ type: 'changed', change });
    if (!filesLeft) return;
    state = committed(state);
    if (canCrawl(state) && start(['fill'])) emitStatus();
  }

  function noteAsOf(at: number) {
    asOf = asOf === null ? at : Math.max(asOf, at);
  }

  function landed(found: FilesFound) {
    state = filesLanded(state, found);
    if (found.writtenAt !== null) noteAsOf(found.writtenAt);
  }

  crawler.onCommit((change, filesLeft) => {
    saved.touch();
    announce(change, filesLeft);
  });

  function scheduleSync(delay: number) {
    cancelTimer?.();
    cancelTimer = null;
    if (!canCrawl(state) || state.seed === null || state.reading) return;
    cancelTimer = schedule(() => {
      cancelTimer = null;
      state = intervalElapsed(state);
      pump();
    }, delay);
  }

  async function crawl(request: QueuedRequest, signal: AbortSignal): Promise<Settled> {
    switch (request.kind) {
      case 'users': {
        const outcome = await crawler.syncUsers(request.users, signal, request.force === true);
        syncMissed = missedAfterUsers(syncMissed, outcome);
        keepMissed();
        return;
      }
      case 'leaf':
        await crawler.syncLeaf(request.leaf, signal);
        return;
      case 'backfill':
        return crawler.backfill(request.author, request.group, request.pages, signal, request.priority);
    }
  }

  /** Runs the request, or the leaves batched with it as one crawl, each settled with its own outcome. Never rejects. */
  async function execute(tasks: Task<QueuedRequest>[], signal: AbortSignal): Promise<void> {
    const leaves = tasks.flatMap(({ request }) => (request.kind === 'leaf' ? [request.leaf] : []));
    try {
      const [{ request }] = tasks;
      if (request.kind !== 'leaf') {
        tasks[0].resolve(await crawl(request, signal));
        return;
      }
      const { errors } = await crawler.syncLeaves(leaves, signal, request.priority);
      tasks.forEach((task, i) => {
        const error = errors[i];
        if (error === null) task.resolve();
        else task.reject(error);
      });
    } catch (error) {
      if (!signal.aborted) lastError = asError(error);
      for (const task of tasks) task.reject(error);
    }
  }

  /**
   * Never rejects. A stopped sync settles its waiters with the abort; what it committed stays valid, and nothing else
   * of it reaches the run started since.
   */
  async function syncScope(seed: string): Promise<void> {
    const waiters = requests.takeScopeWaiters();
    const run = controller;
    const stopper = new AbortController();
    stopScope = stopper;
    const stopWithRun = () => stopper.abort(run.signal.reason);
    run.signal.addEventListener('abort', stopWithRun, { once: true });
    const { signal } = stopper;
    const startedAt = now();
    scopeAsked = waiters.length > 0;
    log.add({ kind: 'sync.started', asked: scopeAsked });
    const logEnd = (ok: boolean, reached: number, error?: unknown) => {
      const stats = crawler.stats();
      log.add({
        kind: 'sync.ended',
        ok,
        people: reached,
        homeservers: stats.homeserversSeen,
        failedHomeservers: stats.homeserversFailed,
        unresolvedUsers: syncMissed.unresolvedUsers.length,
        requests: stats.lookups + stats.streamRequests + stats.bodyRequests,
        durationMs: now() - startedAt,
        ...(error === undefined ? {} : { error: asError(error).message }),
      });
    };
    let missed: SyncMissed;
    let people = 0;
    let at = 0;
    try {
      const result = await crawler.syncScope(seed, signal);
      const { failedHomeservers, unresolvedUsers, networkUnreachable } = result;
      at = result.endedAt;
      // The members hold the seed, who is not one of the people reached.
      people = result.members.size - 1;
      missed = { failedHomeservers, unresolvedUsers, syncFailed: false, networkUnreachable };
    } catch (error) {
      run.signal.removeEventListener('abort', stopWithRun);
      if (stopScope === stopper) stopScope = null;
      if (run !== controller) {
        for (const task of waiters) task.reject(error);
        return;
      }
      state = signal.aborted ? scopeStopped(state) : scopeSettled(state, null);
      if (!signal.aborted) {
        lastError = asError(error);
        firstSyncPending = false;
        syncMissed = { ...syncMissed, syncFailed: true };
        logEnd(false, peopleReached(crawler.progress().steps), error);
      }
      // Stopped as this tab hands the lock on (`yieldLock`): its waiters wait for the next reader's sync, which goes on
      // from it. Stopped by a hold or a stop: they settle with the abort, and a hold's sync runs again once released.
      const handedOn = signal.aborted && state.started && state.paused && !state.held;
      for (const task of waiters) {
        if (handedOn) requests.enqueue(task);
        else task.reject(signal.aborted ? new IndexerAbortedError() : error);
      }
      // A failed sync keeps the interval too.
      scheduleSync(SYNC_INTERVAL_MS);
      return;
    }
    if (run !== controller) {
      for (const task of waiters) task.reject(new IndexerAbortedError());
      return;
    }
    run.signal.removeEventListener('abort', stopWithRun);
    if (stopScope === stopper) stopScope = null;
    state = scopeSettled(state, at);
    lastError = null;
    firstSyncPending = false;
    syncMissed = missed;
    keepMissed();
    logEnd(true, people);
    noteAsOf(at);
    for (const task of waiters) task.resolve();
    scheduleSync(SYNC_INTERVAL_MS);
    saved.save(false, null, true);
  }

  /**
   * Fetches the files the store lists. Its requests queue behind a scope sync's and a request someone waits for, and
   * it commits the files as they arrive, one commit at a time, so it never aborts a request; only a stop or a step
   * down aborts it.
   */
  async function fill(): Promise<void> {
    const run = controller;
    const stopper = new AbortController();
    stopFill = stopper;
    let aborted = false;
    let fetched = 0;
    const startedAt = now();
    try {
      const result = await crawler.hydrate(stopper.signal);
      fillFailing = result.failedHomeservers;
      fetched = result.fetched;
      noteFill(result, startedAt);
    } catch (error) {
      if (stopper.signal.aborted) aborted = true;
      else lastError = asError(error);
    }
    if (run !== controller) return;
    stopFill = null;
    state = fillEnded(state, aborted);
    // A view rebuilt on the status that says the fill ended then holds every file it brought.
    if (fetched > 0) flushNow();
    pump();
    restIfPaused();
    logFills();
    emitStatus();
  }

  function noteFill(result: HydrateResult, startedAt: number) {
    fills.startedAt ??= startedAt;
    fills.fetched += result.fetched;
    fills.remaining = result.remaining;
    fills.failed = result.failedHomeservers.length;
    for (const { homeserver, missing, mismatched } of result.absent) {
      const [m, x] = fills.absent.get(homeserver) ?? [0, 0];
      fills.absent.set(homeserver, [m + missing, x + mismatched]);
    }
  }

  /** Logs the fills since the last logged, once neither a fill nor a scope sync runs or is due. */
  function logFills() {
    const { startedAt } = fills;
    if (startedAt === null || state.scope || fillAhead(state)) return;
    const worth = fills.fetched > 0 || fills.remaining > 0 || fills.absent.size > 0;
    if (worth) {
      for (const [homeserver, [missing, mismatched]] of fills.absent) {
        if (missing > 0) log.add({ kind: 'file.missing', homeserver, files: missing });
        if (mismatched > 0) log.add({ kind: 'file.mismatch', homeserver, files: mismatched });
      }
      log.add({
        kind: 'fill.ended',
        fetched: fills.fetched,
        remaining: fills.remaining,
        failedHomeservers: fills.failed,
        durationMs: now() - startedAt,
      });
    }
    fills = { fetched: 0, remaining: 0, failed: 0, startedAt: null, absent: new Map() };
  }

  /**
   * Reads the saved index's `hot` beside the crawls, which wait for it until it is applied, or until `loadWaitMs` passes
   * with its read unanswered: a healthy folder answers well within it, so a new device's first page comes from the files
   * without a crawl, and a folder that hangs or fails holds nothing up past it. Once its bytes are here only this
   * device's own work is left, which a crawl beside it would only slow, and whose commit every crawl's would queue
   * behind. A load that lands after a crawl merges with it, as do the deltas and packs the driver applies after it.
   */
  async function load(): Promise<void> {
    const mine = {};
    currentLoad = mine;
    let cancelWait: (() => void) | null = null;
    const read = saved.load(() => {
      cancelWait?.();
      cancelWait = null;
    });
    cancelWait = !state.awaitLoad
      ? null
      : schedule(() => {
          if (currentLoad !== mine || !state.awaitLoad) return;
          state = loadWaitEnded(state);
          pump();
          emitStatus();
        }, options.loadWaitMs);
    const found = await read;
    cancelWait?.();
    if (currentLoad !== mine || found === null) return;
    currentLoad = null;
    landed(found);
    // A new device's first screen comes from these files: its view is built now, not a debounce period later.
    if (found.changed) flushNow();
    state = loadEnded(state, found.changed);
    settleReread();
    pump();
    emitStatus();
  }

  /**
   * A load ended: while another writer keeps the files they are this run's sync. Once its deltas and packs landed too,
   * the first one ends the first sync, and every scope sync asked since settles: that writer's `hot` may hold nothing
   * yet, its circle in its delta, and Home builds again only as the first sync ends.
   */
  function settleReread() {
    if (!state.reading || !state.loaded || state.load) return;
    const run = controller;
    const { seed } = state;
    void (saved.busy() ?? Promise.resolve()).then(async () => {
      if (run !== controller || !state.reading || state.load || seed === null) return;
      // The files set the members, as a scope sync does: what they no longer name goes, as at a sync's end.
      await crawler.evictUnserved(seed).catch((error: unknown) => {
        lastError = asError(error);
      });
      if (run !== controller || !state.reading) return;
      const waiters = rereadWaiters;
      rereadWaiters = [];
      for (const task of waiters) task.resolve();
      // The files stand for the sync: what the last crawl could not read, before the other writer took over, is
      // no longer missing.
      if (saved.status().error === null && (lastError !== null || hasMissed())) {
        lastError = null;
        syncMissed = NOTHING_MISSED;
        crawler.adoptMissing([]);
        keepMissed();
      }
      firstSyncPending = false;
      emitStatus();
    });
  }

  const hasMissed = (): boolean =>
    syncMissed.syncFailed ||
    syncMissed.networkUnreachable ||
    syncMissed.failedHomeservers.length > 0 ||
    syncMissed.unresolvedUsers.length > 0 ||
    crawler.missing().length > 0;

  /**
   * Checks who holds the indexer lock, then again every `LOCK_CHECK_INTERVAL_MS` while this tab reads. Held by another
   * indexer, this run reads that indexer's files again at each check and runs no scope sync; free, it indexes as
   * before, at once if it read the files until now. A check that fails changes nothing: the first one leaves the run
   * indexing.
   */
  function checkLock() {
    cancelCheck?.();
    cancelCheck = null;
    const { seed } = state;
    if (!checksLock || !state.started || !state.leading || seed === null) return;
    const run = controller;
    const files = crawler.indexFilesOf(seed, params.transport.indexFiles, INDEX_FILE_TIMEOUT_MS, run.signal);
    void heldElsewhere(files)
      .catch(() => state.reading)
      .then((held) => {
        if (run !== controller || !state.leading || state.seed !== seed) return;
        const was = state.reading;
        state = lockChecked(state, held);
        if (held) {
          cancelTimer?.();
          cancelTimer = null;
          if (was) state = rereadDue(state);
          // No scope sync retries the files a fill could not get: each check does.
          if (fillFailing.length > 0) state = committed(state);
          takeRereadWaiters();
        } else if (was) {
          // Asked of a sync while the files stood for one: the sync that runs now settles them.
          for (const task of rereadWaiters) requests.enqueue(task);
          rereadWaiters = [];
        }
        if (held !== was) log.add({ kind: 'indexer', elsewhere: held });
        settleReread();
        pump();
        emitStatus();
        cancelCheck = schedule(checkLock, LOCK_CHECK_INTERVAL_MS);
      });
  }

  /** Scope syncs asked of a run that reads another writer's files wait for its next load instead, which they ask. */
  function takeRereadWaiters() {
    if (!state.reading) return;
    const asked = requests.takeScopeWaiters();
    if (asked.length === 0) return;
    rereadWaiters.push(...asked);
    state = rereadDue(state);
  }

  /** Starts what the state says may start now, of `only`; whether anything did. */
  function start(only?: readonly Work[]): boolean {
    const next = plan(state, requests.waiting(), only);
    state = next.state;
    const { seed } = state;
    const run = controller;
    for (const work of next.starts) {
      if (work === 'load' && seed !== null) track(load());
      if (work === 'request') {
        const tasks = requests.takeNext();
        if (tasks !== null) track(execute(tasks, run.signal).then(() => ended('request', run)));
      }
      if (work === 'scope' && seed !== null) track(syncScope(seed).then(() => ended('scope', run)));
      if (work === 'fill') track(fill());
    }
    return next.starts.length > 0;
  }

  /**
   * Starts what comes after a crawl before telling anyone it ended, so no status falls between the two. A crawl of a
   * run stopped since changes nothing.
   */
  function ended(work: 'request' | 'scope', run: AbortController) {
    if (run !== controller) return;
    state = crawlEnded(state, work, fillFailing.length > 0);
    pump();
    restIfPaused();
    logFills();
    emitStatus();
  }

  /** Starts whatever may start, every waiting request included, and tells the status when anything did. */
  function pump() {
    takeRereadWaiters();
    let any = false;
    while (start()) any = true;
    if (any) emitStatus();
  }

  function forward(task: Task) {
    const { seed } = state;
    if (shared === null || seed === null) return;
    post({ type: 'request', seed, id: requests.sent(task), request: task.request });
  }

  function remoteTask(id: string, request: CrawlRequest): Task {
    return {
      request,
      resolve: (settled) =>
        post({ type: 'settled', id, error: null, ...(settled === undefined ? {} : { backfill: settled }) }),
      // An abort means this tab stopped; the asking tab asks the next crawling tab instead.
      reject: (error) => {
        if (!(error instanceof IndexerAbortedError)) post({ type: 'settled', id, error: asError(error).message });
      },
      remote: true,
    };
  }

  /**
   * Takes in what the tab that read before this one knew: whatever of it is newer than this tab's own, and, as this tab
   * starts to read (`whole`), all of what it knew of its last scope sync, its counters and who it could not read, which
   * stand as this tab's until its next scope sync ends. That tab read after this one last did, so what it knew is the
   * later word; a report it sends after this tab started to read, as its last work ends, adds what is newer.
   */
  function adopt(before: ReaderReport, whole: boolean) {
    saved.adoptSavedAt(before.savedIndex?.lastSavedAt ?? null);
    crawler.adoptHomeservers(before.homeservers);
    if (before.lastFill !== null && (lastFill === null || before.lastFill.at > lastFill.at)) lastFill = before.lastFill;
    if (before.lastSync !== null && (lastSync === null || before.lastSync.at > lastSync.at)) lastSync = before.lastSync;
    if (before.asOf !== null) noteAsOf(before.asOf);
    storedUse = newerUse(storedUse, before.storage);
    if (!whole) return;
    syncMissed = {
      failedHomeservers: [...before.failedHomeservers],
      unresolvedUsers: [...before.unresolvedUsers],
      syncFailed: before.syncFailed,
      networkUnreachable: before.networkUnreachable,
    };
    crawler.adoptMissing(before.missing);
    crawler.adoptStats(before.stats);
    fillFailing = [...before.bodiesFailing];
    firstSyncPending = firstSyncPending && before.firstSyncPending;
    if (before.lastError !== null) lastError = before.lastError;
  }

  function lead() {
    const before = heard?.report ?? null;
    epoch = Math.max(now(), epoch + 1, (heard?.epoch ?? 0) + 1);
    heard = null;
    if (before !== null) adopt(before, true);
    const next = led(state, now(), SYNC_INTERVAL_MS, before?.lastSyncAt ?? null);
    // Every lead checks the lock before any scope sync: another writer may have taken it while this tab did not lead.
    state = checksLock && next.state.seed !== null ? { ...next.state, checking: true } : next.state;
    sayWaiting();
    if (state.seed !== null) log.add({ kind: 'leader', leading: true });
    const { seed } = state;
    if (shared !== null && seed !== null) {
      post({ type: 'leader', seed });
      for (const task of requests.takeSent()) requests.enqueue(task);
    }
    if (next.waitMs !== null && !state.reading) scheduleSync(next.waitMs);
    // Checked on every lead, as when the tab is shown again: a writer that stopped meanwhile is noticed at once.
    checkLock();
    pump();
    // The others hear it whole at once: nobody waits a report period to learn who reads now.
    cancelReport?.();
    cancelReport = null;
    tell(true);
    emitStatus();
  }

  function seekLead() {
    const { seed } = state;
    if (!state.started || state.paused || state.leading) return;
    if (shared === null || seed === null) {
      lead();
      return;
    }
    // Still held from a step down whose work runs on: this tab reads again at once, never waiting for itself.
    if (handingOver !== null) {
      releaseLock = handingOver.release;
      handingOver = null;
      lead();
      return;
    }
    const name = `${LOCK_PREFIX}${seed}`;
    const asked = waitingFor.has(name);
    waitingFor.add(name);
    // A reader in the background hands the lock on as soon as it hears this.
    sayWaiting();
    if (asked) return;
    shared
      .runExclusive(name, () => {
        waitingFor.delete(name);
        if (!state.started || state.paused || state.leading || state.seed !== seed) {
          // Granted too late: pass the lock on, and ask for the right one when the seed changed.
          seekLead();
          return Promise.resolve();
        }
        return new Promise<void>((release) => {
          releaseLock = release;
          lead();
        });
      })
      .catch((error: unknown) => {
        waitingFor.delete(name);
        lastError = asError(error);
        emitStatus();
      });
  }

  /**
   * Stops crawling here, once no scope sync runs (a pause waits for it, a hold or a stop aborts it): the fill stops, a
   * request someone waits for runs on, and the lock goes once it and the saved index's work end, so another tab takes
   * over within a request's time. A stop lets it go at once and its owner closes the store, so no commit of the stopped
   * run starts after; one already started checks inside it what it was made on, as every commit does, so a tab that
   * reads meanwhile loses nothing to it.
   */
  function stepDown(stopping = false) {
    if (stopping && handingOver !== null) {
      const { release } = handingOver;
      handingOver = null;
      release();
    }
    if (!state.leading) return;
    state = steppedDown(state);
    if (state.seed !== null) log.add({ kind: 'leader', leading: false });
    cancelTimer?.();
    cancelTimer = null;
    cancelCheck?.();
    cancelCheck = null;
    cancelReport?.();
    cancelReport = null;
    tell(false);
    requests.dropRemote();
    if (shared !== null && state.started) {
      for (const task of requests.takeOwn()) forward(task);
      // Syncs asked while this tab read the files: the next reading tab answers them; another tab asks it again.
      const waiting = rereadWaiters;
      rereadWaiters = [];
      for (const task of waiting) if (!task.remote) forward(task);
    }
    // Only the crawling tab fetches; the next one fills what this one left, and says so.
    stopFill?.abort();
    const release = releaseLock;
    releaseLock = null;
    if (release === null) return;
    const settled = stopping ? null : busy();
    if (settled === null) {
      release();
      return;
    }
    const handOff = { release };
    handingOver = handOff;
    void settled.then(() => {
      if (handingOver !== handOff) return;
      handingOver = null;
      // What the work that ran on changed, as a save, reaches the others and the next reader before the lock goes.
      tell(false);
      release();
    });
  }

  /**
   * A reader in the background whom another tab waits for hands the lock on now: its scope sync stops, and the next
   * reader goes on from what it brought current.
   */
  function yieldLock() {
    if (!state.leading || !state.paused || waitingTabs.size === 0) return;
    stopScope?.abort();
    stopFill?.abort();
    if (!state.scope) stepDown();
  }

  /** A reader in the background steps down once the sync it ran and that sync's fill are over. */
  function restIfPaused() {
    if (state.leading && state.paused && !state.scope && !state.fill) stepDown();
  }

  /** What the reading tab says: what it knows, and what it did since its last report; whether it still reads. */
  function hear(message: Extract<CoordinationMessage, { type: 'reading' }>) {
    // A reader before this one, as its last work ends: what it adds that is newer, this tab takes in.
    if (state.leading) {
      if (message.epoch < epoch) adopt(reportOf(message.report), false);
      return;
    }
    const before = heard;
    // A report of a reader before the one heard last, late: the later one stands.
    if (before !== null && message.epoch < before.epoch) return;
    const json = JSON.stringify(message.report);
    const report = before !== null && before.json === json ? before.report : reportOf(message.report);
    // A tab that no longer reads keeps what it knew, but no activity; one reading after it counts its own seconds,
    // never added to another's.
    const same = before?.live === true && before.epoch === message.epoch;
    const samples = message.reading ? mergeSamples(same ? before.samples : [], message.samples, now()) : [];
    heard = {
      epoch: message.epoch,
      live: message.reading,
      report,
      json,
      samples,
      totals: message.totals,
      since: message.since,
      open: message.reading ? message.open : 0,
    };
    if (report.asOf !== null) noteAsOf(report.asOf);
    storedUse = newerUse(storedUse, report.storage);
    // Activity alone changes no status.
    if (before !== null && before.live === heard.live && before.json === json) return;
    // A view rebuilt on the status that says the files landed holds them.
    const filesChanged =
      before === null ||
      before.report.bodiesPending !== report.bodiesPending ||
      before.report.bodiesFailing.join() !== report.bodiesFailing.join();
    if (filesChanged) flushNow();
    emitStatus();
  }

  /** A tab of a newer build opened: this one stops, rather than read beside it, and asks for a reload. */
  function outdate() {
    outdated = true;
    log.add({ kind: 'outdated' });
    stop();
  }

  function onMessage(message: CoordinationMessage) {
    const { seed } = state;
    if (!state.started || seed === null) return;
    if (message.protocol > TAB_PROTOCOL) {
      outdate();
      return;
    }
    // An older build's tab stops once it hears this one.
    if (message.protocol !== TAB_PROTOCOL) return;
    switch (message.type) {
      case 'changed':
        noteChange(message.change);
        return;
      case 'hello':
        if (message.seed !== seed) return;
        if (state.leading) tell(true);
        else if (waitingFor.size > 0) sayWaiting();
        return;
      case 'waiting':
        if (message.seed !== seed) return;
        if (message.waiting) waitingTabs.add(message.tab);
        else waitingTabs.delete(message.tab);
        yieldLock();
        return;
      case 'reading':
        if (message.seed === seed) hear(message);
        return;
      case 'leader':
        if (message.seed !== seed) return;
        for (const [id, task] of requests.sentTasks()) post({ type: 'request', seed, id, request: task.request });
        // The new reader learns who waits, should it go to the background.
        if (waitingFor.size > 0) sayWaiting();
        return;
      case 'request':
        if (!state.leading || message.seed !== seed) return;
        requests.enqueue(remoteTask(message.id, message.request));
        pump();
        return;
      case 'settled': {
        const task = requests.answered(message.id);
        if (task === undefined) return;
        if (message.error === null) task.resolve(message.backfill);
        else task.reject(new IndexerError(message.error));
        return;
      }
    }
  }

  function submit(request: CrawlRequest): Promise<Settled> {
    if (!state.started) return Promise.reject(new IndexerNotStartedError());
    return new Promise<Settled>((resolve, reject) => {
      const task: Task = { request, resolve, reject, remote: false };
      if (shared === null || state.leading) {
        requests.enqueue(task);
        // A leaf waits one microtask, so the leaves asked in the same turn run as one batch.
        if (request.kind === 'leaf') queueMicrotask(pump);
        else pump();
      } else {
        forward(task);
      }
    });
  }

  /** Keeps who the syncs could not read for the next session, which says so until its own first sync ends. */
  function keepMissed(): void {
    const { seed } = state;
    if (seed === null) return;
    const value: StoredMissed = {
      failedHomeservers: [...syncMissed.failedHomeservers],
      unresolvedUsers: [...syncMissed.unresolvedUsers],
      missing: crawler.missing(),
    };
    void store.writeMeta?.(missedKey(seed), JSON.stringify(value)).catch(() => undefined);
  }

  /**
   * Who the last session's syncs could not read stands as this one's until its first sync ends, as the time of its
   * last sync does: a session starts quietly, so what it shows must be what that sync left. Never rejects.
   */
  function readStoredMissed(seed: string): void {
    const run = controller;
    void store
      .readMeta?.(missedKey(seed))
      .then((value) => {
        const stored = parseStoredMissed(value);
        // A sync of this session that ended, or the reader before this tab, is the later word.
        if (controller !== run || stored === null || !firstSyncPending || syncMissed !== NOTHING_MISSED) return;
        syncMissed = {
          ...syncMissed,
          failedHomeservers: stored.failedHomeservers,
          unresolvedUsers: stored.unresolvedUsers,
        };
        crawler.adoptMissing(stored.missing);
        emitStatus();
      })
      .catch(() => undefined);
  }

  /** Never rejects: a store without meta, or a value it cannot read, leaves the time unknown and no sync before. */
  function readStoredAsOf(seed: string): void {
    const run = controller;
    const read = store.readMeta?.(syncedKey(seed)) ?? Promise.resolve(null);
    void read
      .catch(() => null)
      .then((value) => {
        if (controller !== run) return;
        syncedBefore = value !== null && /^\d+$/.test(value);
        if (syncedBefore) noteAsOf(Number(value));
        emitStatus();
      });
  }

  /** What the storage limit keeps, as the crawling tab left it in the store's meta. Never rejects. */
  function readStoredUse(seed: string): void {
    const limit = crawlerOptions.storageLimitBytes;
    const run = controller;
    if (limit === null) return;
    void store
      .readMeta?.(storageKey(seed))
      .then((value) => {
        if (controller !== run) return;
        storedUse = parseStorageUse(value, limit);
        emitStatus();
      })
      .catch(() => undefined);
  }

  /**
   * Stores the visit, asked for now: its commit is issued before the crawl it asks for commits anything. The visits
   * asked for in one turn commit together. Any tab commits its own: the visits are the store's, shared by every tab.
   */
  function visit(author: string, group: string | null, paths: readonly string[], kind: string, at?: number) {
    // Strictly later than the last, so two asked for in one millisecond keep their order.
    if (at === undefined) lastVisitAt = Math.max(now(), lastVisitAt + 1);
    asked.push({ author, group, paths: [...paths], kind, at: at ?? lastVisitAt });
    visiting ??= Promise.resolve().then(() => {
      const visits = asked;
      asked = [];
      visiting = null;
      return crawler.visit(state.seed, visits);
    });
    return visiting;
  }

  /** `load` with the visit, shared while a call is pending or finished within `ENSURE_TTL_MS`. */
  function ensureVisited(key: string, visited: Promise<void>, load: () => Promise<void>): Promise<void> {
    // A call shared with an earlier one still moves the visit's time.
    void visited.catch(() => undefined);
    ensured.release(ENSURE_TTL_MS);
    return ensured.ensure(key, ENSURE_TTL_MS, () => Promise.all([visited, load()]).then(() => undefined));
  }

  function activity(): Activity {
    const at = now();
    if (state.leading || shared === null) {
      const { startedAt } = meter;
      return {
        from: 'this',
        samples: denseSamples(meter.since(), at),
        totals: meter.totals(),
        since: startedAt,
        open: meter.open(),
      };
    }
    if (heard?.live !== true) {
      return { from: null, samples: denseSamples([], at), totals: { ...NO_COUNTS }, since: null, open: 0 };
    }
    const { samples, totals, since, open } = heard;
    return { from: 'tab', samples: denseSamples(samples, at), totals: { ...totals }, since, open };
  }

  function stop() {
    if (!state.started) return;
    state = stopRun(state);
    sayWaiting();
    controller.abort();
    stopFill?.abort();
    stepDown(true);
    cancelReport?.();
    cancelReport = null;
    unsubscribe?.();
    unsubscribe = null;
    shared = null;
    requests.rejectAll(new IndexerAbortedError());
    for (const task of rereadWaiters) task.reject(new IndexerAbortedError());
    rereadWaiters = [];
    ensured.clear();
    backfills.clear();
    changeOut.flush();
    emitStatus();
  }

  return {
    start(seed) {
      if (outdated || (state.started && state.seed === seed)) return;
      stop();
      state = startRun(state, seed, options.savedIndex, checksLock);
      rereadWaiters = [];
      controller = new AbortController();
      currentLoad = null;
      saved.reset(controller, seed);
      lastError = null;
      firstSyncPending = seed !== null;
      asOf = null;
      storedUse = null;
      fillFailing = [];
      lastSync = null;
      lastFill = null;
      syncedBefore = null;
      syncMissed = NOTHING_MISSED;
      shared = seed === null ? null : coordination;
      heard = null;
      waitingTabs.clear();
      if (shared !== null) unsubscribe = shared.subscribe(onMessage);
      if (seed !== null) {
        readStoredAsOf(seed);
        readStoredMissed(seed);
        readStoredUse(seed);
      }
      seekLead();
      // The tab reading for this store, if any, answers with how far it got.
      if (shared !== null && seed !== null && !state.leading) post({ type: 'hello', seed });
      emitStatus();
    },
    stop,
    pause() {
      if (state.paused) return;
      state = { ...state, paused: true };
      sayWaiting();
      // The other writer keeps the files: what this tab committed, its own writes, that writer reads as well.
      if (state.leading && !state.held && !state.reading) saved.save(true, busy());
      // A scope sync running ends first with its fill, however long a first read takes, serving every tab's requests
      // meanwhile, unless another tab waits to read (`yieldLock`); then the tab steps down. No other sync starts.
      yieldLock();
      restIfPaused();
      emitStatus();
    },
    resume() {
      if (!state.paused) return;
      state = { ...state, paused: false };
      seekLead();
      pump();
      emitStatus();
    },
    hold(held) {
      if (state.held === held) return;
      // Held, nothing reads but what someone waits for: a running sync and fill stop, and run again once released,
      // going on from whom the stopped one brought current.
      state = { ...state, held, syncDue: state.syncDue || (held && state.scope) };
      log.add({ kind: 'held', held });
      if (held) {
        stopFill?.abort();
        stopScope?.abort();
        // Whoever asked for a sync stops waiting for one: the hold stops asked syncs as it stops due ones.
        for (const task of [...requests.takeScopeAsked(), ...rereadWaiters]) task.reject(new IndexerAbortedError());
        rereadWaiters = [];
      }
      pump();
      emitStatus();
    },
    refresh(users) {
      if (users !== undefined) return done(submit({ kind: 'users', users: [...users] }));
      // Visitor mode has no scope to sync.
      return state.started && state.seed === null ? Promise.resolve() : done(submit({ kind: 'scope' }));
    },
    retry: (users) => done(submit({ kind: 'users', users: [...users], force: true })),
    ensureUser(user) {
      if (!state.started) return Promise.reject(new IndexerNotStartedError());
      return ensureVisited(userKey(user), visit(user, null, [], USER_VISIT), () =>
        done(submit({ kind: 'users', users: [user] })),
      );
    },
    ensureLeaf(leaf, kind = LEAF_VISIT, at, priority) {
      if (!state.started) return Promise.reject(new IndexerNotStartedError());
      const { author, group, paths } = leaf;
      return ensureVisited(leafKey(author, group), visit(author, group, paths, kind, at), () =>
        done(
          submit({
            kind: 'leaf',
            leaf: { author, group, paths: [...paths] },
            ...(priority === undefined ? {} : { priority }),
          }),
        ),
      );
    },
    backfill(author, group, pages, backfillOptions) {
      backfills.release(BACKFILL_MIN_INTERVAL_MS);
      const key = backfillKey(author, group);
      const settledAt = backfills.settledAt(key);
      const recent = settledAt !== null && now() - settledAt < BACKFILL_MIN_INTERVAL_MS;
      if (backfillOptions?.force !== true && recent) return Promise.resolve(null);
      // A step still running is shared, forced or not; a finished one is never reused.
      const priority = backfillOptions?.priority;
      return backfills.ensure(key, 0, () =>
        submit({ kind: 'backfill', author, group, pages, ...(priority === undefined ? {} : { priority }) }).then(
          (step) => step ?? NO_STEP,
        ),
      );
    },
    setExcluded(users) {
      excluded = new Set(users);
      crawler.setExcluded(excluded);
      emitStatus();
    },
    onChange(listener) {
      changeListeners.add(listener);
      return () => {
        changeListeners.delete(listener);
      };
    },
    status,
    onStatus(listener) {
      statusListeners.add(listener);
      return () => {
        statusListeners.delete(listener);
      };
    },
    homeservers: () => report().homeservers,
    missing: missingNow,
    activity,
    log: () => log.entries(),
    onLog: (listener) => log.subscribe(listener),
    diagnostics: (): RuntimeDiagnostics => ({
      at: now(),
      formats: { storeGeneration: STORE_GENERATION, tabProtocol: TAB_PROTOCOL, savedFormat: INDEX_FILE_VERSION },
      status: statusJson(status()),
      activity: activity(),
      homeservers: report().homeservers,
      missing: missingNow(),
      log: log.entries(),
      mainThread: mainThread(),
    }),
  };
}
