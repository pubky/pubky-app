'use client';

import { TAGGED_AS_FILTER_KEY } from '@/config/feed';
import { servableReach, useReachGates } from '@/hooks/useReachGates/useReachGates';
import { useIsAuthenticated } from '@/hooks/useRequireAuth/useRequireAuth';
import { useHomeStore } from '@/stores/home/home.store';
import { type ReachFilterValue } from '@/stores/home/home.types';
import { REACH } from '@/stores/home/home.types';

/**
 * The reach filter value the home feed currently shows: the persisted reach,
 * with Tagged as counting as a selection while it has profile tags, and All
 * forced for signed-out visitors. Single source for every surface mirroring
 * the reach selection (sidebar filter highlight, feed navigation tab). A reach the device's setting cannot serve
 * shows as All.
 */
export function useSelectedReachFilter(): ReachFilterValue {
  const reach = useHomeStore((state) => state.reach);
  const taggedAsActive = useHomeStore((state) => state.taggedAsActive);
  const profileTags = useHomeStore((state) => state.profileTags);
  const isAuthenticated = useIsAuthenticated();
  const gates = useReachGates();

  if (!isAuthenticated) return REACH.ALL;
  return servableReach(taggedAsActive && profileTags.length > 0 ? TAGGED_AS_FILTER_KEY : reach, gates);
}
