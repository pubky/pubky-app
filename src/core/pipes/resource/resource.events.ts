import { z } from 'zod';
import type { TPinakesCard, TPinakesCardView } from '@/services/pinakes/pinakes.types';
import type { EventLifecycle } from '../../../../messages/en-US.json';
import { getResourceSearchRowUri, isResourceSearchRowUri } from './resource.search';

/** The `event_status` of an event going ahead as planned. */
const SCHEDULED = 'scheduled';

/** Whether a status says an event does not go ahead as planned. */
function isOffPlan(status: string | null | undefined): status is string {
  const value = status?.trim().toLowerCase();
  return Boolean(value) && value !== SCHEDULED;
}

/**
 * A date's page as its row in a list shows it: a row that says the date is off (its calendar's word,
 * `getResourceSearchRow`: cancelled) still says so when the page, of the same start, names no such status
 * itself. A Meetup page keeps none, or says `scheduled`, for a date its calendar cancelled.
 */
export function withDateStatus<T extends Pick<TPinakesCardView, 'start' | 'event_status'>>(
  page: T,
  row: Pick<TPinakesCardView, 'start' | 'event_status'>,
): T {
  const isSameStart = Date.parse(page.start ?? '') === Date.parse(row.start ?? '');
  return isSameStart && isOffPlan(row.event_status) && !isOffPlan(page.event_status)
    ? { ...page, event_status: row.event_status }
    : page;
}

/** A message of the `EventLifecycle` catalog namespace: one lifecycle value in words. */
type TEventLifecycleKey = keyof typeof EventLifecycle;

/**
 * Says an `EventLifecycle` message in the viewer's language: `useTranslations('EventLifecycle')` where the
 * status is shown, `englishTranslations('EventLifecycle')` in a test.
 */
export type TEventLifecycleTranslator = (key: TEventLifecycleKey) => string;

/** The lifecycle values Pinakes documents for an occurrence, each as its message (`Cancelled`, `Moved online`). */
const LIFECYCLE_LABELS: Readonly<Record<string, TEventLifecycleKey>> = {
  cancelled: 'cancelled',
  postponed: 'postponed',
  rescheduled: 'rescheduled',
  moved_online: 'movedOnline',
};

const text = z.string();
const textOrNone = z.string().nullish();
const numberOrNone = z.number().nullish();
const textList = z.array(z.string());

/** A social post's parts (`TPinakesPost`) the card's post look reads; its quoted post has the same. */
const postParts = z.object({
  network: text,
  url: textOrNone,
  author: z
    .object({
      name: textOrNone,
      handle: textOrNone,
      avatar: textOrNone,
      verified: z.boolean().nullish(),
      verified_type: textOrNone,
      avatar_shape: textOrNone,
      url: textOrNone,
    })
    .nullish(),
  text: textOrNone,
  entities: z.array(z.object({ kind: text, start: z.number(), end: z.number(), href: textOrNone })).nullish(),
  published: textOrNone,
  media: z
    .array(
      z.object({
        kind: text,
        url: textOrNone,
        width: numberOrNone,
        height: numberOrNone,
        alt: textOrNone,
        poster: textOrNone,
        video_url: textOrNone,
        video_type: textOrNone,
      }),
    )
    .nullish(),
  // A count as a number, or as digits (`getPostCounts`)
  counts: z
    .object({
      likes: z.union([z.number(), z.string()]).nullish(),
      replies: z.union([z.number(), z.string()]).nullish(),
      reposts: z.union([z.number(), z.string()]).nullish(),
      read_at: textOrNone,
    })
    .nullish(),
  language: textOrNone,
  content_warning: textOrNone,
  sensitive: z.boolean().nullish(),
});

/** A frame (`TPinakesEmbed`) a player is built from: the card's own, or an `also_on` entry's. */
const embedParts = z.object({
  provider: text,
  kind: text,
  src: text,
  height: numberOrNone,
  aspect: numberOrNone,
  allow: textList,
  autoplay_param: textOrNone,
});

/** Audio a card plays (`TPinakesStream`): its own, or an episode's. */
const streamParts = z.object({ url: text, type: text, preview: z.boolean(), duration_s: numberOrNone });

/**
 * A search row's card (`TPinakesCard`) as the row's card, its player and its footer read it: each field
 * as its type says, an optional one also absent or `null`. `credits` are checked where the page is read
 * (`withNormalizedCredits`). Of a resource read's own fields (`TPinakesResourceDetail`) a row keeps only
 * the ones at the end, and only as specified: they are no part of the card, so a malformed one is left
 * out and the row stays. Any other field is dropped, so nothing unchecked reaches the card.
 */
const searchCard = z.object({
  id: text,
  uri: text,
  status: text,
  type: textOrNone,
  type_path: textList,
  name: textOrNone,
  description: textOrNone,
  image: textOrNone,
  site: textOrNone,
  point: z.object({ lat: z.number(), lon: z.number() }).nullish(),
  start: textOrNone,
  end: textOrNone,
  attribution: textOrNone,
  group: z.object({ id: text, size: z.number() }).nullish(),
  also_on: z.array(
    z.object({
      uri: text,
      id: textOrNone,
      site: textOrNone,
      refs: textList.nullish(),
      derived: z.boolean().nullish(),
      kind: textOrNone,
      via: textOrNone,
      at: textOrNone,
      embed: embedParts.nullish(),
    }),
  ),
  embed: embedParts.nullish(),
  post: postParts.extend({ quoted: postParts.nullish() }).nullish(),
  open_in: z.array(z.object({ client: text, url: text })),
  occurrence: z
    .object({ feed_id: text, feed_uri: text, uid: text, recurrence_id: textOrNone, status: textOrNone })
    .nullish(),
  labels: textList.nullish(),
  refs: textList,
  collections: numberOrNone,
  credits: z.custom<TPinakesCard['credits']>().optional(),
  aliases: textList.optional().catch(undefined),
  tz: textOrNone.catch(undefined),
  all_day: z.boolean().nullish().catch(undefined),
  stream: streamParts.nullish().catch(undefined),
  episodes: z
    .array(
      z.object({
        uri: text,
        guid: text,
        name: textOrNone,
        image: textOrNone,
        published: textOrNone,
        stream: streamParts.nullish(),
        id: textOrNone,
        aliases: textList.optional(),
      }),
    )
    .nullish()
    .catch(undefined),
});

/** The calendar feed an event's date is part of: the one people tag for all its dates. */
export interface TEventFeed {
  /** Pinakes resource ID of the feed (`occurrence.feed_id`), whose dates are its occurrences. */
  id: string;
  /** The feed's link (`occurrence.feed_uri`). */
  uri: string;
}

/**
 * The feed an event's date is part of: a feed's date (a search row) names its own; a date page's
 * group (`GET /v1/groups/{id}`) has the feed's date of it as a member. `null` for an event outside a
 * group, a group read not yet or no longer there, or a group with no feed's date.
 *
 * @param members - The card's group members; absent while read, or for a card outside a group
 */
export function getEventFeed(
  card: Pick<TPinakesCard, 'occurrence'>,
  members: readonly Pick<TPinakesCard, 'occurrence'>[] | null | undefined,
): TEventFeed | null {
  const occurrence = card.occurrence ?? members?.find((member) => member.occurrence)?.occurrence;
  return occurrence ? { id: occurrence.feed_id, uri: occurrence.feed_uri } : null;
}

/** Characters whose escape means the character itself (RFC 3986 unreserved), and `@`, as Google spells it. */
const PLAIN_ESCAPED = /^[A-Za-z0-9\-._~@]$/;
/** The link of a calendar shared from Nextcloud. */
const SHARED_CALENDAR = /\/(?:apps\/calendar\/(?:p|embed)|remote\.php\/dav\/public-calendars)\//;

/**
 * A link as compared with another: an escaped unreserved character or `@` as the character (Google
 * writes a calendar's `@` as `%40` in its feed's link and not in its dates'), other escapes with their
 * hex upper-cased. A reserved escape (`%2F`, `%3F`, `%23`, `%25`, ...) is never decoded: `a%2Fb` and
 * `a/b` are two links. A `webcal:` link is the web's, and a shared Nextcloud calendar's is one with and
 * without `/index.php` and its last slash: Pinakes gives such a calendar's dates the plain spelling.
 */
function normalizeLink(link: string): string {
  const web = link.replace(/^webcals?:/i, 'https:');
  const plain = SHARED_CALENDAR.test(web) ? web.replace('/index.php/', '/').replace(/\/+(?=$|[?#])/, '') : web;
  return plain.replace(/%([0-9A-Fa-f]{2})/g, (escape, hex: string) => {
    const character = String.fromCharCode(parseInt(hex, 16));
    return PLAIN_ESCAPED.test(character) ? character : escape.toUpperCase();
  });
}

/**
 * The links of a series date that are the date's own, for its tags on this date: `links` (its link and
 * spellings) without the feed's (`feed.uri`, and a feed's date's `refs`, which are the feed's: every
 * occurrence carries them), compared exactly but for plain escapes (`normalizeLink`). Empty for a
 * feed's date whose link is the calendar itself (a holiday calendar's dates): such a date has no tags
 * of its own to tell apart.
 *
 * @param card - The row the links are of, when known (a feed's date carries the feed's `refs`)
 */
export function getEventDateLinks(
  links: readonly string[],
  feed: TEventFeed,
  card?: Pick<TPinakesCard, 'refs' | 'occurrence'> | null,
): string[] {
  const feedLinks = new Set([feed.uri, ...(card?.occurrence ? card.refs : [])].map(normalizeLink));
  return links.filter((link) => !feedLinks.has(normalizeLink(link)));
}

/** A search row as a list of links shows it: the row's link, and the card already returned for it. */
export interface TResourceSearchRow {
  uri: string;
  /** `null` when the row's card is not the link's own, or not as specified: the link's card is read instead. */
  card: TPinakesCardView | null;
}

/**
 * What tells a calendar's date (`getEventDateLinks`), apart from the fields it is shown by: a row whose card is not as
 * specified is still the date its link and its calendar's say.
 */
const dateIdentity = searchCard
  .pick({ uri: true, refs: true })
  .extend({ occurrence: z.object({ feed_id: text, feed_uri: text }) });

/**
 * The link a list shows for a search row (`getResourceSearchRowUri`) and the card it shows there. A
 * calendar's date is kept apart from its calendar, whose `refs` and `collections` it carries: a date
 * with a link of its own (a Meetup date's page) is a row on that link, without them, so what is done
 * on the row (save, remove, reply, a tag on this date) never reaches the calendar. Its status is the
 * date's own (`occurrence.status`: cancelled), as its page may be unknown to Pinakes. A date with none
 * (a holiday calendar's) is a row of the calendar, without the date's card: the row's actions are the
 * calendar's, so it never shows as the date.
 *
 * A card that is not as specified (`searchCard`: a type path that is no list, a name that is no text)
 * is not shown either: one such row neither breaks the list nor fails the page. A date's stays on the date's own
 * link, whose card is read.
 */
export function getResourceSearchRow(row: TPinakesCard): TResourceSearchRow {
  const read = searchCard.safeParse(row);
  if (!read.success) {
    const date = dateIdentity.safeParse(row).data as TPinakesCard | undefined;
    const calendar = date && isResourceSearchRowUri(date.uri) && getEventFeed(date, null);
    const isOwnLink = calendar && getEventDateLinks([date.uri], calendar, date).length > 0;
    return { uri: isOwnLink ? date.uri : getResourceSearchRowUri(row), card: null };
  }
  const card = read.data as TPinakesCard;
  const feed = getEventFeed(card, null);
  if (!feed) return { uri: getResourceSearchRowUri(card), card };
  return getEventDateLinks([card.uri], feed, card).length > 0
    ? { uri: card.uri, card: { ...card, refs: [], collections: 0, event_status: card.occurrence?.status } }
    : { uri: getResourceSearchRowUri(card), card: null };
}

/**
 * What to say about an event that is not going ahead as planned: Pinakes' lifecycle values in
 * words (through `translate`, in the viewer's language), any other status as the source wrote it
 * (through `formatOther`, for a surface that says what such a value is). `null` for `scheduled` or
 * no status.
 */
export function getEventLifecycleLabel(
  status: string | null | undefined,
  translate: TEventLifecycleTranslator,
  formatOther: (value: string) => string = (value) => value,
): string | null {
  if (!isOffPlan(status)) return null;
  const value = status.trim();
  const key = value.toLowerCase();
  // Own keys only: a status such as `constructor` must not read a built-in property of the object
  return Object.hasOwn(LIFECYCLE_LABELS, key) ? translate(LIFECYCLE_LABELS[key]) : formatOther(value);
}
