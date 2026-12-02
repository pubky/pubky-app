// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DAY_MS, FOLLOWS, NOW, type Post, postPath, POSTS, testDomain } from './crawler.fixtures';
import { FakeNetwork, isMarkCheck } from './fakeNetwork';
import { createIndexerRuntime } from './indexer';
import { indexState } from './indexState';
import { createMemoryStore } from './memoryStore';
import { createTabs, fakeTime, tracked } from './runtime.fixtures';
import type { Coordination, RuntimeOptions } from './runtime.types';
import type { IndexerTransport } from './transport.types';

const INTERVAL = 60 * 1000;

/** alice follows bob, who posted daily for 40 days; carol is outside her scope. */
function world() {
  const network = new FakeNetwork().addHomeserver('hs1');
  for (const user of ['alice', 'bob', 'carol']) network.addUser(user, 'hs1');
  network.put('alice', `${FOLLOWS}bob`);
  for (let day = 40; day >= 1; day -= 1) {
    network.putJson('bob', postPath(day * DAY_MS), { text: `bob ${day} ${'x'.repeat(200)}` });
  }
  network.putJson('carol', postPath(DAY_MS), { text: 'carol' });
  return { network, store: createMemoryStore<Post>(), time: fakeTime(NOW) };
}

type World = ReturnType<typeof world>;

function runtimeOf(w: World, coordination?: Coordination, options?: Partial<RuntimeOptions>) {
  const { transport, state } = tracked(w.network);
  const runtime = createIndexerRuntime({
    transport,
    store: w.store,
    domain: testDomain,
    now: () => w.time.clock.now,
    schedule: w.time.schedule,
    coordination,
    options,
  });
  return { runtime, state };
}

const graphReads = (state: ReturnType<typeof tracked>['state'], user: string) =>
  state.reads.filter(
    (read) => !read.reverse && !isMarkCheck(read) && read.paths.includes(FOLLOWS) && read.users.includes(user),
  ).length;

describe('hold', () => {
  it('starts no scope sync while held, runs what someone waits for, and syncs once released', async () => {
    const w = world();
    const { runtime, state } = runtimeOf(w);
    runtime.hold(true);
    runtime.start('alice');
    await w.time.advance(0);

    expect(graphReads(state, 'alice')).toBe(0);
    expect(runtime.status()).toMatchObject({ held: true, state: 'idle', firstSyncPending: true });
    expect(indexState({ ...runtime.status(), answering: true }, { online: true })).toBe('paused');

    // A page still loads what it shows.
    await runtime.ensureUser('carol');
    expect(graphReads(state, 'carol')).toBe(1);
    await w.time.advance(5 * INTERVAL);
    expect(graphReads(state, 'alice')).toBe(0);

    runtime.hold(false);
    await w.time.advance(0);
    expect(graphReads(state, 'alice')).toBe(1);
    expect(runtime.status()).toMatchObject({ held: false, firstSyncPending: false });
    expect(runtime.log().map(({ kind }) => kind)).toEqual(expect.arrayContaining(['held']));
    runtime.stop();
  });

  it('stops a running sync and fill when held, fetching nothing more, and reads on once released', async () => {
    const w = world();
    let gets = 0;
    let slow = true;
    const waiting: Array<() => void> = [];
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => w.network.resolveHomeserver(user),
      readEvents: (request) => w.network.readEvents(request),
      indexFiles: w.network.indexFiles,
      getPublic: async (request) => {
        gets += 1;
        if (slow) await new Promise<void>((resolve) => waiting.push(resolve));
        return w.network.getPublic(request);
      },
    };
    const runtime = createIndexerRuntime({
      transport,
      store: w.store,
      domain: testDomain,
      now: () => w.time.clock.now,
      schedule: w.time.schedule,
    });
    runtime.start('alice');
    for (let i = 0; i < 50 && gets === 0; i += 1) await w.time.advance(100);
    expect(gets).toBeGreaterThan(0);

    runtime.hold(true);
    slow = false;
    waiting.splice(0).forEach((release) => release());
    const held = gets;
    await w.time.advance(5 * INTERVAL);

    expect(gets).toBe(held);
    expect(indexState({ ...runtime.status(), answering: true }, { online: true })).toBe('paused');

    runtime.hold(false);
    await w.time.advance(INTERVAL);
    expect(gets).toBeGreaterThan(held);
    expect(runtime.status()).toMatchObject({ held: false, firstSyncPending: false, bodiesPending: false });
    runtime.stop();
  });

  it('holds the crawling tab for every tab: the others still get their requests answered', async () => {
    const w = world();
    const tabs = createTabs();
    const first = runtimeOf(w, tabs.join());
    first.runtime.start('alice');
    await w.time.advance(0);
    const second = runtimeOf(w, tabs.join());
    second.runtime.start('alice');
    for (const { runtime } of [first, second]) runtime.hold(true);
    const synced = graphReads(first.state, 'alice');

    await second.runtime.ensureUser('carol');
    await w.time.advance(5 * INTERVAL);

    expect(graphReads(first.state, 'carol')).toBe(1);
    expect(graphReads(first.state, 'alice')).toBe(synced);
    expect(second.runtime.status()).toMatchObject({ held: true, reader: 'tab' });
    for (const { runtime } of [first, second]) runtime.stop();
  });
});

describe('storage limit in the status', () => {
  it('reports what the limit keeps, in the crawling tab and, from the store, in the others', async () => {
    const w = world();
    const tabs = createTabs();
    const options = { crawler: { storageLimitBytes: 3000 } };
    const first = runtimeOf(w, tabs.join(), options);
    first.runtime.start('alice');
    await w.time.advance(0);

    const kept = first.runtime.status().storage;
    expect(kept).toMatchObject({ limitBytes: 3000, overBytes: 0 });
    expect(kept?.keptFromMs).toBeGreaterThan(NOW - 30 * DAY_MS);
    expect(first.runtime.log().some(({ kind }) => kind === 'trimmed')).toBe(true);

    const second = runtimeOf(w, tabs.join(), options);
    second.runtime.start('alice');
    await w.time.advance(0);
    expect(second.runtime.status().storage).toEqual(kept);
    for (const { runtime } of [first, second]) runtime.stop();
  });

  it('reports none without a limit', async () => {
    const w = world();
    const { runtime } = runtimeOf(w);
    runtime.start('alice');
    await w.time.advance(0);
    expect(runtime.status().storage).toBeNull();
    expect(w.network.liveOf('bob', [POSTS]).size).toBe(40);
    runtime.stop();
  });
});
