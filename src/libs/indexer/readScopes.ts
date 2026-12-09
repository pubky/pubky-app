import { yieldIfSpent } from './concurrency';
import type { Cursor, Entry, MergedRuns, RecordEntry } from './indexer.types';
import type { IndexStore, ScopeKey, ScopeWrite } from './store.types';

/** Each scope as `readScope` reads it, in one bulk read when the store has one. */
export async function readScopesOf<D>(store: IndexStore<D>, scopes: readonly ScopeKey[]): Promise<MergedRuns<D>[]> {
  if (store.readScopes !== undefined) return store.readScopes(scopes);
  const read: MergedRuns<D>[] = [];
  for (const scope of scopes) {
    read.push(await store.readScope(scope));
    // A store that answers within the task, as one in memory does, would read them all in one.
    await yieldIfSpent();
  }
  return read;
}

const tailOf = ({ trusted }: Pick<MergedRuns<unknown>, 'trusted'>) => trusted?.tail ?? null;

/** Whether two reads of a path's entry serve the same: one event, with or without its file. */
function sameEntry<D>(a: Entry<D> | undefined, b: Entry<D>): boolean {
  if (a === undefined || a.cursor !== b.cursor || a.kind !== b.kind) return false;
  return a.kind !== 'record' || b.kind !== 'record' || (a.data === undefined) === (b.data === undefined);
}

const isLive = <D>(entry: Entry<D> | undefined, tail: Cursor | null): entry is RecordEntry<D> =>
  entry?.kind === 'record' && tail !== null && entry.cursor > tail;

/** Whether the entry lies in the scope's trusted range, as `live` and a tombstone's proof read it. */
const inTrusted = <D>(entry: Entry<D> | undefined, tail: Cursor | null) =>
  entry !== undefined && tail !== null && entry.cursor > tail;

/** A scope read again from writes: the scope after them, and every path whose entry, or whether it is trusted, changed. */
interface FollowedScope<D> {
  merged: MergedRuns<D>;
  changed: ReadonlySet<string>;
}

/**
 * The scope `known` held after `writes`, one after another from its stamp (`ScopeWrite`): an unchanged entry keeps its
 * object, and `known` itself comes back when neither an entry nor the trusted tail changed, as a head moved by a read
 * that found nothing.
 * Equals `scopeState` of every entry after the writes, the order of paths aside. A trusted tail that moved costs a
 * pass over the entries, comparing cursors only.
 */
export function followWrites<D>(known: MergedRuns<D>, writes: readonly ScopeWrite<D>[]): FollowedScope<D> {
  const coverage = writes.length === 0 ? known.coverage : writes[writes.length - 1].coverage;
  const trusted = coverage.length === 0 ? null : { ...coverage[coverage.length - 1] };
  const before = tailOf(known);
  const after = trusted?.tail ?? null;
  const written = new Map<string, Entry<D> | undefined>();
  for (const write of writes) for (const [path, entry] of write.entries) written.set(path, entry);
  const changed = new Set<string>();
  const entries = new Map(known.entries);
  for (const [path, entry] of written) {
    const stored = entries.get(path);
    if (entry === undefined) {
      if (stored === undefined) continue;
      entries.delete(path);
    } else if (sameEntry(stored, entry)) continue;
    else entries.set(path, entry);
    changed.add(path);
  }
  const moved = before !== after;
  if (moved) {
    for (const [path, entry] of entries) if (inTrusted(entry, before) !== inTrusted(entry, after)) changed.add(path);
  }
  if (changed.size === 0) {
    return moved ? { merged: { ...known, coverage, trusted }, changed } : { merged: known, changed };
  }
  const live = new Map(known.live);
  for (const path of changed) {
    const entry = entries.get(path);
    if (isLive(entry, after)) live.set(path, entry);
    else live.delete(path);
  }
  return { merged: { entries, live, coverage, trusted }, changed };
}
