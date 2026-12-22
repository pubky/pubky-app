import { describe, expect, it } from 'vitest';
import type { TPinakesCard } from '@/services/pinakes/pinakes.types';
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

    expect(getResourceSearchRow(row)).toEqual({ uri: row.uri, card: { ...row, refs: [], collections: 0 } });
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
