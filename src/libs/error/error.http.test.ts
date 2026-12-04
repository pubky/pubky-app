import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/libs/error/error';
import { ClientErrorCode, NetworkErrorCode, RateLimitErrorCode, TimeoutErrorCode } from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { HttpStatusCode } from '@/libs/http/http.types';
import { claimRateLimitReport, httpResponseToError, safeFetch } from './error.http';

const MINUTE_MS = 60_000;
const T0 = Date.parse('2026-09-16T12:00:00.000Z');

const rateLimitedResponse = () =>
  new Response(null, {
    status: HttpStatusCode.TOO_MANY_REQUESTS,
    statusText: 'Too Many Requests',
    headers: { 'retry-after': '7' },
  });

describe('claimRateLimitReport', () => {
  it('claims the first report for a service and operation', () => {
    expect(claimRateLimitReport(ErrorService.Nexus, 'claimFirst', T0)).toBe(true);
  });

  it('suppresses a repeat inside the window and reports again after it', () => {
    const operation = 'claimWindow';

    expect(claimRateLimitReport(ErrorService.Nexus, operation, T0)).toBe(true);
    expect(claimRateLimitReport(ErrorService.Nexus, operation, T0 + MINUTE_MS - 1)).toBe(false);
    expect(claimRateLimitReport(ErrorService.Nexus, operation, T0 + MINUTE_MS)).toBe(true);
  });

  it('scopes the window to one service and operation', () => {
    expect(claimRateLimitReport(ErrorService.Nexus, 'claimScoped', T0)).toBe(true);
    expect(claimRateLimitReport(ErrorService.Nexus, 'claimScopedOther', T0)).toBe(true);
    expect(claimRateLimitReport(ErrorService.Homeserver, 'claimScoped', T0)).toBe(true);
  });

  it('keeps the remembered key count bounded', () => {
    // Filling past the cap evicts the oldest key, so an operation reported long ago
    // starts a fresh window instead of leaking entries forever.
    for (let i = 0; i < 120; i++) claimRateLimitReport(ErrorService.Nexus, `claimBounded${i}`, T0);

    expect(claimRateLimitReport(ErrorService.Nexus, 'claimBounded0', T0)).toBe(true);
  });
});

describe('httpResponseToError 429 reporting', () => {
  const url = 'https://nexus.pubky.app/v1/hot';

  it('reports the first 429 and tags repeats of the same operation', () => {
    const first = httpResponseToError(rateLimitedResponse(), ErrorService.Nexus, 'wiringRepeat', url);
    const repeat = httpResponseToError(rateLimitedResponse(), ErrorService.Nexus, 'wiringRepeat', url);

    expect(first.category).toBe(ErrorCategory.RateLimit);
    expect(first.code).toBe(RateLimitErrorCode.RATE_LIMITED);
    expect(first.context?.retryAfter).toBe(7);
    expect(first.context?.reportSuppressed).toBeUndefined();

    // The repeat is still a full AppError: only the Sentry report is suppressed.
    expect(repeat.category).toBe(ErrorCategory.RateLimit);
    expect(repeat.code).toBe(RateLimitErrorCode.RATE_LIMITED);
    expect(repeat.context?.retryAfter).toBe(7);
    expect(repeat.context?.reportSuppressed).toBe(true);
  });

  it('does not tag other statuses for the same operation', () => {
    const notFound = httpResponseToError(
      new Response(null, { status: HttpStatusCode.NOT_FOUND }),
      ErrorService.Nexus,
      'wiringOtherStatus',
      url,
    );

    expect(notFound.code).toBe(ClientErrorCode.NOT_FOUND);
    expect(notFound.context?.reportSuppressed).toBeUndefined();
  });
});

describe('safeFetch URL sanitization', () => {
  const baseUrl = 'https://support.example.test/api/v1/contacts/search';
  const sensitiveUrl = `${baseUrl}?q=someone%40example.com#frag`;

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function catchSafeFetchError(url: string, options: RequestInit = {}): Promise<AppError> {
    try {
      await safeFetch(url, options, ErrorService.Nexus, 'searchContacts');
    } catch (error) {
      if (error instanceof AppError) return error;
      throw error;
    }
    throw new Error('Expected safeFetch to reject');
  }

  it('strips query string and fragment from context.url on network failure', async () => {
    const cause = new TypeError('Failed to fetch');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(cause));

    const error = await catchSafeFetchError(sensitiveUrl);
    const serializedContext = JSON.stringify(error.context);

    expect(error.category).toBe(ErrorCategory.Network);
    expect(error.code).toBe(NetworkErrorCode.CONNECTION_FAILED);
    expect(error.context?.url).toBe(baseUrl);
    expect(error.cause).toBe(cause);
    expect(serializedContext).not.toContain('q=');
    expect(serializedContext).not.toContain('someone@example.com');
    expect(serializedContext).not.toContain('someone%40example.com');
    expect(serializedContext).not.toContain('%40');
  });

  it('strips query string and fragment from context.url on abort', async () => {
    const controller = new AbortController();
    controller.abort();
    const cause = new DOMException('The operation was aborted.', 'AbortError');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(cause));

    const error = await catchSafeFetchError(sensitiveUrl, { signal: controller.signal });
    const serializedContext = JSON.stringify(error.context);

    expect(error.category).toBe(ErrorCategory.Timeout);
    expect(error.code).toBe(TimeoutErrorCode.REQUEST_ABORTED);
    expect(error.context?.url).toBe(baseUrl);
    expect(error.context?.signalAborted).toBe(true);
    expect(error.cause).toBe(cause);
    expect(serializedContext).not.toContain('q=');
    expect(serializedContext).not.toContain('someone@example.com');
    expect(serializedContext).not.toContain('someone%40example.com');
    expect(serializedContext).not.toContain('%40');
  });

  it('strips query string and fragment when fetch rejection message includes the request URL', async () => {
    const relativeUrl = '/api/v1/contacts/search?q=someone%40example.com#frag';
    const cause = new TypeError(`Failed to parse URL from ${relativeUrl}`);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(cause));

    const error = await catchSafeFetchError(relativeUrl);

    expect(error.category).toBe(ErrorCategory.Network);
    expect(error.code).toBe(NetworkErrorCode.CONNECTION_FAILED);
    expect(error.context?.url).toBe('/api/v1/contacts/search');
    expect(error.message).toBe('Failed to parse URL from /api/v1/contacts/search');
    expect(error.message).not.toContain('q=');
    expect(error.message).not.toContain('someone%40example.com');
    expect(error.message).not.toContain('%40');
    expect(error.cause).toBe(cause);
    expect(cause.message).toBe(`Failed to parse URL from ${relativeUrl}`);
  });

  it('strips query string from message when fetch omits the fragment', async () => {
    const cause = new TypeError(`Request failed for ${baseUrl}?q=someone%40example.com`);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(cause));

    const error = await catchSafeFetchError(sensitiveUrl);

    expect(error.context?.url).toBe(baseUrl);
    expect(error.message).toBe(`Request failed for ${baseUrl}`);
    expect(error.cause).toBe(cause);
  });

  it('treats replacement tokens like $& in the URL path literally when sanitizing messages', async () => {
    const pathWithToken = 'https://support.example.test/api/$&/search';
    const urlWithToken = `${pathWithToken}?q=someone%40example.com#frag`;

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError(`Failed to parse URL from ${urlWithToken}`)));
    const fullUrlError = await catchSafeFetchError(urlWithToken);

    expect(fullUrlError.context?.url).toBe(pathWithToken);
    expect(fullUrlError.message).toBe(`Failed to parse URL from ${pathWithToken}`);
    expect(fullUrlError.message).not.toContain('q=');
    expect(fullUrlError.message).not.toContain('someone%40example.com');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError(`Request failed for ${pathWithToken}?q=someone%40example.com`)),
    );
    const noFragmentError = await catchSafeFetchError(urlWithToken);

    expect(noFragmentError.context?.url).toBe(pathWithToken);
    expect(noFragmentError.message).toBe(`Request failed for ${pathWithToken}`);
    expect(noFragmentError.message).not.toContain('q=');
    expect(noFragmentError.message).not.toContain('someone%40example.com');
  });

  it('handles malformed URLs and fragment-before-query strings without throwing', async () => {
    const malformedUrl = 'not a valid url#frag?q=someone%40example.com';
    const cause = new TypeError(`Failed to parse URL from ${malformedUrl}`);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(cause));

    const error = await catchSafeFetchError(malformedUrl);

    expect(error.context?.url).toBe('not a valid url');
    expect(error.message).toBe('Failed to parse URL from not a valid url');
    expect(error.cause).toBe(cause);
  });

  it('records a URL without a query string or fragment unchanged', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const networkError = await catchSafeFetchError(baseUrl);
    expect(networkError.context?.url).toBe(baseUrl);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('The operation was aborted.', 'AbortError')));
    const abortError = await catchSafeFetchError(baseUrl);
    expect(abortError.context?.url).toBe(baseUrl);
  });
});
