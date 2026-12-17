import { mapLimit, timerSchedule, whenIdle, yieldIfSpent } from './concurrency';
import { contextOf, type OperationContext } from './crawler.context';
import type { Facts } from './crawler.facts';
import type { Requests } from './crawler.request';
import type { Count, CrawlerOptions, HydrateResult, StoreChange } from './crawler.types';
import type { Domain } from './domain.types';
import { readHeld } from './held';
import { isHistory } from './history';
import { HomeserverUnreachableError } from './indexer.errors';
import type { Cursor, Run } from './indexer.types';
import { leavesFiles, scopeId, scopeOf } from './store.helpers';
import type { IndexStore, ScopeKey, StoreBatch, UnfilledAfter, UnfilledRecord } from './store.types';

/**
 * A fill commits its files in batches of this many, or what arrived this long after the first, on the main thread's own
 * timer whatever clock the crawl reads: a commit per file made a store transaction and a view update per file.
 */
const FILL_BATCH_FILES = 64;
const FILL_BATCH_MS = 100;

/** Records read from the store at once. */
const PAGE_FILES = 500;

/**
 * Files queued per homeserver at most: a read of the store queues the newest it lists, the next read the next ones, so
 * a fill of tens of thousands holds a few pages of them, never the list.
 */
const QUEUE_FILES = 1024;

/** A file that answered 404 is asked again after this, doubling per answer up to `ABSENT_MAX_MS`. */
const ABSENT_FIRST_MS = 60 * 1000;
const ABSENT_MAX_MS = 30 * 60 * 1000;

interface FillDeps<D> {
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

/** A page of what the store lists to fetch, and where the next starts: `null` after the last. */
interface Page<A, D> {
  items: UnfilledRecord<D>[];
  next: A | null;
}

const keyOf = <D>({ scope, record }: UnfilledRecord<D>) =>
  JSON.stringify([scopeId(scope), record.path, String(record.cursor)]);

/**
 * At most `capacity` items, the ones `rank` puts highest: `add` returns the item it leaves out, the new one or the lowest
 * held, and `pop` takes the highest. Kept sorted, as the capacity is small and the items many.
 */
function newest<T>(capacity: number, rank: (item: T) => bigint) {
  const items: T[] = [];
  const indexOf = (value: bigint) => {
    let low = 0;
    let high = items.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (rank(items[mid]) < value) low = mid + 1;
      else high = mid;
    }
    return low;
  };
  return {
    add(item: T): T | undefined {
      if (items.length === capacity && rank(item) <= rank(items[0])) return item;
      items.splice(indexOf(rank(item)), 0, item);
      return items.length > capacity ? items.shift() : undefined;
    },
    pop: (): T | undefined => items.pop(),
    get size() {
      return items.length;
    },
  };
}

type Newest<T> = ReturnType<typeof newest<T>>;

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
   * Files tried since the count started, and per running fill the files it found to fetch and has not tried: the count
   * is their sum, numbers kept as files are found and tried, never a list of them.
   */
  let tried = 0;
  const untried = new Set<() => number>();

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
    const stale: Array<{ key: string; scope: ScopeKey; stamp: string }> = [];
    for (const [key, scope] of authors) {
      const stamp = groupScopes(scope)
        .map((one) => stamps.get(scopeId(one)) ?? 0)
        .join(',');
      const known = reads.get(key);
      if (known !== undefined && known.stamps === stamp) out.set(key, known.reads);
      else stale.push({ key, scope, stamp });
    }
    const made = await readsOf(
      stale.map(({ scope }) => scope),
      [],
    );
    stale.forEach(({ key, stamp }, i) => {
      reads.set(key, { stamps: stamp, reads: made[i] });
      out.set(key, made[i]);
    });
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

  /** Pages of what the store lists to fetch: of these scopes, or all of it for `undefined`, in the store's order. */
  const pagesOf =
    (scopes?: readonly ScopeKey[]) =>
    (after: UnfilledAfter | null): Promise<Page<UnfilledAfter, D>> =>
      store.readUnfilled(scopes, { after, limit: PAGE_FILES });

  /** Pages of what the store lists to fetch on the homeserver under the cursor, newest first. */
  const newestOf =
    (homeserver: string, below: Cursor) =>
    async (after: Cursor | null): Promise<Page<Cursor, D>> => {
      const items = await store.readUnfilledNewest(homeserver, after ?? below, PAGE_FILES);
      return { items, next: items.length < PAGE_FILES ? null : items[items.length - 1].record.cursor };
    };

  /**
   * What the store lists to fetch that the domain needs a file for and reads (`readsFile`), of the scopes on the
   * homeserver each author's records are read from (`heldOnOf`), history included: the scopes answers serve. Another
   * is read by nothing until an eviction drops it, and its files would fail for good. A page of the store at a time;
   * only a read of all of it (`whole`) says what the store no longer lists.
   */
  async function* listed<A>(
    read: (after: A | null) => Promise<Page<A, D>>,
    whole: boolean,
  ): AsyncGenerator<UnfilledRecord<D>[]> {
    const authors = new Set<string>();
    const absentListed = new Set<string>();
    let after: A | null = null;
    do {
      const page = await read(after);
      after = page.next;
      const needed = page.items.filter(({ record }) => domain.needsBody(record.path) !== null);
      const held = await readHeld(
        store,
        needed.map(({ scope }) => scope.author),
      );
      const served = needed.filter(({ scope }) => held.get(scope.author)?.heldOn === scope.homeserver);
      const readsBy = await readsOfAll(served.map(({ scope }) => scope));
      const kept = served.filter(({ scope, record }) => readsBy.get(readsKey(scope))?.(record.path) ?? true);
      for (const item of kept) {
        authors.add(readsKey(item.scope));
        if (absent.size > 0 && absent.has(keyOf(item))) absentListed.add(keyOf(item));
      }
      yield kept;
    } while (after !== null);
    if (whole) {
      for (const key of reads.keys()) if (!authors.has(key)) reads.delete(key);
      for (const key of absent.keys()) if (!absentListed.has(key)) absent.delete(key);
    }
  }
  async function hydrate(signal?: AbortSignal): Promise<HydrateResult> {
    // Its files show after what a scope sync reads, which a page waits on: it takes the slots the crawls leave.
    const ctx = contextOf(signal, 'idle');
    /** Per homeserver, files that answered 404 and files whose bytes were not their event's. */
    const absences = new Map<string, { missing: number; mismatched: number }>();
    /**
     * The files queued, fetching or fetched and not committed, by key, each with whether it counts as untried: a read
     * of the store skips them while it still lists them.
     */
    const taken = new Map<string, { counted: boolean }>();
    /** Per scope, the files the last read of it found to fetch that are not taken, and their sum with those taken. */
    const waiting = new Map<string, number>();
    const pending = { waiting: 0, taken: 0 };
    const mine = () => pending.waiting + pending.taken;
    untried.add(mine);
    /** Per homeserver, the newest files to fetch first: a tag names its post only in its file. */
    const queues = new Map<string, Newest<UnfilledRecord<D>>>();
    const drains = new Map<string, Promise<void>>();
    const errors: unknown[] = [];
    let fetched = 0;
    /** What the last read of all of it listed, history aside: how many, on which homeservers. */
    let last = { remaining: 0, homeservers: new Set<string>() };

    const setWaiting = (id: string, count: number) => {
      pending.waiting += count - (waiting.get(id) ?? 0);
      if (count === 0) waiting.delete(id);
      else waiting.set(id, count);
    };
    /** Files let go of while a read runs: a page it read before may still list them. */
    const recent = new Set<string>();
    const release = (item: UnfilledRecord<D>, triedIt: boolean) => {
      const key = keyOf(item);
      const held = taken.get(key);
      if (held === undefined) return;
      taken.delete(key);
      if (triedIt && reading !== null) recent.add(key);
      if (held.counted) pending.taken -= 1;
      // Tried, it counts once; one left untried goes back to waiting for the next read.
      if (triedIt && held.counted) tried += 1;
      if (!triedIt && held.counted) setWaiting(scopeId(item.scope), (waiting.get(scopeId(item.scope)) ?? 0) + 1);
    };
    /** Takes a file tried out of the untried count; it stays taken until its batch commits, as the store lists it. */
    const settled = (item: UnfilledRecord<D>) => {
      const held = taken.get(keyOf(item));
      if (held === undefined || !held.counted) return;
      held.counted = false;
      pending.taken -= 1;
      tried += 1;
    };

    const queueOf = (homeserver: string) => {
      let queue = queues.get(homeserver);
      if (queue === undefined) {
        queue = newest<UnfilledRecord<D>>(QUEUE_FILES, ({ record }) => record.cursor);
        queues.set(homeserver, queue);
      }
      return queue;
    };
    /** Queues the file; one the full queue leaves out, it or an older one, waits for a later read and is returned. */
    const enqueue = (item: UnfilledRecord<D>, counted: boolean): UnfilledRecord<D> | undefined => {
      taken.set(keyOf(item), { counted });
      if (counted) pending.taken += 1;
      const out = queueOf(item.scope.homeserver).add(item);
      if (out !== undefined) release(out, false);
      startDrain(item.scope.homeserver);
      return out;
    };

    /**
     * Reads the store and queues the newest it lists that is not taken and is due; whether it queued any. All of it at
     * the start and the end, in between the scopes commits left files in since, and, as a homeserver's queue runs low,
     * its next newest under the ones it left out: a read costs what changed or what is queued, and holds a page and
     * the queues.
     */
    let reading: Promise<boolean> | null = null;
    let again = false;
    let whole = true;
    const noted = new Map<string, ScopeKey>();
    /** Per homeserver, the cursor under which a read left listed files out of its queue. */
    const below = new Map<string, Cursor>();
    /** Per homeserver whose queue ran low, the cursor its next read starts under. */
    const low = new Map<string, Cursor>();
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
          // A read of all of it reads on for every homeserver too.
          const going = scopes === undefined ? [] : [...low];
          low.clear();
          if (scopes !== undefined && scopes.length === 0 && going.length === 0) continue;
          recent.clear();
          const counts = new Map<string, number>();
          const remaining = { remaining: 0, homeservers: new Set<string>() };
          const found = new Map<string, Newest<UnfilledRecord<D>>>();
          // A scope a commit named may list what reading on lists too.
          const seen = going.length > 0 ? new Set<string>() : null;
          /** Per homeserver, the newest cursor this read left out of its queue. */
          const left = new Map<string, Cursor>();
          const leave = (homeserver: string, cursor: Cursor) => {
            if (cursor >= (left.get(homeserver) ?? cursor)) left.set(homeserver, cursor);
          };
          const foundOn = (homeserver: string) => {
            let best = found.get(homeserver);
            if (best === undefined) {
              best = newest<UnfilledRecord<D>>(QUEUE_FILES, ({ record }) => record.cursor);
              found.set(homeserver, best);
            }
            return best;
          };
          /** Whether the item is one to queue; `counting` counts it among the files waiting of its scope. */
          const due = (item: UnfilledRecord<D>, counting: boolean) => {
            // History is a backfill's to fetch.
            if (historyOf(item)) return false;
            const { homeserver } = item.scope;
            if (counting) {
              remaining.remaining += 1;
              remaining.homeservers.add(homeserver);
            }
            const key = keyOf(item);
            if (
              seen?.has(key) ||
              taken.has(key) ||
              recent.has(key) ||
              ctx.failed.has(homeserver) ||
              (absent.get(key)?.retryAt ?? 0) > now()
            )
              return false;
            seen?.add(key);
            // A file that answered 404 before was tried: asking again counts nothing a person waits on.
            if (counting && !absent.has(key)) {
              counts.set(scopeId(item.scope), (counts.get(scopeId(item.scope)) ?? 0) + 1);
            }
            return true;
          };
          if (scopes === undefined || scopes.length > 0) {
            for await (const page of listed(pagesOf(scopes), scopes === undefined)) {
              for (const item of page) {
                if (!due(item, true)) continue;
                const out = foundOn(item.scope.homeserver).add(item);
                if (out !== undefined) leave(item.scope.homeserver, out.record.cursor);
              }
              await yieldIfSpent();
            }
          }
          // Read on under what was left out, the newest first, as far as the queue has room; counted when listed whole.
          for (const [homeserver, under] of going) {
            const best = foundOn(homeserver);
            let full = false;
            for await (const page of listed(newestOf(homeserver, under), false)) {
              for (const item of page) {
                full = best.size + queueOf(homeserver).size >= QUEUE_FILES;
                if (full) {
                  leave(homeserver, item.record.cursor);
                  break;
                }
                if (due(item, false)) best.add(item);
              }
              if (full) break;
              await yieldIfSpent();
            }
          }
          if (scopes === undefined) {
            last = remaining;
            below.clear();
            for (const id of [...waiting.keys()]) if (!counts.has(id)) setWaiting(id, 0);
          } else {
            for (const scope of scopes) if (!counts.has(scopeId(scope))) setWaiting(scopeId(scope), 0);
          }
          for (const [id, count] of counts) setWaiting(id, count);
          for (const best of found.values()) {
            for (let item = best.pop(); item !== undefined; item = best.pop()) {
              const counted = !absent.has(keyOf(item));
              if (counted) setWaiting(scopeId(item.scope), (waiting.get(scopeId(item.scope)) ?? 1) - 1);
              const out = enqueue(item, counted);
              if (out !== undefined) leave(out.scope.homeserver, out.record.cursor);
              queued = true;
            }
          }
          for (const [homeserver, cursor] of left) {
            const under = cursor + BigInt(1);
            if (under > (below.get(homeserver) ?? under - BigInt(1))) below.set(homeserver, under);
          }
        } while (again);
        return queued;
      })().finally(() => {
        reading = null;
      });
      return reading;
    };

    /** Until no read runs and no drain fetches. */
    const quiet = async () => {
      while (reading !== null || drains.size > 0) {
        await reading?.catch(() => false);
        await Promise.all([...drains.values()]);
      }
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
      // Tried, as far as the count goes: a later call asks them again.
      const giveUp = () => {
        for (let item = queue.pop(); item !== undefined; item = queue.pop()) release(item, true);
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
      // Nobody waits for these files: they start in an idle period, so the page's own work goes first. The workers
      // waiting share one, and start side by side as they would without it.
      let idle: Promise<void> | null = null;
      const idlePeriod = () => {
        idle ??= whenIdle(ctx.signal).finally(() => {
          idle = null;
        });
        return idle;
      };
      const worker = async () => {
        while (queue.size > 0 && !stopped && errors.length === 0) {
          await idlePeriod();
          if (stopped || errors.length > 0) break;
          const item = queue.pop();
          if (item === undefined) break;
          // Running low with more listed than it held: the next ones are read while these are fetched.
          const under = below.get(homeserver);
          if (queue.size < QUEUE_FILES / 4 && under !== undefined) {
            below.delete(homeserver);
            low.set(homeserver, under);
            void read().catch((error: unknown) => errors.push(error));
          }
          let landing = false;
          try {
            landing = await fill(item);
          } catch (error) {
            stopped = true;
            throw error;
          } finally {
            if (landing) settled(item);
            else release(item, true);
          }
        }
      };
      const answered = await tryHomeserver(ctx, homeserver, async () => {
        await Promise.all(Array.from({ length: options.homeserverConcurrency }, worker));
      });
      if (!answered) giveUp();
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
     * Commits the files fetched in batches, one at a time, each in an idle period, taking every file that arrived until it
     * began: every store call of a request someone waits for queues behind one batch at most, and a view rebuilt on a
     * batch has only it to take in. Per homeserver and epoch, so a restore found meanwhile refuses only the files read
     * before it.
     */
    async function commitBatches(): Promise<void> {
      while (batchDue && fetchedFiles.length > 0) {
        // In an idle period, as their fetches: what came while it waited lands with them.
        await whenIdle();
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
          } finally {
            for (const { item } of group) release(item, true);
          }
        }
        // What arrived meanwhile is due once its own batch is.
        if (fetchedFiles.length >= FILL_BATCH_FILES) batchDue = true;
        else if (fetchedFiles.length > 0) cancelBatch ??= timerSchedule(commitDue, FILL_BATCH_MS);
      }
    }

    /** Fetches the file; whether its data waits in a batch to commit. */
    async function fill(item: UnfilledRecord<D>): Promise<boolean> {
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
        return false;
      }
      if (body.kind === 'absent') {
        const counts = absences.get(scope.homeserver) ?? { missing: 0, mismatched: 0 };
        if (body.mismatch) counts.mismatched += 1;
        else counts.missing += 1;
        absences.set(scope.homeserver, counts);
        noteAbsent(item);
        return false;
      }
      if (body.kind === 'unusable') {
        await commit(
          {
            readAt: [{ homeserver: scope.homeserver, epoch: item.epoch }],
            unfillable: [{ scope: scopeOf(scope), path: record.path, cursor: record.cursor }],
          },
          { scopes: [], seeds: [] },
        );
        return false;
      }
      // Committed even when the call stops meanwhile, so a stopped call keeps every file it got.
      noteFetched(item, body.data);
      return true;
    }

    const wake = (scopes: readonly ScopeKey[]) => {
      for (const scope of scopes) noted.set(scopeId(scope), scope);
      void read().catch((error: unknown) => errors.push(error));
    };
    fills.add(wake);
    try {
      // Until a read of all the store lists finds nothing more to try and nothing is being fetched. What was fetched
      // lands before the store is read again, as it lists those files until then.
      for (let more = await read(true); (more || drains.size > 0) && errors.length === 0; more = await read(true)) {
        while ((more || drains.size > 0) && errors.length === 0) {
          await Promise.all([...drains.values()]);
          await commitDue();
          more = await read();
        }
      }
    } finally {
      fills.delete(wake);
      // A read a commit woke may have queued files after the loop last looked: they are this call's to fetch and count.
      await quiet();
      untried.delete(mine);
      await commitDue();
    }
    if (errors.length > 0) throw errors[0];
    // What the store still lists once nothing more could be tried: absent, or on a homeserver that failed.
    return {
      fetched,
      remaining: last.remaining,
      failedHomeservers: [...last.homeservers],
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
    const due = newest<UnfilledRecord<D>>(limit, timeOf);
    for await (const page of listed(pagesOf([scope]), false)) {
      for (const item of page) {
        const wanted =
          scopeId(item.scope) === id &&
          historyOf(item) &&
          (from === null || timeOf(item) >= from) &&
          (absent.get(keyOf(item))?.retryAt ?? 0) <= now();
        if (wanted) due.add(item);
      }
      await yieldIfSpent();
    }
    const items: UnfilledRecord<D>[] = [];
    for (let item = due.pop(); item !== undefined; item = due.pop()) items.push(item);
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
    progress: () => ({ total: tried + [...untried].reduce((sum, count) => sum + count(), 0), done: tried }),
    restartProgress() {
      tried = 0;
    },
  };
}
