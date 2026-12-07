// Main-thread work counted, not timed: the collection operations a piece of code runs, the same count on any machine
// under any load. Iterating a collection is not counted, so this is a lower bound of the work, never noise. Node only.

type Counted = (this: unknown, a?: unknown, b?: unknown) => unknown;

const COUNTED: ReadonlyArray<readonly [object, readonly string[]]> = [
  [Map.prototype, ['get', 'set', 'has', 'delete']],
  [Set.prototype, ['add', 'has', 'delete']],
];

/** Counts every `Map` and `Set` operation until `restore`, but those run inside `uncounted`. */
export function countOps() {
  const work = { ops: 0 };
  let paused = 0;
  const undo: Array<() => void> = [];
  for (const [proto, names] of COUNTED) {
    const methods = proto as Record<string, Counted>;
    for (const name of names) {
      const real = methods[name];
      methods[name] = function counted(this: unknown, a?: unknown, b?: unknown) {
        if (paused === 0) work.ops += 1;
        return real.call(this, a, b);
      };
      undo.push(() => {
        methods[name] = real;
      });
    }
  }
  /** Runs `call` without counting its synchronous work, as of a fake network or disk standing in for another thread. */
  const uncounted = <T>(call: () => T): T => {
    paused += 1;
    try {
      return call();
    } finally {
      paused -= 1;
    }
  };
  const restore = () => {
    for (const step of undo) step();
  };
  return { work, uncounted, restore };
}

/** The operations `call` runs. */
export function opsOf<T>(call: () => T): { value: T; ops: number } {
  const { work, restore } = countOps();
  try {
    const value = call();
    return { value, ops: work.ops };
  } finally {
    restore();
  }
}

/**
 * What a counted operation costs in Node, with the work around it that goes uncounted: the longest turn of the
 * production-sized first read (`socialIndexer.mainThread.test.ts`) ran about 15 ms on a laptop and counts about 30,000.
 * The clock charges it, so the index ends a slice after so much work on any machine.
 */
export const MS_PER_OP = 0.0005;

/** A long task, 50 ms, in operations. */
export const LONG_TASK_OPS = 50 / MS_PER_OP;

/**
 * The page's clock reads the work done, `MS_PER_OP` an operation, so the index's slices end after so much work on any
 * machine; `turns.most` is the most work one turn of Node's loop ran, a probe between turns counting it. A turn holds
 * every continuation due, so it is at least a browser's task.
 */
export function workPerTurn() {
  const { work, uncounted, restore } = countOps();
  const realNow = performance.now;
  performance.now = () => work.ops * MS_PER_OP;
  const turns = { most: 0, count: 0 };
  let from = work.ops;
  let probing = true;
  const probe = () => {
    turns.most = Math.max(turns.most, work.ops - from);
    turns.count += 1;
    from = work.ops;
    if (probing) setImmediate(probe);
  };
  setImmediate(probe);
  const stop = () => {
    probing = false;
    performance.now = realNow;
    restore();
  };
  return { turns, work, uncounted, stop };
}

/**
 * Answers after `ms`, each in a turn of Node's loop of its own, as a fetch's answer comes in a task of its own: Node runs
 * every due timer in one turn, where a browser runs each as a task, so due answers are handed over one per turn and a
 * probe between turns sees the tasks a browser would.
 */
export function answersInTasks() {
  const due: Array<() => void> = [];
  const handOver = () => {
    due.shift()?.();
    if (due.length > 0) setImmediate(handOver);
  };
  return <T>(value: () => Promise<T>, ms = 1) =>
    new Promise<T>((resolve, reject) =>
      setTimeout(() => {
        due.push(() => void value().then(resolve, reject));
        if (due.length === 1) setImmediate(handOver);
      }, ms),
    );
}
