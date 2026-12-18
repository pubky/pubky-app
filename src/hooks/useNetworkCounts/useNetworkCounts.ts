'use client';

import type { Membership } from '@synonymdev/pubky-indexer/social';
import { type Capability, useCapability } from '@/hooks/useCapability/useCapability';
import { useLocalUserFacts } from '@/hooks/useLocalIndexFacts/useLocalIndexFacts';
import { useAuthStore } from '@/stores/auth/auth.store';

/**
 * Which feature a person's followers, friends and tags received are: counted over the network for its members and the
 * account itself, not available for anyone outside it, whose followers this device never reads.
 */
export const networkCountsOf = (membership: Membership | null, own: boolean) =>
  own || membership === null || membership === 'member' ? 'counts' : 'outside.graph';

/** How a person's counts over the network fare here, as `useCapability` says; `null` while they are as with Nexus. */
export function useNetworkCounts(user: string): Capability | null {
  const facts = useLocalUserFacts(user === '' ? null : user);
  const own = useAuthStore((state) => state.currentUserPubky === user);
  return useCapability(networkCountsOf(facts?.membership ?? null, own));
}
