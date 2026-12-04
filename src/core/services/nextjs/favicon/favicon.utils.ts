import { decodeHtmlEntities } from '@/libs/utils/utils';

/**
 * The image type a favicon's first bytes say it is, else `null`. Only raster formats a browser
 * shows in an `<img>` are served: ICO, PNG, GIF, JPEG and WebP. SVG is never served from the app's
 * origin (it can carry script), nor is anything a site labels as an image but is not one (an HTML
 * page answering `/favicon.ico`).
 */
export function sniffImageType(bytes: Uint8Array): string | null {
  const starts = (...values: number[]) => values.every((value, index) => bytes[index] === value);
  if (bytes.length >= 4 && starts(0x00, 0x00, 0x01, 0x00)) return 'image/x-icon';
  if (bytes.length >= 8 && starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (
    bytes.length >= 6 &&
    starts(0x47, 0x49, 0x46, 0x38) &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  )
    return 'image/gif';
  if (bytes.length >= 3 && starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (
    bytes.length >= 12 &&
    starts(0x52, 0x49, 0x46, 0x46) &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  )
    return 'image/webp';
  return null;
}

/**
 * Whether a response's declared type may be a favicon: any `image/*` but SVG, a generic binary
 * type, or none. The bytes decide in the end (`sniffImageType`).
 */
export function isFaviconContentType(contentType: string | null): boolean {
  const type = contentType?.split(';')[0].trim().toLowerCase() ?? '';
  if (!type || type === 'application/octet-stream') return true;
  return type.startsWith('image/') && !type.startsWith('image/svg');
}

/** `<link` tags looked at in a page at most, and the longest one read: a page cannot make the search long. */
const MAX_LINK_TAGS = 200;
const MAX_LINK_TAG_LENGTH = 1024;

/** A `rel`, `href` or `type` attribute of one tag, its value quoted or bare. */
const LINK_ATTRIBUTE = /\s(rel|href|type)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;

/** The `rel` values that name a page's icon, in the order they are tried: the tab's icon, then the home screen's. */
const ICON_RELS = ['icon', 'apple-touch-icon', 'apple-touch-icon-precomposed'];

/**
 * The icons a page's markup names (`<link rel="icon" href="…">`), as addresses resolved against the
 * page's own (`page`): the tab's icons first (`rel="icon"`, also `shortcut icon`), then the home
 * screen's (`apple-touch-icon`), each in the page's order and once. An SVG (by its `type` or its
 * path) is left out: it is never served. Which of them may be read is the caller's guard to say.
 *
 * Read a tag at a time (`MAX_LINK_TAGS` of at most `MAX_LINK_TAG_LENGTH` each): no pattern runs
 * over more than one short tag, whatever the page holds.
 */
export function getPageIconLinks(html: string, page: URL): URL[] {
  const found: { href: string; rank: number }[] = [];
  let tags = 0;
  for (const { index } of html.matchAll(/<link\s/gi)) {
    if (++tags > MAX_LINK_TAGS) break;
    const rest = html.slice(index, index + MAX_LINK_TAG_LENGTH);
    const close = rest.indexOf('>');
    if (close < 0) continue;
    const attributes: Record<string, string> = {};
    for (const [, name, double, single, bare] of rest.slice(0, close).matchAll(LINK_ATTRIBUTE)) {
      attributes[name.toLowerCase()] ??= decodeHtmlEntities(double ?? single ?? bare).trim();
    }
    const rels = (attributes.rel ?? '').toLowerCase().split(/\s+/);
    const rank = ICON_RELS.findIndex((rel) => rels.includes(rel));
    if (rank < 0 || !attributes.href || !URL.canParse(attributes.href, page)) continue;
    const url = new URL(attributes.href, page);
    if (attributes.type?.toLowerCase().startsWith('image/svg') || /\.svgz?$/i.test(url.pathname)) continue;
    if (!found.some(({ href }) => href === url.href)) found.push({ href: url.href, rank });
  }
  return found.sort((a, b) => a.rank - b.rank).map(({ href }) => new URL(href));
}
