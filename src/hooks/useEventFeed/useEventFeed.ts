'use client';

import { useState, useSyncExternalStore } from 'react';
import { isPinakesConfigured } from '@/config/pinakes';
import { PinakesController } from '@/controllers/pinakes/pinakes';
import { usePinakesQuery } from '@/hooks/usePinakesQuery/usePinakesQuery';
import {
  getCalendarLinks,
  getEventFeed,
  getKnownGroups,
  isWholeGroup,
  type TEventFeed,
} from '@/pipes/resource/resource.events';
import type { TPinakesCard, TPinakesCardView, TPinakesGroupDetail } from '@/services/pinakes/pinakes.types';

export interface UseEventFeedResult {
  /** The feed the date is part of; `null` while read, and for an event that is part of none. */
  feed: TEventFeed | null;
  /** The card's group is being read to find it. */
  isLoading: boolean;
  /**
   * A group the card is in is not read (yet, any more, or it failed), or has not what the card says of it
   * (`isWholeGroup`): it may be part of a feed not known here, so any of its other links may be that feed's.
   */
  isUnknown: boolean;
  /** Its groups are being read, for the first time or again: what is unknown may be known in a moment. */
  isReading: boolean;
  /**
   * Links named as a calendar's: by the card and its groups as read now, and of `links` those any answer so far named,
   * whichever card or list it was read for, also where a later one names them no more. One known here stays while the
   * card is shown, also once the answers are dropped (another account). None is the date's own. Only to be left out; the
   * feed a tag may be written on is `feed`.
   */
  calendarLinks: readonly string[];
}

/** A group as it was read, by the id asked for: `null` when it is gone, `undefined` when it could not be read. */
interface TGroupRead {
  id: string;
  group: TPinakesGroupDetail | null | undefined;
}

/**
 * The calendar feed an event's date is part of (`getEventFeed`): a feed's own date names it; a date
 * page's group has the feed's date of it as a member. The group is the shared group read (`fetchGroup`, cached for
 * every card of the group and the resource page), asked for again once where it was read before what the card says of
 * it (`isWholeGroup`), also when the card says more while it is shown. Where the answers about the card name two
 * groups (`other_groups`), both are read and the calendars of both are known; one that is gone, or has the card no
 * more, can no longer tell which of the card's other links are its calendar's, whatever the other group says. A group
 * that does not list the card names no feed of it: "All dates" would write on another event's calendar. An event
 * outside a group, or a feed's own date, asks nothing; a feed's date with other links (`aliases`) asks for its group
 * too, as they may be another calendar's. Disabled, it knows no feed, so nothing is read for it.
 *
 * @param card - The event's card
 * @param options.enabled - `false` asks nothing yet (a card not on screen yet)
 * @param options.links - The links the event is acted on by, to tell which are a calendar's by any answer so far
 */
export function useEventFeed(
  card:
    | (Pick<TPinakesCardView, 'id' | 'group' | 'other_groups' | 'occurrence' | 'calendar_links'> &
        Partial<Pick<TPinakesCard, 'refs'>> & { aliases?: readonly string[] | null })
    | null
    | undefined,
  { enabled = true, links = [] }: { enabled?: boolean; links?: readonly string[] } = {},
): UseEventFeedResult {
  const ownFeed = enabled && card?.occurrence ? getEventFeed(card, null) : null;
  const member = card?.id ?? '';
  const asksGroups = card && (!card.occurrence || Boolean(card.aliases?.length));
  const groups = asksGroups ? getKnownGroups(card).filter(({ size }) => size > 1) : [];
  // The key is what the card says of its groups: once it says more of them, they are looked at again
  const { data, isLoading } = usePinakesQuery<TGroupRead[]>({
    key: JSON.stringify([member, ...groups.map(({ id, size }) => [id, size])]),
    fetchFn: () =>
      Promise.all(
        groups.map(async ({ id, size }) => ({
          id,
          // The failure is reported by its factory; another group's answer stands
          group: await PinakesController.fetchGroup({ id, expects: { size, member } }).catch(() => undefined),
        })),
      ),
    enabled: enabled && groups.length > 0 && isPinakesConfigured(),
  });
  // While they are looked at again the feed found before stays, so a tag being typed keeps the link it is written on;
  // not one of a group the card names no more
  const [last, setLast] = useState<{ member: string; reads: TGroupRead[] } | null>(null);
  if (data && last?.reads !== data) setLast({ member, reads: data });
  const lastReads =
    enabled && last?.member === member ? last.reads.filter(({ id }) => groups.some((group) => group.id === id)) : [];
  const reads = data ?? (lastReads.length > 0 ? lastReads : null);

  // A calendar once named stays one: a later answer without it does not make its link the date's. By any answer so far,
  // also one read for another card, view or list, and as soon as it is read, also while this card is shown.
  const named = useSyncExternalStore(
    PinakesController.subscribeCalendarLinks,
    () => {
      if (!card || links.length === 0) return '[]';
      return JSON.stringify(
        PinakesController.getNamedCalendarLinks({ id: card.occurrence ? undefined : card.id, links }),
      );
    },
    () => '[]',
  );
  const members = data?.flatMap(({ group }) => group?.members ?? []) ?? [];
  // The card outlives the answers that named them (`clearAllQueryClients`, another account), its other links with it: what
  // is known here is kept with it, or those links would be taken for the date's own.
  // Every date of a calendar has the calendar's id, so the date tells the event shown.
  const event = JSON.stringify([member, card?.occurrence?.uid, card?.occurrence?.recurrence_id]);
  const [kept, setKept] = useState<{ event: string; links: readonly string[] }>({ event, links: [] });
  const before = kept.event === event ? kept.links : [];
  const calendarLinks = [
    ...new Set([
      ...before,
      ...(card?.calendar_links ?? []),
      ...getCalendarLinks(members),
      ...(JSON.parse(named) as string[]),
    ]),
  ];
  if (kept.event !== event || calendarLinks.length > before.length) setKept({ event, links: calendarLinks });

  const listing = reads?.filter(({ group }) => group?.members.some(({ id }) => id === member));
  return {
    feed:
      card && listing
        ? getEventFeed(
            card,
            listing.flatMap(({ group }) => group?.members ?? []),
          )
        : ownFeed,
    isLoading: !ownFeed && !reads && isLoading,
    isUnknown:
      groups.length > 0 &&
      !data?.every(({ group }, index) => group && isWholeGroup(group, { size: groups[index].size, member })),
    isReading: isLoading,
    calendarLinks,
  };
}
