import type { TFavicon } from '@/application/favicon/favicon.types';
import { getFaviconSite } from '@/libs/favicon/favicon';
import {
  fetchGuardedImage,
  fetchGuardedPage,
  GUARDED_IMAGE_BUSY,
  GUARDED_IMAGE_FAILED,
  type TGuardedPageRead,
} from '../nextjs.image';
import { getPageIconLinks } from './favicon.utils';

/**
 * The largest icon served. Most favicons are a few KB, but an ICO holding several sizes is larger:
 * Mixcloud's is 112 KB, Eventbrite's 177 KB. Memory stays bounded by the application service:
 * `FAVICON_CACHE_BYTES` for the icons it keeps, `FAVICON_MAX_IN_FLIGHT` for the reads running.
 */
export const FAVICON_MAX_BYTES = 256 * 1024;
/**
 * The start of a page read for the icon it names: a page's `<head>` comes first, and its icon links
 * are in it. The markup is only parsed, and let go before an icon it names is read.
 */
export const FAVICON_PAGE_MAX_BYTES = 64 * 1024;
/** The whole read, every redirect and the body included, and with them a page and the icons it names. */
const FAVICON_TIMEOUT_MS = 5_000;
/**
 * Requests one read makes at most, each after its own address check: every hop of the icon's read,
 * and for a site with no icon there every hop of its page's and of the named icons' reads, all
 * counted together. So a host not asked before costs its site this many requests at most, whatever
 * the site answers.
 */
export const FAVICON_MAX_REQUESTS = 6;
/** Redirects the icon's read follows at most (four of the read's requests). */
const MAX_REDIRECTS = 3;
/** Redirects the page's read follows at most, and each named icon's: a bare domain's to its `www` host. */
const PAGE_MAX_REDIRECTS = 1;
/** Icons a page names that are read at most, in its order: the first one that is an image is served. */
const PAGE_ICONS_TRIED = 2;

/**
 * A short browser identity. Some sites refuse a read without a browser User-Agent (HBO Max answers 403),
 * and some answer a full desktop-Chrome string from a server with a bot check instead of the icon
 * (Mixcloud's Cloudflare challenge, Instagram's HTML page). `Mozilla/5.0` gets the icon from both kinds.
 * No cookies, credentials or viewer headers are ever sent.
 */
const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0',
  Accept: 'image/webp,image/png,image/x-icon,image/*;q=0.8',
};

/** A page is asked as the icon is: the same short identity, for a document. */
const PAGE_HEADERS = { 'User-Agent': FETCH_HEADERS['User-Agent'], Accept: 'text/html,application/xhtml+xml' };

/** Every raster type `sniffImageType` names: ICO, PNG, GIF, JPEG and WebP. */
const FAVICON_TYPES = ['image/x-icon', 'image/png', 'image/gif', 'image/jpeg', 'image/webp'];

/**
 * Next.js favicon service: reads one site icon for the `/api/favicon` route.
 *
 * Every hop goes through the link preview's guards (`fetchGuardedImage`): the host's addresses are checked before the
 * request (`checkDnsSafety`) and the socket is pinned to checked addresses (the link preview's
 * guarded dispatcher), so a private, loopback or link-local address is never reached, also not
 * through a redirect. A redirect is followed only on the same site (`getFaviconSite`: `tidal.com` to
 * `www.tidal.com` or `cdn.tidal.com`), over `https` on its default port, at most `MAX_REDIRECTS`
 * times, so a read never leaves the address the route names for the host. `FAVICON_TIMEOUT_MS` and
 * `FAVICON_MAX_REQUESTS` for everything, `FAVICON_MAX_BYTES` read at most, and only bytes that are a
 * raster image.
 *
 * A site with no icon at that address is asked for the one its page names (`page`), as a browser
 * finds it: The Movie Database answers a server's `/favicon.ico` with its bot check (403, a web
 * page), and that page, like every page of the site, names the icon among its static files, which it
 * serves. The page and the icon it names go through the same guards and stay on the same site, inside
 * the same `FAVICON_TIMEOUT_MS` and the same `FAVICON_MAX_REQUESTS` (the page is asked only while a
 * request stays for an icon it names); of the page only its first `FAVICON_PAGE_MAX_BYTES` are read.
 */
export class NextJsFaviconService {
  private constructor() {}

  /**
   * The icon at `source` (`getFaviconSource`), else the one `page` names (`getFaviconPage`; none is
   * asked without it), or `null` when there is none to serve: refused by a guard, not answered in
   * time, not an image, too large, or any error. Never throws.
   */
  static async fetch(source: URL, page: URL | null = null): Promise<TFavicon | null> {
    const site = getFaviconSite(source.hostname);
    const deadline = Date.now() + FAVICON_TIMEOUT_MS;
    // What is left of the read's requests: every hop of every read below takes one.
    let requestsLeft = FAVICON_MAX_REQUESTS;
    const allowsHop = (url: URL) =>
      url.protocol === 'https:' && url.port === '' && getFaviconSite(url.hostname) === site;
    /** One read's guards: at most `redirects` redirects, leaving `spared` requests to the reads after it. */
    const guards = (redirects: number, spared = 0) => ({
      maxBytes: FAVICON_MAX_BYTES,
      timeoutMs: deadline - Date.now(),
      maxRedirects: Math.min(redirects, requestsLeft - spared - 1),
      allowsHop,
      // Asked once for every hop, before its address check and its request: where the read counts them.
      enterHop: async () => {
        requestsLeft -= 1;
        return () => {};
      },
    });
    const readIcon = (url: URL, redirects: number) =>
      fetchGuardedImage(url, {
        ...guards(redirects),
        headers: FETCH_HEADERS,
        types: FAVICON_TYPES,
        operation: 'favicon:fetch',
      });

    const icon = await readIcon(source, MAX_REDIRECTS);
    // A site that may answer later has no icon now, as before: the icon route has no failed answer.
    if (icon === GUARDED_IMAGE_FAILED || icon === GUARDED_IMAGE_BUSY) return null;
    // The page is asked only while a request stays for an icon it names.
    if (icon || !page || requestsLeft < 2 || Date.now() >= deadline) return icon;

    // The site answered and has no icon there: the one its page names, read the same way.
    const links = await NextJsFaviconService.readPageIconLinks(
      page,
      {
        ...guards(PAGE_MAX_REDIRECTS, 1),
        maxBytes: FAVICON_PAGE_MAX_BYTES,
        headers: PAGE_HEADERS,
        operation: 'favicon:page',
      },
      (url) => url.href !== source.href && allowsHop(url),
    );
    for (const link of links) {
      if (requestsLeft < 1 || Date.now() >= deadline) break;
      const named = await readIcon(link, PAGE_MAX_REDIRECTS);
      if (named && named !== GUARDED_IMAGE_FAILED && named !== GUARDED_IMAGE_BUSY) return named;
    }
    return null;
  }

  /**
   * The icons `page` names that `allows` lets be read, in the order they are tried and
   * `PAGE_ICONS_TRIED` at most; none for a page that was not read. Only the addresses leave here:
   * the page's markup is no longer held while an icon it names is read.
   */
  private static async readPageIconLinks(
    page: URL,
    read: TGuardedPageRead,
    allows: (url: URL) => boolean,
  ): Promise<URL[]> {
    const answer = await fetchGuardedPage(page, read);
    if (!answer || answer === GUARDED_IMAGE_FAILED || answer === GUARDED_IMAGE_BUSY) return [];
    return getPageIconLinks(answer.html, answer.url).filter(allows).slice(0, PAGE_ICONS_TRIED);
  }
}
