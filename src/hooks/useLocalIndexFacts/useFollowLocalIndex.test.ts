import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFollowLocalIndex } from './useLocalIndexFacts';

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

describe('useFollowLocalIndex', () => {
  it('does not follow while disabled', () => {
    const follow = vi.fn(async () => {});
    renderHook(() => useFollowLocalIndex(false, follow));

    act(change);

    expect(follow).not.toHaveBeenCalled();
  });

  it('follows once as it starts, for a change that landed while the shown page was read', async () => {
    const follow = vi.fn(async () => {});
    const { rerender } = renderHook(({ enabled }) => useFollowLocalIndex(enabled, follow), {
      initialProps: { enabled: false },
    });
    // The index changed before the feed showed anything, so no event is left to follow.
    act(change);
    expect(follow).not.toHaveBeenCalled();

    await act(async () => rerender({ enabled: true }));

    expect(follow).toHaveBeenCalledTimes(1);
  });

  it('follows each change after it starts', async () => {
    const follow = vi.fn(async () => {});
    renderHook(() => useFollowLocalIndex(true, follow));
    await act(async () => {});
    follow.mockClear();

    await act(async () => change());

    expect(follow).toHaveBeenCalledTimes(1);
  });
});
