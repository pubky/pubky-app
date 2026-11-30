import Dexie from 'dexie';
import type { Coverage, Cursor, Entry, MergedRuns, RecordEntry } from './indexer.types';
import type { BulkScopeReader } from './readScopes';
import {
  applyRun,
  assertValidBatch,
  deletedState,
  emptyExport,
  evictCoverage,
  homeserverStateOf,
  joinedState,
  patchedState,
  readsCurrent,
  runsOfScope,
  sameCoverage,
  scopeId,
  scopeOf,
  scopeState,
  withData,
} from './store.helpers';
import {
  type Committed,
  EMPTY_HOMESERVER_STATE,
  type HomeserverState,
  type IndexStore,
  type ScopeKey,
  type StoreBatch,
  type UserHomeserver,
} from './store.types';

/** A scope with coverage, under the small id its entry rows carry instead of its three names. */
interface ScopeRow extends ScopeKey {
  id: number;
  coverage: Coverage;
  /** Of the last commit that changed the scope; absent on a row written before stamps. */
  stamp?: number;
}

type NewScopeRow = Omit<ScopeRow, 'id'> & { id?: number };

const TOMBSTONE = 0;
const RECORD = 1;

/**
 * A path's winning entry, stored under the key `[scope id, path]`, so the value holds neither, with the stamp of the
 * commit that wrote it. A tombstone is `[0, cursor, stamp]`, a record `[1, cursor, stamp, hash, data]` with absent
 * trailing fields cut off. A row written before stamps lacks the stamp: `[kind, cursor, hash, data]`.
 */
type StoredEntry<D> = [kind: typeof TOMBSTONE | typeof RECORD, cursor: Cursor, stamp: number, hash?: string, data?: D];
type EarlierEntry<D> = [kind: typeof TOMBSTONE | typeof RECORD, cursor: Cursor, hash?: string, data?: D];

/** Rows a commit puts in one turn: about 5 ms of cloning on a laptop, far below a 50 ms long task. */
const WRITE_SLICE = 256;

/** The meta row holding the stamp of the last commit that changed a scope. */
const STAMP_KEY = 'store.stamp';

type PathKey = [number, string];

interface UserHomeserverRow {
  user: string;
  value: UserHomeserver;
}

interface HomeserverStateRow {
  homeserver: string;
  state: HomeserverState;
}

interface ScopeMembersRow {
  seed: string;
  members: Map<string, number>;
}

interface MetaRow {
  key: string;
  value: string;
}

/** A scope while a commit changes it: the paths the batch names and their stored entries, as the batch applies. */
interface Working<D> {
  scope: ScopeKey;
  paths: Set<string>;
  row: ScopeRow | undefined;
  coverage: Coverage;
  entries: Map<string, Entry<D>>;
  /** The entries to write. */
  changed: Map<string, Entry<D>>;
  touched: boolean;
}

const SCOPE_INDEX = '[author+homeserver+group]';

const scopeTuple = ({ author, homeserver, group }: ScopeKey): [string, string, string] => [author, homeserver, group];

function packEntry<D>(entry: Entry<D>, stamp: number): StoredEntry<D> {
  if (entry.kind === 'tombstone') return [TOMBSTONE, entry.cursor, stamp];
  if (entry.data !== undefined) return [RECORD, entry.cursor, stamp, entry.hash, entry.data];
  return entry.hash === undefined ? [RECORD, entry.cursor, stamp] : [RECORD, entry.cursor, stamp, entry.hash];
}

const isStamped = <D>(stored: StoredEntry<D> | EarlierEntry<D>): stored is StoredEntry<D> =>
  typeof stored[2] === 'number';

function entryOf<D>(path: string, kind: number, cursor: Cursor, hash?: string, data?: D): Entry<D> {
  if (kind === TOMBSTONE) return { kind: 'tombstone', path, cursor };
  const record: RecordEntry<D> = { kind: 'record', path, cursor };
  if (hash !== undefined) record.hash = hash;
  if (data !== undefined) record.data = data;
  return record;
}

function unpackStamped<D>(path: string, stored: StoredEntry<D> | EarlierEntry<D>): { entry: Entry<D>; stamp: number } {
  if (isStamped(stored)) {
    const [kind, cursor, stamp, hash, data] = stored;
    return { entry: entryOf(path, kind, cursor, hash, data), stamp };
  }
  const [kind, cursor, hash, data] = stored;
  return { entry: entryOf(path, kind, cursor, hash, data), stamp: 0 };
}

const unpackEntry = <D>(path: string, stored: StoredEntry<D> | EarlierEntry<D>): Entry<D> =>
  unpackStamped(path, stored).entry;

export type IdbIndexStore<D> = IndexStore<D> &
  Required<Pick<IndexStore<D>, 'readMeta' | 'writeMeta'>> &
  BulkScopeReader<D> & {
    /** Closes the connection for good; a new store on the same name reads the data again. */
    close(): void;
    /** Deletes the database and everything in it. */
    destroy(): Promise<void>;
  };

/**
 * An `IndexStore` in IndexedDB, with the same semantics as the memory store. Payloads are stored by structured
 * clone, so `D` must be structured-cloneable: no functions, and class instances lose their prototype. Cursors
 * stay `bigint`, which structured clone keeps exactly. IndexedDB cannot index a `bigint`, so no key holds one.
 *
 * Each scope gets a small integer id and its entries are keyed by that id then path, so a scope is one range of
 * the primary key and no entry row repeats the author, homeserver or group.
 */
export function createIdbStore<D>(databaseName: string): IdbIndexStore<D> {
  const db = new Dexie(databaseName);
  db.version(1).stores({
    runs: `++id, ${SCOPE_INDEX}, homeserver`,
    userHomeservers: 'user',
    homeserverStates: 'homeserver',
    scopeMembers: 'seed',
  });
  // Nothing on version 1 has shipped, so its runs are dropped instead of migrated.
  db.version(2).stores({
    runs: null,
    entries: '[author+homeserver+group+path]',
    coverage: `${SCOPE_INDEX}, homeserver`,
  });
  // Nothing on version 2 has shipped, so its entries and coverage are dropped instead of migrated.
  db.version(3).stores({
    entries: null,
    coverage: null,
    scopes: `++id, &${SCOPE_INDEX}, homeserver`,
    paths: '',
    meta: 'key',
  });
  const scopes = db.table<ScopeRow, number, NewScopeRow>('scopes');
  const paths = db.table<StoredEntry<D> | EarlierEntry<D>, PathKey>('paths');
  const userHomeservers = db.table<UserHomeserverRow, string>('userHomeservers');
  const homeserverStates = db.table<HomeserverStateRow, string>('homeserverStates');
  const scopeMembers = db.table<ScopeMembersRow, string>('scopeMembers');
  const meta = db.table<MetaRow, string>('meta');
  const tables = [scopes, paths, userHomeservers, homeserverStates, scopeMembers, meta];

  const scopeRow = (scope: ScopeKey) => scopes.where(SCOPE_INDEX).equals(scopeTuple(scope)).first();

  const pathsOf = (id: number) => paths.where(':id').between([id, Dexie.minKey], [id, Dexie.maxKey]);

  /** A scope's entries in path order with their stamps, its keys and values read as two batches over the same range. */
  async function stampedOf(id: number): Promise<Array<{ entry: Entry<D>; stamp: number }>> {
    const [keys, values] = await Promise.all([pathsOf(id).primaryKeys(), pathsOf(id).toArray()]);
    return values.map((value, i) => unpackStamped(keys[i][1], value));
  }

  const entriesOf = async (id: number): Promise<Entry<D>[]> => (await stampedOf(id)).map(({ entry }) => entry);

  async function stateOf(row: ScopeRow | undefined): Promise<MergedRuns<D>> {
    if (row === undefined) return scopeState([], []);
    // Ranges copied, so a scope asked for twice in one read gives two answers that share nothing.
    const coverage = row.coverage.map(({ tail, head }) => ({ tail, head }));
    return scopeState(await entriesOf(row.id), coverage);
  }

  /**
   * Applies the batch's runs, then its record data, inside the commit's transaction. Each read goes out at once with
   * the others and each row is written once, so the cost is the rows the batch names, never the round trips of its
   * scopes one after another. Whether it changed a scope.
   */
  async function applyChanges(batch: StoreBatch<D>, stamp: number): Promise<boolean> {
    const runs = batch.applyRuns ?? [];
    const filled = batch.recordData ?? [];
    if (runs.length === 0 && filled.length === 0) return false;
    const working = new Map<string, Working<D>>();
    const workingOf = (scope: ScopeKey): Working<D> => {
      const id = scopeId(scope);
      const known = working.get(id);
      if (known !== undefined) return known;
      const fresh: Working<D> = {
        scope: scopeOf(scope),
        paths: new Set(),
        row: undefined,
        coverage: [],
        entries: new Map(),
        changed: new Map(),
        touched: false,
      };
      working.set(id, fresh);
      return fresh;
    };
    for (const run of runs) {
      const { paths: named } = workingOf(run);
      for (const { path } of run.entries) named.add(path);
    }
    for (const { scope, path } of filled) workingOf(scope).paths.add(path);

    const all = [...working.values()];
    const rows = await Promise.all(all.map(({ scope }) => scopeRow(scope)));
    const keys: PathKey[] = [];
    const owners: Working<D>[] = [];
    all.forEach((scope, i) => {
      const row = rows[i];
      scope.row = row;
      scope.coverage = row?.coverage ?? [];
      if (row === undefined) return;
      for (const path of scope.paths) {
        keys.push([row.id, path]);
        owners.push(scope);
      }
    });
    const values = keys.length === 0 ? [] : await paths.bulkGet(keys);
    values.forEach((value, i) => {
      const path = keys[i][1];
      if (value !== undefined) owners[i].entries.set(path, unpackEntry(path, value));
    });

    for (const run of runs) {
      const scope = workingOf(run);
      const applied = applyRun(run, (path) => scope.entries.get(path), scope.coverage);
      for (const entry of applied.changed) {
        scope.entries.set(entry.path, entry);
        scope.changed.set(entry.path, entry);
      }
      if (scope.row === undefined || applied.changed.length > 0 || !sameCoverage(scope.coverage, applied.coverage)) {
        scope.touched = true;
      }
      scope.coverage = applied.coverage;
    }
    for (const { scope: key, path, cursor, data } of filled) {
      const scope = workingOf(key);
      // A scope neither stored nor made by the batch's runs has no record to fill.
      if (scope.row === undefined && !scope.touched) continue;
      const withFile = withData(scope.entries.get(path), cursor, data);
      if (withFile === null) continue;
      scope.entries.set(path, withFile);
      scope.changed.set(path, withFile);
      scope.touched = true;
    }

    const touched = all.filter((scope) => scope.touched);
    const ids = await Promise.all(
      touched.map(({ row, scope, coverage }) => row?.id ?? scopes.add({ ...scope, coverage, stamp })),
    );
    // Dexie types `bulkPut` keys as plain values, so compound keys go one `put` each. A put clones its row on the main
    // thread as it is issued, so they go out a slice at a time: a large commit never holds the thread for long.
    const writes = touched.flatMap(({ row, coverage, changed }, i) => [
      ...(row === undefined ? [] : [() => scopes.put({ ...row, coverage, stamp })]),
      ...[...changed.values()].map((entry) => () => paths.put(packEntry(entry, stamp), [ids[i], entry.path])),
    ]);
    for (let i = 0; i < writes.length; i += WRITE_SLICE) {
      await Promise.all(writes.slice(i, i + WRITE_SLICE).map((write) => write()));
    }
    return touched.length > 0;
  }

  async function commit(batch: StoreBatch<D>): Promise<Committed> {
    // Validate and copy before the transaction: a rejected batch never touches the database.
    const copy = structuredClone(batch);
    assertValidBatch(copy);

    // One transaction for the whole batch, so a throw or a crash leaves all of it or none.
    return db.transaction('rw', tables, async (): Promise<Committed> => {
      const stateOfHomeserver = async (homeserver: string) =>
        homeserverStateOf((await homeserverStates.get(homeserver))?.state);
      const states = new Map<string, HomeserverState>();
      const read = await Promise.all((copy.readAt ?? []).map(({ homeserver }) => stateOfHomeserver(homeserver)));
      (copy.readAt ?? []).forEach(({ homeserver }, i) => states.set(homeserver, read[i]));
      if (!readsCurrent(copy.readAt, (homeserver) => states.get(homeserver) ?? EMPTY_HOMESERVER_STATE)) {
        return { refused: true, stamp: null };
      }
      const stamp = Number((await meta.get(STAMP_KEY))?.value ?? '0') + 1;
      let stamped = false;
      // Every scope's requests go out together: a drop or an eviction of many scopes costs a few round trips.
      for (const { homeserver, epoch } of copy.deleteHomeservers ?? []) {
        const ids = await scopes.where('homeserver').equals(homeserver).primaryKeys();
        await Promise.all(ids.map((id) => pathsOf(id).delete()));
        await scopes.bulkDelete(ids);
        await homeserverStates.put({ homeserver, state: deletedState(await stateOfHomeserver(homeserver), epoch) });
        stamped = stamped || ids.length > 0;
      }
      // A scope evicted twice in one batch is evicted once, at the higher cutoff, which forgets the same.
      const cutoffs = new Map<string, { scope: ScopeKey; cutoff: Cursor }>();
      for (const { scope, cutoff } of copy.evictions ?? []) {
        const known = cutoffs.get(scopeId(scope));
        if (known === undefined || cutoff > known.cutoff) cutoffs.set(scopeId(scope), { scope, cutoff });
      }
      const evictions = await Promise.all(
        [...cutoffs.values()].map(async ({ scope, cutoff }) => {
          const row = await scopeRow(scope);
          if (row === undefined) return false;
          const evicted = (await entriesOf(row.id)).filter((entry) => entry.cursor <= cutoff);
          await paths.bulkDelete(evicted.map((entry): PathKey => [row.id, entry.path]));
          const kept = evictCoverage(row.coverage, cutoff);
          if (evicted.length === 0 && sameCoverage(kept, row.coverage)) return false;
          if (kept.length === 0) await scopes.delete(row.id);
          else await scopes.put({ ...row, coverage: kept, stamp });
          return true;
        }),
      );
      if (evictions.includes(true)) stamped = true;
      if (await applyChanges(copy, stamp)) stamped = true;
      if (stamped) await meta.put({ key: STAMP_KEY, value: String(stamp) });
      await userHomeservers.bulkPut((copy.userHomeservers ?? []).map(({ user, value }) => ({ user, value })));
      for (const { homeserver, epoch } of copy.joinEpochs ?? []) {
        await homeserverStates.put({ homeserver, state: joinedState(await stateOfHomeserver(homeserver), epoch) });
      }
      for (const { homeserver, patch } of copy.homeserverStates ?? []) {
        await homeserverStates.put({ homeserver, state: patchedState(await stateOfHomeserver(homeserver), patch) });
      }
      await scopeMembers.bulkPut(
        (copy.scopeMembers ?? []).map(({ seed, members }) => ({ seed, members: new Map(members) })),
      );
      return { refused: false, stamp: stamped ? stamp : null };
    });
  }

  const readScope = (scope: ScopeKey) =>
    db.transaction('r', [scopes, paths], async () => stateOf(await scopeRow(scope)));

  // One transaction with every scope's reads in flight together, instead of a transaction per scope.
  const readScopes = (asked: readonly ScopeKey[]) =>
    db.transaction('r', [scopes, paths], () => Promise.all(asked.map(async (scope) => stateOf(await scopeRow(scope)))));

  // One transaction, so a run and the epoch given with it come from the same state; its reads all in flight at once.
  const exportScopes = (asked: readonly ScopeKey[], { runs }: { runs: boolean }) =>
    db.transaction('r', [scopes, paths, homeserverStates], async () => {
      const out = emptyExport<D>();
      const homeservers = [...new Set(asked.map(({ homeserver }) => homeserver))];
      const [states, rows] = await Promise.all([
        homeserverStates.bulkGet(homeservers),
        Promise.all(asked.map(scopeRow)),
      ]);
      homeservers.forEach((homeserver, i) => out.homeservers.set(homeserver, homeserverStateOf(states[i]?.state)));
      const read = await Promise.all(rows.map((row) => (runs && row !== undefined ? stampedOf(row.id) : null)));
      asked.forEach((scope, i) => {
        const row = rows[i];
        if (row === undefined) return;
        const id = scopeId(scope);
        out.coverage.set(id, row.coverage);
        out.stamps.set(id, row.stamp ?? 0);
        const stamped = read[i];
        if (stamped === null) return;
        out.runs.set(
          id,
          runsOfScope(
            scope,
            scopeState(
              stamped.map(({ entry }) => entry),
              row.coverage,
            ),
          ),
        );
        out.written.set(id, new Map(stamped.map(({ entry, stamp }) => [entry.path, stamp])));
      });
      return out;
    });

  // Reads need no copy: IndexedDB hands out a fresh structured clone on every read.
  return {
    commit,
    applyRuns: async (runs) => {
      await commit({ applyRuns: runs });
    },
    readScope,
    readScopes,
    readCoverage: async (scope) => (await scopeRow(scope))?.coverage ?? [],
    exportRuns: async (scope) => runsOfScope(scope, await readScope(scope)),
    exportScopes,
    evictBelow: async (scope, cutoff) => {
      await commit({ evictions: [{ scope, cutoff }] });
    },
    listScopes: async () => (await scopes.toArray()).map(scopeOf),
    deleteHomeserver: async (homeserver, epoch) => {
      await commit({ deleteHomeservers: [{ homeserver, epoch }] });
    },
    readUserHomeserver: async (user) => (await userHomeservers.get(user))?.value ?? null,
    readUserHomeservers: async (users) => {
      const rows = await userHomeservers.bulkGet([...users]);
      return new Map(rows.flatMap((row) => (row === undefined ? [] : [[row.user, row.value]])));
    },
    writeUserHomeserver: async (user, value) => {
      await commit({ userHomeservers: [{ user, value }] });
    },
    readHomeserverState: async (homeserver) => homeserverStateOf((await homeserverStates.get(homeserver))?.state),
    patchHomeserverState: async (homeserver, patch) => {
      await commit({ homeserverStates: [{ homeserver, patch }] });
    },
    readScopeMembers: async (seed) => (await scopeMembers.get(seed))?.members ?? new Map<string, number>(),
    writeScopeMembers: async (seed, members) => {
      await commit({ scopeMembers: [{ seed, members }] });
    },
    readMeta: async (key) => (await meta.get(key))?.value ?? null,
    writeMeta: async (key, value) => {
      await meta.put({ key, value });
    },
    close: () => db.close(),
    destroy: () => db.delete(),
  };
}
