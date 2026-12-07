// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { mainThread, watchMainThread } from './mainThread';

/** The browser's observer as far as long tasks go: the test hands it entries. */
class FakeObserver {
  static supportedEntryTypes = ['longtask'];
  static deliver: (entries: Array<{ startTime: number; duration: number }>) => void = () => undefined;
  constructor(callback: (list: { getEntries: () => unknown[] }) => void) {
    FakeObserver.deliver = (entries) => callback({ getEntries: () => entries });
  }
  observe(): void {}
}

describe('mainThread', () => {
  it('counts the long tasks of the last 5 minutes, the longest and their share of the time watched', () => {
    const real = globalThis.PerformanceObserver;
    (globalThis as { PerformanceObserver: unknown }).PerformanceObserver = FakeObserver;
    try {
      watchMainThread();
      const now = performance.now();
      // One too old to count, as if it had run before the 5 minutes.
      FakeObserver.deliver([
        { startTime: now - 6 * 60 * 1000, duration: 900 },
        // Long tasks run one after another on the main thread, never side by side.
        { startTime: now - 81, duration: 80 },
        { startTime: now - 1, duration: 120 },
      ]);
      const seen = mainThread();
      expect(seen).toMatchObject({ longTasks: 2, longestTaskMs: 120 });
      // Of a task still running past now, only the time watched counts.
      expect(seen?.longTaskShare).toBeGreaterThan(0);
      expect(seen?.longTaskShare).toBeLessThanOrEqual(1);
    } finally {
      (globalThis as { PerformanceObserver: unknown }).PerformanceObserver = real;
    }
  });
});
