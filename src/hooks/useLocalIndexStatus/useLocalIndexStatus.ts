'use client';

import { useSyncExternalStore } from 'react';
import type { MissingReason, RuntimeStatus } from '@synonymdev/pubky-indexer';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { IndexerStatus } from '@/services/indexer/indexer.types';

/**
 * What `select` picks from the local index's status, `null` passed while this tab runs no index. The component renders
 * again only when the picked value changes, so pick a primitive where the status's counters do not matter.
 */
export function useLocalIndexStatus<T>(select: (status: IndexerStatus | null) => T): T {
  return useSyncExternalStore(
    IndexerController.subscribeLocalIndexStatus,
    () => select(IndexerController.getLocalIndexStatus()),
    // The server runs no index.
    () => select(null),
  );
}

/** Whether the signed-in account's index is still on its first sync, so its feeds may still be filling in. */
export const selectFirstSyncPending = (status: RuntimeStatus | null): boolean =>
  status !== null && status.seed !== null && status.firstSyncPending;

/** Why the last sync could not read the account's own data, `null` when it did or no index runs. */
export const selectSeedMissing = (status: RuntimeStatus | null): MissingReason | null =>
  status?.seedMissing?.reason ?? null;
