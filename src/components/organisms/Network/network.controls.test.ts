import { describe, expect, it } from 'vitest';
import { indexerStatusOf, socialStatsOf } from '@/test-utils/indexer';
import { formatMegabytes, historyBytes, keptDays, reachFigure, removedByLimit } from './network.controls';

const MB = 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 1, 12);

describe('network controls', () => {
  it('counts the days a limit keeps, and what a smaller limit removes', () => {
    const storage = { limitBytes: 10 * MB, keptFromMs: NOW - 5 * DAY_MS, usedBytes: 9 * MB, overBytes: 0, at: NOW };
    expect(keptDays(indexerStatusOf({ storage }), NOW)).toBe(5);
    expect(removedByLimit(9 * MB, 10)).toBeNull();
    expect(removedByLimit(9 * MB, 5)).toBeCloseTo(4.5 * MB);
  });

  it('scales the windowed records by days for a history estimate', () => {
    const stats = { totals: { estimatedBytes: 3 * MB, windowedBytes: 2 * MB } } as Parameters<typeof historyBytes>[0];
    expect(historyBytes(stats, 30, 90)).toBe(7 * MB);
    expect(historyBytes(null, 30, 90)).toBeNull();
  });

  it('counts a reach read, estimates the one past it, and knows nothing further', () => {
    const stats = socialStatsOf();
    expect(reachFigure(null, 2)).toEqual({ known: 'counting' });
    expect(reachFigure(stats, 1)).toEqual({ known: 'counted', people: 55, now: 486 });
    expect(reachFigure(stats, 3)).toMatchObject({ known: 'estimated', people: 1986, more: 1500, orMore: false });
    expect(reachFigure(socialStatsOf({ next: null }), 3)).toEqual({ known: 'unknown', hop: 2, now: 486 });
  });

  it('gives megabytes with a decimal only below ten', () => {
    expect(formatMegabytes(4.2 * MB, 'en-US')).toBe('4.2');
    expect(formatMegabytes(50 * MB, 'en-US')).toBe('50');
  });
});
