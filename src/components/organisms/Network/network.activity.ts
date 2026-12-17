import type { Activity, ActivitySample } from '@/libs/indexer';

/** Items a person can picture: events read from streams and files fetched, per second. */
export const itemsOf = ({ events, files }: Pick<ActivitySample, 'events' | 'files'>): number => events + files;

/** The last `seconds` of the activity, oldest first. */
export const lastSeconds = (activity: Activity, seconds: number): ActivitySample[] => activity.samples.slice(-seconds);

/** The rate the monitor shows: the last whole second's items, events and files together. */
export function currentRate(samples: readonly ActivitySample[]): ActivitySample | null {
  return samples.length === 0 ? null : samples[samples.length - 1];
}

/** Seconds the rates on screen average over: one second alone jumps between bursts and zero. */
const RATE_SECONDS = 5;

/** The mean per second of `pick` over the last `RATE_SECONDS`, every rate on screen over the same seconds. */
export function recentRate(samples: readonly ActivitySample[], pick: (sample: ActivitySample) => number): number {
  const recent = samples.slice(-RATE_SECONDS);
  if (recent.length === 0) return 0;
  return recent.reduce((sum, sample) => sum + pick(sample), 0) / recent.length;
}

/** Whether anything was counted in these seconds. */
export const anyActivity = (samples: readonly ActivitySample[]): boolean =>
  samples.some(({ requests, events, files }) => requests + events + files > 0);

/** A scale's top at or above `peak` that reads well on an axis: 1, 2, 5, 10, 20, 50, ... */
export function niceMax(peak: number): number {
  if (peak <= 1) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(peak));
  for (const step of [1, 2, 5, 10]) {
    if (peak <= step * magnitude) return step * magnitude;
  }
  return 10 * magnitude;
}

/** The share of a chart's height its tallest second may take: the rest is headroom, so a peak never meets the top. */
const PEAK_ROOM = 0.8;

/** A chart's top for its data: a round number with headroom over the peak, scaled to what the window holds. */
export const chartMax = (peak: number): number => niceMax(peak / PEAK_ROOM);

/**
 * The line and the filled area under it of `values` over a `width` by `height` box, the last value at the right edge,
 * one step per value, `max` at the top. Both are SVG path data; an empty series draws a flat line at the bottom.
 */
export function chartPaths(values: readonly number[], width: number, height: number, max: number) {
  const series = values.length >= 2 ? values : [values[0] ?? 0, values[0] ?? 0];
  const step = width / (series.length - 1);
  const points = series.map((value, i) => {
    const x = i * step;
    const y = height - (Math.min(value, max) / max) * height;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = `M${points.join('L')}`;
  const area = `${line}L${width},${height}L0,${height}Z`;
  return { line, area, step };
}
