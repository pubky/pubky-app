import type { Count, CrawlProgress } from './crawler.types';

/** One hop of a scope sync: its users, fixed when it starts, and those whose graph, and whose window, was read. */
export interface HopWork {
  users: number;
  full: number;
  window: number;
}

const share = (part: number, whole: number) => (whole === 0 ? 1 : Math.min(part, whole) / whole);

/**
 * The progress of a scope sync that reached `hops` and reads `reach` steps at most. A hop's graph and window weigh
 * half its step each, so a step moves as either read lands; the steps it never reached are done once `traversing`
 * ends, as no hop holds anyone further.
 */
export function scopeProgressOf(
  { traversing, hops }: { traversing: boolean; hops: readonly HopWork[] },
  reach: number,
  files: Count,
): CrawlProgress {
  const steps = hops.map(({ users, full, window }) => ({ done: Math.min(full, window, users), total: users }));
  const reached = hops.reduce(
    (sum, { users, full, window }) => sum + (share(full, users) + share(window, users)) / 2,
    0,
  );
  const unreached = traversing ? 0 : Math.max(0, reach - hops.length);
  return { traversing, steps, reach, share: Math.min(1, (reached + unreached) / reach), files };
}
