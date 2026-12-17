import type { Schedule } from './concurrency';
import { addRange } from './coverage';
import { compareCursors } from './cursor';
import type { Domain } from './domain.types';
import { NO_EPOCH } from './epoch';
import { IndexerError, IndexFileLockedError, InvalidIndexInputError, StorageFullError } from './indexer.errors';
import type { Coverage, Cursor, Run } from './indexer.types';
import {
  encodeIndexFile,
  type IndexFileHomeserver,
  type IndexFileMember,
  type IndexFileModel,
  type IndexFilePack,
  type IndexFilePart,
} from './indexFile';
import { compactRuns, evictBelow } from './merge';
import type { Applied, Checks } from './savedIndex.apply';
import { newChecks } from './savedIndex.apply';
import { holdsRange, keptOf, knownOf, type KnownScopes, knowsAll, sinceOf, unknownRuns } from './savedIndex.known';
import { bucketOf, deltaPath, hotPath, packPath, type SavedState, withoutData } from './savedIndex.layout';
import { fullGroupsOf, scopeId } from './store.helpers';
import type { HomeserverState, IndexStore, ScopeKey, ScopesExport, UserHomeserver } from './store.types';
import { buildTimeTable, cursorAt } from './timeTable';
import type { IndexFileLock, IndexFiles } from './transport.types';

// Saving the index: a writer's delta, and the fold that takes every file in and writes `hot` and the packs.

/** Microseconds per millisecond, the unit a domain dates a path in and the one a clock keeps. */
const MICROS_PER_MS = BigInt(1000);
/** With packs, the fewest dated records of hops 0 and 1 `hot` keeps the activity back to: a first screen. */
const HOT_MIN_RECORDS = 20;
/** With packs, `hot` keeps the activity of hops 0 and 1 back to the time of their newest this many dated records. */
const HOT_DATED_RECORDS = 100;
/** The part of a `hot` that holds the whole index, before a fold names what it folded. */
const WHOLE_HOT: Extract<IndexFilePart, { kind: 'hot' }> = { kind: 'hot', shards: 0, folded: [], packs: [], cut: [] };
/** Lifetime asked for a lock. */
const LOCK_SECONDS = 30;
/** Scopes a fold reads at once to tell which authors hold more than the files: a bound on what one read copies. */
const HOLDING_SCOPES = 256;

/** A shared file this device cannot read, which a fold must not overwrite. */
class FoldRefused extends IndexerError {}

interface MemberScopes {
  members: Map<string, number>;
  homeserverOf: Map<string, UserHomeserver | null>;
  scopes: ScopeKey[];
}

/** Runs with the state of their homeservers read together with them, the only runs a file is made of. */
export interface Exported<D> {
  homeservers: ReadonlyMap<string, HomeserverState>;
  runs: Run<D>[];
}

/** The runs of every exported scope, oldest range first. */
const allRuns = <D>(read: ScopesExport<D>): Run<D>[] => [...read.runs.values()].flat();

/** Per scope with coverage, all of it as read. */
function knownAll<D>(read: ScopesExport<D>, scopes: readonly ScopeKey[]): KnownScopes {
  const out: KnownScopes = {};
  for (const scope of scopes) {
    const known = knownOf(read, scope);
    if (known !== undefined) out[scopeId(scope)] = known;
  }
  return out;
}

export type ReadResult<D> = { model: IndexFileModel<D>; bytes: number } | 'missing' | 'bad' | 'unsupported';

/** What saving needs of the saved index around it. */
interface WriterContext<D> {
  files: IndexFiles;
  store: IndexStore<D>;
  domain: Domain<D>;
  seed: string;
  writer: string;
  now: () => number;
  /** Whether files keep the data of records the domain renders from (`SavedIndexParams.content`); true when unset. */
  content?: boolean;
  /** The timers that refresh a lock held. */
  schedule: Schedule;
  hops: number;
  windowDays: number;
  budget: number;
  expiryMs: number;
  limits: Readonly<{
    hotMaxBytes: number;
    packSplitBytes: number;
    packMergeBytes: number;
    firstShards: number;
    deltaMaxBytes: number;
    lockRefreshMs: number;
  }>;
  folderPath: () => Promise<string>;
  readFile: (path: string, expected: (model: IndexFileModel<D>) => boolean) => Promise<ReadResult<D>>;
  writeFile: (
    path: string,
    model: IndexFileModel<D>,
    budget: number | null,
    lock?: IndexFileLock,
  ) => Promise<{ bytes: number; runs: readonly Run<D>[] }>;
  isHot: (model: IndexFileModel<D>) => boolean;
  isDeltaAt: (path: string) => (model: IndexFileModel<D>) => boolean;
  isPackOf: (shards: number, bucket: number) => (model: IndexFileModel<D>) => boolean;
  applyFiles: (models: readonly IndexFileModel<D>[], checks: Checks, base?: KnownScopes) => Promise<Applied<D>>;
}

export function createWriter<D>(params: WriterContext<D>) {
  const { files, store, domain, seed, writer, now, schedule, limits, folderPath, readFile, writeFile } = params;
  const { isHot, isDeltaAt, isPackOf, applyFiles } = params;
  const groups = domain.groups.map(({ id }) => id);
  const windowGroups = new Set(domain.groups.filter(({ history }) => history === 'window').map(({ id }) => id));
  const fullGroups = fullGroupsOf(domain.groups);
  /** Another writer's leaf: a run of a group the domain does not read. */
  const isLeaf = (run: Run<D>) => !groups.includes(run.group);
  /** Without content, a record the domain renders from goes without its data: a device fetches it from its author. */
  const saved = (runs: Run<D>[]): Run<D>[] =>
    params.content === false
      ? runs.map((run) => ({
          ...run,
          entries: run.entries.map((entry) =>
            entry.kind === 'record' && domain.needsBody(entry.path) === 'render' ? withoutData(entry) : entry,
          ),
        }))
      : runs;

  /**
   * Runs `work` holding the lock on `path`, refreshed every `lockRefreshMs` for as long as it runs, then released. A
   * refresh that fails lets the lock lapse: a write under it is then refused, and nothing lands.
   */
  async function holding<T>(path: string, work: (lock: IndexFileLock) => Promise<T>): Promise<T> {
    const lock = await files.lock(path, LOCK_SECONDS);
    let cancel = () => {};
    const refresh = () => {
      cancel = schedule(() => {
        void files.refresh(lock, LOCK_SECONDS).catch(() => undefined);
        refresh();
      }, limits.lockRefreshMs);
    };
    refresh();
    try {
      return await work(lock);
    } finally {
      cancel();
      await files.unlock(lock).catch(() => undefined);
    }
  }

  /**
   * Applies files a fold takes in, the store's change announced as a load's is: one whose runs are left for later stops
   * the fold, which would overwrite them. The runs that went in, and the leaves read from a log the store holds, which
   * the fold carries on.
   */
  async function takeIn(
    models: readonly IndexFileModel<D>[],
    checks: Checks,
    base?: KnownScopes,
  ): Promise<{ runs: ReadonlySet<Run<D>>; leaves: Run<D>[] }> {
    const { applied, pending, leaves } = await applyFiles(models, checks, base);
    if (pending.length > 0) throw new FoldRefused('a file the fold takes in could not be checked');
    return { runs: new Set(applied.flatMap(({ runs }) => runs)), leaves };
  }

  /**
   * The leaves a fold writes, merged by scope, none of a member: a leaf's author is never written as a member, and a
   * member's own runs hold what the leaf did. Of two files that disagree on a leaf, the one taken in first stays.
   */
  function leavesOf(runs: readonly Run<D>[], ms: MemberScopes): Run<D>[] {
    const byScope = new Map<string, Run<D>[]>();
    for (const run of runs) {
      if (ms.members.has(run.author)) continue;
      const id = scopeId(run);
      try {
        byScope.set(id, compactRuns([...(byScope.get(id) ?? []), run]));
      } catch (error) {
        if (!(error instanceof InvalidIndexInputError)) throw error;
      }
    }
    return [...byScope.values()].flat();
  }

  /** The exported runs with the leaves, and the state of each homeserver only a leaf names, as the store holds it. */
  async function withLeaves(exported: Exported<D>, leaves: readonly Run<D>[]): Promise<Exported<D>> {
    if (leaves.length === 0) return exported;
    const homeservers = new Map(exported.homeservers);
    for (const { homeserver } of leaves) {
      if (!homeservers.has(homeserver)) homeservers.set(homeserver, await store.readHomeserverState(homeserver));
    }
    return { homeservers, runs: [...exported.runs, ...leaves] };
  }

  /**
   * The store's members, the seed included, with their scopes: the only ones a file is written of. A member another
   * device's file names and this store's last scope sync does not stays out until a scope sync reads them, so a stale
   * file never brings back someone a sync dropped.
   */
  async function memberScopes(): Promise<MemberScopes> {
    const members = await store.readScopeMembers(seed);
    if (!members.has(seed)) members.set(seed, 0);
    const homeserverOf = new Map<string, UserHomeserver | null>();
    const scopes: ScopeKey[] = [];
    for (const user of members.keys()) {
      const resolved = await store.readUserHomeserver(user);
      homeserverOf.set(user, resolved);
      const homeserver = resolved?.homeserver ?? null;
      if (homeserver === null) continue;
      for (const group of groups) scopes.push({ author: user, homeserver, group });
    }
    return { members, homeserverOf, scopes };
  }

  /**
   * A file of the exported runs, with the member rows of `users` and the epoch and mark of every homeserver its runs
   * name, as read with them.
   */
  function modelOf(
    part: IndexFilePart,
    ms: MemberScopes,
    users: readonly string[],
    { homeservers: states, runs }: Exported<D>,
  ): IndexFileModel<D> {
    const members: IndexFileMember[] = users.map((user) => ({
      user,
      hop: ms.members.get(user) ?? 0,
      homeserver: ms.homeserverOf.get(user) ?? null,
    }));
    const homeservers: IndexFileHomeserver[] = [...new Set(runs.map((run) => run.homeserver))].map((homeserver) => {
      const state = states.get(homeserver);
      return { homeserver, epoch: state?.epoch ?? NO_EPOCH, highWater: state?.highWater ?? null };
    });
    return {
      part,
      writer,
      writtenAt: now(),
      seed,
      hops: params.hops,
      windowDays: params.windowDays,
      members,
      homeservers,
      runs: saved(runs),
    };
  }

  /**
   * Every run the store holds of `users`' scopes, oldest range first, with their homeservers' states, and per scope
   * what a file of them holds.
   */
  async function runsOf(ms: MemberScopes, users: ReadonlySet<string>): Promise<Exported<D> & { known: KnownScopes }> {
    const scopes = ms.scopes.filter(({ author }) => users.has(author));
    const read = await store.exportScopes(scopes, { runs: true });
    return { homeservers: read.homeservers, runs: allRuns(read), known: knownAll(read, scopes) };
  }

  /**
   * The scopes with their runs, each read only from where what is known of it can lack anything (`sinceOf`), as judged
   * on `glance`. A scope a commit since made lack more, by a range read below a known one, is read again whole, the
   * others with it, so that every run comes with the one read of its homeserver's state.
   */
  async function exportLacking(scopes: readonly ScopeKey[], known: KnownScopes, glance: ScopesExport<D>) {
    const since = new Map<string, number>();
    for (const scope of scopes) {
      const stamp = sinceOf(known[scopeId(scope)], glance, scope);
      if (stamp !== undefined) since.set(scopeId(scope), stamp);
    }
    for (;;) {
      const read = await store.exportScopes(scopes, { runs: true, since });
      const short = scopes.filter((scope) => {
        const id = scopeId(scope);
        return since.has(id) && read.coverage.has(id) && sinceOf(known[id], read, scope) === undefined;
      });
      if (short.length === 0) return read;
      for (const scope of short) since.delete(scopeId(scope));
    }
  }

  /**
   * The authors with entries the store holds that `shared` lacks, a pack's reason to be rewritten: a sync moves every
   * head, and a range grown with no event in it waits for the next write of the pack. Each scope is judged by a read of
   * its own, so `HOLDING_SCOPES` at a time: after a first sync every scope is unsure, and one read would copy the whole
   * index while the fold reads it again for its files.
   */
  async function holdingMore(ms: MemberScopes, shared: KnownScopes): Promise<Set<string>> {
    const glance = await store.exportScopes(ms.scopes, { runs: false });
    const unsure = ms.scopes.filter((scope) => !knowsAll(shared[scopeId(scope)], glance, scope));
    const authors = new Set<string>();
    for (let at = 0; at < unsure.length; at += HOLDING_SCOPES) {
      const scopes = unsure.slice(at, at + HOLDING_SCOPES).filter(({ author }) => !authors.has(author));
      const stored = await exportLacking(scopes, shared, glance);
      for (const scope of scopes) {
        const { runs } = unknownRuns(shared[scopeId(scope)], stored, scope);
        if (runs.some(({ entries }) => entries.length > 0)) authors.add(scope.author);
      }
    }
    return authors;
  }

  /**
   * This writer's delta: per scope what its base lacks (`unknownRuns`), the whole scope where the base is unknown or of
   * another epoch. With the base each scope found to hold everything stored, for the next save to skip.
   */
  async function deltaOf(state: SavedState, ms: MemberScopes) {
    const glance = await store.exportScopes(ms.scopes, { runs: false });
    const moved = ms.scopes.filter((scope) => !knowsAll(state.base[scopeId(scope)], glance, scope));
    // Read again with the runs, and judged by what this read says: a restore since the glance moved the epoch.
    const read = await exportLacking(moved, state.base, glance);
    const runs: Run<D>[] = [];
    const users = new Set<string>();
    const sent: KnownScopes = {};
    const base: KnownScopes = { ...state.base };
    let compacted = false;
    for (const scope of moved) {
      const id = scopeId(scope);
      if (!read.coverage.has(id)) continue;
      const unknown = unknownRuns(state.base[id], read, scope);
      if (unknown.compacted !== undefined) {
        base[id] = unknown.compacted;
        compacted = true;
      }
      const known = knownOf(read, scope);
      if (unknown.runs.length === 0 || known === undefined) continue;
      users.add(scope.author);
      runs.push(...unknown.runs);
      sent[id] = known;
    }
    const part: IndexFilePart = { kind: 'delta', gen: state.gen + 1, base: state.baseGen };
    return {
      model: modelOf(part, ms, [...users], { homeservers: read.homeservers, runs }),
      sent,
      base: compacted ? base : null,
    };
  }

  /**
   * With packs, `hot` keeps the activity of hops 0 and 1 above one time for all of them, that of their newest
   * `HOT_DATED_RECORDS` dated records, placed per homeserver by its clock: a feed stops above the latest start of its
   * authors' histories, so a cut per author would end it at the busiest one's. `null` per homeserver keeps it whole.
   */
  /**
   * The time of the newest `records` dated records of `near`, and per homeserver its cursor; `null` and none with
   * fewer.
   */
  function cutOf(near: Exported<D>, records: number): { atMs: number | null; cursors: Map<string, Cursor> } {
    const times: number[] = [];
    for (const run of near.runs) {
      if (!windowGroups.has(run.group)) continue;
      for (const entry of run.entries) {
        const time = entry.kind === 'record' ? domain.timeOfPath(entry.path) : null;
        if (time !== null) times.push(Number(time / MICROS_PER_MS));
      }
    }
    const cursors = new Map<string, Cursor>();
    if (records < 1 || times.length < records) return { atMs: null, cursors };
    const atMs = times.sort((a, b) => b - a)[records - 1];
    for (const [homeserver, state] of near.homeservers) {
      const placed = cursorAt(buildTimeTable(state.clock), atMs);
      if (placed !== null) cursors.set(homeserver, placed);
    }
    return { atMs, cursors };
  }

  /**
   * A scope's runs above `cutoff`, and above the entries dated before `atMs` that lie below all its others: copies a
   * move wrote of older records, whose files no first screen shows. Those between newer entries stay, as a run claims
   * every record of its range.
   */
  function above(runs: readonly Run<D>[], cutoff: Cursor, atMs: number): Run<D>[] {
    const kept = evictBelow(runs, cutoff);
    const atMicros = BigInt(Math.floor(atMs)) * MICROS_PER_MS;
    let older: Cursor | null = null;
    for (const entry of kept.flatMap((run) => run.entries).sort((a, b) => compareCursors(a.cursor, b.cursor))) {
      const time = domain.timeOfPath(entry.path);
      if (time === null || time >= atMicros) break;
      older = entry.cursor;
    }
    return older === null ? kept : evictBelow(kept, older);
  }

  /**
   * `hot`, and while it holds the whole index, per scope what it holds. With packs it holds at most `hotMaxBytes`: the
   * members, the directory and the folded generations always, the seed's own scopes whole, then the activity of hop 1
   * back to the time of the newest `HOT_DATED_RECORDS` dated records of hops 0 and 1, halved while over the bound down
   * to `HOT_MIN_RECORDS`, and the graphs of hop 1 while they fit, the largest left out first. What it leaves out is
   * in the packs, with the leaves, which it holds only while it holds the whole index.
   */
  async function hotOf(
    ms: MemberScopes,
    part: Extract<IndexFilePart, { kind: 'hot' }>,
    leaves: readonly Run<D>[],
  ): Promise<{ model: IndexFileModel<D>; known: KnownScopes | null }> {
    const users = [...ms.members.keys()];
    if (part.shards === 0) {
      const all = await runsOf(ms, new Set(users));
      return { model: modelOf(part, ms, users, await withLeaves(all, leaves)), known: all.known };
    }
    const near = await runsOf(ms, new Set(users.filter((user) => (ms.members.get(user) ?? 0) <= 1)));
    const byScope = new Map<string, Run<D>[]>();
    for (const run of near.runs) byScope.set(scopeId(run), [...(byScope.get(scopeId(run)) ?? []), run]);
    const left = new Set<string>();
    const build = (records: number) => {
      const { atMs, cursors } = cutOf(near, records);
      const runs = [...byScope].flatMap(([id, exported]) => {
        if (left.has(id)) return [];
        const { group, homeserver } = exported[0];
        const cutoff = windowGroups.has(group) ? cursors.get(homeserver) : undefined;
        return cutoff === undefined || atMs === null ? exported : above(exported, cutoff, atMs);
      });
      const cutPart = { ...part, cut: [...cursors].map(([homeserver, cursor]) => ({ homeserver, cursor })) };
      return modelOf(cutPart, ms, users, { homeservers: near.homeservers, runs });
    };
    let records = HOT_DATED_RECORDS;
    let model = build(records);
    let bytes = (await encodeIndexFile(model)).length;
    while (bytes > limits.hotMaxBytes && records > HOT_MIN_RECORDS) {
      records = Math.max(HOT_MIN_RECORDS, Math.floor(records / 2));
      model = build(records);
      bytes = (await encodeIndexFile(model)).length;
    }
    const graphs = [...byScope]
      .filter(([, [{ author, group }]]) => !windowGroups.has(group) && (ms.members.get(author) ?? 0) === 1)
      .map(([id, exported]) => ({ id, entries: exported.reduce((sum, run) => sum + run.entries.length, 0) }))
      .sort((a, b) => b.entries - a.entries);
    // Each round leaves out the largest graphs worth the excess by their share of the entries, then measures again.
    while (bytes > limits.hotMaxBytes && left.size < graphs.length) {
      const entries = model.runs.reduce((sum, run) => sum + run.entries.length, 0);
      let excess = ((bytes - limits.hotMaxBytes) * entries) / bytes;
      for (const graph of graphs) {
        if (excess <= 0) break;
        if (left.has(graph.id)) continue;
        left.add(graph.id);
        excess -= graph.entries;
      }
      model = build(records);
      bytes = (await encodeIndexFile(model)).length;
    }
    return { model, known: null };
  }

  /**
   * Locks the pack, takes in what it holds, writes back the store's runs of its authors and the leaves, its own and
   * `leaves`, trimmed to `share`. Per scope of its authors, all of it as written from (`known`): what the trim left out
   * counts as shared, or every save would send it again. And what the pack holds once trimmed (`kept`, and the runs
   * written), the only part a delta counts as folded into.
   */
  async function foldPack(
    path: string,
    shards: number,
    bucket: number,
    ms: MemberScopes,
    share: number,
    shared: KnownScopes,
    checks: Checks,
    listed: ReadonlySet<string>,
    leaves: readonly Run<D>[],
  ) {
    return holding(path, async (lock) => {
      const current = await readFile(path, isPackOf(shards, bucket));
      if (current === 'bad' || current === 'unsupported' || (current === 'missing' && listed.has(path))) {
        throw new FoldRefused(path);
      }
      const own = current === 'missing' ? [] : (await takeIn([current.model], checks, shared)).leaves;
      const users = [...ms.members.keys()].filter((user) => bucketOf(user, shards) === bucket);
      const exported = await runsOf(ms, new Set(users));
      const carried = await withLeaves(exported, leavesOf([...own, ...leaves], ms));
      const model = modelOf({ kind: 'pack', shards, bucket }, ms, users, carried);
      const { bytes, runs } = await writeFile(path, model, share, lock);
      const pack = { bucket, bytes, authors: users.length, writtenAt: model.writtenAt };
      return { pack, known: exported.known, kept: keptOf(exported.known, runs), runs };
    });
  }

  /**
   * Deletes another writer's delta this fold took in, unless that writer wrote a newer one since: under the delta's
   * lock, so a write of the writer meanwhile is refused and lands later, never lost to the delete.
   */
  async function deleteFolded(path: string, read: IndexFileModel<D>) {
    try {
      await holding(path, async (lock) => {
        const current = await readFile(path, isDeltaAt(path));
        if (typeof current !== 'object' || current.model.writtenAt !== read.writtenAt) return;
        if (current.model.part.kind !== 'delta' || read.part.kind !== 'delta') return;
        if (current.model.part.gen === read.part.gen) await files.delete(path, lock);
      });
    } catch {
      // Left for the next fold.
    }
  }

  /** The packs after this fold: 0 while the whole index fits in `hot`, doubled or halved as the mean pack grows. */
  function shardsAfter(shards: number, wholeBytes: number | null, packs: readonly IndexFilePack[], hotBytes: number) {
    if (shards === 0) {
      if (wholeBytes === null || wholeBytes <= limits.hotMaxBytes) return 0;
      let next = limits.firstShards;
      while (wholeBytes / next > limits.packSplitBytes) next *= 2;
      return next;
    }
    const total = packs.reduce((sum, { bytes }) => sum + bytes, 0);
    if (total + hotBytes <= limits.hotMaxBytes / 2) return 0;
    let next = shards;
    while (total / next > limits.packSplitBytes) next *= 2;
    if (next === shards && total / shards < limits.packMergeBytes && shards > limits.firstShards) next = shards / 2;
    return next;
  }

  /**
   * One fold, holding the lock on `hot` throughout so folds of the folder run one at a time. Takes in `hot`, the packs
   * of the graphs the deltas not folded yet hold, then every other writer's delta, writes each pack their authors fall
   * in under its own lock, then `hot`, then deletes what no file needs. The new base is each scope as read for the
   * files it wrote, what a budget left out of them included, and what it took in of the others: whatever a commit adds
   * after those reads goes into the next delta. `null` when another writer folds. A file that reads as missing while
   * the listing shows it, or `hot` while this device found it before (`hotKnown`), is one it cannot read. The only
   * packs it deletes are those of a layout it replaced, each taken in and every bucket of the new layout written: a 404
   * says nothing of what the folder holds. And, before it writes anything, every pack the listing shows outside the
   * layout `hot` names: one a fold cut short wrote before `hot`, by a lost lock or a full storage, whose writer's delta
   * still carries what it holds. Left there, it would take the room this fold's writes need.
   */
  async function fold(state: SavedState, hotKnown: boolean): Promise<SavedState | null> {
    const f = await folderPath();
    const checks = newChecks();
    try {
      return await holding(hotPath(f), async (hotLock) => {
        const hot = await readFile(hotPath(f), isHot);
        const found = await files.list('');
        if (hot === 'bad' || hot === 'unsupported' || (hot === 'missing' && (hotKnown || found.includes(hotPath(f))))) {
          throw new FoldRefused(hotPath(f));
        }
        const previous = hot === 'missing' ? null : hot.model;
        const part = previous?.part.kind === 'hot' ? previous.part : null;
        const shards = part?.shards ?? 0;
        const orphans = new Set(
          previous === null
            ? []
            : found.filter((path) => path.startsWith(`${f}p/`) && !path.startsWith(`${f}p/${shards}/`)),
        );
        for (const path of orphans) await files.delete(path).catch(() => undefined);
        const listing = found.filter((path) => !orphans.has(path));
        const listed = new Set(listing);
        const deltaPaths = listing.filter((path) => path.startsWith(`${f}d/`) && path !== deltaPath(f, writer));
        const read = async (path: string, expected: (model: IndexFileModel<D>) => boolean) => {
          const result = await readFile(path, expected);
          return typeof result === 'object' ? [{ path, model: result.model }] : [];
        };
        const deltas = (await Promise.all(deltaPaths.map((path) => read(path, isDeltaAt(path))))).flat();
        const shared: KnownScopes = { ...state.base };
        const folded = new Map((part?.folded ?? []).map(({ writer: who, gen }): [string, number] => [who, gen]));
        const unfolded = deltas.filter(
          ({ model }) => model.part.kind === 'delta' && model.part.gen > (folded.get(model.writer) ?? 0),
        );
        /** Another writer's leaves the files read hold, for the files this fold writes to carry on. */
        const carried: Run<D>[] = [];
        /** Takes in a pack; one the listing shows that it cannot read stops the fold, which would lose what it holds. */
        const takeInPack = async (path: string) => {
          const [size, bucket] = path.slice(`${f}p/`.length).split('/').map(Number);
          const old = await readFile(path, isPackOf(size, bucket));
          if (typeof old === 'object') carried.push(...(await takeIn([old.model], checks, shared)).leaves);
          else if (old !== 'missing' || listed.has(path)) throw new FoldRefused(path);
        };
        const hotLeaves = previous === null ? [] : (await takeIn([previous], checks, shared)).leaves;
        carried.push(...hotLeaves);
        // The packs go in before the deltas, so a delta's newer part of a graph joins the older part a pack holds.
        // Without `hot`, the packs the listing shows are all the folder holds besides the deltas, and the fold rewrites
        // every pack. With `hot`, the packs it does not name were deleted above.
        const before =
          previous === null
            ? listing.filter((path) => path.startsWith(`${f}p/`))
            : shards === 0
              ? []
              : unfolded.flatMap(({ model }) =>
                  model.runs
                    .filter(({ group }) => fullGroups.has(group))
                    .map(({ author }) => packPath(f, shards, bucketOf(author, shards))),
                );
        const taken = new Set(before);
        for (const path of taken) await takeInPack(path);
        const kept = await takeIn(
          deltas.map(({ model }) => model),
          checks,
          shared,
        );
        // A delta folded already is in `hot` and the packs, its leaves with it.
        const unfoldedRuns = new Set(unfolded.flatMap(({ model }) => model.runs));
        const keptLeaves = new Set(kept.leaves.filter((run) => unfoldedRuns.has(run)));
        carried.push(...keptLeaves);

        const ms = await memberScopes();
        const touched = new Set<string>();
        for (const { model } of unfolded) for (const { author } of model.runs) touched.add(author);
        // With packs, a leaf sits in its author's pack: one `hot` held moves there.
        for (const { author } of hotLeaves) touched.add(author);
        for (const author of await holdingMore(ms, shared)) touched.add(author);

        const hotBytes = hot === 'missing' ? 0 : hot.bytes;
        let whole = shards === 0 ? await hotOf(ms, WHOLE_HOT, leavesOf(carried, ms)) : null;
        const wholeBytes = whole === null ? null : (await encodeIndexFile(whole.model)).length;
        const next = shardsAfter(shards, wholeBytes, part?.packs ?? [], hotBytes);
        // Spread over packs it is written a pack at a time: kept, it would be a second copy of the index meanwhile.
        if (next > 0) whole = null;
        const reshard = next !== shards;
        /** The packs this fold wrote. */
        const wrote: string[] = [];
        // A full storage refuses the rest of the fold: the packs it wrote for a layout `hot` does not name would only
        // hold the room every later write needs, until another fold starts. Deleted under the lock on `hot`.
        const refusedFull = async (error: unknown): Promise<never> => {
          if (error instanceof StorageFullError) {
            for (const path of wrote) {
              if (!path.startsWith(`${f}p/${shards}/`)) await files.delete(path).catch(() => undefined);
            }
          }
          throw error;
        };
        const writers = deltaPaths.length + 1;
        const directory = new Map<number, IndexFilePack>(
          reshard ? [] : (part?.packs ?? []).map((pack): [number, IndexFilePack] => [pack.bucket, pack]),
        );
        /** The packs of the layout this fold replaces, taken in first, deleted once `hot` names the new ones. */
        const replaced = reshard ? Array.from({ length: shards }, (_, bucket) => packPath(f, shards, bucket)) : [];
        for (const path of replaced) if (!taken.has(path)) await takeInPack(path);
        const base: KnownScopes = {};
        /** Per scope, what the files this fold writes hold. */
        const holds: KnownScopes = {};
        /** Per leaf scope, the ranges the files this fold writes hold. */
        const leafHolds = new Map<string, Coverage>();
        const holdLeaves = (runs: readonly Run<D>[]) => {
          for (const run of runs) {
            if (isLeaf(run)) leafHolds.set(scopeId(run), addRange(leafHolds.get(scopeId(run)) ?? [], run));
          }
        };
        for (const scope of ms.scopes) {
          const known = shared[scopeId(scope)];
          if (known !== undefined) base[scopeId(scope)] = known;
        }
        if (next > 0) {
          const share = Math.floor((params.budget - hotBytes - limits.deltaMaxBytes * writers) / next);
          const everyPack = reshard || previous === null;
          const buckets = everyPack
            ? Array.from({ length: next }, (_, bucket) => bucket)
            : [...new Set([...touched].map((author) => bucketOf(author, next)))];
          const leaves = leavesOf(carried, ms);
          for (const bucket of buckets.sort((a, b) => a - b)) {
            const ofBucket = leaves.filter(({ author }) => bucketOf(author, next) === bucket);
            const path = packPath(f, next, bucket);
            const written = await foldPack(path, next, bucket, ms, share, shared, checks, listed, ofBucket).catch(
              refusedFull,
            );
            wrote.push(path);
            directory.set(bucket, written.pack);
            Object.assign(base, written.known);
            Object.assign(holds, written.kept);
            holdLeaves(written.runs);
          }
        }
        const wholeHot = next === 0 ? (whole ?? (await hotOf(ms, WHOLE_HOT, leavesOf(carried, ms)))) : null;
        if (wholeHot !== null && wholeHot.known !== null) Object.assign(holds, wholeHot.known);
        if (wholeHot !== null) holdLeaves(wholeHot.model.runs);

        // A delta is folded only once the files written here hold all of it: each run went in, and a file written holds
        // its range. Its writer then counts it as shared; until then it sends it again. A leaf of a member is held by
        // rule: the fold drops it, as the member's own runs hold what it did.
        const held = (run: Run<D>) =>
          isLeaf(run)
            ? ms.members.has(run.author) ||
              (keptLeaves.has(run) &&
                (leafHolds.get(scopeId(run)) ?? []).some(({ tail, head }) => tail <= run.tail && run.head <= head))
            : kept.runs.has(run) && holdsRange(holds[scopeId(run)], run);
        for (const { model } of unfolded) {
          if (model.part.kind !== 'delta') continue;
          if (model.runs.every(held)) folded.set(model.writer, model.part.gen);
        }
        // Its own delta came from this store, which the files are written from.
        if (state.gen > 0) folded.set(writer, Math.max(folded.get(writer) ?? 0, state.gen));
        const hotPart: Extract<IndexFilePart, { kind: 'hot' }> = {
          kind: 'hot',
          shards: next,
          folded: [...folded]
            .map(([who, gen]) => ({ writer: who, gen }))
            .sort((a, b) => (a.writer < b.writer ? -1 : 1)),
          packs: [...directory.values()].sort((a, b) => a.bucket - b.bucket),
          cut: [],
        };
        const written =
          wholeHot !== null
            ? { ...wholeHot, model: { ...wholeHot.model, part: hotPart } }
            : await hotOf(ms, hotPart, []);
        const { model } = written;
        await writeFile(
          hotPath(f),
          model,
          next === 0 ? params.budget - limits.deltaMaxBytes * writers : null,
          hotLock,
        ).catch(refusedFull);
        if (written.known !== null) Object.assign(base, written.known);

        // Each deletion removes only what the files written above hold, a delta carries, or a crawl can read again.
        // Without `hot` before, the packs taken in are outside the layout it names now.
        const unnamed = listing.filter((path) => path.startsWith(`${f}p/`) && !path.startsWith(`${f}p/${next}/`));
        for (const path of new Set([...replaced, ...unnamed])) await files.delete(path).catch(() => undefined);
        for (const { path, model: delta } of deltas) {
          if (delta.part.kind !== 'delta' || now() - delta.writtenAt <= params.expiryMs) continue;
          if (delta.part.gen <= (folded.get(delta.writer) ?? 0)) await deleteFolded(path, delta);
        }
        const packs: Record<string, number> = {};
        for (const pack of directory.values()) packs[packPath(f, next, pack.bucket)] = pack.writtenAt;
        return { ...state, baseGen: state.gen, since: null, base, sent: {}, packs };
      });
    } catch (error) {
      // Another writer holds `hot`: it folds.
      if (error instanceof IndexFileLockedError) return null;
      throw error;
    }
  }

  return { memberScopes, deltaOf, fold };
}
