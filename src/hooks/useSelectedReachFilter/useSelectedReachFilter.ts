'use client';

import { TAGGED_AS_FILTER_KEY } from '@/config/feed';
import { isPinakesConfigured, isPinakesReachSetServed } from '@/config/pinakes';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { useHomeStore } from '@/stores/home/home.store';
import { type ReachFilterValue, type ReachType } from '@/stores/home/home.types';
import { REACH } from '@/stores/home/home.types';

/**
 * The reaches the external resource search has no counterpart for: Tagged as and Me, and My network
 * unless the configured Pinakes serves reach sets (`wot_2`). Without Pinakes, Nexus' resource stream
 * lists everyone's: All is the one reach.
 */
const RESOURCE_HIDDEN_REACHES: readonly ReachFilterValue[] = [TAGGED_AS_FILTER_KEY, REACH.ME];
const RESOURCE_HIDDEN_REACHES_WITHOUT_NETWORK: readonly ReachFilterValue[] = [
  REACH.NETWORK,
  ...RESOURCE_HIDDEN_REACHES,
];
const RESOURCE_HIDDEN_REACHES_WITHOUT_PINAKES: readonly ReachFilterValue[] = [
  REACH.FOLLOWING,
  REACH.FRIENDS,
  ...RESOURCE_HIDDEN_REACHES_WITHOUT_NETWORK,
];

/** The reaches Home's External resources are not searched in: not listed for them, and read as All. */
export function getResourceHiddenReaches(): readonly ReachFilterValue[] {
  if (isPinakesReachSetServed()) return RESOURCE_HIDDEN_REACHES;
  return isPinakesConfigured() ? RESOURCE_HIDDEN_REACHES_WITHOUT_NETWORK : RESOURCE_HIDDEN_REACHES_WITHOUT_PINAKES;
}

interface SelectedReachInput {
  reach: ReachType;
  taggedAsActive: boolean;
  profileTags: readonly string[];
  isAuthenticated: boolean;
  /** The reach Home's External resources are listed in: one they are not searched in is All. */
  resources?: boolean;
}

/** `useSelectedReachFilter` from a Home state, for a handler that reads the store after a change. */
export function resolveSelectedReachFilter({
  reach,
  taggedAsActive,
  profileTags,
  isAuthenticated,
  resources = false,
}: SelectedReachInput): ReachFilterValue {
  if (!isAuthenticated) return REACH.ALL;
  const selected = taggedAsActive && profileTags.length > 0 ? TAGGED_AS_FILTER_KEY : reach;
  return resources && getResourceHiddenReaches().includes(selected) ? REACH.ALL : selected;
}

/**
 * The reach filter value the home feed currently shows: the persisted reach,
 * with Tagged as counting as a selection while it has profile tags, and All
 * forced for signed-out visitors. Single source for every surface mirroring
 * the reach selection (sidebar filter highlight, feed navigation tab, the
 * External resources search).
 *
 * With `resources`, the reach Home's External resources are listed in: a reach
 * they are not searched in (`getResourceHiddenReaches`) is All. The store keeps
 * the selection, so the posts are in it again on the way back.
 */
export function useSelectedReachFilter({ resources = false }: { resources?: boolean } = {}): ReachFilterValue {
  const reach = useHomeStore((state) => state.reach);
  const taggedAsActive = useHomeStore((state) => state.taggedAsActive);
  const profileTags = useHomeStore((state) => state.profileTags);
  const { isAuthenticated } = useRequireAuth();

  return resolveSelectedReachFilter({ reach, taggedAsActive, profileTags, isAuthenticated, resources });
}
