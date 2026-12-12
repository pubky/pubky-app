// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildTimeTable, CLOCK_SKEW_MS, cursorAt, estimateMs, mergeClock, type TimeSample } from './timeTable';

const NOW = 10_000_000;
const HOUR = 60 * 60 * 1000;
const sample = (cursor: number, ms: number): TimeSample => ({ cursor: BigInt(cursor), ms });
const pairs = (table: readonly TimeSample[]) => table.map(({ cursor, ms }) => [Number(cursor), ms]);

describe('buildTimeTable', () => {
  it('keeps the samples dated later than every one below them, in cursor order', () => {
    expect(pairs(buildTimeTable([sample(30, 300), sample(10, 100), sample(20, 200), sample(25, 200)]))).toEqual([
      [10, 100],
      [20, 200],
      [30, 300],
    ]);
  });

  it('is moved by no burst of backdated samples, one writer’s or many', () => {
    const honest = [1, 2, 3, 4].map((i) => sample(i * 10, 1000 + i));
    // A move: hundreds of copies of old posts at the newest cursors, oldest first.
    const copies = Array.from({ length: 300 }, (_, i) => sample(100 + i, i));
    // Many moves at once, interleaved.
    const many = Array.from({ length: 300 }, (_, i) => sample(500 + i, (i * 7919) % 1000));

    expect(pairs(buildTimeTable([...honest, ...copies, ...many]))).toEqual(pairs(honest));
  });

  it('follows a burst only where nothing below it is dated later', () => {
    const copies = Array.from({ length: 5 }, (_, i) => sample(100 + i, i * 10));

    expect(pairs(buildTimeTable(copies))).toEqual(pairs(copies));
    expect(pairs(buildTimeTable([sample(50, 500), ...copies]))).toEqual([[50, 500]]);
  });

  it('leaves out a date past the reader’s now beyond the skew, and keeps one within it', () => {
    const table = buildTimeTable([sample(10, 100), sample(20, NOW + CLOCK_SKEW_MS + 1), sample(30, NOW + 1)], NOW);

    expect(pairs(table)).toEqual([
      [10, 100],
      [30, NOW + 1],
    ]);
  });

  it('is empty without samples', () => {
    expect(buildTimeTable([])).toEqual([]);
  });
});

describe('cursorAt', () => {
  const table = buildTimeTable([sample(10, 1000), sample(20, 2000), sample(40, 2000), sample(50, 3000)]);

  it('starts at the newest sample dated before the time, assuming nothing between it and the next', () => {
    expect(cursorAt(table, 1500)).toBe(BigInt(10));
    expect(cursorAt(table, 2000)).toBe(BigInt(10));
    expect(cursorAt(table, 2700)).toBe(BigInt(20));
  });

  it('places a time past the newest sample at it, and knows nothing below the oldest', () => {
    expect(cursorAt(table, 9000)).toBe(BigInt(50));
    expect(cursorAt(table, 1000)).toBeNull();
    expect(cursorAt([], 1)).toBeNull();
  });

  it('never starts above an honest write of the span, whatever was copied above it', () => {
    // Writes at one an hour; at cursor 700 a move copied a year of posts dated before the start.
    const live = Array.from({ length: 1000 }, (_, i) => sample(i, i * HOUR));
    const copies = Array.from({ length: 200 }, (_, i) => sample(700 + i, (i - 9000) * HOUR));
    const startMs = 600 * HOUR + 1;

    expect(cursorAt(buildTimeTable([...live, ...copies]), startMs)).toBe(BigInt(600));
  });
});

describe('mergeClock', () => {
  it('keeps per hour the sample at the lowest cursor', () => {
    const merged = mergeClock(
      [sample(10, 0), sample(20, HOUR / 2)],
      [sample(30, HOUR), sample(25, HOUR + 1), sample(50, HOUR + 2)],
    );

    expect(pairs(merged)).toEqual([
      [10, 0],
      [25, HOUR + 1],
    ]);
  });

  it('keeps the newest hours only', () => {
    const many = Array.from({ length: 2500 }, (_, i) => sample(i + 1, i * HOUR));
    const merged = mergeClock(many, [sample(5000, 3)]);

    expect(merged).toHaveLength(2000);
    expect(merged[0].cursor).toBe(BigInt(501));
    expect(merged[merged.length - 1].cursor).toBe(BigInt(2500));
  });

  it('lets no sample hide another: one dated ahead leaves the ones above it stored', () => {
    const merged = mergeClock([sample(10, 100 * HOUR)], [sample(20, HOUR), sample(30, 2 * HOUR)]);

    expect(pairs(buildTimeTable(merged, 50 * HOUR))).toEqual([
      [20, HOUR],
      [30, 2 * HOUR],
    ]);
  });
});

describe('estimateMs', () => {
  const table = buildTimeTable([sample(10, 1000), sample(20, 2000), sample(40, 2000), sample(50, 3000)]);

  it('interpolates between the nearest samples and hits a sample exactly', () => {
    expect(estimateMs(table, BigInt(15))).toBe(1500);
    expect(estimateMs(table, BigInt(20))).toBe(2000);
    expect(estimateMs(table, BigInt(35))).toBe(2500);
  });

  it('clamps to the nearest sample past either end', () => {
    expect(estimateMs(table, BigInt(1))).toBe(1000);
    expect(estimateMs(table, BigInt(10))).toBe(1000);
    expect(estimateMs(table, BigInt(99))).toBe(3000);
  });

  it('knows nothing without samples', () => {
    expect(estimateMs([], BigInt(1))).toBeNull();
  });
});
