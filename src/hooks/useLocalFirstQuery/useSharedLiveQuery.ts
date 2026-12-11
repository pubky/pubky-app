'use client';

import { startTransition, useEffect, useState } from 'react';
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
    // A task later: a page change unmounts the old tree before the new one subscribes, and the new one reading the
    // same key would otherwise start from nothing and render a skeleton for a row the old tree already showed.
    setTimeout(() => {
      if (joined.readers.size > 0) return;
      joined.stop();
      if (queries.get(key) === joined) queries.delete(key);
    }, 0);
  };
}

const valueOf = (key: string | null): unknown => (key === null ? undefined : queries.get(key)?.value);

/**
 * The live result of `read` under `key`, `undefined` until its first read resolves or while `key` is `null`. Every
 * caller with an equal key shares one live query, started by the first and stopped a task after the last leaves, so
 * `read` must read the same for the same key. A new result renders as a transition: a sync writes the rows a page's
 * cards read many times a second, and an urgent render for each would start a page change's render over every time.
 */
export function useSharedLiveQuery<T>(key: string | null, read: () => Promise<T>): T | undefined {
  const [shown, setShown] = useState(() => ({ key, value: valueOf(key) }));
  useEffect(() => {
    if (key === null) return;
    const update = () => {
      const value = valueOf(key);
      startTransition(() =>
        setShown((last) => (last.key === key && Object.is(last.value, value) ? last : { key, value })),
      );
    };
    const leave = join(key, read, update);
    // A result that landed between the render and this subscription.
    update();
    return leave;
    // An equal key reads the same: a new closure of `read` changes nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (shown.key === key ? shown.value : valueOf(key)) as T | undefined;
}
