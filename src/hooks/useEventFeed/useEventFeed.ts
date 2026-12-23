'use client';

import { useEffect, useState } from 'react';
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
   * The links any answer named as a calendar's, on this card or one of the same event shown before, also where a later
   * answer names them no more: none is the date's own. Only to be left out; the feed a tag may be written on is `feed`.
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
 */
export function useEventFeed(
  card:
    | (Pick<TPinakesCardView, 'id' | 'group' | 'other_groups' | 'occurrence' | 'calendar_links'> &
        Partial<Pick<TPinakesCard, 'refs'>> & { aliases?: readonly string[] | null })
    | null
    | undefined,
  { enabled = true }: { enabled?: boolean } = {},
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

  // A calendar once named stays one: a later answer without it does not make its link the date's. Kept for every card
  // of the event, as one mounted later (another view) reads the same kept answers.
  const [known, setKnown] = useState(() => ({ member, links: PinakesController.getKeptCalendarLinks({ id: member }) }));
  const knownLinks = known.member === member ? known.links : PinakesController.getKeptCalendarLinks({ id: member });
  const members = data?.flatMap(({ group }) => group?.members ?? []) ?? [];
  const calendarLinks = [...new Set([...knownLinks, ...(card?.calendar_links ?? []), ...getCalendarLinks(members)])];
  if (known.member !== member || calendarLinks.length > knownLinks.length) setKnown({ member, links: calendarLinks });
  useEffect(() => {
    if (known.member && known.links.length > 0) {
      PinakesController.keepCalendarLinks({ id: known.member, links: known.links });
    }
  }, [known]);
  // And for the group's other pages of the event, which may be shown only once the group has lost the calendar
  useEffect(() => {
    for (const { group } of data ?? []) {
      const links = getCalendarLinks(group?.members ?? []);
      if (links.length === 0) continue;
      for (const page of group?.members.filter(({ occurrence }) => !occurrence) ?? []) {
        PinakesController.keepCalendarLinks({ id: page.id, links });
      }
    }
  }, [data]);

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
