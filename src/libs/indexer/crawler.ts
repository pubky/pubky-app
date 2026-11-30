import {
  chunks,
  createRequestGate,
  mapLimit,
  sleep,
  throwIfAborted,
  timerSchedule,
  untilAborted,
  withDeadline,
} from './concurrency';
import {
  contextOf,
  type Counter,
  fromHead,
  headOf,
  ONE,
  type OperationContext,
  readAtOf,
  readStateOf,
  StaleReadError,
  topTailOf,
} from './crawler.context';
import { createFill } from './crawler.fill';
import { createRequests } from './crawler.request';
import {
  type Crawler,
  type CrawlerParams,
  type CrawlerStats,
  DEFAULT_CRAWLER_OPTIONS,
  type LeafRequest,
  type LeavesOutcome,
  type StoreChange,
  type SyncOutcome,
  type SyncResult,
} from './crawler.types';
import { createWindowReads } from './crawler.window';
import { CURSOR_ZERO } from './cursor';
import type { PathGroup } from './domain.types';
import { contactEpoch, type Epoch, isRestoreEpoch, NO_EPOCH, restoreEpoch } from './epoch';
import { HomeserverUnreachableError, IndexerError, InvalidIndexInputError } from './indexer.errors';
import type { Cursor, Run } from './indexer.types';
import { readForward } from './paging';
import { foldEvents } from './run';
import { isLogName, isMarkEvent, isVerifiable, scopeOf } from './store.helpers';
import type { HighWater, MarkVerdict, StoreBatch } from './store.types';
import type { IndexFiles } from './transport.types';

/** A run changes what is served when it brings entries or does not extend the stored top range. */
const LOOKUP_CONCURRENCY = 8;
/** How long a resolved homeserver is used before resolving the user again. */
const HOMESERVER_TTL_MS = 6 * 60 * 60 * 1000;
/** Deadline of one homeserver lookup; past it the lookup fails like any other. */
const LOOKUP_TIMEOUT_MS = 10 * 1000;
/**
 * How long a restore check a `backfill` made serves the steps after it under the same epoch: the steps of one scroll
 * come seconds apart, and any operation reads under its own check for as long as it runs.
 */
const BACKFILL_CHECK_MS = 30 * 1000;

const changesServed = (run: Run<unknown>, storedHead: Cursor | null): boolean =>
  run.entries.length > 0 || (storedHead !== null && run.tail !== storedHead);

const sameMembers = (a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): boolean =>
  a.size === b.size && [...b].every(([user, hop]) => a.get(user) === hop);

/** A user's homeserver as resolved: the one served, and another a fresh lookup named, not read yet. */
interface Resolution {
  served: string | null;
  named: string | null;
}

/** The users by the homeserver to read them on: the one `moving` names, else the one served. */
function grouped(homeserverOf: ReadonlyMap<string, string | null>, moving: ReadonlyMap<string, string>) {
  const byHomeserver = new Map<string, string[]>();
  for (const [user, served] of homeserverOf) {
    const homeserver = moving.get(user) ?? served;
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

  /** Every request to a homeserver, of every operation, queues here, so the crawler and not the browser orders them. */
  const gate = createRequestGate(options.homeserverConcurrency, { now, sleep: (ms) => wait(ms) });
  const counters = { usersPerHop: [] as number[], lookups: 0, streamRequests: 0, bodyRequests: 0, events: 0 };
  let seedReach: CrawlerStats['seed'];
  let excluded: ReadonlySet<string> = new Set(options.excluded);
  const seen = new Set<string>();
  const failed = new Set<string>();
  /** Lookups in flight by user, so operations running together resolve a user once. */
  const lookups = new Map<string, Promise<Resolution>>();
  /** Per homeserver, the epoch and time of the last restore check a `backfill` made, which the next steps share. */
  const backfillChecks = new Map<string, { epoch: Epoch; at: number }>();
  const listeners = new Set<(stats: CrawlerStats) => void>();
  const commitListeners = new Set<(change: StoreChange) => void>();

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
    changed();
  };
  const markFailed = (ctx: OperationContext, homeserver: string) => {
    ctx.failed.add(homeserver);
    failed.add(homeserver);
    changed();
  };

  /**
   * Commits the batch, leaves the files of the records it stored without them to the fill, and reports the change;
   * false, with nothing changed, when the batch is stale.
   */
  async function commit(batch: StoreBatch<D>, change: StoreChange): Promise<boolean> {
    if ((await store.commit(batch)).stale) return false;
    fill.noteRuns(batch);
    if (change.scopes.length === 0 && change.seeds.length === 0) return true;
    for (const listener of commitListeners) listener(change);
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
    gate,
    count,
    markFailed,
  });
  const { reader, tryHomeserver, attachBodies, send } = requests;
  const fill = createFill<D>({ store, domain, now, options, requests, markFailed, commit });
  const { syncWindow, syncNewest, readSlice } = createWindowReads<D>({
    store,
    domain,
    now,
    options,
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
    const scopes = (await store.listScopes()).filter((scope) => scope.homeserver === homeserver);
    const epoch = restoreEpoch(ctx.epochs.get(homeserver) ?? NO_EPOCH, now());
    await commit({ ...readAtOf(ctx, homeserver), deleteHomeservers: [{ homeserver, epoch }] }, { scopes, seeds: [] });
    fill.dropUnfilled((scope) => scope.homeserver !== homeserver);
    // Read again: the deletion that started it may be another operation's, which found the restore first.
    ctx.epochs.set(homeserver, (await store.readHomeserverState(homeserver)).epoch);
    // The clock went with the log: the times of the old cursors say nothing about the new ones.
    ctx.clocks.set(homeserver, []);
    ctx.unsaved.delete(homeserver);
  }

  const verifyMark = (homeserver: string, mark: HighWater, signal?: AbortSignal) =>
    verify(contextOf(signal, 'background'), homeserver, mark);

  /** Whether the homeserver may be crawled now: not failed, not backing off, checked for a restore. */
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
    if (state.failure !== null && state.failure.retryAt > now()) {
      markFailed(ctx, homeserver);
      return false;
    }
    let check = ctx.checked.get(homeserver);
    if (check === undefined) {
      ctx.epochs.set(homeserver, state.epoch);
      ctx.clocks.set(homeserver, state.clock);
      check = tryHomeserver(ctx, homeserver, () => detectRestore(ctx, homeserver, state.highWater));
      ctx.checked.set(homeserver, check);
    }
    return check;
  }

  /** The stored head of each user in the group, in batch order, `null` for a user with nothing stored. */
  async function storedHeads(homeserver: string, group: PathGroup, users: readonly string[]) {
    const heads = new Map<string, Cursor | null>();
    for (const user of users) {
      heads.set(user, headOf(await store.readCoverage({ author: user, homeserver, group: group.id })));
    }
    return heads;
  }

  /** Commits runs read from the homeserver; a stale commit ends the operation's reads of it (`untilStale`). */
  async function commitRuns(homeserver: string, batch: StoreBatch<D>, change: StoreChange): Promise<void> {
    if (!(await commit(batch, change))) throw new StaleReadError(homeserver);
  }

  /** Runs `work`; a commit refused as stale ends it, leaving the homeserver to the operation's end (`operation`). */
  async function untilStale(work: () => Promise<boolean>): Promise<boolean> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof StaleReadError) return false;
      throw error;
    }
  }

  /** Runs `work` on the homeserver once it is ready, a failure kept to it (`tryHomeserver`). Whether it ran. */
  function onHomeserver(ctx: OperationContext, homeserver: string, work: () => Promise<void>): Promise<boolean> {
    return untilStale(async () => (await ready(ctx, homeserver)) && tryHomeserver(ctx, homeserver, work));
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
   * a homeserver it read: everything it read there, committed or refused, is void, so it did not do what it says. A
   * homeserver renamed again during the second run fails for it. The second run reads from what is stored, so it
   * costs a request per batch where nothing changed. The outcome, and the context of the run that counts.
   */
  async function operation<T>(
    ctx: OperationContext,
    run: (ctx: OperationContext) => Promise<T>,
  ): Promise<{ value: T; ctx: OperationContext }> {
    const value = await run(ctx);
    if ((await renamed(ctx)).length === 0) return { value, ctx };
    const again = contextOf(ctx.signal, ctx.priority);
    const second = await run(again);
    for (const homeserver of await renamed(again)) markFailed(again, homeserver);
    return { value: second, ctx: again };
  }

  /** Reads one batch forward from its tails and commits the run of each user that moved, with the new high water. */
  async function crawlBatch(
    ctx: OperationContext,
    homeserver: string,
    group: PathGroup,
    tails: ReadonlyMap<string, Cursor>,
    stored: ReadonlyMap<string, Cursor | null>,
  ) {
    const read = reader(ctx, homeserver, group.paths, options.pageLimit);
    const { heads, events } = await readForward(tails, options.pageLimit, read);
    const runs: Run<D>[] = [];
    for (const [author, tail] of tails) {
      const head = heads.get(author) ?? tail;
      if (head <= tail) continue;
      runs.push(foldEvents<D>({ author, homeserver, group: group.id }, tail, head, events.get(author) ?? []));
    }
    await attachBodies(ctx, runs);
    const scopes = runs.filter((run) => changesServed(run, stored.get(run.author) ?? null)).map(scopeOf);
    await commitRuns(homeserver, { applyRuns: runs, ...readStateOf(ctx, homeserver) }, { scopes, seeds: [] });
  }

  /** Crawls the group for the users batch by batch, each from the tail `tailOf` gives for its stored head. */
  async function syncGroup(
    ctx: OperationContext,
    homeserver: string,
    group: PathGroup,
    users: readonly string[],
    tailOf: (head: Cursor | null) => Cursor,
  ) {
    for (const batch of chunks(users, options.batchSize)) {
      const heads = await storedHeads(homeserver, group, batch);
      const tails = new Map<string, Cursor>();
      for (const [user, head] of heads) tails.set(user, tailOf(head));
      await crawlBatch(ctx, homeserver, group, tails, heads);
    }
  }

  /** Whether the full groups of the users were read whole. */
  function syncFull(ctx: OperationContext, homeserver: string, users: readonly string[]): Promise<boolean> {
    return onHomeserver(ctx, homeserver, async () => {
      for (const group of fullGroups) await syncGroup(ctx, homeserver, group, users, fromHead);
    });
  }

  /** Runs `work` for every homeserver at once, so a slow one holds up none of the others; rethrows after all end. */
  async function eachHomeserver<T>(
    byHomeserver: ReadonlyMap<string, T>,
    work: (homeserver: string, items: T) => Promise<void>,
  ) {
    const errors: unknown[] = [];
    await Promise.all(
      [...byHomeserver].map(([homeserver, items]) =>
        work(homeserver, items).catch((error: unknown) => {
          errors.push(error);
        }),
      ),
    );
    if (errors.length > 0) throw errors[0];
  }

  /** The user's homeserver as resolved: the one served, and another a fresh lookup named instead (`lookUp`). */
  async function resolve(ctx: OperationContext, user: string): Promise<Resolution> {
    throwIfAborted(ctx.signal);
    let pending = lookups.get(user);
    if (pending === undefined) {
      pending = lookUp(user).finally(() => lookups.delete(user));
      lookups.set(user, pending);
    }
    // A shared lookup outlives this operation, so an abort leaves it running for the others.
    return untilAborted(pending, ctx.signal);
  }

  /**
   * The homeserver stored for the user while fresh, else what the transport finds. A lookup proves nothing by itself:
   * a resolver misses a record it cannot reach, and a stale record names a homeserver the user left. So a homeserver
   * found before stays served, and another one the lookup names is only `named`, to read (`readFull`); a failed lookup
   * or one that finds no record is asked again next time.
   */
  async function lookUp(user: string): Promise<Resolution> {
    const cached = await store.readUserHomeserver(user);
    const served = cached?.homeserver ?? null;
    if (cached !== null && now() - cached.resolvedAt < HOMESERVER_TTL_MS) return { served, named: null };
    count('lookups');
    let found: string | null;
    try {
      found = await withDeadline(() => transport.resolveHomeserver(user), LOOKUP_TIMEOUT_MS, schedule);
    } catch (error) {
      if (!(error instanceof IndexerError)) throw error;
      return { served, named: null };
    }
    if (served !== null && found !== served) return { served, named: found };
    await store.commit({ userHomeservers: [{ user, value: { homeserver: found, resolvedAt: now() } }] });
    return { served: found, named: null };
  }

  /** Resolves the users: the homeserver served for each, and the users a lookup named another one for. */
  async function resolveAll(ctx: OperationContext, users: readonly string[]) {
    const resolved = await mapLimit(users, LOOKUP_CONCURRENCY, (user) => resolve(ctx, user));
    const homeserverOf = new Map<string, string | null>();
    const moving = new Map<string, string>();
    users.forEach((user, i) => {
      const { served, named } = resolved[i];
      homeserverOf.set(user, served);
      if (named !== null) moving.set(user, named);
      for (const homeserver of [served, named]) if (homeserver !== null) seen.add(homeserver);
    });
    changed();
    return { homeserverOf, moving };
  }

  /** The heads of the user's full groups on the homeserver, as one string to compare. */
  const fullHeads = async (user: string, homeserver: string) =>
    JSON.stringify(
      await Promise.all(
        fullGroups.map(async ({ id }) =>
          String(headOf(await store.readCoverage({ author: user, homeserver, group: id }))),
        ),
      ),
    );

  /**
   * Reads the full groups of the users, each on the homeserver a lookup named for them or else the one served, every
   * homeserver at once. A user is served on the named homeserver once its read brought events of theirs; a read there
   * with none keeps the one served until the next lookup, and a failed one leaves the lookup to be asked again. The
   * homeservers read whole.
   */
  async function readFull(
    ctx: OperationContext,
    homeserverOf: Map<string, string | null>,
    moving: ReadonlyMap<string, string>,
  ): Promise<Set<string>> {
    const before = new Map<string, string>();
    for (const [user, homeserver] of moving) before.set(user, await fullHeads(user, homeserver));
    const read = new Set<string>();
    await eachHomeserver(grouped(homeserverOf, moving), async (homeserver, users) => {
      if (await syncFull(ctx, homeserver, users)) read.add(homeserver);
    });
    for (const [user, homeserver] of moving) {
      if (!read.has(homeserver)) continue;
      const moved = (await fullHeads(user, homeserver)) !== before.get(user);
      // Read again: an operation beside this one may have read the events first and moved the user already.
      const kept = (await store.readUserHomeserver(user))?.homeserver ?? null;
      const value = { homeserver: moved ? homeserver : kept, resolvedAt: now() };
      const scopes = moved ? fullGroups.map(({ id }) => ({ author: user, homeserver, group: id })) : [];
      await commit({ userHomeservers: [{ user, value }] }, { scopes, seeds: [] });
      homeserverOf.set(user, value.homeserver);
    }
    return read;
  }

  /**
   * Users the frontier links to that are not in scope yet, added to `members` until the cap. A user's links are their
   * stored graph on the homeserver served, unless a restore dropped it and no read of this operation brought it back:
   * then they are unknown, and every member one hop further in `before` stays, since any of them may be theirs.
   */
  async function nextHop(
    frontier: readonly string[],
    homeserverOf: ReadonlyMap<string, string | null>,
    read: ReadonlySet<string>,
    members: Map<string, number>,
    hop: number,
    skipped: ReadonlySet<string>,
    before: ReadonlyMap<string, number>,
  ): Promise<string[]> {
    const next: string[] = [];
    for (const user of frontier) {
      const homeserver = homeserverOf.get(user) ?? null;
      if (homeserver === null) continue;
      const { live, entries, coverage } = await store.readScope({ author: user, homeserver, group: scopeGroupId });
      const known =
        read.has(homeserver) ||
        coverage.length > 0 ||
        !isRestoreEpoch((await store.readHomeserverState(homeserver)).epoch);
      const links = known
        ? domain.linksOf(live, entries)
        : [...before].flatMap(([member, at]) => (at === hop ? [member] : []));
      for (const link of links) {
        if (members.size >= options.maxUsers) return next;
        if (members.has(link) || skipped.has(link)) continue;
        members.set(link, hop);
        next.push(link);
      }
    }
    return next;
  }

  async function syncScope(seed: string, signal?: AbortSignal): Promise<SyncResult> {
    Object.assign(counters, { lookups: 0, streamRequests: 0, bodyRequests: 0, events: 0 });
    seen.clear();
    failed.clear();
    changed();

    const before = await store.readScopeMembers(seed);
    let written: ReadonlyMap<string, number> = before;
    /** Commits the members when they differ from the stored ones, or always when `always`. */
    const publish = async (next: ReadonlyMap<string, number>, always: boolean) => {
      const same = sameMembers(written, next);
      if (same && !always) return;
      await commit({ scopeMembers: [{ seed, members: next }] }, { scopes: [], seeds: same ? [] : [seed] });
      written = next;
    };
    // A change of the excluded users applies from the next sync on, never halfway through one.
    const skipped = excluded;

    const traverse = async (ctx: OperationContext) => {
      counters.usersPerHop = [];
      seedReach = undefined;
      const members = new Map([[seed, 0]]);
      let frontier = [seed];
      let resolving = resolveAll(ctx, frontier);
      /** Each hop's activity, read beside its graph and the hops after it; failures wait for the end. */
      const windows: Promise<void>[] = [];
      const errors: unknown[] = [];
      try {
        for (let hop = 0; frontier.length > 0; hop += 1) {
          counters.usersPerHop.push(frontier.length);
          changed();
          const { homeserverOf, moving } = await resolving;
          const served = grouped(homeserverOf, new Map());
          const seedHomeserver = homeserverOf.get(seed) ?? null;
          // The window read needs no link, so a feed's newest posts do not wait for the hop's whole graph.
          const window = eachHomeserver(served, (homeserver, users) => syncWindow(ctx, homeserver, users));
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
          const read = await readFull(ctx, homeserverOf, moving);
          const next =
            hop < options.hops ? await nextHop(frontier, homeserverOf, read, members, hop + 1, skipped, before) : [];
          // Lookups go to the resolvers, not the homeservers: the next hop's run while this hop's activity is read.
          resolving = resolveAll(ctx, next);
          // Awaited at the next hop; when this one throws first, its rejection is dropped here.
          resolving.catch(() => undefined);
          throwIfAborted(signal);
          // The hop's graph names the next one: they join the stored members at once, so answers grow during a first
          // sync, the seed's as soon as its profile and follows are in. None leaves before the sync ends.
          await publish(new Map([...before, ...members]), false);
          frontier = next;
        }
      } finally {
        await Promise.all(windows);
      }
      if (errors.length > 0) throw errors[0];
      return members;
    };
    // Nobody waits for it: the requests of an operation someone waits for go first at each homeserver.
    const { value: members, ctx } = await operation(contextOf(signal, 'background'), traverse);
    throwIfAborted(signal);
    await publish(members, true);
    return { members, failedHomeservers: [...ctx.failed] };
  }

  async function syncUsers(users: readonly string[], signal?: AbortSignal): Promise<SyncOutcome> {
    const { ctx } = await operation(contextOf(signal), async (op) => {
      const { homeserverOf, moving } = await resolveAll(op, [...new Set(users)]);
      await readFull(op, homeserverOf, moving);
      const served = grouped(homeserverOf, new Map());
      await eachHomeserver(served, (homeserver, batch) => syncNewest(op, homeserver, batch));
    });
    throwIfAborted(signal);
    return { failedHomeservers: [...ctx.failed] };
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

  async function syncLeaves(leaves: readonly LeafRequest[], signal?: AbortSignal): Promise<LeavesOutcome> {
    const errors = leaves.map(leafError);
    const valid = leaves.filter((_, i) => errors[i] === null);
    const { ctx } = await operation(contextOf(signal), async (op) => {
      const { homeserverOf } = await resolveAll(op, [...new Set(valid.map(({ author }) => author))]);
      // One restore check per homeserver, before any leaf of it is read.
      const readable = new Set<string>();
      for (const homeserver of grouped(homeserverOf, new Map()).keys()) {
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

  async function backfill(author: string, groupId: string, pages: number, signal?: AbortSignal) {
    const group = domain.groups.find(({ id }) => id === groupId);
    if (group === undefined) throw new InvalidIndexInputError(`unknown group ${groupId}`);
    const ctx = contextOf(signal);
    const homeserver = (await store.readUserHomeserver(author))?.homeserver ?? null;
    if (homeserver === null) return { tail: null, pages: 0, events: 0 };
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
      const step = { pages: 0, events: 0 };
      if (!(await ready(op, homeserver))) return step;
      const epoch = op.epochs.get(homeserver);
      if ((!fresh || op !== ctx) && epoch !== undefined) backfillChecks.set(homeserver, { epoch, at: now() });
      await untilStale(async () => {
        for (; step.pages < pages; step.pages += 1) {
          // Read each time: the last run may have joined a lower stored range, and reading resumes below it. Without
          // a range, as after a window that held none of the author's events, it starts at their newest event.
          const tail = topTailOf(await store.readCoverage(scope));
          if (tail === CURSOR_ZERO) break;
          const read = await readSlice(op, scope, group, tail);
          // An empty newest slice: the author has no event in the group.
          if (tail === null && read === 0) break;
          step.events += read;
        }
        return true;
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
        return send(contextOf(signal, priority), homeserver, 'index', timeoutMs, request);
      };
    // A lock lives 30 s: refreshing and releasing it never waits behind a crawl.
    const behind = via('background');
    const ahead = via('foreground');
    return {
      list: (prefix) => behind(() => files.list(prefix)),
      read: (path) => behind(() => files.read(path)),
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
    syncScope,
    backfill,
    syncUsers,
    syncLeaf,
    syncLeaves,
    hydrate: fill.hydrate,
    unfilled: fill.unfilled,
    forgetUnfilled: fill.forgetUnfilled,
    setExcluded(users) {
      excluded = new Set(users);
    },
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
