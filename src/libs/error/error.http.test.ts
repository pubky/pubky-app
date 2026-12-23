import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClientErrorCode, NetworkErrorCode, RateLimitErrorCode, TimeoutErrorCode } from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { HttpStatusCode } from '@/libs/http/http.types';
import { Logger } from '@/libs/logger/logger';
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

describe('safeFetch, the URL a failed request reports', () => {
  const ENDPOINT = 'https://service.example/v1/items/by-uri';
  const REQUEST = `${ENDPOINT}?${new URLSearchParams({ uri: 'https://example.org/private?token=secret' })}`;
  const failed = () => new TypeError('Failed to fetch');
  const aborted = () => new DOMException('The operation was aborted.', 'AbortError');
  const request = (rejection: unknown, reportUrl?: string) => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(rejection));
    return safeFetch(REQUEST, {}, ErrorService.Nexus, 'reportedUrl', reportUrl).catch((error) => error);
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is the request URL for a failed connection and for an aborted request', async () => {
    vi.spyOn(Logger, 'error').mockImplementation(() => {});

    const network = await request(failed());
    expect(network.code).toBe(NetworkErrorCode.CONNECTION_FAILED);
    expect(network.context.url).toBe(REQUEST);

    const timeout = await request(aborted());
    expect(timeout.code).toBe(TimeoutErrorCode.REQUEST_ABORTED);
    expect(timeout.context).toMatchObject({ url: REQUEST, signalAborted: false });
  });

  it('is `reportUrl` when the caller names one: the request’s query is in no context and no console argument', async () => {
    const report = vi.spyOn(Logger, 'error').mockImplementation(() => {});

    const network = await request(failed(), ENDPOINT);
    expect(network.code).toBe(NetworkErrorCode.CONNECTION_FAILED);
    expect(network.context.url).toBe(ENDPOINT);

    const timeout = await request(aborted(), ENDPOINT);
    expect(timeout.code).toBe(TimeoutErrorCode.REQUEST_ABORTED);
    expect(timeout.context).toMatchObject({ url: ENDPOINT, signalAborted: false });

    expect(report).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(report.mock.calls)).not.toMatch(/uri=|example\.org|secret/);
    // The request itself still goes to the full URL.
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(REQUEST, {});
  });
});
