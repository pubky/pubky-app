import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KeyedSlots } from '@/utils/keyed-slots';
import {
  fetchGuardedImage,
  fetchGuardedPage,
  GUARDED_IMAGE_BUSY,
  GUARDED_IMAGE_FAILED,
  type TGuardedImageRead,
} from './nextjs.image';

// The real address checks (`checkDnsSafety`, `isIpSafe`) run: only the socket agent and `fetch` are stubbed.
vi.mock('./og-metadata/og-metadata', () => ({ SAFE_OG_METADATA_DISPATCHER: { guarded: true } }));

const mockFetch = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>();
const read = (src: string, enterHop?: TGuardedImageRead['enterHop']) =>
  fetchGuardedImage(new URL(src), {
    enterHop,
    maxBytes: 1024,
    timeoutMs: 1_000,
    maxRedirects: 3,
    headers: {},
    allowsHop: () => true,
    types: ['image/png'],
    operation: 'test',
  });

beforeEach(() => {
  mockFetch.mockReset();
  vi.stubGlobal('fetch', mockFetch);
});
afterEach(() => vi.unstubAllGlobals());

describe('fetchGuardedImage, with the real address checks', () => {
  it.each([
    'http://127.0.0.1/x.png',
    'http://2130706433/x.png',
    'http://0x7f.0.0.1/x.png',
    'http://0177.0.0.1/x.png',
    'http://10.0.0.5/x.png',
    'http://169.254.169.254/latest/meta-data',
    'http://100.64.0.1/x.png',
    'http://[::1]/x.png',
    'http://[::ffff:127.0.0.1]/x.png',
    'http://[fd00::1]/x.png',
    'http://[fe80::1]/x.png',
    'http://0.0.0.0/x.png',
  ])('never asks %s', async (src) => {
    await expect(read(src)).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('asks a slot for every hop, holds them for the read and gives them back, or is busy without one', async () => {
    const entered: string[] = [];
    const released: string[] = [];
    mockFetch
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'http://8.8.4.4/y.png' } }))
      .mockResolvedValueOnce(
        new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), {
          headers: { 'content-type': 'image/png' },
        }),
      );
    const enterHop = async (url: URL) => {
      entered.push(url.hostname);
      return () => released.push(url.hostname);
    };
    await expect(read('http://8.8.8.8/x.png', enterHop)).resolves.toMatchObject({ contentType: 'image/png' });
    expect(entered).toEqual(['8.8.8.8', '8.8.4.4']);
    expect(released).toEqual(['8.8.8.8', '8.8.4.4']);

    mockFetch.mockReset();
    await expect(read('http://8.8.8.8/x.png', async () => null)).resolves.toBe(GUARDED_IMAGE_BUSY);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('leaves no slot behind when its read times out while waiting for its site', async () => {
    vi.useFakeTimers();
    const slots = new KeyedSlots(1);
    const holder = await slots.acquire('8.8.8.8', 0);
    const pending = fetchGuardedImage(new URL('http://8.8.8.8/x.png'), {
      maxBytes: 1024,
      timeoutMs: 1_000,
      maxRedirects: 3,
      headers: {},
      allowsHop: () => true,
      types: ['image/png'],
      operation: 'test',
      enterHop: (url, signal) => slots.acquire(url.hostname, 10_000, signal),
    });
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(pending).resolves.not.toMatchObject({ contentType: expect.any(String) });

    holder?.();
    expect(slots.holders('8.8.8.8')).toBe(0);
    await expect(slots.acquire('8.8.8.8', 0)).resolves.not.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('never follows a redirect to an encoded private address', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(null, { status: 302, headers: { location: 'http://0x7f000001/x.png' } }),
    );
    await expect(read('http://8.8.8.8/x.png')).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe('fetchGuardedPage, with the real address checks', () => {
  const readPage = (src: string, maxBytes = 1024, allowsHop: (url: URL) => boolean = () => true) =>
    fetchGuardedPage(new URL(src), {
      maxBytes,
      timeoutMs: 1_000,
      maxRedirects: 3,
      headers: { Accept: 'text/html' },
      allowsHop,
      operation: 'test',
    });
  const page = (body: BodyInit, status = 200, contentType = 'text/html; charset=utf-8') =>
    new Response(body, { status, headers: { 'content-type': contentType } });

  it.each(['http://127.0.0.1/', 'http://169.254.169.254/latest/meta-data', 'http://[::1]/', 'http://10.0.0.5/'])(
    'never asks %s',
    async (src) => {
      await expect(readPage(src)).resolves.toBeNull();
      expect(mockFetch).not.toHaveBeenCalled();
    },
  );

  it('hands back the page’s markup and the address that answered, after its redirects', async () => {
    mockFetch
      .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: 'http://8.8.4.4/home' } }))
      .mockResolvedValueOnce(page('<html><head><link rel="icon" href="i.png"></head></html>'));

    const read = await readPage('http://8.8.8.8/');

    expect(read).toMatchObject({ html: '<html><head><link rel="icon" href="i.png"></head></html>' });
    expect(read !== null && typeof read === 'object' && String(read.url)).toBe('http://8.8.4.4/home');
    const [, init] = mockFetch.mock.calls[1];
    expect(init.redirect).toBe('manual');
    expect(init.credentials).toBe('omit');
    expect(new Headers(init.headers).get('accept')).toBe('text/html');
  });

  it('reads the page a site answers with whatever its status: an error page or a bot check names its icon too', async () => {
    for (const status of [403, 404, 503]) {
      mockFetch.mockResolvedValueOnce(page('<title>Just a moment...</title>', status));
      await expect(readPage('http://8.8.8.8/')).resolves.toMatchObject({ html: '<title>Just a moment...</title>' });
    }
  });

  it('reads only the page’s first bytes and leaves the rest', async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new TextEncoder().encode('abcdefgh'));
      },
    });
    mockFetch.mockResolvedValueOnce(page(body));

    await expect(readPage('http://8.8.8.8/', 20)).resolves.toMatchObject({ html: 'abcdefghabcdefghabcd' });
    expect(pulled).toBeLessThan(10);
  });

  it.each(['image/png', 'application/json', 'text/plain', 'image/svg+xml'])(
    'has no page for an answer that is %s',
    async (contentType) => {
      mockFetch.mockResolvedValueOnce(page('<link rel="icon" href="i.png">', 200, contentType));
      await expect(readPage('http://8.8.8.8/')).resolves.toBeNull();
    },
  );

  it('asks no address its guard refuses, the first one or a redirect’s', async () => {
    const sameHost = (url: URL) => url.hostname === '8.8.8.8';
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'http://8.8.4.4/' } }));
    await expect(readPage('http://8.8.8.8/', 1024, sameHost)).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);

    mockFetch.mockReset();
    await expect(readPage('http://8.8.4.4/', 1024, sameHost)).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('is a failed read when the page does not come in time', async () => {
    vi.useFakeTimers();
    mockFetch.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          );
        }),
    );
    const pending = readPage('http://8.8.8.8/');
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(pending).resolves.toBe(GUARDED_IMAGE_FAILED);
    vi.useRealTimers();
  });
});
