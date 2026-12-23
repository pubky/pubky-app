import { describe, expect, it } from 'vitest';
import eventFixture from '@/services/pinakes/fixtures/by-uri.event.json';
import meetupDateFixture from '@/services/pinakes/fixtures/by-uri.meetup-date.json';
import meetupGroupFixture from '@/services/pinakes/fixtures/group.meetup-date.json';
import holidaysFixture from '@/services/pinakes/fixtures/occurrences.holidays.json';
import meetupDatesFixture from '@/services/pinakes/fixtures/occurrences.meetup.json';
import eventsFixture from '@/services/pinakes/fixtures/search.events.json';
import meetupSearchFixture from '@/services/pinakes/fixtures/search.meetup.json';
import nearbyFixture from '@/services/pinakes/fixtures/search.places-nearby.json';
import type { TPinakesCard, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { readEventCard, readResourceSearchCard } from './resource.cards';
import { getResourceInstanceKey } from './resource.events';

const ROWS: TPinakesCard[] = [
  ...eventsFixture.items,
  ...meetupSearchFixture.items,
  ...nearbyFixture.items,
  ...holidaysFixture.items,
  ...meetupDatesFixture.items,
  ...meetupGroupFixture.members,
];
const DETAILS: TPinakesResourceDetail[] = [eventFixture, meetupDateFixture];

describe.each([
  ['readResourceSearchCard', readResourceSearchCard],
  ['readEventCard', readEventCard],
] as const)('%s', (_name, read) => {
  it('keeps every row Pinakes sends as it is, but for what the app reads of none', () => {
    for (const row of ROWS) {
      const { maybe_same: _, ...known } = row as TPinakesCard & { maybe_same?: unknown };
      expect(read(row)).toEqual(known);
    }
  });

  it('tells a calendar’s dates apart as their rows do', () => {
    const dates = ROWS.filter((row) => row.occurrence);

    expect(dates.map((row) => getResourceInstanceKey(read(row)!))).toEqual(dates.map(getResourceInstanceKey));
  });

  it.each(DETAILS)('keeps an event’s own details (%#)', (details) => {
    const { tz, all_day, venue, address, organizer, attendance, event_status, category, facts, aliases } = details;
    const card = read(details);

    expect({
      tz: card?.tz,
      all_day: card?.all_day,
      venue: card?.venue,
      address: card?.address,
      organizer: card?.organizer,
      attendance: card?.attendance,
      event_status: card?.event_status,
      category: card?.category,
      facts: card?.facts,
      aliases: card?.aliases,
    }).toEqual({ tz, all_day, venue, address, organizer, attendance, event_status, category, facts, aliases });
  });

  it('leaves out only the malformed part of a detail', () => {
    const card = read({
      ...eventsFixture.items[0],
      address: { street: 5, city: 'Zurich' },
      facts: { performer: 5, genre: 'Pop' },
    });

    expect(card?.address).toEqual({ city: 'Zurich' });
    expect(card?.facts).toEqual({ genre: 'Pop' });
  });
});
