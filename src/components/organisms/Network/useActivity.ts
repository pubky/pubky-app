'use client';

import { useMemo, useSyncExternalStore } from 'react';
import type { Activity } from '@synonymdev/pubky-indexer';
import { IndexerController } from '@/controllers/indexer/indexer';
import { anyActivity, lastSeconds } from './network.activity';

/** The graph moves one step per second, the same as the samples. */
const TICK_MS = 1000;

// One reader for every graph on screen: one timer and one read of the index per second, however many are mounted.
let current: Activity | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

/** A window that was idle and stays idle keeps its object, so an idle graph renders nothing new. */
const stillIdle = (before: Activity, next: Activity) =>
  !anyActivity(before.samples) &&
  !anyActivity(next.samples) &&
  before.from === next.from &&
  before.totals.requests === next.totals.requests &&
  before.open === next.open;

function read() {
  if (document.visibilityState === 'hidden') return;
  const next = IndexerController.getLocalIndexActivity();
  if (next === current || (next !== null && current !== null && stillIdle(current, next))) return;
  current = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (timer === null) {
    read();
    timer = setInterval(read, TICK_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0 || timer === null) return;
    clearInterval(timer);
    timer = null;
  };
}

const snapshot = () => current;

/**
 * The reading tab's activity over the last `seconds`, read again every second while the page is visible; `null` while
 * this tab runs no index.
 */
export function useActivity(seconds: number): Activity | null {
  const activity = useSyncExternalStore(subscribe, snapshot, () => null);
  return useMemo(
    () => (activity === null ? null : { ...activity, samples: lastSeconds(activity, seconds) }),
    [activity, seconds],
  );
}
