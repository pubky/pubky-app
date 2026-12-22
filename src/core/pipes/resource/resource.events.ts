import type { TPinakesCard } from '@/services/pinakes/pinakes.types';
import type { EventLifecycle } from '../../../../messages/en-US.json';
import { getResourceSearchRowUri } from './resource.search';

/** The `event_status` of an event going ahead as planned. */
const SCHEDULED = 'scheduled';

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

/**
 * A link as compared with another: an escaped unreserved character or `@` as the character (Google
 * writes a calendar's `@` as `%40` in its feed's link and not in its dates'), other escapes with their
 * hex upper-cased. A reserved escape (`%2F`, `%3F`, `%23`, `%25`, ...) is never decoded: `a%2Fb` and
 * `a/b` are two links.
 */
function normalizeLink(link: string): string {
  return link.replace(/%([0-9A-Fa-f]{2})/g, (escape, hex: string) => {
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
  /** `null` when the row's card is not the link's own: the link's card is read instead. */
  card: TPinakesCard | null;
}

/**
 * The link a list shows for a search row (`getResourceSearchRowUri`) and the card it shows there. A
 * calendar's date is kept apart from its calendar, whose `refs` and `collections` it carries: a date
 * with a link of its own (a Meetup date's page) is a row on that link, without them, so what is done
 * on the row (save, remove, tag, reply) never reaches the calendar. A date with none (a holiday
 * calendar's) is a row of the calendar, without the date's card: the row's actions are the calendar's,
 * so it never shows as the date.
 */
export function getResourceSearchRow(card: TPinakesCard): TResourceSearchRow {
  const feed = getEventFeed(card, null);
  if (!feed) return { uri: getResourceSearchRowUri(card), card };
  return getEventDateLinks([card.uri], feed, card).length > 0
    ? { uri: card.uri, card: { ...card, refs: [], collections: 0 } }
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
  const value = status?.trim();
  if (!value || value.toLowerCase() === SCHEDULED) return null;
  const key = value.toLowerCase();
  // Own keys only: a status such as `constructor` must not read a built-in property of the object
  return Object.hasOwn(LIFECYCLE_LABELS, key) ? translate(LIFECYCLE_LABELS[key]) : formatOther(value);
}
