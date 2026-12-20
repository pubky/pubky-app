import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { NextJsTweetService } from '@/services/nextjs/tweet/tweet';
import { TWEET } from '@/test-utils/tweet';
import { GET } from './route';

const get = (id: string) =>
  GET(new NextRequest(`http://localhost/api/tweet/${id}`), { params: Promise.resolve({ id }) });

describe('API Route: /api/tweet/[id]', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('answers { data: post }, the shape react-tweet’s useTweet reads, cached at the CDN', async () => {
    vi.spyOn(NextJsTweetService, 'fetch').mockResolvedValue(TWEET);

    const response = await get('20');

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ data: TWEET });
    expect(response.headers.get('Cache-Control')).toContain('s-maxage=86400');
    expect(NextJsTweetService.fetch).toHaveBeenCalledWith('20');
  });

  it('answers 404, cached briefly, when X has no such post', async () => {
    vi.spyOn(NextJsTweetService, 'fetch').mockResolvedValue(null);

    const response = await get('21');

    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300, s-maxage=300');
  });

  it.each(['abc', '0123', '9223372036854775808', '1'.repeat(20), '20%2F..'])(
    'answers 400 for the ID %j and reads nothing',
    async (id) => {
      const read = vi.spyOn(NextJsTweetService, 'fetch');

      const response = await get(id);

      expect(response.status).toBe(400);
      expect(read).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['post', { __typename: 'Tweet', id_str: '20', text: 'Sample post' }],
    ['quote', { ...TWEET, quoted_tweet: { id_str: '21' } }],
  ])('never caches a 200 from X with an incomplete %s', async (_, body) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json(body));

    const response = await get('20');

    expect(response.status).toBe(502);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({ error: 'Tweet unavailable' });
  });

  it('answers an uncached 502 when X refuses the read, never X’s own status', async () => {
    vi.spyOn(NextJsTweetService, 'fetch').mockRejectedValue(
      Err.auth(AuthErrorCode.FORBIDDEN, 'Forbidden.', {
        service: ErrorService.NextJsServer,
        operation: 'fetchTweet',
        context: { statusCode: 403 },
      }),
    );

    const response = await get('22');

    expect(response.status).toBe(502);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
});
