import { type Epoch, NO_EPOCH } from './epoch';
import type { Coverage, Cursor, MergedRuns, Run, RunMeta } from './indexer.types';
import type { TimeSample } from './timeTable';

/** A run's scope: one author's paths of one group on one homeserver. The store keeps each scope merged. */
export type ScopeKey = RunMeta;

/** The homeserver a user publishes to, `null` when it did not resolve, as of `resolvedAt` (ms). */
export interface UserHomeserver {
  homeserver: string | null;
  resolvedAt: number;
}

/** What an event wrote, apart from its cursor and author: what tells it from another event at the same cursor. */
export interface MarkEvent {
  type: 'PUT' | 'DEL';
  path: string;
  /** The content hash the stream gave with a PUT. */
  hash?: string;
}

/**
 * The newest event seen on a homeserver. A homeserver deletes no event, so its log holds this event at this cursor
 * for good, unless the log went back, a restore or a rebuild: then the cursor names another event or none.
 */
export interface HighWater {
  cursor: Cursor;
  author: string;
  /** `null` for a mark an earlier release kept, which named no event: no check can confirm it. */
  event: MarkEvent | null;
}

/** Consecutive failures and when the homeserver may be tried again (ms). */
export interface FailureState {
  failures: number;
  retryAt: number;
}

export interface HomeserverState {
  /** Only ever rises within an epoch. */
  highWater: HighWater | null;
  /**
   * Names the homeserver's log (`epoch.ts`): what was read before a deletion is not read under the epoch after it.
   * `NO_EPOCH` until a batch names one. The name files are written with: the newest of the log's names.
   */
  epoch: Epoch;
  /**
   * The log's other names, from a device or a file that read it apart and named it otherwise, which a check found to
   * read this same log (`joinEpochs`). A batch read under any of them reads this log.
   */
  aliases: Epoch[];
  failure: FailureState | null;
  /** The homeserver's clock: its dated writes read so far, as `mergeClock` keeps them. A deletion empties it. */
  clock: TimeSample[];
}

export const EMPTY_HOMESERVER_STATE: Readonly<HomeserverState> = Object.freeze({
  highWater: null,
  epoch: NO_EPOCH,
  aliases: [],
  failure: null,
  clock: [],
});

/**
 * A high-water mark older than the stored one keeps the stored, and `clock` samples merge into the stored clock.
 * `epoch` names the log of a homeserver whose epoch is `NO_EPOCH` and changes nothing once one is named. Fields left
 * out keep their stored value.
 */
export interface HomeserverPatch {
  highWater?: HighWater;
  epoch?: Epoch;
  failure?: FailureState | null;
  clock?: TimeSample[];
}

/** A name a check found to name the homeserver's stored log too. */
export interface JoinEpoch {
  homeserver: string;
  epoch: Epoch;
}

/** The homeserver epoch a batch's reads of it were made under. */
export interface ReadAt {
  homeserver: string;
  epoch: Epoch;
}

/** The data of the record a scope stores for `path` at `cursor`. */
export interface RecordData<D> {
  scope: ScopeKey;
  path: string;
  cursor: Cursor;
  data: D;
}

/**
 * Changes applied together by `commit`, in this order: homeserver deletions, evictions, runs, record data, then user
 * homeservers, epoch joins, homeserver state patches and scope members.
 */
export interface StoreBatch<D> {
  /**
   * The epochs the batch's reads were made under. Unless each still names its homeserver's log, its epoch or one of
   * its aliases, the batch changes nothing: what it read may predate a deletion.
   */
  readAt?: ReadAt[];
  /**
   * Drops every scope stored under each homeserver and makes `epoch` its epoch, without a high-water mark, a clock or
   * other names.
   */
  deleteHomeservers?: Array<{ homeserver: string; epoch: Epoch }>;
  /**
   * Makes each `epoch` a name of its homeserver's stored log too, keeping everything stored: two names of one log cost
   * no data. The homeserver's epoch becomes the newest of its names (`compareEpochs`), so devices that joined the same
   * names write the same one; a homeserver never read takes it as its epoch.
   */
  joinEpochs?: JoinEpoch[];
  /** Forgets each scope's entries and coverage at or below the cutoff. */
  evictions?: Array<{ scope: ScopeKey; cutoff: Cursor }>;
  /** Merged into their scopes, in order. */
  applyRuns?: Run<D>[];
  /**
   * Each set on its record while the scope's entry of the path is still that record, at that cursor: the same as
   * applying the run of that one event with its data. Once the entry is replaced, evicted or deleted, it sets nothing.
   */
  recordData?: RecordData<D>[];
  userHomeservers?: Array<{ user: string; value: UserHomeserver }>;
  homeserverStates?: Array<{ homeserver: string; patch: HomeserverPatch }>;
  /** Replaces the users in scope of a seed, each with its hop distance. */
  scopeMembers?: Array<{ seed: string; members: ReadonlyMap<string, number> }>;
}

/** What a `commit` did. */
export interface Committed {
  refused: boolean;
  stamp: number | null;
}

/**
 * Scopes read in one read together with the state of their homeservers, so each run belongs to the log of the epoch
 * given with it: a commit between the reads of a run and of its epoch cannot pair them.
 */
export interface ScopesExport<D> {
  /** The state of each homeserver the asked scopes name. */
  homeservers: Map<string, HomeserverState>;
  /** By `scopeId`, the coverage of each asked scope that has any. */
  coverage: Map<string, Coverage>;
  /**
   * By `scopeId`, for each asked scope with coverage, the stamp of the last commit that changed it: its entries, the
   * data of one, or its coverage. Every commit that changes a scope stamps it higher than any stamp before.
   */
  stamps: Map<string, number>;
  /** With `runs`, by `scopeId`, each asked scope with coverage as `exportRuns` gives it; empty otherwise. */
  runs: Map<string, Run<D>[]>;
  /** With `runs`, by `scopeId` then path, the stamp of the commit that wrote each of those runs' entries. */
  written: Map<string, Map<string, number>>;
}

/**
 * The indexer's persistent state. Every call is atomic: a failed call changes nothing. Values are copied on the
 * way in and out, so callers never share objects with the store. Runs are validated on the way in.
 *
 * A scope is stored merged: per path its winning entry, and its coverage. After any runs are applied, in any
 * order, `readScope` equals `mergeRuns` of those runs and `exportRuns` equals their `compactRuns`.
 */
export interface IndexStore<D> {
  /** Merges each run into its scope. Writes only the entries the run wins. */
  applyRuns(runs: Run<D>[]): Promise<void>;
  /** An empty scope reads as `mergeRuns([])`. */
  readScope(scope: ScopeKey): Promise<MergedRuns<D>>;
  /** The scope's coverage alone, without loading its entries. */
  readCoverage(scope: ScopeKey): Promise<Coverage>;
  /** The scope as one run per contiguous range of its coverage. */
  exportRuns(scope: ScopeKey): Promise<Run<D>[]>;
  /**
   * The scopes' coverage and stamps, with `runs` their runs and the stamps of their entries too, and their homeservers'
   * states, all in one read.
   */
  exportScopes(scopes: readonly ScopeKey[], options: { runs: boolean }): Promise<ScopesExport<D>>;
  /** What the pure `evictBelow` makes of the scope's exported runs. */
  evictBelow(scope: ScopeKey, cutoff: Cursor): Promise<void>;
  /** Every scope with coverage. */
  listScopes(): Promise<ScopeKey[]>;
  /** The same as committing `deleteHomeservers: [{ homeserver, epoch }]`. */
  deleteHomeserver(homeserver: string, epoch: Epoch): Promise<void>;
  /** `null` when the user was never resolved. */
  readUserHomeserver(user: string): Promise<UserHomeserver | null>;
  /** Each of the users ever resolved, in one read; a user never resolved is left out. */
  readUserHomeservers(users: readonly string[]): Promise<Map<string, UserHomeserver>>;
  writeUserHomeserver(user: string, value: UserHomeserver): Promise<void>;
  /** `EMPTY_HOMESERVER_STATE` for a homeserver never written. */
  readHomeserverState(homeserver: string): Promise<HomeserverState>;
  patchHomeserverState(homeserver: string, patch: HomeserverPatch): Promise<void>;
  /** An empty map for a seed never written. */
  readScopeMembers(seed: string): Promise<Map<string, number>>;
  writeScopeMembers(seed: string, members: ReadonlyMap<string, number>): Promise<void>;
  /**
   * `refused` when an epoch of `readAt` no longer named its log, so the batch changed nothing; else the stamp the
   * commit gave the scopes it changed (`ScopesExport.stamps`), `null` when it changed none.
   */
  commit(batch: StoreBatch<D>): Promise<Committed>;
  /** A value the indexer keeps for itself, such as its writer id; `null` when never written. */
  readMeta?(key: string): Promise<string | null>;
  /** Optional with `readMeta`: a store without both keeps no saved index. */
  writeMeta?(key: string, value: string): Promise<void>;
}
