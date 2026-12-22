import { describe, expect, it } from 'vitest';
import type { TPinakesCard, TPinakesCardView } from '@/services/pinakes/pinakes.types';
import { englishTranslations } from '@/test-utils/english-messages';
import { getEventLifecycleLabel, getResourceSearchRow } from './resource.events';

const lifecycleText = englishTranslations('EventLifecycle');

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
