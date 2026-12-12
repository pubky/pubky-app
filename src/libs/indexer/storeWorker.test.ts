// @vitest-environment node
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createIdbStore } from './idbStore';
import { IndexerError } from './indexer.errors';
import { createMemoryStore } from './memoryStore';
import { describeIndexStoreContract, META, type Payload, rec, runOf, runWith } from './store.contract';
import type { StoreOptions } from './store.types';
import { createWorkerStore, serveStore, type StorePort } from './storeWorker';

let databases = 0;
const nextName = () => {
  databases += 1;
  return `worker-store-test-${databases}`;
};

/**
 * A store served across an in-process channel, as a worker serves it: the served end builds it from the name and the
 * options the page sends, so the contract runs on options that crossed the channel.
 */
function served(options?: StoreOptions) {
  const { port1, port2 } = new MessageChannel();
  const name = nextName();
  const open = vi.fn((asked: string, given: StoreOptions) => createIdbStore<Payload>(asked, given));
  serveStore(port2, open);
  const store = createWorkerStore<Payload>(port1, name, options);
  return { store, name, open, port: port1 };
}

const ports = new Map<object, { name: string; port: MessagePort }>();
const memoryPorts = new Map<object, MessagePort>();

/** Closes the store, waits for the served end to let its connection go, then deletes the database. */
async function dispose(store: object) {
  const opened = ports.get(store);
  if (opened === undefined) return;
  ports.delete(store);
  (store as { close(): void }).close();
  await Dexie.delete(opened.name);
  opened.port.close();
}

describeIndexStoreContract(
  'worker',
  (options) => {
    const { store, name, port } = served(options);
    ports.set(store, { name, port });
    return store;
  },
  dispose,
  { seeds: 25 },
);

// A store with no bulk read and no connection, as the memory store, is served too: `readScopes` reads a scope at a time.
describeIndexStoreContract(
  'worker over memory',
  (options) => {
    const { port1, port2 } = new MessageChannel();
    serveStore(port2, (_name, given) => createMemoryStore<Payload>(given));
    const store = createWorkerStore<Payload>(port1, 'memory', options);
    memoryPorts.set(store, port1);
    return store;
  },
  async (store) => {
    store.close();
    memoryPorts.get(store)?.close();
  },
  { seeds: 25 },
);

describe('createWorkerStore', () => {
  const opened: Array<ReturnType<typeof served>> = [];
  const open = (options?: StoreOptions) => {
    const one = served(options);
    opened.push(one);
    ports.set(one.store, one);
    return one;
  };

  afterEach(async () => {
    for (const { store } of opened.splice(0)) await dispose(store);
  });

  it('builds the store on the served end, once, from the name and a copy of the options the page sent', async () => {
    const options: StoreOptions = {
      filePaths: [
        ['/posts/', { any: 'timestampId' }],
        ['/tags/', { any: 'rest' }],
      ],
      groups: [{ id: 'graph', paths: ['/f/'], history: 'full' }],
    };
    const { store, name, open: build } = open(options);
    await store.commit({ applyRuns: [runOf(0, 2)] });
    await store.readScope(META);

    expect(build).toHaveBeenCalledExactlyOnceWith(name, options);
    expect(build.mock.calls[0][1]).not.toBe(options);
  });

  it('builds the store with no options when the page sends none', async () => {
    const { store, name, open: build } = open();
    await store.readVisits();

    expect(build).toHaveBeenCalledExactlyOnceWith(name, {});
  });

  it('refuses options a channel cannot carry', () => {
    const { port1 } = new MessageChannel();
    const options: StoreOptions & { needsFile: () => boolean } = { filePaths: [['/a']], needsFile: () => true };

    expect(() => createWorkerStore<Payload>(port1, 'any', options)).toThrow();
    port1.close();
  });

  it('copies a batch as it is given: a change after the call reaches nothing', async () => {
    const { store } = open();
    const run = runWith(0, 4, [rec('a', 2)]);
    const committing = store.commit({ applyRuns: [run] });
    run.entries.length = 0;
    await committing;

    expect([...(await store.readScope(META)).entries.keys()]).toEqual(['a']);
  });

  // The contract checks the two classes a store throws itself; anything else, such as a quota, keeps what it says.
  it('keeps the name and message of any other error the store throws', async () => {
    const { port1, port2 } = new MessageChannel();
    const failing = createIdbStore<Payload>(nextName());
    const error = new Error('quota');
    error.name = 'QuotaExceededError';
    vi.spyOn(failing, 'readVisits').mockRejectedValue(error);
    serveStore(port2, () => failing);
    const store = createWorkerStore<Payload>(port1, 'any');

    await expect(store.readVisits()).rejects.toMatchObject({ name: 'QuotaExceededError', message: 'quota' });
    store.close();
    await failing.destroy();
    port1.close();
  });

  it('settles the calls made before close, rejects those after, and ends the served end once they settled', async () => {
    const { port1, port2 } = new MessageChannel();
    const close = vi.spyOn(port2, 'close');
    const name = nextName();
    serveStore(port2, (asked, given) => createIdbStore<Payload>(asked, given));
    const store = createWorkerStore<Payload>(port1, name);

    const committed = store.commit({ applyRuns: [runOf(0, 2)] });
    store.close();

    await expect(committed).resolves.toMatchObject({ stale: false });
    await expect(store.readVisits()).rejects.toThrow(IndexerError);
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    await Dexie.delete(name);
    port1.close();
  });

  it('fails every call, pending and later, once the worker fails', async () => {
    const listeners = new Map<string, (event: Event) => void>();
    const port: StorePort = {
      postMessage: vi.fn(),
      addEventListener: (type, listener) => listeners.set(type, listener),
    };
    const store = createWorkerStore<Payload>(port, 'any');
    const pending = store.readVisits();

    listeners.get('error')?.(new Event('error'));

    await expect(pending).rejects.toThrow(IndexerError);
    await expect(store.listScopes()).rejects.toThrow(IndexerError);
  });
});
