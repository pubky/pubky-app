'use client';

import { useState } from 'react';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { LocalIndexSettings } from '@/services/indexer/indexer.settings';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { changeLine, type ControlChange } from './network.controls';

/**
 * A setting changed from a control, and the line saying what the index does about it until a sync after it ends.
 * Each control keeps its own, so the line shows under the control that made the change.
 */
export function useControlChange(
  status: IndexerStatus,
  settings: LocalIndexSettings | null,
): [line: string | null, update: (patch: Partial<LocalIndexSettings>) => void] {
  const [change, setChange] = useState<ControlChange | null>(null);
  const update = (patch: Partial<LocalIndexSettings>) => {
    if (settings !== null) setChange({ syncedAt: status.lastSyncAt, from: settings, to: { ...settings, ...patch } });
    IndexerController.updateLocalIndexSettings(patch);
  };
  return [changeLine(change, status), update];
}
