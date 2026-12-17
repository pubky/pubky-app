import type { BackfillResult } from './crawler.types';
import type { Waiting } from './runtime.state';
import type { CrawlRequest } from './runtime.types';

/** What a crawl settles with: a backfill its step, any other crawl nothing. */
export type Settled = BackfillResult | undefined;

/** What the request queue runs: a scope sync runs beside it, not in it. */
export type QueuedRequest = Exclude<CrawlRequest, { kind: 'scope' }>;

export interface Task<R extends CrawlRequest = CrawlRequest> {
  request: R;
  resolve: (settled?: Settled) => void;
  reject: (error: unknown) => void;
  /** Asked by another tab, which asks the next crawling tab again if this one steps down. */
  remote: boolean;
}

/**
 * The crawls asked of this runtime: requests for one user, leaf or backfill, in arrival order, and the waiters of the
 * next scope sync, which settles them all; and the requests this tab sent to the crawling tab, by id.
 */
export function createRequestQueue(tab: string) {
  let queue: Task<QueuedRequest>[] = [];
  let scopeWaiters: Task[] = [];
  const forwarded = new Map<string, Task>();
  let nextId = 0;

  return {
    enqueue(task: Task): void {
      const { request } = task;
      if (request.kind === 'scope') scopeWaiters.push(task);
      else queue.push({ ...task, request });
    },
    waiting: (): Waiting => ({ requests: queue.length > 0, scope: scopeWaiters.length > 0 }),
    /**
     * The next request, `null` when none waits. Leaves are small and independent: the ones waiting at its priority run
     * with it, so a page's post and profiles load at once.
     */
    takeNext(): Task<QueuedRequest>[] | null {
      const task = queue.shift();
      if (task === undefined) return null;
      const { request: first } = task;
      if (first.kind !== 'leaf') return [task];
      const joins = ({ request }: Task<QueuedRequest>) =>
        request.kind === 'leaf' && request.priority === first.priority;
      const leaves = [task, ...queue.filter(joins)];
      queue = queue.filter((waiting) => !joins(waiting));
      return leaves;
    },
    takeScopeWaiters(): Task[] {
      const waiters = scopeWaiters;
      scopeWaiters = [];
      return waiters;
    },
    /** Takes out every scope sync asked of this tab that no sync runs for yet: queued here, or sent to the crawling tab. */
    takeScopeAsked(): Task[] {
      const sent = [...forwarded].filter(([, task]) => task.request.kind === 'scope');
      for (const [id] of sent) forwarded.delete(id);
      const queued = scopeWaiters;
      scopeWaiters = [];
      return [...queued, ...sent.map(([, task]) => task)];
    },
    /** Drops the tasks other tabs asked, which ask the next crawling tab, and takes out this tab's own. */
    takeOwn(): Task[] {
      const own = [...queue, ...scopeWaiters].filter((task) => !task.remote);
      queue = [];
      scopeWaiters = [];
      return own;
    },
    /** Keeps only this tab's own tasks queued. */
    dropRemote(): void {
      queue = queue.filter((task) => !task.remote);
      scopeWaiters = scopeWaiters.filter((task) => !task.remote);
    },
    /** Records a task sent to the crawling tab, under a new id. */
    sent(task: Task): string {
      const id = `${tab}:${nextId}`;
      nextId += 1;
      forwarded.set(id, task);
      return id;
    },
    sentTasks: (): ReadonlyMap<string, Task> => forwarded,
    /** The task the crawling tab answered, taken out; `undefined` for an id this tab never sent. */
    answered(id: string): Task | undefined {
      const task = forwarded.get(id);
      forwarded.delete(id);
      return task;
    },
    /** Takes every sent task out, as when this tab leads now and runs them itself. */
    takeSent(): Task[] {
      const tasks = [...forwarded.values()];
      forwarded.clear();
      return tasks;
    },
    /** Rejects every task, queued or sent. */
    rejectAll(error: unknown): void {
      for (const task of [...queue, ...scopeWaiters, ...forwarded.values()]) task.reject(error);
      queue = [];
      scopeWaiters = [];
      forwarded.clear();
    },
  };
}

interface Ensured<T> {
  promise: Promise<T>;
  settledAt: number | null;
}

/**
 * Calls shared by key: a call joins a pending one of the same key, or one finished less than `ttlMs` ago. Each entry
 * lives while it runs and for as long after it settles as a call reads it.
 */
export function createEnsured<T>(now: () => number) {
  const entries = new Map<string, Ensured<T>>();
  return {
    /** Drops the entries that settled `keepMs` ago or longer, which no call reads again. */
    release(keepMs: number): void {
      for (const [key, entry] of entries) {
        if (entry.settledAt !== null && now() - entry.settledAt >= keepMs) entries.delete(key);
      }
    },
    /** When the call of `key` last finished, `null` while it runs or when none is kept. */
    settledAt: (key: string): number | null => entries.get(key)?.settledAt ?? null,
    ensure(key: string, ttlMs: number, start: () => Promise<T>): Promise<T> {
      const known = entries.get(key);
      if (known !== undefined && (known.settledAt === null || now() - known.settledAt < ttlMs)) return known.promise;
      const promise = start();
      const entry: Ensured<T> = { promise, settledAt: null };
      entries.set(key, entry);
      promise.then(
        () => {
          entry.settledAt = now();
        },
        () => {
          if (entries.get(key) === entry) entries.delete(key);
        },
      );
      return promise;
    },
    delete: (key: string): void => {
      entries.delete(key);
    },
    clear: (): void => entries.clear(),
  };
}
