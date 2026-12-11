'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AuthController } from '@/controllers/auth/auth';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import { toast } from '@/molecules/Toaster/toast';
import { useAuthStore } from '@/stores/auth/auth.store';
import type { AuthState } from '@/stores/auth/auth.types';
import type { UseRequireAuthOptions, UseRequireAuthResult } from './useRequireAuth.types';

/**
 * What an owner's waits hang on: it ends when the owner unmounts, closes or changes route. Its signal is made only
 * when an action waits, as aborting one costs and a feed drops cards with several owners each.
 */
class OwnerScope {
  ended = false;
  private controller: AbortController | null = null;

  signal(): AbortSignal {
    this.controller ??= new AbortController();
    if (this.ended) this.controller.abort();
    return this.controller.signal;
  }

  end() {
    this.ended = true;
    this.controller?.abort();
  }
}

const canActAsAccount = (state: AuthState): boolean =>
  !state.isLoggingOut && state.currentUserPubky !== null && state.session !== null && state.restoreStatus === 'ready';

/** Whether this account has a ready session. */
export function useIsAuthenticated(): boolean {
  return useAuthStore(canActAsAccount);
}

/**
 * Synchronous UI guards preserve browser activation; mutations await waitForAuth before changing data. Both read the
 * session when called, so a restore ending does not render every post card again.
 */
export function useRequireAuth(active = true, options?: UseRequireAuthOptions): UseRequireAuthResult {
  const ui = useAsyncTranslations('useRequireAuth');
  const outlivesOwner = options?.outlivesOwner ?? false;
  const account = useAuthStore((state) => state.currentUserPubky);
  const generation = useAuthStore((state) => state.generation);
  const pathname = usePathname();
  const scope = useRef<OwnerScope>(null);
  const waiting = useRef(new Set<string>());
  const [waitingCount, setWaitingCount] = useState(0);

  useEffect(() => {
    const current = new OwnerScope();
    scope.current = current;
    if (!active) current.end();
    return () => current.end();
  }, [pathname, active]);

  const requireAuth = <T,>(action: () => T): T | undefined => {
    const state = useAuthStore.getState();
    if (canActAsAccount(state)) return action();
    if (
      state.hasHydrated === false ||
      state.isLoggingOut ||
      state.restoreStatus === 'restoring' ||
      // The migration gate owns the screen; never open sign-in over it
      state.restoreStatus === 'social-migration' ||
      (state.sessionReference && state.restoreStatus === 'idle')
    )
      return undefined;
    if (state.restoreStatus === 'temporary-error') {
      toast({ variant: 'error', description: ui('couldNotRestoreYourSessionPleaseTryAgain') });
    } else state.setShowSignInDialog(true);
    return undefined;
  };

  const waitForAuth = async (actionKey = 'default'): Promise<boolean> => {
    // The owner scope ends for good once this component unmounts
    const owner = outlivesOwner ? new OwnerScope() : scope.current;
    if (!active || owner === null || owner.ended || waiting.current.has(actionKey)) return false;
    waiting.current.add(actionKey);
    setWaitingCount((count) => count + 1);
    const initial = useAuthStore.getState();
    try {
      if (initial.currentUserPubky !== account || initial.generation !== generation) return false;
      const result = await (canActAsAccount(initial) ? 'ready' : AuthController.waitForSession(owner.signal()));
      const state = useAuthStore.getState();
      if (
        owner.ended ||
        state.generation !== initial.generation ||
        state.currentUserPubky !== initial.currentUserPubky ||
        state.isLoggingOut
      )
        return false;
      if (result === 'ready') return canActAsAccount(state);
      if (result === 'sign-in') state.setShowSignInDialog(true);
      else if (result === 'unavailable')
        toast({ variant: 'error', description: ui('couldNotRestoreYourSessionPleaseTryAgain') });
      return false;
    } finally {
      waiting.current.delete(actionKey);
      setWaitingCount((count) => count - 1);
    }
  };

  return { requireAuth, waitForAuth, isWaiting: waitingCount > 0 };
}
