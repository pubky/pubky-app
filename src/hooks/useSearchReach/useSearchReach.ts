'use client';

import { servableReach, useReachGates } from '@/hooks/useReachGates/useReachGates';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { useAuthStore } from '@/stores/auth/auth.store';
import { REACH } from '@/stores/home/home.types';
import { useSearchStore } from '@/stores/search/search.store';
import type { SearchReach } from '@/stores/search/search.types';
import { getSearchNexusReach } from '@/stores/search/search.utils';

/** One Search selection for filters, result streams and the empty-state action. */
export function useSearchReach() {
  const storedReach = useSearchStore((state) => state.reach);
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);
  const { requireAuth } = useRequireAuth();
  const gates = useReachGates();
  // A reach the device's setting cannot serve reads as All, as its filter shows
  const reach = currentUserPubky ? servableReach(storedReach, gates) : REACH.ALL;

  const setReach = (nextReach: SearchReach) => {
    const apply = () => {
      if (useSearchStore.getState().reach === nextReach) return;
      useSearchStore.getState().setReach(nextReach);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    if (nextReach === REACH.ALL) apply();
    else requireAuth(apply);
  };

  return { reach, nexusReach: getSearchNexusReach(reach), currentUserPubky, setReach };
}
