import { type ActivityCounts, whileOpen } from './activity';
import { mapLimit, type RequestGate, type Schedule, throwIfAborted, withDeadline } from './concurrency';
import { type Counter, type OperationContext } from './crawler.context';
import type { Facts } from './crawler.facts';
import type { CrawlerOptions } from './crawler.types';
import type { Domain } from './domain.types';
import { isHistory } from './history';
import {
  HomeserverUnreachableError,
  IndexerAbortedError,
  InvalidIndexInputError,
  RateLimitedError,
  RequestTimeoutError,
} from './indexer.errors';
import type { Entry, MergedRuns, RecordEntry, Run } from './indexer.types';
import type { ReadPage } from './paging';
import { readScopesOf } from './readScopes';
import { markOf } from './store.helpers';
import type { IndexStore, ScopeKey, StoreBatch } from './store.types';
import { isOnTime, type TimeSample } from './timeTable';
import type { AuthoredStreamEvent, IndexerTransport } from './transport.types';

const BACKOFF_BASE_MS = 60 * 1000;
const BACKOFF_MAX_MS = 30 * 60 * 1000;
/** Waits before retrying a request that failed: doubling per retry of it, up to the max. */
const RETRY_FIRST_WAIT_MS = 1000;
const RETRY_MAX_WAIT_MS = 8 * 1000;
const RETRIES = 3;
/** Attempts of one request at most, however many of them other answers of its homeserver excused. */
const MAX_ATTEMPTS = 8;
const MICROS_PER_MS = BigInt(1000);
/**
 * Deadline of one stream read or file fetch. Past it the call's signal aborts and the request fails like one to an
 * unreachable homeserver, so a transport whose request never settles cannot stall a crawl.
 */
const REQUEST_TIMEOUT_MS = 30 * 1000;

/** An author on the homeserver their records are read from. */
interface Author {
  author: string;
  homeserver: string;
}

/** The homeserver routes the crawler calls: the event stream, public files and the user's own index files. */
export type Route = 'stream' | 'file' | 'index';

interface RequestDeps<D> {
  transport: IndexerTransport;
  store: IndexStore<D>;
  domain: Domain<D>;
  now: () => number;
  wait: (ms: number, signal?: AbortSignal) => Promise<void>;
  schedule: Schedule;
  options: CrawlerOptions;
  /** Where the window starts now (ms): a record its path dates earlier is history. */
  windowStart: () => number;
  gate: RequestGate;
  count: (counter: Counter, by?: number) => void;
  activity: (kind: keyof ActivityCounts, by: number) => void;
  /** Hears each request sent (`1`) and settled (`-1`). */
  opened: (by: 1 | -1) => void;
  markFailed: (ctx: OperationContext, homeserver: string) => void;
  facts: Facts;
}

/**
 * What fetching a record's file found: its `data`; `absent`, a 404 (`mismatch` false) or other bytes than its event
 * wrote, which prove nothing while the newest event of the path is a PUT; or `unusable`, bytes that can never be the
 * record's: too large or no valid record.
 */
export type Body<D> = { kind: 'data'; data: D } | { kind: 'absent'; mismatch: boolean } | { kind: 'unusable' };

const MISSING = Object.freeze({ kind: 'absent' as const, mismatch: false });
const MISMATCH = Object.freeze({ kind: 'absent' as const, mismatch: true });
const UNUSABLE = Object.freeze({ kind: 'unusable' as const });

/** A record whose file can never be its data, which a commit takes off the list of files to fetch. */
export type Unfillable = NonNullable<StoreBatch<unknown>['unfillable']>[number];

export const unfillableOf = <D>(run: Run<D>, record: RecordEntry<D>): Unfillable => ({
  scope: { author: run.author, homeserver: run.homeserver, group: run.group },
  path: record.path,
  cursor: record.cursor,
});

/** What a failed request says: the transport's own error under the crawler's, which names only the homeserver. */
const messageOf = (error: unknown): string => {
  const cause = error instanceof Error ? error.cause : undefined;
  if (cause instanceof Error) return cause.message;
  return error instanceof Error ? error.message : String(error);
};

/** How the crawler asks homeservers: each request retried, each failure kept to its homeserver. */
export interface Requests<D> {
  reader(ctx: OperationContext, homeserver: string, paths: string[], limit: number): ReadPage;
  tryHomeserver(ctx: OperationContext, homeserver: string, work: () => Promise<void>): Promise<boolean>;
  bodyOf(ctx: OperationContext, homeserver: string, author: string, record: RecordEntry<D>): Promise<Body<D>>;
  /**
   * `read` are runs of the same authors read beside these, not committed yet, which say which files are read too.
   * The records whose file can never be theirs, for the commit of the runs to take off the list.
   */
  attachBodies(ctx: OperationContext, runs: readonly Run<D>[], read?: readonly Run<D>[]): Promise<Unfillable[]>;
  /**
   * Which of each author's files on the homeserver the domain reads (`filesRead`), in the order asked: from `runs` of
   * theirs in hand and their stored scopes of the domain's groups, the scope group's first, each read only once the
   * domain asks. A group's scopes of every author asking are read together: a read per author and group, each queued
   * behind the store's writes, held up every round of a window.
   */
  readsOf(authors: readonly Author[], runs: readonly Run<D>[]): Promise<Array<(path: string) => boolean>>;
  /**
   * One request to the homeserver on the route, under `timeoutMs`, for work its caller does again later: a failure is
   * not retried, a 429 is, once the gate opens the route again, up to `RETRIES` times.
   */
  send<T>(
    ctx: OperationContext,
    homeserver: string,
    route: Route,
    timeoutMs: number,
    request: (signal: AbortSignal) => Promise<T>,
  ): Promise<T>;
}

export function createRequests<D>(deps: RequestDeps<D>): Requests<D> {
  const {
    transport,
    store,
    domain,
    now,
    wait,
    schedule,
    options,
    windowStart,
    gate,
    count,
    activity,
    opened,
    markFailed,
    facts,
  } = deps;

  /**
   * Runs a request to the homeserver, retrying a 429 or a failure: a 429 once the gate opens its route again, a failure
   * after a wait that doubles per retry of this request. It gives up once `RETRIES` retries failed while the homeserver
   * answered no other request, or after `MAX_ATTEMPTS`: a homeserver that keeps answering others is busy, not down, and
   * the gate slows its route instead. So only a homeserver that stops answering fails, and only a busy one is slowed.
   */
  async function attempt<T>(
    ctx: OperationContext,
    homeserver: string,
    route: Route,
    request: () => Promise<T>,
  ): Promise<T> {
    let unexcused = 0;
    for (let tries = 1; ; tries += 1) {
      throwIfAborted(ctx.signal);
      const startedAt = now();
      try {
        return await request();
      } catch (error) {
        throwIfAborted(ctx.signal);
        if (!(error instanceof RateLimitedError || error instanceof HomeserverUnreachableError)) throw error;
        if (!facts.answeredSince(homeserver, startedAt)) unexcused += 1;
        // A proxy in front of a busy server drops requests or times them out, and a browser shows a 429 sent without
        // CORS headers as a failed fetch: while others answer, a failure is a refusal.
        else if (error instanceof HomeserverUnreachableError) gate.slow(homeserver, route, startedAt);
        if (unexcused > RETRIES || tries >= MAX_ATTEMPTS) throw error;
        // The gate holds a rate-limited route closed for every request; a failure waits on its own.
        if (error instanceof HomeserverUnreachableError) {
          await wait(Math.min(RETRY_FIRST_WAIT_MS * 2 ** (tries - 1), RETRY_MAX_WAIT_MS), ctx.signal);
        }
        // Another request of this operation gave up on the homeserver meanwhile: ask it nothing more.
        if (ctx.failed.has(homeserver)) throw error;
      }
    }
  }

  /**
   * One call to the homeserver once the gate lets it go, under the request deadline from then on; past it the
   * request fails as unreachable. A homeserver limits each route on its own, so the gate paces each.
   */
  async function call<T>(
    ctx: OperationContext,
    homeserver: string,
    route: Route,
    request: (signal: AbortSignal) => Promise<T>,
    timeoutMs = REQUEST_TIMEOUT_MS,
  ) {
    // The user's own index files are asked of a homeserver that may not be known yet: they say nothing of its health.
    const noted = route !== 'index';
    const timed = async () => {
      const startedAt = now();
      try {
        const value = await whileOpen(opened, () => withDeadline(request, timeoutMs, schedule, ctx.signal));
        if (noted) facts.answered(homeserver, now() - startedAt);
        return value;
      } catch (error) {
        if (noted && !ctx.signal?.aborted) {
          if (error instanceof RateLimitedError) facts.refused(homeserver);
          else facts.errored(homeserver, messageOf(error));
        }
        throw error;
      }
    };
    try {
      return await gate.run(homeserver, ctx.priority, timed, ctx.signal, route, ctx.rank);
    } catch (error) {
      if (error instanceof RequestTimeoutError) throw new HomeserverUnreachableError(homeserver, { cause: error });
      throw error;
    }
  }

  function reader(ctx: OperationContext, homeserver: string, paths: string[], limit: number): ReadPage {
    return async (users, reverse) => {
      const events = await attempt(ctx, homeserver, 'stream', () => {
        count('streamRequests');
        return call(ctx, homeserver, 'stream', (signal) =>
          transport.readEvents({
            homeserver,
            users,
            paths,
            limit,
            reverse,
            priority: ctx.priority,
            signal,
            onReceived: (bytes) => activity('bytes', bytes),
          }),
        );
      });
      count('events', events.length);
      const newest = events.reduce<AuthoredStreamEvent | null>(
        (high, event) => (high === null || event.cursor > high.cursor ? event : high),
        null,
      );
      const known = ctx.highWater.get(homeserver);
      if (newest !== null && (known === undefined || newest.cursor > known.cursor)) {
        ctx.highWater.set(homeserver, markOf(newest));
      }
      // Only a write dates its cursor: a delete of an old path can happen any time later. A date ahead of the read
      // stays out for good, so it never counts once its time has passed.
      const readMs = now();
      const dated = events.flatMap(({ type, path, cursor }): TimeSample[] => {
        const time = type === 'PUT' ? domain.timeOfPath(path) : null;
        const sample = time === null ? null : { cursor, ms: Number(time / MICROS_PER_MS) };
        return sample === null || !isOnTime(sample, readMs) ? [] : [sample];
      });
      for (const into of [ctx.clocks, ctx.unsaved]) {
        const known = into.get(homeserver);
        if (known === undefined) into.set(homeserver, [...dated]);
        else known.push(...dated);
      }
      return events;
    };
  }

  /** Runs `work` for one homeserver, whether it succeeded: a failure marks it failed for this operation. */
  async function tryHomeserver(ctx: OperationContext, homeserver: string, work: () => Promise<void>): Promise<boolean> {
    const startedAt = now();
    try {
      await work();
      // It answered and nothing failed: it backs off no more, even when nothing new was there to commit with that news.
      if (
        facts.answeredSince(homeserver, startedAt - 1) &&
        (await store.readHomeserverState(homeserver)).failure !== null
      ) {
        await store.commit({ homeserverStates: [{ homeserver, patch: { failure: null } }] });
      }
      return true;
    } catch (error) {
      throwIfAborted(ctx.signal);
      if (error instanceof IndexerAbortedError) throw error;
      const unreachable = error instanceof HomeserverUnreachableError || error instanceof InvalidIndexInputError;
      if (!unreachable && !(error instanceof RateLimitedError)) throw error;
      // Reads of one operation that run together fail a homeserver once: one failure, one step of backoff.
      if (ctx.failed.has(homeserver)) return false;
      markFailed(ctx, homeserver);
      if (unreachable) {
        const { failure } = await store.readHomeserverState(homeserver);
        const failures = (failure?.failures ?? 0) + 1;
        const retryAt = now() + Math.min(BACKOFF_BASE_MS * 2 ** (failures - 1), BACKOFF_MAX_MS);
        if (error instanceof InvalidIndexInputError) facts.errored(homeserver, error.message);
        facts.failed(homeserver, retryAt);
        await store.commit({ homeserverStates: [{ homeserver, patch: { failure: { failures, retryAt } } }] });
      }
      return false;
    }
  }

  async function bodyOf(ctx: OperationContext, homeserver: string, author: string, record: RecordEntry<D>) {
    const bytes = await attempt(ctx, homeserver, 'file', () => {
      count('bodyRequests');
      return call(ctx, homeserver, 'file', (signal) =>
        transport.getPublic({ homeserver, author, path: record.path, priority: ctx.priority, signal }),
      );
    });
    if (bytes === null) return MISSING;
    if (bytes === 'too-large') return UNUSABLE;
    activity('files', 1);
    activity('bytes', bytes.byteLength);
    // Other bytes than the event wrote are never this record's data: a later write the next read brings, or a
    // homeserver serving what it did not log. Asked again, as a 404 is.
    if (record.hash !== undefined && domain.matchesHash !== undefined && !domain.matchesHash(bytes, record.hash)) {
      return MISMATCH;
    }
    const data = domain.reduce(author, record.path, bytes);
    return data === null ? UNUSABLE : { kind: 'data' as const, data };
  }

  async function readsOf(keys: readonly Author[], runs: readonly Run<D>[]) {
    const { filesRead } = domain;
    if (filesRead === undefined) return keys.map(() => () => true);
    const groups = [...domain.groups].sort(
      (a, b) => Number(b.id === domain.scopeGroup) - Number(a.id === domain.scopeGroup),
    );
    // The authors go through the groups together: a group's scopes are read in one bulk read once every author still
    // deciding asked for it.
    let deciding = keys.length;
    const waiting = new Map<
      number,
      Array<{ scope: ScopeKey; give: (read: MergedRuns<D>) => void; fail: (error: unknown) => void }>
    >();
    const release = () => {
      for (const [level, asked] of waiting) {
        if (asked.length < deciding) continue;
        waiting.delete(level);
        void readScopesOf(
          store,
          asked.map(({ scope }) => scope),
        ).then(
          (read) => asked.forEach(({ give }, i) => give(read[i])),
          (error: unknown) => asked.forEach(({ fail }) => fail(error)),
        );
      }
    };
    return Promise.all(
      keys.map(async ({ author, homeserver }) => {
        const inHand = runs
          .filter((run) => run.author === author && run.homeserver === homeserver)
          .map((run) => new Map(run.entries.map((entry): [string, Entry<D>] => [entry.path, entry])));
        async function* scopes() {
          yield* inHand;
          for (const [level, { id }] of groups.entries()) {
            const read = await new Promise<MergedRuns<D>>((give, fail) => {
              const asked = waiting.get(level) ?? [];
              asked.push({ scope: { author, homeserver, group: id }, give, fail });
              waiting.set(level, asked);
              release();
            });
            yield read.entries;
          }
        }
        try {
          return await filesRead(scopes());
        } finally {
          deciding -= 1;
          release();
        }
      }),
    );
  }

  /** Sets `data` on the records of fresh runs that need their file to render, history left to a backfill. */
  async function attachBodies(
    ctx: OperationContext,
    runs: readonly Run<D>[],
    read: readonly Run<D>[] = [],
  ): Promise<Unfillable[]> {
    const startMs = windowStart();
    const keys = [
      ...new Map(runs.map(({ author, homeserver }) => [JSON.stringify([author, homeserver]), { author, homeserver }])),
    ];
    const made = await readsOf(
      keys.map(([, key]) => key),
      [...runs, ...read],
    );
    const reads = new Map(keys.map(([key], i) => [key, made[i]]));
    const records = runs.flatMap((run) =>
      run.entries.flatMap((entry) =>
        entry.kind === 'record' &&
        domain.needsBody(entry.path) === 'render' &&
        !isHistory(domain, run.group, entry.path, startMs) &&
        (reads.get(JSON.stringify([run.author, run.homeserver]))?.(entry.path) ?? true)
          ? [{ run, record: entry }]
          : [],
      ),
    );
    const unfillable: Unfillable[] = [];
    await mapLimit(records, options.homeserverConcurrency, async ({ run, record }) => {
      const body = await bodyOf(ctx, run.homeserver, run.author, record);
      if (body.kind === 'data') record.data = body.data;
      // An absent file goes to the fill, which asks again later; an unusable one would only be fetched once more there.
      else if (body.kind === 'unusable') unfillable.push(unfillableOf(run, record));
    });
    return unfillable;
  }

  async function send<T>(
    ctx: OperationContext,
    homeserver: string,
    route: Route,
    timeoutMs: number,
    request: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    for (let retry = 0; ; retry += 1) {
      try {
        return await call(ctx, homeserver, route, request, timeoutMs);
      } catch (error) {
        // The gate closed the route on the 429 and paces it: the next try waits there.
        if (!(error instanceof RateLimitedError) || retry >= RETRIES) throw error;
      }
    }
  }

  return { reader, tryHomeserver, bodyOf, attachBodies, readsOf, send };
}
