import { z } from 'zod';
import type {
  TPinakesCard,
  TPinakesCardView,
  TPinakesGroupDetail,
  TPinakesGroupExpectation,
  TPinakesResourceDetail,
} from '@/services/pinakes/pinakes.types';
import type { EventLifecycle } from '../../../../messages/en-US.json';
import { getResourceSearchRowUri, isResourceSearchRowUri } from './resource.search';

/** The resource read's fields an event's row shows when it has them. */
type TEventDetailField =
  | 'tz'
  | 'all_day'
  | 'venue'
  | 'event_status'
  | 'organizer'
  | 'attendance'
  | 'address'
  | 'category'
  | 'facts'
  | 'aliases';

/**
 * One event as a list shows it: a search row (an event's card, or one occurrence of a calendar)
 * with the details read for it.
 */
export type TEventInstance = TPinakesCard &
  Partial<Pick<TPinakesResourceDetail, TEventDetailField>> &
  Pick<TPinakesCardView, 'other_groups' | 'known_calendar_links'>;

/** The `event_status` of an event going ahead as planned. */
const SCHEDULED = 'scheduled';

/** Whether a status says an event does not go ahead as planned. */
function isOffPlan(status: string | null | undefined): status is string {
  const value = status?.trim().toLowerCase();
  return Boolean(value) && value !== SCHEDULED;
}

/** Whether two rows start at the same moment, however spelled; never one without a start. */
function hasSameStart(a: Pick<TPinakesCard, 'start'>, b: Pick<TPinakesCard, 'start'>): boolean {
  return Date.parse(a.start ?? '') === Date.parse(b.start ?? '');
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
  return hasSameStart(page, row) && isOffPlan(row.event_status) && !isOffPlan(page.event_status)
    ? { ...page, event_status: row.event_status }
    : page;
}

/** What a search row says of its date (`withDateStatus`): a feed's date its own lifecycle, a page what it carries. */
export function getDateStatus(row: TPinakesCardView): Pick<TPinakesCardView, 'start' | 'event_status'> {
  return { start: row.start, event_status: row.occurrence ? row.occurrence.status : row.event_status };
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

function parseTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

/**
 * What tells one search row from another, as a list key and to keep each row once: the card's id,
 * and for a calendar occurrence its instance too (`uid`, the date of a repeating event it is, its
 * start). Every occurrence of a calendar carries the calendar's `id`, `uri` and `refs`, so none of
 * those tells two of them apart.
 */
export function getResourceInstanceKey(card: Pick<TPinakesCard, 'id' | 'start' | 'occurrence'>): string {
  const { occurrence } = card;
  if (!occurrence) return card.id;
  return JSON.stringify([card.id, occurrence.uid, occurrence.recurrence_id ?? null, card.start ?? null]);
}

/** A card's own links: its canonical one, the links people wrote for it and its other spellings. */
function getOwnLinks(card: Pick<TPinakesCard, 'uri' | 'refs'> & { aliases?: readonly string[] | null }): Set<string> {
  return new Set([card.uri, ...(card.refs ?? []), ...(card.aliases ?? [])]);
}

/**
 * Whether a row is the same date as an event's card: one of the card's links (`uri`, `refs`,
 * `aliases`; a date page has a number and a token link), the card's group (a date page and the
 * feed's date of it are one group), or, for a feed's date, the same instance. Two feed's dates are
 * never the same by a link: the dates of a calendar carry the calendar's, the dates of a repeating
 * event the event's, so only the instance (or the group) says which date each is. For the same
 * reason a page and a feed's date are the same by a link only when they start at the same moment:
 * a repeating event's page has the link all its dates carry, and is one of them at most.
 */
export function isSameEventDate(
  card: Pick<TPinakesCardView, 'id' | 'uri' | 'refs' | 'start' | 'group' | 'other_groups' | 'occurrence'> & {
    aliases?: readonly string[] | null;
  },
  row: Pick<TPinakesCardView, 'id' | 'uri' | 'start' | 'group' | 'other_groups' | 'occurrence'>,
): boolean {
  const groups = getKnownGroups(card).map(({ id }) => id);
  if (getKnownGroups(row).some(({ id }) => groups.includes(id))) return true;
  if (card.occurrence && row.occurrence) return getResourceInstanceKey(card) === getResourceInstanceKey(row);
  if (!getOwnLinks(card).has(row.uri)) return false;
  return (!card.occurrence && !row.occurrence) || parseTime(card.start) === parseTime(row.start);
}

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

/**
 * Whether a search row is a card a list of events or a map of places can show (`withCards`): a link
 * to show (`isResourceSearchRowUri`), and the card's fields (`TPinakesCard`) as its type says, an
 * optional one also absent or `null` (`searchCard`): its texts (`site`, `description`, `type`,
 * `image`, `attribution`, ...), its lists, its `point` as two numbers, its `group`, a calendar
 * date's `occurrence`, its `embed`, its `post` with the post it quotes, its `also_on` and `open_in`
 * entries. Not checked: `credits` (normalized where the page is read), `because` (related rows
 * only) and `aliases` (dropped when they are no list of texts, `withResourceSearchCardAliases`). A page
 * with a row that is not such a card is a failed read.
 */
export function isResourceSearchCard(card: unknown): card is TPinakesCard {
  const read = searchCard.safeParse(card);
  return read.success && isResourceSearchRowUri(getResourceSearchRowUri(read.data));
}

/**
 * A search row's card with its other spellings (`aliases`, which a row may carry and `isSameEventDate`
 * reads) only when they are a list of texts: any other value is dropped, the row kept, as it is no part
 * of the card a list of events or a map shows.
 */
export function withResourceSearchCardAliases(card: TPinakesCard): TPinakesCard {
  if (!('aliases' in card) || textList.nullish().safeParse(card.aliases).success) return card;
  const { aliases: _aliases, ...rest } = card;
  return rest;
}

/**
 * The rows read so far with the next page's after them, each instance once (`getResourceInstanceKey`).
 * A date page and the feed's date of it (`isSameEventDate`) are one row: the page's, where the first
 * of the two stood, so the list keeps its order by start. It says so when the feed says the date is off
 * (`withDateStatus`), and is in the groups the date is in (`getKnownGroups`): the feed's row, which said both, is gone.
 */
export function mergeResourceInstances(read: readonly TPinakesCard[], page: readonly TPinakesCard[]): TPinakesCard[] {
  const seen = new Set<string>();
  const rows = [...read, ...page].filter((card) => {
    const key = getResourceInstanceKey(card);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const pages = rows.filter((card) => !card.occurrence);
  const getShown = (card: TPinakesCard) =>
    card.occurrence ? (pages.find((other) => isSameEventDate(other, card)) ?? card) : card;
  // The calendars' rows of a date, by the page they are shown as
  const foldedInto = new Map<TPinakesCard, TPinakesCard[]>();
  for (const date of rows.filter((card) => card.occurrence)) {
    const shown = getShown(date);
    if (shown !== date) foldedInto.set(shown, [...(foldedInto.get(shown) ?? []), date]);
  }
  const placed = new Set<TPinakesCard>();
  return rows.flatMap((card) => {
    const shown = getShown(card);
    if (placed.has(shown)) return [];
    placed.add(shown);
    const folded = foldedInto.get(shown) ?? [];
    const offDate = folded.find((date) => isOffPlan(date.occurrence?.status) && hasSameStart(date, shown));
    const known = withKnownGroups<TPinakesCardView>(shown, folded);
    return [offDate ? withDateStatus(known, getDateStatus(offDate)) : known];
  });
}

/** The calendar feed an event's date is part of: the one people tag for all its dates. */
export interface TEventFeed {
  /** Pinakes resource ID of the feed (`occurrence.feed_id`), whose dates are its occurrences. */
  id: string;
  /** The feed's link (`occurrence.feed_uri`). */
  uri: string;
  /** The links people wrote for the feed (a feed's date's `refs`), where there are others. */
  refs?: string[];
  /** The links of each other calendar that has the date too: none is the date's, nor this feed's. */
  others?: string[][];
}

/**
 * The cards of a list of links, one per link (`read`, then the next `page`'s): of a link both have, the one read
 * first. An event's page and the calendars' rows of its date, items of their own here, each have what the others know
 * of the date's calendars (`withKnownCalendars`).
 */
export function joinSearchCards(
  read: Readonly<Record<string, TPinakesCard>>,
  page: Readonly<Record<string, TPinakesCard>> = {},
): Record<string, TPinakesCard> {
  const joined = { ...page, ...read };
  const events = [...Object.values(read), ...Object.values(page)].filter((card) => card.start);
  if (!events.some((card) => card.occurrence)) return joined;
  // A page with the calendars' rows of its date, and such a row with the page
  const getRowsOf = (card: TPinakesCard) =>
    events.filter((row) => {
      const [page, date] = card.occurrence ? [row, card] : [card, row];
      return !page.occurrence && date.occurrence && isSameEventDate(page, date);
    });
  return Object.fromEntries(
    Object.entries(joined).map(([uri, card]) => [uri, card.start ? withKnownCalendars(card, getRowsOf(card)) : card]),
  );
}

/**
 * A row's card in a list with the links of the calendars the list has dates of (`calendars`): the row may be the page
 * of a date of one of them, which its own answers need not say. Only an event may be; any other card stays as it is.
 */
export function withListedCalendars<T extends TPinakesCardView | null | undefined>(
  card: T,
  calendars: readonly string[] = [],
): T {
  if (!card?.start || calendars.length === 0) return card;
  return withKnownCalendars(card, [{ refs: [], calendar_links: calendars }]);
}

/** What an answer about a card says of the groups it is in. */
type TGroupsOf = Partial<Pick<TPinakesCardView, 'group' | 'other_groups'>>;

/**
 * Every group that the answers about one card name (a list's row, the page's own read, the feed's date folded into
 * it), the largest first. Of one group the largest size counts, as another answer was read before all its members
 * joined. Two groups stay two: Pinakes may move a card to another group, and no size tells which is the later one.
 */
export function getKnownGroups(...cards: readonly TGroupsOf[]): NonNullable<TPinakesCard['group']>[] {
  const known = new Map<string, NonNullable<TPinakesCard['group']>>();
  for (const group of cards.flatMap((card) => [card.group, ...(card.other_groups ?? [])])) {
    if (group && group.size > (known.get(group.id)?.size ?? -1)) known.set(group.id, group);
  }
  return [...known.values()].sort((a, b) => b.size - a.size);
}

/** A card with every group its other answers (`rows`) name (`getKnownGroups`); the same card where they add none. */
function withKnownGroups<T extends TGroupsOf>(card: T, rows: readonly TGroupsOf[]): T {
  const own = getKnownGroups(card);
  const groups = getKnownGroups(card, ...rows);
  if (groups.length === own.length && groups.every((group, index) => group === own[index])) return card;
  const [group, ...others] = groups;
  return { ...card, group, ...(others.length > 0 && { other_groups: others }) };
}

/**
 * Whether a group as it was read has what a card says of it: the card among its members, and as many of them. One
 * read before a member joined has not, and says nothing of the calendars that joined since.
 */
export function isWholeGroup(
  group: Pick<TPinakesGroupDetail, 'members'>,
  { size, member }: TPinakesGroupExpectation,
): boolean {
  return group.members.length >= size && group.members.some(({ id }) => id === member);
}

/**
 * An event with what a list's `rows` say of its calendars where its own answer does not: the groups it is in
 * (`getKnownGroups`) and the calendars' links (`getCalendarLinks`). The answers are cached apart, so either may know
 * more than the other, and what neither names is taken for a link of the event (`getEventOwnLinks`).
 */
export function withKnownCalendars<T extends Pick<TPinakesCardView, 'group' | 'other_groups' | 'calendar_links'>>(
  event: T,
  rows: readonly Pick<TPinakesCardView, 'group' | 'other_groups' | 'refs' | 'occurrence' | 'calendar_links'>[],
): T {
  const grouped = withKnownGroups(event, rows);
  const known = event.calendar_links ?? [];
  const links = [...new Set([...known, ...getCalendarLinks(rows)])];
  return links.length === known.length ? grouped : { ...grouped, calendar_links: links };
}

/**
 * The feed an event's date is part of: a feed's date (a search row) names its own; a date page's
 * group (`GET /v1/groups/{id}`) has the feed's date of it as a member. `null` for an event outside a
 * group, a group read not yet or no longer there, or a group with no feed's date. A date may be in more
 * than one calendar, each a member: the first is the feed (a feed's date's own always), the links of the
 * others are `others`.
 *
 * @param members - The card's group members; absent while read, or for a card outside a group
 */
export function getEventFeed(
  card: Pick<TPinakesCard, 'occurrence'> & Partial<Pick<TPinakesCard, 'refs'>>,
  members: readonly (Pick<TPinakesCard, 'occurrence'> & Partial<Pick<TPinakesCard, 'refs'>>)[] | null | undefined,
): TEventFeed | null {
  const calendars = new Map<string, { uri: string; links: Set<string> }>();
  for (const { occurrence, refs } of [card, ...(members ?? [])]) {
    if (!occurrence) continue;
    const { feed_id: id, feed_uri: uri } = occurrence;
    const calendar = calendars.get(id) ?? { uri, links: new Set<string>() };
    for (const link of [uri, ...(refs ?? [])]) calendar.links.add(link);
    calendars.set(id, calendar);
  }
  const [feed, ...rest] = calendars;
  if (!feed) return null;
  const [id, { uri, links }] = feed;
  const refs = [...links].filter((link) => link !== uri);
  const others = rest.map(([, calendar]) => [...calendar.links]);
  return { id, uri, ...(refs.length > 0 && { refs }), ...(others.length > 0 && { others }) };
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
 * spellings) without the feed's (`feed.uri` and `feed.refs`, and a feed's date's `refs`, which are the feed's:
 * every occurrence carries them) and any other calendar's (`feed.others`, the card's `calendar_links`, a link of a
 * calendar's form beside a page), compared exactly but for plain escapes (`normalizeLink`). Empty for a feed's date whose link is the calendar itself (a holiday calendar's dates): such a date has no tags
 * of its own to tell apart.
 *
 * @param links - The link acted on first, which its own form never leaves out
 * @param card - The row the links are of, when known (a feed's date carries the feed's `refs`)
 * @param isDate - Whether it is an event with a date, not a calendar itself (`TEventCalendars`)
 * @param knownCalendarLinks - Links an answer named as a calendar's, besides the row's own (`TEventCalendars`), maybe
 *   an earlier one: the link acted on, named by such alone, stays the only one
 */
export function getEventDateLinks(
  links: readonly string[],
  feed: TEventFeed,
  card?: Pick<TPinakesCardView, 'uri' | 'refs' | 'occurrence' | 'start' | 'calendar_links'> | null,
  isDate = Boolean(card?.start),
  knownCalendarLinks: readonly string[] = [],
): string[] {
  const named = new Set(
    [
      feed.uri,
      ...(feed.refs ?? []),
      ...(feed.others ?? []).flat(),
      ...(card?.occurrence ? card.refs : []),
      ...(card?.calendar_links ?? []),
    ].map(normalizeLink),
  );
  const known = new Set(knownCalendarLinks.map(normalizeLink));
  const [uri] = links;
  // Named only by an earlier answer, which may have been wrong: a tag stays on the link acted on, on it alone
  if (uri && known.has(normalizeLink(uri)) && !named.has(normalizeLink(uri))) return [uri];
  const isOwn = (link: string) => link === uri || !isDate || !isCalendarBeside(link, card?.uri ?? uri);
  return links.filter((link) => !named.has(normalizeLink(link)) && !known.has(normalizeLink(link)) && isOwn(link));
}

/** What is known of the calendars an event may be part of (`getEventOwnLinks`). */
export interface TEventCalendars {
  /** The feed of its group, with the group's other calendars (`getEventFeed`). */
  feed: TEventFeed | null;
  /** Links named as a calendar's by rows read with it (`calendar_links`) or by any answer so far (`useEventFeed`). */
  calendarLinks?: readonly string[];
  /** Its group is named and not read: any other link may be a calendar's. */
  isUnknown: boolean;
  /** An event with a date (`start`), not a calendar itself: a link of a calendar's form is not its own then. */
  isDate?: boolean;
}

/**
 * The links among `links` (an event's other links) that are surely the same thing as `uri`, the only ones saved,
 * removed, counted and tagged as one with it: a calendar is a resource of its own. For an event's link, the ones no
 * answer names as a calendar's, and none while its group may still name more; for a calendar's link (a date with no
 * link of its own), the ones of that calendar.
 */
export function getEventOwnLinks(
  uri: string,
  links: readonly string[],
  { feed, calendarLinks = [], isUnknown, isDate = false }: TEventCalendars,
): readonly string[] {
  const calendars = [
    ...(feed ? [[feed.uri, ...(feed.refs ?? [])], ...(feed.others ?? [])] : []),
    ...calendarLinks.map((link) => [link]),
  ].map((calendar) => new Set(calendar.map(normalizeLink)));
  const own = calendars.find((calendar) => calendar.has(normalizeLink(uri)));
  if (own) return links.filter((link) => own.has(normalizeLink(link)));
  if (isUnknown) return [];
  return links.filter(
    (link) =>
      !calendars.some((calendar) => calendar.has(normalizeLink(link))) && !(isDate && isCalendarBeside(link, uri)),
  );
}

/**
 * The links among `links` that may be the same thing as `uri` or a calendar's: the ones `getEventOwnLinks` holds back
 * that nothing says are a calendar's, while the event's group cannot tell (`isUnknown`), or because an earlier answer
 * alone named `uri` itself a calendar's. Never acted on as the event's; what the viewer saved under one is shown to
 * them, to open (`ResourceSavePicker`).
 */
export function getEventUnsureLinks(
  uri: string,
  links: readonly string[],
  calendars: TEventCalendars,
): readonly string[] {
  const { feed, calendarLinks = [], isUnknown } = calendars;
  const isUri = (link: string) => normalizeLink(link) === normalizeLink(uri);
  const isFeeds = feed && [feed.uri, ...(feed.refs ?? []), ...(feed.others ?? []).flat()].some(isUri);
  const isNamedBefore = !isFeeds && calendarLinks.some(isUri);
  if (!isUnknown && !isNamedBefore) return [];
  const own = getEventOwnLinks(uri, links, calendars);
  const others = isNamedBefore ? calendarLinks.filter((link) => !isUri(link)) : calendarLinks;
  return getEventOwnLinks(uri, links, { ...calendars, calendarLinks: others, isUnknown: false }).filter(
    (link) => link !== uri && !own.includes(link),
  );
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
 * on the row (save, remove, reply, a tag on this date) never reaches the calendar; the `refs` stay known as the
 * calendar's (`calendar_links`). Its status is the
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
    ? {
        uri: card.uri,
        card: {
          ...card,
          refs: [],
          collections: 0,
          event_status: card.occurrence?.status,
          ...(feed.refs && { calendar_links: feed.refs }),
        },
      }
    : { uri: getResourceSearchRowUri(card), card: null };
}

/**
 * The page of a group of one date (a date page joined with the feed's date of it): its member that
 * is no feed's date. `null` for no group read, or a group of feed's dates only.
 */
export function getGroupPage<T extends Pick<TPinakesCard, 'occurrence'>>(
  members: readonly T[] | null | undefined,
): T | null {
  return members?.find((member) => !member.occurrence) ?? null;
}

/** A name as two dates of one series are compared: trimmed and case-folded. */
const toSeriesName = (name: string | null | undefined) => name?.trim().toLocaleLowerCase() ?? '';

/**
 * A feed's coming dates as an event's page lists them, this date left out (`isSameEventDate`):
 * `sameName`, the dates of this event (the same name, trimmed and case-folded), and `others`, the
 * feed's other events, each in the feed's order.
 */
export function splitFeedDates<T extends Pick<TPinakesCard, 'id' | 'uri' | 'name' | 'start' | 'group' | 'occurrence'>>(
  card: Parameters<typeof isSameEventDate>[0] & Pick<TPinakesCard, 'name'>,
  dates: readonly T[],
): { sameName: T[]; others: T[] } {
  const name = toSeriesName(card.name);
  const sameName: T[] = [];
  const others: T[] = [];
  for (const date of dates) {
    if (isSameEventDate(card, date)) continue;
    (name && toSeriesName(date.name) === name ? sameName : others).push(date);
  }
  return { sameName, others };
}

/**
 * A search row as a list of events shows it. A calendar occurrence stays its own row: its name and
 * dates are the instance's, its status the instance's lifecycle, and nothing is taken from
 * `details` (a read by its id or link answers the calendar itself, not the instance). Nothing is
 * added that the row does not say: an occurrence names no time zone and no `all_day`, so its times
 * show as they are, in UTC (a span from one UTC midnight to the next can be a timed event too). Any other
 * event takes its own read's details (time zone, venue, status, attendance) once they are read; a
 * read of another resource is ignored.
 *
 * With the details come the event's other links (`aliases`: a Meetup date has a number and a token
 * link), so a bookmark or tag on one of them is the event's in a grouped search too, whose page has
 * no `refs`. They are taken only as a list of texts, and without the links of the calendars in
 * `listed` (`withoutCalendarLinks`): a calendar is a resource of its own. So does each group of the event that the
 * row does not name (`getKnownGroups`), as it tells which of those links are a calendar's.
 *
 * @param listed - The search rows the event is listed with, the feed's date it stands for among them
 */
export function toEventInstance(
  card: TPinakesCard,
  details: TPinakesResourceDetail | null | undefined,
  listed: readonly Pick<TPinakesCard, 'refs' | 'occurrence'>[] = [],
): TEventInstance {
  if (card.occurrence) {
    return { ...card, event_status: card.occurrence.status };
  }
  if (!details || details.id !== card.id) return card;
  const { tz, all_day, venue, event_status, organizer, attendance, address, category, facts } = details;
  const instance = {
    ...withKnownGroups<TEventInstance>(card, [details]),
    tz,
    all_day,
    venue,
    event_status,
    organizer,
    attendance,
    address,
    category,
    facts,
  };
  const aliases = textList.safeParse(details.aliases);
  if (!aliases.success) return instance;
  return withoutCalendarLinks({ ...instance, aliases: aliases.data }, getCalendarLinks(listed));
}

/**
 * The links of the calendars whose dates are among `rows`, for `withoutCalendarLinks`: the feed's link and
 * the links people wrote for it (a feed's date's `refs`). Taken from the rows as the search gave them, before a
 * date is folded into its page (`mergeResourceInstances`), which says nothing of its calendar.
 */
export function getCalendarLinks(
  rows: readonly Pick<TPinakesCardView, 'refs' | 'occurrence' | 'calendar_links'>[],
): string[] {
  return rows.flatMap((row) => [
    ...(row.occurrence ? [row.occurrence.feed_uri, ...(row.refs ?? [])] : []),
    ...(row.calendar_links ?? []),
  ]);
}

/** A row of any answer, as far as it names its calendar; rows come unchecked. */
const calendarRow = z.object({ refs: textList.nullish(), occurrence: z.object({ feed_id: text, feed_uri: text }) });

/** Every link an answer so far named as a calendar's (`normalizeLink`), with the ids of the calendars it is of. */
export type TNamedCalendarLinks = Readonly<Record<string, readonly string[]>>;

/** `named` with the calendars the `rows` of another answer are dates of; the same object where they add none. */
export function withNamedCalendars(named: TNamedCalendarLinks, rows: readonly unknown[]): TNamedCalendarLinks {
  const added: Record<string, readonly string[]> = {};
  for (const row of rows) {
    const { data } = calendarRow.safeParse(row);
    if (!data) continue;
    for (const link of [data.occurrence.feed_uri, ...(data.refs ?? [])].map(normalizeLink)) {
      const ids = Object.hasOwn(added, link) ? added[link] : Object.hasOwn(named, link) ? named[link] : [];
      if (!ids.includes(data.occurrence.feed_id)) added[link] = [...ids, data.occurrence.feed_id];
    }
  }
  return Object.keys(added).length > 0 ? { ...named, ...added } : named;
}

/** Two such lists as one; `later` itself where it has all `earlier` has. */
export function joinNamedCalendars(earlier: TNamedCalendarLinks, later: TNamedCalendarLinks): TNamedCalendarLinks {
  const missing = Object.entries(earlier).flatMap(([link, ids]) => {
    const known = Object.hasOwn(later, link) ? later[link] : [];
    const all = [...new Set([...known, ...ids])];
    return all.length > known.length ? [[link, all] as const] : [];
  });
  return missing.length > 0 ? { ...later, ...Object.fromEntries(missing) } : later;
}

/**
 * The ones among an event's `links` that are a calendar's by any answer so far, whichever event it was about. Not by
 * the dates of the event itself (`id`): a repeating event's page is what its own dates name as their calendar.
 */
export function pickCalendarLinks(links: readonly string[], named: TNamedCalendarLinks, id?: string): string[] {
  return links.filter((link) => {
    const key = normalizeLink(link);
    return Object.hasOwn(named, key) && named[key].some((calendar) => calendar !== id);
  });
}

/** A card's link and its other ones, to look them up in what answers named; a list that is none counts as empty. */
export function getCardLinks(card: Pick<TPinakesCardView, 'uri' | 'refs' | 'aliases'>): string[] {
  return [card.uri, ...[card.refs, card.aliases].flatMap((links) => textList.safeParse(links).data ?? [])];
}

/**
 * A card with the links an answer named as a calendar's before the card was read (`known_calendar_links`); the same
 * card where it has them already. They are only left out of the event's own, unlike the calendars its rows name.
 */
export function withEarlierCalendars<T extends Pick<TPinakesCardView, 'known_calendar_links'>>(
  card: T,
  links: readonly string[] = [],
): T {
  const known = card.known_calendar_links ?? [];
  const all = [...new Set([...known, ...links])];
  return all.length === known.length ? card : { ...card, known_calendar_links: all };
}

/**
 * The form of a calendar's link: a `webcal:` one, an `.ics` file, an `/ical` export, one shared from Nextcloud. Read
 * without its query and fragment, which may name another link (`?back=/ical/`).
 */
const CALENDAR_LINK = /^webcals?:|\.ics$|\/ical(?:$|\/)/i;
const hasCalendarForm = (link: string) => {
  const [address] = link.split(/[?#]/);
  return CALENDAR_LINK.test(address) || SHARED_CALENDAR.test(address);
};

/** Whether `link` has a calendar's form where the event is on `uri`, a page: an event that is a file keeps its files. */
const isCalendarBeside = (link: string, uri: string) => hasCalendarForm(link) && !hasCalendarForm(uri);

/**
 * An event with no calendar's link among its other links (`refs`, `aliases`): not one of `calendars` in any spelling
 * (`normalizeLink`), nor, for an event with a page, an alias of a calendar's form, as the event's calendar may be in
 * no row. A feed's date keeps its `refs`, which are its calendar's. A calendar is a resource of its own: saving, removing or counting the event is never the calendar's.
 * What neither says, the event's group does, read by its card's footer (`useEventFeed`).
 */
export function withoutCalendarLinks(event: TEventInstance, calendars: readonly string[]): TEventInstance {
  const links = new Set(calendars.map(normalizeLink));
  const isFile = hasCalendarForm(event.uri);
  const isOwn = (link: string) => !links.has(normalizeLink(link));
  const refs = event.occurrence ? event.refs : event.refs.filter(isOwn);
  const aliases = event.aliases?.filter((link) => isOwn(link) && (isFile || !hasCalendarForm(link)));
  if (refs.length === event.refs.length && aliases?.length === event.aliases?.length) return event;
  return { ...event, refs, ...(aliases && { aliases }) };
}

/**
 * Whether a resource read says of an event what its search row says: the same name and read
 * status, the same start and end (as moments, however spelled) and the same point. A read kept
 * from before the event changed does not: its details (time zone, venue, status) are of the event
 * as it was. Only what both always carry alike is compared, never the counts that move on their
 * own (`collections`, `refs`).
 */
export function hasSameSummary(
  card: Pick<TPinakesCard, 'name' | 'status' | 'start' | 'end' | 'point'>,
  details: Pick<TPinakesCard, 'name' | 'status' | 'start' | 'end' | 'point'>,
): boolean {
  return (
    (card.name ?? null) === (details.name ?? null) &&
    card.status === details.status &&
    parseTime(card.start) === parseTime(details.start) &&
    parseTime(card.end) === parseTime(details.end) &&
    (card.point?.lat ?? null) === (details.point?.lat ?? null) &&
    (card.point?.lon ?? null) === (details.point?.lon ?? null)
  );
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

/** A time's calendar day (`YYYY-MM-DD`) in a time zone; in UTC for a zone the browser does not know. */
function getDayIn(time: number, timeZone: string): string {
  const format = (zone: string) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
      time,
    );
  try {
    return format(timeZone);
  } catch {
    return format('UTC');
  }
}

/**
 * The day an event starts on (`YYYY-MM-DD`): in its own time zone when it has one, else in UTC, as
 * an all-day event's is (never in the viewer's zone, which would move an event to another day
 * without saying so). `null` without a start.
 */
export function getEventDayKey(event: Pick<TEventInstance, 'start' | 'tz' | 'all_day'>): string | null {
  const start = parseTime(event.start);
  if (start === null) return null;
  return getDayIn(start, event.all_day || !event.tz ? 'UTC' : event.tz);
}

/**
 * The events by the day each starts on (`getEventDayKey`), days in order, each day's events in the
 * order they came; the ones without a start last, under `null`.
 */
export function groupEventsByDay<T extends Pick<TEventInstance, 'start' | 'tz' | 'all_day'>>(
  events: readonly T[],
): { day: string | null; items: T[] }[] {
  const groups = new Map<string | null, T[]>();
  for (const event of events) {
    const day = getEventDayKey(event);
    groups.set(day, [...(groups.get(day) ?? []), event]);
  }
  return [...groups.entries()]
    .map(([day, items]) => ({ day, items }))
    .sort((a, b) => (a.day === null ? 1 : b.day === null ? -1 : a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

/**
 * From when a calendar's dates are listed: now, as RFC 3339 in UTC to the minute. The occurrences
 * route reads only RFC 3339 (not search's `now`); the minute keeps one read per calendar a minute.
 */
export function getOccurrencesWindowStart(now: Date): string {
  return `${now.toISOString().slice(0, 16)}:00Z`;
}

/**
 * From when a series' dates are read for its cards and page (`useEventDates`): the start of the hour,
 * so every card of a series that comes on screen within the hour shares one read. The dates that
 * started since are left out by the reader (`hasEventStarted`).
 */
export function getSeriesWindowStart(now: Date): string {
  return `${now.toISOString().slice(0, 13)}:00:00Z`;
}

/** When a series' read window that starts at `from` (`getSeriesWindowStart`) ends: an hour on (epoch ms). */
export function getSeriesWindowEnd(from: string): number {
  return new Date(from).getTime() + 60 * 60 * 1000;
}

/** Whether a date has started by `now`: its start, else its end, is past. A date with neither has not. */
export function hasEventStarted(card: Pick<TPinakesCard, 'start' | 'end'>, now: number): boolean {
  const at = parseTime(card.start) ?? parseTime(card.end);
  return at !== null && at < now;
}
