import { filterInSlices, mapLimit, timerSchedule, yieldIfSpent, yieldToBrowser } from './concurrency';
import { contextOf, type OperationContext } from './crawler.context';
import type { Facts } from './crawler.facts';
import type { Requests } from './crawler.request';
import type { Count, CrawlerOptions, HydrateResult, StoreChange } from './crawler.types';
import type { Domain } from './domain.types';
import { createHeap, type Heap } from './heap';
import { readHeld } from './held';
import { isHistory } from './history';
import { HomeserverUnreachableError } from './indexer.errors';
import type { Run } from './indexer.types';
import { leavesFiles, scopeId, scopeOf } from './store.helpers';
import type { IndexStore, ScopeKey, StoreBatch, UnfilledRecord } from './store.types';

/**
 * A fill commits its files in batches of this many, or what arrived this long after the first, on the main thread's own
 * timer whatever clock the crawl reads: a commit per file made a store transaction and a view update per file.
 */
const FILL_BATCH_FILES = 64;
const FILL_BATCH_MS = 100;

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
  /** The fills running, each told the scopes where a commit left records without files. */
  const fills = new Set<(scopes: readonly ScopeKey[]) => void>();
  /**
   * The files tried since the count started, by key, and the files a running fill queued and has not tried, each with
   * how many running fills queued it: the count is their sizes, read without going through either.
   */
  let tried = new Set<string>();
  const untried = new Map<string, number>();
  const countQueued = (key: string) => {
    if (!tried.has(key)) untried.set(key, (untried.get(key) ?? 0) + 1);
  };
  const uncountQueued = (key: string) => {
    const fills = untried.get(key);
    if (fills === undefined) return;
    if (fills > 1) untried.set(key, fills - 1);
    else untried.delete(key);
  };

  const startMs = deps.windowStart;
  const historyOf = ({ scope, record }: UnfilledRecord<D>) => isHistory(domain, scope.group, record.path, startMs());

  /**
   * Per author and homeserver, which of their files the domain reads, with the stamps of their scopes it was made of:
   * a commit of any tab, a crawl's or saved files', stamps a scope it changes, so a stamp still the same says the same.
   */
  const reads = new Map<string, { stamps: string; reads: (path: string) => boolean }>();
  const readsKey = ({ author, homeserver }: ScopeKey) => JSON.stringify([author, homeserver]);

  /** Which files of each of these authors the domain reads, read again only for an author whose scopes changed. */
  async function readsOfAll(scopes: readonly ScopeKey[]): Promise<Map<string, (path: string) => boolean>> {
    const authors = new Map(scopes.map((scope): [string, ScopeKey] => [readsKey(scope), scope]));
    const groupScopes = (scope: ScopeKey) => domain.groups.map(({ id }) => ({ ...scope, group: id }));
    const { stamps } = await store.exportScopes([...authors.values()].flatMap(groupScopes), { runs: false });
    const out = new Map<string, (path: string) => boolean>();
    for (const [key, scope] of authors) {
      const stamp = groupScopes(scope)
        .map((one) => stamps.get(scopeId(one)) ?? 0)
        .join(',');
      const known = reads.get(key);
      if (known !== undefined && known.stamps === stamp) {
        out.set(key, known.reads);
        continue;
      }
      const made = await readsOf(scope.author, scope.homeserver, []);
      reads.set(key, { stamps: stamp, reads: made });
      out.set(key, made);
      await yieldIfSpent();
    }
    for (const key of reads.keys()) if (!authors.has(key)) reads.delete(key);
    return out;
  }

  function noteRuns(runs: readonly Run<D>[]): boolean {
    const left = leavesFiles(domain, runs, startMs());
    if (left) {
      const scopes = [...new Map(runs.map((run): [string, ScopeKey] => [scopeId(run), scopeOf(run)])).values()];
      for (const wake of fills) wake(scopes);
    }
    return left;
  }

  /**
   * What the store lists to fetch that the domain needs a file for and reads (`readsFile`), of the scopes on the
   * homeserver each author's records are read from (`heldOnOf`), history included: the scopes answers serve. Another
   * is read by nothing until an eviction drops it, and its files would fail for good.
   */
  async function listed(scopes?: readonly ScopeKey[]): Promise<UnfilledRecord<D>[]> {
    const needed = await filterInSlices(
      await store.readUnfilled(scopes),
      ({ record }) => domain.needsBody(record.path) !== null,
    );
    const held = await readHeld(
      store,
      needed.map(({ scope }) => scope.author),
    );
    const served = needed.filter(({ scope }) => held.get(scope.author)?.heldOn === scope.homeserver);
    const readsBy = await readsOfAll(served.map(({ scope }) => scope));
    const items = await filterInSlices(
      served,
      ({ scope, record }) => readsBy.get(readsKey(scope))?.(record.path) ?? true,
    );
    // Only a read of all of it says which 404s the store no longer lists.
    if (scopes === undefined && absent.size > 0) {
      const keys = new Set<string>();
      for (const item of items) {
        keys.add(keyOf(item));
        await yieldIfSpent();
      }
      for (const key of absent.keys()) if (!keys.has(key)) absent.delete(key);
    }
    return items;
  }

  async function hydrate(signal?: AbortSignal): Promise<HydrateResult> {
    // Its files show after what a scope sync reads, which a page waits on: it takes the slots the crawls leave.
    const ctx = contextOf(signal, 'idle');
    // Told with the next request's stats, or the fill's end: never a status of its own.
    const mine = new Set<string>();
    const settled = (item: UnfilledRecord<D>) => {
      const key = keyOf(item);
      mine.delete(key);
      // Tried, it counts once, whichever fills queued it.
      untried.delete(key);
      tried.add(key);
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

    /**
     * Reads the store and queues what it lists that this call has not tried and is due; whether it queued any. All of it
     * at the start and the end, in between only the scopes commits left files in since: a read costs what changed.
     */
    let reading: Promise<boolean> | null = null;
    let again = false;
    let whole = true;
    const noted = new Map<string, ScopeKey>();
    const read = (all = false): Promise<boolean> => {
      whole = whole || all;
      if (reading !== null) {
        again = true;
        return reading;
      }
      reading = (async () => {
        let queued = false;
        do {
          again = false;
          const scopes = whole ? undefined : [...noted.values()];
          whole = false;
          noted.clear();
          if (scopes !== undefined && scopes.length === 0) continue;
          // History is a backfill's to fetch.
          const found = await filterInSlices(await listed(scopes), (item) => !historyOf(item));
          if (scopes === undefined) last = found;
          const keys: string[] = [];
          // Named a slice at a time, then queued in one go: the queue takes them newest first, all of them.
          for (const item of found) {
            keys.push(keyOf(item));
            await yieldIfSpent();
          }
          for (const [i, item] of found.entries()) {
            const key = keys[i];
            if (listedKeys.has(key) || (absent.get(key)?.retryAt ?? 0) > now()) continue;
            listedKeys.add(key);
            // A file that answered 404 before was tried: asking again counts nothing a person waits on.
            if (!absent.has(key) && !mine.has(key)) {
              mine.add(key);
              countQueued(key);
            }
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
        for (let item = queue.pop(); item !== undefined && !stopped && errors.length === 0; item = queue.pop()) {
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

    /** Files fetched and not committed yet, and the real time the first of them arrived. */
    let fetchedFiles: Array<{ item: UnfilledRecord<D>; data: D }> = [];
    let committing: Promise<void> | null = null;
    let batchDue = false;
    let cancelBatch: (() => void) | null = null;

    /** Commits the files fetched once a batch is due: `FILL_BATCH_FILES` of them, `FILL_BATCH_MS` after the first. */
    function noteFetched(item: UnfilledRecord<D>, data: D) {
      fetchedFiles.push({ item, data });
      if (fetchedFiles.length >= FILL_BATCH_FILES) commitDue();
      else cancelBatch ??= timerSchedule(commitDue, FILL_BATCH_MS);
    }

    function commitDue(): Promise<void> {
      batchDue = true;
      committing ??= commitBatches().finally(() => {
        committing = null;
      });
      return committing;
    }

    /**
     * Commits the files fetched in batches, one at a time, each taking every file that arrived until it began, then lets
     * the browser take input before the next: every store call of a request someone waits for queues behind one batch at
     * most, and a view rebuilt on a batch has only it to take in. Per homeserver and epoch, so a restore found meanwhile
     * refuses only the files read before it.
     */
    async function commitBatches(): Promise<void> {
      while (batchDue && fetchedFiles.length > 0) {
        batchDue = false;
        cancelBatch?.();
        cancelBatch = null;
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
            // on nothing. A stale commit: a restore dropped the records these files belong to.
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
            if (landed) fetched += group.length;
          } catch (error) {
            errors.push(error);
          }
        }
        // What arrived meanwhile is due once its own batch is; the browser takes input before it commits.
        if (fetchedFiles.length >= FILL_BATCH_FILES) batchDue = true;
        else if (fetchedFiles.length > 0) cancelBatch ??= timerSchedule(commitDue, FILL_BATCH_MS);
        if (batchDue) await yieldToBrowser();
      }
    }

    async function fill(item: UnfilledRecord<D>): Promise<void> {
      const { scope, record } = item;
      const startedAt = now();
      let body: Awaited<ReturnType<typeof bodyOf>>;
      try {
        body = await bodyOf(ctx, scope.homeserver, scope.author, record);
      } catch (error) {
        // While its homeserver answers the others, a file that keeps failing costs that file: it stays listed and is
        // asked again later, as one that answered 404. A homeserver that answers nothing fails as a whole.
        if (!(error instanceof HomeserverUnreachableError) || !facts.answeredSince(scope.homeserver, startedAt)) {
          throw error;
        }
        noteAbsent(item);
        return;
      }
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
      noteFetched(item, body.data);
    }

    const wake = (scopes: readonly ScopeKey[]) => {
      for (const scope of scopes) noted.set(scopeId(scope), scope);
      void read().catch((error: unknown) => errors.push(error));
    };
    fills.add(wake);
    try {
      // Until a read of all the store lists finds nothing more to try and nothing is being fetched. What was fetched
      // lands before the store is read again, as it lists those files until then.
      for (let more = await read(true); more || drains.size > 0; more = await read(true)) {
        while (more || drains.size > 0) {
          await Promise.all([...drains.values()]);
          await commitDue();
          more = await read();
        }
      }
    } finally {
      fills.delete(wake);
      for (const key of mine) uncountQueued(key);
      await commitDue();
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
    const items = (
      await filterInSlices(
        await listed([scope]),
        (item) =>
          scopeId(item.scope) === id &&
          historyOf(item) &&
          (from === null || timeOf(item) >= from) &&
          (absent.get(keyOf(item))?.retryAt ?? 0) <= now(),
      )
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
    progress: () => ({ total: tried.size + untried.size, done: tried.size }),
    restartProgress() {
      tried = new Set();
    },
  };
}
