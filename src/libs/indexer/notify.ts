import type { Schedule } from './concurrency';

/** How often listeners of the library hear of changes and status at most. */
export const NOTIFY_MS = 250;

/** What `coalesced` gives: `tell` a value, `flush` what is pending now, `cancel` it. */
export interface Coalesced<T> {
  tell(value: T): void;
  flush(): void;
  cancel(): void;
}

/**
 * Delivers what is told at most once per `intervalMs`: a value waits for the end of the interval it was told in, folded
 * with every other told meanwhile (`fold`), so a burst costs its listeners one delivery, the latest, and the last value
 * is never dropped. The interval runs on `schedule`, never an animation frame, which a hidden tab or a worker never
 * gets.
 */
export function coalesced<T>(
  deliver: (value: T) => void,
  { schedule, intervalMs = NOTIFY_MS, fold }: { schedule: Schedule; intervalMs?: number; fold: (a: T, b: T) => T },
): Coalesced<T> {
  let pending: { value: T } | null = null;
  let cancelTimer: (() => void) | null = null;
  const flush = () => {
    cancelTimer?.();
    cancelTimer = null;
    if (pending === null) return;
    const { value } = pending;
    pending = null;
    deliver(value);
  };
  return {
    tell(value) {
      pending = pending === null ? { value } : { value: fold(pending.value, value) };
      cancelTimer ??= schedule(flush, intervalMs);
    },
    flush,
    cancel() {
      cancelTimer?.();
      cancelTimer = null;
      pending = null;
    },
  };
}
