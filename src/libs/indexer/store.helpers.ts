import { addRange } from './coverage';
import { CURSOR_ZERO, isValidCursor } from './cursor';
import { countedEpoch, type Epoch, isEpoch, newestEpoch, NO_EPOCH } from './epoch';
import { InvalidIndexInputError } from './indexer.errors';
import type { Coverage, Cursor, Entry, MergedRuns, Range, RecordEntry, Run } from './indexer.types';
import { replaces, sameEvent } from './merge';
import { assertValidRun, comparePaths } from './run';
import {
  EMPTY_HOMESERVER_STATE,
  type HighWater,
  type HomeserverPatch,
  type HomeserverState,
  type ReadAt,
  type ScopeKey,
  type ScopesExport,
  type StoreBatch,
} from './store.types';
import { mergeClock } from './timeTable';
import type { AuthoredStreamEvent } from './transport.types';

// Rules every `IndexStore` applies the same way, so the stores differ only in where they keep the data.

export const scopeId = ({ author, homeserver, group }: ScopeKey) => JSON.stringify([author, homeserver, group]);

export const scopeOf = ({ author, homeserver, group }: ScopeKey): ScopeKey => ({ author, homeserver, group });

/** Throws unless every run and cutoff of the batch is valid. */
export function assertValidBatch<D>(batch: StoreBatch<D>): void {
  for (const { cutoff } of batch.evictions ?? []) {
    if (!isValidCursor(cutoff)) throw new InvalidIndexInputError(`cutoff ${cutoff} is out of range`);
  }
  for (const run of batch.applyRuns ?? []) assertValidRun(run);
  const epochs = [
    ...(batch.deleteHomeservers ?? []).map(({ epoch }) => epoch),
    ...(batch.homeserverStates ?? []).flatMap(({ patch }) => (patch.epoch === undefined ? [] : [patch.epoch])),
    ...(batch.joinEpochs ?? []).map(({ epoch }) => epoch),
  ];
  for (const epoch of epochs) if (!isEpoch(epoch)) throw new InvalidIndexInputError(`epoch ${epoch} is not one`);
  for (const { cursor } of batch.recordData ?? []) {
    if (!isValidCursor(cursor)) throw new InvalidIndexInputError(`record cursor ${cursor} is out of range`);
  }
}

/** The stored entry with `data` when it is the record at `cursor`, else `null`: it was replaced since. */
export function withData<D>(stored: Entry<D> | undefined, cursor: Cursor, data: D): RecordEntry<D> | null {
  return stored?.kind === 'record' && stored.cursor === cursor ? { ...stored, data } : null;
}

export interface AppliedRun<D> {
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

/** A stored epoch in the current shape: an earlier release stored a count. */
const epochOf = (stored: unknown): Epoch =>
  typeof stored === 'number'
    ? countedEpoch(stored)
    : typeof stored === 'string'
      ? stored
      : EMPTY_HOMESERVER_STATE.epoch;

/** The mark of a stream event: the event itself. */
export const markOf = ({ cursor, author, type, path, hash }: AuthoredStreamEvent): HighWater => ({
  cursor,
  author,
  event: hash === undefined ? { type, path } : { type, path, hash },
});

/**
 * Whether `event` is the mark's event: at its cursor, by its author, of its kind and path, and with its hash when the
 * mark has one. Never for a mark that names no event.
 */
export const isMarkEvent = (event: AuthoredStreamEvent, { cursor, author, event: marked }: HighWater): boolean =>
  marked !== null &&
  event.cursor === cursor &&
  event.author === author &&
  event.type === marked.type &&
  event.path === marked.path &&
  (marked.hash === undefined || event.hash === marked.hash);

/** Whether a check can confirm the mark: it names an event, at a cursor past the stream start. */
export const isVerifiable = (mark: HighWater): boolean => mark.event !== null && mark.cursor > CURSOR_ZERO;

/** One string per mark, equal for two marks of the same event. */
export const markKey = ({ cursor, author, event }: HighWater): string =>
  JSON.stringify([String(cursor), author, event?.type ?? null, event?.path ?? null, event?.hash ?? null]);

/** A stored mark in the current shape: an earlier release kept no event, which leaves it unverifiable. */
const highWaterOf = (stored: Partial<HighWater> | null | undefined): HighWater | null =>
  stored?.cursor === undefined || stored.author === undefined
    ? null
    : { cursor: stored.cursor, author: stored.author, event: stored.event ?? null };

/** A stored homeserver state in the current shape, `EMPTY_HOMESERVER_STATE` for none. */
export function homeserverStateOf(stored: Partial<HomeserverState> | undefined): HomeserverState {
  return {
    highWater: highWaterOf(stored?.highWater),
    epoch: epochOf(stored?.epoch),
    aliases: [...(stored?.aliases ?? [])],
    failure: stored?.failure ?? null,
    clock: stored?.clock ?? [],
  };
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
    aliases: current.aliases,
    failure: patch.failure !== undefined ? patch.failure : current.failure,
    clock:
      patch.clock === undefined || patch.clock.length === 0 ? current.clock : mergeClock(current.clock, patch.clock),
  };
}

/** The state a deletion that starts `epoch` leaves: no mark, no clock. */
export const deletedState = (current: Readonly<HomeserverState>, epoch: Epoch): HomeserverState => ({
  highWater: null,
  epoch,
  aliases: [],
  failure: current.failure,
  clock: [],
});

/** Every name of the homeserver's stored log, its epoch first; none for a homeserver never read. */
export const namesOf = (state: Readonly<HomeserverState>): Epoch[] =>
  state.epoch === NO_EPOCH ? [] : [state.epoch, ...state.aliases];

/** Whether `epoch` names the stored log, or, for `NO_EPOCH`, whether the homeserver was never read. */
export const names = (state: Readonly<HomeserverState>, epoch: Epoch): boolean =>
  epoch === state.epoch || (epoch !== NO_EPOCH && state.aliases.includes(epoch));

/** The state once `epoch` names its log too: the newest name is the epoch, the others its aliases. */
export function joinedState(current: Readonly<HomeserverState>, epoch: Epoch): HomeserverState {
  const all = [...new Set([...namesOf(current), epoch])];
  const newest = newestEpoch(all);
  return { ...current, epoch: newest, aliases: all.filter((name) => name !== newest) };
}

/** Whether every epoch the batch read under still names its homeserver's log. */
export const readsCurrent = (
  readAt: readonly ReadAt[] | undefined,
  current: (homeserver: string) => Readonly<HomeserverState>,
) => (readAt ?? []).every(({ homeserver, epoch }) => names(current(homeserver), epoch));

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
