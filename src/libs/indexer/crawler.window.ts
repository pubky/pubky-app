import { chunks, mapLimit, yieldIfSpent } from './concurrency';
import {
  coveragesOf,
  fromHead,
  headOf,
  highestOf,
  lowestOf,
  ONE,
  type OperationContext,
  readStateOf,
  topTailOf,
} from './crawler.context';
import { type Requests, type Unfillable, unfillableOf } from './crawler.request';
import type { CrawlerOptions, StoreChange } from './crawler.types';
import { CURSOR_ZERO } from './cursor';
import type { Domain, PathGroup } from './domain.types';
import { isHistory } from './history';
import type { Coverage, Cursor, RecordEntry, Run } from './indexer.types';
import { compactRuns } from './merge';
import { foldEvents } from './run';
import { scopeId, scopeOf } from './store.helpers';
import type { Continuation, IndexStore, ScopeKey, StoreBatch } from './store.types';
import { buildTimeTable, cursorAt, estimateMs, isOnTime, type TimeSample } from './timeTable';
import type { AuthoredStreamEvent } from './transport.types';

const MICROS_PER_MS = BigInt(1000);

/** Paths of one user's window: those that render before they show, and all of them. */
interface Held {
  rendered: number;
  paths: number;
}

const NOTHING_HELD: Held = Object.freeze({ rendered: 0, paths: 0 });
const NO_CAP: Held = Object.freeze({ rendered: Infinity, paths: Infinity });

/**
 * What a window holds of these paths, for any start: how many, the render ones no date of their path makes history, and
 * the dates (ms) of the other render ones, sorted. `heldAt` counts it for a start without going through the paths.
 */
export interface HeldDates {
  paths: number;
  undated: number;
  dated: readonly number[];
}

export function heldDatesOf<D>(domain: Domain<D>, group: string, paths: Iterable<string>): HeldDates {
  return patchHeldDates(domain, group, { paths: 0, undated: 0, dated: [] }, [], paths);
}

/** What `held` holds less the paths `gone` and with the paths `came`, as `heldDatesOf` counts them. */
export function patchHeldDates<D>(
  domain: Domain<D>,
  group: string,
  held: HeldDates,
  gone: Iterable<string>,
  came: Iterable<string>,
): HeldDates {
  const windowed = domain.groups.some(({ id, history }) => id === group && history === 'window');
  let count = held.paths;
  let undated = held.undated;
  const out: number[] = [];
  const left: number[] = [];
  const each = (paths: Iterable<string>, by: number, dates: number[]) => {
    for (const path of paths) {
      count += by;
      if (domain.needsBody(path) !== 'render') continue;
      const micros = windowed ? domain.timeOfPath(path) : null;
      if (micros === null) undated += by;
      else dates.push(Number(micros / MICROS_PER_MS));
    }
  };
  each(gone, -1, out);
  each(came, 1, left);
  if (out.length === 0 && left.length === 0) return { paths: count, undated, dated: held.dated };
  const dated = [...held.dated];
  for (const ms of out.sort((a, b) => a - b)) {
    const at = firstAtOrAfter(dated, ms);
    if (dated[at] === ms) dated.splice(at, 1);
  }
  const sorted = left.length * 8 > dated.length ? [...dated, ...left].sort((a, b) => a - b) : dated;
  if (sorted === dated) for (const ms of left) dated.splice(firstAtOrAfter(dated, ms), 0, ms);
  return { paths: count, undated, dated: sorted };
}

/** The index of the first date at or after `ms` in the sorted dates. */
function firstAtOrAfter(dated: readonly number[], ms: number): number {
  let low = 0;
  let high = dated.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (dated[middle] < ms) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** What a window starting at `startMs` holds of them: history renders nothing of it (`isHistory`). */
export function heldAt({ paths, undated, dated }: HeldDates, startMs: number): Held {
  let low = 0;
  let high = dated.length;
  // The first date the window holds; one before the start in whole microseconds is history.
  const start = Math.floor(startMs);
  while (low < high) {
    const middle = (low + high) >> 1;
    if (dated[middle] < start) low = middle + 1;
    else high = middle;
  }
  return { rendered: undated + dated.length - low, paths };
}

/** What a user's window of the group, starting at `startMs`, holds of these paths: history renders nothing of it. */
export const heldOf = <D>(domain: Domain<D>, group: string, paths: Iterable<string>, startMs: number): Held =>
  heldAt(heldDatesOf(domain, group, paths), startMs);

/** Whether a window holding this is at one of the caps, so a sync reads it no further back. */
export const atWindowCap = (held: Held, options: Pick<CrawlerOptions, 'windowMaxEntries' | 'windowMaxPaths'>) =>
  held.rendered >= options.windowMaxEntries || held.paths >= options.windowMaxPaths;

/**
 * Where a window read of a user starts and stops: below `top`, or at their newest event for `null`, down to the
 * cutoff, or to `floor`, their stored head, where the read joins what is stored. `held` is what their top range holds
 * already, when the read continues below it.
 */
interface WindowBound {
  top: Cursor | null;
  floor: Cursor | null;
  held: Held;
}

/** How a newest-first read goes: events per page, pages per batch, the cursor every user stops at, the caps per user. */
interface NewestFirstPlan<D> {
  limit: number;
  pages: number;
  cutoff: () => Cursor | null;
  cap: Held;
  /** Told the users whose read stopped and whose range is committed, as each round lands. */
  onRead?: (users: readonly string[]) => void;
  /**
   * Told, as each page lands, the users still reading and how far back their shared stream reached, 0 to 1 of the
   * way from now to the window start: one batch's people read as one stream, so they move together.
   */
  onDepth?: (users: readonly string[], depth: number) => void;
  /**
   * Told, for the users a round commits, the files their records need before they show as the round lists them
   * (`added`), and each one as it is tried (`tried`): a round's people commit only once its files are in.
   */
  onFiles?: (users: readonly string[], added: number, tried: number) => void;
  /**
   * What a round's files wait for: which files of an author the domain reads depends on their full groups, whose runs
   * read it gives, before their own files and commit.
   */
  filesAfter?: Promise<readonly Run<D>[]>;
}

/**
 * Users' events to commit newest first, each user's in their range `(tail, top]`, which `joins` the stored range below
 * whose tail `top` is, unless `top` is the newest event read of them.
 */
interface Below {
  ranges: ReadonlyMap<string, { top: Cursor; tail: Cursor; joins: boolean }>;
  events: readonly AuthoredStreamEvent[];
}

interface WindowDeps<D> {
  store: IndexStore<D>;
  domain: Domain<D>;
  now: () => number;
  options: CrawlerOptions;
  /** Where the window starts now (ms): the configured window, or later where a storage limit shortened it. */
  windowStart: () => number;
  requests: Requests<D>;
  windowGroups: readonly PathGroup[];
  onHomeserver: (ctx: OperationContext, homeserver: string, work: () => Promise<void>) => Promise<boolean>;
  syncGroup: (
    ctx: OperationContext,
    homeserver: string,
    group: PathGroup,
    users: readonly string[],
    tailOf: (coverage: Coverage) => Cursor,
    onRead?: (users: readonly string[]) => void,
    filesAfter?: Promise<readonly Run<D>[]>,
  ) => Promise<void>;
  commitRuns: (ctx: OperationContext, homeserver: string, batch: StoreBatch<D>, change: StoreChange) => Promise<void>;
}

/** The windowed groups' reads: newest first off the homeserver's clock, or a slice at a time. */
interface WindowReads<D> {
  /**
   * `onRead` hears, per window group, the users whose read of it is over, as each one's is; `onDepth` how far back the
   * read of those still reading reached (`NewestFirstPlan`); its files wait for `filesAfter`.
   */
  syncWindow(
    ctx: OperationContext,
    homeserver: string,
    users: readonly string[],
    onRead?: (users: readonly string[]) => void,
    onDepth?: (users: readonly string[], depth: number) => void,
    onFiles?: (users: readonly string[], added: number, tried: number) => void,
    filesAfter?: Promise<readonly Run<D>[]>,
  ): Promise<void>;
  /** Reads on the windows of the users that no longer reach the cutoff, as after reads of later hops. */
  settleWindow(ctx: OperationContext, homeserver: string, users: readonly string[]): Promise<void>;
  syncNewest(ctx: OperationContext, homeserver: string, users: readonly string[]): Promise<void>;
  readSlice(ctx: OperationContext, scope: ScopeKey, group: PathGroup, below: Cursor | null): Promise<number>;
}

/**
 * Adjacent slices, newest first, as one batch: each scope's runs as one, continuing only where the newest of them did,
 * since the older ones continue it.
 */
function joinSlices<D>(slices: ReadonlyArray<{ runs: Run<D>[]; continues: Continuation[] }>) {
  if (slices.length === 1) return slices[0];
  const byScope = new Map<string, Run<D>[]>();
  const continues: Continuation[] = [];
  for (const slice of slices) {
    const at = new Map(slice.continues.map((continuation) => [scopeId(continuation.scope), continuation]));
    for (const run of slice.runs) {
      const id = scopeId(scopeOf(run));
      const own = byScope.get(id);
      if (own !== undefined) {
        own.push(run);
        continue;
      }
      byScope.set(id, [run]);
      const continuation = at.get(id);
      if (continuation !== undefined) continues.push(continuation);
    }
  }
  return { runs: [...byScope.values()].flatMap((runs) => compactRuns(runs)), continues };
}

export function createWindowReads<D>(deps: WindowDeps<D>): WindowReads<D> {
  const { store, domain, now, options, windowGroups, onHomeserver, syncGroup, commitRuns } = deps;
  const { reader, bodyOf, attachBodies, readsOf } = deps.requests;
  /** Each homeserver's clock table, built again once the operation read more dated writes of it. */
  const tables = new WeakMap<TimeSample[], { size: number; table: TimeSample[] }>();
  function tableOf(ctx: OperationContext, homeserver: string): TimeSample[] {
    const samples = ctx.clocks.get(homeserver) ?? [];
    const known = tables.get(samples);
    if (known !== undefined && known.size === samples.length) return known.table;
    const table = buildTimeTable(samples, now());
    tables.set(samples, { size: samples.length, table });
    return table;
  }

  const windowStartMs = deps.windowStart;

  /** Per operation and homeserver, every cutoff placed: a read that stopped at one stopped for it. */
  const placed = new WeakMap<OperationContext, Map<string, Set<Cursor>>>();
  /** The cursor the homeserver's clock places at the start of the window, `null` while it may lie below all it knows. */
  function cutoffOf(ctx: OperationContext, homeserver: string): Cursor | null {
    const cutoff = cursorAt(tableOf(ctx, homeserver), windowStartMs());
    if (cutoff === null) return null;
    const byHomeserver = placed.get(ctx) ?? new Map<string, Set<Cursor>>();
    placed.set(ctx, byHomeserver);
    const cutoffs = byHomeserver.get(homeserver) ?? new Set<Cursor>();
    byHomeserver.set(homeserver, cutoffs.add(cutoff));
    return cutoff;
  }
  /** Whether the read of a range with this tail stopped at a cutoff the operation placed on the homeserver before. */
  const stoppedAtCutoff = (ctx: OperationContext, homeserver: string, tail: Cursor) =>
    placed.get(ctx)?.get(homeserver)?.has(tail) ?? false;

  /**
   * The users whose top range of the group does not reach the cutoff and who are at no cap, each to read on below its
   * tail. With `asked`, only those whose read stopped at an earlier cutoff, and not at the tail they were last asked
   * to read below: a read that stopped for another reason, as an answer that proved nothing, waits for the next sync.
   */
  async function shortOf(
    ctx: OperationContext,
    homeserver: string,
    group: PathGroup,
    users: readonly string[],
    asked?: ReadonlyMap<string, Cursor>,
  ): Promise<Map<string, WindowBound>> {
    const startMs = windowStartMs();
    const cutoff = cutoffOf(ctx, homeserver);
    const short = new Map<string, WindowBound>();
    const coverages = await coveragesOf(store, homeserver, group.id, users);
    for (const user of users) {
      const scope = { author: user, homeserver, group: group.id };
      const tail = topTailOf(coverages.get(user) ?? []);
      if (tail === null || tail === CURSOR_ZERO || (cutoff !== null && tail <= cutoff)) continue;
      if (asked !== undefined && (asked.get(user) === tail || !stoppedAtCutoff(ctx, homeserver, tail))) continue;
      const { entries } = await store.readScope(scope);
      const held = heldOf(
        domain,
        group.id,
        [...entries.values()].flatMap(({ cursor, path }) => (cursor > tail ? [path] : [])),
        startMs,
      );
      if (!atWindowCap(held, options)) short.set(user, { top: tail, floor: null, held });
    }
    return short;
  }

  /** Whether the cutoff moved down in the operation, below one a read of the homeserver may have stopped at. */
  function cutoffMoved(ctx: OperationContext, homeserver: string): boolean {
    const cutoff = cutoffOf(ctx, homeserver);
    return [...(placed.get(ctx)?.get(homeserver) ?? [])].some((earlier) => cutoff === null || earlier > cutoff);
  }

  /**
   * Reads newest first the users `below` holds, and on below the tails of those whose window the cutoff, moving down
   * as the read dates more of the log, no longer finds read, until it finds every one read. Only the first read is
   * told to `onRead`.
   */
  async function readDown(
    ctx: OperationContext,
    homeserver: string,
    group: PathGroup,
    users: readonly string[],
    below: ReadonlyMap<string, WindowBound>,
    callbacks: Pick<NewestFirstPlan<D>, 'onRead' | 'onDepth' | 'onFiles' | 'filesAfter'>,
  ) {
    const plan = {
      limit: options.pageLimit,
      pages: Infinity,
      cutoff: () => cutoffOf(ctx, homeserver),
      cap: { rendered: options.windowMaxEntries, paths: options.windowMaxPaths },
    };
    await readNewestFirst(ctx, homeserver, group, below, { ...plan, ...callbacks });
    const asked = new Map<string, Cursor>();
    for (let short = await shortOf(ctx, homeserver, group, users, asked); short.size > 0;) {
      for (const [user, { top }] of short) if (top !== null) asked.set(user, top);
      await readNewestFirst(ctx, homeserver, group, short, { ...plan, ...callbacks, onRead: undefined });
      short = await shortOf(ctx, homeserver, group, users, asked);
    }
  }

  /**
   * Keeps each user's windowed groups covered from their newest event down to the cutoff, the cursor the homeserver's
   * clock places at the start of the window. A user whose head the clock places inside the window catches up forward
   * from it; then one whose top range does not reach the cutoff, as after a sync that stopped halfway, is read newest
   * first below it unless it is at a cap already. A user with no history, or whose head lies before
   * the window, as on a device closed for longer than it, is read newest first from their newest event, down to the
   * cutoff or their head, so what a feed shows first arrives first and nothing older than the window is read forward.
   * The read events are the window's proof; of their records, those dated before the window start are history, whose
   * files wait for a backfill.
   */
  async function syncWindow(
    ctx: OperationContext,
    homeserver: string,
    users: readonly string[],
    onRead?: (users: readonly string[]) => void,
    onDepth?: (users: readonly string[], depth: number) => void,
    onFiles?: (users: readonly string[], added: number, tried: number) => void,
    filesAfter?: Promise<readonly Run<D>[]>,
  ) {
    if (windowGroups.length === 0) return;
    await onHomeserver(ctx, homeserver, async () => {
      for (const group of windowGroups) {
        const startMs = windowStartMs();
        const forward: string[] = [];
        const fresh = new Map<string, WindowBound>();
        const coverages = await coveragesOf(store, homeserver, group.id, users);
        for (const user of users) {
          const head = headOf(coverages.get(user) ?? []);
          // A clock with no sample yet says nothing: catching up is what the user's stored history asks for.
          if (head !== null && (estimateMs(tableOf(ctx, homeserver), head) ?? startMs) >= startMs) forward.push(user);
          else fresh.set(user, { top: null, floor: head, held: NOTHING_HELD });
        }
        await syncGroup(ctx, homeserver, group, forward, fromHead, undefined, filesAfter);
        const below = new Map([...fresh, ...(await shortOf(ctx, homeserver, group, forward))]);
        // Caught up from their head with nothing older to read: their window is read.
        onRead?.(forward.filter((user) => !below.has(user)));
        await readDown(ctx, homeserver, group, users, below, { onRead, onDepth, onFiles, filesAfter });
      }
    });
  }

  /**
   * Reads on the windows of the users that no longer reach the cutoff: reads of other users since theirs dated more of
   * the log, and the window starts lower than it did when they were read. Only a read stopped at a cutoff the
   * operation placed reads on, so while the cutoff never moved down nobody's window is looked at.
   */
  async function settleWindow(ctx: OperationContext, homeserver: string, users: readonly string[]) {
    if (windowGroups.length === 0 || !cutoffMoved(ctx, homeserver)) return;
    await onHomeserver(ctx, homeserver, async () => {
      for (const group of windowGroups) {
        await readDown(ctx, homeserver, group, users, await shortOf(ctx, homeserver, group, users, new Map()), {});
      }
    });
  }

  /**
   * Reads the users' group newest first from each one's top down to where their read stops: the plan's cutoff, once
   * it places one, their floor, the first path past a cap, the plan's last page or their stream start. A window's cutoff
   * comes from the homeserver's clock, to which every page read adds its dated writes, shared by every batch of the
   * homeserver: until the clock holds a write older than the window, a batch keeps reading. The batches commit as one
   * stream, newest events first: a round commits what every batch has read, everything above the highest point a
   * batch still reading has reached, while that batch reads its next page. The events read.
   */
  async function readNewestFirst(
    ctx: OperationContext,
    homeserver: string,
    group: PathGroup,
    bounds: ReadonlyMap<string, WindowBound>,
    plan: NewestFirstPlan<D>,
  ): Promise<number> {
    if (bounds.size === 0) return 0;
    const { limit } = plan;
    const startMs = windowStartMs();
    const read = reader(ctx, homeserver, group.paths, limit);
    let taken = 0;
    interface Batch {
      /** Per user, the head of the range still to commit. */
      tops: Map<string, Cursor>;
      /** Users whose head still to commit is their newest event read, above anything stored. */
      newest: Set<string>;
      /** Users whose read has not stopped yet. */
      reading: Set<string>;
      /** Per user whose read stopped, where. */
      ends: Map<string, Cursor>;
      /** Per user, the paths read, and how many of them render before they show. */
      paths: Map<string, Set<string>>;
      rendered: Map<string, number>;
      /** Per user, the lowest event kept. */
      lowest: Map<string, Cursor>;
      /** Users whose last dated record read lies inside the window: their own dates say it goes on below. */
      dating: Set<string>;
      /** Read and not committed yet. */
      events: AuthoredStreamEvent[];
      /** Every event of the users still reading above it is read. */
      low: Cursor;
      /** Pages read. */
      pages: number;
    }
    const end = (batch: Batch, user: string, cursor: Cursor) => {
      batch.reading.delete(user);
      batch.ends.set(user, cursor);
    };
    /**
     * Where the user's read stops once everything above it is read: their floor, and the cutoff unless their last
     * dated record read lies inside the window. The cutoff stands on the envelope of every date read, which a backdated
     * burst cannot lower; it is wrong only where nothing dated is known below such a burst, and a person whose own
     * dates are still in the window then reads on through it, the dates found below it placing the cutoff again.
     */
    const stopOf = (batch: Batch, user: string, cutoff: Cursor | null): Cursor | null => {
      const floor = bounds.get(user)?.floor ?? null;
      const at = batch.dating.has(user) ? null : cutoff;
      return floor === null ? at : at === null || floor > at ? floor : at;
    };
    /** Ends the user at their stop, or at `reached` when they kept events below it, all read down to `reached`. */
    const stopAt = (batch: Batch, user: string, stop: Cursor, reached: Cursor) =>
      end(batch, user, (batch.lowest.get(user) ?? stop + ONE) <= stop ? reached : stop);
    /** Stops the users whose reads everything above their stop is read for. */
    const settle = (batch: Batch) => {
      const cutoff = plan.cutoff();
      for (const user of [...batch.reading]) {
        const stop = stopOf(batch, user, cutoff);
        if (stop !== null && batch.low <= stop) stopAt(batch, user, stop, batch.low);
      }
    };
    /** Whether the event is a write its path dates inside the window, outside it, or neither (`null`). */
    const datedIn = (event: AuthoredStreamEvent): boolean | null => {
      const micros = event.type === 'PUT' ? domain.timeOfPath(event.path) : null;
      if (micros === null) return null;
      const sample = { cursor: event.cursor, ms: Number(micros / MICROS_PER_MS) };
      return isOnTime(sample, now()) ? sample.ms >= startMs : null;
    };
    /**
     * Takes in a page of the users still reading. Any page holds all their events down to its lowest cursor; a full one
     * goes on below it. Whether the page was short with users still reading, whose stream start needs a proof. A slice
     * at a time: dating a page's paths costs more than a task may take on a slow phone. The cutoff stays the one read
     * at the start, and the settle at the end reads it again.
     */
    const take = async (batch: Batch, page: readonly AuthoredStreamEvent[]): Promise<boolean> => {
      taken += page.length;
      batch.pages += 1;
      const cutoff = plan.cutoff();
      for (const event of [...page].sort((a, b) => (a.cursor > b.cursor ? -1 : 1))) {
        await yieldIfSpent();
        const user = event.author;
        if (!batch.reading.has(user)) continue;
        const inside = datedIn(event);
        if (inside === true) batch.dating.add(user);
        else if (inside === false) batch.dating.delete(user);
        const stop = stopOf(batch, user, cutoff);
        if (stop !== null && event.cursor <= stop) {
          stopAt(batch, user, stop, event.cursor);
          continue;
        }
        const paths = batch.paths.get(user) ?? new Set<string>();
        batch.paths.set(user, paths);
        if (!paths.has(event.path)) {
          // The range keeps the user's newest paths: it ends just above the first one past a cap.
          const held = bounds.get(user)?.held ?? NOTHING_HELD;
          const renders =
            domain.needsBody(event.path) === 'render' && !isHistory(domain, group.id, event.path, startMs);
          const rendered = batch.rendered.get(user) ?? 0;
          if (held.paths + paths.size >= plan.cap.paths || (renders && held.rendered + rendered >= plan.cap.rendered)) {
            end(batch, user, event.cursor);
            continue;
          }
          paths.add(event.path);
          if (renders) batch.rendered.set(user, rendered + 1);
        }
        batch.events.push(event);
        batch.lowest.set(user, event.cursor);
      }
      const lowest = lowestOf(page);
      if (lowest !== null) batch.low = lowest - ONE;
      settle(batch);
      const reachedMs = lowest === null ? null : estimateMs(tableOf(ctx, homeserver), lowest);
      const spanMs = now() - startMs;
      if (plan.onDepth !== undefined && reachedMs !== null && spanMs > 0 && batch.reading.size > 0) {
        plan.onDepth([...batch.reading], Math.min(1, Math.max(0, (now() - reachedMs) / spanMs)));
      }
      const short = page.length < limit;
      // The stream start read, or the plan's last full page: whoever is still reading stops at what was read.
      if (batch.low === CURSOR_ZERO || (!short && batch.pages >= plan.pages)) {
        for (const user of [...batch.reading]) end(batch, user, batch.low);
      }
      return short && batch.reading.size > 0;
    };
    /**
     * Ends the users still reading after a short page. A short page proves nothing below its lowest event: a stream
     * ends after its last event the same way it ends on a database error or a cut body. So one forward read of each
     * from their stop asks for their first event above it: one above everything read so far proves nothing lies
     * between, and the user stops at their stop. Otherwise, or with no answer, they stop at what was read.
     */
    const prove = async (batch: Batch) => {
      const cutoff = plan.cutoff();
      const users = [...batch.reading];
      const stops = new Map(users.map((user): [string, Cursor] => [user, stopOf(batch, user, cutoff) ?? CURSOR_ZERO]));
      const [first] = await reader(
        ctx,
        homeserver,
        group.paths,
        1,
      )(
        users.map((user) => {
          const stop = stops.get(user) ?? CURSOR_ZERO;
          return { user, cursor: stop === CURSOR_ZERO ? null : stop };
        }),
        false,
      );
      for (const user of users) {
        const top = batch.tops.get(user);
        const read = top !== undefined && top < batch.low ? top : batch.low;
        if (first !== undefined && first.cursor > read) stopAt(batch, user, stops.get(user) ?? CURSOR_ZERO, read);
        else end(batch, user, read);
      }
    };
    const readFirst = async (users: Array<[string, WindowBound]>): Promise<Batch> => {
      const page = await read(
        users.map(([user, { top }]) => ({ user, cursor: top === null ? null : top + ONE })),
        true,
      );
      const newest = page.length === 0 ? null : highestOf(page);
      const tops = new Map<string, Cursor>();
      for (const [user, bound] of users) {
        // A user read from the newest event with none in the page has no event above the page's newest.
        const top = bound.top ?? newest;
        if (top !== null) tops.set(user, top);
      }
      const batch: Batch = {
        tops,
        newest: new Set(users.flatMap(([user, { top }]) => (top === null ? [user] : []))),
        reading: new Set(users.map(([user]) => user)),
        ends: new Map(),
        paths: new Map(),
        rendered: new Map(),
        lowest: new Map(),
        dating: new Set(),
        events: [],
        // Nothing read yet: every user's range starts at their top.
        low: [...tops.values()].reduce((high, top) => (top > high ? top : high), CURSOR_ZERO),
        pages: 0,
      };
      if (await take(batch, page)) await prove(batch);
      return batch;
    };
    const readMore = async (batch: Batch) => {
      const page = await read(
        [...batch.reading].map((user) => {
          const top = batch.tops.get(user) ?? batch.low;
          return { user, cursor: (top < batch.low ? top : batch.low) + ONE };
        }),
        true,
      );
      if (await take(batch, page)) await prove(batch);
    };
    const batches = await Promise.all(chunks([...bounds], options.batchSize).map(readFirst));
    const told = new Set<string>();
    const tell = (users: readonly string[]) => {
      const fresh = users.filter((user) => !told.has(user));
      for (const user of fresh) told.add(user);
      if (fresh.length > 0) plan.onRead?.(fresh);
    };
    for (;;) {
      // Another batch's page may have placed the cutoff.
      for (const batch of batches) settle(batch);
      const reading = batches.filter((batch) => batch.reading.size > 0);
      const cut = reading.reduce<Cursor | null>((high, { low }) => (high === null || low > high ? low : high), null);
      const parts: Below[] = [];
      /** Users this round commits down to where their read stopped, or with nothing left to commit. */
      const finished: string[] = [];
      for (const batch of batches) {
        for (const user of batch.ends.keys()) if (!batch.tops.has(user)) finished.push(user);
        const ranges = new Map<string, { top: Cursor; tail: Cursor; joins: boolean }>();
        for (const [user, top] of batch.tops) {
          const ended = batch.ends.get(user);
          // A user still reading is committed down to the cut, which a batch still reading always sets.
          const tail = ended === undefined || (cut !== null && cut > ended) ? (cut ?? batch.low) : ended;
          if (top > tail) {
            ranges.set(user, { top, tail, joins: !batch.newest.has(user) });
            batch.newest.delete(user);
          }
          if (tail === ended) {
            batch.tops.delete(user);
            finished.push(user);
          } else if (top > tail) batch.tops.set(user, tail);
        }
        const inRange = (event: AuthoredStreamEvent) => {
          const range = ranges.get(event.author);
          return range !== undefined && event.cursor > range.tail && event.cursor <= range.top;
        };
        parts.push({ ranges, events: batch.events.filter(inRange) });
        batch.events = batch.events.filter((event) => {
          const top = batch.tops.get(event.author);
          const ended = batch.ends.get(event.author);
          return top !== undefined && event.cursor <= top && (ended === undefined || event.cursor > ended);
        });
      }
      const next = reading.find(({ low }) => low === cut);
      const settled = await Promise.allSettled([
        commitBelow(ctx, homeserver, group, parts, plan.onFiles, plan.filesAfter),
        next === undefined ? Promise.resolve() : readMore(next),
      ]);
      for (const outcome of settled) if (outcome.status === 'rejected') throw outcome.reason;
      tell(finished);
      if (next === undefined) break;
    }
    tell([...bounds.keys()]);
    return taken;
  }

  /**
   * Commits backwards reads of one homeserver as one stream: their events in slices of `sliceLimit`, newest
   * first. A slice commits once its files to render and every newer slice are in, so the top range only grows
   * downwards and a failure keeps every slice above it; the files of all slices are fetched together. A run below a
   * stored range or a newer slice continues it at its head, so one committed after that range went is refused.
   */
  async function commitBelow(
    ctx: OperationContext,
    homeserver: string,
    group: PathGroup,
    parts: readonly Below[],
    onFiles?: (users: readonly string[], added: number, tried: number) => void,
    filesAfter?: Promise<readonly Run<D>[]>,
  ) {
    const newestFirst = parts.flatMap(({ events }) => events).sort((a, b) => (a.cursor > b.cursor ? -1 : 1));
    const slices: Array<{ runs: Run<D>[]; continues: Continuation[] }> = [];
    let high: Cursor | null = null;
    for (let i = 0; i === 0 || i < newestFirst.length; i += options.sliceLimit) {
      const slice = newestFirst.slice(i, i + options.sliceLimit);
      const last = i + options.sliceLimit >= newestFirst.length;
      const low = last ? null : slice[slice.length - 1].cursor - ONE;
      // Each range folds its author's events alone: filtering the whole slice per range cost slices x users x events.
      const byAuthor = new Map<string, AuthoredStreamEvent[]>();
      for (const event of slice) {
        const own = byAuthor.get(event.author);
        if (own === undefined) byAuthor.set(event.author, [event]);
        else own.push(event);
      }
      const runs: Run<D>[] = [];
      const continues: Continuation[] = [];
      for (const part of parts) {
        for (const [author, range] of part.ranges) {
          const tail = low === null || range.tail > low ? range.tail : low;
          const head = high === null || range.top < high ? range.top : high;
          if (head <= tail) continue;
          const scope = { author, homeserver, group: group.id };
          const own = (byAuthor.get(author) ?? []).filter((event) => event.cursor > tail && event.cursor <= head);
          runs.push(foldEvents<D>(scope, tail, head, own));
          if (range.joins || head < range.top) continues.push({ scope, at: head });
          await yieldIfSpent();
        }
      }
      slices.push({ runs, continues });
      high = low;
    }
    const full = (await filesAfter) ?? [];
    const startMs = windowStartMs();
    const allRuns = slices.flatMap(({ runs }) => runs);
    const authors = [...new Set(allRuns.map((run) => run.author))];
    const made = await readsOf(
      authors.map((author) => ({ author, homeserver })),
      [...allRuns, ...full],
    );
    const reads = new Map(authors.map((author, i) => [author, made[i]]));
    const records: Array<{ index: number; run: Run<D>; record: RecordEntry<D> }> = [];
    const pending = slices.map(() => 0);
    /** Per slice, its records whose file can never be theirs, which its commit takes off the list. */
    const unfillable = slices.map((): Unfillable[] => []);
    for (const [index, { runs }] of slices.entries()) {
      for (const run of runs) {
        const readsFile = reads.get(run.author);
        for (const entry of run.entries) {
          if (
            entry.kind === 'record' &&
            domain.needsBody(entry.path) === 'render' &&
            !isHistory(domain, group.id, entry.path, startMs) &&
            (readsFile?.(entry.path) ?? true)
          ) {
            records.push({ index, run, record: entry });
            pending[index] += 1;
          }
        }
        await yieldIfSpent();
      }
    }
    const users = [...new Set(parts.flatMap(({ ranges }) => [...ranges.keys()]))];
    if (records.length > 0) onFiles?.(users, records.length, 0);
    /** Slices whose files, and every newer slice's, were in at the last flush; and slices a commit took. */
    let ready = 0;
    let next = 0;
    let stopped = false;
    let queued = false;
    const errors: unknown[] = [];
    let committing = Promise.resolve();
    const flush = () => {
      // Once a fetch failed, a fetch still in flight that ends later commits nothing after this call is over.
      while (!stopped && ready < slices.length && pending[ready] === 0) ready += 1;
      if (queued || next >= ready) return;
      queued = true;
      committing = committing
        .then(() => {
          queued = false;
          // Every slice ready once the commit before ends goes in one commit: each commit queues the view's reads.
          const from = next;
          const taken = slices.slice(from, ready);
          next = ready;
          // A slice whose newer one failed is not committed: it would sit below a gap.
          if (errors.length > 0) return undefined;
          const { runs, continues } = joinSlices(taken);
          return commitRuns(
            ctx,
            homeserver,
            {
              applyRuns: runs,
              continues,
              unfillable: unfillable.slice(from, next).flat(),
              ...readStateOf(ctx, homeserver),
            },
            { scopes: runs.map(scopeOf), seeds: [] },
          );
        })
        .catch((error: unknown) => {
          errors.push(error);
        });
    };
    flush();
    try {
      await mapLimit(records, options.homeserverConcurrency, async ({ index, run, record }) => {
        const body = await bodyOf(ctx, homeserver, run.author, record);
        if (body.kind === 'data') record.data = body.data;
        else if (body.kind === 'unusable') unfillable[index].push(unfillableOf(run, record));
        pending[index] -= 1;
        onFiles?.(users, 0, 1);
        flush();
      });
    } finally {
      stopped = true;
      await committing;
    }
    if (errors.length > 0) throw errors[0];
  }

  /**
   * The windowed groups of users loaded one by one, newest first, with no cutoff to look for and no range
   * read twice. A user whose history ends within a page of their newest event catches up forward from its head;
   * any other gets their newest page, read backwards as `backfill` reads, and `backfill` closes the gap below it.
   */
  async function syncNewest(ctx: OperationContext, homeserver: string, users: readonly string[]) {
    if (windowGroups.length === 0) return;
    await onHomeserver(ctx, homeserver, async () => {
      for (const group of windowGroups) {
        for (const user of users) {
          const scope = { author: user, homeserver, group: group.id };
          if (!(await catchUp(ctx, scope, group))) await readSlice(ctx, scope, group, null);
        }
      }
    });
  }

  /**
   * Reads one page of `sliceLimit` events forward from the scope's head and commits it when it is not full,
   * the scope then holding everything up to the newest event. False, with nothing committed, for a scope with no
   * history or one more than a page behind.
   */
  async function catchUp(ctx: OperationContext, scope: ScopeKey, group: PathGroup): Promise<boolean> {
    const head = headOf(await store.readCoverage(scope));
    if (head === null) return false;
    const limit = options.sliceLimit;
    const page = await reader(ctx, scope.homeserver, group.paths, limit)([{ user: scope.author, cursor: head }], false);
    if (page.length >= limit) return false;
    if (page.length === 0) return true;
    const run = foldEvents<D>(scope, head, highestOf(page), page);
    const unfillable = await attachBodies(ctx, [run]);
    await commitRuns(
      ctx,
      scope.homeserver,
      { applyRuns: [run], continues: [{ scope, at: head }], unfillable, ...readStateOf(ctx, scope.homeserver) },
      { scopes: [scopeOf(run)], seeds: [] },
    );
    return true;
  }

  /**
   * Reads the slice of `sliceLimit` events below `below`, a tail of the scope, or the newest slice when `null`, fetches
   * the files it needs to render and commits it: the newest-first read of one user for one page, with no cutoff. Its
   * events.
   */
  const readSlice = (ctx: OperationContext, scope: ScopeKey, group: PathGroup, below: Cursor | null) =>
    readNewestFirst(
      ctx,
      scope.homeserver,
      group,
      new Map([[scope.author, { top: below, floor: null, held: NOTHING_HELD }]]),
      { limit: options.sliceLimit, pages: 1, cutoff: () => null, cap: NO_CAP },
    );

  return { syncWindow, settleWindow, syncNewest, readSlice };
}
