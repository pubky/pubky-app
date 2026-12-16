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
