import { mapLimit } from './concurrency';
import { contextOf, type OperationContext } from './crawler.context';
import type { Facts } from './crawler.facts';
import type { Requests } from './crawler.request';
import type { Count, CrawlerOptions, HydrateResult, StoreChange } from './crawler.types';
import type { Domain } from './domain.types';
import { createHeap, type Heap } from './heap';
import { readHeld } from './held';
import { isHistory } from './history';
import type { Run } from './indexer.types';
import { leavesFiles, scopeId, scopeOf } from './store.helpers';
import type { IndexStore, ScopeKey, StoreBatch, UnfilledRecord } from './store.types';

/** A file that answered 404 is asked again after this, doubling per answer up to `ABSENT_MAX_MS`. */
const ABSENT_FIRST_MS = 60 * 1000;
const ABSENT_MAX_MS = 30 * 60 * 1000;

export interface FillDeps<D> {
  store: IndexStore<D>;
  domain: Domain<D>;
  now: () => number;
  options: CrawlerOptions;
  /** Where the window starts now (ms): a record its path dates earlier is history. */
  windowStart: () => number;
  requests: Requests<D>;
  markFailed: (ctx: OperationContext, homeserver: string) => void;
  /** False when the batch was stale and changed nothing. */
  commit: (batch: StoreBatch<D>, change: StoreChange) => Promise<boolean>;
  facts: Facts;
}

/** The fill: fetches the files the store lists as still to fetch (`IndexStore.readUnfilled`). */
export interface Fill<D> {
  /** Whether the runs leave a record without the file it needs; a fill running reads the store again for it. */
  noteRuns(runs: readonly Run<D>[]): boolean;
  hydrate(signal?: AbortSignal): Promise<HydrateResult>;
  /**
   * Fetches up to `limit` files of the scope's history (`isHistory`) the store lists, dated at `fromMs` or later (any
   * for `null`), the newest by the time their paths give first, for a backfill; one that answered 404 waits until it is
   * due again. How many it tried.
   */
  fetchHistory(ctx: OperationContext, scope: ScopeKey, limit: number, fromMs: number | null): Promise<number>;
  /**
   * Files tried since the count last started, each once, and of the total those a running fill queued from its read of
   * the store and has not tried yet: a fill that stops takes its untried files out of the count, as the next one reads
   * what the store still lists.
   */
  progress(): Count;
  /** Starts the count afresh; files a running fill queued count in the new one. */
  restartProgress(): void;
}

const keyOf = <D>({ scope, record }: UnfilledRecord<D>) =>
  JSON.stringify([scopeId(scope), record.path, String(record.cursor)]);

export function createFill<D>(deps: FillDeps<D>): Fill<D> {
  const { store, domain, now, options, markFailed, commit, facts } = deps;
  const { tryHomeserver, bodyOf, readsOf } = deps.requests;

  /**
   * Per record whose file answered 404, when it may be asked again: a 404 proves nothing while the newest event of its
   * path is a PUT. Only a pace, never a list: what the store no longer lists is dropped at the next read.
   */
  const absent = new Map<string, { answers: number; retryAt: number }>();
  /** Paces the next try of a record whose file answered 404. */
  const noteAbsent = (item: UnfilledRecord<D>) => {
    const answers = (absent.get(keyOf(item))?.answers ?? 0) + 1;
    absent.set(keyOf(item), {
      answers,
      retryAt: now() + Math.min(ABSENT_FIRST_MS * 2 ** (answers - 1), ABSENT_MAX_MS),
    });
  };
  /** The fills running, each told when a commit left records without files. */
  const fills = new Set<() => void>();
  /** The files tried since the count started, by key, and per running fill the files it queued and has not tried. */
  let tried = new Set<string>();
  const queued = new Set<Set<string>>();

  const startMs = deps.windowStart;
  const historyOf = ({ scope, record }: UnfilledRecord<D>) => isHistory(domain, scope.group, record.path, startMs());

  /**
   * Per author and homeserver, which of their files the domain reads, from their scopes as last read: a commit of
   * runs of theirs drops it, and each fill starts without, as saved files and other tabs commit beside the crawls.
   */
  const reads = new Map<string, Promise<(path: string) => boolean>>();
  const readsKey = ({ author, homeserver }: ScopeKey) => JSON.stringify([author, homeserver]);
  function readsAt(scope: ScopeKey): Promise<(path: string) => boolean> {
    const key = readsKey(scope);
    let known = reads.get(key);
    if (known === undefined) {
      known = readsOf(scope.author, scope.homeserver, []);
      reads.set(key, known);
      known.catch(() => reads.delete(key));
    }
    return known;
  }

  function noteRuns(runs: readonly Run<D>[]): boolean {
    for (const run of runs) reads.delete(readsKey(run));
    const left = leavesFiles(domain, runs, startMs());
    if (left) for (const wake of fills) wake();
    return left;
  }

  /**
   * What the store lists to fetch that the domain needs a file for and reads (`readsFile`), of the scopes on the
   * homeserver each author's records are read from (`heldOnOf`), history included: the scopes answers serve. Another
   * is read by nothing until an eviction drops it, and its files would fail for good.
   */
  async function listed(): Promise<UnfilledRecord<D>[]> {
    const needed = (await store.readUnfilled()).filter(({ record }) => domain.needsBody(record.path) !== null);
    const held = await readHeld(
      store,
      needed.map(({ scope }) => scope.author),
    );
    const served = needed.filter(({ scope }) => held.get(scope.author)?.heldOn === scope.homeserver);
    const items: UnfilledRecord<D>[] = [];
    for (const item of served) if ((await readsAt(item.scope))(item.record.path)) items.push(item);
    const keys = new Set(items.map(keyOf));
    for (const key of absent.keys()) if (!keys.has(key)) absent.delete(key);
    return items;
  }

  async function hydrate(signal?: AbortSignal): Promise<HydrateResult> {
    // Its files show after what a scope sync reads, which a page waits on: it takes the slots the crawls leave.
    const ctx = contextOf(signal, 'idle');
    reads.clear();
    // Told with the next request's stats, or the fill's end: never a status of its own.
    const untried = new Set<string>();
    const settled = (item: UnfilledRecord<D>) => {
      untried.delete(keyOf(item));
      tried.add(keyOf(item));
    };
    /** Per homeserver, files that answered 404 and files whose bytes were not their event's. */
    const absences = new Map<string, { missing: number; mismatched: number }>();
    /** Each record is fetched at most once per call. */
    const listedKeys = new Set<string>();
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
          // History is a backfill's to fetch.
          last = (await listed()).filter((item) => !historyOf(item));
          for (const item of last) {
            const key = keyOf(item);
            if (listedKeys.has(key) || (absent.get(key)?.retryAt ?? 0) > now()) continue;
            listedKeys.add(key);
            // A file that answered 404 before was tried: asking again counts nothing a person waits on.
            if (!absent.has(key)) untried.add(key);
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
      const queue = queueOf(homeserver);
      const giveUp = () => {
        for (let item = queue.pop(); item !== undefined; item = queue.pop()) settled(item);
      };
      if (ctx.failed.has(homeserver)) {
        giveUp();
        return;
      }
      const { failure } = await store.readHomeserverState(homeserver);
      if (failure !== null && failure.retryAt > now()) {
        facts.failed(homeserver, failure.retryAt);
        markFailed(ctx, homeserver);
        giveUp();
        return;
      }
      let stopped = false;
      const worker = async () => {
        for (let item = queue.pop(); item !== undefined && !stopped; item = queue.pop()) {
          try {
            await fill(item);
          } catch (error) {
            stopped = true;
            throw error;
          } finally {
            settled(item);
          }
        }
      };
      const read = await tryHomeserver(ctx, homeserver, async () => {
        await Promise.all(Array.from({ length: options.homeserverConcurrency }, worker));
      });
      if (!read) giveUp();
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
        const counts = absences.get(scope.homeserver) ?? { missing: 0, mismatched: 0 };
        if (body.mismatch) counts.mismatched += 1;
        else counts.missing += 1;
        absences.set(scope.homeserver, counts);
        noteAbsent(item);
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
    queued.add(untried);
    try {
      // Until a read of the store finds nothing more to try and nothing is being fetched.
      while ((await read()) || drains.size > 0) await Promise.all([...drains.values()]);
    } finally {
      fills.delete(wake);
      queued.delete(untried);
    }
    if (errors.length > 0) throw errors[0];
    // What the store still lists once nothing more could be tried: absent, or on a homeserver that failed.
    const failing = new Set(last.map(({ scope }) => scope.homeserver));
    return {
      fetched,
      remaining: last.length,
      failedHomeservers: [...failing],
      absent: [...absences].map(([homeserver, counts]) => ({ homeserver, ...counts })),
    };
  }

  async function fetchHistory(
    ctx: OperationContext,
    scope: ScopeKey,
    limit: number,
    fromMs: number | null,
  ): Promise<number> {
    const id = scopeId(scope);
    const timeOf = ({ record }: UnfilledRecord<D>) => domain.timeOfPath(record.path) ?? BigInt(0);
    const from = fromMs === null ? null : BigInt(Math.floor(fromMs)) * BigInt(1000);
    const items = (await listed())
      .filter(
        (item) =>
          scopeId(item.scope) === id &&
          historyOf(item) &&
          (from === null || timeOf(item) >= from) &&
          (absent.get(keyOf(item))?.retryAt ?? 0) <= now(),
      )
      .sort((a, b) => (timeOf(a) > timeOf(b) ? -1 : timeOf(a) < timeOf(b) ? 1 : 0))
      .slice(0, limit);
    const got: Array<{ item: UnfilledRecord<D>; data: D }> = [];
    const unusable: UnfilledRecord<D>[] = [];
    await mapLimit(items, options.homeserverConcurrency, async (item) => {
      const body = await bodyOf(ctx, scope.homeserver, scope.author, item.record);
      if (body.kind === 'data') got.push({ item, data: body.data });
      else if (body.kind === 'unusable') unusable.push(item);
      else noteAbsent(item);
    });
    // One epoch per scope: its records are listed together.
    const epoch = items[0]?.epoch;
    if (epoch !== undefined && got.length + unusable.length > 0) {
      await commit(
        {
          readAt: [{ homeserver: scope.homeserver, epoch }],
          recordData: got.map(({ item: { record }, data }) => ({
            scope: scopeOf(scope),
            path: record.path,
            cursor: record.cursor,
            data,
          })),
          unfillable: unusable.map(({ record }) => ({
            scope: scopeOf(scope),
            path: record.path,
            cursor: record.cursor,
          })),
        },
        { scopes: got.length > 0 ? [scopeOf(scope)] : [], seeds: [] },
      );
    }
    return items.length;
  }

  return {
    noteRuns,
    hydrate,
    fetchHistory,
    progress() {
      const total = new Set(tried);
      for (const keys of queued) for (const key of keys) total.add(key);
      return { total: total.size, done: tried.size };
    },
    restartProgress() {
      tried = new Set();
    },
  };
}
