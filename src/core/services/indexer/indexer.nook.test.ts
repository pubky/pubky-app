import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { asOpaque } from '@/test-utils/type-assertions';
import { NookService } from './indexer.nook';

const mockFetch = vi.fn();
const NOOK = 'https://nook.example.com';
const LINK = 'pubkyauth://signin_grant?relay=https%3A%2F%2Frelay.example.com&secret=abc';

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' }, ...init });

describe('NookService.startEnrollment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', asOpaque<typeof fetch>(mockFetch));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('posts to the Nook’s enroll route and answers the link to approve', async () => {
    mockFetch.mockResolvedValue(json({ url: LINK }));

    expect(await NookService.startEnrollment(NOOK)).toEqual({ status: 'ready', url: LINK });
    expect(mockFetch).toHaveBeenCalledWith(
      `${NOOK}/enroll`,
      expect.objectContaining({ method: 'POST', cache: 'no-store', redirect: 'error' }),
    );
  });

  it('is busy when the Nook has too many enrollments waiting', async () => {
    mockFetch.mockResolvedValue(new Response('too many enrollments are waiting for approval', { status: 503 }));

    expect(await NookService.startEnrollment(NOOK)).toEqual({ status: 'busy' });
  });

  it.each([
    ['a server error', () => new Response('the enrollment could not start', { status: 500 }), ErrorCategory.Server],
    ['a body that is no JSON', () => new Response('<html></html>', { status: 200 }), ErrorCategory.Server],
    ['a body without a link', () => json({ ok: true }), ErrorCategory.Server],
    ['a link that is no Pubky auth link', () => json({ url: 'https://evil.example.com' }), ErrorCategory.Server],
  ])('throws on %s', async (_, answer, category) => {
    mockFetch.mockResolvedValue(answer());

    await expect(NookService.startEnrollment(NOOK)).rejects.toMatchObject({
      category,
      service: ErrorService.Nook,
      operation: 'startEnrollment',
    });
  });

  it('throws a network error when the Nook cannot be reached', async () => {
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(NookService.startEnrollment(NOOK)).rejects.toMatchObject({
      category: ErrorCategory.Network,
      service: ErrorService.Nook,
    });
  });

  it('gives up on a Nook that does not answer', async () => {
    vi.useFakeTimers();
    mockFetch.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))),
        ),
    );

    const answer = expect(NookService.startEnrollment(NOOK)).rejects.toMatchObject({
      category: ErrorCategory.Timeout,
      service: ErrorService.Nook,
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await answer;
  });
});
