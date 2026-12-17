import type { ActivityCounts } from './activity';
import type { Priority, Schedule } from './concurrency';
import type { HomeserverFacts, MissingUser } from './crawler.facts';
import type { Domain, GroupHistory } from './domain.types';
import type { Cursor } from './indexer.types';
import type { IndexEvent } from './runtime.log';
import type { HighWater, IndexStore, MarkVerdict, ScopeKey, ScopeWrite, Visit } from './store.types';
import type { IndexerTransport, IndexFiles } from './transport.types';

export interface CrawlerOptions {
  /** Link distance from the seed still in scope. */
  hops: number;
  /** Users per stream request; a homeserver takes at most 50. */
  batchSize: number;
  /** Events per stream request, for the whole batch; a homeserver takes at most 1000. */
  pageLimit: number;
  /**
   * Events per slice of history read newest first: a `backfill` step reads one slice, and a window read commits in
   * slices. Each slice's files to render are fetched and the slice committed before the next, so a small slice puts
   * history on screen in small steps instead of one long wait.
   */
  sliceLimit: number;
  /**
   * Requests in flight to one homeserver at once, stream reads and file fetches of every operation together. The
   * crawler queues the rest itself, foreground first, instead of leaving the queue to the browser: a browser opens
   * 6 connections per host over HTTP/1.1. Raise it for a transport that runs more, such as HTTP/2 or Node's fetch.
   */
  homeserverConcurrency: number;
  /**
   * Age of the oldest events a windowed group indexes before a backfill, by the homeserver's clock: the window is the
   * part of each user's log above the cursor the clock places this long ago.
   */
  windowDays: number;
  /**
   * Most records that render before they show (`needsBody`), such as posts, one user's window read takes, their newest,
   * counting those their top range already holds when it continues below it: the files it fetches before committing, a
   * cost bound, so a user who posted more within the window starts later, at a post.
   */
  windowMaxEntries: number;
  /**
   * Most paths of one user a window read takes, records fetched later such as tags included, counted the same way: the
   * events it reads, a cost bound against a user who writes without end.
   */
  windowMaxPaths: number;
  /** Most users in a scope, seed included; nearer hops win. */
  maxUsers: number;
  /** Users left out of every scope, and with them whoever is reached only through them. */
  excluded: ReadonlySet<string>;
  /**
   * Most bytes the store holds, by `entryBytes`, as each scope sync's end measures it (`retention.ts`); `null` for no
   * limit. Over it, members' history below the window goes, then the window shortens for everyone.
   */
  storageLimitBytes: number | null;
}

export const DEFAULT_CRAWLER_OPTIONS: Readonly<CrawlerOptions> = Object.freeze({
  hops: 2,
  batchSize: 50,
  pageLimit: 1000,
  sliceLimit: 100,
  homeserverConcurrency: 6,
  windowDays: 30,
  windowMaxEntries: 1000,
  windowMaxPaths: 10000,
  maxUsers: 2000,
  excluded: new Set<string>(),
  storageLimitBytes: null,
});

export interface CrawlerParams<D> {
  transport: IndexerTransport;
  store: IndexStore<D>;
  domain: Domain<D>;
  /** Wall clock in ms, injected so tests control time. */
  now: () => number;
  /** Waits before retrying a failed request; on `schedule` by default. Rejects with `IndexerAbortedError` on abort. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Timers for request deadlines; `setTimeout` by default. */
  schedule?: Schedule;
  options?: Partial<CrawlerOptions>;
  /** Most visits kept per kind, the least recently asked ending first; a kind not named ends by age alone. */
  visitLimits?: Readonly<Record<string, number>>;
  /** What the storage limit kept as the store's meta last said, used until a scope sync of this crawler reads it. */
  storedUse?: () => StorageUse | null;
  /** Told what the crawl did worth a line in a log: never once per request (`runtime.log.ts`). */
  onEvent?: (event: IndexEvent) => void;
  /** Told each request, the events and files it brought and the bytes received (`activity.ts`). */
  onActivity?: (kind: keyof ActivityCounts, by: number) => void;
  /** Hears each request sent (`1`) and each settled (`-1`), whatever came of it. */
  onOpened?: (by: 1 | -1) => void;
  /**
   * While a saved pack being loaded holds runs of the user's groups of `history` the store lacks, the wait until it
   * landed or failed: a scope sync reads those groups once it settled, on from what it brought.
   */
  savedRunsOf?: (user: string, history: GroupHistory) => Promise<void> | null;
}

/** Counters since the last `syncScope` started, the operations after it included. */
export interface CrawlerStats {
  /** Users in scope per hop. */
  usersPerHop: number[];
  /** Homeservers the scope's users resolved to, failed ones included. */
  homeserversSeen: number;
  /** Homeservers that failed or were skipped while backing off. */
  homeserversFailed: number;
  lookups: number;
  streamRequests: number;
  bodyRequests: number;
  events: number;
  /**
   * The seed's homeserver as the last scope sync reached it, absent until that sync is past the seed: `null` when it
   * did not resolve, and `failed` when it could not be read.
   */
  seed?: { homeserver: string | null; failed: boolean };
}

/**
 * What a storage limit keeps, as the reading tab's last scope sync left the store: where the window starts for it,
 * `null` while it does not shorten the window, the bytes held and those past the limit that nothing it may cut takes.
 */
export interface StorageUse {
  limitBytes: number;
  keptFromMs: number | null;
  usedBytes: number;
  overBytes: number;
  /** When it was measured (ms). */
  at: number;
}

export interface SyncOutcome {
  /** Homeservers that failed or were skipped while backing off; their users keep what was stored before. */
  failedHomeservers: string[];
}

/** What a sync of some users found: each one's homeserver, `null` for one no lookup resolved. */
export interface UsersOutcome extends SyncOutcome {
  homeservers: ReadonlyMap<string, string | null>;
}

export interface LeavesOutcome extends SyncOutcome {
  /** Per leaf, in the order given: the error that kept it from syncing, `null` for one that was synced. */
  errors: (Error | null)[];
}

export interface SyncResult extends SyncOutcome {
  /** When it ended (ms), as the store's meta keeps it for every tab and the next session. */
  endedAt: number;
  /** Every user in scope, with its hop. */
  members: Map<string, number>;
  /** Users with no homeserver: none stored, and the lookup missed or failed. Nothing of theirs was read. */
  unresolvedUsers: string[];
  /** No homeserver answered and no resolver did: the device is likely offline. */
  networkUnreachable: boolean;
}

/** Done of total; `done` never passes `total`. */
export interface Count {
  done: number;
  total: number;
}

/**
 * A step of a scope sync: its people read of those it holds, and the files its window reads listed for their records to
 * show, tried of listed: a step's people commit together once their files are in, so the files are what moves first.
 */
export interface StepCount extends Count {
  files?: Count;
}

/**
 * How far the work runs. A scope sync reads hop by hop, the seed's first, and `reach` is known when it starts, while how
 * many users the later hops hold is known only as each hop starts: so each step counts against its own users, which
 * never grow, and `share` weighs every step alike. Neither goes down during a pass; both start again with the next
 * sync, and with a second pass of the same sync (`again`). `files` counts the running fill, or the last.
 */
export interface CrawlProgress {
  /**
   * Following links has not ended: more steps may start. It stays true after a sync stopped or failed before the end,
   * so steps it never reached are never counted done.
   */
  traversing: boolean;
  /**
   * The sync reads everything a second time: a homeserver it read was restored, renamed or refused a commit meanwhile,
   * so the first pass did not do what it says. Steps and share count the second pass from zero.
   */
  again: boolean;
  /**
   * The steps the scope sync reached, the seed's first: users read, whose graph and window were both read or tried,
   * failed and unresolved ones included, of the users the step holds.
   */
  steps: StepCount[];
  /** The steps a sync reads at most: the seed's, then one per hop of reach. */
  reach: number;
  /**
   * Share of the scope sync done, 0 to 1: steps it did not reach count as done once it stops following links; `null`
   * until it reached a step with someone left to read, or ended.
   */
  share: number | null;
  /**
   * Files tried since the last scope sync started, whatever came of it, one on a homeserver given up on included, of
   * those and the files a running fill queued from the store and has not tried yet. A file that answered 404 before
   * counts nothing when asked again.
   */
  files: Count;
}

/**
 * Some path prefixes of one author, crawled on demand into a scope of their own with full history. The prefixes
 * must lie inside the domain's paths, and a group id must keep the same prefixes on every call.
 */
export interface LeafRequest {
  author: string;
  /** Any id but one of the domain's groups. */
  group: string;
  paths: string[];
}

/** What one store commit changed. */
export interface StoreChange {
  /** Scopes whose served records may differ. */
  scopes: ScopeKey[];
  /** Seeds whose scope members changed. */
  seeds: string[];
  /**
   * Scopes the commit removed whole, also listed in `scopes`: evicted as they serve nobody any longer, or dropped with
   * their homeserver's log on a restore.
   */
  forgotten?: ScopeKey[];
  /**
   * What the commit wrote of each scope it stamped (`ScopeWrite`), of the store's data: a reader holding a scope as of a
   * write's `from` holds it as of `to` with it alone. Absent when it wrote none.
   */
  written?: ScopeWrite<unknown>[];
}

export interface HydrateResult {
  /** Records that got their data. */
  fetched: number;
  /** Records the store still lists afterwards: on a failing homeserver, or whose file answered 404. */
  remaining: number;
  /** The homeservers of those records. */
  failedHomeservers: string[];
  /** Per homeserver, the files that answered 404 and those whose bytes were not what their event wrote. */
  absent: Array<{ homeserver: string; missing: number; mismatched: number }>;
}

export interface BackfillResult {
  /** The tail of the top contiguous coverage afterwards, `null` when the scope has none. */
  tail: Cursor | null;
  /** Pages read and committed: none means the store is as it was. */
  pages: number;
  /** Stream events those pages held. */
  events: number;
  /** History files the pages tried, fetched or not. */
  files: number;
}

/**
 * Crawls scopes into the store. Operations may run together, even over the same scopes: each one commits whole runs,
 * which merge in any order to the same result, and `hydrate` only sets the data of records still stored. An aborted
 * operation rejects with `IndexerAbortedError`, and everything it committed before stays valid.
 */
export interface Crawler {
  /**
   * Syncs the seed's whole scope, hop by hop, each hop's activity read beside its graph and the next hop started once
   * the graph is in. Its requests are background ones, ahead of `hydrate`'s: at each homeserver they wait while a
   * foreground request does, and never take its last free slot. Its last commit replaces the members, ends the visits
   * past their limit or age, and evicts every stored scope then served by nobody; with a storage limit, one more cuts
   * what is over it (`retention.ts`). It reads only who no sync since the last one ended brought current, in any tab,
   * as the store's meta says: a sync that stops and starts again, in this tab or another, goes on from there.
   */
  syncScope(seed: string, signal?: AbortSignal): Promise<SyncResult>;
  /**
   * Commits the visits, and when that ends any, past its kind's limit or age, evicts every stored scope nobody is
   * served by then (`visits.ts`), reported in `forgotten`. The seed's members are served; `null` in visitor mode.
   */
  visit(seed: string | null, visits: readonly Visit[]): Promise<void>;
  /**
   * Drops the scopes neither the seed's stored members nor a visit need, as a scope sync's end does: for a run whose
   * members another writer's files set.
   */
  evictUnserved(seed: string): Promise<void>;
  /**
   * Extends the author's history of the windowed group backwards by up to `pages` pages. A page is the files of their
   * stored history (`isHistory`) dated after where their top contiguous coverage ends, `sliceLimit` of them newest first,
   * or else the `sliceLimit` events below that coverage. Without any coverage, as after a window that held none of the
   * author's events, it starts at their newest event. Its reads queue at `priority`, `foreground` by default.
   */
  backfill(
    author: string,
    groupId: string,
    pages: number,
    signal?: AbortSignal,
    priority?: Priority,
  ): Promise<BackfillResult>;
  /**
   * Syncs the domain's groups of these users alone: the scope members stay and no link is followed. With `force` their
   * homeservers are asked even while backing off.
   */
  syncUsers(users: readonly string[], signal?: AbortSignal, force?: boolean): Promise<UsersOutcome>;
  /** Syncs a leaf scope from its stored head, or from the stream start. */
  syncLeaf(leaf: LeafRequest, signal?: AbortSignal): Promise<SyncOutcome>;
  /**
   * Syncs several leaf scopes as one operation: each author is resolved once, each homeserver checked once, and the
   * leaves are read concurrently, at `priority` (`foreground` by default). A leaf with invalid paths is refused alone.
   */
  syncLeaves(leaves: readonly LeafRequest[], signal?: AbortSignal, priority?: Priority): Promise<LeavesOutcome>;
  /**
   * Fetches the files the store lists as still to fetch (`IndexStore.readUnfilled`), newest cursor first at each
   * homeserver, and commits them as they arrive, on the record if it is still stored: one commit at a time, each taking
   * every file that arrived while the one before ran. Its requests are idle ones, sent while no crawl's wait. It
   * reads the store again whenever a crawl leaves records without files meanwhile, and ends once a read finds nothing it
   * has not tried. Each record is tried once per call: a file over the size cap or with no valid record leaves the list
   * for good; one that answers 404 or with other bytes than its event wrote is asked again a minute later, doubling up
   * to 30 minutes. Only records of a scope on the homeserver its author is read on now: one before a move is read by
   * nothing.
   */
  hydrate(signal?: AbortSignal): Promise<HydrateResult>;
  /** Replaces the `excluded` option from the next `syncScope` on. */
  setExcluded(users: Iterable<string>): void;
  /**
   * What the storage limit keeps, read from the store at a scope sync's start and measured at its end; `null` without
   * a limit, or before either.
   */
  storageUse(): StorageUse | null;
  /**
   * The user's own index files, each call made to their homeserver like a request of the crawler: queued at its gate,
   * paced after a 429, under `timeoutMs`; a lock's calls ahead of crawls, others behind. A call answered 429 is tried
   * again once the gate opens its route, as a crawl request is; a failure is not: the files only speed things up, and
   * what a load or save could not do runs again later. An abort of `signal` ends every call at once.
   */
  indexFilesOf(user: string, files: IndexFiles, timeoutMs: number, signal?: AbortSignal): IndexFiles;
  /**
   * Verifies the mark as the restore check does: one background stream read, a second when the first comes back
   * empty. Rejects when the homeserver cannot be read.
   */
  verifyMark(homeserver: string, mark: HighWater, signal?: AbortSignal): Promise<MarkVerdict>;
  stats(): CrawlerStats;
  progress(): CrawlProgress;
  /** Every homeserver asked or reached this session, by users served (`crawler.facts.ts`). */
  homeservers(): HomeserverFacts[];
  /** The users of the last scope sync nothing could be read of, with why; a user read again since leaves. */
  missing(): MissingUser[];
  /**
   * Takes these as the users nothing could be read of, as the tab that read before this one found them: they stand
   * until this crawler's next scope sync ends, or a read of one of them.
   */
  adoptMissing(users: readonly MissingUser[]): void;
  /** Takes in what the tab that read before this one knew of each homeserver, where it is newer than this crawler's. */
  adoptHomeservers(facts: readonly HomeserverFacts[]): void;
  /**
   * Takes these as its counters, as the tab that read before this one counted them: a scope sync that continues the
   * one it stopped counts on from them.
   */
  adoptStats(stats: CrawlerStats): void;
  /** The write of who is current under way, `null` when none: a tab handing over lets it land first. */
  currentWrite(): Promise<void> | null;
  /** Calls `listener` with fresh stats after every change. Returns the unsubscribe function. */
  subscribe(listener: (stats: CrawlerStats) => void): () => void;
  /**
   * Calls `listener` after each store commit that may change what is served: new entries, a moved trusted
   * range, a dropped homeserver or new scope members, with whether it stored records without the files they need.
   * Returns the unsubscribe function.
   */
  onCommit(listener: (change: StoreChange, filesLeft: boolean) => void): () => void;
}
