import { getResourceImageUrl } from '@/libs/image/resourceImage';
import { getLinkRanges } from '@/libs/post/postLinkUrl';
import type { MediaSessionInfo } from '@/libs/utils/mediaSession';
import { sliceGraphemes } from '@/libs/utils/truncate';
import type { TPinakesCard, TPinakesPost, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import type { ResourcePost } from '../../../../messages/en-US.json';
import { getHttpUrl, getLinkHost } from './ResourceCard.utils';
import { formatCompactCount, getFact } from './ResourceFacts.utils';
import type { TResourcePost } from './ResourcePost';

/** The networks whose own embed look a post is drawn in (`ResourcePost`); any other is `other`. */
export type TPostNetwork = 'x' | 'mastodon' | 'bluesky' | 'instagram' | 'other';

/** A link, mention or hashtag in a post's text: UTF-16 offsets into it, and where it leads (`http(s)` only). */
export interface TResourcePostEntity {
  start: number;
  end: number;
  href: string;
}

/** A photo, video or GIF of a post, its images on the app's image route (`getResourceImageUrl`). */
export interface TResourcePostMedia {
  kind: 'photo' | 'video' | 'gif';
  /** The photo, or a video's still; `null` when there is none to show. */
  src: string | null;
  width: number | null;
  height: number | null;
  alt: string | null;
  /** A video's still at its own site, never asked for: it says which of a post's videos this is (`findXPostVideo`). */
  still?: string | null;
  /** A video's file, played only after the viewer's press (`http(s)` only). */
  videoUrl: string | null;
}

/** A post's counts as Pinakes last read them. */
export interface TResourcePostCounts {
  likes: number | null;
  replies: number | null;
  reposts: number | null;
}

/** The parts of a post that `TPinakesPost` and the card's own fields both fill. */
type TPostCard = Pick<TPinakesCard, 'uri' | 'embed'> &
  Partial<Pick<TPinakesCard, 'image' | 'site' | 'post'>> &
  Partial<Pick<TPinakesResourceDetail, 'facts'>>;

/** Hosts whose posts are a network's: the card's own link or its site. */
const NETWORK_HOSTS: Readonly<Record<string, Exclude<TPostNetwork, 'mastodon' | 'other'>>> = {
  'x.com': 'x',
  'twitter.com': 'x',
  'mobile.x.com': 'x',
  'mobile.twitter.com': 'x',
  'bsky.app': 'bluesky',
  'instagram.com': 'instagram',
};

const KNOWN: readonly TPostNetwork[] = ['x', 'mastodon', 'bluesky', 'instagram'];

/**
 * The network a post card is on: `post.network` when Pinakes sends it, else its embed's provider (`x`,
 * `mastodon`, ...), else its link's or site's host (`x.com`, `bsky.app`, `instagram.com`), else a
 * Mastodon post by its ActivityPub ID; `other` for any other site (Threads, a forum).
 */
export function getPostNetwork(card: TPostCard): TPostNetwork {
  const named = [card.post?.network, card.embed?.provider].map((value) => value?.trim().toLowerCase());
  const known = named.find((value): value is TPostNetwork => KNOWN.includes(value as TPostNetwork));
  if (known) return known;
  for (const value of [getLinkHost(card.uri), card.site]) {
    const host = value
      ?.trim()
      .toLowerCase()
      .replace(/^www\./, '');
    // An own key only: a host named `constructor` is no network's.
    if (host && Object.hasOwn(NETWORK_HOSTS, host)) return NETWORK_HOSTS[host];
  }
  return getFact(card, 'activitypub_id') ? 'mastodon' : 'other';
}

/** A count Pinakes sends as a number, or as a fact's digits (`"1152"`); `null` otherwise. */
function toCount(value: number | string | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
  const text = value?.trim();
  return text && /^\d+$/.test(text) ? Number(text) : null;
}

/** Counts from `post.counts`, else from the card's facts (`likes`/`favourites`, `replies`, `reposts`/`reblogs`). */
export function getPostCounts(card: TPostCard): TResourcePostCounts | null {
  const own = card.post?.counts;
  const counts = own
    ? { likes: toCount(own.likes), replies: toCount(own.replies), reposts: toCount(own.reposts) }
    : {
        likes: toCount(getFact(card, 'likes') ?? getFact(card, 'favourites')),
        replies: toCount(getFact(card, 'replies')),
        reposts: toCount(getFact(card, 'reposts') ?? getFact(card, 'reblogs')),
      };
  return Object.values(counts).some((value) => value !== null) ? counts : null;
}

/** Where a text writes a web address's scheme, also right after an emoji or a word (`详情https://…`). */
const TEXT_LINK_SCHEME = /https?:\/\//gi;

/**
 * How much of an address its sign-in takes (`https://user:pw@`), as a browser's URL parser reads it: its authority
 * (after the scheme, up to `/`, `?`, `#` or `\`) up to its last `@`, when the parser finds a user name or password
 * there, or refuses the address; `0` when it carries none. The parser takes into a user name what RFC 3986 does not
 * (`[`, `"`, `<`, an emoji), so a link that stops there is still the sign-in's.
 */
function getSignInLength(address: string): number {
  const scheme = /^https?:[/\\]*/i.exec(address)?.[0].length ?? 0;
  const at = address
    .slice(scheme)
    .split(/[/?#\\]/, 1)[0]
    .lastIndexOf('@');
  if (at < 0) return 0;
  const url = URL.canParse(address) ? new URL(address) : null;
  return !url || url.username || url.password ? scheme + at + 1 : 0;
}

/** Punctuation that ends a clause in CJK text (`、`, `，`, `。`), so an `@` further on is the text's. */
const CLAUSE_END = /^(?=\p{P})[\u3000-\u303f\ufe10-\ufe1f\ufe30-\ufe6f\uff01-\uff65]/u;

/**
 * The links in a text without `entities`, so they still lead somewhere: those written with their scheme
 * (`https://…`), wherever it stands, each ended as the app ends a link in a post's text (`getLinkRanges`: a closing
 * bracket the link opens is its own, `/wiki/Foo_(bar)`; one that closes the text around it, and a sentence's end,
 * are not). Nothing of an address with a sign-in is a link: the parser would read its user as the host. Only a link
 * that CJK punctuation ends before the `@` is the text's own (`https://example.jp、info@example.jp`).
 */
export function findTextLinks(text: string): TResourcePostEntity[] {
  const links: TResourcePostEntity[] = [];
  // Where the last address read ends: a scheme before it (`archive.example/web/2026/https://…`) is that address's own.
  let readTo = 0;
  for (const { index } of text.matchAll(TEXT_LINK_SCHEME)) {
    if (index < readTo) continue;
    // Read from the scheme up to the next space, so what stands before it (an emoji, a word) does not hide it.
    const address = text.slice(index).split(/\s/, 1)[0];
    const signIn = getSignInLength(address);
    const [link] = getLinkRanges(address);
    const isOwn =
      link?.index === 0 && (!signIn || (link.lastIndex < signIn && CLAUSE_END.test(address.slice(link.lastIndex))));
    if (signIn && !isOwn) {
      // It ends where it would as a link without the sign-in: a link after that is read on its own.
      const [rest] = getLinkRanges(`https://${address.slice(signIn)}`);
      readTo = index + signIn + (rest?.index === 0 ? rest.lastIndex - 'https://'.length : 0);
      continue;
    }
    const href = link && isOwn ? getHttpUrl(link.url) : null;
    if (!link || !href) continue;
    readTo = index + link.lastIndex;
    links.push({ start: index, end: readTo, href });
  }
  return links;
}

/** `post.entities` that lead somewhere (`http(s)`), in order, none overlapping another; else the text's own links. */
export function getPostEntities(post: Pick<TPinakesPost, 'entities'>, text: string): TResourcePostEntity[] {
  if (!post.entities?.length) return findTextLinks(text);
  const sorted = post.entities
    .flatMap((entity) => {
      const href = getHttpUrl(entity.href);
      const valid = Number.isInteger(entity.start) && Number.isInteger(entity.end) && entity.start >= 0;
      return href && valid && entity.end > entity.start && entity.end <= text.length
        ? [{ start: entity.start, end: entity.end, href }]
        : [];
    })
    .sort((a, b) => a.start - b.start);
  // Each kept entity starts at or after the end of the last one kept, so no text is linked twice.
  return sorted.reduce<TResourcePostEntity[]>(
    (kept, entity) => (entity.start >= (kept.at(-1)?.end ?? 0) ? [...kept, entity] : kept),
    [],
  );
}

/** The text cut at its entities: plain runs and linked runs, in order. */
export function splitPostText(text: string, entities: readonly TResourcePostEntity[]) {
  const runs: { text: string; href: string | null }[] = [];
  let at = 0;
  for (const entity of entities) {
    if (entity.start > at) runs.push({ text: text.slice(at, entity.start), href: null });
    runs.push({ text: text.slice(entity.start, entity.end), href: entity.href });
    at = entity.end;
  }
  if (at < text.length) runs.push({ text: text.slice(at), href: null });
  return runs;
}

/**
 * A link's text as the networks show it: without its scheme and `www.`, cut with `…` past X's 23
 * characters or 30 elsewhere (`go.nasa.gov/astro2026`). Text that is not a link stays as it is.
 */
export function getLinkText(text: string, network: TPostNetwork) {
  if (!/^https?:\/\//i.test(text)) return text;
  const shown = text.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
  const most = network === 'x' ? 23 : 30;
  return shown.length > most ? `${shown.slice(0, most)}…` : shown;
}

const MEDIA_KINDS = ['photo', 'video', 'gif'] as const;

/** A post's media from `post.media`, its images on the app's image route for the card's `uri`. */
export function getPostMedia(uri: string, post: Pick<TPinakesPost, 'media'>): TResourcePostMedia[] {
  return (post.media ?? []).flatMap((media) => {
    const kind = MEDIA_KINDS.find((each) => each === media.kind?.trim().toLowerCase());
    if (!kind) return [];
    const still = kind === 'photo' ? media.url : (media.poster ?? media.url);
    // An HLS playlist (Bluesky's) is not a file a browser's video plays: the press shows the network's own post.
    const isPlaylist = /mpegurl/i.test(media.video_type ?? '') || /\.m3u8(\?|$)/i.test(media.video_url ?? '');
    const videoUrl = kind === 'photo' || isPlaylist ? null : getHttpUrl(media.video_url);
    const src = getResourceImageUrl(uri, getHttpUrl(still));
    if (!src && !videoUrl) return [];
    const size = (value: number | null | undefined) =>
      typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
    return [
      {
        kind,
        src,
        width: size(media.width),
        height: size(media.height),
        alt: media.alt?.trim() || null,
        ...(kind === 'photo' ? {} : { still: getHttpUrl(still) }),
        videoUrl,
      },
    ];
  });
}

/**
 * The media a post's look lays out as tiles (`PostMedia`): Instagram's first alone, as its embed opens
 * on one, any other network's first four.
 */
export function getShownPostMedia(network: TPostNetwork, media: readonly TResourcePostMedia[]): TResourcePostMedia[] {
  return media.slice(0, network === 'instagram' ? 1 : 4);
}

/**
 * Width to height of one media tile alone, held between a network's bounds (unknown: 16:9 for a video,
 * `null` for a photo, which then draws in its own shape).
 */
export function getSingleAspect(media: TResourcePostMedia, network: TPostNetwork): number | null {
  const [low, high] = network === 'instagram' ? [0.8, 1.91] : [0.75, 2];
  if (media.width && media.height) return Math.min(high, Math.max(low, media.width / media.height));
  if (network === 'instagram') return 1;
  return media.kind === 'photo' ? null : 16 / 9;
}

/** Whether a published value carries a time (`2026-11-09T16:33:00Z`), not only a day (`2026-11-09`). */
function hasTime(value: string | null | undefined): boolean {
  return /\dT\d{2}:\d{2}/.test(value ?? '');
}

/**
 * A post's date as its network's embed writes it, in the interface language (`locale`) and the viewer's time
 * zone (`timeZone` for tests): in English `time` = `4:33 PM · Nov 9, 2026` (X, Bluesky), `day` = `Nov 9, 2026`
 * (Mastodon's header), `full` = `Nov 9, 2026, 04:33 PM` (Mastodon's footer). A value with no time gives the day
 * alone; `null` for none.
 */
export function formatPostDate(
  value: string | null | undefined,
  style: 'time' | 'day' | 'full',
  locale: string,
  timeZone?: string,
): string | null {
  const text = value?.trim();
  if (!text) return null;
  const withTime = hasTime(text);
  const date = new Date(withTime ? text : `${text.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  const zone = withTime ? timeZone : 'UTC';
  const day = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: zone,
  }).format(date);
  if (!withTime || style === 'day') return day;
  if (style === 'full') {
    const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: zone }).format(date);
    return `${day}, ${time}`;
  }
  const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone: zone }).format(date);
  return `${time} · ${day}`;
}

/** A count as the networks write it, in the interface language (`locale`): in English `108`, `3.6K`, `53K`, `1.2M`. */
export function formatPostCount(value: number, network: TPostNetwork, locale: string): string {
  // X rounds down, with a decimal only under 10K (53,149 is 53K, 3,412 is 3.4K); Mastodon rounds down
  // to one decimal (1,152 is 1.1K); the others round to one decimal as a card's facts do (1,250 is 1.3K).
  if ((network === 'x' || network === 'mastodon') && value >= 1000) {
    const size = value >= 1e6 ? 1e6 : 1e3;
    // Rounded down here, in whole numbers, to the step the network shows; the locale then only writes it.
    const step = network === 'x' && value / size >= 10 ? size : size / 10;
    const shown = Math.floor(value / step) * step;
    return formatCompactCount(String(shown), locale) ?? String(shown);
  }
  return formatCompactCount(String(value), locale) ?? String(value);
}

/**
 * A Mastodon handle as its embed shows it: the user alone when they are on the post's own server
 * (`Gargron` for `Gargron@mastodon.social` on mastodon.social), else in full.
 */
export function getMastodonHandle(handle: string, postUrl?: string | null) {
  const [user, server] = handle.split('@');
  const http = getHttpUrl(postUrl);
  const host = http ? new URL(http).hostname.toLowerCase() : null;
  return server && host && server.toLowerCase() === host ? user : handle;
}

/** The author's profile page: `author.url`, else the network's address for the handle. */
export function getAuthorUrl(
  network: TPostNetwork,
  handle: string | null,
  url?: string | null,
  postUrl?: string | null,
) {
  const own = getHttpUrl(url);
  if (own || !handle) return own;
  const name = encodeURIComponent(handle);
  switch (network) {
    case 'x':
      return `https://x.com/${name}`;
    case 'bluesky':
      return `https://bsky.app/profile/${name}`;
    case 'instagram':
      return `https://www.instagram.com/${name}/`;
    case 'mastodon': {
      // `Gargron@mastodon.social` lives on its server; a local handle (`Gargron`) on the post's own.
      const [user, server] = handle.split('@');
      if (server) return /^[a-z0-9.-]+$/i.test(server) ? `https://${server}/@${encodeURIComponent(user)}` : null;
      const origin = getHttpUrl(postUrl) ? new URL(getHttpUrl(postUrl) as string).origin : null;
      return origin ? `${origin}/@${name}` : null;
    }
    default:
      return null;
  }
}

/** How many characters, as read (an emoji is one), a post's text may have as its video's title in the media session. */
const SESSION_TITLE_MAX = 120;

/** The translator of a post's own words (`useTranslations('ResourcePost')`). */
type TResourcePostTranslator = (key: keyof typeof ResourcePost) => string;

/**
 * What the browser's media session (lock screen, media notification) shows of a post's video: the post's
 * text (shortened) as its title, else "Video" (also for a post the card cannot tell), its author, the
 * network's name, and the video's `still` and the author's avatar, both on the app's image route.
 */
export function getPostVideoSession(
  post: Pick<TResourcePost, 'text' | 'authorName' | 'handle' | 'avatar'> | null,
  still: string | null | undefined,
  siteName: string | null,
  ui: TResourcePostTranslator,
): MediaSessionInfo {
  const text = post?.text?.replace(/\s+/g, ' ').trim() ?? '';
  const title = sliceGraphemes(text, SESSION_TITLE_MAX).truncated
    ? `${sliceGraphemes(text, SESSION_TITLE_MAX - 1).text.trimEnd()}…`
    : text;
  const author = [post?.authorName?.trim(), post?.handle ? `@${post.handle}` : null].filter(Boolean).join(' ');
  return { title: title || ui('video'), artist: author || null, album: siteName, artwork: [still, post?.avatar] };
}
