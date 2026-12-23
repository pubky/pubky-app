'use client';

import { useState, useSyncExternalStore } from 'react';
import { PinakesController } from '@/controllers/pinakes/pinakes';

/**
 * The ones among an event's `links` that any answer named as a calendar's, whichever card or list it was read for: also
 * one named while this is shown, and also where a later answer names it no more. What was known stays for as long as the
 * same thing is `shown`, also once the shared answers are dropped (`clearAllQueryClients`, another account): the event
 * outlives them, and its other links may be read only after that.
 *
 * @param shown - What is shown: something else in its place knows only what is named then
 * @param id - The event's Pinakes resource ID, whose own dates do not count; none for a feed's date, or no card yet
 * @param links - The event's links, as far as they are known
 */
export function useNamedCalendarLinks(
  shown: string,
  id: string | undefined,
  links: readonly string[],
): readonly string[] {
  const [held, setHeld] = useState(() => ({ shown, calendars: PinakesController.holdCalendarLinks() }));
  const current = held.shown === shown ? held : { shown, calendars: PinakesController.holdCalendarLinks() };
  if (current !== held) setHeld(current);
  // As text: the same links are the same snapshot
  const named = useSyncExternalStore(
    current.calendars.subscribe,
    () => (links.length > 0 ? JSON.stringify(current.calendars.pick(id, links)) : '[]'),
    () => '[]',
  );
  return JSON.parse(named) as string[];
}
