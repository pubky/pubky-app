import { IndexerAbortedError, RateLimitedError, RequestTimeoutError } from './indexer.errors';

/** Runs `callback` after `ms` and returns the function that cancels it. */
export type Schedule = (callback: () => void, ms: number) => () => void;

export const timerSchedule: Schedule = (callback, ms) => {
  const timer = setTimeout(callback, ms);
  return () => clearTimeout(timer);
};

/**
 * Main-thread time any work of the index runs before it lets the browser take input and paint: a phone at a quarter
 * of a laptop's speed turns it into about 30 ms, under the 50 ms of a long task.
 */
export const SLICE_MS = 8;

/**
 * When the slice under way started: at the first check of a task, kept until the next task clears it. That task runs on
 * its own, so the start lasts through the current task and at worst into a later one, which ends a slice early, never
 * late. Resuming from a yield never starts a slice: a host that runs due timers back to back in one turn, as Node does,
 * would otherwise give each continuation it resumes a slice of its own within that one turn.
 */
let sliceStart: number | null = null;

/**
 * The next task, queued behind the page's own: `scheduler.postTask` where there is one, else the next macrotask. A
 * continuation that resumed ahead of them (`scheduler.yield`) held the page's renders and answers back for as long as
 * the index had work. The slice ends the same way the yields wait, so a continuation never resumes ahead of the end of
 * its slice.
 */
function nextTask(): Promise<void> {
  const { scheduler } = globalThis as { scheduler?: { postTask?: (task: () => void) => Promise<void> } };
  if (typeof scheduler?.postTask === 'function') return scheduler.postTask(() => undefined);
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function sliceStartedAt(now: number): number {
  if (sliceStart === null) {
    sliceStart = now;
    void nextTask().then(() => {
      sliceStart = null;
    });
  }
  return sliceStart;
}

const inputPending = (): boolean => {
  const scheduling = (globalThis as { navigator?: { scheduling?: { isInputPending?: () => boolean } } }).navigator
    ?.scheduling;
  return typeof scheduling?.isInputPending === 'function' && scheduling.isInputPending();
};

/**
 * Lets the browser take input and paint before going on. Real time: it is about the main thread, whatever clock the
 * caller reads.
 */
export async function yieldToBrowser(): Promise<void> {
  await nextTask();
}

/**
 * The longest work nobody waits for waits for an idle period: a page that never idles, as one a test runner drives,
 * still gets it, and a first render of a few seconds still goes first.
 */
export const IDLE_WAIT_MAX_MS = 2000;

/**
 * Resolves in the host's next idle period (`requestIdleCallback`), at most `IDLE_WAIT_MAX_MS` later, or at once when
 * `signal` fires or the host tells no idle periods. Work nobody waits for runs there, so the page's own, a navigation
 * or a first render, goes first.
 */
export function whenIdle(signal?: AbortSignal): Promise<void> {
  const { requestIdleCallback: request, cancelIdleCallback: cancel } = globalThis as {
    requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number;
    cancelIdleCallback?: (handle: number) => void;
  };
  if (typeof request !== 'function' || signal?.aborted === true) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      cancel?.call(globalThis, handle);
      resolve();
    };
    const handle = request.call(
      globalThis,
      () => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      },
      { timeout: IDLE_WAIT_MAX_MS },
    );
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Whether the slice is spent: `SLICE_MS` of the thread used by the task under way, or input waiting where it shows. */
function sliceSpent(): boolean {
  const now = performance.now();
  const spent = now - sliceStartedAt(now);
  if (spent >= SLICE_MS) return true;
  // Asking costs more than the clock: at most once a millisecond.
  if (now - inputAskedAt < 1) return false;
  inputAskedAt = now;
  return inputPending();
}

let inputAskedAt = Number.NEGATIVE_INFINITY;

/**
 * The one scheduler of the index's main-thread work: a loop over many items awaits it between items, and it yields
 * once the slice is spent. Every stage shares the slice, so two stages in one task never add up past it.
 */
export async function yieldIfSpent(): Promise<void> {
  if (sliceSpent()) await yieldToBrowser();
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new IndexerAbortedError({ cause: signal.reason });
}

/** Resolves after `ms` on `schedule`, or rejects with `IndexerAbortedError` as soon as `signal` fires. */
export function sleep(ms: number, signal?: AbortSignal, schedule: Schedule = timerSchedule): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new IndexerAbortedError({ cause: signal.reason }));
      return;
    }
    const onAbort = () => {
      cancel();
      reject(new IndexerAbortedError({ cause: signal?.reason }));
    };
    const cancel = schedule(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Settles as `promise` does, or rejects with `IndexerAbortedError` as soon as `signal` fires. */
export function untilAborted<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (signal === undefined) return promise;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new IndexerAbortedError({ cause: signal.reason }));
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

/**
 * Runs `call` with a signal that aborts after `ms`, rejecting with `RequestTimeoutError`, or when `signal` fires,
 * rejecting with `IndexerAbortedError`. Either settles at once, so a call that ignores its signal and never returns
 * holds up nobody; its late outcome is dropped.
 */
export function withDeadline<T>(
  call: (signal: AbortSignal) => Promise<T>,
  ms: number,
  schedule: Schedule,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new IndexerAbortedError({ cause: signal.reason }));
      return;
    }
    const controller = new AbortController();
    let cancelTimer: () => void = () => undefined;
    function cleanUp() {
      cancelTimer();
      signal?.removeEventListener('abort', onAbort);
    }
    function end(error: Error) {
      cleanUp();
      controller.abort(error);
      reject(error);
    }
    function onAbort() {
      end(new IndexerAbortedError({ cause: signal?.reason }));
    }
    cancelTimer = schedule(() => end(new RequestTimeoutError(ms)), ms);
    signal?.addEventListener('abort', onAbort, { once: true });
    let pending: Promise<T>;
    try {
      pending = call(controller.signal);
    } catch (error) {
      pending = Promise.reject(error);
    }
    pending.then(
      (value) => {
        cleanUp();
        resolve(value);
      },
      (error: unknown) => {
        cleanUp();
        reject(error);
      },
    );
  });
}

/**
 * Maps `items` with at most `limit` calls in flight, results in input order. After the first rejection no new
 * call starts and the whole map rejects with it.
 */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < items.length) {
      const i = next;
      next += 1;
      try {
        results[i] = await fn(items[i]);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return results;
}

/**
 * Foreground calls answer what someone waits for; background calls keep what is shown current; idle calls fetch what
 * shows after it, such as the files of records that never hold up a page.
 */
export type Priority = 'foreground' | 'background' | 'idle';

const PRIORITIES: readonly Priority[] = ['foreground', 'background', 'idle'];

export interface RequestGate {
  /**
   * Runs `call` once its key has a free slot and its route is open, or rejects with `IndexerAbortedError` if `signal`
   * fires while it waits. Within a priority a lower `rank` goes first, as the nearer hop of a scope sync. A call that
   * started runs to its end: the gate never interrupts one for another.
   */
  run<T>(
    key: string,
    priority: Priority,
    call: () => Promise<T>,
    signal?: AbortSignal,
    route?: string,
    rank?: number,
  ): Promise<T>;
  /** Paces the key's route as a refusal of a call started at `startedAt` would. */
  slow(key: string, route: string, startedAt: number): void;
}

/** How the gate tells time and waits, injected so tests control both. */
interface GateClock {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

/** The pace of a route once a server refused it: the next start allowed, the gap between starts, the refusal. */
interface Pace {
  next: number;
  spacing: number;
  refusedAt: number;
  /**
   * Whether the server said so with a 429. A refusal guessed from a failure may be the failing call's own, so a call
   * started after it that answers ends the pace: the route was open.
   */
  stated: boolean;
}

/** The first gap between starts after a refusal, doubled by each refusal of a call started after the last one. */
const PACE_FIRST_MS = 1000;
const PACE_MAX_MS = 8 * 1000;
/** A full token bucket of any per-minute quota refills within a minute: past it without a refusal, the pace ends. */
const PACE_CALM_MS = 60 * 1000;
/**
 * The longest a call waits for its route to open: a server that names a longer wait refuses the call at once, so whoever
 * waits on it hears so rather than a queue that does not move.
 */
const CLOSED_MAX_MS = 30 * 1000;

/**
 * Admits at most `limit` calls per key at once, in arrival order within a rank of a priority, foreground first. A
 * background call starts only while no foreground call is ready to, and an idle call only while no call of either
 * waits, and while one runs only in the slots past the two kept for them: a crawl's next request follows its last
 * one and finds a slot, and the fill is not held back for the whole of every periodic sync. Background and idle calls
 * leave one slot free when there are two or more, so a foreground call arriving while the others run starts at once.
 *
 * A call rejected with `RateLimitedError` closes its key's route for every call of it, until the wait the server
 * named or else the route's gap, and from then on its calls start one per gap: a server's token bucket refills one
 * token at a time, and a refusal says it is empty. `slow` paces the route the same way for a refusal the caller tells
 * from a failure. Each refusal of a call that started after the last one doubles the gap, up to its max; calls that
 * were in flight together count once. A minute without one ends the pace, and so does, for a pace only `slow` set, an
 * answer of a call started after it. A route closed for longer than `CLOSED_MAX_MS` refuses its calls at once.
 */
export function createRequestGate(limit: number, clock: GateClock = { now: Date.now, sleep }): RequestGate {
  interface Waiting {
    route: string;
    rank: number;
    start: () => void;
    turnAway: (waitMs: number) => void;
  }
  interface Lane {
    active: number;
    /** Of those, the calls that are not idle. */
    busy: number;
    waiting: Record<Priority, Waiting[]>;
    paces: Map<string, Pace>;
    /** When a drain is scheduled for a paced call, if one is. */
    wakeAt: number | null;
  }
  const backgroundLimit = Math.max(1, limit - 1);
  const lanes = new Map<string, Lane>();
  const laneOf = (key: string): Lane => {
    const known = lanes.get(key);
    if (known !== undefined) return known;
    const lane: Lane = {
      active: 0,
      busy: 0,
      waiting: { foreground: [], background: [], idle: [] },
      paces: new Map(),
      wakeAt: null,
    };
    lanes.set(key, lane);
    return lane;
  };
  /** When the route may start a call next; the pace ends once calm. */
  const dueAt = (lane: Lane, route: string, now: number): number => {
    const pace = lane.paces.get(route);
    if (pace === undefined) return now;
    if (now - pace.refusedAt >= PACE_CALM_MS) {
      lane.paces.delete(route);
      return now;
    }
    return pace.next;
  };
  const drain = (lane: Lane) => {
    const now = clock.now();
    let wake: number | null = null;
    for (const rank of PRIORITIES) {
      const queue = lane.waiting[rank];
      const cap = rank === 'foreground' ? limit : backgroundLimit;
      let ready = false;
      for (let i = 0; i < queue.length;) {
        const due = dueAt(lane, queue[i].route, now);
        if (due - now > CLOSED_MAX_MS) {
          queue.splice(i, 1)[0].turnAway(due - now);
          continue;
        }
        if (due > now) {
          wake = wake === null || due < wake ? due : wake;
          i += 1;
          continue;
        }
        if (lane.active >= cap || (rank === 'idle' && lane.busy > 0 && lane.active >= limit - 2)) {
          ready = true;
          break;
        }
        const [entry] = queue.splice(i, 1);
        const pace = lane.paces.get(entry.route);
        if (pace !== undefined) pace.next = now + pace.spacing;
        entry.start();
      }
      if (ready) break;
    }
    if (wake !== null && (lane.wakeAt === null || wake < lane.wakeAt)) {
      const at = wake;
      lane.wakeAt = at;
      void clock.sleep(at - now).then(() => {
        if (lane.wakeAt === at) lane.wakeAt = null;
        drain(lane);
      });
    }
  };
  const refuse = (lane: Lane, route: string, startedAt: number, retryAfterMs: number | undefined, stated: boolean) => {
    const now = clock.now();
    const known = lane.paces.get(route);
    // In flight before the last refusal: that one already said the bucket was empty.
    if (known !== undefined && startedAt <= known.refusedAt && now - known.refusedAt < PACE_CALM_MS) return;
    const spacing = known === undefined ? PACE_FIRST_MS : Math.min(known.spacing * 2, PACE_MAX_MS);
    lane.paces.set(route, {
      spacing,
      refusedAt: now,
      next: now + (retryAfterMs ?? spacing),
      stated: stated || known?.stated === true,
    });
  };
  const answered = (lane: Lane, route: string, startedAt: number) => {
    const pace = lane.paces.get(route);
    if (pace !== undefined && !pace.stated && startedAt > pace.refusedAt) lane.paces.delete(route);
  };
  return {
    slow(key, route, startedAt) {
      const lane = laneOf(key);
      refuse(lane, route, startedAt, undefined, false);
      drain(lane);
    },
    run<T>(
      key: string,
      priority: Priority,
      call: () => Promise<T>,
      signal?: AbortSignal,
      route = '',
      rank = 0,
    ): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        if (signal?.aborted) {
          reject(new IndexerAbortedError({ cause: signal.reason }));
          return;
        }
        const lane = laneOf(key);
        const waiting = lane.waiting[priority];
        const onAbort = () => {
          waiting.splice(waiting.indexOf(entry), 1);
          reject(new IndexerAbortedError({ cause: signal?.reason }));
        };
        const turnAway = (waitMs: number) => {
          signal?.removeEventListener('abort', onAbort);
          reject(new RateLimitedError(key, waitMs));
        };
        const entry: Waiting = { route, rank, start, turnAway };
        function start() {
          signal?.removeEventListener('abort', onAbort);
          lane.active += 1;
          if (priority !== 'idle') lane.busy += 1;
          const startedAt = clock.now();
          let pending: Promise<T>;
          try {
            pending = call();
          } catch (error) {
            pending = Promise.reject(error);
          }
          void pending
            .then(
              (value) => {
                answered(lane, route, startedAt);
                resolve(value);
              },
              (error: unknown) => {
                if (error instanceof RateLimitedError) refuse(lane, route, startedAt, error.retryAfterMs, true);
                reject(error);
              },
            )
            .finally(() => {
              lane.active -= 1;
              if (priority !== 'idle') lane.busy -= 1;
              drain(lane);
            });
        }
        const after = waiting.findIndex((other) => other.rank > rank);
        waiting.splice(after === -1 ? waiting.length : after, 0, entry);
        signal?.addEventListener('abort', onAbort, { once: true });
        drain(lane);
      });
    },
  };
}

export function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
