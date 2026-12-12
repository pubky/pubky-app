'use client';

import { useEffect, useState } from 'react';

/** Relative times on screen are minutes coarse: half a minute keeps them true without re-rendering for nothing. */
const TICK_MS = 30 * 1000;

/** The wall clock for relative times: read again whenever `key` changes, and every half minute. */
export function useNow(key: unknown): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [key]);
  return now;
}
