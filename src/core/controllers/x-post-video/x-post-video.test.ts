import { beforeEach, describe, expect, it, vi } from 'vitest';
import { XPostVideoApplication } from '@/application/x-post-video/x-post-video';
import { XPostVideoController } from './x-post-video';

vi.mock('@/application/x-post-video/x-post-video', () => ({
  XPostVideoApplication: { fetchPost: vi.fn(), getPost: vi.fn() },
}));

const POST = { id: '20', videos: [{ url: 'https://video.twimg.com/a.mp4', aspect: null, still: null }] };

describe('XPostVideoController', () => {
  beforeEach(() => vi.clearAllMocks());

  it('fetchPost passes the ID through and returns the post', async () => {
    vi.mocked(XPostVideoApplication.fetchPost).mockResolvedValue(POST);

    await expect(XPostVideoController.fetchPost({ id: '20' })).resolves.toBe(POST);
    expect(XPostVideoApplication.fetchPost).toHaveBeenCalledWith('20');
  });

  it('getPost answers a post already read, without a request', () => {
    vi.mocked(XPostVideoApplication.getPost).mockReturnValue(POST);

    expect(XPostVideoController.getPost({ id: '20' })).toBe(POST);
    expect(XPostVideoApplication.getPost).toHaveBeenCalledWith('20');
    expect(XPostVideoApplication.fetchPost).not.toHaveBeenCalled();
  });
});
