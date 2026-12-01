// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Cursor } from './indexer.types';
import { retention, type RetentionInput, type SizedScope } from './retention';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const NOW = 1000 * DAY_MS;

// One homeserver whose clock is the identity: cursor n is n ms.
const scope = (author: string, group = 'activity') => ({ author, homeserver: 'hs', group });

/** A scope with one entry of `bytes` a day, for each of `days` days back from now. */
function daily(author: string, hop: number | null, days: number, bytes = 100, group = 'activity'): SizedScope {
  return {
    scope: scope(author, group),
    hop,
    entries: Array.from({ length: days }, (_, i) => ({ cursor: BigInt(NOW - (i + 1) * DAY_MS + HOUR_MS), bytes })),
  };
}

const input = (scopes: SizedScope[], limitBytes: number, patch: Partial<RetentionInput> = {}): RetentionInput => ({
  limitBytes,
  scopes,
  nowMs: NOW,
  windowStartMs: NOW - 30 * DAY_MS,
  keptFromMs: null,
  cursorAt: (_homeserver, ms) => (ms <= 0 ? null : BigInt(Math.floor(ms))),
  timeOf: (_homeserver, cursor: Cursor) => Number(cursor),
  ...patch,
});

describe('retention', () => {
  it('cuts nothing under the limit', () => {
    const scopes = [daily('a', 0, 30), daily('b', 1, 30)];
    expect(retention(input(scopes, 6000))).toEqual({ evictions: [], keptFromMs: null, usedBytes: 6000, overBytes: 0 });
  });

  it('takes the history below the window of the farthest hop first, each hop whole', () => {
    // 40 days each, 10 below the window: carol's history alone, 3,000 bytes, takes 20,000 under the target of 17,100.
    const scopes = [daily('a', 0, 40), daily('b', 1, 40), daily('c', 2, 40, 300)];
    const kept = retention(input(scopes, 19_000));

    expect(kept.evictions.map(({ scope: { author } }) => author)).toEqual(['c']);
    expect(kept).toMatchObject({ keptFromMs: null, usedBytes: 17_000, overBytes: 0 });
    expect(Number(kept.evictions[0].cutoff)).toBe(NOW - 30 * DAY_MS - HOUR_MS);
  });

  it('then shortens the window for everyone, from a whole hour, down to the target', () => {
    const scopes = [daily('a', 0, 30), daily('b', 1, 30), daily('c', 2, 30)];
    const kept = retention(input(scopes, 6000));

    expect(kept.keptFromMs).not.toBeNull();
    expect((kept.keptFromMs ?? 0) % HOUR_MS).toBe(0);
    expect(kept.evictions.map(({ scope: { author } }) => author).sort()).toEqual(['a', 'b', 'c']);
    expect(kept.usedBytes).toBeLessThanOrEqual(0.9 * 6000);
    // Each scope is cut an hour below the start, the cut the crawl reads down to.
    for (const { cutoff } of kept.evictions) expect(Number(cutoff)).toBe((kept.keptFromMs ?? 0) - HOUR_MS);
  });

  it('never cuts what is not a member’s windowed scope, and says what stays over', () => {
    const scopes = [daily('a', null, 30, 100, 'graph'), daily('v', null, 30)];
    expect(retention(input(scopes, 1000))).toEqual({
      evictions: [],
      keptFromMs: null,
      usedBytes: 6000,
      overBytes: 5000,
    });
  });

  it('cuts nothing a clock cannot place', () => {
    const scopes = [daily('a', 0, 30)];
    const kept = retention(input(scopes, 1000, { cursorAt: () => null, timeOf: () => null }));
    expect(kept).toMatchObject({ evictions: [], usedBytes: 3000, overBytes: 2000 });
  });

  it('grows a shortened window back by what the room holds at the density held, and lets go once it reaches the window', () => {
    // Ten days kept of a limit of 10,000: 1,000 bytes held, so room for about 80 more days at 100 bytes a day.
    const scopes = [daily('a', 0, 10)];
    const keptFromMs = NOW - 10 * DAY_MS;
    const grown = retention(input(scopes, 10_000, { keptFromMs, windowStartMs: NOW - 365 * DAY_MS }));
    expect(grown.evictions).toEqual([]);
    expect(grown.keptFromMs).toBeLessThan(keptFromMs - 70 * DAY_MS);
    expect((grown.keptFromMs ?? 0) % HOUR_MS).toBe(0);

    expect(retention(input(scopes, 10_000, { keptFromMs })).keptFromMs).toBeNull();
  });

  it('keeps a shortened window while the store is between the two shares of the limit', () => {
    const scopes = [daily('a', 0, 10)];
    const keptFromMs = NOW - 10 * DAY_MS;
    expect(retention(input(scopes, 1100, { keptFromMs })).keptFromMs).toBe(keptFromMs);
  });

  it('forgets a start the window has since passed', () => {
    const scopes = [daily('a', 0, 5)];
    expect(retention(input(scopes, 1000, { keptFromMs: NOW - 40 * DAY_MS })).keptFromMs).toBeNull();
  });
});
