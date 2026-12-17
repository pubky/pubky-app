import { asError, IndexerError, InvalidIndexInputError } from './indexer.errors';
import { readScopesOf } from './readScopes';
import type { IndexStore, ScopeKey, StoreOptions } from './store.types';

// A store answered from another thread: the page forwards each call over a channel and a worker runs the store, so its
// transactions and the cloning of their rows leave the page's main thread. Nothing else in the library knows of it.

/** A store whose every call can be forwarded: the IndexedDB store's calls. */
export type ServedStore<D> = IndexStore<D> &
  Required<Pick<IndexStore<D>, 'readScopes' | 'readMeta' | 'writeMeta'>> & {
    /** Closes the store once the calls made before settle; any call after rejects. */
    close(): void;
  };

/** The page's end of the channel: a `Worker` or a `MessagePort`. */
export interface StorePort {
  postMessage(message: unknown): void;
  addEventListener(type: 'message' | 'messageerror' | 'error', listener: (event: Event) => void): void;
  /** A `MessagePort` delivers nothing to listeners until started. */
  start?(): void;
}

/**
 * What `serveStore` serves: any store that keeps meta values, as the saved index needs, with `close` when it holds a
 * connection. One without a bulk read answers `readScopes` a scope at a time.
 */
export type StoreToServe<D> = IndexStore<D> &
  Required<Pick<IndexStore<D>, 'readMeta' | 'writeMeta'>> & {
    close?(): void;
  };

/** The served end: a worker's global scope or a `MessagePort`, closed once the store closed and every call settled. */
export interface StoreHost extends StorePort {
  close(): void;
}

type Method = Exclude<keyof ServedStore<unknown>, 'close'>;

type Request =
  | { kind: 'open'; name: string; options: StoreOptions }
  | { kind: 'call'; id: number; method: Method; args: unknown[] }
  | { kind: 'close' };

/** An error as it crosses the channel: structured clone keeps neither a class nor a custom name. */
interface Failure {
  name: string;
  message: string;
}

type Reply = { id: number; value: unknown } | { id: number; failure: Failure };

/** The errors a store throws itself, rebuilt as their classes: the runtime branches on `instanceof`. */
const STORE_ERRORS: Record<string, new (message: string) => Error> = { IndexerError, InvalidIndexInputError };

const failureOf = (thrown: unknown): Failure => {
  const { name, message } = asError(thrown);
  return { name, message };
};

function errorOf({ name, message }: Failure): Error {
  if (Object.hasOwn(STORE_ERRORS, name)) return new STORE_ERRORS[name](message);
  const error = new Error(message);
  error.name = name;
  return error;
}

const METHODS = Object.keys({
  readScope: true,
  readScopes: true,
  readCoverage: true,
  exportRuns: true,
  exportScopes: true,
  listScopes: true,
  readUnfilled: true,
  readUnfilledNewest: true,
  readUserHomeserver: true,
  readUserHomeservers: true,
  readHomeserverState: true,
  readScopeMembers: true,
  readVisits: true,
  commit: true,
  readMeta: true,
  writeMeta: true,
} satisfies Record<Method, true>) as Method[];

/**
 * The store `name` as the served end of `port` makes it from `options` (`serveStore`), which are posted first, so a
 * copy of them makes it there and the served end imports no domain. Each call is posted as it is made, so its arguments
 * are copied then, and answered with a copy of the result, as the store's contract wants. Throws when `options` hold
 * what structured clone refuses. When the channel fails, a worker that did not load among the causes, every call
 * pending and later rejects.
 */
export function createWorkerStore<D>(port: StorePort, name: string, options: StoreOptions = {}): ServedStore<D> {
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  let nextId = 0;
  let ended: IndexerError | null = null;
  const fail = (error: IndexerError) => {
    ended ??= error;
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  };
  port.addEventListener('message', (event) => {
    const reply = (event as MessageEvent<Reply>).data;
    const call = pending.get(reply.id);
    if (call === undefined) return;
    pending.delete(reply.id);
    if ('failure' in reply) call.reject(errorOf(reply.failure));
    else call.resolve(reply.value);
  });
  port.addEventListener('error', () => fail(new IndexerError(`the worker of store ${name} failed`)));
  port.addEventListener('messageerror', () => fail(new IndexerError(`an answer of store ${name} could not be read`)));
  port.start?.();
  const post = (request: Request) => port.postMessage(request);
  post({ kind: 'open', name, options });

  const call = (method: Method, args: unknown[]) =>
    new Promise<unknown>((resolve, reject) => {
      if (ended !== null) {
        reject(ended);
        return;
      }
      nextId += 1;
      const id = nextId;
      try {
        post({ kind: 'call', id, method, args });
      } catch (error) {
        // A value structured clone refuses.
        reject(asError(error));
        return;
      }
      pending.set(id, { resolve, reject });
    });
  const store = Object.fromEntries(
    METHODS.map((method) => [method, (...args: unknown[]) => call(method, args)]),
  ) as unknown as ServedStore<D>;
  store.close = () => {
    if (ended !== null) return;
    ended = new IndexerError(`store ${name} is closed`);
    post({ kind: 'close' });
  };
  return store;
}

type Calls = Record<Method, (...args: unknown[]) => Promise<unknown>>;

/** Each forwarded call on `store`, its `readScopes` the store's own bulk read or one scope at a time. */
function callsOf(store: StoreToServe<unknown>): Calls {
  const forward =
    (method: Method) =>
    (...args: unknown[]) =>
      (store[method] as (...given: unknown[]) => Promise<unknown>).apply(store, args);
  return {
    ...(Object.fromEntries(METHODS.map((method) => [method, forward(method)])) as Calls),
    readScopes: (scopes) => readScopesOf(store, scopes as ScopeKey[]),
  };
}

/**
 * Answers the calls `createWorkerStore` posts on `host` with the store `open` makes of the name and options the page
 * sent. Calls run as they come, as the page made them. Once the page closes the store and every call settled, `host`
 * closes: a worker's scope ends the worker.
 */
export function serveStore(
  host: StoreHost,
  open: (name: string, options: StoreOptions) => StoreToServe<unknown>,
): void {
  let store: StoreToServe<unknown> | null = null;
  let calls: Calls | null = null;
  let opening: Failure | null = null;
  let running = 0;
  let closing = false;
  // The store closes only once the calls made before settle: closed under them, a call still opening would reject.
  const endIfDone = () => {
    if (!closing || running > 0) return;
    store?.close?.();
    host.close();
  };
  const answer = async ({ id, method, args }: Extract<Request, { kind: 'call' }>) => {
    running += 1;
    let reply: Reply;
    try {
      if (calls === null) throw errorOf(opening ?? { name: 'IndexerError', message: 'the store was never opened' });
      reply = { id, value: await calls[method](...args) };
    } catch (error) {
      reply = { id, failure: failureOf(error) };
    }
    try {
      host.postMessage(reply);
    } catch (error) {
      host.postMessage({ id, failure: failureOf(error) } satisfies Reply);
    }
    running -= 1;
    endIfDone();
  };
  host.addEventListener('message', (event) => {
    const request = (event as MessageEvent<Request>).data;
    if (request.kind === 'open') {
      try {
        store = open(request.name, request.options);
        calls = callsOf(store);
      } catch (error) {
        opening = failureOf(error);
      }
    } else if (request.kind === 'call') {
      void answer(request);
    } else {
      closing = true;
      endIfDone();
    }
  });
  host.start?.();
}
