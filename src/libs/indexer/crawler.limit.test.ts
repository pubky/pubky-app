// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createCrawler, storageKey } from './crawler';
import { ACTIVITY, DAY_MS, FOLLOWS, GRAPH, NOW, type Post, postPath, POSTS, testDomain } from './crawler.fixtures';
import type { CrawlerOptions } from './crawler.types';
import { CURSOR_ZERO } from './cursor';
import { FakeNetwork } from './fakeNetwork';
import { createMemoryStore } from './memoryStore';
import { entryBytes } from './retention';
import type { IndexStore, ScopeKey } from './store.types';
import { buildTimeTable, estimateMs } from './timeTable';
import type { IndexerTransport } from './transport.types';

const HOUR_MS = 60 * 60 * 1000;

/** alice follows bob, bob follows carol, who follows no one: hops 0, 1 and 2. Each posted daily for `days` days, the newest an hour ago. */
function world(days = 60) {
  const network = new FakeNetwork().addHomeserver('hs1');
  for (const user of ['alice', 'bob', 'carol']) network.addUser(user, 'hs1');
  network.put('alice', `${FOLLOWS}bob`);
  network.put('bob', `${FOLLOWS}carol`);
  for (let day = days; day >= 1; day -= 1) {
    for (const user of ['alice', 'bob', 'carol']) {
      network.putJson(user, postPath(day * DAY_MS - HOUR_MS), { text: `${user} ${day} ${'x'.repeat(200)}` });
    }
  }
  const store = createMemoryStore<Post>();
  const transport: IndexerTransport = {
    resolveHomeserver: (user) => network.resolveHomeserver(user),
    readEvents: (request) => network.readEvents(request),
    getPublic: (request) => network.getPublic(request),
    indexFiles: network.indexFiles,
  };
  const crawlerOf = (options: Partial<CrawlerOptions> = {}, on: IndexStore<Post> = store) =>
    createCrawler<Post>({
      transport,
      store: on,
      domain: testDomain,
      now: () => NOW,
      sleep: async () => undefined,
      options,
    });
  return { network, store, crawlerOf };
}

const activity = (author: string): ScopeKey => ({ author, homeserver: 'hs1', group: ACTIVITY });
const graph = (author: string): ScopeKey => ({ author, homeserver: 'hs1', group: GRAPH });

/** What the store holds, by the measure the limit counts. */
async function used(store: IndexStore<Post>): Promise<number> {
  let bytes = 0;
  for (const scope of await store.listScopes()) {
    for (const entry of (await store.readScope(scope)).entries.values()) bytes += entryBytes(entry);
  }
  return bytes;
}

/** The time the homeserver's stored clock places at the tail of the scope's top range. */
async function tailMs(store: IndexStore<Post>, scope: ScopeKey): Promise<number | null> {
  const [range] = (await store.readCoverage(scope)).slice(-1);
  if (range === undefined) return null;
  const { clock } = await store.readHomeserverState('hs1');
  return estimateMs(buildTimeTable(clock, NOW), range.tail);
}

/** Newest-first stream reads since `from`: a sync over a store read down to its window start makes none. */
const readsBelow = (network: FakeNetwork, from: number) => network.reads.slice(from).filter(({ reverse }) => reverse);

describe('storage limit', () => {
  it('cuts nothing and says nothing without a limit', async () => {
    const { store, crawlerOf } = world();
    const crawler = crawlerOf();
    await crawler.syncScope('alice');

    expect(crawler.storageUse()).toBeNull();
    expect(await store.readMeta?.(storageKey('alice'))).toBeNull();
    expect(await tailMs(store, activity('carol'))).toBeLessThanOrEqual(NOW - 30 * DAY_MS);
  });

  it('shortens the window for everyone when the window alone is over it, and holds less than the limit', async () => {
    const { store, crawlerOf } = world();
    await crawlerOf().syncScope('alice');
    const whole = await used(store);
    const limitBytes = Math.floor(whole / 2);
    const crawler = crawlerOf({ storageLimitBytes: limitBytes });

    await crawler.syncScope('alice');

    const use = crawler.storageUse();
    expect(use).toMatchObject({ limitBytes, overBytes: 0 });
    expect(use?.keptFromMs).toBeGreaterThan(NOW - 30 * DAY_MS);
    expect(use?.keptFromMs ?? 0).toBeLessThan(NOW);
    expect(await used(store)).toBeLessThanOrEqual(limitBytes);
    expect(use?.usedBytes).toBe(await used(store));
    // Every member is cut at the same start, the graph never.
    for (const author of ['alice', 'bob', 'carol']) {
      const tail = await tailMs(store, activity(author));
      expect(tail).not.toBeNull();
      expect(Math.abs((tail ?? 0) - ((use?.keptFromMs ?? 0) - HOUR_MS))).toBeLessThan(DAY_MS);
    }
    for (const author of ['alice', 'bob']) expect((await store.readCoverage(graph(author)))[0]?.tail).toBe(CURSOR_ZERO);
    expect(JSON.parse((await store.readMeta?.(storageKey('alice'))) ?? 'null')).toEqual(use);
  });

  it('reads nothing again below where it cut, in this crawler or one started on the same store', async () => {
    const { network, store, crawlerOf } = world();
    await crawlerOf().syncScope('alice');
    const limitBytes = Math.floor((await used(store)) / 2);
    await crawlerOf({ storageLimitBytes: limitBytes }).syncScope('alice');
    const cut = await used(store);
    const reads = network.reads.length;

    const next = crawlerOf({ storageLimitBytes: limitBytes });
    await next.syncScope('alice');
    await next.syncScope('alice');

    expect(readsBelow(network, reads)).toEqual([]);
    expect(await used(store)).toBe(cut);
  });

  it('removes history below the window first, the farthest hop first, before it shortens the window', async () => {
    const { store, crawlerOf } = world();
    const crawler = crawlerOf({ sliceLimit: 10 });
    await crawler.syncScope('alice');
    for (const author of ['bob', 'carol']) await crawler.backfill(author, ACTIVITY, 3);
    const carolBelow = (await tailMs(store, activity('carol'))) ?? 0;
    expect(carolBelow).toBeLessThan(NOW - 31 * DAY_MS);
    const whole = await used(store);
    // Room for all but a little: carol's history alone covers it.
    const limited = crawlerOf({ storageLimitBytes: whole - 500 });

    await limited.syncScope('alice');

    expect(limited.storageUse()?.keptFromMs).toBeNull();
    expect(await tailMs(store, activity('bob'))).toBeLessThan(NOW - 31 * DAY_MS);
    const carol = (await tailMs(store, activity('carol'))) ?? 0;
    expect(carol).toBeGreaterThan(NOW - 32 * DAY_MS);
    expect(carol).toBeLessThanOrEqual(NOW - 30 * DAY_MS);
  });

  it('grows the window back when the limit leaves room, reading further back', async () => {
    const { network, store, crawlerOf } = world();
    await crawlerOf().syncScope('alice');
    const whole = await used(store);
    const small = crawlerOf({ storageLimitBytes: Math.floor(whole / 3) });
    await small.syncScope('alice');
    const shortened = small.storageUse()?.keptFromMs ?? 0;
    const reads = network.reads.length;

    const roomy = crawlerOf({ storageLimitBytes: whole * 2 });
    await roomy.syncScope('alice');
    // The first sync reads down to the start the last one left, then moves it back by what the room holds.
    const grown = roomy.storageUse()?.keptFromMs ?? null;
    expect(grown === null || grown < shortened).toBe(true);
    await roomy.syncScope('alice');

    expect(readsBelow(network, reads).length).toBeGreaterThan(0);
    expect((await tailMs(store, activity('carol'))) ?? NOW).toBeLessThan(shortened - HOUR_MS);
  });

  it('cuts nothing of a member someone visits: the visit ends by its own limit', async () => {
    const { store, crawlerOf } = world();
    await crawlerOf().syncScope('alice');
    const limited = crawlerOf({ storageLimitBytes: Math.floor((await used(store)) / 2) });
    await limited.visit('alice', [{ author: 'bob', group: null, paths: [], kind: 'user', at: NOW }]);
    const bobBefore = await tailMs(store, activity('bob'));

    await limited.syncScope('alice');

    expect(await tailMs(store, activity('bob'))).toBe(bobBefore);
    expect((await tailMs(store, activity('carol'))) ?? 0).toBeGreaterThan(NOW - 30 * DAY_MS);
  });

  it('reads the whole window again once the limit is gone', async () => {
    const { store, crawlerOf } = world();
    await crawlerOf().syncScope('alice');
    await crawlerOf({ storageLimitBytes: Math.floor((await used(store)) / 3) }).syncScope('alice');

    const unlimited = crawlerOf();
    await unlimited.syncScope('alice');

    expect(unlimited.storageUse()).toBeNull();
    expect(await tailMs(store, activity('carol'))).toBeLessThanOrEqual(NOW - 30 * DAY_MS);
  });

  it('says what stays over a limit below what it may never cut, the graph', async () => {
    const { store, crawlerOf } = world();
    const crawler = crawlerOf({ storageLimitBytes: 1 });

    await crawler.syncScope('alice');

    const use = crawler.storageUse();
    expect(use?.overBytes).toBeGreaterThan(0);
    for (const author of ['alice', 'bob']) expect((await store.readCoverage(graph(author)))[0]?.tail).toBe(CURSOR_ZERO);
    expect(use?.usedBytes).toBe(await used(store));
  });

  it('ignores what a sync kept under another limit', async () => {
    const { network, store, crawlerOf } = world();
    await crawlerOf().syncScope('alice');
    await crawlerOf({ storageLimitBytes: Math.floor((await used(store)) / 3) }).syncScope('alice');
    const reads = network.reads.length;

    // A limit as large as everything: what the smaller one kept says nothing of it, so the window is read whole.
    const other = crawlerOf({ storageLimitBytes: 10 * (await used(store)) });
    await other.syncScope('alice');

    expect(readsBelow(network, reads).length).toBeGreaterThan(0);
    expect(await tailMs(store, activity('carol'))).toBeLessThanOrEqual(NOW - 30 * DAY_MS);
    expect(network.liveOf('carol', [POSTS]).size).toBe(60);
  });
});
