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

/** The status with the lists beside it, read again only when the status changes. */
export interface PageIndex {
  status: IndexerStatus | null;
  /** Who the last sync could not read, as the reading tab reports them. */
  missing: MissingUser[];
  /** The names their stored profiles give, for those this device holds one of. */
  names: ReadonlyMap<string, string>;
  /** What this tab's own crawls learned of each homeserver. */
  homeservers: HomeserverFacts[];
}

const NO_INDEX: PageIndex = { status: null, missing: [], names: new Map(), homeservers: [] };

function namesOf(missing: readonly MissingUser[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const { user } of missing) {
    const name = IndexerController.getLocalIndexName(user);
    if (name !== null) names.set(user, name);
  }
  return names;
}
let lastPage: PageIndex = NO_INDEX;

// The lists change only with a status: one snapshot object per status keeps the store's snapshot stable.
function pageSnapshot(): PageIndex {
  const status = IndexerController.getLocalIndexStatus();
  if (status === lastPage.status) return lastPage;
  if (status === null) {
    lastPage = NO_INDEX;
    return lastPage;
  }
  const missing = IndexerController.getLocalIndexMissing();
  lastPage = { status, missing, names: namesOf(missing), homeservers: IndexerController.getLocalIndexHomeservers() };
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
