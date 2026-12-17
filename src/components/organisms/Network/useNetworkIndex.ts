'use client';

import { useSyncExternalStore } from 'react';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { MissingUser } from '@/libs/indexer';
import type { Ties } from '@/libs/indexer/social';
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
}

const NO_INDEX: PageIndex = { status: null, missing: [], names: new Map() };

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
  lastPage = { status, missing, names: namesOf(missing) };
  return lastPage;
}

/** The local index for a whole page, at most twice a second; its status is `null` while this tab runs none. */
export function usePageIndex(): PageIndex {
  return useSyncExternalStore(subscribePageStatus, pageSnapshot, () => NO_INDEX);
}

/** Someone the last sync could not read, with what this device knows of them. */
export interface MissingPerson {
  missing: MissingUser;
  /** The name their profile gives, `null` when this device holds none. */
  name: string | null;
  /** What ties the account to them, `null` when the index cannot say. */
  ties: Ties | null;
}

/** The page index with each missing person's ties to the account. */
export interface MissingPage extends PageIndex {
  /** Everyone missing but the account itself, whose own data has its own state. */
  people: MissingPerson[];
}

const NO_MISSING: MissingPage = { ...NO_INDEX, people: [] };

let lastMissing: { page: PageIndex; value: MissingPage } = { page: NO_INDEX, value: NO_MISSING };

// The ties change only with the account's own records, which a sync reads, and so with a status.
function missingSnapshot(): MissingPage {
  const page = pageSnapshot();
  if (page === lastMissing.page) return lastMissing.value;
  const own = page.status?.seed ?? null;
  const missing = page.missing.filter(({ user }) => user !== own);
  const ties =
    missing.length === 0
      ? new Map<string, Ties>()
      : IndexerController.getLocalIndexTies(missing.map(({ user }) => user));
  const people = missing.map((entry) => ({
    missing: entry,
    name: page.names.get(entry.user) ?? null,
    ties: ties.get(entry.user) ?? null,
  }));
  lastMissing = { page, value: { ...page, people } };
  return lastMissing.value;
}

/** Who the last sync could not read, with what ties the account to each. */
export function useMissingPeople(): MissingPage {
  return useSyncExternalStore(subscribePageStatus, missingSnapshot, () => NO_MISSING);
}
