import type { Cursor } from './indexer.types';

/** One write of a homeserver whose path claims its time: its cursor and that time. */
export interface TimeSample {
  cursor: Cursor;
  ms: number;
}

const HOUR_MS = 60 * 60 * 1000;
/**
 * How far past the reader's clock a date still counts. A date past it was claimed by a clock running ahead, as no write
 * the reader can see happened after its own now; within it, the writer's clock or the reader's may be off. Keeping a
 * date a few minutes ahead can only raise the envelope, which reads more and never less.
 */
export const CLOCK_SKEW_MS = 5 * 60 * 1000;
/** Hours a stored clock keeps, the newest: 83 days, more than any window. */
const CLOCK_MAX_HOURS = 2000;

const byCursor = (a: TimeSample, b: TimeSample): number =>
  a.cursor < b.cursor ? -1 : a.cursor > b.cursor ? 1 : a.ms - b.ms;

/** Whether a sample read at `nowMs` counts: one dated past it, beyond the skew, was claimed by a clock running ahead. */
export const isOnTime = (sample: TimeSample, nowMs: number): boolean => sample.ms <= nowMs + CLOCK_SKEW_MS;

/**
 * The lower envelope of a homeserver's write times: of the samples sorted by cursor, each one dated later than every
 * sample below it. A write cannot happen before the time its path claims, on an honest clock, and cursors grow with
 * time, so the log at a cursor is at least as late as the latest date at or below it. A date proves nothing in the
 * other direction: a copy, an edit or a backdated id carries an old date at a new cursor, so it never raises the
 * envelope, and no number of them lowers it: one honest sample below a burst outweighs the whole burst. A sample not
 * on time at `nowMs` is left out.
 */
export function buildTimeTable(samples: Iterable<TimeSample>, nowMs = Number.POSITIVE_INFINITY): TimeSample[] {
  const sorted = [...samples].filter((sample) => isOnTime(sample, nowMs)).sort(byCursor);
  const table: TimeSample[] = [];
  for (const sample of sorted) {
    if (table.length === 0 || sample.ms > table[table.length - 1].ms) table.push(sample);
  }
  return table;
}

/**
 * The estimated time of an event at `cursor`: interpolated between the nearest samples below and above, the
 * nearest sample's time past either end, `null` without samples.
 */
export function estimateMs(table: readonly TimeSample[], cursor: Cursor): number | null {
  if (table.length === 0) return null;
  let low = 0;
  let high = table.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (table[middle].cursor < cursor) low = middle + 1;
    else high = middle;
  }
  if (low === table.length) return table[table.length - 1].ms;
  const above = table[low];
  if (low === 0 || above.cursor === cursor) return above.ms;
  const below = table[low - 1];
  const fraction = Number(cursor - below.cursor) / Number(above.cursor - below.cursor);
  return Math.round(below.ms + (above.ms - below.ms) * fraction);
}

/**
 * Where the part of the log written from `ms` on begins: the cursor of the envelope's newest sample dated before `ms`,
 * `null` while none is, as what was written at `ms` may then lie below everything the table knows. Every write at or
 * after `ms` lies above it as long as that sample was written when it says: nothing is assumed of the writes between
 * it and the next sample, so they are read whole. Its error reads more, by the writes between it and the true start.
 */
export function cursorAt(table: readonly TimeSample[], ms: number): Cursor | null {
  let low = 0;
  let high = table.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (table[middle].ms < ms) low = middle + 1;
    else high = middle;
  }
  return low === 0 ? null : table[low - 1].cursor;
}

/**
 * A stored clock with new samples: per hour of the dates, the sample at the lowest cursor, the one that bounds the
 * envelope from below, for the newest `CLOCK_MAX_HOURS` hours. Its envelope is never an hour below the one of every
 * sample, and what it leaves out (a later cursor of an hour kept, an hour older than those kept) only lowers it.
 */
export function mergeClock(stored: readonly TimeSample[], added: readonly TimeSample[]): TimeSample[] {
  const byHour = new Map<number, TimeSample>();
  for (const { cursor, ms } of [...stored, ...added]) {
    const hour = Math.floor(ms / HOUR_MS);
    const kept = byHour.get(hour);
    if (kept === undefined || byCursor({ cursor, ms }, kept) < 0) byHour.set(hour, { cursor, ms });
  }
  return [...byHour]
    .sort(([a], [b]) => b - a)
    .slice(0, CLOCK_MAX_HOURS)
    .map(([, sample]) => sample)
    .sort(byCursor);
}
