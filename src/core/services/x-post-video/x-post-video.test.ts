import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/libs/error/error';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import * as errorReporting from '@/libs/observability/sentry';
import { TWEET } from '@/test-utils/tweet';
import { X_POST_VIDEO_NOT_NOW, XPostVideoService } from './x-post-video';

describe('XPostVideoService', () => {
  const fetchMock = vi.fn();
  const capture = vi.spyOn(errorReporting, 'captureAppError');
  beforeEach(() => {
    fetchMock.mockReset();
    capture.mockReset().mockImplementation(() => {});
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('reads the post from the app’s own route', async () => {
    fetchMock.mockResolvedValue(Response.json({ data: TWEET }));

    await expect(XPostVideoService.fetchPost('20')).resolves.toEqual(TWEET);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/tweet/20', { method: 'GET' });
  });

  it('answers no post for a 404 (X has none), reporting nothing', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));

    await expect(XPostVideoService.fetchPost('20')).resolves.toBeNull();
    expect(capture).not.toHaveBeenCalled();
  });

  it.each([
    ['the route says X failed (502)', 502],
    ['the route is not there for now (503)', 503],
  ])('answers not now when %s, reporting nothing', async (_case, status) => {
    fetchMock.mockResolvedValue(new Response(null, { status }));

    await expect(XPostVideoService.fetchPost('20')).resolves.toBe(X_POST_VIDEO_NOT_NOW);
    expect(capture).not.toHaveBeenCalled();
  });

  it.each([
    ['there is no answer', () => Promise.reject(new TypeError('Failed to fetch')), ErrorCategory.Network],
    ['the route refuses the ID (400)', () => Promise.resolve(new Response(null, { status: 400 })), null],
    ['the route fails (500)', () => Promise.resolve(new Response(null, { status: 500 })), ErrorCategory.Server],
    ['the answer is no JSON', () => Promise.resolve(new Response('<html>', { status: 200 })), ErrorCategory.Server],
    [
      'the answer is no post',
      () => Promise.resolve(Response.json({ data: { __typename: 'Tweet', id_str: '20' } })),
      ErrorCategory.Server,
    ],
    ['the answer is null', () => Promise.resolve(Response.json(null)), ErrorCategory.Server],
  ])('throws an AppError of this read, reported once, when %s', async (_case, answer, category) => {
    fetchMock.mockImplementation(answer);

    const error: unknown = await XPostVideoService.fetchPost('20').catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AppError);
    expect(capture).toHaveBeenCalledExactlyOnceWith(error);
    expect(error).toMatchObject({ service: ErrorService.NextJsServer, operation: 'fetchXPostVideo' });
    if (category) expect(error).toMatchObject({ category });
  });

  it('names the route without the post in an unexpected status’s error', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }));

    const error: unknown = await XPostVideoService.fetchPost('20').catch((caught: unknown) => caught);

    expect(error).toMatchObject({ context: { endpoint: '/api/tweet' } });
  });
});
