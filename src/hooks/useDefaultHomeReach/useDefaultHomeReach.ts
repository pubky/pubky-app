'use client';

import { useEffect } from 'react';
import { useProfileStats } from '@/hooks/useProfileStats/useProfileStats';
import { selectAccountUserPubky } from '@/stores/auth/auth.selectors';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useHomeStore } from '@/stores/home/home.store';
import { REACH } from '@/stores/home/home.types';

const DEFAULT_NETWORK_MIN_FOLLOWING = 3;

/**
 * Applies My network as Home's reach for a viewer who never chose one and follows enough people. Returns whether the
 * reach may still change that way: the counts are loading, or they qualify and this render's effect applies it. Home
 * reads no stream meanwhile, so it never loads All only to drop it a moment later.
 */
export function useDefaultHomeReach(): boolean {
  // A stored pubky without an account has no counts on Nexus (#2955).
  const currentUserPubky = useAuthStore(selectAccountUserPubky);
  const authHasHydrated = useAuthStore((state) => state.hasHydrated);
  const homeHasHydrated = useHomeStore((state) => state.hasHydrated);
  const reach = useHomeStore((state) => state.reach);
  const taggedAsActive = useHomeStore((state) => state.taggedAsActive);
  const hasUserSetReach = useHomeStore((state) => state.hasUserSetReach);
  const applyDefaultReach = useHomeStore((state) => state.applyDefaultReach);
  const canLoadCounts =
    authHasHydrated &&
    homeHasHydrated &&
    Boolean(currentUserPubky) &&
    !hasUserSetReach &&
    !taggedAsActive &&
    reach === REACH.ALL;
  const { stats, isLoading } = useProfileStats(currentUserPubky ?? '', { enabled: canLoadCounts });

  useEffect(() => {
    if (!canLoadCounts || isLoading || stats.following < DEFAULT_NETWORK_MIN_FOLLOWING) {
      return;
    }

    applyDefaultReach(REACH.NETWORK);
  }, [applyDefaultReach, canLoadCounts, isLoading, stats.following]);

  return canLoadCounts && (isLoading || stats.following >= DEFAULT_NETWORK_MIN_FOLLOWING);
}
