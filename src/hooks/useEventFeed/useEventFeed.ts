'use client';

import { isPinakesConfigured } from '@/config/pinakes';
import { PinakesController } from '@/controllers/pinakes/pinakes';
import { usePinakesQuery } from '@/hooks/usePinakesQuery/usePinakesQuery';
import { getEventFeed, type TEventFeed } from '@/pipes/resource/resource.events';
import type { TPinakesCard, TPinakesGroupDetail } from '@/services/pinakes/pinakes.types';

export interface UseEventFeedResult {
  /** The feed the date is part of; `null` while read, and for an event that is part of none. */
  feed: TEventFeed | null;
  /** The card's group is being read to find it. */
  isLoading: boolean;
  /**
   * The card is in a group that is not read (yet, any more, or it failed), or was read before this card or another
   * member joined it: it may be part of a feed not known here, so any of its other links may be that feed's.
   */
  isUnknown: boolean;
}

/**
 * The calendar feed an event's date is part of (`getEventFeed`): a feed's own date names it; a date
 * page's group has the feed's date of it as a member. The group is the one another reader already
 * read (`getCachedGroup`: the resource page, a card's footer), unless it is older than the card, else the group read
 * (`fetchGroup`, cached for every card of the group). An event outside a group, or a feed's own date,
 * asks nothing; a feed's date with other links (`aliases`) asks for its group too, as they may be another
 * calendar's. Disabled, it knows no feed, so nothing is read for it.
 *
 * @param card - The event's card
 * @param options.enabled - `false` asks nothing yet (a card not on screen yet)
 */
export function useEventFeed(
  card:
    | (Pick<TPinakesCard, 'id' | 'group' | 'occurrence'> &
        Partial<Pick<TPinakesCard, 'refs'>> & { aliases?: readonly string[] | null })
    | null
    | undefined,
  { enabled = true }: { enabled?: boolean } = {},
): UseEventFeedResult {
  const ownFeed = enabled && card?.occurrence ? getEventFeed(card, null) : null;
  const size = card?.group?.size ?? 0;
  const asksGroup = size > 1 && (!card?.occurrence || Boolean(card.aliases?.length));
  const groupId = asksGroup ? (card?.group?.id ?? null) : null;
  const isWhole = ({ members }: Pick<TPinakesGroupDetail, 'members'>) =>
    members.length >= size && members.some(({ id }) => id === card?.id);
  const { data: group, isLoading } = usePinakesQuery({
    key: groupId ?? '',
    fetchFn: async () => {
      const cached = PinakesController.getCachedGroup({ id: groupId! });
      if (cached && isWhole(cached)) return cached;
      return PinakesController.fetchGroup({ id: groupId! }).catch((error: unknown) => {
        // The older group still names the feed (`isUnknown` stays)
        if (cached) return cached;
        throw error;
      });
    },
    enabled: enabled && Boolean(groupId) && isPinakesConfigured(),
  });
  return {
    feed: card && group ? getEventFeed(card, group.members) : ownFeed,
    isLoading: !ownFeed && isLoading,
    isUnknown: groupId !== null && !(group && isWhole(group)),
  };
}
