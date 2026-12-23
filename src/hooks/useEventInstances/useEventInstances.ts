'use client';

import { useEffect, useRef, useState } from 'react';
import { PinakesController } from '@/controllers/pinakes/pinakes';
import {
  getCardLinks,
  getDateStatus,
  getResourceInstanceKey,
  isSameEventDate,
  type TEventInstance,
  toEventInstance,
  withDateStatus,
  withEarlierCalendars,
  withKnownCalendars,
  withoutCalendarLinks,
} from '@/pipes/resource/resource.events';
import type { TPinakesCardView } from '@/services/pinakes/pinakes.types';

/**
 * What a row says, whole. A row that comes again with the same id (`getResourceInstanceKey`) and
 * another start, place, name or status is another version of it: what was read for the earlier one
 * is not its own. Not what the row says of the date's status (`getDateStatus`): a later page of results may
 * bring that its calendar cancelled it, which is said at once, with nothing read again. Nor an event's groups, which
 * that page may bring too (`mergeResourceInstances`); a feed's date is read by its group, so there it counts.
 */
const getRowVersion = (card: TPinakesCardView) =>
  JSON.stringify({
    ...card,
    event_status: undefined,
    ...(!card.occurrence && { group: undefined, other_groups: undefined }),
  });

/**
 * The rows of an event search as events to list (`PinakesController.fetchEventInstances`): each
 * with the details read for it (time zone, venue, status), each calendar occurrence as its own
 * event. One per row, in the rows' order, shown once the details of every row before it are read,
 * so a list grouped by day never moves an event to another day after showing it. Rows that come
 * later (the next page) are read on their own, without a read in flight being thrown away; the
 * events already shown stay. What is read is kept for the row as it was read (`getRowVersion`),
 * and only while the list has that row: a row the search gives again with other contents, or a
 * list that comes again after another, is read again (through the cards' own cache) and shows only
 * the answer asked for it, whichever read answers last. When details cannot be read, the rows show
 * as the search gave them.
 *
 * Its own effect and state, not `usePinakesQuery`: one query has one key and one answer, and a key
 * of the whole list would read every row again with each next page, while a query per page cannot
 * be a hook call in a loop. The rows' details themselves do come through the shared cards cache
 * (`PinakesController.fetchEventInstances` → `fetchCardByUri`): only the merge of the pages is here.
 *
 * @param cards - The search's rows (`useResourceSearch` with `cards`)
 * @param calendars - The links of the calendars these rows are dates of (`useResourceSearch`): never among an
 *   event's other links, also when a calendar becomes known only after the event is read
 */
export function useEventInstances(
  cards: readonly TPinakesCardView[],
  calendars: readonly string[] = [],
): { instances: TEventInstance[]; isLoading: boolean } {
  // What is read, by the version of the row it was read for
  const [read, setRead] = useState<ReadonlyMap<string, TEventInstance>>(new Map());
  // The read each listed version is asked in (one object per read): each version once, however the
  // list grows meanwhile
  const asked = useRef(new Map<string, object>());
  const versions = cards.map(getRowVersion);
  const versionsText = JSON.stringify(versions);

  useEffect(() => {
    // A row the list no longer has is forgotten, with what was read for it and any read of it
    // still on its way: listed again, it is read again
    const listed = new Set(versions);
    const gone = [...asked.current.keys()].filter((version) => !listed.has(version));
    if (gone.length > 0) {
      for (const version of gone) asked.current.delete(version);
      setRead((prev) => new Map([...prev].filter(([version]) => listed.has(version))));
    }
    const pending = cards.filter((_, index) => !asked.current.has(versions[index]));
    if (pending.length === 0) return;
    const ask = {};
    for (const card of pending) asked.current.set(getRowVersion(card), ask);
    // An event is shown only once it is read: what names its calendars meanwhile is held for it here, as its other
    // links may come after those answers were dropped (another account)
    const named = PinakesController.holdCalendarLinks();
    const unfollow = named.subscribe(() => {});
    const withNamed = (event: TEventInstance) =>
      withEarlierCalendars(event, named.pick(event.occurrence ? undefined : event.id, getCardLinks(event)));
    // No cleanup: a next page leaves this read on its way. Its answer counts for the rows still
    // asked in it, and is shown only for the rows the list has now. The answer has one event per
    // row, in the rows' order; a row it has none for, or another row's, shows as the search gave it
    const keep = (instances: readonly TEventInstance[]) => {
      unfollow();
      const own = pending.flatMap((card, index) => {
        const version = getRowVersion(card);
        if (asked.current.get(version) !== ask) return [];
        const answer = instances.at(index);
        // The row's own event, or the page of a feed's date (`fetchEventInstances`), the same date
        const isOwn =
          answer !== undefined &&
          (getResourceInstanceKey(answer) === getResourceInstanceKey(card) || isSameEventDate(answer, card));
        return [[version, withNamed(isOwn ? answer : toEventInstance(card, null))] as const];
      });
      if (own.length > 0) setRead((prev) => new Map([...prev, ...own]));
    };
    PinakesController.fetchEventInstances({ cards: pending }).then(keep, () =>
      // The failure is reported by its factory; the rows show without details
      keep(pending.map((card) => toEventInstance(card, null))),
    );
    // `versionsText` spells the rows; what is read for them is kept, so a read never repeats
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versionsText]);

  const instances: TEventInstance[] = [];
  for (const [index, version] of versions.entries()) {
    const instance = read.get(version);
    // In order only: an event is not shown before the ones listed above it
    if (!instance) break;
    const { group, other_groups } = cards[index];
    const event = instance.occurrence ? instance : withKnownCalendars(instance, [{ group, other_groups, refs: [] }]);
    instances.push(withDateStatus(withoutCalendarLinks(event, calendars), getDateStatus(cards[index])));
  }
  return { instances, isLoading: instances.length < versions.length };
}
