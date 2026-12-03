import type { Domain } from './domain.types';

const DAY_MS = 24 * 60 * 60 * 1000;
const MICROS_PER_MS = BigInt(1000);

/** Where a window of `windowDays` starts at `nowMs`. */
export const windowStartOf = (nowMs: number, windowDays: number): number => nowMs - windowDays * DAY_MS;

/**
 * Whether the record is history to a window starting at `startMs`: one of a windowed group whose path dates it before
 * the start, such as the copy of an old post a move to another tree writes today. Its event is read and committed with
 * the window it was written in; its file is fetched only by a backfill. A record its path does not date belongs to the
 * window its write lies in.
 */
export function isHistory<D>(domain: Domain<D>, group: string, path: string, startMs: number): boolean {
  if (!domain.groups.some(({ id, history }) => id === group && history === 'window')) return false;
  const micros = domain.timeOfPath(path);
  return micros !== null && micros < BigInt(Math.floor(startMs)) * MICROS_PER_MS;
}
