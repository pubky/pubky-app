'use client';

import { useEffect, useState } from 'react';
import type { SocialStats } from '@synonymdev/pubky-indexer/social';
import { IndexerController } from '@/controllers/indexer/indexer';

/** Changes during a sync come every few hundred ms; counting once per this keeps the page calm and the crawl fast. */
const RECOUNT_AFTER_MS = 3000;

export interface NetworkStatsState {
  stats: SocialStats | null;
  /** What this site stores on the device, every database and cache together. */
  deviceBytes: number | null;
  /** How long the last count took. */
  countMs: number | null;
  counting: boolean;
  refresh: () => void;
}

/**
 * The local index's stats, counted when the page opens, on `refresh`, and a few seconds after the index changes while
 * the page is visible. The last count stays on screen while the next one runs.
 */
export function useNetworkStats(running: boolean): NetworkStatsState {
  const [result, setResult] = useState<Omit<NetworkStatsState, 'counting' | 'refresh'>>({
    stats: null,
    deviceBytes: null,
    countMs: null,
  });
  const [round, setRound] = useState(0);
  const [counted, setCounted] = useState(-1);

  useEffect(() => {
    if (!running) return;
    let current = true;
    const startedAt = performance.now();
    void Promise.all([IndexerController.getLocalIndexStats(), IndexerController.getDeviceStorageUsage()])
      .then(([stats, deviceBytes]) => {
        if (current) setResult({ stats, deviceBytes, countMs: performance.now() - startedAt });
      })
      .catch(() => undefined)
      .finally(() => {
        if (current) setCounted(round);
      });
    return () => {
      current = false;
    };
  }, [running, round]);

  useEffect(() => {
    if (!running) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let missed = false;
    const recount = () => {
      if (document.visibilityState !== 'visible') {
        missed = true;
        return;
      }
      timer ??= setTimeout(() => {
        timer = null;
        setRound((value) => value + 1);
      }, RECOUNT_AFTER_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState !== 'visible' || !missed) return;
      missed = false;
      recount();
    };
    const unsubscribe = IndexerController.subscribeLocalIndexChanges(recount);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
      if (timer !== null) clearTimeout(timer);
    };
  }, [running]);

  return { ...result, counting: running && counted !== round, refresh: () => setRound((value) => value + 1) };
}
