import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerErrorCode } from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import * as errorReporting from '@/libs/observability/sentry';
import { shouldDropAppErrorFromSentry } from '@/libs/observability/sentry.utils';
import { getXPostSource, NextJsXPostService, X_POST_FAILED, X_POST_MAX_BYTES } from './x-post';

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const TWEET = { __typename: 'Tweet', id_str: '20', text: 'just setting up my twttr' };
/** What every error of this read names: the server's read of X, and X's address without the post. */
const READ = { service: ErrorService.NextJsServer, operation: 'fetchXPost' };
const ENDPOINT = 'https://cdn.syndication.twimg.com/tweet-result';

describe('NextJsXPostService.fetch', () => {
  const capture = vi.spyOn(errorReporting, 'captureAppError');
  beforeEach(() => {
    fetchMock.mockReset();
    capture.mockReset().mockImplementation(() => {});
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('reads the post from X’s syndication host as the app, with nothing of the viewer’s and no redirect', async () => {
    fetchMock.mockResolvedValueOnce(json(TWEET));

    await expect(NextJsXPostService.fetch('20')).resolves.toEqual(TWEET);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(getXPostSource('20'));
    expect(new URL(url).host).toBe('cdn.syndication.twimg.com');
    expect(new URL(url).searchParams.get('id')).toBe('20');
    expect(init).toMatchObject({ redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(init.headers['User-Agent']).toMatch(/^PubkyApp\/.+ \(\+https:\/\/pubky\.app\)$/);
    expect(Object.keys(init.headers)).toEqual(['User-Agent', 'Accept']);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ['a 404', () => new Response(null, { status: 404 })],
    ['a 400 (an ID X refuses)', () => new Response(null, { status: 400 })],
    ['an empty answer', () => json({})],
    ['a tombstone', () => json({ __typename: 'TweetTombstone' })],
    ['an answer that is no post', () => json({ errors: [] })],
    ['another kind of answer', () => json({ __typename: 'TweetUnavailable' })],
  ])('answers no post for %s, reporting nothing', async (_, answer) => {
    fetchMock.mockResolvedValueOnce(answer());

    await expect(NextJsXPostService.fetch('20')).resolves.toBeNull();
    expect(capture).not.toHaveBeenCalled();
  });

  it.each([
    ['a 500', 500, ErrorCategory.Server],
    ['a 503', 503, ErrorCategory.Server],
    ['a 429', 429, ErrorCategory.RateLimit],
  ])('answers failed for %s, reported once, never throwing', async (_, status, category) => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status }));

    await expect(NextJsXPostService.fetch('20')).resolves.toBe(X_POST_FAILED);
    // X's address without the post or the query.
    expect(capture).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        ...READ,
        category,
        context: expect.objectContaining({ endpoint: ENDPOINT, statusCode: status }),
      }),
    );
    expect(shouldDropAppErrorFromSentry(capture.mock.calls[0][0])).toBe(false);
  });

  it('reports the first 429 of a minute: the next ones are built for the repeat rule to drop', async () => {
    vi.useFakeTimers({ now: Date.now() + 5 * 60_000, toFake: ['Date'] });
    try {
      fetchMock.mockImplementation(async () => new Response(null, { status: 429 }));

      await expect(NextJsXPostService.fetch('20')).resolves.toBe(X_POST_FAILED);
      await expect(NextJsXPostService.fetch('21')).resolves.toBe(X_POST_FAILED);

      const [[first], [repeat]] = capture.mock.calls;
      expect(shouldDropAppErrorFromSentry(first)).toBe(false);
      expect(repeat).toMatchObject({ ...READ, context: { reportSuppressed: true } });
      expect(shouldDropAppErrorFromSentry(repeat)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  const timedOut = () => new DOMException('The operation was aborted due to timeout', 'TimeoutError');
  /**
   * A 200 whose body breaks off after its first bytes, as one the deadline cuts mid-body: the first read
   * gives the bytes, the next one fails (an error straight after `enqueue` would drop them unread).
   */
  const cutOff = () => {
    let reads = 0;
    return new Response(
      new ReadableStream<Uint8Array>({
        pull(controller) {
          if (reads++ === 0) controller.enqueue(new TextEncoder().encode('{"__typename":"Tw'));
          else controller.error(timedOut());
        },
      }),
    );
  };
  /** A 200 whose body fails before any byte, as one the deadline cuts right after the headers. */
  const cutOffAtOnce = () =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.error(timedOut());
        },
      }),
    );

  it('reads the first bytes of the body cut off mid-way before it fails: the case below is that one', async () => {
    const reader = cutOff().body!.getReader();

    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toBe('{"__typename":"Tw');
    await expect(reader.read()).rejects.toThrow('timeout');
  });

  it.each([
    [
      'a 200 that is a page, not JSON',
      () => new Response('<html>challenge</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
      'not JSON',
    ],
    ['a 200 that is no JSON object', () => json(['not', 'a', 'post']), 'not an object'],
    ['a 200 that is JSON but no object', () => json('ok'), 'not an object'],
    ['an answer larger than the cap', () => new Response(new Uint8Array(X_POST_MAX_BYTES + 1)), 'body_too_large'],
    // Unreadable, not "not JSON": the bytes that did arrive are never parsed as the answer.
    ['a body cut off after its first bytes (the deadline, a broken connection)', cutOff, 'body_unreadable'],
    ['a body that fails before any byte (the deadline right after the headers)', cutOffAtOnce, 'body_unreadable'],
    ['a 200 with no body', () => new Response(null, { status: 200 }), 'body_unreadable'],
  ])('answers failed for %s, reported once with the reason, never throwing', async (_, answer, reason) => {
    fetchMock.mockResolvedValueOnce(answer());

    await expect(NextJsXPostService.fetch('20')).resolves.toBe(X_POST_FAILED);
    // X's address without the post or the query, and nothing of X's answer.
    expect(capture).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        ...READ,
        category: ErrorCategory.Server,
        code: ServerErrorCode.INVALID_RESPONSE,
        context: { endpoint: ENDPOINT, statusCode: 200, reason },
      }),
    );
    expect(shouldDropAppErrorFromSentry(capture.mock.calls[0][0])).toBe(false);
  });

  it.each([
    ['the connection fails', () => new TypeError('fetch failed')],
    // What `AbortSignal.timeout` rejects with: `safeFetch` maps it to a network error, which stays reportable.
    ['X does not answer in time', () => new DOMException('The operation was aborted due to timeout', 'TimeoutError')],
  ])('answers failed when %s, reported once, never throwing', async (_, failure) => {
    fetchMock.mockRejectedValueOnce(failure());

    await expect(NextJsXPostService.fetch('20')).resolves.toBe(X_POST_FAILED);
    expect(capture).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ ...READ, category: ErrorCategory.Network }),
    );
    expect(shouldDropAppErrorFromSentry(capture.mock.calls[0][0])).toBe(false);
  });

  it.each(['20/../x', '99999999999999999999', '020', ''])('reads nothing for the ID %j', async (id) => {
    await expect(NextJsXPostService.fetch(id)).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
