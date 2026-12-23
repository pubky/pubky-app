'use client';

import { useState } from 'react';
import { isPinakesConfigured } from '@/config/pinakes';
import { PinakesController } from '@/controllers/pinakes/pinakes';
import { usePinakesQuery } from '@/hooks/usePinakesQuery/usePinakesQuery';
import { getEventFeed, getKnownGroups, isWholeGroup, type TEventFeed } from '@/pipes/resource/resource.events';
import type { TPinakesCard, TPinakesCardView, TPinakesGroupDetail } from '@/services/pinakes/pinakes.types';

export interface UseEventFeedResult {
  /** The feed the date is part of; `null` while read, and for an event that is part of none. */
  feed: TEventFeed | null;
  /** The card's group is being read to find it. */
  isLoading: boolean;
  /**
   * A group the card is in is not read (yet, any more, or it failed), or was read before this card or another
   * member joined it: it may be part of a feed not known here, so any of its other links may be that feed's.
   */
  isUnknown: boolean;
}

/** A group as it was read: `null` when it is gone, `undefined` when it could not be read. */
type TGroupRead = TPinakesGroupDetail | null | undefined;

/**
 * The calendar feed an event's date is part of (`getEventFeed`): a feed's own date names it; a date
 * page's group has the feed's date of it as a member. The group is the shared group read (`fetchGroup`, cached for
 * every card of the group and the resource page), asked for again once where it was read before what the card says of
 * it (`isWholeGroup`), also when the card says more while it is shown. Where the answers about the card name two
 * groups (`other_groups`), both are read and the calendars of both are known. A group that does not list the card
 * names no feed of it: "All dates" would write on another event's calendar. An event outside a group, or a feed's own
 * date, asks nothing; a feed's date with other links (`aliases`) asks for its group too, as they may be another
 * calendar's. Disabled, it knows no feed, so nothing is read for it.
 *
 * @param card - The event's card
 * @param options.enabled - `false` asks nothing yet (a card not on screen yet)
 */
export function useEventFeed(
  card:
    | (Pick<TPinakesCardView, 'id' | 'group' | 'other_groups' | 'occurrence'> &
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
        groups.map(({ id, size }) =>
          // The failure is reported by its factory; another group's answer stands
          PinakesController.fetchGroup({ id, expects: { size, member } }).catch(() => undefined),
        ),
      ),
    enabled: enabled && groups.length > 0 && isPinakesConfigured(),
  });
  // While they are looked at again the feed found before stays, so a tag being typed keeps the link it is written on
  const [last, setLast] = useState<{ member: string; reads: TGroupRead[] } | null>(null);
  if (data && last?.reads !== data) setLast({ member, reads: data });
  const reads = data ?? (enabled && groups.length > 0 && last?.member === member ? last.reads : null);

  const isListed = (group: TGroupRead) => Boolean(group?.members.some(({ id }) => id === member));
  const isWhole = (group: TGroupRead, index: number) =>
    Boolean(group && isWholeGroup(group, { size: groups[index].size, member }));
  // Of two groups, one that is gone or no longer lists the card leaves nothing open, unless it names a calendar
  const isSettled = (group: TGroupRead, index: number) =>
    group === null ||
    isWhole(group, index) ||
    (group !== undefined && !isListed(group) && !group.members.some(({ occurrence }) => occurrence));
  return {
    feed:
      card && reads
        ? getEventFeed(
            card,
            reads.filter(isListed).flatMap((group) => group?.members ?? []),
          )
        : ownFeed,
    isLoading: !ownFeed && !reads && isLoading,
    isUnknown: groups.length > 0 && !(data && data.some(isWhole) && data.every(isSettled)),
  };
}
