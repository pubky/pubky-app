import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BookmarkController } from '@/controllers/bookmark/bookmark';
import { useAuthStore } from '@/stores/auth/auth.store';
import { invalidateResourceBookmarks, useResourceBookmarks } from './useResourceBookmarks';

vi.mock('@/controllers/bookmark/bookmark', () => ({ BookmarkController: { fetchResourceBookmarks: vi.fn() } }));

const LINK = 'https://www.openstreetmap.org/node/240109189';

describe('useResourceBookmarks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invalidateResourceBookmarks();
    useAuthStore.setState({ currentUserPubky: 'viewer', generation: 'first' });
    vi.mocked(BookmarkController.fetchResourceBookmarks).mockResolvedValue([LINK]);
  });

  it('lists the viewer’s bookmarked links once for every reader', async () => {
    const first = renderHook(() => useResourceBookmarks());
    const second = renderHook(() => useResourceBookmarks());

    await waitFor(() => expect(first.result.current).toEqual([LINK]));
    expect(second.result.current).toEqual([LINK]);
    expect(BookmarkController.fetchResourceBookmarks).toHaveBeenCalledTimes(1);
    expect(BookmarkController.fetchResourceBookmarks).toHaveBeenCalledWith({ userId: 'viewer' });
  });

  it('lists them again after a bookmark of a link changed', async () => {
    const { result } = renderHook(() => useResourceBookmarks());
    await waitFor(() => expect(result.current).toEqual([LINK]));
    vi.mocked(BookmarkController.fetchResourceBookmarks).mockResolvedValue([]);

    act(() => invalidateResourceBookmarks());

    await waitFor(() => expect(result.current).toEqual([]));
  });

  it('lists them again after the viewer signed out and in again', async () => {
    const { result } = renderHook(() => useResourceBookmarks());
    await waitFor(() => expect(result.current).toEqual([LINK]));
    // Removed on another device while this tab was signed out.
    vi.mocked(BookmarkController.fetchResourceBookmarks).mockResolvedValue([]);

    act(() => useAuthStore.setState({ currentUserPubky: null }));
    expect(result.current).toBeUndefined();
    act(() => useAuthStore.setState({ currentUserPubky: 'viewer', generation: 'second' }));

    await waitFor(() => expect(result.current).toEqual([]));
    expect(BookmarkController.fetchResourceBookmarks).toHaveBeenCalledTimes(2);
  });

  it('asks again after a failed listing, and keeps a newer listing a late failure would drop', async () => {
    let fail: (error: Error) => void = () => {};
    vi.mocked(BookmarkController.fetchResourceBookmarks).mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    const first = renderHook(() => useResourceBookmarks());
    act(() => invalidateResourceBookmarks());
    await waitFor(() => expect(first.result.current).toEqual([LINK]));
    await act(async () => fail(new Error('offline')));

    renderHook(() => useResourceBookmarks());
    // The newer listing stays shared: no third request.
    expect(BookmarkController.fetchResourceBookmarks).toHaveBeenCalledTimes(2);
  });

  it('lists them again for every reader when one is switched on after the answer: another tab may have changed them', async () => {
    const page = renderHook(() => useResourceBookmarks());
    const picker = renderHook(({ enabled }) => useResourceBookmarks({ enabled }), { initialProps: { enabled: false } });
    await waitFor(() => expect(page.result.current).toEqual([LINK]));
    expect(picker.result.current).toBeUndefined();
    expect(BookmarkController.fetchResourceBookmarks).toHaveBeenCalledTimes(1);
    // Removed in another tab, which this tab's listing does not hear of.
    vi.mocked(BookmarkController.fetchResourceBookmarks).mockResolvedValue([]);

    picker.rerender({ enabled: true });

    await waitFor(() => expect(picker.result.current).toEqual([]));
    expect(page.result.current).toEqual([]);
    expect(BookmarkController.fetchResourceBookmarks).toHaveBeenCalledTimes(2);
  });

  it('never gives a reader switched on again the answer it had before: it waits for the listing asked now', async () => {
    const { result, rerender } = renderHook(({ enabled }) => useResourceBookmarks({ enabled }), {
      initialProps: { enabled: true },
    });
    await waitFor(() => expect(result.current).toEqual([LINK]));
    rerender({ enabled: false });
    let answer: (uris: string[]) => void = () => {};
    vi.mocked(BookmarkController.fetchResourceBookmarks).mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );

    rerender({ enabled: true });

    expect(result.current).toBeUndefined();
    await act(async () => {});
    expect(result.current).toBeUndefined();
    act(() => answer([]));
    await waitFor(() => expect(result.current).toEqual([]));
  });

  it('shares a listing still being read with a reader switched on meanwhile', async () => {
    let answer: (uris: string[]) => void = () => {};
    vi.mocked(BookmarkController.fetchResourceBookmarks).mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const page = renderHook(() => useResourceBookmarks());
    const picker = renderHook(({ enabled }) => useResourceBookmarks({ enabled }), { initialProps: { enabled: false } });

    picker.rerender({ enabled: true });
    act(() => answer([LINK]));

    await waitFor(() => expect(page.result.current).toEqual([LINK]));
    expect(picker.result.current).toEqual([LINK]);
    expect(BookmarkController.fetchResourceBookmarks).toHaveBeenCalledTimes(1);
  });

  it('shares an answered listing with a reader that mounts reading (the Bookmarks page and its count)', async () => {
    const first = renderHook(() => useResourceBookmarks());
    await waitFor(() => expect(first.result.current).toEqual([LINK]));

    const second = renderHook(() => useResourceBookmarks());

    await waitFor(() => expect(second.result.current).toEqual([LINK]));
    expect(BookmarkController.fetchResourceBookmarks).toHaveBeenCalledTimes(1);
  });

  it('reads nothing signed out', () => {
    useAuthStore.setState({ currentUserPubky: null });
    const { result } = renderHook(() => useResourceBookmarks());

    expect(result.current).toBeUndefined();
    expect(BookmarkController.fetchResourceBookmarks).not.toHaveBeenCalled();
  });
});
