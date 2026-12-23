'use client';

import { useEffect, useState } from 'react';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { PUBCHI_HOMESERVER_DIRECTORY, PUBCHI_PRIVATE_DIRECTORY, sessionCovers } from '@/libs/pubchi/capabilities';
import { isPubchiEnabled } from '@/libs/pubchi/flags';
import { useAuthStore } from '@/stores/auth/auth.store';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';

/** Long enough that a normal connection answers first, so the text does not flash up and vanish. */
const SLOW_CHECK_MS = 1_000;

/**
 * Whether deleting the account leaves Pubchi data behind, because an ordinary sign-in cannot reach those folders.
 * `may-stay` means that the App does not know whether this account has a Pubchi. Checks again on every opening: it
 * can have been created on another device since the App loaded.
 */
export function usePubchiDataNotice(open: boolean): 'stays' | 'may-stay' | null {
  const owner = useAuthStore((state) => state.currentUserPubky);
  // The SDK builds a new array on every read, so it must not be selected from the store directly.
  const session = useAuthStore((state) => state.session);
  const hasPubchi = usePubchiStore((state) => Boolean(state.pubchi));
  const isLoaded = usePubchiStore((state) => state.ownerPubky === owner && state.pubchiLoaded);
  const [check, setCheck] = useState<'running' | 'slow' | 'done' | 'failed'>('running');

  const capabilities = session?.info?.capabilities ?? [];
  const isDeletedToo = [PUBCHI_HOMESERVER_DIRECTORY, PUBCHI_PRIVATE_DIRECTORY].every((path) =>
    sessionCovers(capabilities, path),
  );
  const enabled = isPubchiEnabled();
  // Without a session the App cannot tell what it may delete, and it cannot delete anything either.
  const needsCheck = open && enabled && owner !== null && session !== null && !isDeletedToo;

  useEffect(() => {
    if (!needsCheck) return;
    let active = true;
    const finish = (result: 'done' | 'failed') => {
      clearTimeout(timer);
      if (active) setCheck(result);
    };
    setCheck('running');
    const timer = setTimeout(() => setCheck('slow'), SLOW_CHECK_MS);
    PubchiController.fetchPubchi().then(
      () => finish('done'),
      () => finish('failed'),
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [needsCheck, owner]);

  if (isDeletedToo) return null;
  if (hasPubchi) return 'stays';
  return needsCheck && (!isLoaded || check === 'slow' || check === 'failed') ? 'may-stay' : null;
}
