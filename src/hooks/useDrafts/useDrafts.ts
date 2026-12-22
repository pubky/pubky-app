'use client';

import { useLiveQuery } from 'dexie-react-hooks';
import { DraftController } from '@/controllers/draft/draft';
import type { Draft } from '@/pipes/draft/draft.types';

/** `undefined` until the first read settles. */
export function useDrafts(): Draft[] | undefined {
  return useLiveQuery(() => DraftController.getAll(), []);
}
