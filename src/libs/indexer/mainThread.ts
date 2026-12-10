/** How far back the main thread's numbers reach. */
const WINDOW_MS = 5 * 60 * 1000;

/** The page's main thread over the last 5 minutes, from the browser's long task entries (tasks over 50 ms). */
export interface MainThread {
  /** How far back the numbers reach, ms: since watching started, at most 5 minutes. */
  windowMs: number;
  longTasks: number;
  longestTaskMs: number;
  /** The share of the window spent in long tasks, 0 to 1. */
  longTaskShare: number;
}

interface Watch {
  since: number;
  tasks: Array<{ at: number; ms: number }>;
}

let watch: Watch | null | undefined;

/** Starts watching once per page, where the browser reports long tasks; `null` where it does not, as in a worker. */
function started(): Watch | null {
  if (watch !== undefined) return watch;
  watch = null;
  const Observer = (globalThis as { PerformanceObserver?: typeof PerformanceObserver }).PerformanceObserver;
  if (Observer === undefined || !(Observer.supportedEntryTypes ?? []).includes('longtask')) return watch;
  const watching: Watch = { since: performance.now(), tasks: [] };
  new Observer((list) => {
    for (const entry of list.getEntries()) watching.tasks.push({ at: entry.startTime, ms: entry.duration });
    const from = performance.now() - WINDOW_MS;
    while (watching.tasks.length > 0 && watching.tasks[0].at < from) watching.tasks.shift();
  }).observe({ type: 'longtask', buffered: true });
  watch = watching;
  return watch;
}

/** Begins watching, so that a later `mainThread` covers the time since. */
export const watchMainThread = (): void => void started();

/** The main thread's long tasks over the last 5 minutes, `null` where the browser does not report them. */
export function mainThread(): MainThread | null {
  const watching = started();
  if (watching === null) return null;
  const now = performance.now();
  const from = Math.max(watching.since, now - WINDOW_MS);
  const tasks = watching.tasks.filter(({ at, ms }) => at + ms > from);
  // Only the part of a task inside the window counts toward the share.
  const busy = tasks.reduce((sum, { at, ms }) => sum + Math.max(0, Math.min(at + ms, now) - Math.max(at, from)), 0);
  const windowMs = Math.max(now - from, 1);
  return {
    windowMs: Math.round(windowMs),
    longTasks: tasks.length,
    longestTaskMs: Math.round(tasks.reduce((most, { ms }) => Math.max(most, ms), 0)),
    longTaskShare: Math.round((busy / windowMs) * 1000) / 1000,
  };
}
