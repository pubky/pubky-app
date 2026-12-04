import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerErrorCode } from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import * as errorReporting from '@/libs/observability/sentry';
import { GET } from './route';

const { fetchPost } = vi.hoisted(() => ({ fetchPost: vi.fn() }));
vi.mock('@/application/x-post/x-post', () => ({
  X_POST_BUSY: 'busy',
  X_POST_UNAVAILABLE: 'unavailable',
  XPostApplication: { fetchPost },
}));

const pinakes = vi.hoisted(() => ({ configured: true }));
vi.mock('@/config/pinakes', () => ({ isPinakesConfigured: () => pinakes.configured }));

const request = (query: string) => new NextRequest(`https://pubky.app/api/x-post${query}`);
const POST = { id: '20', video: null, videoAspect: null };

describe('GET /api/x-post', () => {
  beforeEach(() => {
    fetchPost.mockReset();
    pinakes.configured = true;
  });

  it('answers 404 and reads nothing of X without a Pinakes', async () => {
    pinakes.configured = false;

    const response = await GET(request('?id=20'));

    expect(response.status).toBe(404);
    expect(fetchPost).not.toHaveBeenCalled();
  });

  it('answers the post as the app’s own JSON, cached', async () => {
    fetchPost.mockResolvedValueOnce(POST);

    const response = await GET(request('?id=20'));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(POST);
    expect(fetchPost).toHaveBeenCalledWith('20');
    expect(response.headers.get('cache-control')).toContain('max-age=3600');
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it.each(['', '?id=', '?id=abc', '?id=20%2F..', `?id=${'1'.repeat(21)}`, '?id=99999999999999999999', '?id=020'])(
    'refuses %j with a 400, reading nothing',
    async (query) => {
      const response = await GET(request(query));

      expect(response.status).toBe(400);
      expect(fetchPost).not.toHaveBeenCalled();
    },
  );

  it.each([
    [null, 404, 'public, max-age=300, s-maxage=300'],
    ['unavailable', 502, 'no-store'],
    ['busy', 503, 'no-store'],
  ])('answers %s as %i, with no body', async (answer, status, cache) => {
    fetchPost.mockResolvedValueOnce(answer);

    const response = await GET(request('?id=20'));

    expect(response.status).toBe(status);
    expect(response.headers.get('cache-control')).toBe(cache);
    await expect(response.text()).resolves.toBe('');
  });

  describe('through the app’s own read of X', () => {
    const capture = vi.spyOn(errorReporting, 'captureAppError');
    const actual = () => vi.importActual<typeof import('@/application/x-post/x-post')>('@/application/x-post/x-post');
    // A failed read pauses X for the whole server: ended, so no other read here meets it.
    const reset = async () => (await actual()).XPostApplication.clearCache();

    beforeEach(async () => {
      await reset();
      capture.mockReset().mockImplementation(() => {});
      fetchPost.mockImplementation(async (id: string) => (await actual()).XPostApplication.fetchPost(id));
    });
    afterEach(async () => {
      vi.unstubAllGlobals();
      await reset();
    });

    it('answers a 200 from X that is a page, not a post, as an uncached 502, and reports it', async () => {
      const page = () =>
        new Response('<html><body>Verify you are human</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      const fetchX = vi.fn(async () => page());
      vi.stubGlobal('fetch', fetchX);

      const response = await GET(request('?id=20'));

      expect(response.status).toBe(502);
      expect(response.headers.get('cache-control')).toBe('no-store');
      await expect(response.text()).resolves.toBe('');
      expect(capture).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          service: ErrorService.NextJsServer,
          operation: 'fetchXPost',
          category: ErrorCategory.Server,
          code: ServerErrorCode.INVALID_RESPONSE,
          context: {
            endpoint: 'https://cdn.syndication.twimg.com/tweet-result',
            statusCode: 200,
            reason: 'not JSON',
          },
        }),
      );

      // X is paused after it: the next post asks X nothing and reports nothing more.
      const next = await GET(request('?id=21'));
      expect(next.status).toBe(503);
      expect(fetchX).toHaveBeenCalledTimes(1);
      expect(capture).toHaveBeenCalledTimes(1);
    });
  });

  it('answers an empty 500 for anything unexpected', async () => {
    fetchPost.mockRejectedValueOnce(new Error('boom'));

    const response = await GET(request('?id=20'));

    expect(response.status).toBe(500);
    await expect(response.text()).resolves.toBe('');
  });
});
