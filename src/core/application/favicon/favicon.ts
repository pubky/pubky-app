import { FAVICON_BUSY, type TFavicon, type TFaviconRead } from '@/application/favicon/favicon.types';
import {
  getFaviconOverrideDomain,
  getFaviconPage,
  getFaviconSite,
  getFaviconSource,
  getParentDomain,
} from '@/libs/favicon/favicon';
import { NextJsFaviconService } from '@/services/nextjs/favicon/favicon';
import { BOUNDED_READ_BUSY, BoundedReadCache } from '@/utils/bounded-cache';
import { KeyedSlots } from '@/utils/keyed-slots';

/** Hosts kept in memory at most, with or without an icon. */
export const FAVICON_CACHE_ENTRIES = 256;
/** Bytes of icons kept in memory at most, all hosts together (each at most `FAVICON_MAX_BYTES`). */
export const FAVICON_CACHE_BYTES = 16 * 1024 * 1024;
/**
 * Reads of different hosts running at once at most, one waiting for its site's slot included (it
 * holds nothing yet). A read holds up to twice `FAVICON_MAX_BYTES` at a time, an icon's body parts
 * and the joined copy, for up to its 5 s, so all reads together stay near 32 MB. A page read for its
 * icon holds less (at most `FAVICON_PAGE_MAX_BYTES` of markup, as the text's parts and their joined
 * copy) and lets it go before an icon it names is read.
 */
export const FAVICON_MAX_IN_FLIGHT = 64;
/**
 * Reads of one site at once at most, as the image route's (`IMAGE_READS_PER_SITE`): however many
 * hosts of a site are named (any name under a wildcard is a host of its own, read and remembered
 * apart), the site is asked by two reads at a time, each of `FAVICON_MAX_REQUESTS` requests at most.
 */
export const FAVICON_READS_PER_SITE = 2;
/** How long a read waits for its site's slot before the route answers busy. */
export const FAVICON_SITE_WAIT_MS = 2_000;
/** How long a read icon is served without asking the site again. */
const HIT_TTL_MS = 24 * 60 * 60 * 1000;
/** How long a host without an icon is not asked again. */
const MISS_TTL_MS = 60 * 60 * 1000;

/**
 * Whose servers a host's read asks, the key of its slot: the host's site (`getFaviconSite`), and for
 * a tenant of a shared hosting domain (`alice.substack.com`, a site of its own there) the hosting
 * domain, whose servers answer for every tenant.
 */
function getSlotSite(hostname: string): string {
  let site = getFaviconSite(hostname);
  for (let parent = getParentDomain(site); parent; parent = getParentDomain(site)) site = parent;
  return site;
}

/**
 * Favicon application service: one host's icon for the `/api/favicon` route, read from the site
 * (`NextJsFaviconService`) at the address `getFaviconSource` names for it, else the one the site's
 * page names (`getFaviconPage`).
 *
 * Reads are kept in a small in-memory cache (`BoundedReadCache`), bounded by entry count and by the
 * icons' total bytes (oldest used first out), so a page full of cards from the same sites asks each
 * site once a day; a host with no icon is asked again after an hour. Concurrent requests for one host
 * share one read, and at most `FAVICON_MAX_IN_FLIGHT` hosts are read at once: past that a new host
 * gets `FAVICON_BUSY` (nothing read, nothing remembered). At most `FAVICON_READS_PER_SITE` of them
 * ask one site (`getSlotSite`), a read waiting up to `FAVICON_SITE_WAIT_MS` for its slot: else
 * `FAVICON_BUSY` too, with no request made.
 */
export class FaviconApplication {
  private constructor() {}

  private static readonly sites = new KeyedSlots(FAVICON_READS_PER_SITE);

  private static readonly cache = new BoundedReadCache<TFavicon | typeof FAVICON_BUSY>({
    maxEntries: FAVICON_CACHE_ENTRIES,
    maxBytes: FAVICON_CACHE_BYTES,
    maxInFlight: FAVICON_MAX_IN_FLIGHT,
    hitTtlMs: HIT_TTL_MS,
    missTtlMs: MISS_TTL_MS,
    sizeOf: (icon) => (icon === FAVICON_BUSY ? 0 : icon.body.byteLength),
    keeps: (icon) => icon !== FAVICON_BUSY,
  });

  /**
   * The icon of a validated host (`FaviconValidators.validateHost`), `null` when it has none the
   * route may serve, or `FAVICON_BUSY` when too many other hosts, or too many of its site's, are
   * being read right now.
   */
  static async fetch(requested: string): Promise<TFaviconRead> {
    // Every subdomain of a site whose icon is listed (`<artist>.bandcamp.com`) is one icon, one entry.
    const host = getFaviconOverrideDomain(requested) ?? requested;
    const page = getFaviconPage(host);
    const icon = await FaviconApplication.cache.read(host, async () => {
      const source = new URL(getFaviconSource(host));
      // One slot for the whole read: every request of it, a redirect's, the page's and a named
      // icon's too, stays on the source's site (the read's own guard).
      const release = await FaviconApplication.sites.acquire(getSlotSite(source.hostname), FAVICON_SITE_WAIT_MS);
      if (!release) return FAVICON_BUSY;
      try {
        return await NextJsFaviconService.fetch(source, page ? new URL(page) : null);
      } finally {
        release();
      }
    });
    return icon === BOUNDED_READ_BUSY ? FAVICON_BUSY : icon;
  }

  /** Empties the cache and frees every site's slots (tests). */
  static clearCache(): void {
    FaviconApplication.cache.clear();
    FaviconApplication.sites.clear();
  }
}
