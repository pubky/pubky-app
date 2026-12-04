import { beforeEach, describe, expect, it, vi } from 'vitest';
import { X_POST_VIDEO_NOT_NOW, XPostVideoService } from '@/services/x-post-video/x-post-video';
import { X_POST_VIDEO_RETRY_AFTER_MS, XPostVideoApplication } from './x-post-video';

vi.mock('@/services/x-post-video/x-post-video', () => ({
  X_POST_VIDEO_NOT_NOW: 'not-now',
  XPostVideoService: { fetchPost: vi.fn() },
}));

const POST = { id: '20', video: 'https://video.twimg.com/a.mp4', videoAspect: 16 / 9 };

describe('XPostVideoApplication', () => {
  const read = vi.mocked(XPostVideoService.fetchPost);
  beforeEach(() => {
    XPostVideoApplication.clearReads();
    read.mockReset();
  });

  it('reads a post once per page load, and knows it without a request after', async () => {
    read.mockResolvedValue(POST);
    expect(XPostVideoApplication.getPost('20')).toBeUndefined();

    await expect(XPostVideoApplication.fetchPost('20')).resolves.toEqual(POST);
    await expect(XPostVideoApplication.fetchPost('20')).resolves.toEqual(POST);

    expect(read).toHaveBeenCalledExactlyOnceWith('20');
    expect(XPostVideoApplication.getPost('20')).toEqual(POST);
  });

  it('shares one read between asks made while it is out', async () => {
    let answer: (post: typeof POST) => void = () => {};
    read.mockReturnValue(new Promise((resolve) => (answer = resolve)));

    const first = XPostVideoApplication.fetchPost('20');
    const second = XPostVideoApplication.fetchPost('20');
    answer(POST);

    await expect(Promise.all([first, second])).resolves.toEqual([POST, POST]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('keeps a post X has none of as none, never asked again', async () => {
    read.mockResolvedValue(null);

    await expect(XPostVideoApplication.fetchPost('21')).resolves.toBeNull();
    await expect(XPostVideoApplication.fetchPost('21')).resolves.toBeNull();

    expect(read).toHaveBeenCalledTimes(1);
    expect(XPostVideoApplication.getPost('21')).toBeNull();
  });

  it('asks once more a while after a read that may pass later, never a third time', async () => {
    const now = vi.spyOn(Date, 'now');
    try {
      now.mockReturnValue(1_000_000);
      read.mockResolvedValueOnce(X_POST_VIDEO_NOT_NOW).mockResolvedValueOnce(X_POST_VIDEO_NOT_NOW);

      await expect(XPostVideoApplication.fetchPost('20')).resolves.toBeNull();
      // Not kept as an answer: a preview mounted now still waits for its own ask.
      expect(XPostVideoApplication.getPost('20')).toBeUndefined();
      // Right after: not asked again.
      await expect(XPostVideoApplication.fetchPost('20')).resolves.toBeNull();
      expect(read).toHaveBeenCalledTimes(1);

      now.mockReturnValue(1_000_000 + X_POST_VIDEO_RETRY_AFTER_MS);
      await expect(XPostVideoApplication.fetchPost('20')).resolves.toBeNull();
      expect(read).toHaveBeenCalledTimes(2);

      now.mockReturnValue(1_000_000 + 10 * X_POST_VIDEO_RETRY_AFTER_MS);
      await expect(XPostVideoApplication.fetchPost('20')).resolves.toBeNull();
      expect(read).toHaveBeenCalledTimes(2);
    } finally {
      now.mockRestore();
    }
  });

  it('takes a read that threw (no answer, an unexpected answer) as one that may pass later', async () => {
    const now = vi.spyOn(Date, 'now');
    try {
      now.mockReturnValue(1_000_000);
      read.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce(POST);
      await expect(XPostVideoApplication.fetchPost('20')).resolves.toBeNull();
      expect(XPostVideoApplication.getPost('20')).toBeUndefined();

      now.mockReturnValue(1_000_000 + X_POST_VIDEO_RETRY_AFTER_MS);
      await expect(XPostVideoApplication.fetchPost('20')).resolves.toEqual(POST);
      expect(read).toHaveBeenCalledTimes(2);
    } finally {
      now.mockRestore();
    }
  });

  it('shows the post a later ask read after a first one failed for now', async () => {
    const now = vi.spyOn(Date, 'now');
    try {
      now.mockReturnValue(1_000_000);
      read.mockResolvedValueOnce(X_POST_VIDEO_NOT_NOW).mockResolvedValueOnce(POST);
      await XPostVideoApplication.fetchPost('20');

      now.mockReturnValue(1_000_000 + X_POST_VIDEO_RETRY_AFTER_MS);
      await expect(XPostVideoApplication.fetchPost('20')).resolves.toEqual(POST);
    } finally {
      now.mockRestore();
    }
  });
});
