import { compareCursors } from './cursor';
import type { Domain } from './domain.types';
import type { Cursor, Entry, Run } from './indexer.types';
import { decodeIndexFile, encodeIndexFile, type IndexFileModel, isWriterId } from './indexFile';
import { evictBelow } from './merge';
import type { IndexSealer } from './runtime.types';
import type { KnownScopes } from './savedIndex.known';
import { scopeId } from './store.helpers';
import type { IndexStore } from './store.types';
import type { IndexFiles } from './transport.types';

// The saved index folder: its layout, the state a writer keeps of it, the budget its files are trimmed to and the lane
// that runs a store's saved index work one at a time. Under `6/<group tag>/`, the file format's version:
//   hot          shared: the members and their homeservers, the directory of packs, the graph of hops 0 and 1 and their
//                activity back to a cut; the whole index while that fits in `hotMaxBytes`
//   p/<S>/<b>    shared: every run of the members whose key hashes to bucket `b` of `S`
//   d/<writer>   one rolling delta per device, written only by it: what it synced since its changes were last folded
// A shared file changes only by a fold: lock it, read it, merge it into the local store, write the store's runs back
// under the lock, unlock. Every file is a set of valid runs, so any set of files a reader finds merges into a truthful
// index; a lock keeps work from being lost, never truth.

/** A folder of another format version is never read, written or deleted: an older build's tab may still use it. */
const VERSION_DIR = '6/';
const WRITER_KEY = 'savedIndex.writer';
/** The meta key of what this writer knows of the seed's folder, of this format version: another's is not this one. */
export const stateKey = (seed: string) => `savedIndex.state.2:${VERSION_DIR}${seed}`;

/** FNV-1a over the UTF-8 bytes. */
function fnv1a32(text: string): number {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return hash;
}

/** The pack of `author` among `shards`. A power of two, so doubling splits bucket `b` into `b` and `b + shards`. */
export const bucketOf = (author: string, shards: number): number => fnv1a32(author) % shards;

/**
 * The folder of a domain's groups: a deploy that reads other paths, such as the older social tree, keeps its own,
 * since a shared file cannot hold runs of two group sets.
 */
export async function folderOf(groups: readonly string[]): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode([...groups].sort().join(',')));
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${VERSION_DIR}g${hex.slice(0, 5)}/`;
}

export const hotPath = (folder: string) => `${folder}hot`;
export const deltaPath = (folder: string, writer: string) => `${folder}d/${writer}`;
export const packPath = (folder: string, shards: number, bucket: number) => `${folder}p/${shards}/${bucket}`;

const randomPart = () => Math.random().toString(36).slice(2, 12);

/**
 * This local store's writer id, made once and kept in the store, `null` when the store keeps no meta values: then
 * there is no saved index.
 */
export async function writerIdOf<D>(store: IndexStore<D>): Promise<string | null> {
  if (store.readMeta === undefined || store.writeMeta === undefined) return null;
  const known = await store.readMeta(WRITER_KEY);
  if (known !== null && isWriterId(known)) return known;
  const made = `${randomPart()}${randomPart()}`;
  const writer = made.length > 0 ? made : '0';
  await store.writeMeta(WRITER_KEY, writer);
  return writer;
}

/** The entry with its data dropped: a record keeps its path, cursor and hash. */
export const withoutData = <D>(entry: Entry<D>): Entry<D> => {
  if (entry.kind === 'tombstone' || entry.data === undefined) return entry;
  return entry.hash === undefined
    ? { kind: 'record', path: entry.path, cursor: entry.cursor }
    : { kind: 'record', path: entry.path, cursor: entry.cursor, hash: entry.hash };
};

/** The runs grouped by scope, only those `picked` picks. */
function byScopeOf<D>(runs: readonly Run<D>[], picked: (run: Run<D>) => boolean): Map<string, Run<D>[]> {
  const byScope = new Map<string, Run<D>[]>();
  for (const run of runs) {
    if (!picked(run)) continue;
    const id = scopeId(run);
    byScope.set(id, [...(byScope.get(id) ?? []), run]);
  }
  return byScope;
}

/**
 * Drops the data of the older half of the records with data of every scope `picked` picks, keeping the records.
 * `null` when none of them has data left.
 */
function halveData<D>(runs: readonly Run<D>[], picked: (run: Run<D>) => boolean): Run<D>[] | null {
  const cutoffs = new Map<string, Cursor>();
  for (const [id, scopeRuns] of byScopeOf(runs, picked)) {
    const cursors = scopeRuns
      .flatMap((run) =>
        run.entries.flatMap((entry) => (entry.kind === 'record' && entry.data !== undefined ? [entry.cursor] : [])),
      )
      .sort(compareCursors);
    if (cursors.length > 0) cutoffs.set(id, cursors[Math.ceil(cursors.length / 2) - 1]);
  }
  if (cutoffs.size === 0) return null;
  return runs.map((run) => {
    const cutoff = cutoffs.get(scopeId(run));
    if (cutoff === undefined) return run;
    return { ...run, entries: run.entries.map((entry) => (entry.cursor <= cutoff ? withoutData(entry) : entry)) };
  });
}

/**
 * Halves the history of every scope `trimmed` picks: evicts the older half of its entries, or the whole scope once
 * it has none. `null` when it picks no scope.
 */
function halve<D>(runs: readonly Run<D>[], trimmed: (run: Run<D>) => boolean): Run<D>[] | null {
  const byScope = byScopeOf(runs, trimmed);
  if (byScope.size === 0) return null;
  const halved = new Map<string, Run<D>[]>();
  for (const [id, scopeRuns] of byScope) {
    const cursors = scopeRuns.flatMap((run) => run.entries.map((entry) => entry.cursor)).sort(compareCursors);
    const top = scopeRuns.reduce((head, run) => (run.head > head ? run.head : head), scopeRuns[0].head);
    const cutoff = cursors.length === 0 ? top : cursors[Math.ceil(cursors.length / 2) - 1];
    halved.set(id, evictBelow(scopeRuns, cutoff));
  }
  const out: Run<D>[] = [];
  const placed = new Set<string>();
  for (const run of runs) {
    const id = scopeId(run);
    const replacement = halved.get(id);
    if (replacement === undefined) out.push(run);
    else if (!placed.has(id)) {
      placed.add(id);
      out.push(...replacement);
    }
  }
  return out;
}

/**
 * The file's bytes, within `budget` when trimming can get there. Data goes first, then windowed history, each oldest
 * first and farthest hop first, the seed's last: a hop's scopes lose the data of their older half of records until
 * none has data, and once no hop has any, a hop's windowed scopes are halved until they are empty. The full groups'
 * pointers, follows and profiles, are never trimmed, so a file over budget with only those left is written as it is.
 * This trims what is written, never the local store.
 */
export async function fitToBudget<D>(
  model: IndexFileModel<D>,
  budget: number,
  windowGroups: ReadonlySet<string>,
): Promise<{ bytes: Uint8Array; runs: readonly Run<D>[] }> {
  let bytes = await encodeIndexFile(model);
  if (bytes.length <= budget) return { bytes, runs: model.runs };
  const hopOf = new Map(model.members.map(({ user, hop }): [string, number] => [user, hop]));
  const hops = [...new Set(hopOf.values())].sort((a, b) => b - a);
  let runs = model.runs;
  const steps: Array<(from: readonly Run<D>[]) => Run<D>[] | null> = [
    ...hops.map((hop) => (from: readonly Run<D>[]) => halveData(from, (run) => hopOf.get(run.author) === hop)),
    ...hops.map(
      (hop) => (from: readonly Run<D>[]) =>
        halve(from, (run) => hopOf.get(run.author) === hop && windowGroups.has(run.group)),
    ),
  ];
  for (const step of steps) {
    for (let next = step(runs); next !== null; next = step(runs)) {
      runs = next;
      bytes = await encodeIndexFile({ ...model, runs });
      if (bytes.length <= budget) return { bytes, runs };
    }
  }
  return { bytes, runs };
}

/** What this writer keeps in its store about the folder, in one meta value so it changes atomically. */
export interface SavedState {
  /** Generation of the last delta this writer wrote. */
  gen: number;
  /** Generation of this writer's delta folded when it last rebased. */
  baseGen: number;
  /** When the oldest change still waiting for a fold went into the delta (ms). */
  since: number | null;
  /** Per scope, what the shared files hold as far as this writer knows: its delta carries the rest. */
  base: KnownScopes;
  /** Per scope, what the delta of generation `gen` carries with the base, the base once `hot` records it folded. */
  sent: KnownScopes;
  /** Per pack, the `writtenAt` of the version applied here. */
  packs: Record<string, number>;
}

const EMPTY_STATE: SavedState = Object.freeze({
  gen: 0,
  baseGen: 0,
  since: null,
  base: {},
  sent: {},
  packs: {},
});

export function parseState(value: string | null): SavedState {
  if (value === null) return EMPTY_STATE;
  try {
    const parsed = JSON.parse(value) as Partial<SavedState>;
    return { ...EMPTY_STATE, ...parsed };
  } catch {
    // Unreadable: the next delta starts from nothing, which is larger but still true.
    return EMPTY_STATE;
  }
}

/** Per store, the tail of the saved index work that reads and writes what its writer knows of the folder. */
const lanes = new WeakMap<object, Promise<unknown>>();

/**
 * Runs `work` once every earlier work of the store's lane settled. A load, a pack load and a save each read the state
 * a store keeps of the folder and write it back: one at a time, none writes back over what another wrote meanwhile,
 * whichever saved index of the store, in this tab, runs them.
 */
export function inLane<T>(store: object, work: () => Promise<T>): Promise<T> {
  const run = (lanes.get(store) ?? Promise.resolve()).then(work, work);
  lanes.set(
    store,
    run.catch(() => undefined),
  );
  return run;
}

/** How long a delete holds the lock on `hot`: it lists and deletes a folder, a few calls. */
const DELETE_LOCK_SECONDS = 30;

/**
 * Deletes the domain's saved index folder of this format version, under the lock on `hot` so no fold writes `hot`
 * meanwhile, `hot` last, and forgets what this store knew of its files, so a later save writes everything again. Throws
 * `IndexFileLockedError` while another device folds. Any subset of the files is still a truthful index, so a delete cut
 * short leaves one. Another device that keeps a saved copy writes its delta again at its next save.
 */
export async function deleteSavedIndex<D>(params: {
  files: IndexFiles;
  store: IndexStore<D>;
  domain: Domain<D>;
  seed: string;
}): Promise<number> {
  const { files, store, domain, seed } = params;
  // In the store's lane, so no save or load of this store writes back what it knew of the files meanwhile.
  return inLane(store, () => deleteFolder(files, store, domain, seed));
}

/**
 * Who keeps the folder, read from its `hot` without loading the index: the writer that last folded it, then the
 * writers whose deltas it records folded. A Nook is among them from its first fold, which names no delta of its own
 * until it wrote one. `[]` when the folder holds no `hot`, or one that does not open or is not `seed`'s. A read that
 * fails rejects.
 */
export async function savedIndexWriters<D>(params: {
  files: IndexFiles;
  domain: Domain<D>;
  seed: string;
  sealer?: IndexSealer;
}): Promise<string[]> {
  const { files, domain, seed, sealer } = params;
  const path = hotPath(await folderOf(domain.groups.map(({ id }) => id)));
  const bytes = await files.read(path);
  if (bytes === null) return [];
  try {
    const model = await decodeIndexFile(sealer === undefined ? bytes : await sealer.open(bytes, path));
    if (model.seed !== seed || model.part.kind !== 'hot') return [];
    return [...new Set([model.writer, ...model.part.folded.map(({ writer }) => writer)])];
  } catch {
    return [];
  }
}

async function deleteFolder<D>(files: IndexFiles, store: IndexStore<D>, domain: Domain<D>, seed: string) {
  const folder = await folderOf(domain.groups.map(({ id }) => id));
  const hot = hotPath(folder);
  const lock = await files.lock(hot, DELETE_LOCK_SECONDS);
  try {
    const paths = (await files.list(folder)).filter((path) => path !== hot);
    for (const path of paths) await files.delete(path);
    await files.delete(hot, lock);
    // Generations only grow, so a delta written later is never taken for one a fold already took.
    const { gen, baseGen } = parseState((await store.readMeta?.(stateKey(seed))) ?? null);
    await store.writeMeta?.(stateKey(seed), JSON.stringify({ ...EMPTY_STATE, gen, baseGen }));
    return paths.length + 1;
  } finally {
    await files.unlock(lock);
  }
}
