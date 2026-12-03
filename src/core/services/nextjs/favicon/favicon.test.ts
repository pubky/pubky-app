import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAVICON_MAX_BYTES, FAVICON_MAX_REQUESTS, FAVICON_PAGE_MAX_BYTES, NextJsFaviconService } from './favicon';

const { mockCheckDnsSafety } = vi.hoisted(() => ({
  mockCheckDnsSafety: vi.fn<(hostname: string) => Promise<{ ok: boolean; reason?: string }>>(),
}));

vi.mock('../nextjs.utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../nextjs.utils')>();
  return { ...actual, checkDnsSafety: mockCheckDnsSafety };
});

// The link preview's guarded dispatcher is a real socket agent; the tests stub `fetch` itself.
vi.mock('../og-metadata/og-metadata', () => ({ SAFE_OG_METADATA_DISPATCHER: { guarded: true } }));

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const ICO = new Uint8Array([0x00, 0x00, 0x01, 0x00, 0x05, 0x00]);
const PRIVATE_HOSTS = new Set(['internal.example', 'internal.cdn.example', '10.0.0.5', '169.254.169.254']);

const mockFetch = vi.fn<(url: URL, init: RequestInit & { dispatcher?: unknown }) => Promise<Response>>();

const image = (body: BodyInit, headers: Record<string, string> = { 'content-type': 'image/png' }) =>
  new Response(body, { status: 200, headers });
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });

beforeEach(() => {
  mockFetch.mockReset();
  mockCheckDnsSafety.mockReset();
  mockCheckDnsSafety.mockImplementation(async (hostname) =>
    PRIVATE_HOSTS.has(hostname) ? { ok: false, reason: 'unsafe_ip' } : { ok: true },
  );
  vi.stubGlobal('fetch', mockFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('NextJsFaviconService.fetch', () => {
  it('serves a raster icon as the type its bytes are, through the guarded dispatcher', async () => {
    mockFetch.mockResolvedValueOnce(image(PNG, { 'content-type': 'image/x-icon' }));

    const icon = await NextJsFaviconService.fetch(new URL('https://open.spotify.com/favicon.ico'));

    expect(icon?.contentType).toBe('image/png');
    expect(new Uint8Array(icon!.body)).toEqual(PNG);
    const [url, init] = mockFetch.mock.calls[0];
    expect(String(url)).toBe('https://open.spotify.com/favicon.ico');
    expect(init.dispatcher).toEqual({ guarded: true });
    expect(init.redirect).toBe('manual');
    expect(init.credentials).toBe('omit');
    // Nothing of the viewer's request is passed on: no cookie, authorization or forwarded address.
    const headers = new Headers(init.headers);
    expect([...headers.keys()].sort()).toEqual(['accept', 'user-agent']);
    // The short identity: a full desktop-Chrome string gets a bot check from some sites instead of the icon.
    expect(headers.get('user-agent')).toBe('Mozilla/5.0');
    expect(headers.get('accept')).toBe('image/webp,image/png,image/x-icon,image/*;q=0.8');
  });

  it('sends the same headers on every redirect hop', async () => {
    mockFetch.mockResolvedValueOnce(redirect('https://www.mixcloud.com/favicon.ico')).mockResolvedValueOnce(image(PNG));

    await expect(NextJsFaviconService.fetch(new URL('https://mixcloud.com/favicon.ico'))).resolves.not.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(2);
    for (const [, init] of mockFetch.mock.calls) {
      const headers = new Headers(init.headers);
      expect([...headers.keys()].sort()).toEqual(['accept', 'user-agent']);
      expect(headers.get('user-agent')).toBe('Mozilla/5.0');
      expect(headers.get('accept')).toBe('image/webp,image/png,image/x-icon,image/*;q=0.8');
    }
  });

  it('never asks a host whose addresses are private', async () => {
    await expect(NextJsFaviconService.fetch(new URL('https://internal.example/favicon.ico'))).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('checks every redirect hop and stops at one to a private address', async () => {
    mockFetch.mockResolvedValueOnce(redirect('https://internal.cdn.example/latest/meta-data'));

    await expect(NextJsFaviconService.fetch(new URL('https://cdn.example/favicon.ico'))).resolves.toBeNull();
    expect(mockCheckDnsSafety).toHaveBeenCalledWith('internal.cdn.example');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['another site', 'https://example.com/favicon.ico', 'https://evil.example/favicon.ico'],
    ['an IP address', 'https://example.com/favicon.ico', 'https://169.254.169.254/latest/meta-data'],
    ['plain http', 'https://example.com/favicon.ico', 'http://www.example.com/favicon.ico'],
    ['another port', 'https://example.com/favicon.ico', 'https://www.example.com:8443/favicon.ico'],
    [
      'another tenant of a shared hosting domain',
      'https://alice.github.io/favicon.ico',
      'https://mallory.github.io/x.png',
    ],
  ])('follows no redirect to %s', async (_case, source, location) => {
    mockFetch.mockResolvedValueOnce(redirect(location));

    await expect(NextJsFaviconService.fetch(new URL(source))).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('follows a redirect within the site, to its www host or another subdomain', async () => {
    mockFetch
      .mockResolvedValueOnce(redirect('https://www.example.com/favicon.ico'))
      .mockResolvedValueOnce(redirect('https://static.example.com/icons/favicon.png'))
      .mockResolvedValueOnce(image(PNG));

    const icon = await NextJsFaviconService.fetch(new URL('https://example.com/favicon.ico'));

    expect(icon?.contentType).toBe('image/png');
    expect(mockFetch.mock.calls.map(([url]) => String(url))).toEqual([
      'https://example.com/favicon.ico',
      'https://www.example.com/favicon.ico',
      'https://static.example.com/icons/favicon.png',
    ]);
  });

  it('follows a public redirect, and refuses non-web schemes and credentials in one', async () => {
    mockFetch.mockResolvedValueOnce(redirect('/static/icon.png')).mockResolvedValueOnce(image(PNG));
    const followed = await NextJsFaviconService.fetch(new URL('https://www.example.com/favicon.ico'));
    expect(followed?.contentType).toBe('image/png');
    expect(String(mockFetch.mock.calls[1][0])).toBe('https://www.example.com/static/icon.png');

    mockFetch.mockReset();
    mockFetch.mockResolvedValueOnce(redirect('file:///etc/passwd'));
    await expect(NextJsFaviconService.fetch(new URL('https://a.example/favicon.ico'))).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);

    mockFetch.mockReset();
    mockFetch.mockResolvedValueOnce(redirect('https://user:pass@www.a.example/favicon.ico'));
    await expect(NextJsFaviconService.fetch(new URL('https://a.example/favicon.ico'))).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('gives up after three redirects', async () => {
    mockFetch.mockImplementation(async () => redirect('https://loop.example/favicon.ico'));
    await expect(NextJsFaviconService.fetch(new URL('https://loop.example/favicon.ico'))).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it.each([
    ['an HTML page', '<!DOCTYPE html><html></html>', 'text/html'],
    ['an HTML page labelled as an icon', '<!DOCTYPE html><html></html>', 'image/x-icon'],
    ['an SVG', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'image/svg+xml'],
    ['an SVG labelled as binary', '<svg xmlns="http://www.w3.org/2000/svg"/>', 'application/octet-stream'],
  ])('serves nothing for %s', async (_case, body, contentType) => {
    mockFetch.mockResolvedValueOnce(image(body, { 'content-type': contentType }));
    await expect(NextJsFaviconService.fetch(new URL('https://a.example/favicon.ico'))).resolves.toBeNull();
  });

  it('serves nothing for an error answer', async () => {
    mockFetch.mockResolvedValueOnce(new Response(PNG, { status: 404, headers: { 'content-type': 'image/png' } }));
    await expect(NextJsFaviconService.fetch(new URL('https://a.example/favicon.ico'))).resolves.toBeNull();
  });

  it.each([
    ['Mixcloud’s', 111_784],
    ['Eventbrite’s', 177_412],
    ['the cap', FAVICON_MAX_BYTES],
  ])('serves a multi-size ICO as large as %s, declared and streamed', async (_case, size) => {
    const ico = new Uint8Array(size);
    ico.set(ICO);
    mockFetch.mockResolvedValueOnce(
      image(ico, { 'content-type': 'image/vnd.microsoft.icon', 'content-length': String(size) }),
    );

    const icon = await NextJsFaviconService.fetch(new URL('https://www.mixcloud.com/favicon.ico'));

    expect(icon?.contentType).toBe('image/x-icon');
    expect(icon?.body.byteLength).toBe(size);
  });

  it('refuses an icon larger than the cap, declared or streamed', async () => {
    const large = new Uint8Array(FAVICON_MAX_BYTES + 1);
    large.set(PNG);
    mockFetch.mockResolvedValueOnce(
      image(PNG, { 'content-type': 'image/png', 'content-length': String(FAVICON_MAX_BYTES + 1) }),
    );
    await expect(NextJsFaviconService.fetch(new URL('https://a.example/favicon.ico'))).resolves.toBeNull();

    mockFetch.mockResolvedValueOnce(image(large));
    await expect(NextJsFaviconService.fetch(new URL('https://a.example/favicon.ico'))).resolves.toBeNull();
  });

  it('gives up when the site does not answer in time', async () => {
    vi.useFakeTimers();
    mockFetch.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          );
        }),
    );
    const pending = NextJsFaviconService.fetch(new URL('https://slow.example/favicon.ico'));
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(pending).resolves.toBeNull();
  });

  it('gives up when the address check does not answer in time', async () => {
    vi.useFakeTimers();
    mockCheckDnsSafety.mockImplementation(() => new Promise(() => {}));
    const pending = NextJsFaviconService.fetch(new URL('https://slow-dns.example/favicon.ico'));
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(pending).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('turns a refused connection into no icon', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(NextJsFaviconService.fetch(new URL('https://a.example/favicon.ico'))).resolves.toBeNull();
  });
});

/**
 * What www.themoviedb.org answered a server on 2026-12-03 (shortened). Its `/favicon.ico` and its
 * pages are behind a bot check that answers every request its CDN has not cached with this page and
 * 403; Node's `fetch` always sends `accept-language: *`, which is never the cached one. The page
 * names the site's icon among its static files, which are served without the check.
 */
const TMDB_ICON = '/assets/favicon-32x32-543a21832c8931d3494a68881f6afcafc58e96c5d324345377f3197a37b367b5.png';
const TMDB_BOT_CHECK = `<!DOCTYPE html>
<html lang="en" class="no-js">
  <head>
    <title>Just a moment... - The Movie Database (TMDb)</title>
    <meta charset="utf-8">
    <meta name="robots" content="noindex">
    <link rel="icon" type="image/png" sizes="32x32" href="${TMDB_ICON}">
    <link rel="stylesheet" href="/assets/application-3619bce98ff2736e0f0ecf793917e42178112bd7db629cc0be689b26e9ac4742.css" media="screen">
  </head>
<body class="en v4" data-max="1000000">
  <h2 id="checking">Checking your browser...</h2>
</body>
</html>`;

describe('NextJsFaviconService.fetch, the icon a site’s page names', () => {
  const html = (body: string, status = 200) =>
    new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
  const botCheck = () => html(TMDB_BOT_CHECK, 403);
  const asked = () => mockFetch.mock.calls.map(([url]) => String(url));
  const read = (host: string) =>
    NextJsFaviconService.fetch(new URL(`https://${host}/favicon.ico`), new URL(`https://${host}/`));

  it('serves The Movie Database’s icon: its /favicon.ico is a bot check, its page names the icon it serves', async () => {
    mockFetch.mockResolvedValueOnce(botCheck()).mockResolvedValueOnce(botCheck()).mockResolvedValueOnce(image(PNG));

    const icon = await read('www.themoviedb.org');

    expect(icon?.contentType).toBe('image/png');
    expect(new Uint8Array(icon!.body)).toEqual(PNG);
    expect(asked()).toEqual([
      'https://www.themoviedb.org/favicon.ico',
      'https://www.themoviedb.org/',
      `https://www.themoviedb.org${TMDB_ICON}`,
    ]);
    // Every read as guarded as the first, with nothing of the viewer's: the page is asked as a document.
    for (const [, init] of mockFetch.mock.calls) {
      expect(init.dispatcher).toEqual({ guarded: true });
      expect(init.redirect).toBe('manual');
      expect(init.credentials).toBe('omit');
      const headers = new Headers(init.headers);
      expect([...headers.keys()].sort()).toEqual(['accept', 'user-agent']);
      expect(headers.get('user-agent')).toBe('Mozilla/5.0');
    }
    const accepts = mockFetch.mock.calls.map(([, init]) => new Headers(init.headers).get('accept'));
    expect(accepts[1]).toBe('text/html,application/xhtml+xml');
    expect(accepts[2]).toBe(accepts[0]);
    expect(mockCheckDnsSafety).toHaveBeenCalledTimes(3);
  });

  it('finds it from the bare domain too, whose icon and page redirect to www', async () => {
    mockFetch
      .mockResolvedValueOnce(redirect('https://www.themoviedb.org/favicon.ico'))
      .mockResolvedValueOnce(botCheck())
      .mockResolvedValueOnce(redirect('https://www.themoviedb.org/'))
      .mockResolvedValueOnce(botCheck())
      .mockResolvedValueOnce(image(PNG));

    await expect(read('themoviedb.org')).resolves.toMatchObject({ contentType: 'image/png' });
    // The icon's address is the page's that answered, not the one asked.
    expect(asked()[4]).toBe(`https://www.themoviedb.org${TMDB_ICON}`);
  });

  it('asks no page when none is given: a site whose icon address is listed', async () => {
    mockFetch.mockResolvedValueOnce(botCheck());
    await expect(NextJsFaviconService.fetch(new URL('https://st.discogs.com/favicon.ico'))).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('asks no page of a site that has its icon, or that did not answer', async () => {
    mockFetch.mockResolvedValueOnce(image(PNG));
    await expect(read('a.example')).resolves.not.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);

    mockFetch.mockReset();
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(read('a.example')).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);

    mockFetch.mockReset();
    mockFetch.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(read('a.example')).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['another site', 'https://cdn.evil.example/i.png'],
    ['an IP address', 'https://169.254.169.254/latest/meta-data'],
    ['plain http', 'http://www.a.example/i.png'],
    ['another port', 'https://www.a.example:8443/i.png'],
    ['an address with credentials', 'https://user:pass@www.a.example/i.png'],
    ['no web address', 'data:image/png;base64,iVBORw0KGgo='],
    ['an SVG', '/icon.svg'],
    ['the address that had none', '/favicon.ico'],
  ])('reads no icon a page names at %s', async (_case, href) => {
    mockFetch
      .mockResolvedValueOnce(html('Not found', 404))
      .mockResolvedValueOnce(html(`<link rel="icon" href="${href}">`));

    await expect(read('www.a.example')).resolves.toBeNull();
    expect(asked()).toEqual(['https://www.a.example/favicon.ico', 'https://www.a.example/']);
  });

  it('never asks a private address a page names on its own site, nor follows the icon there', async () => {
    mockFetch
      .mockResolvedValueOnce(html('Not found', 404))
      .mockResolvedValueOnce(html('<link rel="icon" href="https://internal.cdn.example/i.png">'));
    await expect(read('cdn.example')).resolves.toBeNull();
    expect(mockCheckDnsSafety).toHaveBeenLastCalledWith('internal.cdn.example');
    expect(mockFetch).toHaveBeenCalledTimes(2);

    mockFetch.mockReset();
    mockFetch
      .mockResolvedValueOnce(html('Not found', 404))
      .mockResolvedValueOnce(html('<link rel="icon" href="/i.png">'))
      .mockResolvedValueOnce(redirect('https://evil.example/i.png'));
    await expect(read('cdn.example')).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('reads no page that leaves the site', async () => {
    mockFetch.mockResolvedValueOnce(html('Not found', 404)).mockResolvedValueOnce(redirect('https://evil.example/'));
    await expect(read('a.example')).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('serves the first named icon that is an image, and tries two at most', async () => {
    const page = '<link rel="icon" href="/1.png"><link rel="icon" href="/2.png"><link rel="icon" href="/3.png">';
    mockFetch
      .mockResolvedValueOnce(html('Not found', 404))
      .mockResolvedValueOnce(html(page))
      .mockResolvedValueOnce(html('<!DOCTYPE html>'))
      .mockResolvedValueOnce(image(ICO, { 'content-type': 'image/x-icon' }));
    await expect(read('a.example')).resolves.toMatchObject({ contentType: 'image/x-icon' });
    expect(asked().slice(2)).toEqual(['https://a.example/1.png', 'https://a.example/2.png']);

    mockFetch.mockReset();
    mockFetch.mockResolvedValueOnce(html('Not found', 404)).mockResolvedValueOnce(html(page));
    mockFetch.mockResolvedValue(html('Not found', 404));
    await expect(read('a.example')).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it('has no icon for a page that names none, is no page, or is larger than its read and names it later', async () => {
    mockFetch.mockResolvedValueOnce(html('Not found', 404)).mockResolvedValueOnce(html('<title>A site</title>'));
    await expect(read('a.example')).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(2);

    mockFetch.mockReset();
    mockFetch.mockResolvedValueOnce(html('Not found', 404)).mockResolvedValueOnce(image(PNG));
    await expect(read('a.example')).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(2);

    mockFetch.mockReset();
    mockFetch
      .mockResolvedValueOnce(html('Not found', 404))
      .mockResolvedValueOnce(html(`${' '.repeat(FAVICON_PAGE_MAX_BYTES)}<link rel="icon" href="/late.png">`));
    await expect(read('a.example')).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('reads the start of a page only, 64 KB: an icon named at its end is found, one past it is not asked', async () => {
    expect(FAVICON_PAGE_MAX_BYTES).toBe(64 * 1024);
    const link = '<link rel="icon" href="/last.png">';
    mockFetch
      .mockResolvedValueOnce(html('Not found', 404))
      .mockResolvedValueOnce(html(`${' '.repeat(FAVICON_PAGE_MAX_BYTES - link.length)}${link}`))
      .mockResolvedValueOnce(image(PNG));
    await expect(read('a.example')).resolves.toMatchObject({ contentType: 'image/png' });
    expect(asked()[2]).toBe('https://a.example/last.png');
  });

  it('keeps everything inside the one read’s time: the page gets what the icon’s read left', async () => {
    vi.useFakeTimers();
    const aborted: number[] = [];
    mockFetch
      .mockImplementationOnce(() => new Promise((resolve) => setTimeout(() => resolve(html('Not found', 404)), 3_000)))
      .mockImplementationOnce(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => {
              aborted.push(Date.now());
              reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
            });
          }),
      );
    const started = Date.now();
    const pending = read('slow.example');
    await vi.advanceTimersByTimeAsync(5_000);

    await expect(pending).resolves.toBeNull();
    expect(aborted.map((at) => at - started)).toEqual([5_000]);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  describe('the requests one read makes at most', () => {
    const NOT_FOUND = () => html('Not found', 404);
    const icons = (...hrefs: string[]) => html(hrefs.map((href) => `<link rel="icon" href="${href}">`).join(''));
    /** A site that answers each address as `answers` says, and anything else with a redirect further on. */
    const site = (answers: Record<string, () => Response>) => {
      let next = 0;
      mockFetch.mockImplementation(async (url) => (answers[url.pathname] ?? (() => redirect(`/on/${++next}`)))());
    };
    const paths = () => mockFetch.mock.calls.map(([url]) => url.pathname);

    it('is six for a host with no icon, each after its own address check: the icon, the page, a named icon', async () => {
      expect(FAVICON_MAX_REQUESTS).toBe(6);
      // The icon's address redirects as far as it is followed and ends on no icon; the page names three
      // icons, each a redirect: one request stays for the first of them, and none for its redirect.
      site({
        '/favicon.ico': () => redirect('/f/1'),
        '/f/1': () => redirect('/f/2'),
        '/f/2': () => redirect('/f/3'),
        '/f/3': NOT_FOUND,
        '/': () => icons('/1.png', '/2.png', '/3.png'),
      });

      await expect(read('a.example')).resolves.toBeNull();

      expect(paths()).toEqual(['/favicon.ico', '/f/1', '/f/2', '/f/3', '/', '/1.png']);
      expect(mockCheckDnsSafety).toHaveBeenCalledTimes(FAVICON_MAX_REQUESTS);
    });

    it('follows one redirect of the page and of a named icon, inside the same count', async () => {
      site({
        '/favicon.ico': NOT_FOUND,
        '/': () => redirect('https://www.a.example/home'),
        '/home': () => icons('/1.png', '/2.png'),
        '/1.png': () => redirect('/static/1.png'),
      });

      await expect(read('a.example')).resolves.toBeNull();

      // The first named icon's one redirect is followed, its second is not; the last request is the second icon's.
      expect(paths()).toEqual(['/favicon.ico', '/', '/home', '/1.png', '/static/1.png', '/2.png']);
      expect(mockCheckDnsSafety).toHaveBeenCalledTimes(FAVICON_MAX_REQUESTS);
    });

    it('follows no redirect of the page when that would leave no request for an icon it names', async () => {
      // Four requests for the icon, then a page that redirects.
      site({});
      await expect(read('a.example')).resolves.toBeNull();
      expect(paths()).toEqual(['/favicon.ico', '/on/1', '/on/2', '/on/3', '/']);
    });

    it.each([
      ['redirects every request to one address', () => redirect('/again')],
      ['answers every request with a page that names icons', () => icons('/a.png', '/b.png', '/c.png')],
      ['answers every request with no icon and no page', () => new Response('nothing', { status: 404 })],
    ])('never makes more, whatever the site answers: one that %s', async (_case, answer) => {
      mockFetch.mockImplementation(async () => answer());
      await expect(read('a.example')).resolves.toBeNull();
      expect(mockFetch.mock.calls.length).toBeLessThanOrEqual(FAVICON_MAX_REQUESTS);
      expect(mockCheckDnsSafety.mock.calls.length).toBeLessThanOrEqual(FAVICON_MAX_REQUESTS);
    });

    it('never makes more when the site redirects every other request', async () => {
      let count = 0;
      mockFetch.mockImplementation(async () =>
        ++count % 2 ? redirect(`/r/${count}`) : icons(`/a/${count}.png`, `/b/${count}.png`),
      );
      await expect(read('a.example')).resolves.toBeNull();
      // The icon, the page and one named icon, each behind a redirect.
      expect(mockFetch).toHaveBeenCalledTimes(FAVICON_MAX_REQUESTS);
      expect(mockCheckDnsSafety).toHaveBeenCalledTimes(FAVICON_MAX_REQUESTS);
    });

    it('counts an address check that refuses: a named icon on a private address takes the last one', async () => {
      site({
        '/favicon.ico': () => redirect('/f/1'),
        '/f/1': () => redirect('/f/2'),
        '/f/2': () => redirect('/f/3'),
        '/f/3': NOT_FOUND,
        '/': () => icons('https://internal.cdn.example/1.png', '/2.png'),
      });
      await expect(read('cdn.example')).resolves.toBeNull();
      // Four for the icon, one for the page, one check that refused: the second named icon is not asked.
      expect(paths()).toEqual(['/favicon.ico', '/f/1', '/f/2', '/f/3', '/']);
      expect(mockCheckDnsSafety).toHaveBeenCalledTimes(FAVICON_MAX_REQUESTS);
      expect(mockCheckDnsSafety).toHaveBeenLastCalledWith('internal.cdn.example');
    });
  });
});
