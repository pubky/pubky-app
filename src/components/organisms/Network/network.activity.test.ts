import { describe, expect, it } from 'vitest';
import {
  chartMax,
  chartPaths,
  formatByteRate,
  formatItemRate,
  formatRate,
  itemsOf,
  monitorRate,
  niceMax,
  recentRate,
} from './network.activity';

describe('network activity', () => {
  it('counts events and files as items', () => {
    expect(itemsOf({ events: 30, files: 4 })).toBe(34);
  });

  it('writes rates short enough for a pill', () => {
    expect(formatRate(34)).toBe('34/s');
    expect(formatRate(0.4)).toBe('0.4/s');
    expect(formatRate(0)).toBe('0/s');
    expect(formatRate(1250)).toBe('1.3k/s');
    expect(formatRate(23_000)).toBe('23k/s');
    expect(formatByteRate(2048)).toBe('2 KB/s');
  });

  it('writes the items rate with its unit everywhere', () => {
    expect(formatItemRate(0.4)).toBe('0.4 items/s');
    expect(formatItemRate(1)).toBe('1 item/s');
    expect(formatItemRate(1250)).toBe('1.3k items/s');
  });

  it('puts the scale’s top at a round number above the peak, scaled to the data, with headroom', () => {
    expect([0, 1, 3, 7, 11, 34, 120, 999].map(niceMax)).toEqual([1, 1, 5, 10, 20, 50, 200, 1000]);
    // The peak takes at most four fifths of the height.
    expect([1, 4, 8, 10, 40].map(chartMax)).toEqual([2, 5, 10, 20, 50]);
  });

  it('draws the newest value at the right edge and fills under the line', () => {
    const { line, area } = chartPaths([0, 5, 10], 100, 50, 10);
    expect(line).toBe('M0.0,50.0L50.0,25.0L100.0,0.0');
    expect(area).toBe('M0.0,50.0L50.0,25.0L100.0,0.0L100,50L0,50Z');
    expect(chartPaths([], 100, 50, 10).line).toBe('M0.0,50.0L100.0,50.0');
  });

  it('averages a rate over the last five seconds, so a burst and a pause read as one pace', () => {
    const second = (events: number) => ({ at: 0, requests: 0, events, files: 0, bytes: 0 });
    expect(recentRate([0, 0, 50, 0, 10, 0].map(second), itemsOf)).toBe(12);
    expect(recentRate([], itemsOf)).toBe(0);
    // Two requests in five seconds are a rate, not nothing beside the bytes they brought.
    expect(
      formatRate(
        recentRate(
          [0, 0, 1, 0, 1].map((requests) => ({ ...second(0), requests })),
          (s) => s.requests,
        ),
      ),
    ).toBe('0.4/s');
  });

  it('shows requests out as work while reading, and no figure in any other state', () => {
    const quiet = Array.from({ length: 40 }, () => ({ at: 0, requests: 0, events: 0, files: 0, bytes: 0 }));
    const activity = (open: number) => ({ from: 'this' as const, samples: quiet, totals: quiet[0], since: 0, open });
    expect(monitorRate(activity(3), true)).toBe('3 pending');
    expect(monitorRate(activity(0), true)).toBe('0 items/s');
    expect(monitorRate(activity(0), false)).toBeNull();
    // A page's own reads while up to date or paused are no reading
    expect(monitorRate(activity(3), false)).toBeNull();
    const busy = quiet.map((sample) => ({ ...sample, events: 5 }));
    expect(monitorRate({ ...activity(0), samples: busy }, false)).toBeNull();
  });
});
