import { addRange } from './coverage';
import { CURSOR_ZERO, isValidCursor } from './cursor';
import type { Domain, PathGroup } from './domain.types';
import { type Epoch, isEpoch } from './epoch';
import { isHistory } from './history';
import { IndexerError, InvalidIndexInputError } from './indexer.errors';
import type { Coverage, Cursor, Entry, MergedRuns, Range, RecordEntry, Run } from './indexer.types';
import { replaces, sameEvent } from './merge';
import { matchesPath, type PathPattern } from './pathPattern';
import { assertValidRun, comparePaths } from './run';
import {
  EMPTY_HOMESERVER_STATE,
  type HighWater,
  type HomeserverPatch,
  type HomeserverState,
  type MembersRead,
  type ReadAt,
  type ScopeKey,
  type ScopesExport,
  type StoreBatch,
  type UserHomeserver,
  type Visit,
  type VisitEnd,
} from './store.types';
import { mergeClock } from './timeTable';
import type { AuthoredStreamEvent } from './transport.types';

/**
 * The generation of the rows an IndexedDB store keeps and of the messages tabs exchange over its coordination. A build
 * that changes either, or what a row means, bumps it, and as it is part of every name `storeName` gives, builds of two
 * generations never share a database, a lock or a channel: a tab of an older build never writes rows a newer one
 * misreads. Nothing deletes an older generation's database: no check tells that no tab of an older build still uses it.
 */
export const STORE_GENERATION = 12;

/** The name of `account`'s store under `prefix`: its database's, and the name its tabs' coordination takes. */
export const storeName = (prefix: string, account: string, generation = STORE_GENERATION): string =>
  `${prefix}${generation}-${account}`;

/**
 * Every name `account`'s store has had under `prefix`, this generation's among them: the one before generations were
 * named, and each generation's. What deletes an account's index on the device deletes them all.
 */
export const storeNames = (prefix: string, account: string): string[] => [
  `${prefix}${account}`,
  ...Array.from({ length: STORE_GENERATION }, (_, i) => storeName(prefix, account, i + 1)),
];

// Rules every `IndexStore` applies the same way, so the stores differ only in where they keep the data.

export const scopeId = ({ author, homeserver, group }: ScopeKey) => JSON.stringify([author, homeserver, group]);

export const scopeOf = ({ author, homeserver, group }: ScopeKey): ScopeKey => ({ author, homeserver, group });

/** The scopes of the lists, each once, the last copy of each kept. */
export const byId = (...lists: ReadonlyArray<readonly ScopeKey[]>): ScopeKey[] => [
  ...new Map(lists.flat().map((scope): [string, ScopeKey] => [scopeId(scope), scope])).values(),
];

/** Throws unless every run and cutoff of the batch is valid. */
export function assertValidBatch<D>(batch: StoreBatch<D>): void {
  for (const { cutoff } of batch.evictions ?? []) {
    if (!isValidCursor(cutoff)) throw new InvalidIndexInputError(`cutoff ${cutoff} is out of range`);
  }
  for (const run of batch.applyRuns ?? []) assertValidRun(run);
  const epochs = [
    ...(batch.deleteHomeservers ?? []).map(({ epoch }) => epoch),
    ...(batch.homeserverStates ?? []).flatMap(({ patch }) => (patch.epoch === undefined ? [] : [patch.epoch])),
  ];
  for (const epoch of epochs) if (!isEpoch(epoch)) throw new InvalidIndexInputError(`epoch ${epoch} is not one`);
  for (const { value } of batch.userHomeservers ?? []) {
    if (!Number.isSafeInteger(value.signedAt) || !Number.isFinite(value.resolvedAt)) {
      throw new InvalidIndexInputError(`resolution of ${value.homeserver} has no valid time`);
    }
  }
  for (const { cursor } of batch.recordData ?? []) {
    if (!isValidCursor(cursor)) throw new InvalidIndexInputError(`record cursor ${cursor} is out of range`);
  }
  for (const { at } of batch.continues ?? []) {
    if (!isValidCursor(at)) throw new InvalidIndexInputError(`continued cursor ${at} is out of range`);
  }
  for (const { at } of [...(batch.visits ?? []), ...(batch.endVisits ?? [])]) {
    if (!Number.isFinite(at)) throw new InvalidIndexInputError('a visit has no valid time');
  }
}

/** The stored entry with `data` when it is the record at `cursor`, else `null`: it was replaced since. */
export function withData<D>(stored: Entry<D> | undefined, cursor: Cursor, data: D): RecordEntry<D> | null {
  return stored?.kind === 'record' && stored.cursor === cursor ? { ...stored, data } : null;
}

interface AppliedRun<D> {
  /** The run's entries that beat the stored entry of their path, the only rows to write. */
  changed: Entry<D>[];
  coverage: Coverage;
}

/**
 * What merging `run` into its scope changes, given the scope's stored entry of a path and its coverage. Per path
 * the higher cursor wins. At an equal cursor the stored entry stays, unless it has no data and the run's copy has:
 * a run read from a saved index, which holds no data, never erases a stored body. `mergeRuns` picks the same way.
 */
export function applyRun<D>(
  run: Run<D>,
  stored: (path: string) => Entry<D> | undefined,
  coverage: readonly Range[],
): AppliedRun<D> {
  const changed: Entry<D>[] = [];
  for (const entry of run.entries) {
    const current = stored(entry.path);
    if (current !== undefined && entry.cursor === current.cursor && !sameEvent(current, entry)) {
      throw new InvalidIndexInputError(`runs disagree about ${entry.path} at cursor ${entry.cursor}`);
    }
    if (replaces(current, entry)) changed.push(entry);
  }
  return { changed, coverage: addRange(coverage, run) };
}

/** A stored scope in the shape and path order `mergeRuns` gives. */
export function scopeState<D>(entries: Iterable<Entry<D>>, coverage: Coverage): MergedRuns<D> {
  const trusted = coverage.length === 0 ? null : { ...coverage[coverage.length - 1] };
  const byPath = new Map<string, Entry<D>>();
  const live = new Map<string, RecordEntry<D>>();
  for (const entry of [...entries].sort((a, b) => comparePaths(a.path, b.path))) {
    byPath.set(entry.path, entry);
    if (entry.kind === 'record' && trusted !== null && entry.cursor > trusted.tail) live.set(entry.path, entry);
  }
  return { entries: byPath, live, coverage, trusted };
}

/** The scope as one run per contiguous range, as `compactRuns` gives it. */
export function runsOfScope<D>(scope: ScopeKey, { entries, coverage }: MergedRuns<D>): Run<D>[] {
  const winners = [...entries.values()];
  return coverage.map(({ tail, head }) => ({
    ...scopeOf(scope),
    tail,
    head,
    entries: winners.filter((entry) => entry.cursor > tail && entry.cursor <= head),
  }));
}

/** `coverage` without anything at or below `cutoff`, as the pure `evictBelow` trims runs. */
export function evictCoverage(coverage: readonly Range[], cutoff: Cursor): Coverage {
  return coverage
    .filter(({ head }) => head > cutoff)
    .map(({ tail, head }) => ({ tail: tail >= cutoff ? tail : cutoff, head }));
}

/**
 * What a store keeps of two resolutions of one user: the packet signed later, a stale packet never replacing a newer
 * one, whichever device or lookup brought it; an older or equal one only tells when the resolvers were last asked.
 */
export function newerResolution(stored: UserHomeserver | undefined, next: UserHomeserver): UserHomeserver {
  if (stored === undefined || next.signedAt > stored.signedAt) return next;
  return { ...stored, resolvedAt: Math.max(stored.resolvedAt, next.resolvedAt) };
}

/** The mark of a stream event: the event itself. */
export const markOf = ({ cursor, author, type, path, hash }: AuthoredStreamEvent): HighWater => ({
  cursor,
  author,
  event: hash === undefined ? { type, path } : { type, path, hash },
});

/**
 * Whether `event` is the mark's event: at its cursor, by its author, of its kind and path, and with its hash when the
 * mark has one.
 */
export const isMarkEvent = (event: AuthoredStreamEvent, { cursor, author, event: marked }: HighWater): boolean =>
  event.cursor === cursor &&
  event.author === author &&
  event.type === marked.type &&
  event.path === marked.path &&
  (marked.hash === undefined || event.hash === marked.hash);

/** Whether a check can confirm the mark: it lies past the stream start. */
export const isVerifiable = (mark: HighWater): boolean => mark.cursor > CURSOR_ZERO;

/** One string per mark, equal for two marks of the same event. */
export const markKey = ({ cursor, author, event }: HighWater): string =>
  JSON.stringify([String(cursor), author, event.type, event.path, event.hash ?? null]);

/** A stored homeserver state, `EMPTY_HOMESERVER_STATE` for none, as a copy of its fields. */
export function homeserverStateOf(stored: HomeserverState | undefined): HomeserverState {
  const { highWater, epoch, failure, clock } = stored ?? EMPTY_HOMESERVER_STATE;
  return { highWater, epoch, failure, clock: [...clock] };
}

/**
 * `current` with the fields `patch` sets; a field left out keeps its value, the mark only rises and new clock samples
 * merge into the clock.
 */
export function patchedState(current: Readonly<HomeserverState>, patch: HomeserverPatch): HomeserverState {
  const { highWater } = patch;
  const rises = highWater !== undefined && (current.highWater === null || highWater.cursor > current.highWater.cursor);
  return {
    highWater: rises ? highWater : current.highWater,
    epoch: current.epoch === EMPTY_HOMESERVER_STATE.epoch && patch.epoch !== undefined ? patch.epoch : current.epoch,
    failure: patch.failure !== undefined ? patch.failure : current.failure,
    clock:
      patch.clock === undefined || patch.clock.length === 0 ? current.clock : mergeClock(current.clock, patch.clock),
  };
}

/** The state a deletion that starts `epoch` leaves: no mark, no clock. */
export const deletedState = (current: Readonly<HomeserverState>, epoch: Epoch): HomeserverState => ({
  highWater: null,
  epoch,
  failure: current.failure,
  clock: [],
});

/** Whether `epoch` names the stored log, or, for `NO_EPOCH`, whether the homeserver was never read. */
export const isLogName = (state: Readonly<HomeserverState>, epoch: Epoch): boolean => epoch === state.epoch;

/** Whether every epoch the batch read under still names its homeserver's log. */
export const readsCurrent = (
  readAt: readonly ReadAt[] | undefined,
  current: (homeserver: string) => Readonly<HomeserverState>,
) => (readAt ?? []).every(({ homeserver, epoch }) => isLogName(current(homeserver), epoch));

/** Whether a record at the path has a file to fetch, by `StoreOptions.filePaths`: every one without them. */
export const needsFileOf =
  (filePaths: readonly PathPattern[] | undefined) =>
  (path: string): boolean =>
    filePaths === undefined || filePaths.some((pattern) => matchesPath(pattern, path));

/** The ids of the groups with `full` history among `groups`. */
export const fullGroupsOf = (groups: readonly PathGroup[] = []): ReadonlySet<string> =>
  new Set(groups.filter(({ history }) => history === 'full').map(({ id }) => id));

/** The scopes of full groups the batch's evictions and runs change, each once. */
export function fullScopesOf<D>(batch: StoreBatch<D>, full: ReadonlySet<string>): ScopeKey[] {
  const scopes = new Map<string, ScopeKey>();
  for (const scope of [...(batch.evictions ?? []).map(({ scope }) => scope), ...(batch.applyRuns ?? [])]) {
    if (full.has(scope.group)) scopes.set(scopeId(scope), scopeOf(scope));
  }
  return [...scopes.values()];
}

/**
 * Throws unless the coverage a commit leaves a scope of a full group is none or one range from the stream start: a
 * full group is trusted only whole, so a store never holds its newest part alone. No writer's input breaks it, only a
 * writer's bug, so it is no `InvalidIndexInputError`, which a crawl takes for a homeserver's fault.
 */
export function assertFromStart(scope: ScopeKey, coverage: Coverage): void {
  if (coverage.length === 0 || (coverage.length === 1 && coverage[0].tail === CURSOR_ZERO)) return;
  throw new IndexerError(`${scope.group} of ${scope.author} would not reach the stream start`);
}

/**
 * Whether the runs store a record without the file the domain needs for it, which a fill then fetches: history to a
 * window starting at `startMs` waits for a backfill instead.
 */
export const leavesFiles = <D>(domain: Domain<D>, runs: readonly Run<D>[], startMs: number): boolean =>
  runs.some(({ group, entries }) =>
    entries.some(
      (entry) =>
        entry.kind === 'record' &&
        entry.data === undefined &&
        domain.needsBody(entry.path) !== null &&
        !isHistory(domain, group, entry.path, startMs),
    ),
  );

/** Whether the cursor a run was read on from still lies in the scope's top range, given its coverage. */
export function continuesTop(at: Cursor, coverage: Coverage): boolean {
  const top = coverage[coverage.length - 1];
  return top !== undefined && top.tail <= at && at <= top.head;
}

export const sameMembers = (a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): boolean =>
  a.size === b.size && [...b].every(([user, hop]) => a.get(user) === hop);

/** Whether the members a batch read are still the stored ones, given the stored members of its seed. */
export const membersCurrent = (read: MembersRead | undefined, stored: (seed: string) => ReadonlyMap<string, number>) =>
  read === undefined || sameMembers(stored(read.seed), read.members);

export const visitKey = ({ author, group }: Pick<Visit, 'author' | 'group'>): string => JSON.stringify([author, group]);

/** The visit a store keeps of a stored one and a new one: the new one, asked for at the later time. */
export const laterVisit = (stored: Visit | undefined, next: Visit): Visit =>
  stored === undefined || next.at >= stored.at ? next : { ...next, at: stored.at };

/** Whether an end removes the stored visit: one asked for again after it is kept. */
export const ends = (stored: Visit | undefined, end: VisitEnd): boolean => stored !== undefined && stored.at <= end.at;

/** An empty export, to fill. */
export const emptyExport = <D>(): ScopesExport<D> => ({
  homeservers: new Map(),
  coverage: new Map(),
  stamps: new Map(),
  runs: new Map(),
  written: new Map(),
});

export const sameCoverage = (a: Coverage, b: Coverage) =>
  a.length === b.length && a.every((range, i) => range.tail === b[i].tail && range.head === b[i].head);
