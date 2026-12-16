'use client';

import { useSyncExternalStore } from 'react';
import { ReadSourceController } from '@/controllers/read-source/read-source';
import type { IndexerSource } from '@/libs/runtime-config/runtime-config.schema';

/** The sources reads are asked of now, in order, rendering again when they change. */
export function useReadSources(): readonly IndexerSource[] {
  return useSyncExternalStore(
    ReadSourceController.subscribeReadSource,
    ReadSourceController.getReadSources,
    ReadSourceController.getReadSources,
  );
}

/** Whether the local index answers reads now, alone or before Nexus. */
export const useReadsLocalIndex = (): boolean => useReadSources().includes('local');

/**
 * How many times the reads moved to other sources, once the cache let go of what the earlier ones answered: a surface
 * keyed on it mounts again and reads everything it shows from the current sources.
 */
export function useReadSourceGeneration(): number {
  return useSyncExternalStore(
    ReadSourceController.subscribeReadSource,
    ReadSourceController.getReadSourceGeneration,
    () => 0,
  );
}
