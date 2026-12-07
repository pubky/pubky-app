'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { liveQuery } from 'dexie';
import { Logger } from '@/libs/logger/logger';

interface SharedQuery {
  /** `undefined` until the first read resolves. */
  value: unknown;
  readers: Set<() => void>;
  stop: () => void;
}

/**
 * One Dexie live query per key for the whole page: Dexie checks every write against each live query, and a feed card
 * reads the same post from a dozen components.
 */
const queries = new Map<string, SharedQuery>();

function join(key: string, read: () => Promise<unknown>, reader: () => void): () => void {
  let query = queries.get(key);
  if (query === undefined) {
    const started: SharedQuery = { value: undefined, readers: new Set(), stop: () => undefined };
    queries.set(key, started);
    const subscription = liveQuery(read).subscribe({
      next: (value) => {
        started.value = value;
        for (const notify of started.readers) notify();
      },
      error: (error: unknown) => Logger.error('[useSharedLiveQuery] live query failed', { error }),
    });
    started.stop = () => subscription.unsubscribe();
    query = started;
  }
  const joined = query;
  joined.readers.add(reader);
  return () => {
    joined.readers.delete(reader);
    if (joined.readers.size > 0) return;
    joined.stop();
    if (queries.get(key) === joined) queries.delete(key);
  };
}

/**
 * The live result of `read` under `key`, `undefined` until its first read resolves or while `key` is `null`. Every
 * caller with an equal key shares one live query, started by the first and stopped after the last, so `read` must
 * read the same for the same key.
 */
export function useSharedLiveQuery<T>(key: string | null, read: () => Promise<T>): T | undefined {
  const subscribe = useCallback(
    (reader: () => void) => (key === null ? () => undefined : join(key, read, reader)),
    // An equal key reads the same: a new closure of `read` changes nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  const snapshot = () => (key === null ? undefined : (queries.get(key)?.value as T | undefined));
  return useSyncExternalStore(subscribe, snapshot, () => undefined);
}
