'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { HomeserverFacts, LogEntry, MissingUser } from '@/libs/indexer';
import type { IndexerStatus } from '@/services/indexer/indexer.types';

/** The status changes with every request of a crawl; the page follows it at most this often. */
const PAGE_STATUS_MS = 500;

/** Calls `listener` at most once per `PAGE_STATUS_MS` while `source` keeps telling of changes. */
function subscribeThrottled(listener: () => void, source: (notify: () => void) => () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const unsubscribe = source(() => {
    timer ??= setTimeout(() => {
      timer = null;
      listener();
    }, PAGE_STATUS_MS);
  });
  return () => {
    unsubscribe();
    if (timer !== null) clearTimeout(timer);
  };
}

const subscribePageStatus = (listener: () => void) =>
  subscribeThrottled(listener, (notify) => IndexerController.subscribeLocalIndexStatus(notify));

/** The status with this tab's lists in memory beside it, read again only when the status changes. */
export interface PageIndex {
  status: IndexerStatus | null;
  missing: MissingUser[];
  homeservers: HomeserverFacts[];
}

const NO_INDEX: PageIndex = { status: null, missing: [], homeservers: [] };
let lastPage: PageIndex = NO_INDEX;

// The lists change only with a status: one snapshot object per status keeps the store's snapshot stable.
function pageSnapshot(): PageIndex {
  const status = IndexerController.getLocalIndexStatus();
  if (status === lastPage.status) return lastPage;
  lastPage =
    status === null
      ? NO_INDEX
      : {
          status,
          missing: IndexerController.getLocalIndexMissing(),
          homeservers: IndexerController.getLocalIndexHomeservers(),
        };
  return lastPage;
}

/** The local index for a whole page, at most twice a second; its status is `null` while this tab runs none. */
export function usePageIndex(): PageIndex {
  return useSyncExternalStore(subscribePageStatus, pageSnapshot, () => NO_INDEX);
}

/** This tab's index events, oldest first, following new ones as they come, a burst at once. */
export function useNetworkLog(): LogEntry[] {
  const [entries, setEntries] = useState<LogEntry[]>(() => IndexerController.getLocalIndexLog());
  useEffect(() => {
    setEntries(IndexerController.getLocalIndexLog());
    return subscribeThrottled(
      () => setEntries(IndexerController.getLocalIndexLog()),
      (listener) => IndexerController.subscribeLocalIndexLog(listener),
    );
  }, []);
  return entries;
}
