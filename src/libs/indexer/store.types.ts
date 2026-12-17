import type { PathGroup } from './domain.types';
import { type Epoch, NO_EPOCH } from './epoch';
import type { Coverage, Cursor, Entry, MergedRuns, RecordEntry, Run, RunMeta } from './indexer.types';
import type { PathPattern } from './pathPattern';
import type { TimeSample } from './timeTable';

/** A run's scope: one author's paths of one group on one homeserver. The store keeps each scope merged. */
export type ScopeKey = RunMeta;

/**
 * The homeserver a user publishes to, from the newest packet seen for them: signed at `signedAt` (microseconds), last
 * asked for at `resolvedAt` (ms). A commit keeps the one signed later (`newerResolution`).
 */
export interface UserHomeserver {
  homeserver: string;
  signedAt: number;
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
/**
 * What verifying a mark found: the live log `holds` its event, `refuted` when another event or none sits where it
 * must, `unanswered` when the answers prove neither.
 */
export type MarkVerdict = 'holds' | 'refuted' | 'unanswered';

export interface HighWater {
  cursor: Cursor;
  author: string;
  event: MarkEvent;
}

/** Consecutive failures and when the homeserver may be tried again (ms). */
interface FailureState {
  failures: number;
  retryAt: number;
}

export interface HomeserverState {
  /** Only ever rises within an epoch. */
  highWater: HighWater | null;
  /**
   * Names the homeserver's log in this store (`epoch.ts`): what was read before a deletion is not read under the epoch
   * after it. `NO_EPOCH` until a batch names one; only a deletion names it again.
   */
  epoch: Epoch;
  failure: FailureState | null;
  /** The homeserver's clock: its dated writes read so far, as `mergeClock` keeps them. A deletion empties it. */
  clock: TimeSample[];
}

export const EMPTY_HOMESERVER_STATE: Readonly<HomeserverState> = Object.freeze({
  highWater: null,
  epoch: NO_EPOCH,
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

/** The homeserver epoch a batch's reads of it were made under. */
export interface ReadAt {
  homeserver: string;
  epoch: Epoch;
}

/** The data of the record a scope stores for `path` at `cursor`. */
interface RecordData<D> {
  scope: ScopeKey;
  path: string;
  cursor: Cursor;
  data: D;
}

/** A stored record whose file is still to fetch, with the epoch of its homeserver read together with it. */
export interface UnfilledRecord<D> {
  scope: ScopeKey;
  record: RecordEntry<D>;
  epoch: Epoch;
}

/**
 * Per `scopeId`, a stamp (`ScopesExport.stamps`, `Committed.stamp`): a read given one reads of each scope it names only
 * the entries commits stamped after it, what changed since a reader last held the scope; of any other scope, all.
 */
export type SinceStamps = ReadonlyMap<string, number>;

/**
 * Where a read of `readUnfilled` starts, after the last record of the page before, how many it reads at most, and of
 * the scopes `since` names only the records whose entries commits stamped after their stamp there.
 */
interface UnfilledFrom {
  after?: UnfilledAfter | null;
  limit?: number;
  since?: SinceStamps;
}

declare const unfilledAfter: unique symbol;

/**
 * A place in the store's order of the records still to fetch, as a page of them ends: opaque, only the store that gave
 * it reads it, so each store keeps its own key there.
 */
export type UnfilledAfter = { readonly [unfilledAfter]: true };

/** A page of the records still to fetch, in the store's order, and where the next starts: `null` after the last. */
export interface UnfilledPage<D> {
  items: UnfilledRecord<D>[];
  next: UnfilledAfter | null;
}

/**
 * What was loaded on demand: a user's scopes of the domain's groups (`group` `null`), or one leaf scope read over
 * `paths`, last asked for at `at` (ms). Visits are shared by every tab of the store; `kind` names the limit it counts
 * against.
 */
export interface Visit {
  author: string;
  group: string | null;
  paths: string[];
  kind: string;
  at: number;
}

/** A visit as it ends: unless it was asked for again since `at`. */
export type VisitEnd = Pick<Visit, 'author' | 'group' | 'at'>;

/**
 * A run read on from a scope's stored range at `at`: up from its head, where the run's tail is, or down from its tail,
 * where the run's head is.
 */
export interface Continuation {
  scope: ScopeKey;
  at: Cursor;
}

/** A seed's members as a batch read them. */
export interface MembersRead {
  seed: string;
  members: ReadonlyMap<string, number>;
}

/**
 * Changes applied together by `commit`, in this order: homeserver deletions, evictions, runs, record data, unfillable
 * records, then user homeservers, homeserver state patches, scope members and visits.
 */
export interface StoreBatch<D> {
  /**
   * The epochs the batch's reads were made under. Unless each is still its homeserver's epoch, the batch changes
   * nothing: what it read may predate a deletion.
   */
  readAt?: ReadAt[];
  /**
   * Where the batch's runs were read on from a stored range. Unless each still lies in its scope's top range, the batch
   * changes nothing: the range it continues was evicted or dropped since, and the run alone would claim a range with
   * nothing stored below it, or, read downwards, a top range with nothing stored above it.
   */
  continues?: Continuation[];
  /**
   * The members the batch was decided on. Unless they are still the stored ones, the batch changes nothing: a commit
   * changed them since.
   */
  readMembers?: MembersRead;
  /** Drops every scope stored under each homeserver and makes `epoch` its epoch, without a high-water mark or a clock. */
  deleteHomeservers?: Array<{ homeserver: string; epoch: Epoch }>;
  /** Forgets each scope's entries and coverage at or below the cutoff. */
  evictions?: Array<{ scope: ScopeKey; cutoff: Cursor }>;
  /** Merged into their scopes, in order. */
  applyRuns?: Run<D>[];
  /**
   * Each set on its record while the scope's entry of the path is still that record, at that cursor: the same as
   * applying the run of that one event with its data. Once the entry is replaced, evicted or deleted, it sets nothing.
   */
  recordData?: RecordData<D>[];
  /**
   * Records whose file can never be their data, such as one too large for a record: each leaves the files to fetch
   * while the scope's entry of the path is still that record, at that cursor.
   */
  unfillable?: Array<{ scope: ScopeKey; path: string; cursor: Cursor }>;
  /** Each replaces the stored one only when signed later; otherwise it only moves `resolvedAt` up. */
  userHomeservers?: Array<{ user: string; value: UserHomeserver }>;
  homeserverStates?: Array<{ homeserver: string; patch: HomeserverPatch }>;
  /** Replaces the users in scope of a seed, each with its hop distance. */
  scopeMembers?: Array<{ seed: string; members: ReadonlyMap<string, number> }>;
  /** Each replaces the visit of its author and group, keeping the later `at`. */
  visits?: Visit[];
  /** Each deletes the visit of its author and group unless it was asked for after `at`. */
  endVisits?: VisitEnd[];
}

/** What a `commit` did. */
export interface Committed<D> {
  /**
   * An epoch the batch read under no longer names its log, a range it continues is gone, or the members it was decided
   * on changed: nothing changed.
   */
  stale: boolean;
  stamp: number | null;
  /** The scopes that had coverage before the commit and have none after it. */
  removed: ScopeKey[];
  /** Each scope the commit stamped and still has coverage: what it wrote of it. */
  written: ScopeWrite<D>[];
}

/**
 * What one commit wrote of a scope: the scope's stamp before it (0 for a scope it made) and after it, its coverage
 * after it, and the entry after it of every path it wrote or removed (`undefined` for a path it removed), copied out
 * as reads are. Any other path's entry is as it was at `from`. A reader holding the scope as of `from` holds it as of
 * `to` with these alone.
 */
export interface ScopeWrite<D> {
  scope: ScopeKey;
  from: number;
  to: number;
  coverage: Coverage;
  entries: Map<string, Entry<D> | undefined>;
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
  /**
   * With `runs`, by `scopeId`, each asked scope with coverage as `exportRuns` gives it, or of a scope `since` names its
   * ranges with only the entries stamped after it; empty otherwise.
   */
  runs: Map<string, Run<D>[]>;
  /** With `runs`, by `scopeId` then path, the stamp of the commit that wrote each of those runs' entries. */
  written: Map<string, Map<string, number>>;
}

/**
 * How a store is made: plain data, which structured clone and any encoding carry, so a store across a channel is made
 * as one here. `filePaths`: the paths of the records whose file is still to fetch (`readUnfilled`), those one of the
 * patterns matches; every path without it. `groups`: the domain's groups; a commit that would leave a scope of a `full`
 * one with coverage that does not reach the stream start throws, so such a scope is either absent or whole up to its
 * head.
 */
export interface StoreOptions {
  filePaths?: readonly PathPattern[];
  groups?: readonly PathGroup[];
}

/**
 * The indexer's persistent state. Every call is atomic: a failed call changes nothing. Values are copied on the
 * way in and out, so callers never share objects with the store. Runs are validated on the way in.
 *
 * A scope is stored merged: per path its winning entry, and its coverage. After any runs are applied, in any
 * order, `readScope` equals `mergeRuns` of those runs and `exportRuns` equals their `compactRuns`. A scope of a full
 * group (`StoreOptions.groups`) has no coverage or one range from the stream start.
 */
export interface IndexStore<D> {
  /** An empty scope reads as `mergeRuns([])`. */
  readScope(scope: ScopeKey): Promise<MergedRuns<D>>;
  /** What `readScope` gives for each scope, in the order asked: optional, for a store that reads many faster at once. */
  readScopes?(scopes: readonly ScopeKey[]): Promise<MergedRuns<D>[]>;
  /** The scope's coverage alone, without loading its entries. */
  readCoverage(scope: ScopeKey): Promise<Coverage>;
  /** The scope as one run per contiguous range of its coverage. */
  exportRuns(scope: ScopeKey): Promise<Run<D>[]>;
  /**
   * The scopes' coverage and stamps, with `runs` their runs and the stamps of their entries too, and their homeservers'
   * states, all in one read. With `since`, a scope it names gives only the entries stamped after its stamp there.
   */
  exportScopes(scopes: readonly ScopeKey[], options: { runs: boolean; since?: SinceStamps }): Promise<ScopesExport<D>>;
  /** Every scope with coverage. */
  listScopes(): Promise<ScopeKey[]>;
  /**
   * Every record stored without data whose file is still to fetch: from the commit that wrote it until data is set on
   * it, its entry is replaced, evicted or dropped, or `unfillable` names it. A store made with `filePaths` holds only
   * those whose path a pattern matches. With `scopes`, those of these scopes alone. A page at a time with `from`: a first read
   * leaves tens of thousands, which nothing need hold at once. With `from.since`, of a scope it names only those
   * written after its stamp there: what a reader that listed the scope then has not seen.
   */
  readUnfilled(scopes?: readonly ScopeKey[], from?: UnfilledFrom): Promise<UnfilledPage<D>>;
  /** `null` when the user was never resolved. */
  readUserHomeserver(user: string): Promise<UserHomeserver | null>;
  /** Each of the users ever resolved, in one read; a user never resolved is left out. */
  readUserHomeservers(users: readonly string[]): Promise<Map<string, UserHomeserver>>;
  /** `EMPTY_HOMESERVER_STATE` for a homeserver never written. */
  readHomeserverState(homeserver: string): Promise<HomeserverState>;
  /** An empty map for a seed never written. */
  readScopeMembers(seed: string): Promise<Map<string, number>>;
  /** Every visit, of every tab. */
  readVisits(): Promise<Visit[]>;
  /**
   * `stale` when an epoch of `readAt` no longer named its log, a cursor of `continues` left its scope's top range or
   * `readMembers` are no longer the stored members, so the batch changed nothing; else the stamp the commit gave the
   * scopes it changed (`ScopesExport.stamps`), `null` when it changed none, and the scopes it removed whole. Throws,
   * changing nothing, for an invalid batch or one that would leave a scope of a full group short of the stream start.
   */
  commit(batch: StoreBatch<D>): Promise<Committed<D>>;
  /** A value the indexer keeps for itself, such as its writer id; `null` when never written. */
  readMeta?(key: string): Promise<string | null>;
  /** Optional with `readMeta`: a store without both keeps no saved index. */
  writeMeta?(key: string, value: string): Promise<void>;
}
