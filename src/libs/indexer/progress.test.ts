// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { scopeProgressOf } from './progress';

const FILES = { done: 0, total: 0 };

describe('scope progress', () => {
  it('weighs every step alike and counts a step against its own users, whatever the next hop holds', () => {
    const seedRead = scopeProgressOf(
      {
        traversing: true,
        again: false,
        measured: true,
        hops: [{ users: 1, full: 1, window: 1, partial: 0, files: 0, filesTried: 0 }],
      },
      3,
      FILES,
    );
    expect(seedRead.share).toBeCloseTo(1 / 3);
    // The next hop starts with 400 people: the share stays where it was, as nothing of them is read yet.
    const next = scopeProgressOf(
      {
        traversing: true,
        again: false,
        measured: true,
        hops: [
          { users: 1, full: 1, window: 1, partial: 0, files: 0, filesTried: 0 },
          { users: 400, full: 0, window: 0, partial: 0, files: 0, filesTried: 0 },
        ],
      },
      3,
      FILES,
    );
    expect(next.share).toBeCloseTo(1 / 3);
    expect(next.steps).toEqual([
      { done: 1, total: 1 },
      { done: 0, total: 400 },
    ]);
  });

  it('counts a person read once both their graph and window are, and moves the share as either lands', () => {
    const half = scopeProgressOf(
      {
        traversing: true,
        again: false,
        measured: true,
        hops: [{ users: 2, full: 2, window: 0, partial: 0, files: 0, filesTried: 0 }],
      },
      2,
      FILES,
    );
    expect(half.steps).toEqual([{ done: 0, total: 2 }]);
    expect(half.share).toBeCloseTo(0.25);
  });

  it('counts the steps a sync never reached as done once it stops following links', () => {
    const ended = scopeProgressOf(
      {
        traversing: false,
        again: false,
        measured: true,
        hops: [{ users: 1, full: 1, window: 1, partial: 0, files: 0, filesTried: 0 }],
      },
      3,
      FILES,
    );
    expect(ended.share).toBe(1);
  });

  it('says no share until the pass reaches a step with someone left to read', () => {
    const hops = [
      { users: 1, full: 1, window: 1, partial: 0, files: 0, filesTried: 0 },
      { users: 4, full: 4, window: 4, partial: 0, files: 0, filesTried: 0 },
    ];
    expect(scopeProgressOf({ traversing: true, again: false, measured: false, hops }, 3, FILES).share).toBeNull();
    const located = scopeProgressOf(
      {
        traversing: true,
        again: false,
        measured: true,
        hops: [...hops, { users: 2, full: 1, window: 1, partial: 0, files: 0, filesTried: 0 }],
      },
      3,
      FILES,
    );
    expect(located.share).toBeCloseTo(2.5 / 3);
  });
});
