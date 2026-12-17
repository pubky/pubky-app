import { yieldIfSpent } from './concurrency';
import type { Coverage, Cursor, Entry, RecordEntry } from './indexer.types';
import {
  applyRun,
  assertFromStart,
  assertValidBatch,
  continuesTop,
  deletedState,
  emptyExport,
  ends,
  evictCoverage,
  fullGroupsOf,
  fullScopesOf,
  homeserverStateOf,
  laterVisit,
  membersCurrent,
  needsFileOf,
  newerResolution,
  patchedState,
  readsCurrent,
  runsOfScope,
  sameCoverage,
  scopeId,
  scopeOf,
  scopeState,
  visitKey,
  withData,
} from './store.helpers';
import {
  type Committed,
  type HomeserverState,
  type IndexStore,
  type ScopeKey,
  type ScopeWrite,
  type StoreBatch,
  type StoreOptions,
  type UnfilledAfter,
  type UnfilledRecord,
  type UserHomeserver,
  type Visit,
} from './store.types';

/** Unfilled records copied at once. */
const COPY_SLICE = 256;

interface CoverageRow {
  scope: ScopeKey;
  coverage: Coverage;
  /** Of the last commit that changed the scope. */
  stamp: number;
}

/** Map writes that can be undone, newest first, so a commit that throws halfway leaves nothing behind. */
function journal() {
  const undo: Array<() => void> = [];
  return {
    set<K, V>(map: Map<K, V>, key: K, value: V | undefined): void {
      const old = map.get(key);
      undo.push(() => {
        if (old === undefined) map.delete(key);
        else map.set(key, old);
      });
      if (value === undefined) map.delete(key);
      else map.set(key, value);
    },
    rollback(): void {
      for (const step of undo.reverse()) step();
    },
  };
}

/**
 * An `IndexStore` held in memory. Values go through `structuredClone` both ways, the same copy an IndexedDB
 * store makes, so payloads must be structured-cloneable here too.
 */
export function createMemoryStore<D>(
  options: StoreOptions = {},
): IndexStore<D> & Required<Pick<IndexStore<D>, 'readMeta' | 'writeMeta'>> {
  const needsFile = needsFileOf(options.filePaths);
  const full = fullGroupsOf(options.groups);
  // Per scope id: its winning entry per path, the stamp of the commit that wrote each, and its coverage. A scope with
  // entries always has coverage.
  const entries = new Map<string, Map<string, Entry<D>>>();
  const written = new Map<string, Map<string, number>>();
  const coverage = new Map<string, CoverageRow>();
  let lastStamp = 0;
  const userHomeservers = new Map<string, UserHomeserver>();
  const homeserverStates = new Map<string, HomeserverState>();
  const scopeMembers = new Map<string, Map<string, number>>();
  const visits = new Map<string, Visit>();
  const meta = new Map<string, string>();
  /** Per scope id, the records `unfillable` named, by path, at their cursor; any write of the path clears its own. */
  const unfillable = new Map<string, Map<string, Cursor>>();
  /** Per scope id, its entries whose file is still to fetch, by path: what `readUnfilled` reads, and nothing more. */
  const waiting = new Map<string, Map<string, RecordEntry<D>>>();
  const waitsForFile = (entry: Entry<D> | undefined): entry is RecordEntry<D> =>
    entry?.kind === 'record' && entry.data === undefined && needsFile(entry.path);

  async function commit(batch: StoreBatch<D>): Promise<Committed<D>> {
    const copy = structuredClone(batch);
    assertValidBatch(copy);
    const stateOfHomeserver = (homeserver: string) => homeserverStateOf(homeserverStates.get(homeserver));
    const continued = (copy.continues ?? []).every(({ scope, at }) =>
      continuesTop(at, coverage.get(scopeId(scope))?.coverage ?? []),
    );
    const current =
      readsCurrent(copy.readAt, stateOfHomeserver) &&
      continued &&
      membersCurrent(copy.readMembers, (seed) => scopeMembers.get(seed) ?? new Map());
    if (!current) return { stale: true, stamp: null, removed: [], written: [] };

    // Only a run that disagrees with a stored entry can still throw; the journal undoes what came before it.
    const writes = journal();
    const stamp = lastStamp + 1;
    let stamped = false;
    const dropped = new Map<string, ScopeKey>();
    /** Per scope id written, its stamp before the commit and the paths written. */
    const wrote = new Map<string, { from: number; paths: Set<string> }>();
    const noteWrite = (id: string) => {
      let known = wrote.get(id);
      if (known === undefined) {
        known = { from: coverage.get(id)?.stamp ?? 0, paths: new Set() };
        wrote.set(id, known);
      }
      return known;
    };
    /** Writes the entry, or deletes the path for `undefined`, stamped. */
    const writeEntry = (id: string, path: string, entry: Entry<D> | undefined) => {
      noteWrite(id).paths.add(path);
      let paths = entries.get(id);
      let stamps = written.get(id);
      if (paths === undefined || stamps === undefined) {
        if (entry === undefined) return;
        paths = new Map();
        stamps = new Map();
        writes.set(entries, id, paths);
        writes.set(written, id, stamps);
      }
      writes.set(paths, path, entry);
      writes.set(stamps, path, entry === undefined ? undefined : stamp);
      let files = waiting.get(id);
      if (waitsForFile(entry)) {
        if (files === undefined) {
          files = new Map();
          writes.set(waiting, id, files);
        }
        writes.set(files, path, entry);
      } else if (files?.has(path)) writes.set(files, path, undefined);
      const marked = unfillable.get(id);
      if (marked?.has(path)) writes.set(marked, path, undefined);
    };
    const writeRow = (id: string, row: CoverageRow | undefined) => {
      noteWrite(id);
      const stored = coverage.get(id);
      if (row === undefined && stored !== undefined) dropped.set(id, stored.scope);
      writes.set(coverage, id, row);
      if (row === undefined) {
        writes.set(entries, id, undefined);
        writes.set(written, id, undefined);
        writes.set(unfillable, id, undefined);
        writes.set(waiting, id, undefined);
      }
      stamped = true;
    };
    try {
      for (const { homeserver } of copy.deleteHomeservers ?? []) {
        for (const [id, row] of coverage) if (row.scope.homeserver === homeserver) writeRow(id, undefined);
      }
      for (const { scope, cutoff } of copy.evictions ?? []) {
        const id = scopeId(scope);
        const row = coverage.get(id);
        if (row === undefined) continue;
        const evicted = [...(entries.get(id) ?? [])].filter(([, entry]) => entry.cursor <= cutoff);
        for (const [path] of evicted) writeEntry(id, path, undefined);
        const kept = evictCoverage(row.coverage, cutoff);
        if (evicted.length > 0 || !sameCoverage(kept, row.coverage)) {
          writeRow(id, kept.length === 0 ? undefined : { scope: row.scope, coverage: kept, stamp });
        }
      }
      for (const run of copy.applyRuns ?? []) {
        const id = scopeId(run);
        const row = coverage.get(id);
        const applied = applyRun(run, (path) => entries.get(id)?.get(path), row?.coverage ?? []);
        for (const entry of applied.changed) writeEntry(id, entry.path, entry);
        if (row === undefined || applied.changed.length > 0 || !sameCoverage(row.coverage, applied.coverage)) {
          writeRow(id, { scope: scopeOf(run), coverage: applied.coverage, stamp });
        }
      }
      for (const { scope, path, cursor, data } of copy.recordData ?? []) {
        const id = scopeId(scope);
        const row = coverage.get(id);
        const filled = withData(entries.get(id)?.get(path), cursor, data);
        if (row === undefined || filled === null) continue;
        writeEntry(id, path, filled);
        writeRow(id, { ...row, stamp });
      }
      for (const { scope, path, cursor } of copy.unfillable ?? []) {
        const id = scopeId(scope);
        const entry = entries.get(id)?.get(path);
        if (entry?.kind !== 'record' || entry.cursor !== cursor) continue;
        let marked = unfillable.get(id);
        if (marked === undefined) {
          marked = new Map();
          writes.set(unfillable, id, marked);
        }
        writes.set(marked, path, cursor);
      }
      for (const scope of fullScopesOf(copy, full))
        assertFromStart(scope, coverage.get(scopeId(scope))?.coverage ?? []);
    } catch (error) {
      writes.rollback();
      throw error;
    }
    if (stamped) lastStamp = stamp;

    for (const { homeserver, epoch } of copy.deleteHomeservers ?? []) {
      homeserverStates.set(homeserver, deletedState(stateOfHomeserver(homeserver), epoch));
    }
    for (const { user, value } of copy.userHomeservers ?? []) {
      userHomeservers.set(user, newerResolution(userHomeservers.get(user), value));
    }
    for (const { homeserver, patch } of copy.homeserverStates ?? []) {
      homeserverStates.set(homeserver, patchedState(stateOfHomeserver(homeserver), patch));
    }
    for (const { seed, members } of copy.scopeMembers ?? []) scopeMembers.set(seed, new Map(members));
    for (const visit of copy.visits ?? []) visits.set(visitKey(visit), laterVisit(visits.get(visitKey(visit)), visit));
    for (const end of copy.endVisits ?? []) if (ends(visits.get(visitKey(end)), end)) visits.delete(visitKey(end));
    const removed = [...dropped].flatMap(([id, scope]) => (coverage.has(id) ? [] : [scopeOf(scope)]));
    const scopeWrites = [...wrote].flatMap(([id, { from, paths }]): ScopeWrite<D>[] => {
      const row = coverage.get(id);
      if (row === undefined || row.stamp !== stamp) return [];
      const stored = entries.get(id);
      const { coverage: after, entries: wroteEntries } = structuredClone({
        coverage: row.coverage,
        entries: new Map([...paths].map((path) => [path, stored?.get(path)])),
      });
      return [{ scope: scopeOf(row.scope), from, to: stamp, coverage: after, entries: wroteEntries }];
    });
    return { stale: false, stamp: stamped ? stamp : null, removed, written: scopeWrites };
  }

  const stateOf = (scope: ScopeKey) => {
    const id = scopeId(scope);
    return scopeState(entries.get(id)?.values() ?? [], coverage.get(id)?.coverage ?? []);
  };

  return {
    commit,
    readScope: async (scope) => structuredClone(stateOf(scope)),
    readCoverage: async (scope) => structuredClone(coverage.get(scopeId(scope))?.coverage ?? []),
    exportRuns: async (scope) => structuredClone(runsOfScope(scope, stateOf(scope))),
    // Nothing awaited in between: one read.
    exportScopes: async (asked, { runs }) => {
      const out = emptyExport<D>();
      for (const scope of asked) {
        if (!out.homeservers.has(scope.homeserver)) {
          out.homeservers.set(scope.homeserver, homeserverStateOf(homeserverStates.get(scope.homeserver)));
        }
        const id = scopeId(scope);
        const row = coverage.get(id);
        if (row === undefined) continue;
        out.coverage.set(id, row.coverage);
        out.stamps.set(id, row.stamp);
        if (!runs) continue;
        out.runs.set(id, runsOfScope(scope, stateOf(scope)));
        out.written.set(id, new Map(written.get(id) ?? []));
      }
      return structuredClone(out);
    },
    listScopes: async () => [...coverage.values()].map(({ scope }) => scopeOf(scope)),
    readUnfilled: async (asked, from) => {
      const out: UnfilledRecord<D>[] = [];
      const limit = from?.limit ?? Number.POSITIVE_INFINITY;
      const [afterId, afterPath] = (from?.after ?? ['', '']) as unknown as [string, string];
      const ids = asked === undefined ? [...waiting.keys()] : [...new Set(asked.map(scopeId))];
      let next: UnfilledAfter | null = null;
      // In the order of scope id and path, as pages read on from where the last ended.
      for (const id of ids.filter((one) => one >= afterId).sort()) {
        const scope = coverage.get(id)?.scope;
        const paths = waiting.get(id);
        if (scope === undefined || paths === undefined) continue;
        const { epoch } = homeserverStateOf(homeserverStates.get(scope.homeserver));
        for (const [path, entry] of [...paths].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
          if (id === afterId && path <= afterPath) continue;
          if (unfillable.get(id)?.get(entry.path) === entry.cursor) continue;
          if (out.length === limit) {
            const last = out[out.length - 1];
            next = [scopeId(last.scope), last.record.path] as unknown as UnfilledAfter;
            break;
          }
          out.push({ scope: scopeOf(scope), record: entry, epoch });
        }
        if (next !== null) break;
      }
      // Copied a slice at a time, as the IndexedDB store makes them: a first read leaves tens of thousands. A commit
      // replaces entries, never changes them, so the copies still tell this read. One copy per item cost more than
      // the copying.
      const copies: UnfilledRecord<D>[] = [];
      for (let start = 0; start < out.length; start += COPY_SLICE) {
        for (const item of structuredClone(out.slice(start, start + COPY_SLICE))) copies.push(item);
        await yieldIfSpent();
      }
      return { items: copies, next };
    },
    readUnfilledNewest: async (homeserver, below, limit) => {
      const { epoch } = homeserverStateOf(homeserverStates.get(homeserver));
      const out: UnfilledRecord<D>[] = [];
      for (const [id, paths] of waiting) {
        const scope = coverage.get(id)?.scope;
        if (scope === undefined || scope.homeserver !== homeserver) continue;
        for (const entry of paths.values()) {
          if (below !== null && entry.cursor >= below) continue;
          if (unfillable.get(id)?.get(entry.path) === entry.cursor) continue;
          out.push({ scope: scopeOf(scope), record: entry, epoch });
        }
      }
      out.sort((a, b) => (a.record.cursor < b.record.cursor ? 1 : a.record.cursor > b.record.cursor ? -1 : 0));
      // Only the page is copied: the list can run to tens of thousands.
      return structuredClone(out.slice(0, limit));
    },
    readUserHomeserver: async (user) => structuredClone(userHomeservers.get(user) ?? null),
    readUserHomeservers: async (users) =>
      structuredClone(
        new Map(
          users.flatMap((user) => {
            const value = userHomeservers.get(user);
            return value === undefined ? [] : [[user, value]];
          }),
        ),
      ),
    readHomeserverState: async (homeserver) => structuredClone(homeserverStateOf(homeserverStates.get(homeserver))),
    readScopeMembers: async (seed) => new Map(scopeMembers.get(seed) ?? []),
    readVisits: async () => structuredClone([...visits.values()]),
    readMeta: async (key) => meta.get(key) ?? null,
    writeMeta: async (key, value) => {
      meta.set(key, value);
    },
  };
}
