import { yieldToBrowser } from './concurrency';
import type { MergedRuns } from './indexer.types';
import type { IndexStore, ScopeKey } from './store.types';

/** Main thread time a read of many scopes takes before it lets other tasks run. */
const READ_SLICE_MS = 8;

/** A store that reads many scopes at once, faster than one `readScope` per scope. */
export interface BulkScopeReader<D> {
  /** What `readScope` gives for each scope, in the order asked. */
  readScopes(scopes: readonly ScopeKey[]): Promise<MergedRuns<D>[]>;
}

/** Each scope as `readScope` reads it, in one bulk read when the store has one. */
export async function readScopesOf<D>(
  store: IndexStore<D> & Partial<BulkScopeReader<D>>,
  scopes: readonly ScopeKey[],
): Promise<MergedRuns<D>[]> {
  if (store.readScopes !== undefined) return store.readScopes(scopes);
  const read: MergedRuns<D>[] = [];
  let sliceStart = performance.now();
  for (const scope of scopes) {
    read.push(await store.readScope(scope));
    // A store that answers within the task, as one in memory does, would read them all in one.
    if (performance.now() - sliceStart < READ_SLICE_MS) continue;
    await yieldToBrowser();
    sliceStart = performance.now();
  }
  return read;
}
