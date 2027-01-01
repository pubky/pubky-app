import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthErrorCode, ServerErrorCode } from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { TWEET } from '@/test-utils/tweet';
import { getTweetSignature, getTweetSource, NextJsTweetService } from './tweet';

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ENDPOINT = 'https://cdn.syndication.twimg.com/tweet-result';

describe('getTweetSignature', () => {
  // These exact parameters, with the token and the embed Origin, were answered 200 by X's syndication API
  // on 2026-12-20 for this post, while the same read without them was answered 403.
  it('derives the parameters X’s embed widget sends for a post', () => {
    expect(getTweetSignature('2134303361801277697')).toEqual({
      wq2ixj: 'e5j8rcbflbv9',
      ywj3sz: '1cp80b9xu8tu',
      '9uhi41': '12jl88qzxtcrn',
      '5rqp7a': '1q15et8n0wav',
      qchdzz: 'eh8i5odju3z6',
    });
  });

  it('is deterministic per post and differs between posts', () => {
    expect(getTweetSignature('20')).toEqual(getTweetSignature('20'));
    expect(getTweetSignature('20')).not.toEqual(getTweetSignature('2134303361801277697'));
  });
});

describe('getTweetSource', () => {
  it('carries the ID, the token and every signature parameter', () => {
    const url = new URL(getTweetSource('2134303361801277697'));

    expect(`${url.origin}${url.pathname}`).toBe(ENDPOINT);
    expect(url.searchParams.get('id')).toBe('2134303361801277697');
    expect(url.searchParams.get('token')).toBe('5694ud6rdb');
    for (const [name, value] of Object.entries(getTweetSignature('2134303361801277697'))) {
      expect(url.searchParams.get(name)).toBe(value);
    }
  });
});

describe('NextJsTweetService.fetch', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('reads the post with the embed Origin and nothing of the viewer’s', async () => {
    fetchMock.mockResolvedValueOnce(json(TWEET));

    await expect(NextJsTweetService.fetch('20')).resolves.toEqual(TWEET);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(getTweetSource('20'));
    expect(init.headers).toEqual({ Origin: 'https://platform.twitter.com', Accept: 'application/json' });
    expect(init).toMatchObject({ redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('stops the header timeout when the body starts streaming', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementationOnce(async (_, { signal }: RequestInit) => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          signal?.addEventListener('abort', () => controller.error(signal.reason), { once: true });
          setTimeout(() => {
            if (signal?.aborted) return;
            controller.enqueue(new TextEncoder().encode(JSON.stringify(TWEET)));
            controller.close();
          }, 6_500);
        },
      });
      return new Response(stream);
    });

    const result = expect(NextJsTweetService.fetch('20')).resolves.toEqual(TWEET);
    await vi.advanceTimersByTimeAsync(6_500);
    await result;
  });

  it('still aborts a request waiting for headers', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementationOnce(
      (_, { signal }: RequestInit) =>
        new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason), { once: true })),
    );

    const result = expect(NextJsTweetService.fetch('20')).rejects.toMatchObject({ operation: 'fetchTweet' });
    await vi.advanceTimersByTimeAsync(6_000);
    await result;
  });

  it('preserves optional fields and accepts missing entity arrays in posts and quotes', async () => {
    const photo = {
      type: 'photo',
      media_url_https: 'https://example.org/post.jpg',
      original_info: { width: 10, height: 10 },
    };
    const tweet = {
      ...TWEET,
      entities: { media: [] },
      quoted_tweet: { ...TWEET, id_str: '21', mediaDetails: [photo] },
    };
    fetchMock.mockResolvedValueOnce(json(tweet));

    await expect(NextJsTweetService.fetch('20')).resolves.toEqual(tweet);
  });

  it.each([
    ['missing author', { user: undefined }],
    ['missing text', { text: undefined }],
    ['invalid text range', { display_text_range: [0] }],
    ['invalid date', { created_at: 'not a date' }],
    ['missing count', { favorite_count: undefined }],
    ['invalid reply author', { in_reply_to_status_id_str: '19', in_reply_to_screen_name: {} }],
    ['broken mention', { entities: { user_mentions: [{}] } }],
    ['broken photo', { mediaDetails: [{ type: 'photo', media_url_https: 'invalid' }] }],
    [
      'video without an MP4 source',
      {
        mediaDetails: [
          {
            type: 'video',
            media_url_https: 'https://example.org/post.jpg',
            original_info: { width: 10, height: 10 },
            video_info: { variants: [] },
          },
        ],
      },
    ],
    ['broken quoted author', { quoted_tweet: { ...TWEET, user: {} } }],
  ])('rejects a post with %s', async (_, fields) => {
    fetchMock.mockResolvedValueOnce(json({ ...TWEET, ...fields }));

    await expect(NextJsTweetService.fetch('20')).rejects.toMatchObject({ code: ServerErrorCode.INVALID_RESPONSE });
  });

  it.each([
    ['a 404', () => new Response(null, { status: 404 })],
    ['an empty answer', () => json({})],
    ['a tombstone', () => json({ __typename: 'TweetTombstone' })],
    ['another kind of answer', () => json({ __typename: 'TweetUnavailable' })],
  ])('answers no post for %s', async (_, answer) => {
    fetchMock.mockResolvedValueOnce(answer());

    await expect(NextJsTweetService.fetch('20')).resolves.toBeNull();
  });

  it.each([
    ['a 403 (X refusing the read)', 403, ErrorCategory.Auth, AuthErrorCode.FORBIDDEN],
    ['a 500', 500, ErrorCategory.Server, ServerErrorCode.INTERNAL_ERROR],
    ['a 429', 429, ErrorCategory.RateLimit, undefined],
  ])('throws for %s, naming X’s address without the post', async (_, status, category, code) => {
    fetchMock.mockResolvedValueOnce(json({ error: 'Forbidden.' }, status));

    const error = await NextJsTweetService.fetch('20').catch((e: unknown) => e);
    expect(error).toMatchObject({
      category,
      service: ErrorService.NextJsServer,
      operation: 'fetchTweet',
      context: expect.objectContaining({ endpoint: ENDPOINT, statusCode: status }),
    });
    if (code) expect(error).toMatchObject({ code });
  });

  it('throws for a 200 that is no JSON, such as a challenge page', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<!DOCTYPE html>', { status: 200 }));

    await expect(NextJsTweetService.fetch('20')).rejects.toMatchObject({
      category: ErrorCategory.Server,
      code: ServerErrorCode.INVALID_RESPONSE,
      context: expect.objectContaining({ reason: 'not JSON' }),
    });
  });
});
