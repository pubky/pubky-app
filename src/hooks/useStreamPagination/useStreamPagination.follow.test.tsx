import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StreamPostsController } from '@/controllers/stream/posts/posts';
import type { PostStreamId } from '@/models/stream/post/postStream.types';
import { sortPostIdsByTimestamp } from '@/utils/sorting';
import { useStreamPagination } from './useStreamPagination';

vi.mock('@/controllers/stream/posts/posts', () => ({
  StreamPostsController: {
    getCachedLastPostTimestamp: vi.fn(),
    getOrFetchStreamSlice: vi.fn(),
    prepareStreamForInitialLoad: vi.fn(),
    readStreamTop: vi.fn(),
    keepNewerPosts: vi.fn(),
  },
}));
vi.mock('@/utils/sorting', () => ({
  sortPostIdsByTimestamp: vi.fn(),
}));

/** The stream as its source holds it once a read brought more, newest first. */
const NOW_HELD = ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6'];

describe('useStreamPagination follow', () => {
  const streamId = 'timeline:all:all' as PostStreamId;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(StreamPostsController.prepareStreamForInitialLoad).mockResolvedValue(false);
    vi.mocked(StreamPostsController.getCachedLastPostTimestamp).mockResolvedValue(0);
    vi.mocked(sortPostIdsByTimestamp).mockImplementation(async (ids: string[]) =>
      [...ids].sort((a, b) => NOW_HELD.indexOf(a) - NOW_HELD.indexOf(b)),
    );
    vi.mocked(StreamPostsController.readStreamTop).mockResolvedValue(NOW_HELD);
  });

  it('leaves the feed as loaded and hands posts newer than its newest to the new-posts head', async () => {
    vi.mocked(StreamPostsController.getOrFetchStreamSlice).mockResolvedValue({
      nextPageIds: ['p1', 'p3', 'p5'],
      nextCursor: 5,
      reachedEnd: false,
    });
    const { result } = renderHook(() => useStreamPagination({ streamId }));
    await waitFor(() => expect(result.current.postIds).toEqual(['p1', 'p3', 'p5']));

    await act(async () => {
      await result.current.follow();
    });

    // p2 and p4 landed inside the feed: they show on the next load, as with Nexus
    expect(result.current.postIds).toEqual(['p1', 'p3', 'p5']);
    expect(StreamPostsController.keepNewerPosts).toHaveBeenCalledExactlyOnceWith({ streamId, postIds: ['p0'] });
    expect(StreamPostsController.readStreamTop).toHaveBeenCalledOnce();
  });

  it('adds nothing below the last post of a stream that ended', async () => {
    vi.mocked(StreamPostsController.getOrFetchStreamSlice).mockResolvedValue({
      nextPageIds: ['p1', 'p3', 'p5'],
      nextCursor: undefined,
      reachedEnd: true,
    });
    const { result } = renderHook(() => useStreamPagination({ streamId }));
    await waitFor(() => expect(result.current.hasMore).toBe(false));

    await act(async () => {
      await result.current.follow();
    });

    expect(result.current.postIds).toEqual(['p1', 'p3', 'p5']);
  });

  it('fills an empty feed from its next read below, as its first page would', async () => {
    vi.mocked(StreamPostsController.getOrFetchStreamSlice).mockResolvedValueOnce({
      nextPageIds: [],
      nextCursor: undefined,
      reachedEnd: true,
    });
    const { result } = renderHook(() => useStreamPagination({ streamId }));
    await waitFor(() => expect(result.current.hasMore).toBe(false));
    vi.mocked(StreamPostsController.getOrFetchStreamSlice).mockResolvedValueOnce({
      nextPageIds: ['p0', 'p1'],
      nextCursor: 1,
      reachedEnd: true,
    });

    await act(async () => {
      await result.current.resume();
    });

    expect(result.current.postIds).toEqual(['p0', 'p1']);
  });
});
