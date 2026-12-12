'use client';

import { useSyncExternalStore } from 'react';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { LocalIndexSettings } from '@/services/indexer/indexer.settings';

/** This device's settings of the local index, read again with each status change; `null` when none runs. */
export const useIndexSettings = (): LocalIndexSettings | null =>
  useSyncExternalStore(
    IndexerController.subscribeLocalIndexStatus,
    IndexerController.getLocalIndexSettings,
    () => null,
  );
