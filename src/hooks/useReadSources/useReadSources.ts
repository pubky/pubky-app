'use client';

import { useSyncExternalStore } from 'react';
import { ReadSourceController } from '@/controllers/read-source/read-source';
import type { IndexerSource } from '@/libs/runtime-config/runtime-config.schema';
import { DEFAULT_READ_SOURCE_CHOICE, type ReadReason, type ReadSourceChoice } from '@/services/read-source/read-source';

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

/** Why reads come from where they do now, rendering again when that changes. */
export function useReadReason(): ReadReason {
  return useSyncExternalStore(
    ReadSourceController.subscribeReadSource,
    ReadSourceController.getReadReason,
    () => 'nexus',
  );
}

/** Whether the app waits for the user to say if it may read from this device while Nexus is unreachable. */
export function useFailoverOffered(): boolean {
  return useSyncExternalStore(
    ReadSourceController.subscribeReadSource,
    ReadSourceController.getFailoverOffered,
    () => false,
  );
}

/** Whether another writer keeps the account's local index, as its index last said in this tab. */
export function useLocalIndexKeptElsewhere(): boolean {
  return useSyncExternalStore(
    ReadSourceController.subscribeReadSource,
    ReadSourceController.getLocalIndexKeptElsewhere,
    () => false,
  );
}

/** The user's say in where reads come from, rendering again when it changes. */
export function useReadSourceChoice(): ReadSourceChoice {
  return useSyncExternalStore(
    ReadSourceController.subscribeReadSource,
    ReadSourceController.getReadSourceChoice,
    () => DEFAULT_READ_SOURCE_CHOICE,
  );
}
