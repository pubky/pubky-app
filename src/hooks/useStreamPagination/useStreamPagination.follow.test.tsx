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

  it('places posts that landed later inside what the feed shows, leaving newer ones and older ones out', async () => {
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

    // p0 is newer than the feed's newest: the new-posts head shows it. p6 comes with the next page.
    expect(result.current.postIds).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
    // The row keeps all it read, so the next load paints the landed posts from the cache.
    expect(StreamPostsController.keepNewerPosts).toHaveBeenCalledExactlyOnceWith({ streamId, postIds: NOW_HELD });
    expect(StreamPostsController.readStreamTop).toHaveBeenCalledOnce();
  });

  it('places older ones below the last post once the stream said it ended', async () => {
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

    expect(result.current.postIds).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
  });
});
