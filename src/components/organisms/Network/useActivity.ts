'use client';

import { useEffect, useState } from 'react';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { Activity } from '@/libs/indexer';
import { anyActivity, lastSeconds } from './network.activity';

/** The graph moves one step per second, the same as the samples. */
const TICK_MS = 1000;

/**
 * The reading tab's activity over the last `seconds`, read again every second while the page is visible; `null` while
 * this tab runs no index. A window with nothing in it is kept as it was, so an idle monitor renders nothing new.
 */
export function useActivity(seconds: number): Activity | null {
  const [activity, setActivity] = useState<Activity | null>(null);
  useEffect(() => {
    const read = () => {
      if (document.visibilityState === 'hidden') return;
      const next = IndexerController.getLocalIndexActivity();
      setActivity((current) => {
        if (next === null) return null;
        const window = { ...next, samples: lastSeconds(next, seconds) };
        const idle = current !== null && !anyActivity(current.samples) && !anyActivity(window.samples);
        return idle &&
          current.from === window.from &&
          current.totals.requests === window.totals.requests &&
          current.open === window.open
          ? current
          : window;
      });
    };
    read();
    const timer = setInterval(read, TICK_MS);
    return () => clearInterval(timer);
  }, [seconds]);
  return activity;
}
