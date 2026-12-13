'use client';

import { createContext, type ReactNode, useContext, useState } from 'react';
import { isRecentlyIndexed } from '@/pipes/pinakes/pinakes.recheck';

/**
 * Whether the embeds below are in a post indexed in the last few minutes (`isRecentlyIndexed`): only
 * there is a link Pinakes does not know yet read again (`usePinakesCard`'s `recent`). `false` outside
 * a post (a resource list, a dialog's resource).
 */
const RecentPostContext = createContext(false);

/** Marks the embeds below as those of a post indexed at `indexedAt`, as of when they were first shown. */
export function RecentPostProvider({ indexedAt, children }: { indexedAt?: number; children: ReactNode }) {
  const [shownAt] = useState(Date.now);
  return (
    <RecentPostContext.Provider value={isRecentlyIndexed(indexedAt, shownAt)}>{children}</RecentPostContext.Provider>
  );
}

/** Whether the calling embed is in a post indexed in the last few minutes (see `RecentPostContext`). */
export function useIsRecentPost(): boolean {
  return useContext(RecentPostContext);
}
