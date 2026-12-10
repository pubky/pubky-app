// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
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
    // The page's clock, so the time watched is known: watching starts at 1 s and is read at 1.15 s.
    let clock = 1000;
    const now = vi.spyOn(performance, 'now').mockImplementation(() => clock);
    try {
      watchMainThread();
      // One too old to count; then two one after another, the last still running.
      FakeObserver.deliver([
        { startTime: clock - 6 * 60 * 1000, duration: 900 },
        { startTime: 1010, duration: 80 },
        { startTime: 1100, duration: 120 },
      ]);
      clock = 1150;
      const seen = mainThread();
      expect(seen).toMatchObject({ longTasks: 2, longestTaskMs: 120 });
      // Of a task still running past now, only the time watched counts: 80 + 50 of 150 ms.
      expect(seen?.longTaskShare).toBe(0.867);
    } finally {
      now.mockRestore();
      (globalThis as { PerformanceObserver: unknown }).PerformanceObserver = real;
    }
  });
});
