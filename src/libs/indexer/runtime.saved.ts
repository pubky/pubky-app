import type { Schedule } from './concurrency';
import type { Crawler, StoreChange } from './crawler.types';
import type { Domain, GroupHistory } from './domain.types';
import { asError, IndexFileLockLostError } from './indexer.errors';
import type { IndexEvent } from './runtime.log';
import { INDEX_FILE_TIMEOUT_MS, type RuntimeOptions, type SavedIndexStatus } from './runtime.types';
import { createSavedIndex, type LoadOutcome, type SavedIndex, type SavedLeaf } from './savedIndex';
import { writerIdOf } from './savedIndex.layout';
import type { IndexStore } from './store.types';
import type { IndexFiles } from './transport.types';

/** A fold deletes another device's delta it folded once that device has not written it for this long. */
const WRITER_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000;
/** Largest the saved index folder aims for, sealed: packs past their share lose data first, then windowed history. */
const FILE_BUDGET_BYTES = 200 * 1024 * 1024;
/**
 * The folder's budget without content: pointers of a 2-hop network measured 3 to 4.5 MB compressed (Nov 2026), and a
 * fold briefly holds old and new packs, inside a homeserver quota of 20 MB that also holds the user's own data.
 */
const POINTERS_BUDGET_BYTES = 8 * 1024 * 1024;

const failed = (error: unknown): IndexEvent => ({
  kind: 'saved.failed',
  error: asError(error).message,
  lockLost: error instanceof IndexFileLockLostError,
});

/** The meta key of when this device last saved the seed's index, in any tab or session. */
const savedAtKey = (seed: string) => `savedAt:${seed}`;

/** Whether a stage's commit dropped scopes, as a restore its marks found does. */
const dropsScopes = (outcome: LoadOutcome): boolean => (outcome.change.forgotten?.length ?? 0) > 0;

const NO_FILES: Omit<SavedIndexStatus, 'knownBytes' | 'loading'> = Object.freeze({
  appliedFiles: 0,
  refusedFiles: 0,
  pendingFiles: 0,
  lastSavedAt: null,
  error: null,
});

/** The files, each read or write noting the size of what the path holds now, a delete or a 404 forgetting it. */
function measured(files: IndexFiles, sizes: Map<string, number>): IndexFiles {
  return {
    ...files,
    list: (prefix) => files.list(prefix),
    async read(path) {
      const bytes = await files.read(path);
      if (bytes === null) sizes.delete(path);
      else sizes.set(path, bytes.byteLength);
      return bytes;
    },
    async write(path, bytes, lock) {
      await files.write(path, bytes, lock);
      sizes.set(path, bytes.byteLength);
    },
    async delete(path, lock) {
      await files.delete(path, lock);
      sizes.delete(path);
    },
  };
}

/** What a load, or a delta or pack load, found, for the runtime's state; `writtenAt` of the newest file applied. */
export interface FilesFound {
  changed: boolean;
  dropped: boolean;
  again: boolean;
  writtenAt: number | null;
}

const NOTHING_FOUND: FilesFound = Object.freeze({ changed: false, dropped: false, again: false, writtenAt: null });

interface SavedIndexDriverParams<D> {
  store: IndexStore<D>;
  domain: Domain<D>;
  crawler: Crawler;
  indexFiles: IndexFiles;
  now: () => number;
  schedule: Schedule;
  hops: number;
  windowDays: number;
  options: Pick<RuntimeOptions, 'savedIndex' | 'saveMinIntervalMs' | 'savedContent' | 'sealer'>;
  /** Each change the files make, as it lands: a load's, a pack's, a fold's take-in; whether it left files to fetch. */
  announce: (change: StoreChange, filesLeft: boolean) => void;
  /** `ApplierParams.membersFromHot`. */
  membersFromHot?: () => boolean;
  /** Tells what was announced, settled once the runtime's listeners took it in. */
  heard: () => Promise<void>;
  log: (event: IndexEvent) => void;
  /** The deltas or the packs a load left landed, or failed. */
  onFiles: (found: FilesFound) => void;
  /** A save settled, or the status learned when this device last saved. */
  onSaved: () => void;
  /** `SavedIndexParams.onLeaves`. */
  onLeaves?: (leaves: readonly SavedLeaf[]) => void;
}

/**
 * The runtime's side of the saved index: one per runtime, reset by each run for its seed, which every load and save of
 * the run is for. A stop aborts the run's controller, which aborts every file call and check of its saved index; what
 * a run's calls settle with after another run began is dropped, so an old account's load or save never writes the new
 * one's state.
 */
export function createSavedIndexDriver<D>(params: SavedIndexDriverParams<D>) {
  const { store, domain, crawler, now, schedule, options } = params;
  let run = new AbortController();
  let seed: string | null = null;
  let index: Promise<SavedIndex | null> | null = null;
  /** The run's saved index once a load made it. */
  let made: SavedIndex | null = null;
  let status = NO_FILES;
  /** The size of each file of the folder this run read or wrote. */
  let sizes = new Map<string, number>();
  /** Whether this tab committed anything since its last save. */
  let dirty = false;
  let lastSaveAt: number | null = null;
  let loading: Promise<unknown> | null = null;
  let later: Promise<void> | null = null;
  let saving: Promise<void> | null = null;

  /** The run's saved index; `null` in visitor mode or on a store without a writer id. */
  function indexOf(): Promise<SavedIndex | null> {
    const { signal } = run;
    const owner = seed;
    if (owner === null) return Promise.resolve(null);
    index ??= writerIdOf(store).then((writer) =>
      writer === null
        ? null
        : createSavedIndex({
            // Requests to the user's homeserver like any other: queued with the crawl's, paced after a 429.
            files: measured(crawler.indexFilesOf(owner, params.indexFiles, INDEX_FILE_TIMEOUT_MS, signal), sizes),
            store,
            domain,
            seed: owner,
            writer,
            now,
            schedule,
            hops: params.hops,
            windowDays: params.windowDays,
            budget: options.savedContent ? FILE_BUDGET_BYTES : POINTERS_BUDGET_BYTES,
            content: options.savedContent,
            expiryMs: WRITER_EXPIRY_MS,
            sealer: options.sealer,
            verifyMark: (homeserver, mark) => crawler.verifyMark(homeserver, mark, signal),
            onChange: params.announce,
            membersFromHot: params.membersFromHot,
            onLeaves: params.onLeaves,
          }),
    );
    return index;
  }

  /**
   * One stage of what a load left, the deltas or the packs, reported as it lands. Never rejects: a failure goes to the
   * status, and the folder is read again after the next scope sync.
   */
  async function loadLater(stage: () => Promise<LoadOutcome>, mine: AbortController): Promise<void> {
    let found: FilesFound;
    try {
      const outcome = await stage();
      if (run !== mine) return;
      if (outcome.applied + outcome.refused + outcome.pending > 0) {
        params.log({
          kind: 'saved.loaded',
          applied: outcome.applied,
          refused: outcome.refused,
          pending: outcome.pending,
        });
      }
      status = {
        ...status,
        appliedFiles: status.appliedFiles + outcome.applied,
        refusedFiles: status.refusedFiles + outcome.refused,
        pendingFiles: status.pendingFiles + outcome.pending,
      };
      const changed = outcome.change.scopes.length > 0 || outcome.change.seeds.length > 0;
      if (changed) dirty = true;
      found = { changed, dropped: dropsScopes(outcome), again: outcome.pending > 0, writtenAt: outcome.writtenAt };
    } catch (error) {
      if (run !== mine) return;
      params.log(failed(error));
      status = { ...status, error: asError(error) };
      found = { ...NOTHING_FOUND, again: true };
    }
    params.onFiles(found);
  }

  /**
   * Reads `hot`, then applies the deltas and then the packs beside the crawls, each reported as it lands, once the
   * listeners took in what `hot` changed: a first screen reads the store behind none of their commits. Never rejects:
   * a failure goes to the status. `null` when another run began meanwhile.
   */
  async function readFiles(onRead: () => void): Promise<FilesFound | null> {
    const mine = run;
    try {
      const saved = await indexOf();
      if (saved === null) return run === mine ? NOTHING_FOUND : null;
      if (run !== mine) return null;
      made = saved;
      const outcome = await saved.load(onRead);
      if (run !== mine) return null;
      params.log({
        kind: 'saved.loaded',
        applied: outcome.applied,
        refused: outcome.refused,
        pending: outcome.pending,
      });
      status = {
        ...status,
        appliedFiles: outcome.applied,
        refusedFiles: outcome.refused,
        pendingFiles: outcome.pending,
        error: null,
      };
      const changed = outcome.change.scopes.length > 0 || outcome.change.seeds.length > 0;
      if (changed) dirty = true;
      const rest: Promise<void> = params
        .heard()
        .then(() => (run === mine ? loadLater(() => saved.loadDeltas(), mine) : undefined))
        .then(() => (run === mine ? loadLater(() => saved.loadPacks(), mine) : undefined))
        .finally(() => {
          if (later === rest) later = null;
        });
      later = rest;
      return { changed, dropped: dropsScopes(outcome), again: outcome.pending > 0, writtenAt: outcome.writtenAt };
    } catch (error) {
      if (run !== mine) return null;
      params.log(failed(error));
      status = { ...status, error: asError(error) };
      return { ...NOTHING_FOUND, again: true };
    }
  }

  return {
    /** Starts a run for `owner`, `null` in visitor mode: forgets the previous run's saved index, status and saves. */
    reset(controller: AbortController, owner: string | null): void {
      run = controller;
      seed = owner;
      index = null;
      made = null;
      status = NO_FILES;
      sizes = new Map();
      dirty = false;
      lastSaveAt = null;
      loading = null;
      if (!options.savedIndex || owner === null) return;
      // Best effort: the time stays unknown on a store without meta, or one that cannot read it.
      void store
        .readMeta?.(savedAtKey(owner))
        .then((value) => {
          if (run !== controller || value === null || !/^\d+$/.test(value)) return;
          const at = Number(value);
          if (status.lastSavedAt !== null && status.lastSavedAt >= at) return;
          status = { ...status, lastSavedAt: at };
          params.onSaved();
        })
        .catch(() => undefined);
    },
    /** When the device last saved as the tab that read before this one knew it: the later of it and this tab's. */
    adoptSavedAt(at: number | null): void {
      if (at === null || (status.lastSavedAt !== null && status.lastSavedAt >= at)) return;
      status = { ...status, lastSavedAt: at };
    },
    status: (): SavedIndexStatus => ({
      ...status,
      knownBytes: [...sizes.values()].reduce((sum, n) => sum + n, 0),
      loading: loading !== null,
    }),
    /** While a pack the last load found due holds runs of the user's groups of `history`, the wait until it settled. */
    pendingFor: (user: string, history: GroupHistory): Promise<void> | null => made?.pendingFor(user, history) ?? null,
    /** This tab committed something since its last save. */
    touch(): void {
      dirty = true;
    },
    /** Reads the folder; `onRead` hears that the read of `hot` answered, before it is applied. */
    load(onRead: () => void = () => undefined): Promise<FilesFound | null> {
      const read = readFiles(onRead);
      loading = read;
      void read.finally(() => {
        if (loading === read) loading = null;
      });
      return read;
    },
    /**
     * Writes this tab's changes after `after` settles, when anything changed since the last save and, unless `force`,
     * the last save is old enough. Only right after a scope sync, whose members are whole, may it fold. Never rejects,
     * and never waits for a save already running.
     */
    save(force: boolean, after: Promise<void> | null = null, mayFold = false): void {
      const mine = run;
      if (!options.savedIndex || seed === null || saving !== null) return;
      if (!force && lastSaveAt !== null && now() - lastSaveAt < options.saveMinIntervalMs) return;
      const owner = seed;
      saving = (after ?? Promise.resolve())
        // After the files landing, so a delta never carries what they hold; the saved index runs one at a time anyway.
        .then(() => loading)
        .then(() => later)
        .then(async () => {
          if (!dirty || run !== mine) return;
          dirty = false;
          try {
            const outcome = await (await indexOf())?.flush(mayFold);
            if (run !== mine) return;
            if (outcome !== undefined && outcome !== 'unchanged') {
              params.log({ kind: 'saved.written', folded: outcome === 'folded' });
            }
            const at = now();
            lastSaveAt = at;
            // Without a writer id nothing was saved: the device's time stays the one it last saved at.
            if (outcome === undefined) return;
            status = { ...status, lastSavedAt: at, error: null };
            void store.writeMeta?.(savedAtKey(owner), String(at)).catch(() => undefined);
          } catch (error) {
            if (run !== mine) return;
            dirty = true;
            params.log(failed(error));
            status = { ...status, error: asError(error) };
          }
        })
        .then(() => {
          saving = null;
          params.onSaved();
        });
    },
    /** The delta and pack loads and the save running, settled once all are; `null` when none runs. */
    busy(): Promise<void> | null {
      const work = [later, saving].filter((running): running is Promise<void> => running !== null);
      return work.length === 0 ? null : Promise.all(work).then(() => undefined);
    },
  };
}
