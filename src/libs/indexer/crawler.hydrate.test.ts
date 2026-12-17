// @vitest-environment node
import v8 from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { createCrawler } from './crawler';
import {
  ACTIVITY,
  DAY_MS,
  FOLLOWS,
  NOW,
  type Post,
  postPath,
  servedData,
  taggedDomain,
  TAGS,
  testDomain,
} from './crawler.fixtures';
import type { HydrateResult } from './crawler.types';
import { FakeNetwork } from './fakeNetwork';
import { HomeserverUnreachableError } from './indexer.errors';
import type { Entry, Run } from './indexer.types';
import { createMemoryStore } from './memoryStore';
import type { IndexStore } from './store.types';
import type { IndexerTransport } from './transport.types';

const HOUR_MS = 60 * 60 * 1000;

/** A full collection, from Node's own `gc` turned on for this process. */
function collectGarbage() {
  v8.setFlagsFromString('--expose-gc');
  (runInNewContext('gc') as () => void)();
}
const SCOPE = { author: 'alice', homeserver: 'hs1', group: ACTIVITY };

const dataless = (run: Run<Post>): Run<Post> => ({
  ...run,
  entries: run.entries.map((entry): Entry<Post> => (entry.kind === 'record' ? { ...entry, data: undefined } : entry)),
});

/** alice's three posts, synced by one device and copied without data into another device's store. */
async function setup(homeserverConcurrency = 1) {
  const network = new FakeNetwork().addHomeserver('hs1').addUser('alice', 'hs1');
  const paths = [1, 2, 3].map((k) => postPath(k * HOUR_MS));
  for (const path of paths) network.putJson('alice', path, { text: path });
  const synced = createMemoryStore<Post>();
  await createCrawler({ transport: network, store: synced, domain: testDomain, now: () => NOW }).syncScope('alice');
  const store = createMemoryStore<Post>();
  await store.commit({ applyRuns: (await synced.exportRuns(SCOPE)).map(dataless) });
  await store.commit({
    userHomeservers: [{ user: 'alice', value: { homeserver: 'hs1', signedAt: 1, resolvedAt: NOW } }],
  });
  await store.commit({ scopeMembers: [{ seed: 'alice', members: new Map([['alice', 0]]) }] });
  const fetched: string[] = [];
  const priorities: string[] = [];
  const clock = { now: NOW };
  const crawler = createCrawler({
    transport: {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: (request) => network.readEvents(request),
      getPublic: (request) => {
        fetched.push(request.path);
        priorities.push(request.priority);
        return network.getPublic(request);
      },
      indexFiles: network.indexFiles,
    },
    store,
    domain: testDomain,
    now: () => clock.now,
    sleep: async (ms) => {
      clock.now += ms;
    },
    options: { homeserverConcurrency },
  });
  return { network, paths, synced, store, crawler, fetched, priorities, clock };
}

describe('createCrawler hydrate', () => {
  it('fetches the bodies of records without data, newest cursor first', async () => {
    const { paths, synced, store, crawler, fetched } = await setup();

    expect(await crawler.hydrate()).toMatchObject({ fetched: 3, remaining: 0, failedHomeservers: [] });
    expect(fetched).toEqual([...paths].reverse());
    expect(await store.exportRuns(SCOPE)).toEqual(await synced.exportRuns(SCOPE));
  });

  it('asks for its files as idle reads, so a transport can send them behind the page’s own requests', async () => {
    const { crawler, priorities } = await setup();

    await crawler.hydrate();

    expect(priorities).toEqual(['idle', 'idle', 'idle']);
  });

  it('starts its files and commits them only in idle periods of the host, so the page goes first', async () => {
    const idle: Array<() => void> = [];
    vi.stubGlobal('requestIdleCallback', (callback: () => void) => idle.push(callback));
    vi.stubGlobal('cancelIdleCallback', () => undefined);
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    try {
      const { store, crawler, fetched } = await setup(4);
      const unfilled = async () => (await store.readUnfilled()).items.length;
      let done = false;
      const filling = crawler.hydrate().finally(() => {
        done = true;
      });

      // Never idle: nothing starts.
      await wait(300);
      expect(fetched).toEqual([]);
      expect(idle.length).toBeGreaterThan(0);

      // The idle periods the fetches waited for: the files come, and their commit waits for the next one.
      for (const callback of idle.splice(0)) callback();
      await wait(300);
      expect(fetched).toHaveLength(3);
      expect(await unfilled()).toBe(3);
      expect(done).toBe(false);

      while (!done) {
        for (const callback of idle.splice(0)) callback();
        await wait(0);
      }
      expect(await filling).toMatchObject({ fetched: 3, remaining: 0 });
      expect(await unfilled()).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps a record whose file answers 404 to fill, asking again after a minute, then two, and fills it once it answers', async () => {
    const { network, paths, store, crawler, clock } = await setup();
    const bytes = await network.getPublic({
      homeserver: 'hs1',
      author: 'alice',
      path: paths[0],
      priority: 'foreground',
    });
    network.overrideFile('alice', paths[0], null);

    expect(await crawler.hydrate()).toEqual({
      fetched: 2,
      remaining: 1,
      failedHomeservers: ['hs1'],
      absent: [{ homeserver: 'hs1', missing: 1, mismatched: 0 }],
    });
    const requests = crawler.stats().bodyRequests;
    expect(await crawler.hydrate()).toMatchObject({ fetched: 0, remaining: 1, failedHomeservers: ['hs1'] });
    expect(crawler.stats().bodyRequests).toBe(requests);
    clock.now += 60 * 1000;
    expect(await crawler.hydrate()).toMatchObject({ fetched: 0, remaining: 1, failedHomeservers: ['hs1'] });
    expect(crawler.stats().bodyRequests).toBe(requests + 1);
    expect((await servedData(store, 'alice', 'hs1', ACTIVITY)).get(paths[0])).toBeUndefined();

    network.overrideFile('alice', paths[0], bytes);
    clock.now += 60 * 1000;
    expect(await crawler.hydrate()).toMatchObject({ fetched: 0, remaining: 1, failedHomeservers: ['hs1'] });
    clock.now += 60 * 1000;
    expect(await crawler.hydrate()).toMatchObject({ fetched: 1, remaining: 0, failedHomeservers: [] });
    expect((await servedData(store, 'alice', 'hs1', ACTIVITY)).get(paths[0])).toEqual({ text: paths[0] });
  });

  it('keeps a file with other bytes than its event wrote out of the store, asking again as for a 404', async () => {
    const { network, paths, store, crawler, clock } = await setup();
    const bytes = await network.getPublic({
      homeserver: 'hs1',
      author: 'alice',
      path: paths[0],
      priority: 'foreground',
    });
    network.overrideFile('alice', paths[0], new TextEncoder().encode(JSON.stringify({ text: 'not what was logged' })));

    expect(await crawler.hydrate()).toEqual({
      fetched: 2,
      remaining: 1,
      failedHomeservers: ['hs1'],
      absent: [{ homeserver: 'hs1', missing: 0, mismatched: 1 }],
    });
    expect((await servedData(store, 'alice', 'hs1', ACTIVITY)).get(paths[0])).toBeUndefined();
    network.overrideFile('alice', paths[0], bytes);
    clock.now += 60 * 1000;
    expect(await crawler.hydrate()).toMatchObject({ fetched: 1, remaining: 0, failedHomeservers: [] });
    expect((await servedData(store, 'alice', 'hs1', ACTIVITY)).get(paths[0])).toEqual({ text: paths[0] });
  });

  it('reads each file on the homeserver whose log named its record, never where its author points now', async () => {
    const { network, paths, store, crawler, fetched } = await setup();
    // alice moved and wrote the path again there; this store still reads her where her records came from.
    network.addHomeserver('hs2').addUser('alice', 'hs2');
    network.putJson('alice', paths[0], { text: 'on hs2' });

    expect(await crawler.hydrate()).toMatchObject({ fetched: 3, remaining: 0, failedHomeservers: [] });
    expect(fetched).toHaveLength(3);
    const data = await servedData(store, 'alice', 'hs1', ACTIVITY);
    expect(paths.map((path) => data.get(path))).toEqual(paths.map((text) => ({ text })));
  });

  it('leaves the records of a failing homeserver for a later call, naming it', async () => {
    const { network, store, crawler } = await setup();
    network.setDown('hs1', true);

    expect(await crawler.hydrate()).toMatchObject({ fetched: 0, remaining: 3, failedHomeservers: ['hs1'] });
    expect((await store.readUnfilled()).items).toHaveLength(3);
    network.setDown('hs1', false);
    expect(await crawler.hydrate()).toMatchObject({ fetched: 0, remaining: 3, failedHomeservers: ['hs1'] });
  });

  it('fails a file that keeps failing while its homeserver answers the others alone, fetching the rest', async () => {
    // Requests run side by side, so the others answer while the one fails.
    const { network, paths, store, crawler, fetched } = await setup(3);
    const transport = network.getPublic.bind(network);
    network.getPublic = async (request) => {
      if (request.path === paths[1]) throw new HomeserverUnreachableError('hs1');
      return transport(request);
    };

    const result = await crawler.hydrate();

    // The other two files are in; the failing one stays listed, asked again later, its homeserver not failed.
    expect(result).toMatchObject({ fetched: 2, remaining: 1 });
    expect((await store.readUnfilled()).items.map(({ record }) => record.path)).toEqual([paths[1]]);
    expect(fetched.filter((path) => path !== paths[1])).toHaveLength(2);
    expect((await store.readHomeserverState('hs1')).failure).toBeNull();
  });

  it('takes a file a sync found unusable off the list in its own commit, so no fill asks for it again', async () => {
    const network = new FakeNetwork().addHomeserver('hs1').addUser('alice', 'hs1');
    const read = postPath(2 * HOUR_MS);
    const caughtUp = postPath(HOUR_MS);
    network.putJson('alice', read, { broken: true });
    const fetched: string[] = [];
    const store = createMemoryStore<Post>();
    const crawler = createCrawler({
      transport: {
        resolveHomeserver: (user) => network.resolveHomeserver(user),
        readEvents: (request) => network.readEvents(request),
        getPublic: (request) => {
          fetched.push(request.path);
          return network.getPublic(request);
        },
        indexFiles: network.indexFiles,
      },
      store,
      domain: testDomain,
      now: () => NOW,
    });

    // Read newest first, then caught up from the head.
    await crawler.syncScope('alice');
    network.putJson('alice', caughtUp, { broken: true });
    await crawler.syncScope('alice');

    expect((await store.readUnfilled()).items).toEqual([]);
    expect(await crawler.hydrate()).toMatchObject({ fetched: 0, remaining: 0 });
    expect(fetched).toEqual([read, caughtUp]);
  });

  it('takes a file over the size cap off the list for good, failing nothing', async () => {
    const { network, paths, store, crawler, clock } = await setup();
    network.overrideFile('alice', paths[0], 'too-large');

    expect(await crawler.hydrate()).toMatchObject({ fetched: 2, remaining: 0, failedHomeservers: [] });
    expect((await store.readUnfilled()).items).toEqual([]);
    const requests = crawler.stats().bodyRequests;
    clock.now += 60 * 60 * 1000;
    expect(await crawler.hydrate()).toMatchObject({ fetched: 0, remaining: 0, failedHomeservers: [] });
    expect(crawler.stats().bodyRequests).toBe(requests);
    expect((await servedData(store, 'alice', 'hs1', ACTIVITY)).get(paths[0])).toBeUndefined();

    // A later write of the path is another record, fetched as any.
    network.putJson('alice', paths[0], { text: 'small again' });
    await crawler.syncScope('alice');
    await crawler.hydrate();
    expect((await servedData(store, 'alice', 'hs1', ACTIVITY)).get(paths[0])).toEqual({ text: 'small again' });
  });

  it('never asks for a record another writer replaced or dropped since, nor keeps its 404', async () => {
    const { network, paths, store, crawler, fetched, clock } = await setup();
    network.overrideFile('alice', paths[0], null);
    expect(await crawler.hydrate()).toMatchObject({ remaining: 1, failedHomeservers: ['hs1'] });
    // Another tab or a saved file deletes the path; this crawler never saw that commit.
    network.del('alice', paths[0]);
    const other = createCrawler({ transport: network, store, domain: testDomain, now: () => NOW });
    await other.syncScope('alice');
    fetched.length = 0;
    clock.now += 60 * 1000;

    expect(await crawler.hydrate()).toMatchObject({ fetched: 0, remaining: 0, failedHomeservers: [] });
    expect(fetched).toEqual([]);
  });

  it('fills thousands of tags a first sync commits slice by slice with work linear in them', async () => {
    const network = new FakeNetwork().addHomeserver('hs1').addUser('alice', 'hs1').addUser('bob', 'hs1');
    network.put('alice', `${FOLLOWS}bob`);
    const tags = 3000;
    for (let i = 0; i < tags; i += 1) network.putJson('bob', `${TAGS}t${i}`, { text: `t${i}` });
    network.putJson('bob', postPath(DAY_MS), { text: 'post' });
    const memory = createMemoryStore<Post>();
    const work = { scopeReads: 0, entriesRead: 0, commits: 0, gets: 0 };
    const store: IndexStore<Post> = {
      ...memory,
      readScope: async (scope) => {
        const merged = await memory.readScope(scope);
        work.scopeReads += 1;
        work.entriesRead += merged.entries.size;
        return merged;
      },
      commit: (batch) => {
        work.commits += 1;
        return memory.commit(batch);
      },
    };
    const crawler = createCrawler<Post>({
      transport: {
        resolveHomeserver: (user) => network.resolveHomeserver(user),
        readEvents: (request) => network.readEvents(request),
        getPublic: (request) => {
          work.gets += 1;
          return network.getPublic(request);
        },
        indexFiles: network.indexFiles,
      },
      store,
      domain: taggedDomain,
      now: () => NOW,
      sleep: async () => undefined,
      options: { windowMaxEntries: 2 * tags },
    });
    // As the runtime does: the fill starts at the first commit that leaves files, beside the sync.
    const fills: Promise<HydrateResult>[] = [];
    crawler.onCommit((_change, filesLeft) => {
      if (fills.length === 0 && filesLeft) fills.push(crawler.hydrate());
    });

    await crawler.syncScope('alice');
    await Promise.all(fills);
    expect(await crawler.hydrate()).toMatchObject({ remaining: 0 });

    const bob = await servedData(memory, 'bob', 'hs1', ACTIVITY);
    expect([...bob.values()].filter((data) => data !== undefined)).toHaveLength(tags + 1);
    // Each file fetched and committed once; no scope read again for what its commits left.
    expect(work.gets).toBe(tags + 1);
    expect(work.entriesRead).toBeLessThan(tags);
    expect(work.commits).toBeLessThan(tags + 100);
  });

  it('lists what each commit beside it wrote, not the scope’s whole backlog again at every commit', async () => {
    const network = new FakeNetwork().addHomeserver('hs1').addUser('alice', 'hs1').addUser('bob', 'hs1');
    network.put('alice', `${FOLLOWS}bob`);
    const tags = 1000;
    for (let i = 0; i < tags; i += 1) network.putJson('bob', `${TAGS}t${i}`, { text: `t${i}` });
    const memory = createMemoryStore<Post>();
    // Files listed by reads of the scopes commits named, apart from the fill’s reads of everything.
    let listed = 0;
    const store: IndexStore<Post> = {
      ...memory,
      readUnfilled: async (scopes, from) => {
        const page = await memory.readUnfilled(scopes, from);
        if (scopes !== undefined) listed += page.items.length;
        return page;
      },
    };
    const crawlerOf = (getPublic: IndexerTransport['getPublic']) =>
      createCrawler<Post>({
        transport: {
          resolveHomeserver: (user) => network.resolveHomeserver(user),
          readEvents: (request) => network.readEvents(request),
          getPublic,
          indexFiles: network.indexFiles,
        },
        store,
        domain: taggedDomain,
        now: () => NOW,
        sleep: async () => undefined,
        options: { windowMaxEntries: 2 * tags },
      });
    await crawlerOf((request) => network.getPublic(request)).syncScope('alice');
    // Each file takes a while, so the fill still runs through the syncs below.
    const crawler = crawlerOf(async (request) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return network.getPublic(request);
    });

    const fill = crawler.hydrate();
    for (let round = 0; round < 10; round += 1) {
      for (let i = 0; i < 5; i += 1) network.putJson('bob', `${TAGS}r${round}x${i}`, { text: 'new' });
      await crawler.syncScope('alice');
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const named = listed;
    expect(await fill).toMatchObject({ remaining: 0 });

    expect(named).toBeLessThan(500);
  }, 60_000);

  it('holds a few pages of the files a fill of thousands lists, never the list, fetching each once', async () => {
    const network = new FakeNetwork().addHomeserver('hs1').addUser('alice', 'hs1').addUser('bob', 'hs1');
    network.put('alice', `${FOLLOWS}bob`);
    const tags = 6000;
    for (let i = 0; i < tags; i += 1) network.putJson('bob', `${TAGS}t${i}`, { text: `t${i}` });
    const memory = createMemoryStore<Post>();
    // Every record the store hands out is watched: what the fill still holds of them outlives a collection.
    const handedOut: Array<WeakRef<object>> = [];
    let largestPage = 0;
    const store: IndexStore<Post> = {
      ...memory,
      readUnfilled: async (scopes, from) => {
        const page = await memory.readUnfilled(scopes, from);
        largestPage = Math.max(largestPage, page.items.length);
        for (const item of page.items) handedOut.push(new WeakRef(item));
        return page;
      },
    };
    const held: Array<() => void> = [];
    const fetched: string[] = [];
    const crawlerOf = (getPublic: IndexerTransport['getPublic']) =>
      createCrawler<Post>({
        transport: {
          resolveHomeserver: (user) => network.resolveHomeserver(user),
          readEvents: (request) => network.readEvents(request),
          getPublic,
          indexFiles: network.indexFiles,
        },
        store,
        domain: taggedDomain,
        now: () => NOW,
        sleep: async () => undefined,
        options: { windowMaxEntries: 2 * tags },
      });
    await crawlerOf((request) => network.getPublic(request)).syncScope('alice');
    const crawler = crawlerOf(async (request) => {
      await new Promise<void>((resolve) => held.push(resolve));
      fetched.push(request.path);
      return network.getPublic(request);
    });

    const fill = crawler.hydrate();
    // Every fetch it may make at once is out, held: the fill holds what it queued and nothing more.
    for (let quiet = 0, before = -1; held.length === 0 || quiet < 10; quiet = held.length === before ? quiet + 1 : 0) {
      before = held.length;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(held.length).toBeGreaterThan(0);
    expect(crawler.progress().files).toEqual({ done: 0, total: tags });
    await new Promise((resolve) => setTimeout(resolve, 0));
    collectGarbage();
    expect(handedOut.length).toBeGreaterThanOrEqual(tags);
    expect(handedOut.filter((ref) => ref.deref() !== undefined).length).toBeLessThan(tags / 4);
    expect(largestPage).toBeLessThanOrEqual(500);

    // Released, each file is fetched once, the newest first.
    while (fetched.length < tags) {
      for (const resolve of held.splice(0)) resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(await fill).toMatchObject({ fetched: tags, remaining: 0 });
    expect(new Set(fetched).size).toBe(tags);
    expect(fetched.slice(0, 3)).toEqual([`${TAGS}t${tags - 1}`, `${TAGS}t${tags - 2}`, `${TAGS}t${tags - 3}`]);
  }, 60_000);
});
