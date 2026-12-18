'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { joinSharedRead, sharedReadValue } from './sharedLiveReads';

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
    (reader: () => void) => (key === null ? () => undefined : joinSharedRead(key, read, reader)),
    // An equal key reads the same: a new closure of `read` changes nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  const snapshot = () => select(key === null ? undefined : (sharedReadValue(key) as T | undefined));
  return useSyncExternalStore(subscribe, snapshot, () => select(undefined));
}
