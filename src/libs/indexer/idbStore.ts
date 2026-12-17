import Dexie, { cmp, type IndexableTypeArrayReadonly } from 'dexie';
import { yieldIfSpent } from './concurrency';
import type { Epoch } from './epoch';
import type { Coverage, Cursor, Entry, MergedRuns, RecordEntry } from './indexer.types';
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
  EMPTY_HOMESERVER_STATE,
  type HomeserverState,
  type IndexStore,
  type ScopeKey,
  type StoreBatch,
  type StoreOptions,
  type UnfilledAfter,
  type UnfilledRecord,
  type UserHomeserver,
  type Visit,
} from './store.types';

/** A scope with coverage, under the small id its entry rows carry instead of its three names. */
interface ScopeRow extends ScopeKey {
  id: number;
  coverage: Coverage;
  /** Of the last commit that changed the scope. */
  stamp: number;
}

type NewScopeRow = Omit<ScopeRow, 'id'> & { id?: number };

const TOMBSTONE = 0;
const RECORD = 1;

/**
 * A path's winning entry, stored under the key `[scope id, path]`, so the value holds neither, with the stamp of the
 * commit that wrote it. A tombstone is `[0, cursor, stamp]`, a record `[1, cursor, stamp, hash, data]` with absent
 * trailing fields cut off.
 */
type StoredEntry<D> = [kind: typeof TOMBSTONE | typeof RECORD, cursor: Cursor, stamp: number, hash?: string, data?: D];

/**
 * A record whose file is still to fetch, under the key of its entry: its cursor and hash, and `newest`, its place in the
 * fill's order, its homeserver then its cursor as a key can hold one (`cursorKey`).
 */
interface UnfilledRow {
  cursor: Cursor;
  hash?: string;
  newest: [homeserver: string, cursor: string];
}

/** A cursor as a key: zero-padded to the 20 digits of the largest, so keys sort as the cursors do. */
const cursorKey = (cursor: Cursor) => cursor.toString().padStart(20, '0');

/** Rows one read request brings at most: about 10 ms of structured cloning on a laptop. */
const READ_PAGE = 1000;

/**
 * Rows a commit puts in one request: about 3 ms of cloning on a laptop, under a long task on a slow phone too. One
 * request per row would cost Dexie's own work per call, seconds over a saved file's tens of thousands of rows.
 */
const WRITE_SLICE = 256;

/** Small rows a request reads at most, where each row is a few hundred bytes cloned with its object overhead. */
const KEY_PAGE = 100;

/** The meta row holding the stamp of the last commit that changed a scope. */
const STAMP_KEY = 'store.stamp';

type PathKey = [number, string];

/** Rows to put under their keys, in order. */
interface Rows<R> {
  rows: R[];
  keys: PathKey[];
}

/** A put clones its row on the main thread as it is issued, so the rows go out a slice at a time. */
async function putSliced<R>(table: Dexie.Table<R, PathKey>, { rows, keys }: Rows<R>): Promise<void> {
  for (let i = 0; i < rows.length; i += WRITE_SLICE) {
    // Dexie types `bulkPut` keys as single values; IndexedDB takes compound ones as they are.
    await table.bulkPut(
      rows.slice(i, i + WRITE_SLICE),
      keys.slice(i, i + WRITE_SLICE) as unknown as IndexableTypeArrayReadonly,
    );
  }
}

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

/** A visit under its `visitKey`: a key cannot hold a user visit's `null` group. */
interface VisitRow {
  key: string;
  visit: Visit;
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
  /** The paths whose stored entry was a record whose file is still to fetch. */
  unfilled: Set<string>;
  touched: boolean;
}

const SCOPE_INDEX = '[author+homeserver+group]';

/** Per scope id a commit writes, the scope, its stamp before the commit, its coverage after and the entries written. */
type Wrote<D> = Map<
  string,
  { scope: ScopeKey; from: number; coverage: Coverage; entries: Map<string, Entry<D> | undefined> }
>;

/**
 * Notes what a commit writes of a scope, `undefined` for a path it removes: the stamp before is the one of the first
 * write, the coverage the last one's. The entries are the commit's own copies, which the store keeps no reference to.
 */
function noteWrite<D>(
  wrote: Wrote<D>,
  scope: ScopeKey,
  from: number,
  coverage: Coverage,
  entries: Iterable<[string, Entry<D> | undefined]>,
): void {
  const id = scopeId(scope);
  let known = wrote.get(id);
  if (known === undefined) {
    known = { scope: scopeOf(scope), from, coverage, entries: new Map() };
    wrote.set(id, known);
  }
  known.coverage = coverage;
  for (const [path, entry] of entries) known.entries.set(path, entry);
}

const scopeTuple = ({ author, homeserver, group }: ScopeKey): [string, string, string] => [author, homeserver, group];

function packEntry<D>(entry: Entry<D>, stamp: number): StoredEntry<D> {
  if (entry.kind === 'tombstone') return [TOMBSTONE, entry.cursor, stamp];
  if (entry.data !== undefined) return [RECORD, entry.cursor, stamp, entry.hash, entry.data];
  return entry.hash === undefined ? [RECORD, entry.cursor, stamp] : [RECORD, entry.cursor, stamp, entry.hash];
}

function entryOf<D>(path: string, kind: number, cursor: Cursor, hash?: string, data?: D): Entry<D> {
  if (kind === TOMBSTONE) return { kind: 'tombstone', path, cursor };
  const record: RecordEntry<D> = { kind: 'record', path, cursor };
  if (hash !== undefined) record.hash = hash;
  if (data !== undefined) record.data = data;
  return record;
}

function unpackStamped<D>(path: string, stored: StoredEntry<D>): { entry: Entry<D>; stamp: number } {
  const [kind, cursor, stamp, hash, data] = stored;
  return { entry: entryOf(path, kind, cursor, hash, data), stamp };
}

const unpackEntry = <D>(path: string, stored: StoredEntry<D>): Entry<D> => unpackStamped(path, stored).entry;

export type IdbIndexStore<D> = IndexStore<D> &
  Required<Pick<IndexStore<D>, 'readMeta' | 'writeMeta' | 'readScopes'>> & {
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
export function createIdbStore<D>(databaseName: string, options: StoreOptions = {}): IdbIndexStore<D> {
  const needsFile = needsFileOf(options.filePaths);
  const full = fullGroupsOf(options.groups);
  // Opened once: a database deleted or upgraded under this tab closes the store for good, every call then rejecting,
  // rather than opening an empty one and going on as if nothing had been stored.
  const db = new Dexie(databaseName, { autoOpen: false, cache: 'disabled' });
  // Nothing observes the index through Dexie: without these, every commit's written key ranges went to every live
  // query of the page, the app's included, which merged them on each write.
  db.unuse({ stack: 'dbcore', name: 'Observability' });
  db.unuse({ stack: 'dbcore', name: 'Cache' });
  const schema = {
    userHomeservers: 'user',
    homeserverStates: 'homeserver',
    scopeMembers: 'seed',
    visits: 'key',
    scopes: `++id, &${SCOPE_INDEX}, homeserver`,
    paths: '',
    unfilled: ',newest',
    meta: 'key',
  };
  // A change of the schema or of a row's shape is a new generation, under another name: never an upgrade in place.
  db.version(1).stores(schema);
  // A failed open fails every call.
  db.open().catch(() => undefined);
  const scopes = db.table<ScopeRow, number, NewScopeRow>('scopes');
  const paths = db.table<StoredEntry<D>, PathKey>('paths');
  /** The records whose file is still to fetch, keyed as their entries: what `readUnfilled` reads, and nothing more. */
  const unfilled = db.table<UnfilledRow, PathKey>('unfilled');
  const userHomeservers = db.table<UserHomeserverRow, string>('userHomeservers');
  const homeserverStates = db.table<HomeserverStateRow, string>('homeserverStates');
  const scopeMembers = db.table<ScopeMembersRow, string>('scopeMembers');
  const visits = db.table<VisitRow, string>('visits');
  const meta = db.table<MetaRow, string>('meta');
  const tables = [scopes, paths, unfilled, userHomeservers, homeserverStates, scopeMembers, visits, meta];

  const scopeRow = (scope: ScopeKey) => scopes.where(SCOPE_INDEX).equals(scopeTuple(scope)).first();

  /**
   * The rows of the scopes, in the order asked, in one query of the index: a query per scope costs Dexie's promise and
   * transaction work each time, which for every member's scopes was most of a rebuild's main-thread time.
   */
  async function scopeRows(asked: readonly ScopeKey[]): Promise<Array<ScopeRow | undefined>> {
    if (asked.length === 0) return [];
    if (asked.length === 1) return [await scopeRow(asked[0])];
    const found = await scopes.where(SCOPE_INDEX).anyOf(asked.map(scopeTuple)).toArray();
    const byId = new Map(found.map((row): [string, ScopeRow] => [scopeId(row), row]));
    return asked.map((scope) => byId.get(scopeId(scope)));
  }

  const pathsOf = (id: number) => paths.where(':id').between([id, Dexie.minKey], [id, Dexie.maxKey]);
  const unfilledOf = (id: number) => unfilled.where(':id').between([id, Dexie.minKey], [id, Dexie.maxKey]);

  /**
   * The keys and rows of a key range, `READ_PAGE` at a time: a request's rows are made in one task, so no read of
   * tens of thousands of rows holds the main thread for its whole length.
   */
  /** The rows of the range, `lower` itself left out with `afterLower`, `limit` of them at most. Whether it read them all. */
  async function readPages<R>(
    table: Dexie.Table<R, PathKey>,
    [lower, upper]: [PathKey, PathKey],
    keys: PathKey[],
    rows: R[],
    { afterLower = false, limit = Number.POSITIVE_INFINITY } = {},
  ): Promise<boolean> {
    for (let from = lower, first = !afterLower; ; first = false) {
      const want = Math.min(READ_PAGE, limit - keys.length);
      if (want <= 0) return false;
      const page = table.where(':id').between(from, upper, first, true).limit(want);
      const [pageKeys, pageRows] = await Promise.all([page.primaryKeys(), page.toArray()]);
      keys.push(...pageKeys);
      rows.push(...pageRows);
      if (pageKeys.length < want) return true;
      from = pageKeys[pageKeys.length - 1];
    }
  }

  /** The records of unfilled rows, made outside the transaction that read them, a slice at a time. */
  async function unfilledRecords(
    keys: readonly PathKey[],
    rows: readonly UnfilledRow[],
    owners: ReadonlyMap<number, ScopeRow>,
    epochs: ReadonlyMap<string, Epoch>,
  ): Promise<UnfilledRecord<D>[]> {
    const out: UnfilledRecord<D>[] = [];
    for (let i = 0; i < keys.length; i += 1) {
      const [id, path] = keys[i];
      const owner = owners.get(id);
      if (owner !== undefined) {
        const { cursor, hash } = rows[i];
        const record: RecordEntry<D> =
          hash === undefined ? { kind: 'record', path, cursor } : { kind: 'record', path, cursor, hash };
        out.push({
          scope: scopeOf(owner),
          record,
          epoch: epochs.get(owner.homeserver) ?? EMPTY_HOMESERVER_STATE.epoch,
        });
      }
      await yieldIfSpent();
    }
    return out;
  }

  const isUnfilled = (entry: Entry<D> | undefined) =>
    entry?.kind === 'record' && entry.data === undefined && needsFile(entry.path);

  /** A scope's entries in path order with their stamps, its keys and values read as two batches over the same range. */
  async function stampedOf(id: number): Promise<Array<{ entry: Entry<D>; stamp: number }>> {
    const keys: PathKey[] = [];
    const values: StoredEntry<D>[] = [];
    await readPages(
      paths,
      [
        [id, ''],
        [id, Dexie.maxKey as unknown as string],
      ],
      keys,
      values,
    );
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
  async function applyChanges(batch: StoreBatch<D>, stamp: number, wrote: Wrote<D>): Promise<boolean> {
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
        unfilled: new Set(),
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
    const rows = await scopeRows(all.map(({ scope }) => scope));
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
    const values: Array<StoredEntry<D> | undefined> = [];
    for (let i = 0; i < keys.length; i += READ_PAGE)
      values.push(...(await paths.bulkGet(keys.slice(i, i + READ_PAGE))));
    values.forEach((value, i) => {
      const path = keys[i][1];
      if (value === undefined) return;
      const entry = unpackEntry(path, value);
      owners[i].entries.set(path, entry);
      if (isUnfilled(entry)) owners[i].unfilled.add(path);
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
    for (const { scope, row, coverage, changed } of touched)
      noteWrite(wrote, scope, row?.stamp ?? 0, coverage, changed);
    const ids = await Promise.all(
      touched.map(({ row, scope, coverage }) => row?.id ?? scopes.add({ ...scope, coverage, stamp })),
    );
    // A record without its file is listed to fetch, and leaves the list once its entry changes.
    const written: Rows<StoredEntry<D>> = { rows: [], keys: [] };
    const listed: Rows<UnfilledRow> = { rows: [], keys: [] };
    const unlisted: PathKey[] = [];
    touched.forEach(({ scope, changed, unfilled: was }, i) => {
      for (const entry of changed.values()) {
        const key: PathKey = [ids[i], entry.path];
        written.rows.push(packEntry(entry, stamp));
        written.keys.push(key);
        if (isUnfilled(entry) && entry.kind === 'record') {
          const newest: UnfilledRow['newest'] = [scope.homeserver, cursorKey(entry.cursor)];
          listed.rows.push(
            entry.hash === undefined
              ? { cursor: entry.cursor, newest }
              : { cursor: entry.cursor, hash: entry.hash, newest },
          );
          listed.keys.push(key);
        } else if (was.has(entry.path)) unlisted.push(key);
      }
    });
    await Promise.all(
      touched.flatMap(({ row, coverage }) => (row === undefined ? [] : [scopes.put({ ...row, coverage, stamp })])),
    );
    await putSliced(paths, written);
    await putSliced(unfilled, listed);
    if (unlisted.length > 0) await unfilled.bulkDelete(unlisted);
    return touched.length > 0;
  }

  async function commit(batch: StoreBatch<D>): Promise<Committed<D>> {
    // Validate and copy before the transaction: a rejected batch never touches the database.
    const copy = structuredClone(batch);
    assertValidBatch(copy);

    // One transaction for the whole batch, so a throw or a crash leaves all of it or none.
    return db.transaction('rw', tables, async (): Promise<Committed<D>> => {
      const stateOfHomeserver = async (homeserver: string) =>
        homeserverStateOf((await homeserverStates.get(homeserver))?.state);
      const states = new Map<string, HomeserverState>();
      const readStates = await Promise.all((copy.readAt ?? []).map(({ homeserver }) => stateOfHomeserver(homeserver)));
      (copy.readAt ?? []).forEach(({ homeserver }, i) => states.set(homeserver, readStates[i]));
      const continues = copy.continues ?? [];
      const continuedRows = await scopeRows(continues.map(({ scope }) => scope));
      const continued = continues.map(({ at }, i) => continuesTop(at, continuedRows[i]?.coverage ?? []));
      const read = copy.readMembers;
      const members = read === undefined ? undefined : (await scopeMembers.get(read.seed))?.members;
      const current =
        readsCurrent(copy.readAt, (homeserver) => states.get(homeserver) ?? EMPTY_HOMESERVER_STATE) &&
        !continued.includes(false) &&
        membersCurrent(read, () => members ?? new Map());
      if (!current) return { stale: true, stamp: null, removed: [], written: [] };
      const stamp = Number((await meta.get(STAMP_KEY))?.value ?? '0') + 1;
      let stamped = false;
      const wrote: Wrote<D> = new Map();
      const dropped: ScopeKey[] = [];
      // Every scope's requests go out together: a drop or an eviction of many scopes costs a few round trips.
      for (const { homeserver, epoch } of copy.deleteHomeservers ?? []) {
        const rows = await scopes.where('homeserver').equals(homeserver).toArray();
        const ids = rows.map(({ id }) => id);
        dropped.push(...rows.map(scopeOf));
        await Promise.all(ids.flatMap((id) => [pathsOf(id).delete(), unfilledOf(id).delete()]));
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
      const evicting = [...cutoffs.values()];
      const evictedRows = await scopeRows(evicting.map(({ scope }) => scope));
      const evictions = await Promise.all(
        evicting.map(async ({ scope, cutoff }, i) => {
          const row = evictedRows[i];
          if (row === undefined) return false;
          const evicted = (await entriesOf(row.id)).filter((entry) => entry.cursor <= cutoff);
          const keys = evicted.map((entry): PathKey => [row.id, entry.path]);
          await Promise.all([paths.bulkDelete(keys), unfilled.bulkDelete(keys)]);
          const kept = evictCoverage(row.coverage, cutoff);
          if (evicted.length === 0 && sameCoverage(kept, row.coverage)) return false;
          noteWrite(
            wrote,
            scope,
            row.stamp,
            kept,
            evicted.map(({ path }): [string, undefined] => [path, undefined]),
          );
          if (kept.length === 0) {
            dropped.push(scopeOf(row));
            await scopes.delete(row.id);
          } else await scopes.put({ ...row, coverage: kept, stamp });
          return true;
        }),
      );
      if (evictions.includes(true)) stamped = true;
      if (await applyChanges(copy, stamp, wrote)) stamped = true;
      // A throw aborts the transaction: nothing of the batch lands.
      const whole = fullScopesOf(copy, full);
      const left = await scopeRows(whole);
      whole.forEach((scope, i) => assertFromStart(scope, left[i]?.coverage ?? []));
      for (const { scope, path, cursor } of copy.unfillable ?? []) {
        const row = await scopeRow(scope);
        if (row !== undefined && (await unfilled.get([row.id, path]))?.cursor === cursor) {
          await unfilled.delete([row.id, path]);
        }
      }
      if (stamped) await meta.put({ key: STAMP_KEY, value: String(stamp) });
      const resolved = copy.userHomeservers ?? [];
      const known = await userHomeservers.bulkGet(resolved.map(({ user }) => user));
      const kept = new Map<string, UserHomeserver>();
      resolved.forEach(({ user, value }, i) => {
        kept.set(user, newerResolution(kept.get(user) ?? known[i]?.value, value));
      });
      await userHomeservers.bulkPut([...kept].map(([user, value]) => ({ user, value })));
      for (const { homeserver, patch } of copy.homeserverStates ?? []) {
        await homeserverStates.put({ homeserver, state: patchedState(await stateOfHomeserver(homeserver), patch) });
      }
      await scopeMembers.bulkPut(
        (copy.scopeMembers ?? []).map(({ seed, members }) => ({ seed, members: new Map(members) })),
      );
      const visited = new Map<string, Visit>();
      for (const visit of copy.visits ?? []) {
        const key = visitKey(visit);
        visited.set(key, laterVisit(visited.get(key) ?? (await visits.get(key))?.visit, visit));
      }
      await visits.bulkPut([...visited].map(([key, visit]) => ({ key, visit })));
      for (const end of copy.endVisits ?? []) {
        const key = visitKey(end);
        if (ends((await visits.get(key))?.visit, end)) await visits.delete(key);
      }
      // A scope the batch's runs wrote again after it went is not removed.
      const again = await scopeRows(dropped);
      const removed = dropped.filter((_, i) => again[i] === undefined);
      const gone = new Set(removed.map(scopeId));
      const written = [...wrote.values()].flatMap(({ scope, from, coverage, entries }) =>
        gone.has(scopeId(scope)) ? [] : [{ scope, from, to: stamp, coverage, entries }],
      );
      return { stale: false, stamp: stamped ? stamp : null, removed, written };
    });
  }

  const readScope = (scope: ScopeKey) =>
    db.transaction('r', [scopes, paths], async () => stateOf(await scopeRow(scope)));

  // One transaction with every scope's reads in flight together, instead of a transaction per scope.
  const readScopes = (asked: readonly ScopeKey[]) =>
    db.transaction('r', [scopes, paths], async () => Promise.all((await scopeRows(asked)).map(stateOf)));

  // One transaction, so a run and the epoch given with it come from the same state; its reads all in flight at once.
  const exportScopes = (asked: readonly ScopeKey[], { runs }: { runs: boolean }) =>
    db.transaction('r', [scopes, paths, homeserverStates], async () => {
      const out = emptyExport<D>();
      const homeservers = [...new Set(asked.map(({ homeserver }) => homeserver))];
      const [states, rows] = await Promise.all([homeserverStates.bulkGet(homeservers), scopeRows(asked)]);
      homeservers.forEach((homeserver, i) => out.homeservers.set(homeserver, homeserverStateOf(states[i]?.state)));
      const read = await Promise.all(rows.map((row) => (runs && row !== undefined ? stampedOf(row.id) : null)));
      asked.forEach((scope, i) => {
        const row = rows[i];
        if (row === undefined) return;
        const id = scopeId(scope);
        out.coverage.set(id, row.coverage);
        out.stamps.set(id, row.stamp);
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
    readScope,
    readScopes,
    readCoverage: async (scope) => (await scopeRow(scope))?.coverage ?? [],
    exportRuns: async (scope) => runsOfScope(scope, await readScope(scope)),
    exportScopes,
    listScopes: async () => (await scopes.toArray()).map(scopeOf),
    readUnfilled: async (asked, from) => {
      const after = (from?.after ?? null) as unknown as PathKey | null;
      // One more than asked, to tell whether a page follows.
      const limit = (from?.limit ?? Number.POSITIVE_INFINITY) + 1;
      const { keys, rows, owners, epochs } = await db.transaction(
        'r',
        [unfilled, scopes, homeserverStates],
        async () => {
          const ranges: Array<[PathKey, PathKey]> =
            asked === undefined
              ? [
                  [
                    [-Infinity, ''],
                    [Infinity, ''],
                  ],
                ]
              : (await scopeRows(asked))
                  .flatMap((row) =>
                    row === undefined
                      ? []
                      : [
                          [
                            [row.id, ''],
                            [row.id, Dexie.maxKey as unknown as string],
                          ] as [PathKey, PathKey],
                        ],
                  )
                  .sort(([[a]], [[b]]) => a - b);
          const keys: PathKey[] = [];
          const rows: UnfilledRow[] = [];
          for (const [lower, upper] of ranges) {
            if (after !== null && cmp(upper, after) <= 0) continue;
            const from = after !== null && cmp(lower, after) < 0 ? after : lower;
            if (!(await readPages(unfilled, [from, upper], keys, rows, { afterLower: from === after, limit }))) break;
          }
          const ids = [...new Set(keys.map(([id]) => id))];
          const owners = new Map(
            (await scopes.bulkGet(ids)).flatMap((row) => (row === undefined ? [] : [[row.id, row]])),
          );
          const homeservers = [...new Set([...owners.values()].map(({ homeserver }) => homeserver))];
          const states = await homeserverStates.bulkGet(homeservers);
          const epochs = new Map(
            homeservers.map((homeserver, i) => [homeserver, homeserverStateOf(states[i]?.state).epoch]),
          );
          return { keys, rows, owners, epochs };
        },
      );
      const more = keys.length === limit;
      if (more) {
        keys.pop();
        rows.pop();
      }
      const items = await unfilledRecords(keys, rows, owners, epochs);
      return { items, next: more ? (keys[keys.length - 1] as unknown as UnfilledAfter) : null };
    },
    readUnfilledNewest: async (homeserver, below, limit) => {
      const { keys, rows, owners, epochs } = await db.transaction(
        'r',
        [unfilled, scopes, homeserverStates],
        async () => {
          const page = unfilled
            .where('newest')
            .between([homeserver, Dexie.minKey], [homeserver, below === null ? Dexie.maxKey : cursorKey(below)])
            .reverse()
            .limit(limit);
          const [keys, rows] = await Promise.all([page.primaryKeys(), page.toArray()]);
          const ids = [...new Set(keys.map(([id]) => id))];
          const owners = new Map(
            (await scopes.bulkGet(ids)).flatMap((row) => (row === undefined ? [] : [[row.id, row]])),
          );
          const { epoch } = homeserverStateOf((await homeserverStates.get(homeserver))?.state);
          return { keys, rows, owners, epochs: new Map([[homeserver, epoch]]) };
        },
      );
      return unfilledRecords(keys, rows, owners, epochs);
    },
    readUserHomeserver: async (user) => (await userHomeservers.get(user))?.value ?? null,
    readUserHomeservers: async (users) => {
      // A page of keys a request: every member's resolution is read at each rebuild.
      const asked = [...users];
      const out = new Map<string, UserHomeserver>();
      for (let i = 0; i < asked.length; i += KEY_PAGE) {
        for (const row of await userHomeservers.bulkGet(asked.slice(i, i + KEY_PAGE))) {
          if (row !== undefined) out.set(row.user, row.value);
        }
      }
      return out;
    },
    readHomeserverState: async (homeserver) => homeserverStateOf((await homeserverStates.get(homeserver))?.state),
    readScopeMembers: async (seed) => (await scopeMembers.get(seed))?.members ?? new Map<string, number>(),
    readVisits: async () => (await visits.toArray()).map(({ visit }) => visit),
    readMeta: async (key) => (await meta.get(key))?.value ?? null,
    writeMeta: async (key, value) => {
      await meta.put({ key, value });
    },
    close: () => db.close(),
    destroy: () => db.delete(),
  };
}
