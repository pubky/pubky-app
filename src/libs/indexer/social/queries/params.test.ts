// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { firstSorted } from './params';

describe('firstSorted', () => {
  it('gives the first items of a stable sort, ties in their input order', () => {
    let seed = 7;
    const next = () => (seed = (seed * 48271) % 2147483647);
    for (let round = 0; round < 50; round++) {
      const items = Array.from({ length: next() % 300 }, (_, i) => ({ score: next() % 20, i }));
      const compare = (a: { score: number }, b: { score: number }) => b.score - a.score;
      for (const count of [0, 1, 5, 40, 299, 400]) {
        expect(firstSorted(items, count, compare)).toEqual([...items].sort(compare).slice(0, count));
      }
    }
  });
});
