import { type Schedule, timerSchedule } from './concurrency';
import type { StoreChange } from './crawler.types';
import type { Domain, GroupHistory } from './domain.types';
import { HomeserverUnreachableError, IndexerAbortedError, RateLimitedError } from './indexer.errors';
import {
  decodeIndexFile,
  encodesPast,
  IndexFileError,
  type IndexFileModel,
  type IndexFilePack,
  type IndexFilePart,
} from './indexFile';
import type { IndexSealer } from './runtime.types';
import { type Checks, createApplier, newChecks } from './savedIndex.apply';
import { type KnownScopes, laterAll, sameKnownScopes } from './savedIndex.known';
import {
  bucketOf,
  deltaPath,
  fitToBudget,
  folderOf,
  hotPath,
  inLane,
  packPath,
  parseState,
  type SavedState,
  stateKey,
} from './savedIndex.layout';
import { createWriter, type ReadResult } from './savedIndex.write';
import { scopeId } from './store.helpers';
import type { HighWater, IndexStore, MarkVerdict, ScopeKey } from './store.types';
import type { IndexFileLock, IndexFiles } from './transport.types';

// The saved index: this user's index kept in their own storage as a folder that every device of theirs reads and
// writes, so a new device, or one that lost its database, starts warm (layout in `savedIndex.layout.ts`). A load reads
// files and applies what a plan (`savedIndex.plan.ts`) says was read from the live log (`savedIndex.apply.ts`); a save
// writes a delta or folds (`savedIndex.write.ts`). Every file is a set of valid runs, so any set of files a reader
// finds merges into a truthful index; a lock keeps work from being lost, never truth.

/** Fetches of packs in flight at once, leaving the browser's other connections to the homeserver to the crawl. */
const PACK_READS = 4;
/** A delta whose oldest change is this old is folded. */
const FOLD_AGE_MS = 24 * 60 * 60 * 1000;

/** Sizes that shape the folder. Defaults suit production; tests shrink them. */
export interface SavedIndexLimits {
  /** `hot` holds the whole index while it fits in this; past it the authors spread over packs. */
  hotMaxBytes: number;
  /** A pack this large on average doubles the packs. */
  packSplitBytes: number;
  /** A pack this small on average halves the packs, down to `firstShards`. */
  packMergeBytes: number;
  /** Packs when the index first outgrows `hot`. */
  firstShards: number;
  /** A delta past this is folded instead of written. */
  deltaFoldBytes: number;
  /** What the budget keeps for each writer's delta. */
  deltaMaxBytes: number;
  /** How often a fold refreshes each lock it holds. */
  lockRefreshMs: number;
}

const DEFAULT_SAVED_INDEX_LIMITS: Readonly<SavedIndexLimits> = Object.freeze({
  hotMaxBytes: 1024 * 1024,
  packSplitBytes: 512 * 1024,
  packMergeBytes: 128 * 1024,
  firstShards: 4,
  deltaFoldBytes: 48 * 1024,
  deltaMaxBytes: 64 * 1024,
  lockRefreshMs: 10 * 1000,
});

interface SavedIndexParams<D> {
  files: IndexFiles;
  store: IndexStore<D>;
  domain: Domain<D>;
  seed: string;
  writer: string;
  now: () => number;
  /** Timers, the refresh of a lock held included; `setTimeout` by default. */
  schedule?: Schedule;
  hops: number;
  windowDays: number;
  /** Largest the whole folder aims for: past their share, packs and deltas lose data first, then windowed history. */
  budget: number;
  /**
   * Whether files keep the data of records the domain renders from (`needsBody` of `render`, a post's or a profile's
   * file), true when unset. Without it they keep pointers, hashes and the data of records filled later, such as a
   * tag's: a device that loads them fetches the rest from the authors' homeservers, as for any record stored without
   * its file. The format is the same, so devices with and without it share a folder.
   */
  content?: boolean;
  /** Another writer's delta that was folded and not written for this long is deleted by a fold. */
  expiryMs: number;
  /** Seals each file after it is compressed; a file that does not open is refused, and a fold never overwrites it. */
  sealer?: IndexSealer;
  limits?: Partial<SavedIndexLimits>;
  /**
   * Verifies a mark against the homeserver's live log (`Crawler.verifyMark`): what tells a file read from the stored
   * log from one read before a restore, whatever names the two give it.
   */
  verifyMark: (homeserver: string, mark: HighWater) => Promise<MarkVerdict>;
  /** `ApplierParams.membersFromHot`. */
  membersFromHot?: () => boolean;
  /**
   * Each change applying files made to the store, as it lands, a fold's take-in too, with whether it stored records
   * without the files they need.
   */
  onChange: (change: StoreChange, filesLeft: boolean) => void;
  /**
   * The leaf scopes a file names that its runs are left out of (another writer's `post:<id>` and `profile` leaves),
   * each once a read: the reader fetches them itself, from the live log, when it wants them.
   */
  onLeaves?: (leaves: readonly SavedLeaf[]) => void;
}

/** A leaf scope another writer saved: its author and group, never its runs. */
export interface SavedLeaf {
  author: string;
  group: string;
}

/**
 * What became of one saved file: `applied`, its runs are in the store but for those of a log they were not read from;
 * `refused`, it did not open or decode, had an unknown version, another seed or other groups, contradicted the store,
 * or every run was read from another log; `pending`, some of its runs wait for a mark verdict or a commit a restore or
 * a first read overtook, and the next load tries it again.
 */
export type FileOutcome = 'applied' | 'refused' | 'pending';

/** Per outcome, how many files had it, and how many runs of full groups were left out (`joiningRuns`). */
export interface LoadOutcome {
  applied: number;
  refused: number;
  pending: number;
  skipped: number;
  change: StoreChange;
  /** When the newest file applied was written (ms), `null` when none was. */
  writtenAt: number | null;
}

/** `unchanged`: nothing to write. `delta`: this writer's delta was written. `folded`: a fold took everything in. */
type FlushOutcome = 'unchanged' | 'delta' | 'folded';

export interface SavedIndex {
  /**
   * Reads `hot` and applies it as soon as it lands, what a first feed needs; starts reading the deltas beside it.
   * `onRead` hears that the read of `hot` answered, found or missing, before it is decoded and applied.
   */
  load(onRead?: () => void): Promise<LoadOutcome>;
  /** After `load`, applies the deltas it started reading. A crawl may run meanwhile; a save should wait for it. */
  loadDeltas(): Promise<LoadOutcome>;
  /**
   * After `loadDeltas`, fetches the packs whose version the directory in `hot` names is not the one this store
   * applied, a few at a time. A crawl may run meanwhile; a save should wait for it.
   */
  loadPacks(): Promise<LoadOutcome>;
  /**
   * While a pack `load` found due holds runs of the author's groups of `history` that `hot` lacks, by the members it
   * names, the wait until it landed or failed: a crawl of them goes on from what it brings, rather than reading them
   * again. `hot` holds the full groups of hops 0 and 1 whole, and their windows only back to its cut.
   */
  pendingFor(author: string, history: GroupHistory): Promise<void> | null;
  /**
   * Writes this writer's changes since its base as its delta. With `mayFold`, folds instead when the delta outgrew
   * `deltaFoldBytes`, its oldest change is a day old, or the folder has no `hot` yet; a fold that cannot finish,
   * whatever stops it, writes the delta.
   */
  flush(mayFold: boolean): Promise<FlushOutcome>;
}

const nothingLoaded = (): LoadOutcome => ({
  applied: 0,
  refused: 0,
  pending: 0,
  skipped: 0,
  change: { scopes: [], seeds: [] },
  writtenAt: null,
});

/** When the newest file applied was written (ms), `null` when none was. */
const newestOf = (applied: ReadonlyArray<{ writtenAt: number }>) =>
  applied.reduce<number | null>((at, { writtenAt: w }) => Math.max(at ?? w, w), null);

/** A call of the folder the homeserver did not answer, for the next load to make again. */
const FAILED = 'failed';

/** A homeserver that failed or kept refusing a call: the call can be made again later. */
const isUnanswered = (error: unknown) =>
  error instanceof HomeserverUnreachableError || error instanceof RateLimitedError;

/** A pack due: what waits for it, and what ends the wait. */
interface Waiting {
  wait: Promise<void>;
  settle: () => void;
}

/** A read of `hot` or a delta, with the hash of its bytes; `unchanged` for the bytes last applied from its path. */
type VersionRead<D> = Exclude<ReadResult<D>, object> | 'unchanged' | { model: IndexFileModel<D>; hash: string };

/** The listing of the deltas, and each delta's read. */
interface DeltaReads<D> {
  paths: string[] | typeof FAILED;
  reads: Array<VersionRead<D> | typeof FAILED>;
}

/** Hex SHA-256 of the bytes. */
async function hashOf(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)));
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function orFailed<T>(call: () => Promise<T>): Promise<T | typeof FAILED> {
  try {
    return await call();
  } catch (error) {
    if (isUnanswered(error)) return FAILED;
    throw error;
  }
}

export function createSavedIndex<D>(params: SavedIndexParams<D>): SavedIndex {
  const { files, store, domain, seed, writer, now, sealer } = params;
  const limits = { ...DEFAULT_SAVED_INDEX_LIMITS, ...params.limits };
  const groups = domain.groups.map(({ id }) => id);
  const windowGroups = new Set(domain.groups.filter(({ history }) => history === 'window').map(({ id }) => id));
  const revive = domain.reviveData?.bind(domain);
  let folder: Promise<string> | null = null;
  const folderPath = () => (folder ??= folderOf(groups));
  /** Until a load finds `hot`, the next flush that may fold does. */
  let foldWanted = true;
  /** The writers the last listing of the deltas found, this one included: a delta's share of the budget is theirs. */
  let writers = 1;
  /** The packs the `hot` the last load read names, for `loadPacks`, with what that load found of marks. */
  let directory: { shards: number; packs: IndexFilePack[]; checks: Checks } | null = null;
  /**
   * What the last load left for `loadDeltas`: the deltas' reads, its answers on marks, and the generation of this
   * writer's delta its `hot` records folded.
   */
  let later: { deltas: Promise<DeltaReads<D>>; checks: Checks; mine: number | null } | null = null;
  /**
   * Per path of `hot` or a delta, the hash of the bytes last applied from it whole: a load that finds them again skips
   * them, so a reader rereading another writer's folder opens only what changed.
   */
  const applied = new Map<string, string>();
  /** The part of the `hot` last applied whole, which stands for it while its bytes stay the same. */
  let appliedHot: Extract<IndexFilePart, { kind: 'hot' }> | null = null;
  /** The members of the last `hot` read, and per bucket of a pack due that has not landed or failed, its wait. */
  let packsDue: {
    members: ReadonlySet<string>;
    /** The authors whose every full group `hot` holds: whole, as a full group is stored. */
    whole: ReadonlySet<string>;
    shards: number;
    waits: Map<number, Waiting>;
  } | null = null;

  /** Ends every wait for a pack: the load that found them is overtaken or over. */
  function releaseAll() {
    for (const { settle } of packsDue?.waits.values() ?? []) settle();
    packsDue = null;
  }

  function release(bucket: number) {
    packsDue?.waits.get(bucket)?.settle();
    packsDue?.waits.delete(bucket);
  }

  async function readState(): Promise<SavedState> {
    return parseState((await store.readMeta?.(stateKey(seed))) ?? null);
  }

  async function writeState(state: SavedState): Promise<void> {
    await store.writeMeta?.(stateKey(seed), JSON.stringify(state));
  }

  async function readFile(
    path: string,
    expected: (model: IndexFileModel<D>) => boolean,
    onRead?: () => void,
  ): Promise<ReadResult<D>> {
    const bytes = await files.read(path);
    onRead?.();
    return bytes === null ? 'missing' : opened(path, bytes, expected);
  }

  /** As `readFile`, but `unchanged` while the bytes are the ones last applied whole from the path. */
  async function readVersion(
    path: string,
    expected: (model: IndexFileModel<D>) => boolean,
    onRead?: () => void,
  ): Promise<VersionRead<D>> {
    const bytes = await files.read(path);
    onRead?.();
    if (bytes === null) return 'missing';
    const hash = await hashOf(bytes);
    if (applied.get(path) === hash) return 'unchanged';
    const read = await opened(path, bytes, expected);
    return typeof read === 'object' ? { model: read.model, hash } : read;
  }

  /** The file's model from its bytes, or why there is none. */
  async function opened(
    path: string,
    bytes: Uint8Array,
    expected: (model: IndexFileModel<D>) => boolean,
  ): Promise<ReadResult<D>> {
    let model: IndexFileModel<D>;
    try {
      model = await decodeIndexFile(sealer === undefined ? bytes : await sealer.open(bytes, path), revive);
    } catch (error) {
      if (error instanceof IndexFileError && error.code === 'unavailable') throw error;
      return error instanceof IndexFileError && error.code === 'unknown-version' ? 'unsupported' : 'bad';
    }
    if (model.seed !== seed || !expected(model)) return 'bad';
    // A run of a group this domain does not read is another writer's leaf (`post:<id>`, `profile`): the store leaves it
    // out, a fold carries it on, and the reader fetches it itself when it wants it.
    const leaves = new Map<string, SavedLeaf>();
    for (const { author, group } of model.runs) {
      if (!groups.includes(group)) leaves.set(`${author}/${group}`, { author, group });
    }
    if (leaves.size > 0) params.onLeaves?.([...leaves.values()]);
    return { model, bytes: bytes.length };
  }

  const isHot = (model: IndexFileModel<D>) => model.part.kind === 'hot';
  const isDeltaAt = (path: string) => (model: IndexFileModel<D>) =>
    model.part.kind === 'delta' && path.endsWith(`/d/${model.writer}`);
  const isPackOf = (shards: number, bucket: number) => (model: IndexFileModel<D>) =>
    model.part.kind === 'pack' && model.part.shards === shards && model.part.bucket === bucket;

  /**
   * Writes a file only once its own parser reads it back: every device refuses a file it cannot read, and a fold never
   * overwrites one, so a bad `hot` would stop every fold of the folder for good. The sealed length.
   */
  async function put(path: string, bytes: Uint8Array, lock?: IndexFileLock) {
    await decodeIndexFile(bytes);
    const sealed = sealer === undefined ? bytes : await sealer.seal(bytes, path);
    await files.write(path, sealed, lock);
    return sealed.length;
  }

  /** The sealed length, and the runs the file kept once trimmed to `budget`, or with none to what a reader takes. */
  async function writeFile(path: string, model: IndexFileModel<D>, budget: number | null, lock?: IndexFileLock) {
    const { bytes, runs } = await fitToBudget(model, budget ?? Infinity, windowGroups);
    return { bytes: await put(path, bytes, lock), runs };
  }

  const { applyFiles } = createApplier({
    store,
    domain,
    seed,
    now,
    windowDays: params.windowDays,
    verifyMark: params.verifyMark,
    announce: params.onChange,
    membersFromHot: params.membersFromHot,
  });
  const { memberScopes, deltaOf, fold } = createWriter({
    ...params,
    schedule: params.schedule ?? timerSchedule,
    limits,
    folderPath,
    readFile,
    writeFile,
    isHot,
    isDeltaAt,
    isPackOf,
    applyFiles,
  });

  return {
    load: (onRead) =>
      inLane<LoadOutcome>(store, async () => {
        const f = await folderPath();
        const state = await readState();
        const base: KnownScopes = { ...state.base };
        const checks = newChecks();
        // Each call on its own: one that fails leaves only its file for the next load. The deltas are read beside
        // `hot` and wait for `loadDeltas`, so the first screen waits for neither the listing nor them.
        const deltas = orFailed(() => files.list(`${f}d/`)).then(async (paths) => ({
          paths,
          reads: await Promise.all(
            (paths === FAILED ? [] : paths).map((path) => orFailed(() => readVersion(path, isDeltaAt(path)))),
          ),
        }));
        void deltas.catch(() => undefined);
        const hot = await orFailed(() => readVersion(hotPath(f), isHot, onRead));
        // A homeserver never read takes `hot`'s mark, which the crawl checks before it reads, so a first feed waits for
        // no check; the deltas' marks are checked against it.
        const outcome = await applyFiles(typeof hot === 'object' ? [hot.model] : [], checks, base);
        const readPart = typeof hot === 'object' && hot.model.part.kind === 'hot' ? hot.model.part : null;
        const part = hot === 'unchanged' ? appliedHot : readPart;
        if (hot !== 'unchanged') {
          const whole = typeof hot === 'object' && outcome.pending.length === 0 ? hot : null;
          if (whole === null) applied.delete(hotPath(f));
          else applied.set(hotPath(f), whole.hash);
          appliedHot = whole === null ? null : readPart;
        }
        directory = part === null ? null : { shards: part.shards, packs: part.packs, checks };
        later = { deltas, checks, mine: part?.folded.find(({ writer: who }) => who === writer)?.gen ?? null };
        await writeState({ ...state, base });
        releaseAll();
        if (part !== null && typeof hot === 'object' && part.shards > 0) {
          const waits = new Map<number, Waiting>();
          for (const pack of part.packs) {
            if (state.packs[packPath(f, part.shards, pack.bucket)] === pack.writtenAt) continue;
            let settle!: () => void;
            const wait = new Promise<void>((resolve) => {
              settle = resolve;
            });
            waits.set(pack.bucket, { wait, settle });
          }
          const full = new Map<string, Set<string>>();
          for (const run of hot.model.runs) {
            if (windowGroups.has(run.group) || !groups.includes(run.group)) continue;
            full.set(run.author, (full.get(run.author) ?? new Set()).add(run.group));
          }
          const fullGroups = groups.length - windowGroups.size;
          packsDue = {
            members: new Set(hot.model.members.map(({ user }) => user)),
            whole: new Set([...full].flatMap(([author, held]) => (held.size === fullGroups ? [author] : []))),
            shards: part.shards,
            waits,
          };
        }
        if (hot !== FAILED) foldWanted = hot === 'missing';
        return {
          applied: outcome.applied.length,
          refused: (hot === 'bad' || hot === 'unsupported' ? 1 : 0) + outcome.refused,
          pending: (hot === FAILED ? 1 : 0) + outcome.pending.length,
          skipped: outcome.skipped,
          change: outcome.change,
          writtenAt: newestOf(outcome.applied),
        };
      }),

    loadDeltas: () =>
      inLane<LoadOutcome>(store, async () => {
        const read = later;
        later = null;
        if (read === null) return nothingLoaded();
        const { paths, reads } = await read.deltas;
        if (paths !== FAILED) writers = new Set([...paths, deltaPath(await folderPath(), writer)]).size;
        const state = await readState();
        const base: KnownScopes = { ...state.base };
        const outcome = await applyFiles(
          reads.flatMap((result) => (typeof result === 'object' ? [result.model] : [])),
          read.checks,
          base,
        );
        if (paths !== FAILED) {
          reads.forEach((result, i) => {
            if (typeof result !== 'object') return;
            if (outcome.pending.includes(result.model)) applied.delete(paths[i]);
            else applied.set(paths[i], result.hash);
          });
        }
        // Once `hot` records this writer's delta folded, all it sent is shared.
        const rebased = read.mine !== null && state.gen > 0 && read.mine >= state.gen;
        await writeState({
          ...state,
          base: rebased ? laterAll(base, state.sent) : base,
          ...(rebased ? { baseGen: state.gen, since: null, sent: {} } : {}),
        });
        return {
          applied: outcome.applied.length,
          refused: reads.filter((result) => result === 'bad' || result === 'unsupported').length + outcome.refused,
          pending: [paths, ...reads].filter((result) => result === FAILED).length + outcome.pending.length,
          skipped: outcome.skipped,
          change: outcome.change,
          writtenAt: newestOf(outcome.applied),
        };
      }),

    loadPacks: () =>
      inLane<LoadOutcome>(store, async () => {
        const f = await folderPath();
        const state = await readState();
        const base: KnownScopes = { ...state.base };
        const read = directory;
        const outcome = nothingLoaded();
        if (read === null) {
          releaseAll();
          return outcome;
        }
        // A version is the writer's clock reading: only one other than the applied is due, whoever's clock runs ahead.
        const packs: Record<string, number> = {};
        const due: IndexFilePack[] = [];
        for (const pack of read.packs) {
          const path = packPath(f, read.shards, pack.bucket);
          if (state.packs[path] === pack.writtenAt) packs[path] = pack.writtenAt;
          else due.push(pack);
        }
        const scopes = new Map<string, ScopeKey>();
        const forgotten = new Map<string, ScopeKey>();
        let failure: unknown = null;
        let taken = 0;
        const worker = async () => {
          while (taken < due.length) {
            const { bucket, writtenAt: at } = due[taken];
            taken += 1;
            const path = packPath(f, read.shards, bucket);
            try {
              const pack = await readFile(path, isPackOf(read.shards, bucket));
              if (pack === 'missing') continue;
              if (pack === 'bad' || pack === 'unsupported') {
                outcome.refused += 1;
                continue;
              }
              // The packs of one fold give one mark per homeserver, mostly that of `hot`: they share the load's answers
              // while the store names the log they were asked under.
              const applied = await applyFiles([pack.model], read.checks, base);
              outcome.refused += applied.refused;
              outcome.applied += applied.applied.length;
              outcome.pending += applied.pending.length;
              outcome.skipped += applied.skipped;
              // Only a version whose runs went in, or never will, is not fetched again.
              if (applied.pending.length === 0) packs[path] = at;
              if (applied.applied.length > 0) {
                outcome.writtenAt = Math.max(outcome.writtenAt ?? pack.model.writtenAt, pack.model.writtenAt);
              }
              for (const scope of applied.change.scopes) scopes.set(scopeId(scope), scope);
              for (const scope of applied.change.forgotten ?? []) forgotten.set(scopeId(scope), scope);
            } catch (error) {
              if (isUnanswered(error)) outcome.pending += 1;
              else failure ??= error;
            } finally {
              release(bucket);
            }
          }
        };
        await Promise.all(Array.from({ length: PACK_READS }, worker)).finally(releaseAll);
        await writeState({ ...(await readState()), base, packs });
        if (failure !== null) throw failure;
        const dropped = forgotten.size === 0 ? {} : { forgotten: [...forgotten.values()] };
        return { ...outcome, change: { scopes: [...scopes.values()], seeds: [], ...dropped } };
      }),

    pendingFor(author, history) {
      if (packsDue === null || !packsDue.members.has(author)) return null;
      if (history === 'full' && packsDue.whole.has(author)) return null;
      return packsDue.waits.get(bucketOf(author, packsDue.shards))?.wait ?? null;
    },

    flush: (mayFold) =>
      inLane<FlushOutcome>(store, async () => {
        const state = await readState();
        const ms = await memberScopes();
        let delta: Awaited<ReturnType<typeof deltaOf>> | null = await deltaOf(state, ms);
        // Packed only as far as the fold threshold: after a first sync the delta is the whole index.
        const past = delta.model.runs.length > 0 && (await encodesPast(delta.model, limits.deltaFoldBytes));
        const due = foldWanted || past || (state.since !== null && now() - state.since >= FOLD_AGE_MS);
        if (mayFold && due) {
          // The fold reads the store again: kept meanwhile, the delta would be a second copy of the index. Read again
          // only when the fold does not land.
          delta = null;
          let folded: SavedState | null = null;
          try {
            // A load that found `hot`, or a fold that wrote it, says it is there.
            folded = await fold(state, !foldWanted);
          } catch (error) {
            // Whatever stopped it, a lock, a file this device cannot read, a failed request: the delta keeps the changes.
            if (error instanceof IndexerAbortedError) throw error;
          }
          if (folded !== null) {
            await writeState(folded);
            foldWanted = false;
            return 'folded';
          }
        }
        delta ??= await deltaOf(state, ms);
        const base = delta.base ?? state.base;
        // The delta on the homeserver already carries all of it: a commit of something else changed nothing here.
        if (delta.model.runs.length === 0 || (state.gen > 0 && sameKnownScopes(delta.sent, state.sent))) {
          if (delta.base !== null) await writeState({ ...state, base });
          return 'unchanged';
        }
        const path = deltaPath(await folderPath(), writer);
        // The generation is spent before the write: a tab closed between the two skips a number, and never writes one
        // number twice with different runs, which a fold that folded the first would take for the same delta.
        await writeState({ ...state, gen: state.gen + 1 });
        // Where nothing folds, as without locks, the delta is the writer's whole index: it keeps to its share.
        await writeFile(path, delta.model, Math.floor(params.budget / writers));
        await writeState({
          ...state,
          base,
          gen: state.gen + 1,
          since: state.since ?? now(),
          sent: delta.sent,
        });
        return 'delta';
      }),
  };
}
