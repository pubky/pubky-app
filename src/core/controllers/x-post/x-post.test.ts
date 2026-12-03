import { beforeEach, describe, expect, it, vi } from 'vitest';
import { X_POST_BUSY, X_POST_UNAVAILABLE, XPostApplication } from '@/application/x-post/x-post';
import { HttpStatusCode } from '@/libs/http/http.types';
import { XPostController } from './x-post';

vi.mock('@/application/x-post/x-post', () => ({
  X_POST_BUSY: 'busy',
  X_POST_UNAVAILABLE: 'unavailable',
  XPostApplication: { fetchPost: vi.fn() },
}));

const pinakes = vi.hoisted(() => ({ configured: true }));
vi.mock('@/config/pinakes', () => ({ isPinakesConfigured: () => pinakes.configured }));

const POST = { id: '20', video: 'https://video.twimg.com/a.mp4', videoAspect: 16 / 9 };

describe('XPostController', () => {
  beforeEach(() => {
    vi.mocked(XPostApplication.fetchPost).mockReset();
    pinakes.configured = true;
  });

  describe('fetch', () => {
    it('passes the ID to the application layer and returns its post', async () => {
      vi.mocked(XPostApplication.fetchPost).mockResolvedValue(POST);

      await expect(XPostController.fetch({ id: '20' })).resolves.toEqual({ ok: true, post: POST });
      expect(XPostApplication.fetchPost).toHaveBeenCalledExactlyOnceWith('20');
    });

    it('answers 404 without a Pinakes, also for an ID that is not one, and reads nothing', async () => {
      pinakes.configured = false;

      await expect(XPostController.fetch({ id: '20' })).resolves.toEqual({
        ok: false,
        statusCode: HttpStatusCode.NOT_FOUND,
      });
      await expect(XPostController.fetch({ id: 'abc' })).resolves.toEqual({
        ok: false,
        statusCode: HttpStatusCode.NOT_FOUND,
      });
      expect(XPostApplication.fetchPost).not.toHaveBeenCalled();
    });

    it.each([null, '', 'abc', '020', '20 ', '9223372036854775808'])(
      'answers 400 for the ID %j and reads nothing',
      async (id) => {
        await expect(XPostController.fetch({ id })).resolves.toEqual({
          ok: false,
          statusCode: HttpStatusCode.BAD_REQUEST,
        });
        expect(XPostApplication.fetchPost).not.toHaveBeenCalled();
      },
    );

    it('answers 404 when X has no such post', async () => {
      vi.mocked(XPostApplication.fetchPost).mockResolvedValue(null);

      await expect(XPostController.fetch({ id: '20' })).resolves.toEqual({
        ok: false,
        statusCode: HttpStatusCode.NOT_FOUND,
      });
    });

    it('answers 503 past the route’s budget and caps', async () => {
      vi.mocked(XPostApplication.fetchPost).mockResolvedValue(X_POST_BUSY);

      await expect(XPostController.fetch({ id: '20' })).resolves.toEqual({
        ok: false,
        statusCode: HttpStatusCode.SERVICE_UNAVAILABLE,
      });
    });

    it('answers 502 when X could not be read for now', async () => {
      vi.mocked(XPostApplication.fetchPost).mockResolvedValue(X_POST_UNAVAILABLE);

      await expect(XPostController.fetch({ id: '20' })).resolves.toEqual({
        ok: false,
        statusCode: HttpStatusCode.BAD_GATEWAY,
      });
    });
  });
});
