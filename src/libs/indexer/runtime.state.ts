// The runtime's state as plain data, and the pure transitions between its states. `indexer.ts` holds one value of it,
// runs what `plan` says to start, and feeds each event back through these functions; requests, store writes and timers
// stay there, at the edge.
//
// A run is stopped or started for a seed (`null` in visitor mode). A started run crawls only while it leads. Held, it
// runs the requests someone waits for and starts nothing of its own. Paused, as a tab in the background, it runs those
// and ends the sync it runs with its fill, starting no other sync, then steps down; at once when another tab waits. While crawling, a start reads the saved index's `hot` first (`load`), and the crawls wait
// for it (`awaitLoad`) until it is applied, or until `loadWaitMs` passes with its read unanswered; after that every
// request and a scope sync run side by side, and a fill runs beside both once nothing waits for the load. Deltas, packs
// and saves run in the saved index driver, beside all of it.
//
// Another writer, such as an always-on indexer of the user's, may keep the saved index: while it holds the indexer lock
// the run reads (`reading`), loading the files again on a timer and running requests and fills, but never a scope sync.
// Its first scope sync waits for the first check of the lock (`checking`).

/** What the runtime starts: the saved index load, a queued request, a scope sync, a fill. */
export type Work = 'load' | 'request' | 'scope' | 'fill';

export interface RunState {
  started: boolean;
  /** The seed of the run, kept once it stops; `null` in visitor mode. */
  seed: string | null;
  paused: boolean;
  /** Reads nothing on its own: no saved index load, scope sync or fill, only the requests someone waits for. */
  held: boolean;
  /** Holds the lock, or runs alone: may crawl. */
  leading: boolean;
  /**
   * When the last scope sync this run knows of ended without error (ms): its own, or the reading tab's it heard before
   * it led.
   */
  lastSyncAt: number | null;
  /** Running now; requests side by side, ordered by the request gate. */
  load: boolean;
  request: number;
  scope: boolean;
  fill: boolean;
  /** The crawls wait for the saved index load: a start's first sync only. */
  awaitLoad: boolean;
  /** The saved index is read when crawling starts. */
  loadDue: boolean;
  /** A load left files for later, or failed: read again after the next scope sync. */
  loadAgain: boolean;
  /** Another writer holds the indexer lock: the saved files are this run's crawl, and no scope sync runs. */
  reading: boolean;
  /** The first check of the indexer lock has not answered: no scope sync starts before it. */
  checking: boolean;
  /** A load of this run ended: later loads run beside the rest, never waited for. */
  loaded: boolean;
  /** The store may list files to fetch: this tab leads, a commit stored records without them, or some failed. */
  fillDue: boolean;
  /** The interval elapsed, or files changed the store or dropped scopes: a scope sync is due. */
  syncDue: boolean;
}

export const STOPPED: Readonly<RunState> = Object.freeze({
  started: false,
  seed: null,
  paused: false,
  held: false,
  leading: false,
  lastSyncAt: null,
  load: false,
  request: 0,
  scope: false,
  fill: false,
  awaitLoad: false,
  loadDue: false,
  loadAgain: false,
  reading: false,
  checking: false,
  loaded: false,
  fillDue: false,
  syncDue: false,
});

/**
 * A new run for `seed`, keeping only whether the tab is paused and held. With `checks`, its first scope sync waits for
 * the first check of the indexer lock.
 */
export const startRun = (current: RunState, seed: string | null, savedIndex: boolean, checks = false): RunState => ({
  ...STOPPED,
  started: true,
  paused: current.paused,
  held: current.held,
  seed,
  loadDue: savedIndex && seed !== null,
  checking: checks && savedIndex && seed !== null,
});

/** The run stopped: nothing new starts, and the work running ends on its own. Leading ends with the step down. */
export const stopRun = (current: RunState): RunState => ({ ...current, started: false });

export const canCrawl = (state: RunState): boolean => state.started && !state.paused && state.leading;

/** A fill runs or is due. */
export const fillAhead = (state: RunState): boolean => state.fill || state.fillDue;

/** What the run's report says it is doing; `failed` when the last crawl failed. A stopped run does nothing. */
export function phaseOf(state: RunState, failed: boolean): 'syncing' | 'error' | 'idle' {
  // A load the crawls no longer wait for runs beside them as the packs do, and changes nothing until it lands.
  const busy = state.request > 0 || state.scope || state.fill || state.awaitLoad;
  if (busy || (canCrawl(state) && !state.held && fillAhead(state))) return 'syncing';
  return failed ? 'error' : 'idle';
}

/** Whether a request or a scope sync someone asked for waits in the queue. */
export interface Waiting {
  requests: boolean;
  scope: boolean;
}

interface Plan {
  state: RunState;
  starts: Work[];
}

const ALL_WORK: readonly Work[] = ['load', 'request', 'scope', 'fill'];

/**
 * What starts now, in this order, each start seen by the next: the saved index load first, then a waiting request,
 * beside any running, and the scope sync once the crawls no longer wait for the load, then a fill. A request someone
 * waits for never waits for another: the gate puts their calls ahead of the sync's. `only` limits it to some work. A
 * held run starts requests alone, and a paused one still leading requests and the fill of what its sync stored: what
 * else is due stays due.
 */
export function plan(state: RunState, waiting: Waiting, only: readonly Work[] = ALL_WORK): Plan {
  const starts: Work[] = [];
  if (!state.started || !state.leading) return { state, starts };
  if (state.held || state.paused) {
    let next = state;
    if (only.includes('request') && !next.awaitLoad && waiting.requests) {
      next = { ...next, request: next.request + 1 };
      starts.push('request');
    }
    if (!state.held && only.includes('fill') && !next.fill && !next.awaitLoad && !next.loadDue && next.fillDue) {
      next = { ...next, fill: true, fillDue: false };
      starts.push('fill');
    }
    return { state: next, starts };
  }
  let next = state;
  if (only.includes('load') && next.loadDue && next.seed !== null && !next.load) {
    next = { ...next, loadDue: false, load: true, awaitLoad: next.lastSyncAt === null && !next.loaded };
    starts.push('load');
  }
  if (only.includes('request') && !next.awaitLoad && waiting.requests) {
    next = { ...next, request: next.request + 1 };
    starts.push('request');
  }
  const scopeAsked = next.syncDue || waiting.scope;
  const mayScope = !next.reading && !next.checking && !next.awaitLoad && !next.loadDue && next.seed !== null;
  if (only.includes('scope') && !next.scope && mayScope && scopeAsked) {
    next = { ...next, scope: true, syncDue: false };
    starts.push('scope');
  }
  if (only.includes('fill') && !next.fill && !next.awaitLoad && !next.loadDue && next.fillDue) {
    next = { ...next, fill: true, fillDue: false };
    starts.push('fill');
  }
  return { state: next, starts };
}

/** A request or a scope sync ended: files the last fill could not get are tried after it, never in a loop. */
export const crawlEnded = (state: RunState, work: 'request' | 'scope', filesFailed: boolean): RunState => ({
  ...state,
  ...(work === 'request' ? { request: state.request - 1 } : { scope: false }),
  fillDue: state.fillDue || filesFailed,
});

/** A scope sync settled, at `at` when it succeeded: storage that failed may answer by now. */
export const scopeSettled = (state: RunState, at: number | null): RunState => ({
  ...state,
  loadDue: state.loadDue || state.loadAgain,
  loadAgain: false,
  lastSyncAt: at ?? state.lastSyncAt,
});

/** A scope sync stopped before its end, by a hold, a handover or a stop: it is no sync after which to read again. */
export const scopeStopped = (state: RunState): RunState => state;

/**
 * A commit, a crawl's or the saved files', stored records whose file comes later: they are fetched now, beside it, or by
 * a fill after the running one.
 */
export const committed = (state: RunState): RunState => ({ ...state, fillDue: true });

/**
 * What a load, or a delta or pack load, found: files changed the store, dropped scopes of a homeserver they found
 * restored, or left some for a later load.
 */
interface LoadFound {
  changed: boolean;
  dropped: boolean;
  again: boolean;
}

/**
 * Files landed: what was left is read after the next scope sync. What they dropped no crawl reads again on its own: a
 * sync is due at once, whichever stage dropped it.
 */
export const filesLanded = (state: RunState, found: LoadFound): RunState => ({
  ...state,
  loadAgain: state.loadAgain || found.again,
  syncDue: state.syncDue || found.dropped,
});

/**
 * The load ended. Files that changed the store moved heads a crawl may have read already, or dropped what it stored of
 * a log they name otherwise: a sync reads on from where they leave the store.
 */
export const loadEnded = (state: RunState, changed: boolean): RunState => ({
  ...state,
  load: false,
  awaitLoad: false,
  loaded: true,
  syncDue: state.syncDue || changed,
});

/**
 * The indexer lock was checked: held by another writer, the run reads its files and syncs nothing; free again after
 * that, a scope sync is due at once, as the files may be as old as the other writer's last write.
 */
export const lockChecked = (state: RunState, heldElsewhere: boolean): RunState => ({
  ...state,
  checking: false,
  reading: heldElsewhere,
  syncDue: heldElsewhere ? false : state.syncDue || state.reading,
});

/** Time to read the other writer's files again: what it wrote since lands as a load does. */
export const rereadDue = (state: RunState): RunState =>
  state.reading ? { ...state, loadDue: true, loadAgain: false } : state;

/** `loadWaitMs` passed: the crawls stop waiting for the load. */
export const loadWaitEnded = (state: RunState): RunState => ({ ...state, awaitLoad: false });

/** The fill ended; aborted, as by a step down, it is due again for whichever run crawls next. */
export const fillEnded = (state: RunState, aborted: boolean): RunState => ({
  ...state,
  fill: false,
  fillDue: state.fillDue || aborted,
});

/**
 * This tab may crawl, and fills what the store lists, whoever left it. A scope sync is due once the interval since the
 * last one passed, this run's or `heardSyncAt`, the reading tab's before it; `waitMs` is how long until then, `null`
 * when it is due now or never, as in visitor mode.
 */
export function led(
  state: RunState,
  now: number,
  intervalMs: number,
  heardSyncAt: number | null = null,
): { state: RunState; waitMs: number | null } {
  const lastSyncAt =
    heardSyncAt === null || (state.lastSyncAt !== null && state.lastSyncAt >= heardSyncAt)
      ? state.lastSyncAt
      : heardSyncAt;
  const next = { ...state, leading: true, fillDue: true, lastSyncAt };
  if (state.seed === null) return { state: { ...next, syncDue: false }, waitMs: null };
  const since = lastSyncAt === null ? Infinity : now - lastSyncAt;
  if (since >= intervalMs) return { state: { ...next, syncDue: true }, waitMs: null };
  return { state: next, waitMs: intervalMs - since };
}

/** This tab stops crawling: the running work ends on its own, and nothing new starts here. */
export const steppedDown = (state: RunState): RunState => ({ ...state, leading: false, syncDue: false });

/** The interval since the last scope sync passed. */
export const intervalElapsed = (state: RunState): RunState => ({ ...state, syncDue: true });
