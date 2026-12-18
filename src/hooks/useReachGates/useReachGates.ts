'use client';

import { TAGGED_AS_FILTER_KEY } from '@/config/feed';
import { type Capability, useCapability } from '@/hooks/useCapability/useCapability';
import { REACH, type ReachFilterValue } from '@/stores/home/home.types';

/** The reaches the device's setting cannot serve, each with the capability that says why. */
export function useReachGates(): ReadonlyMap<ReachFilterValue, Capability> {
  const wot = useCapability('feed.wot');
  const taggedAs = useCapability('feed.tagged_as');
  const gates = new Map<ReachFilterValue, Capability>();
  if (wot?.class === 'unavailable') gates.set(REACH.NETWORK, wot);
  if (taggedAs?.class === 'unavailable') gates.set(TAGGED_AS_FILTER_KEY, taggedAs);
  return gates;
}

/**
 * The reach a feed shows: the chosen one, or All while the setting cannot serve it. The choice itself stays stored,
 * so it shows again once the setting covers it.
 */
export const servableReach = <T extends ReachFilterValue>(
  reach: T,
  gates: ReadonlyMap<ReachFilterValue, unknown>,
): T | typeof REACH.ALL => (gates.has(reach) ? REACH.ALL : reach);
