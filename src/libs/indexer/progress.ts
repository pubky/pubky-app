import type { Count, CrawlProgress } from './crawler.types';

/**
 * One hop of a scope sync: its users, fixed when it starts, and those whose graph, and whose window, was read; `partial`
 * is how far back the window reads of those still reading reached, in people, which moves the share alone.
 */
export interface HopWork {
  users: number;
  full: number;
  window: number;
  partial: number;
}

const share = (part: number, whole: number) => (whole === 0 ? 1 : Math.min(part, whole) / whole);

/**
 * The progress of a scope sync's pass that reached `hops` and reads `reach` steps at most. A hop's graph and window
 * weigh half its step each, so a step moves as either read lands; the steps it never reached are done once
 * `traversing` ends, as no hop holds anyone further. The share is `null` until the pass is `measured`: it reached a
 * step with someone left to read, or ended.
 */
export function scopeProgressOf(
  {
    traversing,
    again,
    measured,
    hops,
  }: { traversing: boolean; again: boolean; measured: boolean; hops: readonly HopWork[] },
  reach: number,
  files: Count,
): CrawlProgress {
  const steps = hops.map(({ users, full, window }) => ({ done: Math.min(full, window, users), total: users }));
  const reached = hops.reduce(
    (sum, { users, full, window, partial }) => sum + (share(full, users) + share(window + partial, users)) / 2,
    0,
  );
  const unreached = traversing ? 0 : Math.max(0, reach - hops.length);
  return {
    traversing,
    again,
    steps,
    reach,
    share: measured ? Math.min(1, (reached + unreached) / reach) : null,
    files,
  };
}
