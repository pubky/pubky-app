// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ACTIVITY, DAY_MS, GRAPH, NOW, postPath, testDomain } from './crawler.fixtures';
import { isHistory, windowStartOf } from './history';

describe('isHistory', () => {
  const start = windowStartOf(NOW, 30);

  it('places the window start windowDays before now', () => {
    expect(windowStartOf(NOW, 30)).toBe(NOW - 30 * DAY_MS);
  });

  it('is a record of a windowed group its path dates before the window start', () => {
    expect(isHistory(testDomain, ACTIVITY, postPath(31 * DAY_MS), start)).toBe(true);
    expect(isHistory(testDomain, ACTIVITY, postPath(30 * DAY_MS), start)).toBe(false);
    expect(isHistory(testDomain, ACTIVITY, postPath(DAY_MS), start)).toBe(false);
  });

  it('is never a record its path does not date, nor one of a group read whole or a leaf', () => {
    expect(isHistory(testDomain, ACTIVITY, '/posts/not-a-time', start)).toBe(false);
    expect(isHistory(testDomain, GRAPH, postPath(31 * DAY_MS), start)).toBe(false);
    expect(isHistory(testDomain, 'post:1', postPath(31 * DAY_MS), start)).toBe(false);
  });
});
