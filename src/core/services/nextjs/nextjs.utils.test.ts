import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerErrorCode } from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { checkDnsSafety, normalizeImageUrl, readCappedBytes, readResponseBody } from './nextjs.utils';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

// Create stable mock references via vi.hoisted so they're shared
// between the vi.mock factories and the test assertions
const { mockResolve4, mockResolve6, mockIsIP, mockIsIpSafe } = vi.hoisted(() => ({
  mockResolve4: vi.fn<(hostname: string) => Promise<string[]>>(),
  mockResolve6: vi.fn<(hostname: string) => Promise<string[]>>(),
  mockIsIP: vi.fn<(input: string) => number>(),
  mockIsIpSafe: vi.fn<(ip: string) => boolean>(),
}));

vi.mock('dns/promises', () => ({
  default: { resolve4: mockResolve4, resolve6: mockResolve6 },
  resolve4: mockResolve4,
  resolve6: mockResolve6,
}));

vi.mock('net', () => ({
  default: { isIP: mockIsIP },
  isIP: mockIsIP,
}));

vi.mock('@/libs/network/network', () => ({
  isIpSafe: mockIsIpSafe,
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Creates a real ReadableStream that yields chunks in order. Needed because readResponseBody calls response.body.getReader(). */
function createReadableStream(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  let index = 0;
  return new ReadableStream({
    pull(controller) {
      if (index < chunks.length) {
        controller.enqueue(chunks[index++]);
      } else {
        controller.close();
      }
    },
  });
}

function createMockResponse(body: string): Response {
  const encoded = new TextEncoder().encode(body);
  return new Response(createReadableStream([encoded]));
}

const EXPECTED_DNS_ERROR_CODES = [
  'ENOTFOUND',
  'ESERVFAIL',
  'ETIMEDOUT',
  'ETIMEOUT',
  'EAI_AGAIN',
  'ENODATA',
  'EREFUSED',
  'ECONNREFUSED',
  'ECANCELLED',
  'EDESTRUCTION',
];

const createDnsError = (code: string) => Object.assign(new Error(code), { code });

// ---------------------------------------------------------------------------
// checkDnsSafety
// ---------------------------------------------------------------------------

describe('checkDnsSafety', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsIP.mockReturnValue(0);
    mockIsIpSafe.mockReturnValue(true);
    mockResolve4.mockResolvedValue([]);
    mockResolve6.mockResolvedValue([]);
  });

  it('should resolve hostname via DNS and pass when every resolved IP is safe', async () => {
    mockResolve4.mockResolvedValueOnce(['1.2.3.4']);
    mockResolve6.mockResolvedValueOnce(['2001:4860:4860::8888']);

    await expect(checkDnsSafety('example.com')).resolves.toEqual({
      ok: true,
      addresses: [
        { address: '1.2.3.4', family: 4 },
        { address: '2001:4860:4860::8888', family: 6 },
      ],
    });
    expect(mockResolve4).toHaveBeenCalledWith('example.com');
    expect(mockResolve6).toHaveBeenCalledWith('example.com');
    expect(mockIsIpSafe).toHaveBeenCalledWith('1.2.3.4');
    expect(mockIsIpSafe).toHaveBeenCalledWith('2001:4860:4860::8888');
  });

  it('should return unsafe_ip when any resolved address is unsafe', async () => {
    mockResolve4.mockResolvedValueOnce(['1.2.3.4', '127.0.0.2']);
    mockIsIpSafe.mockImplementation((ip) => ip !== '127.0.0.2');

    await expect(checkDnsSafety('example.com')).resolves.toEqual({ ok: false, reason: 'unsafe_ip' });
    expect(mockIsIpSafe).toHaveBeenCalledWith('1.2.3.4');
    expect(mockIsIpSafe).toHaveBeenCalledWith('127.0.0.2');
  });

  it('should return unsafe_ip when an AAAA record is unsafe', async () => {
    mockResolve4.mockResolvedValueOnce(['1.2.3.4']);
    mockResolve6.mockResolvedValueOnce(['::1']);
    mockIsIpSafe.mockImplementation((ip) => ip !== '::1');

    await expect(checkDnsSafety('example.com')).resolves.toEqual({ ok: false, reason: 'unsafe_ip' });
    expect(mockIsIpSafe).toHaveBeenCalledWith('::1');
  });

  it('should skip DNS resolution when hostname is already an IP', async () => {
    mockIsIP.mockReturnValue(4);

    await expect(checkDnsSafety('1.2.3.4')).resolves.toEqual({
      ok: true,
      addresses: [{ address: '1.2.3.4', family: 4 }],
    });
    expect(mockResolve4).not.toHaveBeenCalled();
    expect(mockResolve6).not.toHaveBeenCalled();
    expect(mockIsIpSafe).toHaveBeenCalledWith('1.2.3.4');
  });

  it('should normalize bracketed IPv6 literals before safety checks', async () => {
    mockIsIP.mockImplementation((input) => (input === '2001:4860:4860::8888' ? 6 : 0));

    await expect(checkDnsSafety('[2001:4860:4860::8888]')).resolves.toEqual({
      ok: true,
      addresses: [{ address: '2001:4860:4860::8888', family: 6 }],
    });
    expect(mockResolve4).not.toHaveBeenCalled();
    expect(mockResolve6).not.toHaveBeenCalled();
    expect(mockIsIpSafe).toHaveBeenCalledWith('2001:4860:4860::8888');
  });

  it('should return dns_failed when DNS resolves to empty addresses', async () => {
    mockResolve4.mockResolvedValueOnce([]);
    mockResolve6.mockResolvedValueOnce([]);

    await expect(checkDnsSafety('empty.com')).resolves.toEqual({ ok: false, reason: 'dns_failed' });
  });

  it.each(EXPECTED_DNS_ERROR_CODES)('should return dns_failed for expected DNS error %s', async (code) => {
    const error = createDnsError(code);
    mockResolve4.mockRejectedValueOnce(error);

    await expect(checkDnsSafety('bad.com')).resolves.toEqual({
      ok: false,
      reason: 'dns_failed',
      cause: error,
    });
  });

  it('should normalize unexpected DNS resolver errors', async () => {
    const rawError = new Error('resolver bug');
    mockResolve4.mockRejectedValueOnce(rawError);

    await expect(checkDnsSafety('bad.com')).rejects.toMatchObject({
      category: ErrorCategory.Server,
      code: ServerErrorCode.UNKNOWN_ERROR,
      service: ErrorService.NextJsServer,
      operation: 'checkDnsSafety',
      cause: rawError,
      context: { hostname: 'bad.com' },
    });
  });

  it('should allow one DNS family to fail when another family resolves safely', async () => {
    mockResolve4.mockRejectedValueOnce(createDnsError('ENODATA'));
    mockResolve6.mockResolvedValueOnce(['2001:4860:4860::8888']);

    await expect(checkDnsSafety('ipv6.example.com')).resolves.toEqual({
      ok: true,
      addresses: [{ address: '2001:4860:4860::8888', family: 6 }],
    });
  });

  it('should return unsafe_ip when resolved IP is unsafe', async () => {
    mockResolve4.mockResolvedValueOnce(['127.0.0.1']);
    mockIsIpSafe.mockReturnValue(false);

    await expect(checkDnsSafety('unsafe.test')).resolves.toEqual({ ok: false, reason: 'unsafe_ip' });
  });
});

// ---------------------------------------------------------------------------
// readResponseBody
// ---------------------------------------------------------------------------

describe('readResponseBody', () => {
  it('should read response body as text', async () => {
    const response = createMockResponse('hello world');

    const result = await readResponseBody(response);

    expect(result).toEqual({ ok: true, body: 'hello world' });
  });

  it('should return body_unreadable when response has no body', async () => {
    const response = new Response(null);
    // Override body to be undefined
    Object.defineProperty(response, 'body', { value: undefined });

    await expect(readResponseBody(response)).resolves.toEqual({ ok: false, reason: 'body_unreadable' });
  });

  it('should return body_too_large when response exceeds 5MB', async () => {
    const bigChunk = new Uint8Array(6 * 1024 * 1024); // 6MB
    const response = new Response(createReadableStream([bigChunk]));

    await expect(readResponseBody(response)).resolves.toEqual({ ok: false, reason: 'body_too_large' });
  });

  it('should return body_unreadable when the stream errors mid-body', async () => {
    // A remote that dies mid-body is an expected enrichment failure: the reader reports it as
    // data so the caller can serve fallback metadata without an Err.*/Sentry event.
    const streamError = new Error('network stream broken');
    let callCount = 0;
    const failingStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (callCount++ === 0) {
          controller.enqueue(new TextEncoder().encode('partial'));
        } else {
          controller.error(streamError);
        }
      },
    });
    const response = new Response(failingStream);

    await expect(readResponseBody(response)).resolves.toEqual({ ok: false, reason: 'body_unreadable' });
  });

  it('should return body_timeout when the body stalls past the read deadline', async () => {
    vi.useFakeTimers();
    try {
      // A stream that never yields a chunk: only the read deadline ends the read.
      const response = new Response(new ReadableStream<Uint8Array>({ pull: () => new Promise(() => {}) }));

      const result = readResponseBody(response);
      await vi.runAllTimersAsync();

      await expect(result).resolves.toEqual({ ok: false, reason: 'body_timeout' });
    } finally {
      vi.useRealTimers();
    }
  });
});

// ---------------------------------------------------------------------------
// readCappedBytes
// ---------------------------------------------------------------------------

describe('readCappedBytes', () => {
  const bytes = (...values: number[]) => new Uint8Array(values);
  const streamed = (...chunks: Uint8Array[]) =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk);
          controller.close();
        },
      }),
    );

  it('joins the body up to the cap', async () => {
    await expect(readCappedBytes(streamed(bytes(1, 2), bytes(3)), 3)).resolves.toEqual({
      ok: true,
      bytes: bytes(1, 2, 3),
    });
  });

  it('stops at the first byte past the cap, whatever the headers said', async () => {
    await expect(readCappedBytes(streamed(bytes(1, 2), bytes(3, 4)), 3)).resolves.toEqual({
      ok: false,
      reason: 'body_too_large',
    });
  });

  it('says a body that fails mid-read or is missing could not be read', async () => {
    // The first read gives a byte and the next one fails: an error straight after `enqueue` in
    // `start()` would drop the byte, and the first read would fail with nothing read.
    let reads = 0;
    const failing = new Response(
      new ReadableStream<Uint8Array>({
        pull(controller) {
          if (reads++ === 0) controller.enqueue(bytes(1));
          else controller.error(new Error('reset'));
        },
      }),
    );
    await expect(readCappedBytes(failing, 10)).resolves.toEqual({ ok: false, reason: 'body_unreadable' });
    // Asked twice: the byte was read before the failure.
    expect(reads).toBe(2);
    await expect(readCappedBytes(new Response(null), 10)).resolves.toEqual({ ok: false, reason: 'body_unreadable' });
  });
});

// ---------------------------------------------------------------------------
// normalizeImageUrl
// ---------------------------------------------------------------------------

describe('normalizeImageUrl', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsIP.mockReturnValue(0);
    mockIsIpSafe.mockReturnValue(true);
    mockResolve4.mockResolvedValue(['1.2.3.4']);
    mockResolve6.mockResolvedValue([]);
  });

  it('should resolve relative URL to absolute', async () => {
    const result = await normalizeImageUrl('/image.png', 'https://example.com/page');

    expect(result).toBe('https://example.com/image.png');
  });

  it('should return null for non-HTTP protocols', async () => {
    const result = await normalizeImageUrl('ftp://example.com/image.png', 'https://example.com');

    expect(result).toBeNull();
  });

  it('should return null when DNS validation fails', async () => {
    mockResolve4.mockRejectedValueOnce(createDnsError('ENOTFOUND'));

    const result = await normalizeImageUrl('https://bad.com/image.png', 'https://example.com');

    expect(result).toBeNull();
  });

  it('should return null when DNS resolves to an unsafe IP', async () => {
    mockResolve4.mockResolvedValueOnce(['127.0.0.1']);
    mockIsIpSafe.mockReturnValue(false);

    const result = await normalizeImageUrl('https://unsafe.test/image.png', 'https://example.com');

    expect(result).toBeNull();
  });

  it('should normalize unexpected image DNS safety errors', async () => {
    const rawError = new Error('resolver bug');
    mockResolve4.mockRejectedValueOnce(rawError);

    await expect(normalizeImageUrl('https://bad.com/image.png', 'https://example.com')).rejects.toMatchObject({
      category: ErrorCategory.Server,
      code: ServerErrorCode.UNKNOWN_ERROR,
      operation: 'checkDnsSafety',
      cause: rawError,
      context: { hostname: 'bad.com' },
    });
  });

  it('should return null for invalid URLs', async () => {
    const result = await normalizeImageUrl('://invalid', 'not-a-url');

    expect(result).toBeNull();
  });
});
