import { z } from 'zod';
import type { TPinakesCardView } from '@/services/pinakes/pinakes.types';
import { getResourceSearchRow, isResourceSearchCard } from './resource.events';

const textOrNone = z.string().nullish().catch(undefined);

/**
 * The resource read's own fields (`TPinakesResourceDetail`) an event's row shows besides those a search row
 * keeps (`getResourceSearchRow`): none is part of the card, so a malformed one, or a malformed part of one,
 * is left out.
 */
const eventDetails = z.object({
  venue: z.object({ id: textOrNone, name: textOrNone }).nullish().catch(undefined),
  address: z
    .object({
      street: textOrNone,
      house_number: textOrNone,
      postcode: textOrNone,
      city: textOrNone,
      country_code: textOrNone,
    })
    .nullish()
    .catch(undefined),
  organizer: z.object({ name: textOrNone, url: textOrNone }).nullish().catch(undefined),
  attendance: textOrNone,
  event_status: textOrNone,
  category: textOrNone,
  facts: z.record(z.string(), textOrNone).nullish().catch(undefined),
});

/** The card's fields an event is still the same event without. */
const OPTIONAL_FIELDS = [
  'type',
  'name',
  'description',
  'image',
  'site',
  'point',
  'end',
  'attribution',
  'group',
  'embed',
  'post',
  'labels',
  'collections',
] as const;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/**
 * A search row's card as a list of events or a map of places reads it: only the fields the app knows, each as
 * specified, with the row's own links and, for a calendar's date, its instance. `null` for a row that is no
 * such card (`isResourceSearchCard`).
 */
export function readResourceSearchCard(card: unknown): TPinakesCardView | null {
  if (!isResourceSearchCard(card)) return null;
  // Read as no calendar's date: the row of one leaves out the calendar's links and count, which its card keeps
  const { card: read } = getResourceSearchRow({ ...card, occurrence: null });
  if (!read) return null;
  return { ...read, ...eventDetails.parse(card), occurrence: card.occurrence } as TPinakesCardView;
}

/**
 * An event's card from any other read (a calendar's own dates, a group's member, the event's own read), as
 * `readResourceSearchCard` gives it, but also without each optional value that is not as specified, a date's
 * lifecycle too: the event stays. `null` for one without what it needs (its id, links, start, instance).
 */
export function readEventCard(card: unknown): TPinakesCardView | null {
  const read = readResourceSearchCard(card);
  if (read || !isRecord(card)) return read;
  const { occurrence } = card;
  const bare = {
    ...card,
    ...Object.fromEntries(OPTIONAL_FIELDS.map((field) => [field, undefined])),
    occurrence:
      isRecord(occurrence) && typeof occurrence.status !== 'string' ? { ...occurrence, status: null } : occurrence,
  };
  const kept = OPTIONAL_FIELDS.filter((field) => isResourceSearchCard({ ...bare, [field]: card[field] }));
  return readResourceSearchCard({ ...bare, ...Object.fromEntries(kept.map((field) => [field, card[field]])) });
}
