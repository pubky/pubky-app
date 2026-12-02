import type { Activity, ActivitySample } from '@/libs/indexer';
import { formatBytes, formatCount } from './network.format';

/** Items a person can picture: events read from streams and files fetched, per second. */
export const itemsOf = ({ events, files }: Pick<ActivitySample, 'events' | 'files'>): number => events + files;

/** The last `seconds` of the activity, oldest first. */
export const lastSeconds = (activity: Activity, seconds: number): ActivitySample[] => activity.samples.slice(-seconds);

/** The rate the monitor shows: the last whole second's items, events and files together. */
export function currentRate(samples: readonly ActivitySample[]): ActivitySample | null {
  return samples.length === 0 ? null : samples[samples.length - 1];
}

/** Seconds the rates on screen average over: one second alone jumps between bursts and zero. */
export const RATE_SECONDS = 5;

/** The mean per second of `pick` over the last `RATE_SECONDS`, rounded. */
export function recentRate(samples: readonly ActivitySample[], pick: (sample: ActivitySample) => number): number {
  const recent = samples.slice(-RATE_SECONDS);
  if (recent.length === 0) return 0;
  return Math.round(recent.reduce((sum, sample) => sum + pick(sample), 0) / recent.length);
}

/** Whether anything was counted in these seconds. */
export const anyActivity = (samples: readonly ActivitySample[]): boolean =>
  samples.some(({ requests, events, files }) => requests + events + files > 0);

/** "34/s", "1.2k/s": a rate short enough for a pill. */
export function formatRate(perSecond: number): string {
  if (perSecond < 1000) return `${formatCount(perSecond)}/s`;
  return `${(perSecond / 1000).toFixed(perSecond < 10_000 ? 1 : 0)}k/s`;
}

export const formatByteRate = (bytesPerSecond: number): string => `${formatBytes(bytesPerSecond)}/s`;

/** A scale's top above `peak` that reads well on an axis: 10, 20, 50, 100, 200, ... */
export function niceMax(peak: number): number {
  const floor = 10;
  if (peak <= floor) return floor;
  const magnitude = 10 ** Math.floor(Math.log10(peak));
  for (const step of [1, 2, 5, 10]) {
    if (peak <= step * magnitude) return step * magnitude;
  }
  return 10 * magnitude;
}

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
