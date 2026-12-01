import type { Cursor, Entry } from './indexer.types';
import type { ScopeKey } from './store.types';

// What a storage limit keeps. The store holds only what is served, and a windowed scope may lose the bottom of its
// coverage and stay truthful: what is left is still every event above the new tail. So over the limit, what goes is
// the bottom of members' windowed scopes, never a full group (who follows whom, profiles), nor what a visit holds,
// which ends by its own limit. History below the window goes first, the farthest hop first; then the window itself
// shortens to a start every windowed scope is cut at, which the crawl then reads down to and no further, so it never
// reads again what the limit removed.

const HOUR_MS = 60 * 60 * 1000;
/** Over the limit, a sweep removes down to this share of it, so the next new posts do not put it over at once. */
export const RETENTION_TARGET = 0.9;
/** Under this share of the limit, a window the limit shortened grows back towards what the room left allows. */
export const RETENTION_RELAX = 0.8;

/** Entries are never mutated once stored, so an entry's size is measured once. */
const sizes = new WeakMap<Entry<unknown>, number>();

/**
 * An estimate of what an entry takes in the store: the characters of its path, cursor, hash and JSON data. Indexes,
 * coverage and the store's own overhead are left out; the bytes of files are never stored.
 */
export function entryBytes(entry: Entry<unknown>): number {
  const known = sizes.get(entry);
  if (known !== undefined) return known;
  let size = entry.path.length + entry.cursor.toString().length;
  if (entry.kind === 'record') {
    size += entry.hash?.length ?? 0;
    if (entry.data !== undefined) size += JSON.stringify(entry.data).length;
  }
  sizes.set(entry, size);
  return size;
}

/** A stored scope with the size of each of its entries. */
export interface SizedScope {
  scope: ScopeKey;
  entries: ReadonlyArray<{ cursor: Cursor; bytes: number }>;
  /** The member's hop for a windowed scope of a member, which the limit may cut; `null` for any other scope. */
  hop: number | null;
}

export interface RetentionInput {
  limitBytes: number;
  scopes: readonly SizedScope[];
  nowMs: number;
  /** Where the configured window starts (ms). */
  windowStartMs: number;
  /** Where the limit made the window start, `null` when it does not shorten it. */
  keptFromMs: number | null;
  /** The cursor the homeserver's clock places at a time, `null` while it may lie below all it knows. */
  cursorAt: (homeserver: string, ms: number) => Cursor | null;
  /** The time the homeserver's clock places at a cursor, `null` without a clock. */
  timeOf: (homeserver: string, cursor: Cursor) => number | null;
}

export interface Retention {
  /** Each scope cut, at the highest cursor it forgets. */
  evictions: Array<{ scope: ScopeKey; cutoff: Cursor }>;
  /** Where the window starts for the limit from now on, `null` when the limit does not shorten it. */
  keptFromMs: number | null;
  /** What the store holds once the evictions are committed, by `entryBytes`. */
  usedBytes: number;
  /** What it still holds past the limit: what the limit may not cut, or cuts no clock can place, take more. */
  overBytes: number;
}

const sum = (entries: SizedScope['entries'], keep: (cursor: Cursor) => boolean) =>
  entries.reduce((total, { cursor, bytes }) => (keep(cursor) ? total + bytes : total), 0);

/**
 * What to evict so the store holds at most `limitBytes`, and where the window starts for it. Over the limit it removes
 * down to `RETENTION_TARGET` of it: first, hop by hop from the farthest, every member's history below the window, then,
 * while that is not enough, the oldest of the window for everyone, from a whole hour so that the start moves seldom.
 * A scope is cut an hour below a start, so a crawl whose clock places that start a little lower still finds the scope
 * read down to it. Under `RETENTION_RELAX` of the limit, a window it shortened grows back by what the room left holds
 * at the density it holds now, and the crawl reads that much further back; nothing is evicted then.
 */
export function retention(input: RetentionInput): Retention {
  const { limitBytes, scopes, nowMs } = input;
  const cuttable = scopes.filter(({ hop }) => hop !== null);
  const total = scopes.reduce((bytes, { entries }) => bytes + sum(entries, () => true), 0);
  const shortened = input.keptFromMs !== null && input.keptFromMs > input.windowStartMs ? input.keptFromMs : null;

  if (total <= limitBytes) {
    if (shortened === null || total >= RETENTION_RELAX * limitBytes) {
      return { evictions: [], keptFromMs: shortened, usedBytes: total, overBytes: 0 };
    }
    const kept = cuttable.reduce(
      (bytes, { scope, entries }) =>
        bytes + sum(entries, (cursor) => (input.timeOf(scope.homeserver, cursor) ?? nowMs) >= shortened),
      0,
    );
    const room = RETENTION_TARGET * limitBytes - total;
    const grown =
      kept === 0 ? Number.NEGATIVE_INFINITY : shortened - (room * Math.max(nowMs - shortened, HOUR_MS)) / kept;
    const keptFromMs = grown <= input.windowStartMs ? null : Math.floor(grown / HOUR_MS) * HOUR_MS;
    return { evictions: [], keptFromMs, usedBytes: total, overBytes: 0 };
  }

  const target = RETENTION_TARGET * limitBytes;
  const cutoffs = new Map<SizedScope, Cursor>();
  const cut = (sized: SizedScope, ms: number) => {
    const cutoff = input.cursorAt(sized.scope.homeserver, ms - HOUR_MS);
    const known = cutoffs.get(sized);
    if (cutoff !== null && (known === undefined || cutoff > known)) cutoffs.set(sized, cutoff);
  };
  const forgotten = (sized: SizedScope) => {
    const cutoff = cutoffs.get(sized);
    return cutoff === undefined ? 0 : sum(sized.entries, (cursor) => cursor <= cutoff);
  };
  const used = () => total - cuttable.reduce((bytes, sized) => bytes + forgotten(sized), 0);

  // History, below the window: the farthest hop's first, each hop whole.
  const startMs = shortened ?? input.windowStartMs;
  const hops = [...new Set(cuttable.map(({ hop }) => hop as number))].sort((a, b) => b - a);
  for (const hop of hops) {
    if (used() <= target) break;
    for (const sized of cuttable) if (sized.hop === hop) cut(sized, startMs);
  }

  let keptFromMs = shortened;
  if (used() > target) {
    // The window: the oldest of every member's first, down to the target, from the hour after the newest it takes.
    const dated = cuttable
      .flatMap((sized) => {
        const below = cutoffs.get(sized);
        return sized.entries.flatMap(({ cursor, bytes }) => {
          const ms = below !== undefined && cursor <= below ? null : input.timeOf(sized.scope.homeserver, cursor);
          return ms === null ? [] : [{ ms, bytes }];
        });
      })
      .sort((a, b) => a.ms - b.ms);
    const before = used();
    let freed = 0;
    let newest = startMs;
    for (const { ms, bytes } of dated) {
      if (before - freed <= target) break;
      freed += bytes;
      newest = Math.max(newest, ms);
    }
    if (freed > 0) {
      keptFromMs = Math.min(Math.floor(newest / HOUR_MS) * HOUR_MS + 2 * HOUR_MS, nowMs);
      for (const sized of cuttable) cut(sized, keptFromMs);
    }
  }

  const evictions = cuttable.flatMap((sized) => {
    const cutoff = cutoffs.get(sized);
    return cutoff === undefined || forgotten(sized) === 0 ? [] : [{ scope: sized.scope, cutoff }];
  });
  const usedBytes = used();
  return { evictions, keptFromMs, usedBytes, overBytes: Math.max(0, usedBytes - limitBytes) };
}
