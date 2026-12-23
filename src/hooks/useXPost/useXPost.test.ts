import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TXPost } from '@/pipes/x-post/x-post';
import { prefetchXPost, useXPost } from './useXPost';

const mocks = vi.hoisted(() => ({ fetchPost: vi.fn(), getPost: vi.fn() }));
vi.mock('@/controllers/x-post-video/x-post-video', () => ({
  XPostVideoController: { fetchPost: mocks.fetchPost, getPost: mocks.getPost },
}));

const POST: TXPost = { id: '20', videos: [{ url: 'https://video.twimg.com/a.mp4', aspect: 16 / 9, still: null }] };

describe('useXPost', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPost.mockReturnValue(undefined);
  });

  it('reads the post through the controller, pending until it answers', async () => {
    mocks.fetchPost.mockResolvedValue(POST);

    const { result } = renderHook(() => useXPost('20'));

    expect(result.current).toEqual({ post: null, pending: true });
    await waitFor(() => expect(result.current).toEqual({ post: POST, pending: false }));
    expect(mocks.fetchPost).toHaveBeenCalledExactlyOnceWith({ id: '20' });
  });

  it('answers no post when there is none to show', async () => {
    mocks.fetchPost.mockResolvedValue(null);

    const { result } = renderHook(() => useXPost('21'));

    await waitFor(() => expect(result.current).toEqual({ post: null, pending: false }));
  });

  it('shows a post read ahead of its preview at once', () => {
    mocks.fetchPost.mockReturnValue(new Promise(() => {}));
    mocks.getPost.mockReturnValue(POST);

    const { result } = renderHook(() => useXPost('20'));

    expect(result.current).toEqual({ post: POST, pending: false });
    expect(mocks.getPost).toHaveBeenCalledWith({ id: '20' });
  });

  it('reads a post ahead of its preview from its link', () => {
    mocks.fetchPost.mockResolvedValue(POST);

    prefetchXPost('https://x.com/jack/status/20');

    expect(mocks.fetchPost).toHaveBeenCalledExactlyOnceWith({ id: '20' });
  });

  it('reads nothing ahead for a link that is no X post', () => {
    prefetchXPost('https://example.com/jack/status/20');

    expect(mocks.fetchPost).not.toHaveBeenCalled();
  });

  it('reads nothing without an ID', () => {
    const { result } = renderHook(() => useXPost(null));

    expect(result.current).toEqual({ post: null, pending: false });
    expect(mocks.fetchPost).not.toHaveBeenCalled();
    expect(mocks.getPost).not.toHaveBeenCalled();
  });
});
