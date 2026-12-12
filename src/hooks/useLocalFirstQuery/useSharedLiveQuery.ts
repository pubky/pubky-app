'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { liveQuery } from 'dexie';
import { isEqual } from 'lodash-es';
import { Logger } from '@/libs/logger/logger';

interface SharedQuery {
  /** `undefined` until the first read is delivered. */
  value: unknown;
  /** A read's result while it waits for the rest of its batch. */
  next: unknown;
  /** The batch of the read in flight or waiting, `null` when there is none. */
  batch: Batch | null;
  readers: Set<() => void>;
  stop: () => void;
}

/** Reads that started together: one write reruns every read it touches at once, a feed mounts its cards at once. */
interface Batch {
  /** A read starting within two timer turns of the batch's first read joins it. */
  open: boolean;
  reading: Set<SharedQuery>;
  read: Set<SharedQuery>;
}

/**
 * One Dexie live query per key for the whole page: Dexie checks every write against each live query, and a feed card
 * reads the same post from a dozen components.
 */
const queries = new Map<string, SharedQuery>();

let joining: Batch | null = null;

// Each read resolves in a task of its own: delivered as they come, the page would render once per card.
function deliver(batch: Batch) {
  if (batch.open || batch.reading.size > 0) return;
  const changed = [...batch.read].filter((query) => !isEqual(query.value, query.next));
  for (const query of batch.read) query.batch = null;
  batch.read.clear();
  for (const query of changed) query.value = query.next;
  for (const query of changed) for (const notify of query.readers) notify();
}

function leave(query: SharedQuery) {
  const batch = query.batch;
  if (batch === null) return;
  query.batch = null;
  batch.reading.delete(query);
  batch.read.delete(query);
  deliver(batch);
}

function startRead(query: SharedQuery): Batch {
  if (joining === null) {
    const opened: Batch = { open: true, reading: new Set(), read: new Set() };
    joining = opened;
    const close = () => {
      if (joining === opened) joining = null;
      opened.open = false;
      deliver(opened);
    };
    // Dexie starts the first of a write's reruns at once and the rest a timer later, behind this one.
    setTimeout(() => setTimeout(close, 0), 0);
  }
  const batch = joining;
  leave(query);
  query.batch = batch;
  batch.reading.add(query);
  return batch;
}

function arrived(query: SharedQuery, value: unknown) {
  const batch = query.batch;
  if (batch === null) return;
  query.next = value;
  batch.reading.delete(query);
  batch.read.add(query);
  deliver(batch);
}

function join(key: string, read: () => Promise<unknown>, reader: () => void): () => void {
  let query = queries.get(key);
  if (query === undefined) {
    const started: SharedQuery = {
      value: undefined,
      next: undefined,
      batch: null,
      readers: new Set(),
      stop: () => undefined,
    };
    queries.set(key, started);
    const subscription = liveQuery(async () => {
      const batch = startRead(started);
      try {
        return await read();
      } catch (error) {
        // A failed read never arrives; one Dexie dropped for a newer read already moved to the newer one's batch.
        if (started.batch === batch) leave(started);
        throw error;
      }
    }).subscribe({
      next: (value) => arrived(started, value),
      error: (error: unknown) => Logger.error('[useSharedLiveQuery] live query failed', { error }),
    });
    started.stop = () => {
      subscription.unsubscribe();
      leave(started);
    };
    query = started;
  }
  const joined = query;
  joined.readers.add(reader);
  return () => {
    joined.readers.delete(reader);
    if (joined.readers.size > 0) return;
    // A task later: a page change unmounts the old tree before the new one subscribes, and the new one reading the
    // same key would otherwise start from nothing and render a skeleton for a row the old tree already showed.
    setTimeout(() => {
      if (joined.readers.size > 0) return;
      joined.stop();
      if (queries.get(key) === joined) queries.delete(key);
    }, 0);
  };
}

/**
 * The live result of `read` under `key`, `undefined` until its first read resolves or while `key` is `null`. Every
 * caller with an equal key shares one live query, started by the first and stopped a task after the last leaves, so
 * `read` must read the same for the same key. Reads that start together, as one write's reruns or a feed's new cards,
 * are delivered together, so the page renders them in one commit. A rerun whose result deep-equals the one delivered
 * is not delivered: callers keep the reference they hold and do not render.
 *
 * With `select`, the caller gets `select(result)` instead and re-renders only when that changes, so many callers can
 * share one large answer and each render only for its own part of it. `select` must return a primitive or a stable
 * reference.
 */
export function useSharedLiveQuery<T>(key: string | null, read: () => Promise<T>): T | undefined;
export function useSharedLiveQuery<T, S>(
  key: string | null,
  read: () => Promise<T>,
  select: (result: T | undefined) => S,
): S;
export function useSharedLiveQuery<T>(
  key: string | null,
  read: () => Promise<T>,
  select: (result: T | undefined) => unknown = (result) => result,
): unknown {
  const subscribe = useCallback(
    (reader: () => void) => (key === null ? () => undefined : join(key, read, reader)),
    // An equal key reads the same: a new closure of `read` changes nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  const snapshot = () => select(key === null ? undefined : (queries.get(key)?.value as T | undefined));
  return useSyncExternalStore(subscribe, snapshot, () => select(undefined));
}
