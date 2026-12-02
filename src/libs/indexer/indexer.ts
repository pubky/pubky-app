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
import { createCrawler, parseStorageUse, storageKey } from './crawler';
import {
  type BackfillResult,
  type Count,
  DEFAULT_CRAWLER_OPTIONS,
  type HydrateResult,
  type StorageUse,
  type StoreChange,
} from './crawler.types';
import { IndexerAbortedError, IndexerError, IndexerNotStartedError } from './indexer.errors';
import { INDEX_FILE_VERSION } from './indexFile';
import { createEventLog } from './runtime.log';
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
  phaseOf,
  plan,
  type RunState,
  scopeSettled,
  startRun,
  steppedDown,
  STOPPED,
  stopRun,
  type Work,
} from './runtime.state';
import {
  type Coordination,
  type CoordinationMessage,
  type CrawlRequest,
  DEFAULT_RUNTIME_OPTIONS,
  type IndexerRuntime,
  type Progress,
  type Reader,
  type RuntimeDiagnostics,
  type RuntimeParams,
  type RuntimeStatus,
  type RuntimeStatusJson,
  SYNC_INTERVAL_MS,
} from './runtime.types';
import { scopeId, STORE_GENERATION } from './store.helpers';
import type { ScopeKey, Visit } from './store.types';

const LOCK_PREFIX = 'pubky-indexer:';
/** How long a finished `ensureUser` or `ensureLeaf` satisfies the same call again. */
const ENSURE_TTL_MS = 5 * 60 * 1000;
/** Changes are reported at most once per this period, merged. */
const CHANGE_DEBOUNCE_MS = 250;
/** Least time between two backfills of one author's group, unless forced. */
const BACKFILL_MIN_INTERVAL_MS = 30 * 1000;
/** The reading tab tells the others its progress and activity at most once per this period, the last change always. */
const REPORT_MS = 1000;

const asError = (error: unknown): Error => (error instanceof Error ? error : new Error(String(error)));

const byId = (...lists: ReadonlyArray<readonly ScopeKey[]>): ScopeKey[] => [
  ...new Map(lists.flat().map((scope): [string, ScopeKey] => [scopeId(scope), scope])).values(),
];

/** Both changes in one, each scope and seed once. */
function mergeChanges(a: StoreChange, b: StoreChange): StoreChange {
  const merged: StoreChange = { scopes: byId(a.scopes, b.scopes), seeds: [...new Set([...a.seeds, ...b.seeds])] };
  const forgotten = byId(a.forgotten ?? [], b.forgotten ?? []);
  return forgotten.length === 0 ? merged : { ...merged, forgotten };
}

/** The kinds of visit the runtime makes, each with its own limit (`RuntimeOptions.visitLimits`). */
export const USER_VISIT = 'user';
export const LEAF_VISIT = 'leaf';

const userKey = (user: string) => JSON.stringify(['user', user]);
/** The meta key of the seed's last scope sync, which the next session starts from. */
const syncedKey = (seed: string) => `syncedAt:${seed}`;
const leafKey = (author: string, group: string) => JSON.stringify(['leaf', author, group]);
const backfillKey = (author: string, group: string) => JSON.stringify(['backfill', author, group]);

/** Whether stored records lack files, and the homeservers that keep the missing ones from a fill. */
interface Bodies {
  pending: boolean;
  failing: readonly string[];
}

const NO_BODIES: Bodies = Object.freeze({ pending: false, failing: Object.freeze([]) });

/**
 * What a scope sync could not read: homeservers that failed, users that resolved to none, or all of it; and, in this
 * tab's syncs only, whether it reached no homeserver and no resolver.
 */
interface SyncMissed {
  failedHomeservers: readonly string[];
  unresolvedUsers: readonly string[];
  syncFailed: boolean;
  networkUnreachable: boolean;
}

const NOTHING_MISSED: SyncMissed = Object.freeze({
  failedHomeservers: [],
  unresolvedUsers: [],
  syncFailed: false,
  networkUnreachable: false,
});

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

const usersReached = (steps: readonly Count[]) => steps.reduce((sum, { total }) => sum + total, 0);

const sameBodies = (a: Bodies, b: Bodies) =>
  a.pending === b.pending && a.failing.length === b.failing.length && a.failing.every((hs, i) => b.failing[i] === hs);

/** Stands in for the step of a crawling tab that settled a backfill without one. */
const NO_STEP: BackfillResult = Object.freeze({ tail: null, pages: 0, events: 0, files: 0 });

const done = (settled: Promise<Settled>): Promise<void> => settled.then(() => undefined);

const sameCount = (a: Count, b: Count) => a.done === b.done && a.total === b.total;

const sameProgress = (a: Progress, b: Progress) =>
  a.stage === b.stage &&
  a.asked === b.asked &&
  a.reach === b.reach &&
  a.share === b.share &&
  sameCount(a.files, b.files) &&
  a.steps.length === b.steps.length &&
  a.steps.every((step, i) => sameCount(step, b.steps[i]));

/** What the reading tab last told this one: its progress, and its activity since it started. */
interface Heard {
  progress: Progress;
  samples: ActivitySample[];
  totals: ActivityCounts;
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
  const options = { ...DEFAULT_RUNTIME_OPTIONS, ...params.options };
  const log = createEventLog(now);
  const meter = createActivityMeter(now, () => scheduleReport());
  const crawler = createCrawler({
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
  });
  const crawlerOptions = { ...DEFAULT_CRAWLER_OPTIONS, ...options.crawler };
  const tab = Math.random().toString(36).slice(2);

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
  let releaseLock: (() => void) | null = null;
  /** The lock a step down still holds while what runs ends: a tab that reads again before then keeps it. */
  let handingOver: { release: () => void } | null = null;
  /** Aborts the running scope sync alone, as a step down does: a request someone waits for runs on. */
  let stopScope: AbortController | null = null;
  /** What the reading tab last told this one, `null` while no tab reads for it that it heard of. */
  let heard: Heard | null = null;
  let cancelReport: (() => void) | null = null;
  /** The newest second of activity this tab told the others of. */
  let reportedUpTo = Number.NEGATIVE_INFINITY;
  let unsubscribe: (() => void) | null = null;
  let pendingChange: StoreChange | null = null;
  let cancelFlush: (() => void) | null = null;
  // What the status reports beside the state.
  let lastError: Error | null = null;
  let firstSyncPending = false;
  let asOf: number | null = null;
  /** What the storage limit keeps as the store's meta last said, for a tab that has not measured it itself. */
  let storedUse: StorageUse | null = null;
  /** What the crawling tab said of the files it lacks, for a tab that does not crawl. */
  let heardBodies: Bodies = NO_BODIES;
  /** What this tab last told the others of the files it lacks, `null` before it told them anything. */
  let toldBodies: Bodies | null = null;
  /** The homeservers whose files the last fill could not get. */
  let fillFailing: string[] = [];
  /** What the last scope sync could not read, in this tab or the crawling one. */
  let syncMissed: SyncMissed = NOTHING_MISSED;
  /** Whether the running scope sync was asked for. */
  let scopeAsked = false;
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
  const changeListeners = new Set<(change: StoreChange) => void>();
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
    log: log.add,
    onFiles: (found) => {
      landed(found);
      pump();
      emitStatus();
    },
    onSaved: () => emitStatus(),
  });

  /** Runs `work` as part of what a step down waits for. */
  function track(work: Promise<void>): void {
    inFlight.add(work);
    void work.then(() => inFlight.delete(work));
  }

  /** What runs now, with the saved index's delta, pack and save work, settled once all of it is; `null` when none. */
  function busy(): Promise<void> | null {
    const files = saved.busy();
    const work = [...inFlight, ...(files === null ? [] : [files])];
    return work.length === 0 ? null : Promise.all(work).then(() => undefined);
  }

  /** What this tab knows of the files its stored records lack: a fill runs or is due, or the last one left some. */
  const ownBodies = (): Bodies => ({ pending: fillAhead(state), failing: [...fillFailing] });

  const bodies = (): Bodies =>
    !state.started ? NO_BODIES : shared === null || state.leading ? ownBodies() : heardBodies;

  /** Who reads: this tab, another tab that told this one so, or none, while the lock passes or nobody may read. */
  const reader = (): Reader => (state.leading ? 'this' : shared !== null && heard !== null ? 'tab' : 'none');

  function progress(): Progress {
    if (!state.leading && heard !== null) return heard.progress;
    const { traversing, steps, reach, share, files } = crawler.progress();
    const stage = state.scope ? (traversing ? 'users' : 'window') : state.fill ? 'files' : null;
    return {
      stage,
      asked: state.scope && scopeAsked,
      steps: steps.map(clamped),
      reach,
      share: state.scope ? share : null,
      files: clamped(files),
    };
  }

  const status = (): RuntimeStatus => {
    const { pending, failing } = bodies();
    return {
      state: phaseOf(state, lastError !== null),
      seed: state.seed,
      reader: reader(),
      paused: state.paused,
      held: state.held,
      progress: progress(),
      networkUnreachable: syncMissed.networkUnreachable,
      missingUsers: crawler.missingCount(),
      windowDays: crawlerOptions.windowDays,
      lastSyncAt: state.lastSyncAt,
      lastError,
      stats: crawler.stats(),
      firstSyncPending,
      bodiesPending: pending,
      bodiesFailing: [...failing],
      failedHomeservers: [...syncMissed.failedHomeservers],
      unresolvedUsers: [...syncMissed.unresolvedUsers],
      syncFailed: syncMissed.syncFailed,
      asOf,
      storage: crawlerOptions.storageLimitBytes === null ? null : newerUse(crawler.storageUse(), storedUse),
      ...(options.savedIndex ? { savedIndex: saved.status() } : {}),
    };
  };

  function emitStatus() {
    const snapshot = status();
    const told: Bodies = { pending: snapshot.bodiesPending, failing: snapshot.bodiesFailing };
    const { seed } = state;
    if (shared !== null && state.leading && seed !== null && (toldBodies === null || !sameBodies(toldBodies, told))) {
      toldBodies = told;
      shared.post({ type: 'bodies', seed, pending: told.pending, failing: [...told.failing] });
    }
    for (const listener of statusListeners) listener(snapshot);
    scheduleReport();
  }
  crawler.subscribe(emitStatus);

  /** Tells the other tabs, within `REPORT_MS`, how far this tab's reading got and its activity since the last report. */
  function scheduleReport() {
    if (cancelReport !== null || shared === null || !state.leading) return;
    cancelReport = schedule(() => {
      cancelReport = null;
      report(false);
    }, REPORT_MS);
  }

  /** `whole` sends every second kept, for a tab that just joined; a step down says this tab no longer reads. */
  function report(whole: boolean) {
    const { seed } = state;
    if (shared === null || seed === null) return;
    const samples = meter.since(whole ? Number.NEGATIVE_INFINITY : reportedUpTo);
    if (samples.length > 0) reportedUpTo = Math.max(reportedUpTo, samples[samples.length - 1].at);
    shared.post({
      type: 'reading',
      seed,
      reading: state.leading,
      progress: progress(),
      firstSyncPending,
      samples,
      totals: meter.totals(),
      open: meter.open(),
    });
  }

  function flushChange() {
    cancelFlush = null;
    const change = pendingChange;
    pendingChange = null;
    if (change !== null) for (const listener of changeListeners) listener(change);
  }

  /** Reports the changes now, so that a status saying a fill ended follows every change it made. */
  function flushNow() {
    cancelFlush?.();
    flushChange();
  }

  function noteChange(change: StoreChange) {
    // A forgotten scope loads again on the next ensure, in every tab.
    for (const { author, group } of change.forgotten ?? []) {
      ensured.delete(domain.groups.some(({ id }) => id === group) ? userKey(author) : leafKey(author, group));
    }
    pendingChange = pendingChange === null ? change : mergeChanges(pendingChange, change);
    if (cancelFlush === null) cancelFlush = schedule(flushChange, CHANGE_DEBOUNCE_MS);
  }

  /**
   * Every commit's change, a crawl's or the saved files', with whether it stored records without the files they need:
   * then a fill is due, and starts now beside what runs rather than when it ends.
   */
  function announce(change: StoreChange, filesLeft: boolean) {
    noteChange(change);
    shared?.post({ type: 'changed', change });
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
    if (!canCrawl(state) || state.seed === null) return;
    cancelTimer = schedule(() => {
      cancelTimer = null;
      state = intervalElapsed(state);
      pump();
    }, delay);
  }

  async function crawl(request: QueuedRequest, signal: AbortSignal): Promise<Settled> {
    switch (request.kind) {
      case 'users':
        await crawler.syncUsers(request.users, signal, request.force === true);
        return;
      case 'leaf':
        await crawler.syncLeaf(request.leaf, signal);
        return;
      case 'backfill':
        return crawler.backfill(request.author, request.group, request.pages, signal);
    }
  }

  /** Runs the request, or the leaves batched with it as one crawl, each settled with its own outcome. Never rejects. */
  async function execute(tasks: Task<QueuedRequest>[], signal: AbortSignal): Promise<void> {
    const leaves = tasks.flatMap(({ request }) => (request.kind === 'leaf' ? [request.leaf] : []));
    try {
      if (leaves.length === 0) {
        tasks[0].resolve(await crawl(tasks[0].request, signal));
        return;
      }
      const { errors } = await crawler.syncLeaves(leaves, signal);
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
    const logEnd = (ok: boolean, users: number, error?: unknown) => {
      const stats = crawler.stats();
      log.add({
        kind: 'sync.ended',
        ok,
        users,
        homeservers: stats.homeserversSeen,
        failedHomeservers: stats.homeserversFailed,
        unresolvedUsers: syncMissed.unresolvedUsers.length,
        requests: stats.lookups + stats.streamRequests + stats.bodyRequests,
        durationMs: now() - startedAt,
        ...(error === undefined ? {} : { error: asError(error).message }),
      });
    };
    let missed: SyncMissed;
    let users = 0;
    try {
      const result = await crawler.syncScope(seed, signal);
      const { failedHomeservers, unresolvedUsers, networkUnreachable } = result;
      users = result.members.size;
      missed = { failedHomeservers, unresolvedUsers, syncFailed: false, networkUnreachable };
    } catch (error) {
      run.signal.removeEventListener('abort', stopWithRun);
      if (stopScope === stopper) stopScope = null;
      if (run !== controller) {
        for (const task of waiters) task.reject(error);
        return;
      }
      state = scopeSettled(state, null);
      if (signal.aborted && !run.signal.aborted) {
        // A step down stopped it: whichever tab reads next syncs for its waiters.
        for (const task of waiters) handOn(task);
        return;
      }
      if (!signal.aborted) {
        lastError = asError(error);
        firstSyncPending = false;
        syncMissed = { ...syncMissed, syncFailed: true };
        postSynced(seed, null);
        logEnd(false, usersReached(crawler.progress().steps), error);
      }
      for (const task of waiters) task.reject(error);
      // A failed sync keeps the interval too.
      scheduleSync(SYNC_INTERVAL_MS);
      return;
    }
    if (run !== controller) {
      for (const task of waiters) task.reject(new IndexerAbortedError());
      return;
    }
    const at = now();
    run.signal.removeEventListener('abort', stopWithRun);
    if (stopScope === stopper) stopScope = null;
    state = scopeSettled(state, at);
    lastError = null;
    firstSyncPending = false;
    syncMissed = missed;
    logEnd(true, users);
    noteAsOf(at);
    postSynced(seed, at);
    // Best effort: without it the next session knows no time until its own first sync.
    void store.writeMeta?.(syncedKey(seed), String(at)).catch(() => undefined);
    for (const task of waiters) task.resolve();
    scheduleSync(SYNC_INTERVAL_MS);
    saved.save(false, null, true);
  }

  /** A task of a crawl a step down stopped, for whichever tab reads now; one another tab asked, it asks again. */
  function handOn(task: Task) {
    if (state.leading || shared === null) {
      requests.enqueue(task);
      pump();
    } else if (task.remote) {
      task.reject(new IndexerAbortedError());
    } else if (state.started) {
      forward(task);
    } else {
      task.reject(new IndexerAbortedError());
    }
  }

  /** Tells the other tabs the scope sync settled: at `at`, or in an error when `null`. */
  function postSynced(seed: string, at: number | null) {
    shared?.post({
      type: 'synced',
      seed,
      at,
      bodiesPending: ownBodies().pending,
      failedHomeservers: [...syncMissed.failedHomeservers],
      unresolvedUsers: [...syncMissed.unresolvedUsers],
    });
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
   * Reads the saved index's `hot` beside the crawls, which wait for it until it lands or `loadWaitMs` passes: a healthy
   * folder answers well within it, so a new device's first page comes from the files without a crawl, and a folder that
   * hangs or fails holds nothing up past it. A load that lands after a crawl merges with it, as do the deltas and packs
   * the driver applies after it.
   */
  async function load(): Promise<void> {
    const mine = {};
    currentLoad = mine;
    const read = saved.load();
    const cancelWait = !state.awaitLoad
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
    pump();
    emitStatus();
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
    logFills();
    emitStatus();
  }

  /** Starts whatever may start, and tells the status when anything did. */
  function pump() {
    if (start()) emitStatus();
  }

  function forward(task: Task) {
    const { seed } = state;
    if (shared === null || seed === null) return;
    shared.post({ type: 'request', seed, id: requests.sent(task), request: task.request });
  }

  function remoteTask(id: string, request: CrawlRequest): Task {
    return {
      request,
      resolve: (settled) =>
        shared?.post({ type: 'settled', id, error: null, ...(settled === undefined ? {} : { backfill: settled }) }),
      // An abort means this tab stopped; the asking tab asks the next crawling tab instead.
      reject: (error) => {
        if (!(error instanceof IndexerAbortedError)) {
          shared?.post({ type: 'settled', id, error: asError(error).message });
        }
      },
      remote: true,
    };
  }

  function lead() {
    const next = led(state, now(), SYNC_INTERVAL_MS);
    state = next.state;
    heard = null;
    if (state.seed !== null) log.add({ kind: 'leader', leading: true });
    toldBodies = null;
    const { seed } = state;
    if (shared !== null && seed !== null) {
      shared.post({ type: 'leader', seed });
      for (const task of requests.takeSent()) requests.enqueue(task);
    }
    if (next.waitMs !== null) scheduleSync(next.waitMs);
    pump();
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
    if (waitingFor.has(name)) return;
    waitingFor.add(name);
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
   * Stops crawling here: the scope sync and the fill stop, a request someone waits for runs on, and the lock goes once
   * it and the saved index's work end, so another tab takes over within a request's time. A stop lets it go at once:
   * nothing of a stopped run commits under the next one, so the next runtime of this tab never waits for it.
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
    cancelReport?.();
    cancelReport = null;
    report(false);
    requests.dropRemote();
    if (shared !== null && state.started) for (const task of requests.takeOwn()) forward(task);
    // Only the crawling tab fetches; the next one fills what this one left, and says so.
    heardBodies = ownBodies();
    stopFill?.abort();
    stopScope?.abort();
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
      release();
    });
  }

  /** What the reading tab says of itself: it reads, how far, and what it did since its last report. */
  function hear(message: Extract<CoordinationMessage, { type: 'reading' }>) {
    if (state.leading) return;
    const before = heard;
    if (!message.reading) {
      heard = null;
    } else {
      const samples = mergeSamples(before?.samples ?? [], message.samples, now());
      heard = { progress: message.progress, samples, totals: message.totals, open: message.open };
    }
    const wasPending = firstSyncPending;
    if (message.reading) firstSyncPending = message.firstSyncPending;
    // Activity alone changes no status: the status changes only with who reads or how far.
    const same =
      (before === null) === (heard === null) &&
      (before === null || heard === null || sameProgress(before.progress, heard.progress)) &&
      wasPending === firstSyncPending;
    if (!same) emitStatus();
  }

  function onMessage(message: CoordinationMessage) {
    const { seed } = state;
    if (!state.started || seed === null) return;
    switch (message.type) {
      case 'changed':
        noteChange(message.change);
        return;
      case 'hello':
        if (state.leading && message.seed === seed) report(true);
        return;
      case 'reading':
        if (message.seed === seed) hear(message);
        return;
      case 'leader':
        if (message.seed !== seed) return;
        for (const [id, task] of requests.sentTasks())
          shared?.post({ type: 'request', seed, id, request: task.request });
        return;
      case 'request':
        if (!state.leading || message.seed !== seed) return;
        requests.enqueue(remoteTask(message.id, message.request));
        pump();
        return;
      case 'synced':
        if (message.seed !== seed) return;
        firstSyncPending = false;
        syncMissed = {
          failedHomeservers: [...message.failedHomeservers],
          unresolvedUsers: [...message.unresolvedUsers],
          syncFailed: message.at === null,
          networkUnreachable: false,
        };
        heardBodies = { ...heardBodies, pending: message.bodiesPending };
        if (message.at !== null) noteAsOf(message.at);
        readStoredUse(seed);
        emitStatus();
        return;
      case 'bodies':
        if (message.seed !== seed) return;
        heardBodies = { pending: message.pending, failing: [...message.failing] };
        flushNow();
        emitStatus();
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

  /** Never rejects: a store without meta, or a value it cannot read, leaves the time unknown. */
  function readStoredAsOf(seed: string): void {
    const run = controller;
    void store
      .readMeta?.(syncedKey(seed))
      .then((value) => {
        if (controller !== run || value === null || !/^\d+$/.test(value)) return;
        noteAsOf(Number(value));
        emitStatus();
      })
      .catch(() => undefined);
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
      return { from: 'this', samples: denseSamples(meter.since(), at), totals: meter.totals(), open: meter.open() };
    }
    if (heard === null) return { from: null, samples: denseSamples([], at), totals: { ...NO_COUNTS }, open: 0 };
    return { from: 'tab', samples: denseSamples(heard.samples, at), totals: { ...heard.totals }, open: heard.open };
  }

  function stop() {
    if (!state.started) return;
    state = stopRun(state);
    controller.abort();
    stopFill?.abort();
    stepDown(true);
    cancelReport?.();
    cancelReport = null;
    unsubscribe?.();
    unsubscribe = null;
    shared = null;
    requests.rejectAll(new IndexerAbortedError());
    ensured.clear();
    backfills.clear();
    cancelFlush?.();
    flushChange();
    emitStatus();
  }

  return {
    start(seed) {
      if (state.started && state.seed === seed) return;
      stop();
      state = startRun(state, seed, options.savedIndex);
      controller = new AbortController();
      currentLoad = null;
      saved.reset(controller, seed);
      lastError = null;
      firstSyncPending = seed !== null;
      asOf = null;
      storedUse = null;
      heardBodies = NO_BODIES;
      fillFailing = [];
      syncMissed = NOTHING_MISSED;
      shared = seed === null ? null : coordination;
      heard = null;
      if (shared !== null) unsubscribe = shared.subscribe(onMessage);
      if (seed !== null) {
        readStoredAsOf(seed);
        readStoredUse(seed);
      }
      seekLead();
      // The tab reading for this store, if any, answers with how far it got.
      if (shared !== null && seed !== null && !state.leading) shared.post({ type: 'hello', seed });
      emitStatus();
    },
    stop,
    pause() {
      if (state.paused) return;
      state = { ...state, paused: true };
      if (state.leading && !state.held) saved.save(true, busy());
      stepDown();
      emitStatus();
    },
    resume() {
      if (!state.paused) return;
      state = { ...state, paused: false };
      seekLead();
      emitStatus();
    },
    hold(held) {
      if (state.held === held) return;
      // Held, nothing reads but what someone waits for: a running sync and fill stop, and run again once released.
      state = { ...state, held, syncDue: state.syncDue || (held && state.scope) };
      log.add({ kind: 'held', held });
      if (held) {
        stopFill?.abort();
        stopScope?.abort();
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
    ensureLeaf(leaf, kind = LEAF_VISIT, at) {
      if (!state.started) return Promise.reject(new IndexerNotStartedError());
      const { author, group, paths } = leaf;
      return ensureVisited(leafKey(author, group), visit(author, group, paths, kind, at), () =>
        done(submit({ kind: 'leaf', leaf: { author, group, paths: [...paths] } })),
      );
    },
    backfill(author, group, pages, backfillOptions) {
      backfills.release(BACKFILL_MIN_INTERVAL_MS);
      const key = backfillKey(author, group);
      const settledAt = backfills.settledAt(key);
      const recent = settledAt !== null && now() - settledAt < BACKFILL_MIN_INTERVAL_MS;
      if (backfillOptions?.force !== true && recent) return Promise.resolve(null);
      // A step still running is shared, forced or not; a finished one is never reused.
      return backfills.ensure(key, 0, () =>
        submit({ kind: 'backfill', author, group, pages }).then((step) => step ?? NO_STEP),
      );
    },
    setExcluded: (users) => crawler.setExcluded(users),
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
    homeservers: () => crawler.homeservers(),
    missing: () => crawler.missing(),
    activity,
    log: () => log.entries(),
    onLog: (listener) => log.subscribe(listener),
    diagnostics: (): RuntimeDiagnostics => ({
      at: now(),
      formats: { storeGeneration: STORE_GENERATION, savedFormat: INDEX_FILE_VERSION },
      status: statusJson(status()),
      activity: activity(),
      homeservers: crawler.homeservers(),
      missing: crawler.missing(),
      log: log.entries(),
    }),
  };
}
