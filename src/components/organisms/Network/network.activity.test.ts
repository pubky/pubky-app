import { describe, expect, it } from 'vitest';
import { chartPaths, formatByteRate, formatRate, itemsOf, niceMax, recentRate } from './network.activity';

describe('network activity', () => {
  it('counts events and files as items', () => {
    expect(itemsOf({ events: 30, files: 4 })).toBe(34);
  });

  it('writes rates short enough for a pill', () => {
    expect(formatRate(34)).toBe('34/s');
    expect(formatRate(1250)).toBe('1.3k/s');
    expect(formatRate(23_000)).toBe('23k/s');
    expect(formatByteRate(2048)).toBe('2 KB/s');
  });

  it('puts the scale’s top at a round number above the peak, ten at least', () => {
    expect([0, 7, 11, 34, 120, 999].map(niceMax)).toEqual([10, 10, 20, 50, 200, 1000]);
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
  });
});
