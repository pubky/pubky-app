import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useAfterLocalIndexChanges } from './useLocalIndexFacts';

const index = vi.hoisted(() => ({ changeListeners: new Set<() => void>() }));

vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    subscribeLocalIndexChanges: (listener: () => void) => {
      index.changeListeners.add(listener);
      return () => index.changeListeners.delete(listener);
    },
  },
}));

const change = () => index.changeListeners.forEach((listener) => listener());

/** A run that ends when `end` is called. */
const heldRun = () => {
  let end!: () => void;
  const run = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        end = resolve;
      }),
  );
  return { run, end: () => end() };
};

describe('useAfterLocalIndexChanges', () => {
  it('runs once more after a run for changes during it, with the run of the latest render', async () => {
    const first = heldRun();
    const latest = vi.fn(async () => {});
    const { rerender } = renderHook(({ run }) => useAfterLocalIndexChanges(true, run), {
      initialProps: { run: first.run as () => unknown },
    });
    act(change);
    act(change);
    rerender({ run: latest });

    await act(async () => first.end());

    expect(first.run).toHaveBeenCalledTimes(1);
    expect(latest).toHaveBeenCalledTimes(1);
  });

  it('starts no run while one is running, even after a render passed a new run', async () => {
    const first = heldRun();
    const latest = vi.fn(async () => {});
    const { rerender } = renderHook(({ run }) => useAfterLocalIndexChanges(true, run), {
      initialProps: { run: first.run as () => unknown },
    });
    act(change);
    rerender({ run: latest });

    act(change);
    expect(latest).not.toHaveBeenCalled();

    await act(async () => first.end());
    expect(latest).toHaveBeenCalledTimes(1);
  });
});
