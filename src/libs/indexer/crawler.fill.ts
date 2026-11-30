import { contextOf, type OperationContext } from './crawler.context';
import type { Requests } from './crawler.request';
import type { CrawlerOptions, HydrateResult, StoreChange } from './crawler.types';
import type { Domain } from './domain.types';
import { createHeap, type Heap } from './heap';
import type { Run } from './indexer.types';
import { scopeId, scopeOf } from './store.helpers';
import type { IndexStore, StoreBatch, UnfilledRecord } from './store.types';

/** A file that answered 404 is asked again after this, doubling per answer up to `ABSENT_MAX_MS`. */
const ABSENT_FIRST_MS = 60 * 1000;
const ABSENT_MAX_MS = 30 * 60 * 1000;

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

/** The fill: fetches the files the store lists as still to fetch (`IndexStore.readUnfilled`). */
export interface Fill<D> {
  /** Whether the runs leave a record without the file it needs; a fill running reads the store again for it. */
  noteRuns(runs: readonly Run<D>[]): boolean;
  hydrate(signal?: AbortSignal, served?: () => Promise<readonly string[]>): Promise<HydrateResult>;
}

const keyOf = <D>({ scope, record }: UnfilledRecord<D>) =>
  JSON.stringify([scopeId(scope), record.path, String(record.cursor)]);

export function createFill<D>(deps: FillDeps<D>): Fill<D> {
  const { store, domain, now, options, markFailed, commit } = deps;
  const { tryHomeserver, bodyOf } = deps.requests;

  /**
   * Per record whose file answered 404, when it may be asked again: a 404 proves nothing while the newest event of its
   * path is a PUT. Only a pace, never a list: what the store no longer lists is dropped at the next read.
   */
  const absent = new Map<string, { answers: number; retryAt: number }>();
  /** The fills running, each told when a commit left records without files. */
  const fills = new Set<() => void>();

  function noteRuns(runs: readonly Run<D>[]): boolean {
    const left = runs.some(({ entries }) =>
      entries.some(
        (entry) => entry.kind === 'record' && entry.data === undefined && domain.needsBody(entry.path) !== null,
      ),
    );
    if (left) for (const wake of fills) wake();
    return left;
  }

  /**
   * What the store lists to fetch that the domain needs a file for. With `served`, only of the scopes answers serve: of
   * those authors, on the homeserver each is read on now. A scope of anyone else, an ex-member or a user's homeserver
   * before a move, is read by nothing, so its files would fail for good.
   */
  async function listed(served?: () => Promise<readonly string[]>): Promise<UnfilledRecord<D>[]> {
    let items = (await store.readUnfilled()).filter(({ record }) => domain.needsBody(record.path) !== null);
    if (served !== undefined) {
      const homeservers = await store.readUserHomeservers(await served());
      items = items.filter(({ scope }) => homeservers.get(scope.author)?.homeserver === scope.homeserver);
    }
    const keys = new Set(items.map(keyOf));
    for (const key of absent.keys()) if (!keys.has(key)) absent.delete(key);
    return items;
  }

  async function hydrate(signal?: AbortSignal, served?: () => Promise<readonly string[]>): Promise<HydrateResult> {
    // It keeps what is shown complete, as a scope sync keeps it current: both queue in the same place.
    const ctx = contextOf(signal, 'background');
    /** Each record is fetched at most once per call. */
    const tried = new Set<string>();
    /** Per homeserver, the records to fetch, newest first: a tag names its post only in its file. */
    const queues = new Map<string, Heap<UnfilledRecord<D>>>();
    const drains = new Map<string, Promise<void>>();
    const errors: unknown[] = [];
    let fetched = 0;
    let last: UnfilledRecord<D>[] = [];

    /** Reads the store and queues what it lists that this call has not tried and is due; whether it queued any. */
    let reading: Promise<boolean> | null = null;
    let again = false;
    const read = (): Promise<boolean> => {
      if (reading !== null) {
        again = true;
        return reading;
      }
      reading = (async () => {
        let queued = false;
        do {
          again = false;
          last = await listed(served);
          for (const item of last) {
            const key = keyOf(item);
            if (tried.has(key) || (absent.get(key)?.retryAt ?? 0) > now()) continue;
            tried.add(key);
            enqueue(item);
            queued = true;
          }
        } while (again);
        return queued;
      })().finally(() => {
        reading = null;
      });
      return reading;
    };

    const queueOf = (homeserver: string) => {
      let queue = queues.get(homeserver);
      if (queue === undefined) {
        queue = createHeap((a, b) => a.record.cursor > b.record.cursor);
        queues.set(homeserver, queue);
      }
      return queue;
    };
    const enqueue = (item: UnfilledRecord<D>) => {
      queueOf(item.scope.homeserver).push(item);
      startDrain(item.scope.homeserver);
    };
    /** Drains the homeserver's queue unless a drain runs, and again for what was queued as it ended. */
    function startDrain(homeserver: string) {
      if (drains.has(homeserver)) return;
      drains.set(
        homeserver,
        drain(homeserver)
          .catch((error: unknown) => {
            errors.push(error);
          })
          .finally(() => {
            drains.delete(homeserver);
            if (queueOf(homeserver).size > 0 && !ctx.failed.has(homeserver) && errors.length === 0) {
              startDrain(homeserver);
            }
          }),
      );
    }

    /** Fetches the homeserver's queue; a failing homeserver leaves the rest untried, for a later call. */
    async function drain(homeserver: string): Promise<void> {
      if (ctx.failed.has(homeserver)) return;
      const { failure } = await store.readHomeserverState(homeserver);
      if (failure !== null && failure.retryAt > now()) {
        markFailed(ctx, homeserver);
        return;
      }
      const queue = queueOf(homeserver);
      let stopped = false;
      const worker = async () => {
        for (let item = queue.pop(); item !== undefined && !stopped; item = queue.pop()) {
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
    let fetchedFiles: Array<{ item: UnfilledRecord<D>; data: D; settle: (landed: boolean, error?: unknown) => void }> =
      [];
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

    async function fill(item: UnfilledRecord<D>): Promise<void> {
      const { scope, record } = item;
      const body = await bodyOf(ctx, scope.homeserver, scope.author, record);
      if (body.kind === 'absent') {
        const answers = (absent.get(keyOf(item))?.answers ?? 0) + 1;
        absent.set(keyOf(item), {
          answers,
          retryAt: now() + Math.min(ABSENT_FIRST_MS * 2 ** (answers - 1), ABSENT_MAX_MS),
        });
        return;
      }
      if (body.kind === 'unusable') {
        await commit(
          {
            readAt: [{ homeserver: scope.homeserver, epoch: item.epoch }],
            unfillable: [{ scope: scopeOf(scope), path: record.path, cursor: record.cursor }],
          },
          { scopes: [], seeds: [] },
        );
        return;
      }
      // Committed even when the call stops meanwhile, so a stopped call keeps every file it got.
      const landed = await new Promise<boolean>((resolve, reject) => {
        fetchedFiles.push({
          item,
          data: body.data,
          settle: (done, error) => (error === undefined ? resolve(done) : reject(error)),
        });
        if (!committing) void commitFetched();
      });
      if (landed) fetched += 1;
    }

    const wake = () => void read().catch((error: unknown) => errors.push(error));
    fills.add(wake);
    try {
      // Until a read of the store finds nothing more to try and nothing is being fetched.
      while ((await read()) || drains.size > 0) await Promise.all([...drains.values()]);
    } finally {
      fills.delete(wake);
    }
    if (errors.length > 0) throw errors[0];
    // What the store still lists once nothing more could be tried: absent, or on a homeserver that failed.
    const failing = new Set(last.map(({ scope }) => scope.homeserver));
    return { fetched, remaining: last.length, failedHomeservers: [...failing] };
  }

  return { noteRuns, hydrate };
}
