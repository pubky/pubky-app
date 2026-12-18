import { liveQuery } from 'dexie';
import { isEqual } from 'lodash-es';
import { Logger } from '@/libs/logger/logger';

interface SharedQuery {
  /** `undefined` until the first read is delivered. */
  value: unknown;
  /** A read's result while it waits for the rest of its batch. */
  next: unknown;
  /** The batch of the read in flight or waiting, `null` when there is none. */
  batch: Batch | null;
  readers: Set<() => void>;
  /** Called with the value of the next delivery of the key's batch, changed or not. */
  settling: Set<(value: unknown) => void>;
  stop: () => void;
}

/** Reads that started together: one write reruns every read it touches at once, a feed mounts its cards at once. */
interface Batch {
  /** A read starting within two timer turns of the batch's first read joins it. */
  open: boolean;
  reading: Set<SharedQuery>;
  read: Set<SharedQuery>;
  /** Batches a read left from inside its querier, delivered as this one closes. */
  left: Set<Batch>;
}

/**
 * One Dexie live query per key for the whole page: Dexie checks every write against each live query, and a feed card
 * reads the same post from a dozen components.
 */
const queries = new Map<string, SharedQuery>();

let joining: Batch | null = null;

function settle(query: SharedQuery) {
  const waiting = [...query.settling];
  query.settling.clear();
  for (const resolve of waiting) resolve(query.value);
}

// Each read resolves in a task of its own: delivered as they come, the page would render once per card.
function deliver(batch: Batch) {
  if (batch.open || batch.reading.size > 0) return;
  const delivered = [...batch.read];
  const changed = delivered.filter((query) => !isEqual(query.value, query.next));
  for (const query of delivered) query.batch = null;
  batch.read.clear();
  for (const query of changed) query.value = query.next;
  for (const query of delivered) settle(query);
  for (const query of changed) for (const notify of query.readers) notify();
}

function leave(query: SharedQuery) {
  const batch = query.batch;
  if (batch === null) return;
  query.batch = null;
  batch.reading.delete(query);
  batch.read.delete(query);
  deliver(batch);
}

function opening(): Batch {
  if (joining === null) {
    const opened: Batch = { open: true, reading: new Set(), read: new Set(), left: new Set() };
    joining = opened;
    const close = () => {
      if (joining === opened) joining = null;
      opened.open = false;
      for (const batch of opened.left) deliver(batch);
      deliver(opened);
    };
    // Dexie starts the first of a write's reruns at once and the rest a timer later, behind this one.
    setTimeout(() => setTimeout(close, 0), 0);
  }
  return joining;
}

/**
 * Takes a read out of its batch from inside its querier, which delivers nothing there: what a delivery renders would
 * run in the live query's context, where every write fails. The batch it left is delivered as the joining one closes.
 */
function leaveFromQuerier(query: SharedQuery) {
  const left = query.batch;
  if (left === null) return;
  query.batch = null;
  left.reading.delete(query);
  left.read.delete(query);
  const batch = opening();
  if (left !== batch) batch.left.add(left);
}

function startRead(query: SharedQuery): Batch {
  leaveFromQuerier(query);
  const batch = opening();
  query.batch = batch;
  batch.reading.add(query);
  return batch;
}

function arrived(query: SharedQuery, value: unknown) {
  const batch = query.batch;
  if (batch === null) return;
  query.next = value;
  batch.reading.delete(query);
  batch.read.add(query);
  deliver(batch);
}

/** Starts the key's live query on its first reader; stopped a task after its last reader leaves. */
export function joinSharedRead(key: string, read: () => Promise<unknown>, reader: () => void): () => void {
  let query = queries.get(key);
  if (query === undefined) {
    const started: SharedQuery = {
      value: undefined,
      next: undefined,
      batch: null,
      readers: new Set(),
      settling: new Set(),
      stop: () => undefined,
    };
    queries.set(key, started);
    const subscription = liveQuery(async () => {
      const batch = startRead(started);
      try {
        return await read();
      } catch (error) {
        // A failed read never arrives; one Dexie dropped for a newer read already moved to the newer one's batch.
        if (started.batch === batch) leaveFromQuerier(started);
        throw error;
      }
    }).subscribe({
      next: (value) => arrived(started, value),
      error: (error: unknown) => Logger.error('[useSharedLiveQuery] live query failed', { error }),
    });
    started.stop = () => {
      subscription.unsubscribe();
      leave(started);
      settle(started);
    };
    query = started;
  }
  const joined = query;
  joined.readers.add(reader);
  return () => {
    joined.readers.delete(reader);
    if (joined.readers.size > 0) return;
    // A task later: a page change unmounts the old tree before the new one subscribes, and the new one reading the
    // same key would otherwise start from nothing and render a skeleton for a row the old tree already showed.
    setTimeout(() => {
      if (joined.readers.size > 0) return;
      joined.stop();
      if (queries.get(key) === joined) queries.delete(key);
    }, 0);
  };
}

/** The key's delivered value, `undefined` before its first delivery or without a reader. */
export function sharedReadValue(key: string): unknown {
  return queries.get(key)?.value;
}

/**
 * The key's value once no read of it is in flight: the delivered value holds back a write's rerun until its whole batch
 * arrives, so a reader that acts on what the key misses waits for this. `undefined` without a reader.
 */
export function settledSharedRead(key: string): Promise<unknown> {
  const query = queries.get(key);
  if (query === undefined || (query.batch === null && query.value !== undefined)) return Promise.resolve(query?.value);
  return new Promise((resolve) => query.settling.add(resolve));
}
