'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { LogEntry } from '@/libs/indexer';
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

/** The local index's status for a whole page, at most twice a second; `null` while this tab runs none. */
export function usePageIndexStatus(): IndexerStatus | null {
  return useSyncExternalStore(
    subscribePageStatus,
    () => IndexerController.getLocalIndexStatus(),
    () => null,
  );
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
