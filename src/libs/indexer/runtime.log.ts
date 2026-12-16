// The indexer's event log: a bounded ring of typed events, each kept to what a person debugging the crawl reads.
// Per-request noise never reaches it: homeservers log when they change state, files once per fill and homeserver.

/** What happened, by kind. Counts are of the operation the event ends. */
export type IndexEvent =
  /** A scope sync started; `asked` when someone waits for it, as with `refresh()`. */
  | { kind: 'sync.started'; asked: boolean }
  | {
      kind: 'sync.ended';
      /** `false` when the sync threw; `error` then says why. */
      ok: boolean;
      /** The people the sync reached, the seed not among them. */
      people: number;
      homeservers: number;
      failedHomeservers: number;
      unresolvedUsers: number;
      /** Lookups, stream reads and file fetches the sync made. */
      requests: number;
      durationMs: number;
      error?: string;
    }
  /** The fills of a burst ended: those beside a scope sync and right after it log as one. */
  | { kind: 'fill.ended'; fetched: number; remaining: number; failedHomeservers: number; durationMs: number }
  /** The homeserver answered, the first time this session or after failing. */
  | { kind: 'homeserver.ok'; homeserver: string; recovered: boolean }
  /** The homeserver failed an operation and backs off until `retryAt`, `null` when it is not backing off. */
  | { kind: 'homeserver.failed'; homeserver: string; error: string; retryAt: number | null }
  /** The homeserver's log went back: everything stored of it was dropped, and is read again. */
  | { kind: 'restore'; homeserver: string }
  /** Files of the fills a `fill.ended` closes that the homeserver answered 404 for. */
  | { kind: 'file.missing'; homeserver: string; files: number }
  /** Files of those fills whose bytes were not what their event wrote. */
  | { kind: 'file.mismatch'; homeserver: string; files: number }
  | { kind: 'saved.loaded'; applied: number; refused: number; pending: number }
  | { kind: 'saved.written'; folded: boolean }
  | { kind: 'saved.failed'; error: string; lockLost: boolean }
  /** This tab started or stopped crawling. */
  | { kind: 'leader'; leading: boolean }
  /** This tab was held, reading only what someone waits for, or released. */
  | { kind: 'held'; held: boolean }
  /** Another writer took the indexer lock (`elsewhere`), or let it go. */
  | { kind: 'indexer'; elsewhere: boolean }
  /** A tab of a newer build opened: this one stopped reading until it is reloaded. */
  | { kind: 'outdated' }
  /** Stored scopes nothing serves any more were removed. */
  | { kind: 'evicted'; scopes: number }
  /** What was over the storage limit was removed, about `bytes`; the window starts at `keptFromMs` for it, if set. */
  | { kind: 'trimmed'; bytes: number; keptFromMs: number | null };

export type IndexEventKind = IndexEvent['kind'];

/** An event as the log keeps it: `seq` grows by one per event of the runtime, `at` is the wall clock (ms). */
export type LogEntry = IndexEvent & { seq: number; at: number };

/** A log entry of one kind. */
export type LogEntryOf<K extends IndexEventKind> = Extract<IndexEvent, { kind: K }> & { seq: number; at: number };

/** Events the log keeps; past it the oldest go. */
export const LOG_CAPACITY = 500;

interface EventLog {
  add(event: IndexEvent): void;
  /** Oldest first. */
  entries(): LogEntry[];
  subscribe(listener: (entry: LogEntry) => void): () => void;
}

export function createEventLog(now: () => number, capacity = LOG_CAPACITY): EventLog {
  const ring: Array<LogEntry | undefined> = new Array<LogEntry | undefined>(capacity);
  let seq = 0;
  const listeners = new Set<(entry: LogEntry) => void>();
  return {
    add(event) {
      const entry: LogEntry = { ...event, seq, at: now() };
      ring[seq % capacity] = entry;
      seq += 1;
      for (const listener of listeners) listener(entry);
    },
    entries() {
      const start = Math.max(0, seq - capacity);
      const out: LogEntry[] = [];
      for (let i = start; i < seq; i += 1) out.push(ring[i % capacity] as LogEntry);
      return out;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
