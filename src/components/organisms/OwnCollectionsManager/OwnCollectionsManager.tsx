'use client';

import { useAuthoredCollections } from '@/hooks/useAuthoredCollections/useAuthoredCollections';
import { useAuthStatus } from '@/hooks/useAuthStatus/useAuthStatus';

/**
 * OwnCollectionsManager
 *
 * No-UI organism that keeps the signed-in user's collections cached for the session. Every card's saved icon reads
 * them (`useIsInOwnCollection`) and none fetches, so a device that never cached them learns them here, once, and the
 * save picker opens on a list that is already read.
 */
export function OwnCollectionsManager() {
  useAuthoredCollections(useAuthStatus().isFullyAuthenticated);
  return null;
}
