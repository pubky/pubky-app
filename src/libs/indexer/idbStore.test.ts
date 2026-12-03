// @vitest-environment node
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DAY_MS, FOLLOWS, NOW, type Post, postPath, testDomain } from './crawler.fixtures';
import { MAX_CURSOR } from './cursor';
import { FakeNetwork } from './fakeNetwork';
import { createIdbStore, type IdbIndexStore, storeName } from './idbStore';
import { benchIndexStore, type BenchPayload } from './idbStore.bench';
import { createIndexerRuntime } from './indexer';
import type { Entry, MergedRuns, Run } from './indexer.types';
import { mergeRuns } from './merge';
import { fakeTime, tracked } from './runtime.fixtures';
import { c, describeIndexStoreContract, META, type Payload, rec, runOf, runWith, tomb } from './store.contract';
import { EMPTY_HOMESERVER_STATE } from './store.types';

let databases = 0;
const nextName = () => {
  databases += 1;
  return `indexer-test-${databases}`;
};

// Fewer seeds than the memory store: every step is a few IndexedDB transactions.
describeIndexStoreContract(
  'IndexedDB',
  (options) => createIdbStore<Payload>(nextName(), options),
  (store) => store.destroy(),
  { seeds: 25 },
);

describe('createIdbStore', () => {
  const opened: IdbIndexStore<Payload>[] = [];
  const open = (name: string) => {
    const store = createIdbStore<Payload>(name);
    opened.push(store);
    return store;
  };

  afterEach(async () => {
    vi.restoreAllMocks();
    // Newest first, so no open connection blocks deleting an older handle's database.
    for (const store of opened.splice(0).reverse()) await store.destroy();
  });

  /** Counts the rows written to each object store from now on, added or put. */
  function countWrites(): (store: string) => number {
    const writes = new Map<string, number>();
    const count = (store: IDBObjectStore) => writes.set(store.name, (writes.get(store.name) ?? 0) + 1);
    const { add, put } = IDBObjectStore.prototype;
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['add']>
    ) {
      count(this);
      return add.apply(this, args);
    });
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['put']>
    ) {
      count(this);
      return put.apply(this, args);
    });
    return (store) => writes.get(store) ?? 0;
  }

  it('writes only the entry rows a run wins, and the scope row only when the scope changes', async () => {
    const store = open(nextName());
    const run = runWith(0, 10, [rec('a', 3), rec('b', 5), tomb('c', 7)]);
    const writes = countWrites();

    await store.commit({ applyRuns: [run] });
    expect(writes('paths')).toBe(3);
    expect(writes('scopes')).toBe(1);

    await store.commit({ applyRuns: [run] });
    expect(writes('paths')).toBe(3);
    expect(writes('scopes')).toBe(1);

    // Two runs of one scope in one commit write its row once; the second moves no coverage but writes an entry.
    await store.commit({ applyRuns: [runWith(10, 12, [rec('a', 11)]), runWith(0, 4, [rec('a', 2), tomb('d', 4)])] });
    expect(writes('paths')).toBe(5);
    expect(writes('scopes')).toBe(2);
    expect([...(await store.readScope(META)).entries.keys()]).toEqual(['a', 'b', 'c', 'd']);
  });

  it('writes each row a commit changes once, so a fill costs its files and scopes, not their product', async () => {
    const store = open(nextName());
    const authors = Array.from({ length: 10 }, (_, i) => `author${i}`);
    const cursorOf = (i: number, j: number) => c(i * 10 + j + 1);
    await store.commit({
      applyRuns: authors.map((author, i) =>
        runWith(
          0,
          100,
          Array.from({ length: 10 }, (_, j): Entry<Payload> => ({
            kind: 'record',
            path: `p${j}`,
            cursor: cursorOf(i, j),
          })),
          { ...META, author },
        ),
      ),
    });
    const writes = countWrites();

    const { stamp } = await store.commit({
      recordData: authors.flatMap((author, i) =>
        Array.from({ length: 10 }, (_, j) => ({
          scope: { ...META, author },
          path: `p${j}`,
          cursor: cursorOf(i, j),
          data: { n: j },
        })),
      ),
    });

    expect(stamp).toBe(2);
    expect(writes('paths')).toBe(100);
    expect(writes('scopes')).toBe(10);
    expect(writes('meta')).toBe(1);
  });

  it('keys entries by scope id and path and stores each as a short tuple', async () => {
    const name = nextName();
    const store = open(name);
    await store.commit({
      applyRuns: [runWith(0, 2, [rec('a', 1, 'h'), tomb('b', 2)]), runOf(0, 3, { ...META, author: 'bob' })],
    });
    store.close();

    const raw = new Dexie(name);
    await raw.open();
    const scopes = await raw.table('scopes').toArray();
    const keys = await raw.table('paths').toCollection().primaryKeys();
    const values = await raw.table('paths').toArray();
    raw.close();

    expect(scopes).toEqual([
      { id: 1, ...META, coverage: [{ tail: c(0), head: c(2) }], stamp: 1 },
      { id: 2, ...META, author: 'bob', coverage: [{ tail: c(0), head: c(3) }], stamp: 1 },
    ]);
    expect(keys).toEqual([
      [1, 'a'],
      [1, 'b'],
      [2, 'a'],
    ]);
    expect(values).toEqual([
      [1, c(1), 1, 'h', { n: 1 }],
      [0, c(2), 1],
      [1, c(3), 1, undefined, { n: 3 }],
    ]);
  });

  it('reads many scopes at once, each as a read of its own gives it', async () => {
    const store = open(nextName());
    const other = { ...META, author: 'bob' };
    const missing = { ...META, group: 'graph' };
    await store.commit({ applyRuns: [runWith(0, 10, [rec('a', 4), tomb('b', 7)]), runOf(0, 3, other)] });
    const asked = [other, missing, META, other];
    const each: MergedRuns<Payload>[] = [];
    for (const scope of asked) each.push(await store.readScope(scope));

    const read = await store.readScopes(asked);

    expect(read).toEqual(each);
    expect(await store.readScopes([])).toEqual([]);
  });

  it('tells no live query of the page of its writes: nothing observes the index through Dexie', async () => {
    const store = open(nextName());
    // Made before listening: a database's creation tells of every table once, whatever its middleware.
    await store.readScope(META);
    const told: unknown[] = [];
    const listen = (parts: unknown) => told.push(parts);
    Dexie.on('storagemutated', listen);
    try {
      await store.commit({ applyRuns: [runWith(0, 10, [rec('a', 4), tomb('b', 7)])] });
      await store.commit({ recordData: [{ scope: META, path: 'a', cursor: c(4), data: { n: 4 } }] });
    } finally {
      Dexie.on('storagemutated').unsubscribe(listen);
    }
    expect(told).toEqual([]);
  });

  it("reads many scopes' paths at once, each as a read of its own gives it", async () => {
    const store = open(nextName());
    const other = { ...META, author: 'bob' };
    const missing = { ...META, group: 'graph' };
    await store.commit({ applyRuns: [runWith(0, 10, [rec('a', 4), tomb('b', 7)]), runOf(0, 3, other)] });
    const asked = [
      { scope: other, paths: ['a', 'z'] },
      { scope: missing, paths: ['a'] },
      { scope: META, paths: ['b', 'a', 'c'] },
      { scope: other, paths: [] },
    ];
    const each = [];
    for (const { scope, paths } of asked) each.push(await store.readPaths(scope, paths));

    expect(await store.readPathsOf(asked)).toEqual(each);
    expect(await store.readPathsOf([])).toEqual([]);
  });

  it('reads entries and coverage back after closing and reopening the database', async () => {
    const name = nextName();
    const first = open(name);
    // Above 2^53, where a cursor that went through a JS number would lose its low bits.
    const big = BigInt('9007199254740993');
    const run: Run<Payload> = {
      ...META,
      tail: big,
      head: MAX_CURSOR,
      entries: [
        { kind: 'record', path: 'a', cursor: big + BigInt(1), hash: 'h', data: { n: 1 } },
        { kind: 'tombstone', path: 'b', cursor: MAX_CURSOR },
      ],
    };
    await first.commit({
      applyRuns: [runOf(0, 2), run],
      userHomeservers: [{ user: 'alice', value: { homeserver: 'hs1', signedAt: 3, resolvedAt: 5 } }],
      homeserverStates: [
        {
          homeserver: 'hs1',
          patch: { highWater: { cursor: MAX_CURSOR, author: 'alice', event: { type: 'DEL', path: 'b' } } },
        },
      ],
      scopeMembers: [{ seed: 'alice', members: new Map([['alice', 0]]) }],
    });
    first.close();

    const second = open(name);

    const scope = await second.readScope(META);
    expect(scope).toEqual(mergeRuns([runOf(0, 2), run]));
    expect(await second.readCoverage(META)).toEqual([
      { tail: c(0), head: c(2) },
      { tail: big, head: MAX_CURSOR },
    ]);
    // The newer run wins path a, so the lower range exports empty.
    expect(await second.exportRuns(META)).toEqual([runWith(0, 2, []), run]);
    expect([...scope.entries.values()].map((entry) => entry.cursor.toString())).toEqual([
      '9007199254740994',
      '18446744073709551615',
    ]);
    expect(scope.trusted?.tail === big && scope.trusted.head === MAX_CURSOR).toBe(true);
    expect(await second.listScopes()).toEqual([META]);
    expect(await second.readUserHomeserver('alice')).toEqual({ homeserver: 'hs1', signedAt: 3, resolvedAt: 5 });
    expect(await second.readHomeserverState('hs1')).toEqual({
      ...EMPTY_HOMESERVER_STATE,
      highWater: { cursor: MAX_CURSOR, author: 'alice', event: { type: 'DEL', path: 'b' } },
    });
    expect(await second.readScopeMembers('alice')).toEqual(new Map([['alice', 0]]));
  });

  it('keeps meta values across a reopen, null for a key never written', async () => {
    const name = nextName();
    const first = open(name);
    await first.writeMeta('writer', 'w1');
    await first.writeMeta('writer', 'w2');
    first.close();

    const second = open(name);

    expect(await second.readMeta('writer')).toBe('w2');
    expect(await second.readMeta('other')).toBeNull();
  });

  it('runs the store benchmark on a small fill', async () => {
    const store = createIdbStore<BenchPayload>(nextName());
    try {
      const timings = await benchIndexStore(() => store, { users: 4, recordsPerUser: 10, usersPerCommit: 3 });

      expect(timings).toMatchObject({ records: 40, scopes: 8 });
      expect(await store.listScopes()).toHaveLength(8);
    } finally {
      await store.destroy();
    }
  });

  it('keeps the stores of two generations of one account apart', async () => {
    const older = open(storeName('gen-test-', 'alice', 5));
    const current = open(storeName('gen-test-', 'alice'));
    await older.commit({ applyRuns: [runOf(0, 2)] });
    await older.writeMeta('writer', 'old');

    expect(await current.listScopes()).toEqual([]);
    expect(await current.readMeta('writer')).toBeNull();
  });

  it.each<[string, (name: string) => Promise<void>]>([
    ['deleted', (name) => Dexie.delete(name)],
    [
      'upgraded',
      async (name) => {
        const later = new Dexie(name);
        later.version(2).stores({ meta: 'key' });
        await later.open();
        later.close();
      },
    ],
  ])('fails every call once its database is %s under it, never opening an empty one', async (_, change) => {
    const name = nextName();
    const store = open(name);
    await store.commit({ applyRuns: [runOf(0, 2)] });
    await store.writeMeta('writer', 'w1');

    await change(name);

    await expect(store.readMeta('writer')).rejects.toThrow();
    await expect(store.listScopes()).rejects.toThrow();
    await expect(store.writeMeta('writer', 'w2')).rejects.toThrow();
  });

  it('fails a runtime whose database is deleted under it: the status says so and no crawl reads on', async () => {
    const name = nextName();
    const store = createIdbStore<Post>(name);
    const network = new FakeNetwork().addHomeserver('hs1');
    for (const user of ['alice', 'bob']) network.addUser(user, 'hs1');
    network.put('alice', `${FOLLOWS}bob`);
    network.putJson('bob', postPath(DAY_MS), { text: 'bob' });
    const { transport, state } = tracked(network);
    const time = fakeTime(NOW);
    const runtime = createIndexerRuntime({
      transport,
      store,
      domain: testDomain,
      now: () => time.clock.now,
      schedule: time.schedule,
    });
    runtime.start('alice');
    await runtime.refresh();
    const reads = state.reads.length;

    await Dexie.delete(name);
    await expect(runtime.refresh()).rejects.toThrow();
    await expect(runtime.ensureUser('bob')).rejects.toThrow();
    for (let i = 0; i < 20 && runtime.status().state === 'syncing'; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    expect(runtime.status()).toMatchObject({ state: 'error', lastError: expect.any(Error) });
    expect(state.reads.length).toBe(reads);
    expect(await Dexie.getDatabaseNames()).not.toContain(name);
    runtime.stop();
  });

  it('starts empty after destroy', async () => {
    const name = nextName();
    const first = open(name);
    await first.commit({ applyRuns: [runOf(0, 2)] });
    await first.destroy();

    expect(await open(name).listScopes()).toEqual([]);
  });
});
