'use client';

import { useState } from 'react';

/** Runs `work` while the button shows it runs: a click answers at once, and again when the work ends. */
export function usePending(): [boolean, (work: () => Promise<unknown>) => void] {
  const [pending, setPending] = useState(false);
  const run = (work: () => Promise<unknown>) => {
    setPending(true);
    void Promise.resolve(work()).finally(() => setPending(false));
  };
  return [pending, run];
}
