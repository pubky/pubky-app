/**
 * Parameters for the `useLocalFirstQuery` hook.
 *
 * @template T - The type of data returned by the query
 */
export interface UseLocalFirstQueryParams<T> {
  /**
   * What `queryFn` reads, as JSON-serializable parts: a name of the read and its inputs, such as
   * `['post.details', compositeId]`. Every caller with an equal key shares one live query, so two
   * reads under one key must read the same rows. The user ids and post ids it holds say which changes of
   * the local index a miss fetches again for.
   */
  key: readonly unknown[];

  /**
   * IndexedDB read function, run inside the live query of `key`.
   * Must be pure, read-only, and local-only (ADR-0011).
   * Should call a `get*` controller method.
   */
  queryFn: () => Promise<T | null>;

  /**
   * Network fetch function — runs inside `useEffect` only on cache miss (`data === null`).
   * Should call a `fetch*` controller method — network-only, no local read — that
   * fetches from Nexus and persists to IndexedDB.
   * The return value is ignored — the write to IndexedDB is what triggers
   * the live query to re-fire and pick up the new data.
   *
   * A miss calls it again, without a loading state, each time the local index starts or reports a change naming a
   * user the `key` names as a user id or a post's author.
   *
   * The hook skips calling this function when:
   * - `data === undefined` (the live query hasn't resolved yet)
   * - `data !== null` (cache hit — data already exists locally)
   */
  fetchFn: () => Promise<unknown>;

  /**
   * Dependency array of the fetch `useEffect`.
   * When any value changes, the fetch is re-evaluated.
   */
  deps: readonly unknown[];

  /**
   * Whether the hook is enabled. When `false`, both `queryFn` and `fetchFn` are
   * skipped — `queryFn` short-circuits to `null` and `fetchFn` does not fire.
   * Useful for conditional activation (e.g., skip when ID is null).
   * @default true
   */
  enabled?: boolean;
}

/**
 * Return type for the `useLocalFirstQuery` hook.
 *
 * @template T - The type of data returned by the query
 */
export interface UseLocalFirstQueryResult<T> {
  /** The data from IndexedDB, or null if not found. `undefined` while loading. */
  data: T | null | undefined;

  /**
   * True while data is not yet available to render. Specifically:
   * - the live query hasn't resolved yet (`data === undefined`), OR
   * - Local data is a cache miss (`null`) and `fetchFn` is still in-flight
   *
   * This prevents consumers from seeing `{ data: null, isLoading: false }`
   * while a network fetch is still pending.
   */
  isLoading: boolean;
}
