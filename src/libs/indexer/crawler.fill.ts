import { throwIfAborted } from './concurrency';
import { contextOf, type OperationContext } from './crawler.context';
import type { Requests } from './crawler.request';
import type { CrawlerOptions, HydrateResult, StoreChange } from './crawler.types';
import type { Domain } from './domain.types';
import { type Epoch, NO_EPOCH } from './epoch';
import { createHeap, type Heap } from './heap';
import type { Entry, RecordEntry } from './indexer.types';
import { scopeId, scopeOf } from './store.helpers';
import type { IndexStore, ScopeKey, StoreBatch } from './store.types';

/** A file that answered 404 is asked again once this long passed, about once per scope sync. */
const MISSING_RETRY_MS = 60 * 1000;

/** A record stored without the file it needs, with the epoch of the read that stored it. */
interface Unfilled<D> {
  scope: ScopeKey;
  record: RecordEntry<D>;
  epoch: Epoch;
  /** When its file last answered 404 (ms). */
  missingAt?: number;
}

export interface FillDeps<D> {
  store: IndexStore<D>;
  domain: Domain<D>;
  now: () => number;
  options: CrawlerOptions;
  requests: Requests<D>;
  markFailed: (ctx: OperationContext, homeserver: string) => void;
  /** False when the batch was stale and changed nothing. */
  commit: (batch: StoreBatch<D>, change: StoreChange) => Promise<boolean>;
}

/** The records stored without their files, and the fill that fetches them. */
export interface Fill<D> {
  /** Takes in what a commit of fresh runs left without its files. */
  noteRuns(batch: StoreBatch<D>): void;
  hydrate(scopes?: Iterable<ScopeKey>, signal?: AbortSignal): Promise<HydrateResult>;
  unfilled(): number;
  forgetUnfilled(scopes: readonly ScopeKey[]): void;
  dropUnfilled(keep: (scope: ScopeKey) => boolean): void;
}

export function createFill<D>(deps: FillDeps<D>): Fill<D> {
  const { store, domain, now, options, markFailed, commit } = deps;
  const { tryHomeserver, bodyOf } = deps.requests;

  /**
   * Records stored without the file they need, by scope id then path, each with the epoch of the read that stored it.
   * One lives from the commit that stored it until a fill tries it, a later event of its path replaces it, or its
   * homeserver or scope is dropped.
   */
  const unfilled = new Map<string, Map<string, Unfilled<D>>>();
  let unfilledCount = 0;
  /** The fills running, each told of every record a commit leaves without its file. */
  const fills = new Set<(item: Unfilled<D>) => void>();
  /** Keeps the newest event of each path: a record without data to fetch, or nothing once data or a delete won. */
  const noteEntry = (scope: ScopeKey, entry: Entry<D>, epoch: Epoch) => {
    const id = scopeId(scope);
    const paths = unfilled.get(id) ?? new Map<string, Unfilled<D>>();
    const known = paths.get(entry.path);
    if (known !== undefined && known.record.cursor >= entry.cursor) return;
    if (known !== undefined) unfilledCount -= 1;
    paths.delete(entry.path);
    if (entry.kind === 'record' && entry.data === undefined) {
      const item = { scope: scopeOf(scope), record: entry, epoch };
      paths.set(entry.path, item);
      unfilledCount += 1;
      for (const fill of fills) fill(item);
    }
    if (paths.size === 0) unfilled.delete(id);
    else unfilled.set(id, paths);
  };
  const isUnfilled = (item: Unfilled<D>) => unfilled.get(scopeId(item.scope))?.get(item.record.path) === item;
  const settleUnfilled = (item: Unfilled<D>) => {
    if (!isUnfilled(item)) return;
    const id = scopeId(item.scope);
    unfilled.get(id)?.delete(item.record.path);
    unfilledCount -= 1;
    if (unfilled.get(id)?.size === 0) unfilled.delete(id);
  };
  const dropUnfilled = (keep: (scope: ScopeKey) => boolean) => {
    for (const [id, paths] of unfilled) {
      const first = paths.values().next().value;
      if (first === undefined || keep(first.scope)) continue;
      unfilledCount -= paths.size;
      unfilled.delete(id);
    }
  };

  /** Takes in what a commit of fresh runs left without its files: a `later` record's, or a `render` one's that failed. */
  function noteRuns(batch: StoreBatch<D>): void {
    for (const run of batch.applyRuns ?? []) {
      const epoch = batch.readAt?.find(({ homeserver }) => homeserver === run.homeserver)?.epoch ?? NO_EPOCH;
      for (const entry of run.entries) if (domain.needsBody(entry.path) !== null) noteEntry(run, entry, epoch);
    }
  }

  async function hydrate(scopes: Iterable<ScopeKey> = [], signal?: AbortSignal): Promise<HydrateResult> {
    // It keeps what is shown complete, as a scope sync keeps it current: both queue in the same place.
    const ctx = contextOf(signal, 'background');
    // Stored records of these scopes may lack their files, as after a session that closed before its fill.
    for (const scope of scopes) {
      throwIfAborted(signal);
      // Taken before the records are, so a fill of a record read before a restore commits nothing.
      const { epoch } = await store.readHomeserverState(scope.homeserver);
      const { live } = await store.readScope(scope);
      for (const record of live.values()) {
        if (record.data === undefined && domain.needsBody(record.path) !== null) noteEntry(scope, record, epoch);
      }
    }
    /** Per homeserver, the records to fetch, newest first: a tag names its post only in its file. */
    const queues = new Map<string, Heap<Unfilled<D>>>();
    const drains = new Map<string, Promise<void>>();
    const errors: unknown[] = [];
    let fetched = 0;

    const enqueue = (item: Unfilled<D>) => {
      const { homeserver } = item.scope;
      let queue = queues.get(homeserver);
      if (queue === undefined) {
        queue = createHeap((a, b) => a.record.cursor > b.record.cursor);
        queues.set(homeserver, queue);
      }
      queue.push(item);
      if (drains.has(homeserver)) return;
      drains.set(
        homeserver,
        drain(homeserver)
          .catch((error: unknown) => {
            errors.push(error);
          })
          .finally(() => drains.delete(homeserver)),
      );
    };
    /** The homeserver's newest record still to fetch; one replaced or dropped since it was queued is skipped. */
    const next = (homeserver: string): Unfilled<D> | undefined => {
      const queue = queues.get(homeserver);
      for (let item = queue?.pop(); item !== undefined; item = queue?.pop()) if (isUnfilled(item)) return item;
      return undefined;
    };

    /** Fetches the homeserver's queue; a failing homeserver leaves the rest untried, for a later call. */
    async function drain(homeserver: string): Promise<void> {
      if (ctx.failed.has(homeserver)) return;
      const { failure } = await store.readHomeserverState(homeserver);
      if (failure !== null && failure.retryAt > now()) {
        markFailed(ctx, homeserver);
        return;
      }
      let stopped = false;
      const worker = async () => {
        for (;;) {
          const item = stopped ? undefined : next(homeserver);
          if (item === undefined) return;
          try {
            await fill(item);
          } catch (error) {
            stopped = true;
            throw error;
          }
        }
      };
      await tryHomeserver(ctx, homeserver, async () => {
        await Promise.all(Array.from({ length: options.homeserverConcurrency }, worker));
      });
    }

    /** Files fetched and not committed yet, each with what settles it once its commit ends: whether it landed. */
    let fetchedFiles: Array<{ item: Unfilled<D>; data: D; settle: (landed: boolean, error?: unknown) => void }> = [];
    let committing = false;

    /**
     * Commits the files fetched so far, one commit at a time, each taking every file that arrived while the one before
     * ran: every store call of a request someone waits for queues behind one fill commit at most, not one per file.
     * Per homeserver and epoch, so a restore found meanwhile refuses only the files read before it.
     */
    async function commitFetched(): Promise<void> {
      committing = true;
      while (fetchedFiles.length > 0) {
        const taken = fetchedFiles;
        fetchedFiles = [];
        const groups = new Map<string, typeof taken>();
        for (const file of taken) {
          const key = JSON.stringify([file.item.scope.homeserver, file.item.epoch]);
          groups.set(key, [...(groups.get(key) ?? []), file]);
        }
        for (const group of groups.values()) {
          const { homeserver } = group[0].item.scope;
          const scopes = [...new Map(group.map(({ item }) => [scopeId(item.scope), scopeOf(item.scope)])).values()];
          try {
            // Crawls run beside it: one that replaced, forgot or dropped a record meanwhile wins, and its data is set
            // on nothing.
            const landed = await commit(
              {
                readAt: [{ homeserver, epoch: group[0].item.epoch }],
                recordData: group.map(({ item: { scope, record }, data }) => ({
                  scope: scopeOf(scope),
                  path: record.path,
                  cursor: record.cursor,
                  data,
                })),
              },
              { scopes, seeds: [] },
            );
            // A stale commit: a restore dropped the records these files belong to.
            for (const file of group) file.settle(landed);
          } catch (error) {
            for (const file of group) file.settle(false, error);
          }
        }
      }
      committing = false;
    }

    async function fill(item: Unfilled<D>): Promise<void> {
      const { scope, record } = item;
      if (item.missingAt !== undefined && now() - item.missingAt < MISSING_RETRY_MS) return;
      const data = await bodyOf(ctx, scope.homeserver, scope.author, record);
      // A file that answers 404 stays to fill: the newest event of its path is this PUT.
      if (data === undefined) {
        item.missingAt = now();
        return;
      }
      if (data !== null) {
        // Committed even when the call stops meanwhile, so a stopped call keeps every file it got.
        const landed = await new Promise<boolean>((resolve, reject) => {
          fetchedFiles.push({
            item,
            data,
            settle: (done, error) => (error === undefined ? resolve(done) : reject(error)),
          });
          if (!committing) void commitFetched();
        });
        if (landed) fetched += 1;
      }
      // A file that fails its hash waits for the later event of its path that wrote it.
      settleUnfilled(item);
    }

    fills.add(enqueue);
    try {
      for (const paths of unfilled.values()) for (const item of paths.values()) enqueue(item);
      while (drains.size > 0) await Promise.all([...drains.values()]);
    } finally {
      fills.delete(enqueue);
    }
    if (errors.length > 0) throw errors[0];
    const waiting = new Set(
      [...unfilled.values()].flatMap((paths) => [...paths.values()].map(({ scope }) => scope.homeserver)),
    );
    return { fetched, remaining: unfilledCount, failedHomeservers: [...waiting] };
  }

  /** Forgets the records of these scopes still to fill, which a `forget` deletes. */
  function forgetUnfilled(scopes: readonly ScopeKey[]): void {
    const ids = new Set(scopes.map(scopeId));
    dropUnfilled((scope) => !ids.has(scopeId(scope)));
  }

  return { noteRuns, hydrate, unfilled: () => unfilledCount, forgetUnfilled, dropUnfilled };
}
