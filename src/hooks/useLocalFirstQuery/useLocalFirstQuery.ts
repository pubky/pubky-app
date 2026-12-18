'use client';

import { useEffect, useState } from 'react';
import { IndexerController } from '@/controllers/indexer/indexer';
import { Logger } from '@/libs/logger/logger';
import { isPubkyIdentifier } from '@/libs/utils/utils';
import { parseCompositeId } from '@/models/models.utils';
import type { UseLocalFirstQueryParams, UseLocalFirstQueryResult } from './useLocalFirstQuery.types';
import { useSharedLiveQuery } from './useSharedLiveQuery';

/** The users a read's key names, as a user id or as the author of a post id: whom a change of the index may concern. */
function usersNamedBy(key: readonly unknown[]): string[] {
  const users: string[] = [];
  for (const part of key) {
    if (typeof part !== 'string') continue;
    if (isPubkyIdentifier(part)) {
      users.push(part);
      continue;
    }
    try {
      const { pubky } = parseCompositeId(part);
      if (isPubkyIdentifier(pubky)) users.push(pubky);
    } catch {
      // Neither: names no one.
    }
  }
  return users;
}

/** Whether a local-first read/fetch should run (truthy entity id + optional caller gate). */
export function isLocalFirstQueryEnabled(entityId: string | null | undefined, optionsEnabled?: boolean): boolean {
  return Boolean(entityId) && (optionsEnabled ?? true);
}

/**
 * The fetch in flight per key. Every reader of a key waits on one fetch, as they share one live read: a feed's cards
 * would otherwise each fetch the same missing row at once, and every write of it reruns the reads of its table.
 */
const fetching = new Map<string, Promise<void>>();

function fetchOnce(key: string, fetchFn: () => Promise<unknown>): Promise<void> {
  const inFlight = fetching.get(key);
  if (inFlight !== undefined) return inFlight;
  const started = fetchFn()
    .then(
      () => undefined,
      (error: unknown) => Logger.error('[useLocalFirstQuery] fetchFn failed', { error }),
    )
    .finally(() => fetching.delete(key));
  fetching.set(key, started);
  return started;
}

/**
 * Shared hook that encapsulates the local-first query pattern (ADR-0011).
 *
 * - `queryFn` runs inside a live query shared by every caller with an equal `key`: a pure, read-only,
 *   local-only IndexedDB read
 * - `fetchFn` runs inside `useEffect` — calls a `fetch*` controller method that
 *   fetches from Nexus and persists to IndexedDB (network-only, no local read). Callers with an
 *   equal `key` share one fetch in flight, so `fetchFn` must fetch the same for the same key
 * - The effect skips `fetchFn` when `data` is already available locally (non-null),
 *   avoiding a redundant network call
 * - When `fetchFn` writes to IndexedDB, the live query automatically re-fires and
 *   picks up the new data
 * - While the data is missing, `fetchFn` runs again each time the local index starts or
 *   reports a change naming a user the `key` names, without a loading state
 *
 * This separation ensures Dexie's PSD context is never broken by network calls
 * or retry logic (see ADR-0011 for details).
 *
 * `isLoading` is `true` until both:
 * 1. The live query has resolved at least once (data is no longer `undefined`), AND
 * 2. If local data is `null` (cache miss), `fetchFn` has settled (resolved or rejected)
 *
 * This prevents consumers from seeing a false `{ data: null, isLoading: false }`
 * while a network fetch is still in-flight.
 *
 * @template T - The type of data returned by the query
 * @param params - Hook parameters
 * @returns The queried data and loading state
 *
 * @example
 * ```tsx
 * const { data, isLoading } = useLocalFirstQuery({
 *   key: ['post.details', compositeId],
 *   queryFn: () => PostController.getDetails({ compositeId }),
 *   fetchFn: () => PostController.fetch({ compositeId }),
 *   deps: [compositeId],
 *   enabled: !!compositeId,
 * });
 * ```
 */
export function useLocalFirstQuery<T>({
  key,
  queryFn,
  fetchFn,
  deps,
  enabled = true,
}: UseLocalFirstQueryParams<T>): UseLocalFirstQueryResult<T> {
  // Tracks whether `fetchFn` is currently in-flight. Used together with `data`
  // to derive `isLoading` — when local data is `null` (cache miss) and a fetch
  // is still pending, we keep `isLoading: true` so consumers don't flash a
  // "not found" state before the network response arrives.
  const [isFetching, setIsFetching] = useState(false);

  // Each dependency/enable transition gets its own identity, so a fetch that settled for an
  // earlier one never ends the loading state of a later miss.
  const [query, setQuery] = useState(() => ({ deps: [...deps], enabled }));
  const [settledQuery, setSettledQuery] = useState<typeof query | null>(null);
  if (
    query.enabled !== enabled ||
    query.deps.length !== deps.length ||
    deps.some((dep, i) => !Object.is(dep, query.deps[i]))
  ) {
    setQuery({ deps: [...deps], enabled });
  }

  // Reactive read from IndexedDB, shared by every caller with an equal key: `undefined` until
  // the key's first read resolves, which a new key starts over. When `enabled` is false there
  // is no read and the data is `null`.
  const live = useSharedLiveQuery<T | null>(enabled ? JSON.stringify(key) : null, async () => {
    try {
      return await queryFn();
    } catch (error) {
      Logger.error('[useLocalFirstQuery] queryFn failed', { error });
      return null;
    }
  });

  const data = enabled ? live : null;

  // Fetch arm — ensures data exists in IndexedDB.
  // The controller's `fetch*` method is network-only (no local read) — the
  // local read is already handled by the live query above.
  //
  // Early-return logic avoids redundant fetches:
  // - `data === undefined` → the live query hasn't resolved yet, wait
  // - `data !== null` → cache hit, no fetch needed
  // - `data === null` → cache miss, proceed with fetch
  //
  // No infinite loop on fetch failure: a failed fetch doesn't write to
  // IndexedDB, so `data` stays `null`, deps don't change, and the effect
  // does not re-run. A miss fetches again only when the local index says its
  // answers may differ for a user the key names (`usersNamedBy`).
  useEffect(() => {
    if (!enabled) {
      setIsFetching(false);
      return;
    }

    // Wait for the live query to resolve before deciding whether to fetch.
    // `undefined` means the query hasn't completed its first read yet.
    if (data === undefined) return;

    // Cache hit — data is already in IndexedDB, no fetch needed.
    // Reset `isFetching` to keep internal state consistent: if the previous
    // effect's `.finally()` was cancelled (cleanup ran before it settled),
    // `isFetching` would be stuck at `true`. While `isLoading` doesn't read
    // `isFetching` when `data` is non-null, stale state is a latent bug.
    if (data !== null) {
      setIsFetching(false);
      setSettledQuery(null);
      return;
    }

    // Cache miss (data === null) — fetch from network and persist.
    let cancelled = false;
    let inFlight = true;
    let again = false;
    const shared = JSON.stringify(key);
    const attempt = (): Promise<void> => fetchOnce(shared, fetchFn);
    // Retries stay out of `isLoading`: a card that settled on a miss keeps showing it, without a skeleton per event.
    const settled = () => {
      inFlight = again && !cancelled;
      again = false;
      if (inFlight) void attempt().then(settled);
    };
    setIsFetching(true);
    void attempt().then(() => {
      if (!cancelled) {
        setIsFetching(false);
        setSettledQuery(query);
      }
      settled();
    });

    // A miss may only mean the index could not answer yet: read again when it may answer better, once per event,
    // and once more after a fetch in flight for any number of events during it.
    const users = usersNamedBy(key);
    const stopListening = IndexerController.subscribeLocalIndexAnswers((reach) => {
      if (reach !== 'everyone' && !users.some((user) => reach.has(user))) return;
      if (inFlight) {
        again = true;
        return;
      }
      inFlight = true;
      void attempt().then(settled);
    });

    return () => {
      cancelled = true;
      stopListening();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled, data]);

  // `isLoading` is true when:
  // - the live query hasn't resolved yet (`data === undefined`), OR
  // - local data is a cache miss (`null`) and `fetchFn` is still in-flight
  //
  // When data is found locally (non-null object), `isLoading` is false
  // regardless of `isFetching` — we already have data to render.
  return {
    data,
    // A miss is pending even in the render before the fetch effect starts.
    // A later miss after a cache hit starts a fresh attempt in the same lifetime.
    isLoading: data === undefined || (enabled && data === null && (isFetching || settledQuery !== query)),
  };
}
