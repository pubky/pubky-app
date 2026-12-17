import { whileOpen } from './activity';
import {
  chunks,
  createRequestGate,
  mapLimit,
  type Priority,
  sleep,
  throwIfAborted,
  timerSchedule,
  untilAborted,
  withDeadline,
} from './concurrency';
import {
  contextOf,
  type Counter,
  coveragesOf,
  fromHead,
  ONE,
  type OperationContext,
  readAtOf,
  readStateOf,
  StaleReadError,
  topTailOf,
} from './crawler.context';
import { createFacts } from './crawler.facts';
import { createFill } from './crawler.fill';
import { createRequests } from './crawler.request';
import {
  type Crawler,
  type CrawlerParams,
  type CrawlerStats,
  type CrawlProgress,
  DEFAULT_CRAWLER_OPTIONS,
  type LeafRequest,
  type LeavesOutcome,
  type StorageUse,
  type StoreChange,
  type SyncOutcome,
  type SyncResult,
  type UsersOutcome,
} from './crawler.types';
import { createWindowReads } from './crawler.window';
import { CURSOR_ZERO, MAX_CURSOR } from './cursor';
import type { GroupHistory, PathGroup } from './domain.types';
import { contactEpoch, type Epoch, NO_EPOCH, restoreEpoch } from './epoch';
import { readHeld } from './held';
import { windowStartOf } from './history';
import { HomeserverUnreachableError, IndexerError, InvalidIndexInputError, RateLimitedError } from './indexer.errors';
import type { Coverage, Cursor, Run } from './indexer.types';
import { readForward } from './paging';
import { type HopWork, scopeProgressOf } from './progress';
import { readScopesOf } from './readScopes';
import { entryBytes, retention, type SizedScope } from './retention';
import { foldEvents } from './run';
import { byId, isLogName, isMarkEvent, isVerifiable, sameMembers, scopeId, scopeOf, visitKey } from './store.helpers';
import type { Continuation, HighWater, MarkVerdict, StoreBatch, UserHomeserver, Visit } from './store.types';
import { buildTimeTable, cursorAt, estimateMs } from './timeTable';
import type { IndexFiles } from './transport.types';
import { endedVisits, unservedScopes } from './visits';

const LOOKUP_CONCURRENCY = 8;
/** How long a stored resolution is used before asking the resolvers again. */
const HOMESERVER_TTL_MS = 6 * 60 * 60 * 1000;
/** How long a partial answer is used: soon asked again, yet not at every sync, while a relay stays down. */
const PARTIAL_TTL_MS = 10 * 60 * 1000;
/** Deadline of one homeserver lookup; past it the lookup fails like any other. */
const LOOKUP_TIMEOUT_MS = 10 * 1000;
/** Lookups the resolvers refused are asked again this many times, each once they say they take it, at most this late. */
const LOOKUP_RETRIES = 3;
const LOOKUP_RETRY_MAX_WAIT_MS = 8 * 1000;
/**
 * How long a restore check a `backfill` made serves the steps after it under the same epoch: the steps of one scroll
 * come seconds apart, and any operation reads under its own check for as long as it runs.
 */
const BACKFILL_CHECK_MS = 30 * 1000;

const changesServed = (run: Run<unknown>, storedHead: Cursor | null): boolean =>
  run.entries.length > 0 || (storedHead !== null && run.tail !== storedHead);

const endOf = ({ author, group, at }: Visit) => ({ author, group, at });

const NO_MEMBERS: ReadonlyMap<string, number> = new Map();

/** A promise and what resolves it; the first value given wins. */
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** Awaits every one, so none runs on past its caller, then rethrows the first failure. */
async function allOf(works: readonly Promise<void>[]): Promise<void> {
  const errors: unknown[] = [];
  await Promise.all(
    works.map((work) =>
      work.catch((error: unknown) => {
        errors.push(error);
      }),
    ),
  );
  if (errors.length > 0) throw errors[0];
}

/** The meta key of what the storage limit keeps (`StorageUse`), which every tab and the next session read. */
export const storageKey = (seed: string) => `storage:${seed}`;

/** The meta key of when the seed's last scope sync ended (ms), which every tab and the next session read. */
export const syncedKey = (seed: string) => `syncedAt:${seed}`;

/** The meta key of who the seed's last scope sync, and the retries since, could not read, for the next session. */
export const missedKey = (seed: string) => `missed:${seed}`;

/**
 * The meta key of who the scope syncs since the seed's last one ended brought current, whichever tab ran them: a sync
 * that continues one stopped, in this tab or another, counts them read and reads them no more.
 */
const currentKey = (seed: string) => `current:${seed}`;

/**
 * Under `currentKey`: the end of the last scope sync it follows, as `syncedKey` held it, and the users whose full
 * groups, and whose windowed groups, a sync read since, each kind on its own.
 */
interface CurrentRecord {
  after: string | null;
  full: string[];
  window: string[];
}

const isNames = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((user) => typeof user === 'string');

function parseCurrent(value: string | null | undefined): CurrentRecord | null {
  if (value === null || value === undefined) return null;
  try {
    const record = JSON.parse(value) as Partial<CurrentRecord>;
    const valid =
      (record.after === null || typeof record.after === 'string') && isNames(record.full) && isNames(record.window);
    return valid ? (record as CurrentRecord) : null;
  } catch {
    return null;
  }
}

/** Who a sync since the last one ended read, by kind of group. */
interface Current {
  seed: string;
  after: string | null;
  full: Set<string>;
  window: Set<string>;
}

/** A stored `StorageUse` under this limit, `null` for any other value: one measured under another limit says nothing. */
export function parseStorageUse(value: string | null, limitBytes: number): StorageUse | null {
  if (value === null) return null;
  try {
    const use = JSON.parse(value) as Partial<StorageUse>;
    const keptFromMs = use.keptFromMs ?? null;
    const valid =
      use.limitBytes === limitBytes &&
      (keptFromMs === null || Number.isFinite(keptFromMs)) &&
      [use.usedBytes, use.overBytes, use.at].every((n) => typeof n === 'number' && Number.isFinite(n));
    return valid ? (use as StorageUse) : null;
  } catch {
    return null;
  }
}

/** Users of one homeserver read together: those waiting for one saved pack, or for none. */
interface ReadPart {
  homeserver: string;
  saved: Promise<void> | null;
}

/** The users by the homeserver they resolved to; a user who resolved to none is left out. */
function grouped(homeserverOf: ReadonlyMap<string, string | null>) {
  const byHomeserver = new Map<string, string[]>();
  for (const [user, homeserver] of homeserverOf) {
    if (homeserver !== null) byHomeserver.set(homeserver, [...(byHomeserver.get(homeserver) ?? []), user]);
  }
  return byHomeserver;
}

export function createCrawler<D>(params: CrawlerParams<D>): Crawler {
  const { transport, store, domain, now } = params;
  const schedule = params.schedule ?? timerSchedule;
  const wait = params.sleep ?? ((ms: number, signal?: AbortSignal) => sleep(ms, signal, schedule));
  const options = { ...DEFAULT_CRAWLER_OPTIONS, ...params.options };
  const scopeGroup = domain.groups.find((group) => group.id === domain.scopeGroup);
  if (scopeGroup === undefined || scopeGroup.history !== 'full') {
    throw new InvalidIndexInputError(`scope group ${domain.scopeGroup} is not a group with full history`);
  }
  const scopeGroupId = scopeGroup.id;
  const fullGroups = domain.groups.filter((group) => group.history === 'full');
  const windowGroups = domain.groups.filter((group) => group.history === 'window');
  const allPaths = domain.groups.flatMap((group) => group.paths);
  const groupIds = new Set(domain.groups.map(({ id }) => id));
  const windowGroupIds = new Set(windowGroups.map(({ id }) => id));
  /** What the storage limit keeps; with no limit it never shortens the window. */
  let storage: StorageUse | null = null;
  /** Where the window starts now: the configured one's start, or later where the storage limit shortened it. */
  const windowStart = () => {
    const kept = options.storageLimitBytes === null ? null : (storage ?? params.storedUse?.() ?? null);
    return Math.max(windowStartOf(now(), options.windowDays), kept?.keptFromMs ?? Number.NEGATIVE_INFINITY);
  };
  const visitLimits = params.visitLimits ?? {};

  /** Every request to a homeserver, of every operation, queues here, so the crawler and not the browser orders them. */
  const gate = createRequestGate(options.homeserverConcurrency, { now, sleep: (ms) => wait(ms) });
  const counters = { usersPerHop: [] as number[], lookups: 0, streamRequests: 0, bodyRequests: 0, events: 0 };
  /** Lookups the resolvers answered, a miss included, since the last scope sync started. */
  let answeredLookups = 0;
  const emit = params.onEvent ?? (() => undefined);
  const activity = params.onActivity ?? (() => undefined);
  const opened = params.onOpened ?? (() => undefined);
  const facts = createFacts(now, emit);
  /** The running scope sync's hops so far, the seed's first: each one's users, and those whose graph and window were read. */
  const scopeProgress = { traversing: false, again: false, measured: false, hops: [] as HopWork[] };
  /** Who the scope syncs since the last one ended brought current (`currentKey`), and the write of it under way. */
  let current: Current | null = null;
  let writingCurrent: Promise<void> | null = null;
  let currentDirty = false;
  let seedReach: CrawlerStats['seed'];
  let excluded: ReadonlySet<string> = new Set(options.excluded);
  const seen = new Set<string>();
  const failed = new Set<string>();
  /** Lookups in flight by user, so operations running together resolve a user once. */
  const lookups = new Map<string, Promise<string | null>>();
  /** Per homeserver, the epoch and time of the last restore check a `backfill` made, which the next steps share. */
  const backfillChecks = new Map<string, { epoch: Epoch; at: number }>();
  /**
   * From when a backfill fetches the history of a scope whose read stream ends at `tail`: the time the operation's clock
   * places there, any time from the stream start, without coverage or without a clock.
   */
  const historyFrom = (ctx: OperationContext, homeserver: string, tail: Cursor | null): number | null =>
    tail === null || tail === CURSOR_ZERO
      ? null
      : estimateMs(buildTimeTable(ctx.clocks.get(homeserver) ?? [], now()), tail);
  const listeners = new Set<(stats: CrawlerStats) => void>();
  const commitListeners = new Set<(change: StoreChange, filesLeft: boolean) => void>();

  const stats = (): CrawlerStats => ({
    usersPerHop: [...counters.usersPerHop],
    homeserversSeen: seen.size,
    homeserversFailed: failed.size,
    lookups: counters.lookups,
    streamRequests: counters.streamRequests,
    bodyRequests: counters.bodyRequests,
    events: counters.events,
    ...(seedReach === undefined ? {} : { seed: { ...seedReach } }),
  });
  const changed = () => {
    const snapshot = stats();
    for (const listener of listeners) listener(snapshot);
  };
  const count = (counter: Counter, by = 1) => {
    counters[counter] += by;
    activity(counter === 'events' ? 'events' : 'requests', by);
    changed();
  };
  const markFailed = (ctx: OperationContext, homeserver: string) => {
    ctx.failed.add(homeserver);
    failed.add(homeserver);
    changed();
  };

  /** Writes who is current, one write at a time, each with every user known by then: a lost write costs reads only. */
  function writeCurrent() {
    if (current === null) return;
    currentDirty = true;
    if (writingCurrent !== null) return;
    writingCurrent = (async () => {
      while (currentDirty) {
        currentDirty = false;
        const known = current;
        if (known === null) break;
        const record: CurrentRecord = { after: known.after, full: [...known.full], window: [...known.window] };
        await store.writeMeta?.(currentKey(known.seed), JSON.stringify(record)).catch(() => undefined);
      }
      // In the task of the last look at `currentDirty`, so a write asked after it starts a loop of its own.
      writingCurrent = null;
    })();
  }

  /**
   * Commits the batch and reports the change, with whether it stored records without the files they need, and every
   * scope the commit removed as forgotten, whatever removed it; false, with nothing changed, when the batch is stale.
   */
  async function commit(batch: StoreBatch<D>, change: StoreChange): Promise<boolean> {
    const { stale, removed, written } = await store.commit(batch);
    if (stale) return false;
    if ((batch.evictions?.length ?? 0) > 0 && removed.length > 0) emit({ kind: 'evicted', scopes: removed.length });
    const filesLeft = fill.noteRuns(batch.applyRuns ?? []);
    const forgot =
      removed.length === 0 ? change : { ...change, scopes: byId(change.scopes, removed), forgotten: removed };
    // Told even when no served record differs, so a view keeps up with a moved coverage by its writes alone.
    const reported = written.length === 0 ? forgot : { ...forgot, written };
    if (reported.scopes.length === 0 && reported.seeds.length === 0 && written.length === 0) return true;
    for (const listener of commitListeners) listener(reported, filesLeft);
    return true;
  }

  const requests = createRequests<D>({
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
  });
  const { reader, tryHomeserver, attachBodies, send } = requests;
  const fill = createFill<D>({ store, domain, now, options, windowStart, requests, markFailed, commit, facts });
  const { syncWindow, settleWindow, syncNewest, readSlice } = createWindowReads<D>({
    store,
    domain,
    now,
    options,
    windowStart,
    requests,
    windowGroups,
    onHomeserver,
    syncGroup,
    commitRuns,
  });

  /**
   * Whether the live log holds the mark's event at its cursor. A homeserver
   * deletes no event, so the first event of the mark's author at or above its cursor is the mark's own, and another
   * one there proves the log went back. An empty answer proves nothing: a stream ends after its last event the same
   * way it ends on a database error or a cut body. Then only the author's newest event lying below the cursor does.
   */
  async function verify(ctx: OperationContext, homeserver: string, mark: HighWater): Promise<MarkVerdict> {
    if (!isVerifiable(mark)) return 'refuted';
    // The mark's own path too, in case it was read under other groups, so no later event of the author passes it.
    const read = reader(ctx, homeserver, [...new Set([...allPaths, mark.event.path])], 1);
    const below = mark.cursor - ONE;
    const [first] = await read([{ user: mark.author, cursor: below === CURSOR_ZERO ? null : below }], false);
    if (first !== undefined) return isMarkEvent(first, mark) ? 'holds' : 'refuted';
    const [newest] = await read([{ user: mark.author, cursor: null }], true);
    return newest !== undefined && newest.cursor < mark.cursor ? 'refuted' : 'unanswered';
  }

  /**
   * Checks the stored high-water mark: every run stored lies at or below it, so a log that still holds its event still
   * holds what was read up to it. Otherwise everything stored for the homeserver goes. A check that proves neither
   * fails the homeserver for the operation, as an unanswered request does.
   */
  async function detectRestore(ctx: OperationContext, homeserver: string, highWater: HighWater | null) {
    if (highWater === null) return;
    const verdict = await verify(ctx, homeserver, highWater);
    if (verdict === 'unanswered') throw new HomeserverUnreachableError(homeserver);
    if (verdict === 'holds') return;
    emit({ kind: 'restore', homeserver });
    const epoch = restoreEpoch(ctx.epochs.get(homeserver) ?? NO_EPOCH, now());
    // The operation keeps the name it read under: the reads made alongside the check are refused with every later one,
    // and the operation reads the homeserver again under the new name (`operation`).
    await commit(
      { ...readAtOf(ctx, homeserver), deleteHomeservers: [{ homeserver, epoch }] },
      { scopes: [], seeds: [] },
    );
  }

  /** The verdict on a saved file's mark; `unanswered` at once while the homeserver backs off, as it would answer. */
  async function verifyMark(homeserver: string, mark: HighWater, signal?: AbortSignal): Promise<MarkVerdict> {
    const { failure } = await store.readHomeserverState(homeserver);
    if (failure !== null && failure.retryAt > now()) return 'unanswered';
    return verify(contextOf(signal, 'background'), homeserver, mark);
  }

  /**
   * Whether the homeserver may be crawled now: not failed, not backing off. Its restore check starts here and runs
   * alongside the reads; their commits wait for it (`commitRuns`).
   */
  async function ready(ctx: OperationContext, homeserver: string): Promise<boolean> {
    if (ctx.failed.has(homeserver)) return false;
    let state = await store.readHomeserverState(homeserver);
    if (state.epoch === NO_EPOCH) {
      // The first read of the homeserver names its log; an operation that named it first keeps its name.
      await store.commit({
        readAt: [{ homeserver, epoch: NO_EPOCH }],
        homeserverStates: [{ homeserver, patch: { epoch: contactEpoch(now()) } }],
      });
      state = await store.readHomeserverState(homeserver);
    }
    // Someone asked for this read: it does not wait out the backoff.
    if (!ctx.force && state.failure !== null && state.failure.retryAt > now()) {
      facts.failed(homeserver, state.failure.retryAt);
      markFailed(ctx, homeserver);
      return false;
    }
    if (!ctx.checked.has(homeserver)) {
      ctx.epochs.set(homeserver, state.epoch);
      ctx.clocks.set(homeserver, state.clock);
      const check = tryHomeserver(ctx, homeserver, () => detectRestore(ctx, homeserver, state.highWater));
      check.catch(() => undefined);
      ctx.checked.set(homeserver, check);
    }
    return !ctx.failed.has(homeserver);
  }

  /** Whether the operation's restore check of the homeserver passed: false once it failed it for the operation. */
  async function checkedOf(ctx: OperationContext, homeserver: string): Promise<boolean> {
    return (await ctx.checked.get(homeserver)) ?? !ctx.failed.has(homeserver);
  }

  /**
   * Commits runs read from the homeserver once the operation's restore check answered: a check that failed fails the
   * reads with it, and one that found a restore renamed the log, so the commit is refused as stale and ends the
   * operation's reads of it (`untilStale`).
   */
  async function commitRuns(
    ctx: OperationContext,
    homeserver: string,
    batch: StoreBatch<D>,
    change: StoreChange,
  ): Promise<void> {
    if (!(await checkedOf(ctx, homeserver))) throw new HomeserverUnreachableError(homeserver);
    if (!(await commit(batch, change))) throw new StaleReadError(homeserver);
  }

  /** Runs `work`; a commit refused as stale ends it, leaving the homeserver to the operation's end (`operation`). */
  async function untilStale(ctx: OperationContext, work: () => Promise<boolean>): Promise<boolean> {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof StaleReadError)) throw error;
      ctx.stale.add(error.homeserver);
      return false;
    }
  }

  /**
   * Runs `work` on the homeserver once it is ready, a failure kept to it (`tryHomeserver`). Whether it ran and the
   * restore check passed.
   */
  function onHomeserver(ctx: OperationContext, homeserver: string, work: () => Promise<void>): Promise<boolean> {
    return untilStale(
      ctx,
      async () =>
        (await ready(ctx, homeserver)) &&
        (await tryHomeserver(ctx, homeserver, work)) &&
        (await checkedOf(ctx, homeserver)),
    );
  }

  /** The homeservers the operation read whose log no longer has the name it read them under. */
  async function renamed(ctx: OperationContext): Promise<string[]> {
    const out: string[] = [];
    for (const [homeserver, epoch] of ctx.epochs) {
      if (!isLogName(await store.readHomeserverState(homeserver), epoch)) out.push(homeserver);
    }
    return out;
  }

  /**
   * Runs an operation, and once more under a fresh context when a restore another operation found renamed the log of
   * a homeserver it read, or a commit of it was refused: everything it read there, committed or refused, is void, so
   * it did not do what it says. A homeserver renamed or refused again during the second run fails for it. The second
   * run reads from what is stored, so it costs a request per batch where nothing changed. The outcome, and the context
   * of the run that counts.
   */
  async function operation<T>(
    ctx: OperationContext,
    run: (ctx: OperationContext) => Promise<T>,
  ): Promise<{ value: T; ctx: OperationContext }> {
    const value = await run(ctx);
    if (ctx.stale.size === 0 && (await renamed(ctx)).length === 0) return { value, ctx };
    const again = { ...contextOf(ctx.signal, ctx.priority), force: ctx.force };
    const second = await run(again);
    for (const homeserver of new Set([...again.stale, ...(await renamed(again))])) markFailed(again, homeserver);
    return { value: second, ctx: again };
  }

  /**
   * Reads one batch forward from its tails and commits the run of each user that moved, with the new high water. A run
   * from above the stream start continues the stored range its tail lies in. `onFolded` hears the runs once the pages
   * are read, before their files.
   */
  async function crawlBatch(
    ctx: OperationContext,
    homeserver: string,
    group: PathGroup,
    tails: ReadonlyMap<string, Cursor>,
    stored: ReadonlyMap<string, Cursor | null>,
    filesAfter?: Promise<readonly Run<D>[]>,
    onFolded?: (runs: readonly Run<D>[]) => void,
  ) {
    const read = reader(ctx, homeserver, group.paths, options.pageLimit);
    const { heads, events } = await readForward(tails, options.pageLimit, read);
    const runs: Run<D>[] = [];
    const continues: Continuation[] = [];
    for (const [author, tail] of tails) {
      const head = heads.get(author) ?? tail;
      if (head <= tail) continue;
      const scope = { author, homeserver, group: group.id };
      runs.push(foldEvents<D>(scope, tail, head, events.get(author) ?? []));
      if (tail > CURSOR_ZERO) continues.push({ scope, at: tail });
    }
    onFolded?.(runs);
    const unfillable = await attachBodies(ctx, runs, (await filesAfter) ?? []);
    const scopes = runs.filter((run) => changesServed(run, stored.get(run.author) ?? null)).map(scopeOf);
    await commitRuns(
      ctx,
      homeserver,
      { applyRuns: runs, continues, unfillable, ...readStateOf(ctx, homeserver) },
      { scopes, seeds: [] },
    );
  }

  /**
   * Crawls the group for the users in batches, each from the tail `tailOf` gives for its stored coverage. A batch reads
   * its pages one after another; the batches go side by side, so a hop waits for its longest batch rather than for all
   * of them in turn, and the gate bounds what is in flight. `onFolded` hears every batch's runs once all are read.
   */
  async function syncGroup(
    ctx: OperationContext,
    homeserver: string,
    group: PathGroup,
    users: readonly string[],
    tailOf: (coverage: Coverage) => Cursor,
    onRead?: (users: readonly string[]) => void,
    filesAfter?: Promise<readonly Run<D>[]>,
    onFolded?: (runs: readonly Run<D>[]) => void,
  ) {
    const batches = chunks(users, options.batchSize);
    const folded: Run<D>[] = [];
    let reading = batches.length;
    if (reading === 0) onFolded?.(folded);
    const fold = (runs: readonly Run<D>[]) => {
      folded.push(...runs);
      reading -= 1;
      if (reading === 0) onFolded?.(folded);
    };
    await allOf(
      batches.map(async (batch) => {
        const heads = new Map<string, Cursor | null>();
        const tails = new Map<string, Cursor>();
        const coverages = await coveragesOf(store, homeserver, group.id, batch);
        for (const user of batch) {
          const coverage = coverages.get(user) ?? [];
          heads.set(user, coverage.length === 0 ? null : coverage[coverage.length - 1].head);
          tails.set(user, tailOf(coverage));
        }
        await crawlBatch(ctx, homeserver, group, tails, heads, filesAfter, fold);
        onRead?.(batch);
      }),
    );
  }

  /**
   * Whether the full groups of the users were read whole; `onRead` hears, per group, each batch read, and `onFolded`
   * every group's runs once the last group's pages are read, before its files.
   */
  function syncFull(
    ctx: OperationContext,
    homeserver: string,
    users: readonly string[],
    onRead?: (users: readonly string[]) => void,
    onFolded?: (runs: readonly Run<D>[]) => void,
  ): Promise<boolean> {
    return onHomeserver(ctx, homeserver, async () => {
      const folded: Run<D>[] = [];
      for (const [i, group] of fullGroups.entries()) {
        await syncGroup(ctx, homeserver, group, users, fromHead, onRead, undefined, (runs) => {
          folded.push(...runs);
          if (i === fullGroups.length - 1) onFolded?.(folded);
        });
      }
    });
  }

  /** Runs `work` for every homeserver at once, so a slow one holds up none of the others; rethrows after all end. */
  const eachHomeserver = <T>(
    byHomeserver: ReadonlyMap<string, T>,
    work: (homeserver: string, items: T) => Promise<void>,
  ) => allOf([...byHomeserver].map(([homeserver, items]) => work(homeserver, items)));

  /** Each homeserver's users split by the saved pack they wait for to read their groups of `history`, or none. */
  function splitBySaved(byHomeserver: ReadonlyMap<string, string[]>, history: GroupHistory) {
    const byPart = new Map<ReadPart, string[]>();
    for (const [homeserver, users] of byHomeserver) {
      const parts = new Map<Promise<void> | null, ReadPart>();
      for (const user of users) {
        const saved = params.savedRunsOf?.(user, history) ?? null;
        const part = parts.get(saved) ?? { homeserver, saved };
        parts.set(saved, part);
        byPart.set(part, [...(byPart.get(part) ?? []), user]);
      }
    }
    return byPart;
  }

  /** Runs `work` for every part at once, each once its saved pack settled; rethrows after all end. */
  const eachPart = (
    ctx: OperationContext,
    byPart: ReadonlyMap<ReadPart, string[]>,
    work: (part: ReadPart, users: string[]) => Promise<void>,
  ) =>
    allOf(
      [...byPart].map(async ([part, users]) => {
        if (part.saved !== null) await untilAborted(part.saved, ctx.signal);
        await work(part, users);
      }),
    );

  /** Per user resolved, the homeserver their records are read from. */
  async function heldOnOfUsers(users: Iterable<string>): Promise<Map<string, string>> {
    return new Map([...(await readHeld(store, users))].map(([user, { heldOn }]) => [user, heldOn]));
  }

  /** The user's lookup, shared by every operation asking for them while it runs. */
  function sharedLookup(user: string): Promise<string | null> {
    let pending = lookups.get(user);
    if (pending === undefined) {
      pending = lookUp(user).finally(() => lookups.delete(user));
      lookups.set(user, pending);
    }
    return pending;
  }

  /** The user's homeserver (`lookUp`). */
  async function resolve(ctx: OperationContext, user: string): Promise<string | null> {
    throwIfAborted(ctx.signal);
    // A shared lookup outlives this operation, so an abort leaves it running for the others.
    return untilAborted(sharedLookup(user), ctx.signal);
  }

  /**
   * The user's homeserver: the stored resolution while fresh, else the transport's answer, which the store keeps only
   * when signed later than the stored one. A miss or a failed lookup is never stored: the stored resolution serves,
   * the resolvers are asked again next time, and a user with none counts as unresolved. A partial answer is kept as
   * resolved `PARTIAL_TTL_MS` before it ages out, so the resolvers are asked again within minutes.
   */
  async function lookUp(user: string): Promise<string | null> {
    const stored = await store.readUserHomeserver(user);
    if (stored !== null && now() - stored.resolvedAt < HOMESERVER_TTL_MS) return stored.homeserver;
    count('lookups');
    try {
      const found = await askResolvers(user);
      answeredLookups += 1;
      if (found === null) {
        facts.lookupMissed(user, 'noPacket', null);
        return stored?.homeserver ?? null;
      }
      facts.lookupFound(user);
      const resolvedAt = found.partial === true ? now() - HOMESERVER_TTL_MS + PARTIAL_TTL_MS : now();
      return await keepResolution(user, { homeserver: found.homeserver, signedAt: found.signedAt, resolvedAt });
    } catch (error) {
      if (!(error instanceof IndexerError)) throw error;
      facts.lookupMissed(user, error instanceof RateLimitedError ? 'lookupRefused' : 'lookupFailed', error.message);
      return stored?.homeserver ?? null;
    }
  }

  /** Resolutions waiting for the write under way, and that write. */
  const resolutions: Array<{
    user: string;
    value: UserHomeserver;
    kept: (homeserver: string | null) => void;
    failed: (error: unknown) => void;
  }> = [];
  let writingResolutions: Promise<void> | null = null;

  /**
   * Stores the resolution and reads back what the store kept, the newer of it and one another device or lookup stored
   * meanwhile. One write at a time, each with every resolution that landed by then: a commit per lookup queued every
   * read of the store behind a write.
   */
  function keepResolution(user: string, value: UserHomeserver): Promise<string | null> {
    return new Promise((kept, failed) => {
      resolutions.push({ user, value, kept, failed });
      writingResolutions ??= (async () => {
        while (resolutions.length > 0) {
          const taken = resolutions.splice(0);
          try {
            await store.commit({
              userHomeservers: taken.map(({ user: one, value: answer }) => ({ user: one, value: answer })),
            });
            const stored = await store.readUserHomeservers(taken.map(({ user: one }) => one));
            for (const one of taken) one.kept(stored.get(one.user)?.homeserver ?? null);
          } catch (error) {
            for (const one of taken) one.failed(error);
          }
        }
        // In the task of the last look at the queue, so a resolution added after it starts a write of its own.
        writingResolutions = null;
      })();
    });
  }

  /**
   * The resolvers' answer for the user. A refusal says nothing of the user: the lookup waits until the resolvers take it
   * again and asks once more, holding its place among the lookups running, so lookups slow down with the resolvers.
   */
  async function askResolvers(user: string) {
    for (let retry = 0; ; retry += 1) {
      try {
        return await whileOpen(opened, () =>
          withDeadline(() => transport.resolveHomeserver(user), LOOKUP_TIMEOUT_MS, schedule),
        );
      } catch (error) {
        if (!(error instanceof RateLimitedError) || retry >= LOOKUP_RETRIES) throw error;
        await wait(Math.min(error.retryAfterMs ?? LOOKUP_RETRY_MAX_WAIT_MS, LOOKUP_RETRY_MAX_WAIT_MS));
      }
    }
  }

  /** The homeserver of each user, `null` for one unresolved, who is added to the operation's `unresolved`. */
  async function resolveAll(ctx: OperationContext, users: readonly string[]) {
    // A resolution still fresh needs no lookup: read for all of them at once rather than one store read each.
    const stored = await store.readUserHomeservers(users);
    throwIfAborted(ctx.signal);
    const fresh = (user: string) => {
      const known = stored.get(user);
      return known !== undefined && now() - known.resolvedAt < HOMESERVER_TTL_MS ? known.homeserver : null;
    };
    // A lookup that missed last time likely misses again, after the whole deadline: it runs after the others and
    // serves the next operation, unless someone asks for that user now.
    const later: string[] = [];
    const resolved = await mapLimit(users, LOOKUP_CONCURRENCY, (user) => {
      const known = fresh(user);
      if (known !== null) return Promise.resolve(known);
      if (!ctx.force && facts.lookupMissedLast(user)) {
        // One whose lookups keep missing waits out their pace.
        if (facts.lookupDue(user)) later.push(user);
        return Promise.resolve(stored.get(user)?.homeserver ?? null);
      }
      return resolve(ctx, user);
    });
    if (later.length > 0) void mapLimit(later, LOOKUP_CONCURRENCY, sharedLookup).catch(() => undefined);
    const homeserverOf = new Map<string, string | null>();
    users.forEach((user, i) => {
      const homeserver = resolved[i];
      homeserverOf.set(user, homeserver);
      if (homeserver === null) ctx.unresolved.add(user);
      else seen.add(homeserver);
    });
    changed();
    return homeserverOf;
  }

  /** Reads the full groups of the users on their homeservers, every homeserver at once. */
  const readFull = (ctx: OperationContext, homeserverOf: ReadonlyMap<string, string | null>) =>
    eachHomeserver(grouped(homeserverOf), async (homeserver, users) => {
      await syncFull(ctx, homeserver, users);
    });

  /**
   * Users the frontier links to that are not in scope yet, added to `members` until the cap: those most of the frontier
   * links to first, then by key, so one user who links to thousands cannot take the hop. A user's links are their
   * graph stored where their records are read from (`heldOnOf`): none where none is, as after a restore no read brought
   * back, and the sync reports that read as missing.
   */
  async function nextHop(
    frontier: readonly string[],
    members: Map<string, number>,
    hop: number,
    skipped: ReadonlySet<string>,
  ): Promise<string[]> {
    const held = await readHeld(store, frontier);
    const graphs = frontier.flatMap((user) => {
      const homeserver = held.get(user)?.heldOn ?? null;
      return homeserver === null ? [] : [{ author: user, homeserver, group: scopeGroupId }];
    });
    const linkedBy = new Map<string, number>();
    for (const { live, entries } of await readScopesOf(store, graphs)) {
      for (const link of new Set(domain.linksOf(live, entries))) {
        if (members.has(link) || skipped.has(link)) continue;
        linkedBy.set(link, (linkedBy.get(link) ?? 0) + 1);
      }
    }
    const next = [...linkedBy]
      .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : a > b ? 1 : 0))
      .slice(0, Math.max(0, options.maxUsers - members.size))
      .map(([link]) => link);
    for (const link of next) members.set(link, hop);
    return next;
  }

  /**
   * The stored visits with `added`, split into those kept and those that end now (`endedVisits`). An added visit goes
   * first, so it ends after a stored one asked for in the same millisecond, as by another tab.
   */
  async function visitsAfter(added: readonly Visit[]) {
    const visits = new Map(added.map((visit): [string, Visit] => [visitKey(visit), visit]));
    for (const visit of await store.readVisits()) if (!visits.has(visitKey(visit))) visits.set(visitKey(visit), visit);
    const ended = endedVisits([...visits.values()], visitLimits, now());
    for (const visit of ended) visits.delete(visitKey(visit));
    return { kept: [...visits.values()], ended };
  }

  /**
   * Commits the batch `plan` makes of the seed's stored members, made on them: a commit that changed them since the
   * read refuses it, and `plan` makes it again of what that commit left. `null` from `plan` commits nothing.
   */
  async function onMembers(
    seed: string | null,
    plan: (stored: ReadonlyMap<string, number>) => Promise<{ batch: StoreBatch<D>; change: StoreChange } | null>,
  ): Promise<void> {
    for (;;) {
      const stored = seed === null ? NO_MEMBERS : await store.readScopeMembers(seed);
      const planned = await plan(stored);
      if (planned === null) return;
      const batch = seed === null ? planned.batch : { ...planned.batch, readMembers: { seed, members: stored } };
      if (await commit(batch, planned.change)) return;
    }
  }

  /**
   * Commits who is served, the seed's members `membersOf` makes of the stored ones and the visits with `added`, ending
   * those past their limit or age, with the eviction of every stored scope that then serves nobody, whatever wrote it.
   * A scope committed between the read of the stored ones and the commit waits for the next.
   */
  function serve(
    seed: string | null,
    membersOf: (stored: ReadonlyMap<string, number>) => ReadonlyMap<string, number>,
    added: readonly Visit[],
  ): Promise<void> {
    return onMembers(seed, async (stored) => {
      const members = membersOf(stored);
      const { kept, ended } = await visitsAfter(added);
      const users = new Set([...(seed === null ? [] : [seed]), ...members.keys()]);
      const scopes = await store.listScopes();
      const heldOn = await heldOnOfUsers(scopes.map(({ author }) => author));
      const unserved = unservedScopes(scopes, users, kept, groupIds, heldOn);
      // Announced only when they differ from the stored ones, whatever this sync published before.
      const changed = seed === null || sameMembers(stored, members) ? null : seed;
      return {
        batch: {
          visits: [...added],
          // Every cursor is at or below the largest one, so the eviction drops each scope whole.
          evictions: unserved.map((scope) => ({ scope, cutoff: MAX_CURSOR })),
          endVisits: ended.map(endOf),
          ...(changed === null ? {} : { scopeMembers: [{ seed: changed, members }] }),
        },
        change: { scopes: [], seeds: changed === null ? [] : [changed] },
      };
    });
  }

  /**
   * Cuts what is over the storage limit (`retention.ts`) in one commit made on the seed's members, measured from what
   * the store holds then: a commit that changed the members since refuses it, and it is measured again. What it keeps
   * goes to the store's meta for the other tabs and the next session; a lost write only costs the next sync a read of
   * what the limit cuts again.
   */
  async function retain(seed: string): Promise<void> {
    const limitBytes = options.storageLimitBytes;
    if (limitBytes === null) return;
    for (;;) {
      const members = await store.readScopeMembers(seed);
      // What a visit holds ends by the visit's own limit, a member's included.
      const visited = new Set(
        (await store.readVisits()).flatMap(({ author, group }) => (group === null ? [author] : [])),
      );
      const scopes = await store.listScopes();
      const { runs, homeservers } = await store.exportScopes(scopes, { runs: true });
      const sized: SizedScope[] = scopes.map((scope) => {
        const hop = visited.has(scope.author) ? null : scope.author === seed ? 0 : (members.get(scope.author) ?? null);
        return {
          scope,
          hop: windowGroupIds.has(scope.group) ? hop : null,
          entries: (runs.get(scopeId(scope)) ?? []).flatMap((run) =>
            run.entries.map((entry) => ({ cursor: entry.cursor, bytes: entryBytes(entry) })),
          ),
        };
      });
      const nowMs = now();
      const tables = new Map(
        [...homeservers].map(([homeserver, state]) => [homeserver, buildTimeTable(state.clock, nowMs)]),
      );
      const kept = retention({
        limitBytes,
        scopes: sized,
        nowMs,
        windowStartMs: windowStartOf(nowMs, options.windowDays),
        keptFromMs: storage?.keptFromMs ?? null,
        cursorAt: (homeserver, ms) => cursorAt(tables.get(homeserver) ?? [], ms),
        timeOf: (homeserver, cursor) => estimateMs(tables.get(homeserver) ?? [], cursor),
      });
      if (kept.evictions.length > 0) {
        const batch: StoreBatch<D> = { evictions: kept.evictions, readMembers: { seed, members } };
        if (!(await commit(batch, { scopes: kept.evictions.map(({ scope }) => scope), seeds: [] }))) continue;
        const before = sized.reduce((bytes, { entries }) => entries.reduce((sum, e) => sum + e.bytes, bytes), 0);
        emit({ kind: 'trimmed', bytes: before - kept.usedBytes, keptFromMs: kept.keptFromMs });
      }
      const { keptFromMs, usedBytes, overBytes } = kept;
      storage = { limitBytes, keptFromMs, usedBytes, overBytes, at: nowMs };
      changed();
      await store.writeMeta?.(storageKey(seed), JSON.stringify(storage)).catch(() => undefined);
      return;
    }
  }

  async function visit(seed: string | null, visits: readonly Visit[]): Promise<void> {
    if ((await visitsAfter(visits)).ended.length === 0) await store.commit({ visits: [...visits] });
    else await serve(seed, (stored) => stored, visits);
  }

  async function syncScope(seed: string, signal?: AbortSignal): Promise<SyncResult> {
    answeredLookups = 0;
    seen.clear();
    failed.clear();
    facts.sweepStarted();
    fill.restartProgress();
    // Before the first await: a status told meanwhile shows this sync's progress, never the last one's whole.
    Object.assign(scopeProgress, { traversing: true, again: false, measured: false, hops: [] });
    current = null;
    changed();
    const after = (await store.readMeta?.(syncedKey(seed)).catch(() => null)) ?? null;
    const record = parseCurrent(await store.readMeta?.(currentKey(seed)).catch(() => null));
    const continues = record !== null && record.after === after && record.full.length + record.window.length > 0;
    current = {
      seed,
      after,
      full: new Set(continues ? record.full : []),
      window: new Set(continues ? record.window : []),
    };
    // A sync that continues one stopped goes on counting its requests, as a tab taking over took them in.
    if (!continues) {
      Object.assign(counters, { lookups: 0, streamRequests: 0, bodyRequests: 0, events: 0 });
      writeCurrent();
    }
    // The window the last sync left, for this one to read down to; none without a limit.
    const limit = options.storageLimitBytes;
    const stored = limit === null ? null : await store.readMeta?.(storageKey(seed)).catch(() => null);
    storage = limit === null ? null : parseStorageUse(stored ?? null, limit);
    changed();
    return syncScopeOf(seed, signal);
  }

  async function syncScopeOf(seed: string, signal?: AbortSignal): Promise<SyncResult> {
    /** Adds the members to the stored ones, when any is new or nearer. */
    const publish = (members: ReadonlyMap<string, number>) =>
      onMembers(seed, async (stored) => {
        const next = new Map([...stored, ...members]);
        if (sameMembers(stored, next)) return null;
        return { batch: { scopeMembers: [{ seed, members: next }] }, change: { scopes: [], seeds: [seed] } };
      });
    // A change of the excluded users applies from the next sync on, never halfway through one.
    const skipped = excluded;

    /** Every user reached, with their homeserver, `null` for one unresolved. */
    let reached = new Map<string, string | null>();
    let passes = 0;
    const traverse = async (ctx: OperationContext) => {
      counters.usersPerHop = [];
      seedReach = undefined;
      reached = new Map();
      passes += 1;
      // A second run of the operation reads everything again: a pass of its own, its progress from zero, and nobody
      // the first one read counts as current, as a log it read was renamed under it.
      Object.assign(scopeProgress, { traversing: true, again: passes > 1, measured: false, hops: [] });
      if (passes > 1 && current !== null) {
        current.full.clear();
        current.window.clear();
        writeCurrent();
      }
      const known = { full: new Set(current?.full ?? []), window: new Set(current?.window ?? []) };
      const readWhole = (read: 'full' | 'window', user: string) => {
        if (current === null) return;
        current[read].add(user);
        writeCurrent();
      };
      const members = new Map([[seed, 0]]);
      let frontier = [seed];
      let resolving = resolveAll(ctx, frontier);
      // Told with the next request's stats, or the stage's end: never a status of its own.
      const progressed = (work: HopWork, read: 'full' | 'window', users: number) => {
        work[read] += users;
      };
      /**
       * Counts each of the users read once every group of the kind told it so, as each one's read ends; `rest` counts
       * the ones not told yet, as the homeserver's read ends or fails: tried counts as read.
       */
      const perUser = (work: HopWork, read: 'full' | 'window', users: readonly string[], groups: number) => {
        const told = new Map<string, number>();
        const counted = new Set<string>();
        /** Per user not counted yet, the share of their window read credited to the hop's `partial`, below 1. */
        const credited = new Map<string, number>();
        /** Per user, in the group read now: how far back their stream reached, and the files its records need. */
        const depths = new Map<string, number>();
        const files = new Map<string, { added: number; tried: number }>();
        const count = (user: string) => {
          if (counted.has(user)) return;
          counted.add(user);
          work.partial -= credited.get(user) ?? 0;
          credited.delete(user);
          progressed(work, read, 1);
        };
        /**
         * A group read is reading the stream back and fetching the files its records need before they show, half each;
         * a user's credit is the groups told read and that share of the one under way, and never goes back.
         */
        const credit = (user: string) => {
          if (counted.has(user)) return;
          const depth = depths.get(user) ?? 0;
          const own = files.get(user);
          const fetched = own === undefined || own.added === 0 ? depth : own.tried / own.added;
          const share = Math.min(1, ((told.get(user) ?? 0) + (depth + fetched) / 2) / groups);
          const before = credited.get(user) ?? 0;
          if (share <= before) return;
          credited.set(user, share);
          work.partial += share - before;
        };
        return {
          // How far a stream read back moves the share, never the count of people read.
          onDepth: (reading: readonly string[], depth: number) => {
            for (const user of reading) {
              depths.set(user, Math.max(depths.get(user) ?? 0, depth));
              credit(user);
            }
            changed();
          },
          // The files a round's people wait on move the share too, and the step's count of files.
          onFiles: (waiting: readonly string[], added: number, tried: number) => {
            work.files += added;
            work.filesTried += tried;
            for (const user of waiting) {
              const own = files.get(user) ?? { added: 0, tried: 0 };
              files.set(user, { added: own.added + added, tried: Math.min(own.added + added, own.tried + tried) });
              credit(user);
            }
            changed();
          },
          onRead: (done: readonly string[]) => {
            for (const user of done) {
              const times = (told.get(user) ?? 0) + 1;
              told.set(user, times);
              depths.delete(user);
              files.delete(user);
              if (times !== groups) {
                credit(user);
                continue;
              }
              count(user);
              readWhole(read, user);
            }
            changed();
          },
          rest: () => {
            for (const user of users) count(user);
          },
        };
      };
      /** Each hop's activity, read beside its graph and the hops after it; failures wait for the end. */
      const windows: Promise<void>[] = [];
      const errors: unknown[] = [];
      try {
        for (let hop = 0; frontier.length > 0; hop += 1) {
          counters.usersPerHop.push(frontier.length);
          // Who a sync since the last one ended brought current is read: counted at once, and not read again.
          const fullRead = frontier.filter((user) => known.full.has(user)).length;
          const windowRead = frontier.filter((user) => known.window.has(user)).length;
          const work: HopWork = {
            users: frontier.length,
            full: fullRead,
            window: windowRead,
            partial: 0,
            files: 0,
            filesTried: 0,
          };
          scopeProgress.hops.push(work);
          // The share stands from the first step with a graph left to read, or the pass's end: before it, the steps
          // hold only whom the syncs before this one read, and the steps past them only the syncs that read every graph
          // knew empty, so a share of them alone would start below where those syncs stood.
          if (fullRead < frontier.length) scopeProgress.measured = true;
          changed();
          const homeserverOf = await resolving;
          const seedHomeserver = homeserverOf.get(seed) ?? null;
          for (const [user, homeserver] of homeserverOf) reached.set(user, homeserver);
          for (const [homeserver, users] of grouped(homeserverOf)) facts.resolvedTo(homeserver, users.length);
          const toRead = (read: 'full' | 'window') =>
            new Map([...homeserverOf].filter(([user]) => !known[read].has(user)));
          // A part waiting for no saved pack reads at once, the others once theirs landed or failed, on from it.
          const servedFull = splitBySaved(grouped(toRead('full')), 'full');
          const servedWindow = splitBySaved(grouped(toRead('window')), 'window');
          // Nothing of an unresolved user is read: they count as read at once.
          const unresolved = (read: 'full' | 'window') =>
            [...toRead(read).values()].filter((homeserver) => homeserver === null).length;
          progressed(work, 'full', unresolved('full'));
          progressed(work, 'window', unresolved('window'));
          // A nearer hop's reads go first at each homeserver: the feed shows the hop after the seed.
          const atHop = { ...ctx, rank: hop };
          // Per part, the runs of the hop's full groups once their pages are read, which the files of its users' windows
          // wait for; nothing if that read fails.
          const graphs = new Map([...servedFull.keys()].map((part) => [part, deferred<readonly Run<D>[]>()] as const));
          const graphOf = new Map(
            [...servedFull].flatMap(([part, users]) => users.map((user) => [user, part] as const)),
          );
          const graphsFor = (users: readonly string[]) => {
            const parts = new Set(users.flatMap((user) => graphOf.get(user) ?? []));
            if (parts.size === 0) return undefined;
            return Promise.all([...parts].map((part) => graphs.get(part)?.promise ?? [])).then((runs) => runs.flat());
          };
          // The window read needs no link, so a feed's newest posts do not wait for the hop's whole graph: only which
          // of an author's files are read does, and that needs the graph's events, not its files nor its commit.
          const window = eachPart(ctx, servedWindow, (part, users) => {
            const each = perUser(work, 'window', users, windowGroups.length);
            const graph = graphsFor(users);
            return syncWindow(atHop, part.homeserver, users, each.onRead, each.onDepth, each.onFiles, graph).finally(
              each.rest,
            );
          });
          windows.push(
            window
              .then(() => {
                if (hop > 0) return;
                seedReach = {
                  homeserver: seedHomeserver,
                  failed: seedHomeserver !== null && ctx.failed.has(seedHomeserver),
                };
                changed();
              })
              .catch((error: unknown) => {
                errors.push(error);
              }),
          );
          await eachPart(ctx, servedFull, (part, users) => {
            const each = perUser(work, 'full', users, fullGroups.length);
            return syncFull(atHop, part.homeserver, users, each.onRead, (runs) => graphs.get(part)?.resolve(runs))
              .then(() => undefined)
              .finally(() => {
                each.rest();
                graphs.get(part)?.resolve([]);
              });
          });
          const next = hop < options.hops ? await nextHop(frontier, members, hop + 1, skipped) : [];
          // Lookups go to the resolvers, not the homeservers: the next hop's run while this hop's activity is read.
          resolving = resolveAll(ctx, next);
          // Awaited at the next hop; when this one throws first, its rejection is dropped here.
          resolving.catch(() => undefined);
          throwIfAborted(signal);
          // The hop's graph names the next one: they join the stored members at once, so answers grow during a first
          // sync, the seed's as soon as its profile and follows are in. None leaves before the sync ends.
          await publish(members);
          frontier = next;
        }
        Object.assign(scopeProgress, { traversing: false, measured: true });
        changed();
      } finally {
        await Promise.all(windows);
      }
      if (errors.length > 0) throw errors[0];
      // Each hop's reads dated more of the logs: a window read before them that no longer reaches its start reads on
      // before the sync ends, so it never ends on a window it has not read.
      await eachHomeserver(grouped(reached), (homeserver, users) => settleWindow(ctx, homeserver, users));
      return members;
    };
    // Nobody waits for it: the requests of an operation someone waits for go first at each homeserver.
    const { value: members, ctx } = await operation(contextOf(signal, 'background'), traverse);
    throwIfAborted(signal);
    // The members replace the stored ones, and whatever is stored that neither they nor a visit need goes with them:
    // a member who left, and anything another writer brought in since the last sync.
    await serve(seed, () => members, []);
    await retain(seed);
    facts.sweepEnded(reached, ctx.failed, await heldOnOfUsers(reached.keys()));
    const reachedNone = seen.size === failed.size && answeredLookups === 0 && (seen.size > 0 || counters.lookups > 0);
    // Before it settles, so a sync asked for right after starts afresh. Best effort: without it the next session knows
    // no time until its own first sync, and who this one read counts as current until the next one ends.
    const endedAt = now();
    await store.writeMeta?.(syncedKey(seed), String(endedAt)).catch(() => undefined);
    // Nobody is current after it until the next sync reads them, even one that ends in the same millisecond.
    current = { seed, after: String(endedAt), full: new Set(), window: new Set() };
    writeCurrent();
    await writingCurrent;
    return {
      endedAt,
      members,
      failedHomeservers: [...ctx.failed],
      unresolvedUsers: [...ctx.unresolved],
      networkUnreachable: reachedNone,
    };
  }

  async function syncUsers(users: readonly string[], signal?: AbortSignal, force = false): Promise<UsersOutcome> {
    let resolved: ReadonlyMap<string, string | null> = new Map();
    const { ctx } = await operation({ ...contextOf(signal), force }, async (op) => {
      const homeserverOf = await resolveAll(op, [...new Set(users)]);
      resolved = homeserverOf;
      // The full groups and the newest window are separate scopes read from separate streams: someone waits for both.
      const served = grouped(homeserverOf);
      const reads = await Promise.allSettled([
        readFull(op, homeserverOf),
        eachHomeserver(served, (homeserver, batch) => syncNewest(op, homeserver, batch)),
      ]);
      for (const read of reads) if (read.status === 'rejected') throw read.reason;
    });
    throwIfAborted(signal);
    facts.retried(resolved, ctx.failed, await heldOnOfUsers(resolved.keys()));
    return { failedHomeservers: [...ctx.failed], homeservers: resolved };
  }

  function leafError({ group, paths }: LeafRequest): InvalidIndexInputError | null {
    if (domain.groups.some(({ id }) => id === group)) {
      return new InvalidIndexInputError(`leaf group ${group} is one of the domain's groups`);
    }
    // A leaf reads inside the domain's paths, as every other read does.
    if (paths.length === 0 || !paths.every((path) => allPaths.some((prefix) => path.startsWith(prefix)))) {
      return new InvalidIndexInputError(`leaf paths of ${group} must lie inside the domain's paths`);
    }
    return null;
  }

  async function syncLeaves(
    leaves: readonly LeafRequest[],
    signal?: AbortSignal,
    priority: Priority = 'foreground',
  ): Promise<LeavesOutcome> {
    const errors = leaves.map(leafError);
    const valid = leaves.filter((_, i) => errors[i] === null);
    const { ctx } = await operation(contextOf(signal, priority), async (op) => {
      const homeserverOf = await resolveAll(op, [...new Set(valid.map(({ author }) => author))]);
      // One restore check per homeserver, before any leaf of it is read.
      const readable = new Set<string>();
      for (const homeserver of grouped(homeserverOf).keys()) {
        if (await ready(op, homeserver)) readable.add(homeserver);
      }
      await Promise.all(
        valid.map(async ({ author, group, paths }) => {
          const homeserver = homeserverOf.get(author) ?? null;
          if (homeserver === null || !readable.has(homeserver)) return;
          const leaf: PathGroup = { id: group, paths: [...paths], history: 'full' };
          await onHomeserver(op, homeserver, () => syncGroup(op, homeserver, leaf, [author], fromHead));
        }),
      );
    });
    throwIfAborted(signal);
    return { failedHomeservers: [...ctx.failed], errors };
  }

  async function syncLeaf(leaf: LeafRequest, signal?: AbortSignal): Promise<SyncOutcome> {
    const error = leafError(leaf);
    if (error !== null) throw error;
    const { failedHomeservers } = await syncLeaves([leaf], signal);
    return { failedHomeservers };
  }

  async function backfill(
    author: string,
    groupId: string,
    pages: number,
    signal?: AbortSignal,
    priority: Priority = 'foreground',
  ) {
    // A full group is read whole by every sync: nothing lies below what is stored of it.
    const group = windowGroups.find(({ id }) => id === groupId);
    if (group === undefined) throw new InvalidIndexInputError(`no windowed group ${groupId}`);
    const ctx = contextOf(signal, priority);
    const homeserver = (await store.readUserHomeserver(author))?.homeserver ?? null;
    if (homeserver === null) return { tail: null, pages: 0, events: 0, files: 0 };
    const scope = { author, homeserver, group: group.id };
    // Like every read, under the epoch the restore check confirms, so a page read before a restore is never kept. A
    // step right after another shares its check: a restore found meanwhile moved the epoch, refusing what it read.
    const state = await store.readHomeserverState(homeserver);
    const shared = backfillChecks.get(homeserver);
    const fresh = shared !== undefined && isLogName(state, shared.epoch) && now() - shared.at < BACKFILL_CHECK_MS;
    if (fresh) {
      ctx.epochs.set(homeserver, shared.epoch);
      ctx.clocks.set(homeserver, state.clock);
      ctx.checked.set(homeserver, Promise.resolve(true));
    }
    const { value } = await operation(ctx, async (op) => {
      const step = { pages: 0, events: 0, files: 0 };
      if (!(await ready(op, homeserver))) return step;
      const epoch = op.epochs.get(homeserver);
      if ((!fresh || op !== ctx) && epoch !== undefined) {
        void checkedOf(op, homeserver).then((passed) => {
          if (passed) backfillChecks.set(homeserver, { epoch, at: now() });
        });
      }
      await untilStale(op, async () => {
        for (; step.pages < pages; step.pages += 1) {
          // Read each time: the last run may have joined a lower stored range, and reading resumes below it. Without
          // a range, as after a window that held none of the author's events, it starts at their newest event.
          const tail = topTailOf(await store.readCoverage(scope));
          // Older records come newest first by their own time: the history stored above where the read stream ends,
          // else the slice below it and the history that brings above its own end.
          let tried = await fill.fetchHistory(op, scope, options.sliceLimit, historyFrom(op, homeserver, tail));
          if (tried === 0) {
            if (tail === CURSOR_ZERO) break;
            const read = await readSlice(op, scope, group, tail);
            // An empty newest slice: the author has no event in the group.
            if (tail === null && read === 0) break;
            step.events += read;
            const below = topTailOf(await store.readCoverage(scope));
            tried = await fill.fetchHistory(op, scope, options.sliceLimit, historyFrom(op, homeserver, below));
          }
          step.files += tried;
        }
        return checkedOf(op, homeserver);
      });
      return step;
    });
    return { tail: topTailOf(await store.readCoverage(scope)), ...value };
  }

  function indexFilesOf(user: string, files: IndexFiles, timeoutMs: number, signal?: AbortSignal): IndexFiles {
    const via =
      (priority: 'foreground' | 'background') =>
      async <T>(request: () => Promise<T>): Promise<T> => {
        // Queued with the crawl's requests to the homeserver stored for the owner; before one is, as on a new device
        // whose first requests these are, apart, since nothing else asks it yet.
        const homeserver = (await store.readUserHomeserver(user))?.homeserver ?? user;
        return send(contextOf(signal, priority), homeserver, 'index', timeoutMs, () => {
          activity('requests', 1);
          return request();
        });
      };
    // A lock lives 30 s: refreshing and releasing it never waits behind a crawl.
    const behind = via('background');
    const ahead = via('foreground');
    return {
      list: (prefix) => behind(() => files.list(prefix)),
      read: (path) =>
        behind(async () => {
          const bytes = await files.read(path);
          activity('bytes', bytes?.byteLength ?? 0);
          return bytes;
        }),
      write: (path, bytes, lock) => behind(() => files.write(path, bytes, lock)),
      delete: (path, lock) => behind(() => files.delete(path, lock)),
      lock: (path, seconds) => ahead(() => files.lock(path, seconds)),
      refresh: (lock, seconds) => ahead(() => files.refresh(lock, seconds)),
      unlock: (lock) => ahead(() => files.unlock(lock)),
    };
  }

  return {
    indexFilesOf,
    verifyMark,
    visit,
    evictUnserved: (seed) => serve(seed, (stored) => stored, []),
    syncScope,
    backfill,
    syncUsers,
    syncLeaf,
    syncLeaves,
    hydrate: fill.hydrate,
    progress: (): CrawlProgress => scopeProgressOf(scopeProgress, options.hops + 1, fill.progress()),
    homeservers: facts.homeservers,
    missing: facts.missing,
    adoptMissing: facts.adoptMissing,
    adoptHomeservers: facts.adoptHomeservers,
    adoptStats(taken) {
      const { usersPerHop, lookups, streamRequests, bodyRequests, events } = taken;
      Object.assign(counters, { usersPerHop: [...usersPerHop], lookups, streamRequests, bodyRequests, events });
      seedReach = taken.seed === undefined ? undefined : { ...taken.seed };
      changed();
    },
    currentWrite: () => writingCurrent,
    setExcluded(users) {
      excluded = new Set(users);
    },
    storageUse: () => (storage === null ? null : { ...storage }),
    stats,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onCommit(listener) {
      commitListeners.add(listener);
      return () => {
        commitListeners.delete(listener);
      };
    },
  };
}
