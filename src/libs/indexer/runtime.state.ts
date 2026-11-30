// The runtime's state as plain data, and the pure transitions between its states. `indexer.ts` holds one value of it,
// runs what `plan` says to start, and feeds each event back through these functions; requests, store writes and timers
// stay there, at the edge.
//
// A run is stopped or started for a seed (`null` in visitor mode). A started run crawls only while
// it leads and is not paused. While crawling, a start reads the saved index first (`load`), and the crawls wait for it
// (`awaitLoad`) until it lands or `loadWaitMs` passes; after that the next request and a scope sync run side by side,
// and a fill runs beside both once nothing waits for the load. Packs and saves run in the saved index driver, beside
// all of it.

/** What the runtime starts: the saved index load, the next queued request, a scope sync, a fill. */
export type Work = 'load' | 'request' | 'scope' | 'fill';

export interface RunState {
  started: boolean;
  /** The seed of the run, kept once it stops; `null` in visitor mode. */
  seed: string | null;
  paused: boolean;
  /** Holds the lock, or runs alone: may crawl. */
  leading: boolean;
  /** When this run's last scope sync ended without error (ms). */
  lastSyncAt: number | null;
  /** Running now. */
  load: boolean;
  request: boolean;
  scope: boolean;
  fill: boolean;
  /** The crawls wait for the saved index load: a start's first sync only. */
  awaitLoad: boolean;
  /** The saved index is read when crawling starts. */
  loadDue: boolean;
  /** A load left files for later, or failed: read again after the next scope sync. */
  loadAgain: boolean;
  /** Stored records may miss their file, left by an earlier session or read from saved files: a fill scans the store. */
  scanDue: boolean;
  /** A crawl left records without the file they need. */
  fillDue: boolean;
  /** The interval elapsed, or files changed the store: a scope sync is due. */
  syncDue: boolean;
}

export const STOPPED: Readonly<RunState> = Object.freeze({
  started: false,
  seed: null,
  paused: false,
  leading: false,
  lastSyncAt: null,
  load: false,
  request: false,
  scope: false,
  fill: false,
  awaitLoad: false,
  loadDue: false,
  loadAgain: false,
  scanDue: false,
  fillDue: false,
  syncDue: false,
});

/** A new run for `seed`, keeping only whether the tab is paused. */
export const startRun = (current: RunState, seed: string | null, savedIndex: boolean): RunState => ({
  ...STOPPED,
  started: true,
  paused: current.paused,
  seed,
  loadDue: savedIndex && seed !== null,
  scanDue: true,
});

/** The run stopped: nothing new starts, and the work running ends on its own. Leading ends with the step down. */
export const stopRun = (current: RunState): RunState => ({ ...current, started: false });

export const canCrawl = (state: RunState): boolean => state.started && !state.paused && state.leading;

/** A fill runs or is due. */
export const fillAhead = (state: RunState): boolean => state.fill || state.scanDue || state.fillDue;

/** What a status says the run is doing; `failed` when the last crawl failed. */
export function phaseOf(state: RunState, failed: boolean): 'stopped' | 'syncing' | 'error' | 'idle' {
  if (!state.started) return 'stopped';
  // A load the crawls no longer wait for runs beside them as the packs do, and changes nothing until it lands.
  const busy = state.request || state.scope || state.fill || state.awaitLoad;
  if (busy || (canCrawl(state) && fillAhead(state))) return 'syncing';
  return failed ? 'error' : 'idle';
}

/** Whether a request or a scope sync someone asked for waits in the queue. */
export interface Waiting {
  requests: boolean;
  scope: boolean;
}

export interface Plan {
  state: RunState;
  starts: Work[];
  /** The fill started scans every stored scope. */
  scan: boolean;
}

const ALL_WORK: readonly Work[] = ['load', 'request', 'scope', 'fill'];

/**
 * What starts now, in this order, each start seen by the next: the saved index load first, then the next request and
 * the scope sync beside it once the crawls no longer wait for the load, then a fill. `only` limits it to some work.
 */
export function plan(state: RunState, waiting: Waiting, only: readonly Work[] = ALL_WORK): Plan {
  const starts: Work[] = [];
  let scan = false;
  if (!canCrawl(state)) return { state, starts, scan };
  let next = state;
  if (only.includes('load') && next.loadDue && next.seed !== null && !next.load) {
    next = { ...next, loadDue: false, load: true, awaitLoad: next.lastSyncAt === null };
    starts.push('load');
  }
  if (only.includes('request') && !next.request && !next.awaitLoad && waiting.requests) {
    next = { ...next, request: true };
    starts.push('request');
  }
  const scopeAsked = next.syncDue || waiting.scope;
  if (only.includes('scope') && !next.scope && !next.awaitLoad && !next.loadDue && next.seed !== null && scopeAsked) {
    next = { ...next, scope: true, syncDue: false };
    starts.push('scope');
  }
  if (only.includes('fill') && !next.fill && !next.awaitLoad && !next.loadDue && (next.scanDue || next.fillDue)) {
    scan = next.scanDue;
    next = { ...next, fill: true, scanDue: false, fillDue: false };
    starts.push('fill');
  }
  return { state: next, starts, scan };
}

/** A request or a scope sync ended: a fill that could not finish waits for the next crawl, never looping. */
export const crawlEnded = (state: RunState, work: 'request' | 'scope', unfilled: boolean): RunState => ({
  ...state,
  [work]: false,
  fillDue: state.fillDue || unfilled,
});

/** A scope sync settled, at `at` when it succeeded: storage that failed may answer by now. */
export const scopeSettled = (state: RunState, at: number | null): RunState => ({
  ...state,
  loadDue: state.loadDue || state.loadAgain,
  loadAgain: false,
  lastSyncAt: at ?? state.lastSyncAt,
});

/** A crawl committed records whose file comes later, with no fill running: they are fetched now, beside it. */
export const committed = (state: RunState): RunState => ({ ...state, fillDue: true });

/** What a load or a pack load found: files changed the store, or some are left for a later load. */
export interface LoadFound {
  changed: boolean;
  again: boolean;
}

/** Files landed: a changed store may miss files, and what was left is read after the next scope sync. */
export const filesLanded = (state: RunState, found: LoadFound): RunState => ({
  ...state,
  scanDue: state.scanDue || found.changed,
  loadAgain: state.loadAgain || found.again,
});

/**
 * The load ended. Files that changed the store moved heads a crawl may have read already, or dropped what it stored of
 * a log they name otherwise: a sync reads on from where they leave the store.
 */
export const loadEnded = (state: RunState, changed: boolean, unfilled: boolean): RunState => ({
  ...state,
  load: false,
  awaitLoad: false,
  syncDue: state.syncDue || changed,
  fillDue: state.fillDue || unfilled,
});

/** `loadWaitMs` passed: the crawls stop waiting for the load. */
export const loadWaitEnded = (state: RunState): RunState => ({ ...state, awaitLoad: false });

/** How a fill ended: aborted, as by a step down, it is due again for whichever run crawls next. */
export interface FillEnd {
  aborted: boolean;
  scan: boolean;
  /** It committed a file, or failed. */
  committed: boolean;
  unfilled: boolean;
}

export function fillEnded(state: RunState, end: FillEnd): RunState {
  const again = end.aborted || (end.committed && end.unfilled);
  return {
    ...state,
    fill: false,
    scanDue: state.scanDue || (end.aborted && end.scan),
    fillDue: state.fillDue || again,
  };
}

/**
 * This tab may crawl. A scope sync is due once the interval since the last one passed; `waitMs` is how long until then,
 * `null` when it is due now or never, as in visitor mode.
 */
export function led(state: RunState, now: number, intervalMs: number): { state: RunState; waitMs: number | null } {
  const next = { ...state, leading: true };
  if (state.seed === null) return { state: { ...next, syncDue: false }, waitMs: null };
  const since = state.lastSyncAt === null ? Infinity : now - state.lastSyncAt;
  if (since >= intervalMs) return { state: { ...next, syncDue: true }, waitMs: null };
  return { state: next, waitMs: intervalMs - since };
}

/** This tab stops crawling: the running work ends on its own, and nothing new starts. */
export const steppedDown = (state: RunState): RunState => ({ ...state, leading: false, syncDue: false });

/** The interval since the last scope sync passed. */
export const intervalElapsed = (state: RunState): RunState => ({ ...state, syncDue: true });
