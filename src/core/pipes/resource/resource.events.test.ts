import { describe, expect, it } from 'vitest';
import eventFixture from '@/services/pinakes/fixtures/by-uri.event.json';
import meetupDateFixture from '@/services/pinakes/fixtures/by-uri.meetup-date.json';
import meetupDateJan6Fixture from '@/services/pinakes/fixtures/by-uri.meetup-date-jan6.json';
import meetupGroupFixture from '@/services/pinakes/fixtures/group.meetup-date.json';
import meetupDatesFixture from '@/services/pinakes/fixtures/occurrences.meetup.json';
import eventsFixture from '@/services/pinakes/fixtures/search.events.json';
import meetupSearchFixture from '@/services/pinakes/fixtures/search.meetup.json';
import meetupCollapsedFixture from '@/services/pinakes/fixtures/search.meetup-collapsed.json';
import nearbyFixture from '@/services/pinakes/fixtures/search.places-nearby.json';
import type { TPinakesCard, TPinakesCardView, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { englishTranslations } from '@/test-utils/english-messages';
import { asOpaque } from '@/test-utils/type-assertions';
import { asInvalid } from '@/test-utils/type-assertions';
import {
  getCardLinks,
  getEventDateLinks,
  getEventDayKey,
  getEventFeed,
  getEventLifecycleLabel,
  getEventOwnLinks,
  getEventUnsureLinks,
  getGroupPage,
  getOccurrencesWindowStart,
  getResourceInstanceKey,
  getResourceSearchRow,
  getSeriesWindowEnd,
  getSeriesWindowStart,
  groupEventsByDay,
  hasEventStarted,
  hasSameSummary,
  isResourceSearchCard,
  isSameEventDate,
  joinNamedCalendars,
  joinSearchCards,
  mergeResourceInstances,
  splitFeedDates,
  toEventInstance,
  withEarlierCalendars,
  withKnownCalendars,
  withListedCalendars,
  withoutCalendarLinks,
} from './resource.events';

const lifecycleText = englishTranslations('EventLifecycle');

const ROWS: TPinakesCard[] = eventsFixture.items;
const HOLIDAYS = ROWS.filter((card) => card.occurrence);
const CONCERT = ROWS.find((card) => card.name === 'Annett Louisan @ Volkshaus')!;
const DETAILS: TPinakesResourceDetail = eventFixture;
/** A Meetup date's page (token link, its number link an alias) and its group with the feed's same date. */
const MEETUP_DATE: TPinakesResourceDetail = meetupDateFixture;
const MEETUP_DATE_JAN6: TPinakesResourceDetail = meetupDateJan6Fixture;
const MEETUP_MEMBERS: TPinakesCard[] = meetupGroupFixture.members;
/** The organiser's feed: every coming date, by start, Dec 9 and Jan 6 with a page of their own. */
const MEETUP_DATES: TPinakesCard[] = meetupDatesFixture.items;
const FEED = {
  id: '51ee469240e25fe6a378dc8d317e3f89',
  uri: 'https://www.meetup.com/bitcoin-meetup-switzerland/events/ical/',
};

/** A weekly event's link: its page's, and the link every one of its dates in the feed carries. */
const WEEKLY_LINK = 'https://cal.example/weekly';
const WEEKLY_STARTS = ['2026-11-17T18:00:00Z', '2026-11-24T18:00:00Z', '2026-12-01T18:00:00Z'];
/** One date of the weekly event in its feed: the event's link, its own instance. */
const weeklyDate = (start: string): TPinakesCard => ({
  ...HOLIDAYS[0],
  uri: WEEKLY_LINK,
  name: 'Weekly meetup',
  start,
  occurrence: { ...HOLIDAYS[0].occurrence!, uid: 'weekly@example', recurrence_id: start },
});
/** The weekly event's own page, in no group: its link is the one all its dates carry. */
const weeklyPage = (start: string | null): TPinakesCard => ({
  ...CONCERT,
  id: 'a'.repeat(32),
  uri: WEEKLY_LINK,
  refs: [WEEKLY_LINK],
  name: 'Weekly meetup',
  start,
  group: null,
});

describe('getResourceInstanceKey', () => {
  it('tells a calendar’s occurrences apart though they share the feed’s id and link', () => {
    const keys = HOLIDAYS.map(getResourceInstanceKey);

    expect(HOLIDAYS).toHaveLength(3);
    expect(new Set(HOLIDAYS.map((card) => card.id)).size).toBe(1);
    expect(new Set(keys).size).toBe(3);
  });

  it('tells two dates of one repeating event apart by the date each is', () => {
    const [first] = HOLIDAYS;
    const weekly = (recurrenceId: string, start: string): TPinakesCard => ({
      ...first,
      start,
      occurrence: { ...first.occurrence!, uid: 'weekly@example', recurrence_id: recurrenceId },
    });

    expect(getResourceInstanceKey(weekly('20261117T180000Z', '2026-11-17T18:00:00Z'))).not.toBe(
      getResourceInstanceKey(weekly('20261124T180000Z', '2026-11-24T18:00:00Z')),
    );
  });

  it('is the card’s id for anything that is no occurrence', () => {
    expect(getResourceInstanceKey(CONCERT)).toBe(CONCERT.id);
  });
});

describe('isResourceSearchCard', () => {
  const row = eventsFixture.items[0];
  const feedDate = { ...row, occurrence: { feed_id: 'feed', feed_uri: 'https://example.com/feed.ics', uid: 'u1' } };
  const EMBED = { provider: 'youtube', kind: 'video', src: 'https://www.youtube-nocookie.com/embed/x', allow: [] };
  const POST = {
    network: 'x',
    url: 'https://x.com/alice/status/1',
    author: { name: 'Alice Example', handle: 'alice', verified: true },
    text: 'see you there https://example.com',
    entities: [{ kind: 'url', start: 14, end: 33, href: 'https://example.com' }],
    media: [{ kind: 'photo', url: 'https://example.com/a.jpg', width: 10, height: 10 }],
    counts: { likes: 3, replies: '2', read_at: '2026-12-01T00:00:00Z' },
    quoted: { network: 'x', text: 'quoted', quoted: { network: 'x', text: 5 } },
  };

  it('takes every row Pinakes answers a search with as a card to show: events, a calendar’s dates, places', () => {
    const rows: TPinakesCard[] = [
      ...eventsFixture.items,
      ...meetupSearchFixture.items,
      ...meetupCollapsedFixture.items,
      ...nearbyFixture.items,
    ];
    expect(rows.some((card) => card.occurrence)).toBe(true);
    expect(rows.every(isResourceSearchCard)).toBe(true);
    expect(isResourceSearchCard({ ...feedDate, group: { id: 'g', size: 2 }, name: null, start: undefined })).toBe(true);
    expect(
      isResourceSearchCard({ ...row, embed: EMBED, post: POST, labels: ['music'], point: { lat: 91, lon: 8.54 } }),
    ).toBe(true);
  });

  it.each([
    ['no card', null],
    ['no link to show', { ...row, uri: ' ', refs: [] }],
    ['links people wrote that are no list', { ...row, refs: 'https://example.com' }],
    ['a link people wrote that is no text', { ...row, refs: [...row.refs, 5] }],
    ['no id', { ...row, id: undefined }],
    ['a status that is no text', { ...row, status: 1 }],
    ['a type path that is no list', { ...row, type_path: 'Event' }],
    ['no also on', { ...row, also_on: undefined }],
    ['no open in', { ...row, open_in: null }],
    ['a name that is no text', { ...row, name: 5 }],
    ['an end that is no text', { ...row, end: 20261115 }],
    ['a group that is no group', { ...row, group: 'g' }],
    ['a group without its size', { ...row, group: { id: 'g' } }],
    ['a calendar’s date without its calendar', { ...feedDate, occurrence: { uid: 'u1' } }],
    [
      'a calendar’s date with a lifecycle that is no text',
      { ...feedDate, occurrence: { ...feedDate.occurrence, status: 1 } },
    ],
    [
      'a calendar’s date whose date in the series is no text',
      { ...feedDate, occurrence: { ...feedDate.occurrence, recurrence_id: 5 } },
    ],
    ['a site that is no text', { ...row, site: 5 }],
    ['a description that is no text', { ...row, description: 5 }],
    ['a type that is no text', { ...row, type: ['Event'] }],
    ['an image that is no text', { ...row, image: { url: 'https://example.com/a.jpg' } }],
    ['an attribution that is no text', { ...row, attribution: 1 }],
    ['a point whose latitude is text', { ...row, point: { lat: '47.37', lon: 8.54 } }],
    ['a point without its longitude', { ...row, point: { lat: 47.37 } }],
    ['labels that are no texts', { ...row, labels: [5] }],
    ['a count of collections that is no number', { ...row, collections: '3' }],
    ['an also on without its link', { ...row, also_on: [{ site: 'Spotify' }] }],
    ['an also on whose service is no text', { ...row, also_on: [{ uri: 'https://example.com/a', site: 5 }] }],
    ['an open in without its address', { ...row, open_in: [{ client: 'Pubky' }] }],
    ['an embed without its address', { ...row, embed: { ...EMBED, src: undefined } }],
    ['an embed whose permissions are no list', { ...row, embed: { ...EMBED, allow: 'autoplay' } }],
    ['a post that is no post', { ...row, post: 'x' }],
    ['a post whose network is no text', { ...row, post: { ...POST, network: 1 } }],
    ['a post whose author’s name is no text', { ...row, post: { ...POST, author: { name: 5 } } }],
    ['a post whose media kind is no text', { ...row, post: { ...POST, media: [{ kind: 1 }] } }],
    ['a post whose link in the text has no start', { ...row, post: { ...POST, entities: [{ kind: 'url', end: 3 }] } }],
    ['a post whose count is no number or digits', { ...row, post: { ...POST, counts: { likes: {} } } }],
    ['a quoted post whose text is no text', { ...row, post: { ...POST, quoted: { network: 'x', text: 5 } } }],
  ])('takes a row with %s as no card to show', (_name, card) => {
    expect(isResourceSearchCard(card)).toBe(false);
  });
});

describe('getResourceSearchRow', () => {
  const FEED = 'https://cal.example/%7Euser%40group/basic.ics';
  const date = (uri: string, feedUri = FEED): TPinakesCard => ({
    id: 'feed',
    uri,
    status: 'ok',
    type: 'Event',
    type_path: ['Thing', 'Event'],
    name: 'Meetup',
    also_on: [],
    open_in: [],
    refs: [feedUri],
    collections: 3,
    occurrence: { feed_id: 'feed', feed_uri: feedUri, uid: 'u1', status: 'scheduled' },
  });

  it('is a date’s own link, its card without what the calendar’s are: the links people wrote and the collections', () => {
    const row = date('https://cal.example/dates/1');

    expect(getResourceSearchRow(row)).toEqual({
      uri: row.uri,
      card: { ...row, refs: [], collections: 0, event_status: 'scheduled' },
    });
  });

  it.each([
    // No web link: the row is the calendar at its web spelling
    ['webcal://cal.example/team.ics', 'https://cal.example/team.ics', 'https://cal.example/team.ics'],
    ['https://cloud.example/index.php/apps/calendar/p/Ab12/', 'https://cloud.example/apps/calendar/p/Ab12'],
    [
      'https://cloud.example/remote.php/dav/public-calendars/Ab12/?export',
      'https://cloud.example/remote.php/dav/public-calendars/Ab12?export',
    ],
  ])('is the calendar for a date on the link Pinakes gives a calendar written %s', (written, uri, row = written) => {
    expect(getResourceSearchRow(date(uri, written))).toEqual({ uri: row, card: null });
  });

  it.each([
    ['https://cal.example/index.php/a', 'https://cal.example/a'],
    ['https://cal.example/a/', 'https://cal.example/a'],
  ])('keeps a date apart from a calendar at another path of the site (%s)', (written, uri) => {
    expect(getResourceSearchRow(date(uri, written)).uri).toBe(uri);
  });

  it.each([FEED, 'https://cal.example/~user@group/basic.ics', 'https://cal.example/%7euser%40group/basic.ics'])(
    'is the calendar, without the date’s card, for a date whose link is the calendar’s (%s)',
    (uri) => {
      expect(getResourceSearchRow(date(uri))).toEqual({ uri: FEED, card: null });
    },
  );

  it('keeps a date whose link differs from the calendar’s by a reserved escape: `%2F` is not `/`', () => {
    expect(getResourceSearchRow(date('https://cal.example/a/b', 'https://cal.example/a%2Fb')).uri).toBe(
      'https://cal.example/a/b',
    );
  });

  it('is the first web link people wrote for anything that is no calendar’s date, its card as it came', () => {
    const book = { ...date('isbn:9780140328721', 'https://openlibrary.org/books/OL1M'), occurrence: null };

    expect(getResourceSearchRow(book)).toEqual({ uri: 'https://openlibrary.org/books/OL1M', card: book });
  });

  const EMBED = { provider: 'youtube', kind: 'video', src: 'https://www.youtube-nocookie.com/embed/x', allow: [] };
  const STREAM = { url: 'https://example.com/a.mp3', type: 'audio/mpeg', preview: false, duration_s: 60 };
  const POST = {
    network: 'x',
    author: { name: 'Alice Example', verified: true },
    entities: [{ kind: 'url', start: 0, end: 3, href: 'https://example.com' }],
    media: [{ kind: 'photo', url: 'https://example.com/a.jpg', width: 10, height: 10 }],
    counts: { likes: 3, replies: 2 },
    quoted: { network: 'x', text: 'quoted' },
  };
  const FULL: TPinakesCardView = {
    ...date('https://example.com/a', 'https://example.com/a'),
    occurrence: null,
    group: { id: 'g', size: 2 },
    point: { lat: 47.37, lon: 8.54 },
    also_on: [{ uri: 'https://example.com/b', site: 'B', refs: ['https://example.com/c'], embed: EMBED }],
    open_in: [{ client: 'Pubky', url: 'https://example.com/open' }],
    embed: EMBED,
    post: POST,
    labels: ['music'],
    credits: [{ field: 'image', provider: 'wikipedia', source_url: 'https://en.wikipedia.org/wiki/A' }],
    aliases: ['https://example.com/d'],
    tz: 'Europe/Zurich',
    all_day: false,
    stream: STREAM,
    episodes: [{ uri: 'https://example.com/e', guid: '1', name: 'One', stream: STREAM, aliases: [] }],
  };
  const row = (fields: object) => getResourceSearchRow({ ...FULL, ...fields } as TPinakesCard);

  it('keeps every field of a card as specified, a show’s episodes and a link’s other spellings too', () => {
    expect(getResourceSearchRow(FULL)).toEqual({ uri: 'https://example.com/a', card: FULL });
  });

  it.each([
    ['a type path that is null', { type_path: null }],
    ['a status that is no text', { status: 1 }],
    ['a type that is no text', { type: {} }],
    ['a name that is no text', { name: {} }],
    ['no also on', { also_on: undefined }],
    ['an also on without its link', { also_on: [{ site: 'Spotify' }] }],
    [
      'an also on whose frame has no address',
      { also_on: [{ uri: 'https://example.com/b', embed: { ...EMBED, src: null } }] },
    ],
    ['no open in', { open_in: null }],
    ['a frame whose permissions are no list', { embed: { ...EMBED, allow: 'autoplay' } }],
    ['a post whose media kind is no text', { post: { ...POST, media: [{ kind: 1 }] } }],
    ['a point without its longitude', { point: { lat: 47.37 } }],
    ['a link people wrote that is no text', { refs: ['https://example.com/a', 5] }],
    ['a date without its calendar', { occurrence: { uid: 'u1' } }],
  ])('gives the link of a row with %s, without its card', (_, fields) => {
    expect(row(fields)).toEqual({ uri: 'https://example.com/a', card: null });
  });

  it.each([
    ['aliases', {}],
    ['aliases', [5]],
    ['tz', 1],
    ['all_day', 'no'],
    ['stream', { url: 5 }],
    ['episodes', {}],
    ['episodes', [{ guid: '1' }]],
  ])('leaves out only `%s` when it is %j', (name, value) => {
    expect(row({ [name]: value }).card).toEqual({ ...FULL, [name]: undefined });
  });
});

describe('mergeResourceInstances', () => {
  it('keeps every occurrence of a page: none is dropped for sharing an id or a link', () => {
    expect(mergeResourceInstances([], ROWS)).toEqual(ROWS);
  });

  it('adds the next page’s rows after the ones read, and a row sent twice only once', () => {
    const merged = mergeResourceInstances(ROWS.slice(0, 4), ROWS.slice(3));

    expect(merged).toEqual(ROWS);
  });

  it('shows a date page and the feed’s same date once: the page wins, the other dates stay, by start', () => {
    const [nov25, dec9, dec23, jan6] = MEETUP_DATES;

    const merged = mergeResourceInstances([], [nov25, dec9, MEETUP_DATE, dec23, jan6]);

    expect(merged.map((card) => [card.uri, card.start])).toEqual([
      [nov25.uri, '2026-11-25T18:00:00Z'],
      [MEETUP_DATE.uri, '2026-12-09T18:00:00Z'],
      [dec23.uri, '2026-12-23T18:00:00Z'],
      [jan6.uri, '2027-01-06T18:00:00Z'],
    ]);
    expect(merged[1]).toBe(MEETUP_DATE);
  });

  it.each([
    ['before it', (date: TPinakesCard) => mergeResourceInstances([date], [MEETUP_DATE])],
    ['after it', (date: TPinakesCard) => mergeResourceInstances([MEETUP_DATE], [date])],
    ['beside it', (date: TPinakesCard) => mergeResourceInstances([], [MEETUP_DATE, date])],
  ])('says on the page that the calendar cancelled the date, whose row came %s', (_name, merge) => {
    const [, dec9] = MEETUP_DATES;
    const cancelled = { ...dec9, occurrence: { ...dec9.occurrence!, status: 'cancelled' } };

    const merged = merge(cancelled);
    expect(merged).toEqual([{ ...MEETUP_DATE, event_status: 'cancelled' }]);
    // The next page of results leaves it
    expect(mergeResourceInstances(merged, [MEETUP_DATE])).toEqual(merged);
  });

  it('takes the status of the date at the page’s own start, of two its calendar cancelled', () => {
    const [nov25, dec9] = MEETUP_DATES.map((row) => ({
      ...row,
      group: MEETUP_DATE.group,
      occurrence: { ...row.occurrence!, status: 'cancelled' },
    }));

    expect(mergeResourceInstances([], [nov25, dec9, MEETUP_DATE])).toContainEqual({
      ...MEETUP_DATE,
      event_status: 'cancelled',
    });
  });

  it('puts the page where the feed’s date stood when the page comes on a later page', () => {
    const [nov25, dec9, dec23] = MEETUP_DATES;

    const merged = mergeResourceInstances([nov25, dec9, dec23], [MEETUP_DATE]);

    expect(merged).toEqual([nov25, MEETUP_DATE, dec23]);
  });

  it('tells the same date by the page’s links too, when a row has no group', () => {
    const [, dec9] = MEETUP_DATES;
    const page = { ...MEETUP_DATE, group: null };

    expect(mergeResourceInstances([], [{ ...dec9, group: null }, page])).toEqual([page]);
    // A search row has no aliases: the link people wrote for the page counts as its link
    const row = { ...page, aliases: undefined, refs: [dec9.uri] };
    expect(mergeResourceInstances([], [row, { ...dec9, group: null }])).toEqual([row]);
  });

  it('folds only the date at the page’s moment into a page whose link all dates of a repeating event carry', () => {
    const [nov17, nov24, dec1] = WEEKLY_STARTS.map(weeklyDate);
    const page = weeklyPage(WEEKLY_STARTS[1]);

    expect(mergeResourceInstances([], [nov17, page, nov24, dec1])).toEqual([nov17, page, dec1]);
    // The page on a later page of results: it takes its date's place, the other dates stay
    expect(mergeResourceInstances([nov17, nov24, dec1], [page])).toEqual([nov17, page, dec1]);
  });

  it('keeps every date of a repeating event beside its page when none is at the page’s moment', () => {
    const dates = WEEKLY_STARTS.map(weeklyDate);
    const earlier = weeklyPage('2026-11-10T18:00:00Z');
    const undated = weeklyPage(null);

    expect(mergeResourceInstances([], [earlier, ...dates])).toEqual([earlier, ...dates]);
    expect(mergeResourceInstances([], [...dates, undated])).toEqual([...dates, undated]);
  });

  it('keeps a feed’s date whose page is not listed, and a page that has no date in the list', () => {
    const [, , , jan6] = MEETUP_DATES;

    expect(mergeResourceInstances([], [MEETUP_DATE, jan6])).toEqual([MEETUP_DATE, jan6]);
    expect(mergeResourceInstances([], [MEETUP_DATE, MEETUP_DATE_JAN6])).toEqual([MEETUP_DATE, MEETUP_DATE_JAN6]);
  });
});

describe('isSameEventDate', () => {
  const [first] = HOLIDAYS;
  /** One date of a weekly event: every date carries the series' link, as a calendar's dates carry the calendar's. */
  const weekly = (recurrenceId: string, start: string): TPinakesCard => ({
    ...first,
    uri: 'https://cal.example/weekly',
    start,
    occurrence: { ...first.occurrence!, uid: 'weekly@example', recurrence_id: recurrenceId },
  });

  it('tells two dates of one feed apart though they share a link: the instance says which date', () => {
    const nov17 = weekly('20261117T180000Z', '2026-11-17T18:00:00Z');
    const nov24 = weekly('20261124T180000Z', '2026-11-24T18:00:00Z');

    expect(isSameEventDate(nov17, nov24)).toBe(false);
    expect(isSameEventDate(nov17, { ...nov17 })).toBe(true);
    // A calendar's dates all carry the calendar's link
    expect(new Set(HOLIDAYS.map((card) => card.uri)).size).toBe(1);
    expect(isSameEventDate(HOLIDAYS[0], HOLIDAYS[1])).toBe(false);
    expect(isSameEventDate(HOLIDAYS[0], { ...HOLIDAYS[0] })).toBe(true);
  });

  it('takes two feeds’ dates of one group as the same date', () => {
    const [, dec9] = MEETUP_DATES;
    const elsewhere = { ...dec9, id: 'f'.repeat(32), uri: 'https://cal.example/dec9' };

    expect(isSameEventDate(dec9, elsewhere)).toBe(true);
    expect(isSameEventDate(dec9, { ...elsewhere, group: null })).toBe(false);
  });

  it('matches a date page to the feed’s date of it by the page’s links', () => {
    const [nov25, dec9] = MEETUP_DATES;

    expect(isSameEventDate(MEETUP_DATE, { ...dec9, group: null })).toBe(true);
    expect(isSameEventDate(MEETUP_DATE, nov25)).toBe(false);
  });

  it('matches a page to a feed’s date that carries its link only at the page’s moment, however it is spelled', () => {
    const [nov17, nov24] = WEEKLY_STARTS.map(weeklyDate);
    const page = weeklyPage('2026-11-24T19:00:00+01:00');

    expect(isSameEventDate(page, nov24)).toBe(true);
    expect(isSameEventDate(page, nov17)).toBe(false);
    expect(isSameEventDate(nov24, page)).toBe(true);
    expect(isSameEventDate(nov17, page)).toBe(false);
    expect(isSameEventDate(weeklyPage(null), nov24)).toBe(false);
  });

  it('matches two pages by a link alone, whatever their starts', () => {
    const page = weeklyPage(WEEKLY_STARTS[0]);

    expect(isSameEventDate(page, { ...page, id: 'b'.repeat(32), start: WEEKLY_STARTS[1] })).toBe(true);
  });
});

describe('getEventFeed', () => {
  it('is the feed of the group’s member that is a feed’s date', () => {
    expect(getEventFeed(MEETUP_DATE, MEETUP_MEMBERS)).toEqual(FEED);
  });

  it('has the links people wrote for the feed, which its date carries', () => {
    const ref = 'https://cal.example/zurich-meetups';
    const members = MEETUP_MEMBERS.map((member) => (member.occurrence ? { ...member, refs: [ref] } : member));

    const feed = getEventFeed(MEETUP_DATE, members)!;
    expect(feed).toEqual({ ...FEED, refs: [ref] });
    expect(getEventDateLinks([MEETUP_DATE.uri, FEED.uri, ref, ...MEETUP_DATE.aliases], feed)).toEqual([
      MEETUP_DATE.uri,
      ...MEETUP_DATE.aliases,
    ]);
  });

  it('is none for a group without a feed’s date, and for a card outside a group', () => {
    const pages = MEETUP_MEMBERS.map((member) => ({ ...member, occurrence: null }));

    const lone: TPinakesResourceDetail = { ...MEETUP_DATE, group: null };

    expect(getEventFeed(MEETUP_DATE, pages)).toBeNull();
    expect(getEventFeed(lone, undefined)).toBeNull();
    expect(getEventFeed(DETAILS, null)).toBeNull();
  });

  it('is the row’s own feed for a feed’s date (a search row), with no group read', () => {
    expect(getEventFeed(MEETUP_DATES[0], undefined)).toEqual(FEED);
  });
});

describe('the calendars a date is in', () => {
  const OTHER = 'https://other.example/events/?ical=1';
  const OTHER_REF = 'https://other.example/whats-on';
  const ELSEWHERE: TPinakesCard = {
    ...MEETUP_DATES[1],
    id: 'b'.repeat(32),
    refs: [OTHER_REF],
    occurrence: { ...MEETUP_DATES[1].occurrence!, feed_id: 'b'.repeat(32), feed_uri: OTHER },
  };
  const NUMBER = MEETUP_DATE.aliases[0];
  const GROUP = { id: 'g'.repeat(32), size: 3 };

  it.each([
    ['first', [...MEETUP_MEMBERS, ELSEWHERE]],
    ['last', [ELSEWHERE, ...MEETUP_MEMBERS]],
  ])('are all told by its group, whichever comes first (%s)', (_name, members) => {
    const feed = getEventFeed(MEETUP_DATE, members)!;
    const links = [feed.uri, ...(feed.refs ?? []), ...(feed.others ?? []).flat()];

    expect(new Set(links)).toEqual(new Set([FEED.uri, OTHER, OTHER_REF]));
    expect(feed.others).toHaveLength(1);
    expect(getEventDateLinks([MEETUP_DATE.uri, NUMBER, OTHER, FEED.uri, OTHER_REF], feed)).toEqual([
      MEETUP_DATE.uri,
      NUMBER,
    ]);
  });

  it('are the date’s own first, for a feed’s date', () => {
    expect(getEventFeed(ELSEWHERE, MEETUP_MEMBERS)).toEqual({
      id: ELSEWHERE.id,
      uri: OTHER,
      refs: [OTHER_REF],
      others: [[FEED.uri]],
    });
  });

  describe('and the links that are the same thing as one of them', () => {
    const feed = { ...FEED, refs: ['https://cal.example/zurich'], others: [[OTHER, OTHER_REF]] };
    const LINKS = [NUMBER, FEED.uri, 'https://cal.example/zurich', OTHER, OTHER_REF];

    it.each([
      ['the date’s: those of no calendar', MEETUP_DATE.uri, { feed, isUnknown: false }, [NUMBER]],
      ['the date’s, while its group may name more: none', MEETUP_DATE.uri, { feed, isUnknown: true }, []],
      [
        'the date’s, with nothing known and nothing to ask: all',
        MEETUP_DATE.uri,
        { feed: null, isUnknown: false },
        LINKS,
      ],
      [
        'the date’s, a calendar known by a list’s rows alone: the others',
        MEETUP_DATE.uri,
        { feed: null, calendarLinks: [OTHER, OTHER_REF], isUnknown: false },
        [NUMBER, FEED.uri, 'https://cal.example/zurich'],
      ],
      [
        'the date’s, with nothing known but that it is an event: those of no calendar’s form',
        MEETUP_DATE.uri,
        { feed: null, isUnknown: false, isDate: true },
        [NUMBER, 'https://cal.example/zurich', OTHER, OTHER_REF],
      ],
      [
        'an event’s that is a file: all',
        'https://cal.example/date.ics',
        { feed: null, isUnknown: false, isDate: true },
        LINKS,
      ],
      ['the calendar’s: its own, never the other calendar’s', FEED.uri, { feed, isUnknown: false }, LINKS.slice(1, 3)],
      ['the other calendar’s: its own', OTHER, { feed, isUnknown: false }, [OTHER, OTHER_REF]],
      [
        'the calendar’s, while the group is not read: its own',
        OTHER_REF,
        { feed, isUnknown: true },
        [OTHER, OTHER_REF],
      ],
    ])('are, for %s', (_name, uri, calendars, own) => {
      expect(getEventOwnLinks(uri, LINKS, calendars)).toEqual(own);
    });

    it.each([
      ['none once its group tells', MEETUP_DATE.uri, { feed, isUnknown: false }, []],
      [
        'the others no answer names a calendar’s',
        MEETUP_DATE.uri,
        { feed: null, calendarLinks: [OTHER], isUnknown: true, isDate: true },
        [NUMBER, 'https://cal.example/zurich', OTHER_REF],
      ],
      ['none for a calendar’s link', OTHER, { feed, isUnknown: true }, []],
      [
        'the others, where an earlier answer alone named the link acted on a calendar’s',
        MEETUP_DATE.uri,
        { feed, calendarLinks: [MEETUP_DATE.uri, FEED.uri], isUnknown: false, isDate: true },
        [NUMBER],
      ],
    ])('are told apart from the unsure ones: %s', (_name, uri, calendars, unsure) => {
      expect(getEventUnsureLinks(uri, [uri, ...LINKS], calendars)).toEqual(unsure);
    });

    it('leave a tag on the link acted on, alone, where only an earlier answer named that one a calendar’s', () => {
      const links = [MEETUP_DATE.uri, NUMBER, OTHER];
      expect(getEventDateLinks(links, FEED, MEETUP_DATE, true, [MEETUP_DATE.uri, OTHER])).toEqual([MEETUP_DATE.uri]);
      expect(getEventDateLinks(links, FEED, MEETUP_DATE, true, [OTHER])).toEqual([MEETUP_DATE.uri, NUMBER]);
    });
  });

  it('are kept from the answer that names them: each group at its largest, and the links a row has', () => {
    const page = { ...MEETUP_DATE, group: null };
    const row = { ...ELSEWHERE, group: GROUP };

    expect(withKnownCalendars(page, [row])).toEqual({ ...page, group: GROUP, calendar_links: [OTHER, OTHER_REF] });
    // Another group stays known beside it, whichever answer names it, also through another list
    const another = { id: 'another', size: GROUP.size + 1 };
    const moved = withKnownCalendars({ ...page, group: GROUP }, [{ ...MEETUP_DATE, group: another }]);
    expect(moved).toEqual({ ...page, group: another, other_groups: [GROUP] });
    expect(withKnownCalendars(moved, [{ ...page, group: GROUP }])).toBe(moved);
    const grown = { ...GROUP, size: GROUP.size + 2 };
    expect(withKnownCalendars(moved, [{ ...page, group: grown }])).toEqual({
      ...page,
      group: grown,
      other_groups: [another],
    });
    // The same date by either group
    const elsewhere = { ...ELSEWHERE, start: '2030-01-01T00:00:00Z' };
    expect(isSameEventDate(moved, { ...elsewhere, group: GROUP })).toBe(true);
    expect(isSameEventDate(moved, { ...elsewhere, group: null })).toBe(false);
    // Nothing more known: the same card
    expect(withKnownCalendars(MEETUP_DATE, [{ ...MEETUP_DATE, group: null }])).toBe(MEETUP_DATE);
    // A list's row gives up the calendar's `refs`, and still says whose they are
    expect(getResourceSearchRow(ELSEWHERE).card).toMatchObject({ refs: [], calendar_links: [OTHER_REF] });
  });

  it('are kept on the page a list folds a calendar’s row into, and with details that name the group', () => {
    const page = { ...MEETUP_DATE, group: null };
    const [, dec9] = MEETUP_DATES;

    expect(mergeResourceInstances([], [{ ...dec9, group: GROUP }, page])).toEqual([{ ...page, group: GROUP }]);
    expect(toEventInstance(page, { ...MEETUP_DATE, group: GROUP }).group).toEqual(GROUP);
    expect(toEventInstance({ ...page, group: GROUP }, page).group).toEqual(GROUP);

    // Named differently, both are kept
    const another = { id: 'another', size: GROUP.size + 1 };
    const both = { group: another, other_groups: [GROUP] };
    expect(toEventInstance({ ...page, group: another }, { ...MEETUP_DATE, group: GROUP })).toMatchObject(both);
    expect(joinSearchCards({ a: { ...page, group: GROUP } }, { b: { ...dec9, group: another } }).a).toMatchObject(both);
  });

  it.each([
    ['on one page', (page: TPinakesCard, row: TPinakesCard) => joinSearchCards({}, { page, row })],
    ['on two, the page first', (page: TPinakesCard, row: TPinakesCard) => joinSearchCards({ page }, { row })],
    ['on two, the calendar’s row first', (page: TPinakesCard, row: TPinakesCard) => joinSearchCards({ row }, { page })],
  ])('are known to both items of a date in a list of links, read %s', (_name, join) => {
    const [, dec9] = MEETUP_DATES;
    const row = { ...dec9, group: GROUP };
    const page = { ...MEETUP_DATE, group: null };

    expect(join(page, row).page).toMatchObject({ group: GROUP, calendar_links: [FEED.uri] });
    expect(join({ ...page, group: GROUP }, { ...row, group: null }).row).toMatchObject({ group: GROUP });
  });

  it('are the list’s for any event in it, and for nothing else', () => {
    const video = { ...CONCERT, start: null };

    expect(withListedCalendars(CONCERT, [OTHER])).toEqual({ ...CONCERT, calendar_links: [OTHER] });
    expect(withListedCalendars(video, [OTHER])).toBe(video);
    expect(withListedCalendars(CONCERT, [])).toBe(CONCERT);
    expect(withListedCalendars(undefined, [OTHER])).toBeUndefined();
  });

  it('are never among an event’s links, those people wrote too, but for a calendar’s own date', () => {
    const page = { ...MEETUP_DATE, refs: [NUMBER, OTHER_REF], aliases: [OTHER] };

    expect(withoutCalendarLinks(page, [OTHER, OTHER_REF])).toEqual({ ...page, refs: [NUMBER], aliases: [] });
    expect(withoutCalendarLinks(ELSEWHERE, [OTHER, OTHER_REF])).toBe(ELSEWHERE);
  });
});

describe('the calendars named before a card was read', () => {
  it('joins two lists, the later one itself where it has all the earlier has', () => {
    const earlier = { a: ['1'], b: ['1', '2'] };
    const later = { a: ['1', '3'], b: ['2', '1'], c: ['4'] };
    expect(joinNamedCalendars(earlier, later)).toBe(later);
    expect(joinNamedCalendars({}, later)).toBe(later);
    expect(joinNamedCalendars({ ...earlier, d: ['5'], c: ['6'] }, later)).toEqual({
      ...later,
      c: ['4', '6'],
      d: ['5'],
    });
    expect(joinNamedCalendars({ constructor: ['1'] }, {})).toEqual({ constructor: ['1'] });
  });

  it('keeps them with the card, each once, and gives the same card where they add none', () => {
    const card = { known_calendar_links: ['a'] };
    expect(withEarlierCalendars(card, ['a'])).toBe(card);
    expect(withEarlierCalendars({}, [])).toEqual({});
    expect(withEarlierCalendars(card, ['b', 'a', 'b'])).toEqual({ known_calendar_links: ['a', 'b'] });
  });

  it('looks up a card’s every link, also where one of its lists is none', () => {
    expect(getCardLinks({ uri: 'a', refs: ['b'], aliases: ['c'] })).toEqual(['a', 'b', 'c']);
    expect(getCardLinks({ uri: 'a', refs: ['b'] })).toEqual(['a', 'b']);
    expect(getCardLinks(asInvalid({ uri: 'a', refs: null, aliases: { b: 1 } }))).toEqual(['a']);
  });
});

describe('getEventDateLinks', () => {
  const HOLIDAY = HOLIDAYS[0];
  const HOLIDAY_FEED = getEventFeed(HOLIDAY, null)!;

  it('keeps a date page’s own links: none of them is the feed’s', () => {
    expect(getEventDateLinks([MEETUP_DATE.uri, ...MEETUP_DATE.aliases], FEED, MEETUP_DATE)).toEqual([
      MEETUP_DATE.uri,
      ...MEETUP_DATE.aliases,
    ]);
  });

  it('leaves the feed’s links out of a feed’s date that has a page link of its own', () => {
    const [nov25] = MEETUP_DATES;
    // The row's links as its card's footer has them: its page link, the feed's link it was written by
    expect(getEventDateLinks([nov25.uri, ...nov25.refs], FEED, nov25)).toEqual([nov25.uri]);
  });

  it('keeps the link acted on where it is the event’s own file, and leaves out others of a calendar’s form', () => {
    const [nov25] = MEETUP_DATES;
    const page = { ...nov25, occurrence: undefined, refs: [] };
    const file = 'https://cal.example/date.ics';
    const ical = 'https://other.example/events/ical/';

    expect(getEventDateLinks([file, page.uri, ical], FEED, page)).toEqual([file, page.uri]);
    expect(getEventDateLinks([page.uri, ical], FEED, null, true)).toEqual([page.uri]);
  });

  it('keeps a date link that differs from the feed’s only by a reserved escape: `%2F` is not `/`', () => {
    const feed = { id: 'f', uri: 'https://cal.example/a%2Fb' };
    const row = {
      ...HOLIDAY,
      uri: 'https://cal.example/a/b',
      refs: [feed.uri],
      occurrence: { ...HOLIDAY.occurrence!, feed_uri: feed.uri },
    };

    expect(getEventDateLinks(['https://cal.example/a/b', feed.uri], feed, row)).toEqual(['https://cal.example/a/b']);
    for (const escape of ['%3F', '%23', '%25', '%2f']) {
      const other = { id: 'f', uri: `https://cal.example/a${escape}b` };
      expect(getEventDateLinks([`https://cal.example/a${decodeURIComponent(escape)}b`], other)).toHaveLength(1);
    }
  });

  it('matches a link however an unreserved character or `@` is escaped, the escape’s case aside', () => {
    const feed = { id: 'f', uri: 'https://cal.example/%7Euser%40group/basic.ics' };

    expect(getEventDateLinks(['https://cal.example/~user@group/basic.ics'], feed)).toEqual([]);
    expect(getEventDateLinks(['https://cal.example/%7euser%40group/basic.ics'], feed)).toEqual([]);
  });

  it('has no date link for a feed’s date whose link is the calendar’s, however it is spelled', () => {
    // Google writes the calendar's `@` as `%40` in the feed's link, not in the row's
    expect(HOLIDAY.uri).not.toBe(HOLIDAY_FEED.uri);
    expect(getEventDateLinks([HOLIDAY.uri, ...HOLIDAY.refs], HOLIDAY_FEED, HOLIDAY)).toEqual([]);
  });
});

describe('getGroupPage', () => {
  it('is the group’s member that is a page, not a feed’s date', () => {
    expect(getGroupPage(MEETUP_MEMBERS)?.id).toBe(MEETUP_DATE.id);
  });

  it('is none for a group of feed’s dates only, and for no group read', () => {
    expect(getGroupPage(MEETUP_MEMBERS.filter((member) => member.occurrence))).toBeNull();
    expect(getGroupPage(undefined)).toBeNull();
  });
});

describe('splitFeedDates', () => {
  it('lists the feed’s other dates of the same name, this date left out by its number link', () => {
    const { sameName, others } = splitFeedDates(MEETUP_DATE, MEETUP_DATES);

    expect(sameName).toHaveLength(9);
    expect(sameName.map((card) => card.start)).not.toContain(MEETUP_DATE.start);
    expect(sameName[0].start).toBe('2026-11-25T18:00:00Z');
    expect(others).toEqual([]);
  });

  it('leaves this date out by its token link and by its group too', () => {
    const [, dec9] = MEETUP_DATES;
    const byToken = { ...dec9, uri: MEETUP_DATE.uri, group: null };
    const byGroup = { ...dec9, uri: 'https://www.meetup.com/bitcoin-meetup-switzerland/events/other/' };

    expect(splitFeedDates(MEETUP_DATE, [byToken, byGroup]).sameName).toEqual([]);
  });

  it('leaves a feed’s date out of its own list (a search row is that date)', () => {
    const [nov25] = MEETUP_DATES;

    expect(splitFeedDates(nov25, MEETUP_DATES).sameName.map((card) => card.start)).not.toContain(nov25.start);
  });

  it('leaves only this date out of a feed whose dates share one link (a calendar’s, a repeating event’s)', () => {
    const [first, ...rest] = HOLIDAYS;
    const weekly = (start: string): TPinakesCard => ({
      ...first,
      start,
      occurrence: { ...first.occurrence!, uid: 'weekly@example', recurrence_id: start },
    });
    const dates = ['2026-11-17T18:00:00Z', '2026-11-24T18:00:00Z', '2026-12-01T18:00:00Z'].map(weekly);

    expect(splitFeedDates(first, HOLIDAYS)).toEqual({ sameName: [], others: rest });
    expect(splitFeedDates(dates[0], dates)).toEqual({ sameName: dates.slice(1), others: [] });
  });

  it('leaves only the date at the page’s moment out for a page whose link all dates of its repeating event carry', () => {
    const [nov17, nov24, dec1] = WEEKLY_STARTS.map(weeklyDate);

    expect(splitFeedDates(weeklyPage(WEEKLY_STARTS[1]), [nov17, nov24, dec1])).toEqual({
      sameName: [nov17, dec1],
      others: [],
    });
    // A page of no date in the list (an earlier one) leaves none out
    expect(splitFeedDates(weeklyPage('2026-11-10T18:00:00Z'), [nov17, nov24, dec1]).sameName).toEqual([
      nov17,
      nov24,
      dec1,
    ]);
  });

  it('puts the feed’s events of another name apart, names compared trimmed and case-folded', () => {
    const [nov25, , dec23, jan6] = MEETUP_DATES;
    const workshop = { ...dec23, name: 'Lightning workshop' };
    const shouting = { ...jan6, name: '  BITCOIN MEETUP ZÜRICH ' };

    const { sameName, others } = splitFeedDates(MEETUP_DATE, [nov25, workshop, shouting]);

    expect(sameName).toEqual([nov25, shouting]);
    expect(others).toEqual([workshop]);
  });
});

describe('toEventInstance', () => {
  it('keeps an occurrence as its own row: its name, dates and lifecycle, never its feed’s details', () => {
    const [holiday] = HOLIDAYS;
    const feed: TPinakesResourceDetail = {
      ...DETAILS,
      id: holiday.id,
      type: 'DataFeed',
      name: 'Holidays in Germany',
      start: null,
      end: null,
      tz: 'Europe/Berlin',
    };

    const instance = toEventInstance({ ...holiday, occurrence: { ...holiday.occurrence!, status: 'cancelled' } }, feed);

    expect(instance.name).toBe('National Day of Mourning');
    expect(instance.start).toBe('2026-11-15T00:00:00Z');
    expect(instance.event_status).toBe('cancelled');
    expect(instance.tz).toBeUndefined();
    // Midnight to midnight in UTC is what a timed event of a day can be too: nothing says all-day,
    // so nothing is made of it
    expect(instance).not.toHaveProperty('all_day');
    expect(instance.occurrence?.uid).toBe('20261115_4a5h1g1v51192choc0393644vc@google.com');
  });

  it('adds an event’s own details (time zone, venue, status) once they are read', () => {
    const summary: TPinakesCard = { ...CONCERT, id: DETAILS.id };

    const instance = toEventInstance(summary, DETAILS);

    expect(instance.tz).toBe('America/Chicago');
    expect(instance.venue?.name).toBe('Hilton Austin');
    expect(instance.event_status).toBe('scheduled');
    expect(instance.all_day).toBe(false);
  });

  it('takes the other links of the date from its details, never a calendar’s of the rows listed with it', () => {
    const [nov25, dec9] = MEETUP_DATES;
    const page = MEETUP_MEMBERS.find((card) => !card.occurrence)!;
    const written = 'https://www.meetup.com/feeds/organiser.ics';
    const listed = [nov25, dec9].map((row) => ({ ...row, refs: [written] }));
    const details = { ...MEETUP_DATE, aliases: [FEED.uri, ...MEETUP_DATE.aliases, written] };

    expect(toEventInstance(page, details, listed).aliases).toEqual([dec9.uri]);
    expect(toEventInstance(page, MEETUP_DATE).aliases).toEqual([dec9.uri]);
  });

  it('reads a calendar’s form in a link’s path alone', () => {
    const aliases = ['https://luma.com/a?back=/ical/', 'https://luma.com/a?file=x.ics', 'https://luma.com/a#/ical'];
    const calendars = ['https://luma.com/ical/a?b=1', 'https://luma.com/a.ics?b=1'];

    expect(toEventInstance(CONCERT, { ...DETAILS, id: CONCERT.id, aliases: [...aliases, ...calendars] })).toMatchObject(
      {
        aliases,
      },
    );
  });

  it('keeps the other spelling of an event that is a calendar file itself', () => {
    const uri = 'https://luma.com/376whqyw.ics';
    const spelling = 'webcal://luma.com/376whqyw.ics';
    const file = { ...CONCERT, uri };

    expect(toEventInstance(file, { ...DETAILS, id: CONCERT.id, aliases: [spelling] }).aliases).toEqual([spelling]);
    expect(toEventInstance(CONCERT, { ...DETAILS, id: CONCERT.id, aliases: [spelling] }).aliases).toEqual([]);
  });

  it.each([
    ['no list', {}],
    ['a list with one that is no text', [MEETUP_DATE.aliases[0], 5]],
    ['none', undefined],
  ])('takes no other links from details whose aliases are %s, and keeps the rest of them', (_name, aliases) => {
    const page = MEETUP_MEMBERS.find((card) => !card.occurrence)!;
    const details = { ...MEETUP_DATE, aliases: asOpaque<string[]>(aliases) };

    const instance = toEventInstance(page, details, MEETUP_DATES);

    expect(instance.aliases).toBeUndefined();
    expect(instance.tz).toBe('Europe/Zurich');
  });

  it('keeps the row as it is when the details read are another resource’s, or none', () => {
    expect(toEventInstance(CONCERT, DETAILS)).toEqual(CONCERT);
    expect(toEventInstance(CONCERT, null)).toEqual(CONCERT);
  });
});

describe('hasSameSummary', () => {
  const details: TPinakesResourceDetail = { ...DETAILS, ...CONCERT };

  it('holds for a read that says the row’s name, status, start, end and point, however the times are spelled', () => {
    expect(hasSameSummary(CONCERT, details)).toBe(true);
    expect(
      hasSameSummary(CONCERT, {
        ...details,
        start: '2026-11-16T20:00:00+01:00',
        end: '2026-11-16T23:00:00.000Z',
      }),
    ).toBe(true);
    expect(hasSameSummary(CONCERT, { ...details, point: { ...CONCERT.point! } })).toBe(true);
    // Neither says a time or a place: nothing differs
    const bare = { name: null, status: 'ok', start: null, end: undefined, point: null };
    expect(hasSameSummary(bare, { status: 'ok', start: undefined, end: null, point: undefined })).toBe(true);
  });

  it.each([
    ['another start', { start: '2026-11-17T19:00:00Z' }],
    ['another end', { end: '2026-11-17T01:00:00Z' }],
    ['no end', { end: null }],
    ['another point', { point: { lat: 47.3712, lon: 8.5363 } }],
    ['no point', { point: null }],
    ['another name', { name: 'CANCELLED: Annett Louisan @ Volkshaus' }],
    ['another read status', { status: 'missing' }],
  ])('does not hold for a read that says %s: it is of the event as it was', (_name, other) => {
    expect(hasSameSummary(CONCERT, { ...details, ...other })).toBe(false);
  });
});

describe('getEventLifecycleLabel', () => {
  it.each([
    ['cancelled', 'Cancelled'],
    ['postponed', 'Postponed'],
    ['rescheduled', 'Rescheduled'],
    ['moved_online', 'Moved online'],
    ['CANCELLED', 'Cancelled'],
  ])('says %s in words', (status, label) => {
    expect(getEventLifecycleLabel(status, lifecycleText)).toBe(label);
  });

  it('says nothing for an event going ahead as planned, or without a status', () => {
    expect(getEventLifecycleLabel('scheduled', lifecycleText)).toBeNull();
    expect(getEventLifecycleLabel(null, lifecycleText)).toBeNull();
    expect(getEventLifecycleLabel('  ', lifecycleText)).toBeNull();
  });

  it('says a status it does not know as the source wrote it', () => {
    expect(getEventLifecycleLabel('sold out', lifecycleText)).toBe('sold out');
  });

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])(
    'reads a status spelled as a built-in name (%s) as any other unknown one: text, never an object',
    (status) => {
      expect(getEventLifecycleLabel(status, lifecycleText)).toBe(status);
      expect(getEventLifecycleLabel(status, lifecycleText, (value) => `Event status: ${value}`)).toBe(
        `Event status: ${status}`,
      );
    },
  );
});

describe('getEventDayKey', () => {
  it('is the day in the event’s own time zone when it has one', () => {
    // 23:30 UTC on the 16th is half past midnight on the 17th in Zurich
    expect(getEventDayKey({ start: '2026-11-16T23:30:00Z', tz: 'Europe/Zurich' })).toBe('2026-11-17');
    expect(getEventDayKey({ start: '2026-11-16T23:30:00Z', tz: 'America/Chicago' })).toBe('2026-11-16');
  });

  it('is the UTC day without a time zone, for an all-day event, and for a zone it does not know', () => {
    expect(getEventDayKey({ start: '2026-11-16T23:30:00Z' })).toBe('2026-11-16');
    expect(getEventDayKey({ start: '2026-11-15T00:00:00Z', tz: 'America/Chicago', all_day: true })).toBe('2026-11-15');
    expect(getEventDayKey({ start: '2026-11-16T23:30:00Z', tz: 'Mars/Olympus' })).toBe('2026-11-16');
  });

  it('is nothing without a start that is a time', () => {
    expect(getEventDayKey({ start: null })).toBeNull();
    expect(getEventDayKey({ start: 'soon' })).toBeNull();
  });
});

describe('groupEventsByDay', () => {
  it('groups the rows by day, days in order, each day’s rows in the order they came', () => {
    const groups = groupEventsByDay(ROWS.map((card) => toEventInstance(card, null)));

    expect(groups.map((group) => group.day)).toEqual([
      '2026-11-15',
      '2026-11-16',
      '2026-11-18',
      '2026-11-21',
      '2026-11-22',
      '2026-11-25',
    ]);
    expect(groups.flatMap((group) => group.items)).toHaveLength(ROWS.length);
  });

  it('puts two events of one day under it once, and one without a date last', () => {
    const at = (name: string, start: string | null, tz?: string) => ({ ...CONCERT, id: name, name, start, tz });
    const groups = groupEventsByDay([
      at('late', '2026-11-16T23:30:00Z', 'Europe/Zurich'),
      at('undated', null),
      at('early', '2026-11-17T08:00:00Z', 'Europe/Zurich'),
      at('before', '2026-11-16T10:00:00Z', 'Europe/Zurich'),
    ]);

    expect(groups.map((group) => [group.day, group.items.map((item) => item.name)])).toEqual([
      ['2026-11-16', ['before']],
      ['2026-11-17', ['late', 'early']],
      [null, ['undated']],
    ]);
  });
});

describe('getSeriesWindowStart', () => {
  it('is the start of the hour, so a series’ cards share a read for an hour', () => {
    expect(getSeriesWindowStart(new Date('2026-11-14T06:59:59.900Z'))).toBe('2026-11-14T06:00:00Z');
  });
});

describe('getSeriesWindowEnd', () => {
  it('is an hour after the window’s start', () => {
    expect(new Date(getSeriesWindowEnd('2026-11-14T06:00:00Z')).toISOString()).toBe('2026-11-14T07:00:00.000Z');
  });
});

describe('hasEventStarted', () => {
  const now = new Date('2026-11-14T06:04:00Z').getTime();

  it('tells a date that started by its start, else its end', () => {
    expect(hasEventStarted({ start: '2026-11-14T06:02:00Z', end: '2026-11-14T09:00:00Z' }, now)).toBe(true);
    expect(hasEventStarted({ start: '2026-11-14T06:05:00Z', end: null }, now)).toBe(false);
    expect(hasEventStarted({ start: null, end: '2026-11-14T06:00:00Z' }, now)).toBe(true);
    expect(hasEventStarted({ start: null, end: null }, now)).toBe(false);
  });
});

describe('getOccurrencesWindowStart', () => {
  it('is now as RFC 3339 in UTC, to the minute: the spelling the occurrences route reads', () => {
    expect(getOccurrencesWindowStart(new Date('2026-11-13T17:05:42.123Z'))).toBe('2026-11-13T17:05:00Z');
  });
});
