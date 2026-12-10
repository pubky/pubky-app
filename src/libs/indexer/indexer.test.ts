// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ACTIVITY, DAY_MS, FOLLOWS, GRAPH, NOW, type Post, postPath, POSTS, testDomain } from './crawler.fixtures';
import type { StoreChange } from './crawler.types';
import { CURSOR_ZERO } from './cursor';
import { FakeNetwork, isMarkCheck } from './fakeNetwork';
import { createIndexerRuntime } from './indexer';
import { createMemoryStore } from './memoryStore';
import { createTabs, fakeTime, settle, tracked, type TrackedRead } from './runtime.fixtures';
import type { Coordination, RuntimeOptions } from './runtime.types';
import { scopeId } from './store.helpers';
import type { ScopeKey } from './store.types';
import type { GetPublicRequest, IndexerTransport, ReadEventsRequest } from './transport.types';

/** What a commit tells it wrote of these paths: each one's entry after it. */
const wrote = (...paths: string[]) => new Map(paths.map((path) => [path, expect.objectContaining({ path })]));

const INTERVAL = 60 * 1000;
/** The reading tab tells the others what it knows at most this often. */
const REPORT = 1000;
const DEBOUNCE = 250;
const TTL = 5 * 60 * 1000;
const OUTSIDERS = ['carol', 'dave'];

/** alice follows bob; carol and dave are outside her scope. Everyone but alice posted once. */
function world(network: FakeNetwork = new FakeNetwork()) {
  network.addHomeserver('hs1');
  for (const user of ['alice', 'bob', 'carol', 'dave']) network.addUser(user, 'hs1');
  network.put('alice', `${FOLLOWS}bob`);
  for (const user of ['bob', 'carol', 'dave']) network.putJson(user, postPath(DAY_MS), { text: user });
  return { network, store: createMemoryStore<Post>(), time: fakeTime(NOW) };
}

type World = ReturnType<typeof world>;

function runtimeOf({ network, store, time }: World, coordination?: Coordination, options?: Partial<RuntimeOptions>) {
  const { transport, state } = tracked(network);
  const runtime = createIndexerRuntime({
    transport,
    store,
    domain: testDomain,
    now: () => time.clock.now,
    schedule: time.schedule,
    coordination,
    options,
  });
  return { runtime, state };
}

/** Scope syncs started: each opens with one forward read of alice's graph. */
const scopeSyncs = (reads: readonly TrackedRead[]) =>
  reads.filter(
    (read) => !read.reverse && !isMarkCheck(read) && read.paths.includes(FOLLOWS) && read.users.includes('alice'),
  ).length;

/** Whose crawl each forward crawl read served, in order and run-length collapsed: an outsider's name, else `scope`. */
function crawlOrder(reads: readonly TrackedRead[]): string[] {
  const order: string[] = [];
  for (const read of reads) {
    if (read.reverse || isMarkCheck(read)) continue;
    const label = read.users.length === 1 && OUTSIDERS.includes(read.users[0]) ? read.users[0] : 'scope';
    if (order[order.length - 1] !== label) order.push(label);
  }
  return order;
}

const idsOf = (scopes: readonly ScopeKey[]) => scopes.map(scopeId).sort();

/** Holds the next stream read naming a user until it is let through, or until its signal fires, as a fetch does. */
class GatedNetwork extends FakeNetwork {
  private held: string | null = null;
  private release: (() => void) | null = null;

  hold(user: string): void {
    this.held = user;
  }

  get holding(): boolean {
    return this.release !== null;
  }

  letThrough(): void {
    const release = this.release;
    this.release = null;
    release?.();
  }

  override async readEvents(request: ReadEventsRequest) {
    if (this.held !== null && request.users.some(({ user }) => user === this.held)) {
      this.held = null;
      await new Promise<void>((resolve, reject) => {
        this.release = resolve;
        request.signal?.addEventListener(
          'abort',
          () => {
            this.release = null;
            reject(new Error('read aborted'));
          },
          { once: true },
        );
      });
    }
    return super.readEvents(request);
  }
}

/** Holds every stream read naming one of `slow` until `release`, or until its signal fires, as a slow homeserver does. */
class SlowNetwork extends FakeNetwork {
  readonly slow = new Set<string>();
  readonly asked: string[][] = [];
  held = 0;
  peak = 0;
  private waiting: Array<() => void> = [];

  release(): void {
    const waiting = this.waiting;
    this.waiting = [];
    for (const go of waiting) go();
  }

  override async readEvents(request: ReadEventsRequest) {
    const users = request.users.map(({ user }) => user);
    this.asked.push(users);
    if (users.some((user) => this.slow.has(user))) {
      this.held += 1;
      this.peak = Math.max(this.peak, this.held);
      try {
        await new Promise<void>((resolve, reject) => {
          this.waiting.push(resolve);
          request.signal?.addEventListener('abort', () => reject(new Error('read aborted')), { once: true });
        });
      } finally {
        this.held -= 1;
      }
    }
    return super.readEvents(request);
  }
}

/** Everything the store serves for the seed: its members and every scope it holds, as merged. */
async function servedBy({ store }: World, seed: string) {
  const scopes = [...(await store.listScopes())].sort((a, b) => (scopeId(a) < scopeId(b) ? -1 : 1));
  const merged = await Promise.all(scopes.map((scope) => store.readScope(scope)));
  return { members: await store.readScopeMembers(seed), scopes: scopes.map(scopeId), merged };
}

describe('createIndexerRuntime loop', () => {
  it('syncs on start, then every interval, and not after stop', async () => {
    const w = world();
    const { runtime, state } = runtimeOf(w);

    runtime.start('alice');
    expect(runtime.status()).toMatchObject({ state: 'syncing', firstSyncPending: true });
    await settle();

    expect(scopeSyncs(state.reads)).toBe(1);
    expect(runtime.status()).toMatchObject({
      state: 'idle',
      seed: 'alice',
      lastSyncAt: NOW,
      lastError: null,
      firstSyncPending: false,
      asOf: NOW,
    });
    await w.time.advance(INTERVAL - 1);
    expect(scopeSyncs(state.reads)).toBe(1);
    await w.time.advance(1);
    expect(scopeSyncs(state.reads)).toBe(2);

    runtime.stop();
    runtime.stop();
    expect(runtime.status().state).toBe('stopped');
    expect(w.time.pending()).toBe(0);
    await w.time.advance(3 * INTERVAL);
    expect(scopeSyncs(state.reads)).toBe(2);

    runtime.start('alice');
    await settle();
    expect(scopeSyncs(state.reads)).toBe(3);
  });

  it('lets a scope sync that settles after a stop change nothing of the run started since', async () => {
    const network = new GatedNetwork();
    const w = world(network);
    w.network.addUser('erin', 'hs1');
    // The first run's last commit, of who is served, waits until the next run has started.
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = false;
    const store = {
      ...w.store,
      commit: async (batch: Parameters<typeof w.store.commit>[0]) => {
        if (!held && batch.readMembers?.seed === 'alice' && batch.evictions !== undefined) {
          held = true;
          await gate;
        }
        return w.store.commit(batch);
      },
    };
    const { runtime } = runtimeOf({ ...w, store });

    runtime.start('alice');
    for (let turn = 0; turn < 50 && !held; turn += 1) await settle();
    expect(held).toBe(true);
    runtime.stop();
    // The next run's own sync waits at its first read.
    network.hold('erin');
    runtime.start('erin');
    await settle();
    release();
    await settle();

    expect(runtime.status()).toMatchObject({ seed: 'erin', lastSyncAt: null, firstSyncPending: true });
  });

  it('runs no scope sync as a visitor and still crawls on demand', async () => {
    const w = world();
    const { runtime, state } = runtimeOf(w);

    runtime.start(null);
    await settle();
    expect(state.reads).toEqual([]);
    expect(runtime.status()).toMatchObject({ state: 'idle', seed: null, firstSyncPending: false });

    await runtime.ensureUser('carol');
    await runtime.refresh();
    await w.time.advance(3 * INTERVAL);
    expect(crawlOrder(state.reads)).toEqual(['carol']);
  });

  it('records a failed sync and syncs again at the next interval', async () => {
    const w = world();
    const { runtime, state } = runtimeOf(w);
    state.failures = 1;

    runtime.start('alice');
    await settle();

    expect(runtime.status()).toMatchObject({ state: 'error', lastSyncAt: null });
    expect(runtime.status().lastError?.message).toBe('transport broke');
    await w.time.advance(INTERVAL);
    expect(runtime.status()).toMatchObject({ state: 'idle', lastSyncAt: NOW + INTERVAL, lastError: null });
  });
});

describe('createIndexerRuntime queue', () => {
  it('runs requests side by side, and beside the scope sync and the periodic sync', async () => {
    const w = world();
    const { runtime, state } = runtimeOf(w);

    runtime.start('alice');
    const carol = runtime.ensureUser('carol');
    expect(runtime.ensureUser('carol')).toBe(carol);
    await settle();
    await carol;
    expect(scopeSyncs(state.reads)).toBe(1);
    expect(runtime.status().lastSyncAt).toBe(NOW);

    const mark = state.reads.length;
    const dave = runtime.ensureUser('dave');
    // The periodic sync falls due while dave's crawl runs, and a request arrives after it.
    w.time.jump(INTERVAL);
    const carolAgain = runtime.refresh(['carol']);
    await settle();
    await Promise.all([dave, carolAgain]);
    const requests = state.reads.slice(mark).filter(({ users }) => users.length === 1 && OUTSIDERS.includes(users[0]));
    expect(new Set(crawlOrder(requests))).toEqual(new Set(['dave', 'carol']));
    expect(scopeSyncs(state.reads)).toBe(2);

    const before = state.reads.length;
    await runtime.ensureUser('carol');
    expect(state.reads.length).toBe(before);
    await w.time.advance(TTL);
    const later = state.reads.length;
    await runtime.ensureUser('carol');
    expect(crawlOrder(state.reads.slice(later))).toEqual(['carol']);
  });

  it('reads for a page at once while the scope sync holds every slot it may take', async () => {
    const network = new SlowNetwork();
    const w = world(network);
    const members = Array.from({ length: 8 }, (_, i) => `m${i}`);
    for (const member of members) {
      network.addUser(member, 'hs1');
      network.put('alice', `${FOLLOWS}${member}`);
      network.putJson(member, postPath(DAY_MS), { text: member });
    }
    for (const user of ['bob', ...members]) network.slow.add(user);
    const { runtime } = runtimeOf(w, undefined, { crawler: { batchSize: 1, homeserverConcurrency: 4 } });
    runtime.start('alice');
    await settle();
    // The sync's reads of its members hang, never more at once than the gate lets a sync take.
    expect(network.held).toBeGreaterThan(0);

    await runtime.ensureUser('carol');

    expect(network.asked.some((users) => users.includes('carol'))).toBe(true);
    expect(network.peak).toBeLessThanOrEqual(3);
    expect(runtime.status().lastSyncAt).toBeNull();
    network.slow.clear();
    network.release();
    runtime.stop();
  });

  it('runs the request of a page at once beside an earlier one stuck on a slow homeserver', async () => {
    const network = new SlowNetwork();
    const w = world(network);
    const { runtime } = runtimeOf(w);
    runtime.start('alice');
    await settle();
    network.slow.add('dave');
    const dave = runtime.ensureUser('dave');
    await settle();
    const heldForDave = network.held;
    expect(heldForDave).toBeGreaterThan(0);

    await runtime.ensureUser('carol');

    expect((await w.store.listScopes()).some((scope) => scope.author === 'carol')).toBe(true);
    expect(network.held).toBe(heldForDave);
    network.slow.clear();
    network.release();
    await dave;
    runtime.stop();
  });

  it('runs a request beside a scope sync stuck in a read, aborting nothing, and the sync ends undisturbed', async () => {
    const network = new GatedNetwork();
    const w = world(network);
    const { runtime, state } = runtimeOf(w);
    network.hold('bob');
    runtime.start('alice');
    await settle();
    expect(network.holding).toBe(true);

    await runtime.ensureUser('carol');

    // The scope sync's read still hangs: the request went past it and took nothing from it.
    expect(network.holding).toBe(true);
    expect(runtime.status().lastSyncAt).toBeNull();
    network.letThrough();
    await settle();
    expect(runtime.status()).toMatchObject({ state: 'idle', lastSyncAt: NOW, lastError: null });
    expect(scopeSyncs(state.reads)).toBe(1);

    const undisturbed = world();
    const quiet = runtimeOf(undisturbed);
    quiet.runtime.start('alice');
    await settle();
    await quiet.runtime.ensureUser('carol');
    expect(await servedBy(w, 'alice')).toEqual(await servedBy(undisturbed, 'alice'));
  });

  it('ends the scope sync it started under a stream of requests, never starting it again', async () => {
    const w = world();
    const { runtime, state } = runtimeOf(w);
    runtime.start('alice');

    let requests = 0;
    while (runtime.status().lastSyncAt === null && requests < 50) {
      // Each request in a task of its own, as a page asks them: a stream answered in one task would starve every yield.
      await new Promise((resolve) => setTimeout(resolve, 0));
      await runtime.refresh([OUTSIDERS[requests % 2]]);
      requests += 1;
    }

    expect(runtime.status().lastSyncAt).toBe(NOW);
    expect(requests).toBeLessThan(10);
    expect(scopeSyncs(state.reads)).toBe(1);
  });

  it('aborts the running scope sync on stop, rejecting what waits for it', async () => {
    const network = new GatedNetwork();
    const w = world(network);
    const { runtime } = runtimeOf(w);
    network.hold('bob');
    runtime.start('alice');
    await settle();
    const waiting = runtime.refresh();
    expect(network.holding).toBe(true);

    runtime.stop();

    await expect(waiting).rejects.toThrow('aborted');
    await settle();
    expect(network.holding).toBe(false);
  });

  it('rejects a request queued when the runtime stops, and one made before it starts', async () => {
    const w = world();
    const { runtime } = runtimeOf(w);
    await expect(runtime.refresh()).rejects.toThrow('not started');

    runtime.start('alice');
    const queued = runtime.ensureUser('carol');
    runtime.stop();

    await expect(queued).rejects.toThrow('aborted');
  });
});

describe('createIndexerRuntime requests that never settle', () => {
  /** The world's network, with every stream read naming `user` never settling and deaf to its signal. */
  function deafTo(w: World, user: string) {
    const hung = { reads: 0 };
    const transport: IndexerTransport = {
      resolveHomeserver: (name) => w.network.resolveHomeserver(name),
      readEvents: (request) => {
        if (!request.users.some((entry) => entry.user === user)) return w.network.readEvents(request);
        hung.reads += 1;
        return new Promise(() => undefined);
      },
      getPublic: (request) => w.network.getPublic(request),
      indexFiles: w.network.indexFiles.with({ list: () => new Promise(() => undefined) }),
    };
    return { transport, hung };
  }

  const runtimeWith = (w: World, transport: IndexerTransport, savedIndex = false) =>
    createIndexerRuntime({
      transport,
      store: w.store,
      domain: testDomain,
      now: () => w.time.clock.now,
      schedule: w.time.schedule,
      options: { savedIndex },
    });

  it('runs a request beside a scope sync stuck in a read, then stops and starts again, waiting for no deadline', async () => {
    const w = world();
    const { transport, hung } = deafTo(w, 'alice');
    const runtime = runtimeWith(w, transport);

    runtime.start('alice');
    await settle();
    // The seed's graph and activity, read at once.
    expect(hung.reads).toBe(2);

    await runtime.ensureUser('carol');
    expect((await w.store.listScopes()).some((scope) => scope.author === 'carol')).toBe(true);
    await settle();
    expect(hung.reads).toBe(2);

    runtime.stop();
    runtime.start('alice');
    await settle();
    expect(hung.reads).toBe(4);
    expect(w.time.clock.now).toBe(NOW);
    runtime.stop();
  });

  it('fails the stuck homeserver at the deadline and syncs again at the next interval', async () => {
    const w = world();
    const { transport, hung } = deafTo(w, 'alice');
    const runtime = runtimeWith(w, transport);

    runtime.start('alice');
    // The graph and activity reads and their three retries each, at their deadlines, the waits between them growing
    // with the homeserver's failures: 1, 4 and 8 s for one, 2, 8 and 8 s for the other.
    await w.time.advance(4 * 30 * 1000 + 18 * 1000);

    expect(hung.reads).toBe(8);
    expect(runtime.status()).toMatchObject({ state: 'idle', firstSyncPending: false });
    expect(runtime.status().stats.homeserversFailed).toBe(1);
    expect((await w.store.readHomeserverState('hs1')).failure?.failures).toBe(1);
    runtime.stop();
  });

  it('gives up on an index file call past its deadline, leaving that file for a later load, and crawls anyway', async () => {
    const w = world();
    const { transport } = deafTo(w, 'nobody');
    const runtime = runtimeWith(w, transport, true);
    const pending: number[] = [];
    runtime.onStatus((status) => {
      if (status.savedIndex?.pendingFiles) pending.push(status.savedIndex.pendingFiles);
    });

    runtime.start('alice');
    await settle();
    // The first sync waits for `hot`, which answered, never for the listing.
    expect(runtime.status().lastSyncAt).not.toBeNull();
    expect(pending).toEqual([]);
    await w.time.advance(4 * 2 * 60 * 1000 + 7 * 1000);

    // The listing of the deltas never answered: read again later.
    expect(pending[0]).toBe(1);
    expect(runtime.status().savedIndex?.error).toBeNull();
    runtime.stop();
  });
});

describe('createIndexerRuntime backfill', () => {
  /** alice follows bob, whose two oldest posts lie outside the window. */
  function windowedWorld(network = new FakeNetwork()): World {
    network.addHomeserver('hs1').addUser('alice', 'hs1').addUser('bob', 'hs1');
    network.put('alice', `${FOLLOWS}bob`);
    network.putJson('bob', postPath(90 * DAY_MS), { text: 'oldest' });
    network.putJson('bob', postPath(60 * DAY_MS), { text: 'old' });
    network.putJson('bob', postPath(DAY_MS), { text: 'recent' });
    return { network, store: createMemoryStore<Post>(), time: fakeTime(NOW) };
  }

  it('settles a step with what it read, shares a running one, and skips with null within the interval', async () => {
    const w = windowedWorld();
    const { runtime } = runtimeOf(w);
    runtime.start('alice');
    await settle();

    const first = runtime.backfill('bob', ACTIVITY, 1);
    expect(runtime.backfill('bob', ACTIVITY, 2, { force: true })).toBe(first);
    expect(await first).toEqual({ tail: CURSOR_ZERO, pages: 1, events: 2, files: 2 });
    expect(await runtime.backfill('bob', ACTIVITY, 1)).toBeNull();

    expect(await runtime.backfill('bob', ACTIVITY, 1, { force: true })).toEqual({
      tail: CURSOR_ZERO,
      pages: 0,
      events: 0,
      files: 0,
    });
    await w.time.advance(30 * 1000);
    expect(await runtime.backfill('bob', ACTIVITY, 1)).not.toBeNull();
  });

  it('reads a step at the priority it is asked at, in the crawling tab too', async () => {
    const asked: string[] = [];
    class Asked extends FakeNetwork {
      override readEvents(request: ReadEventsRequest) {
        asked.push(`stream ${request.priority}`);
        return super.readEvents(request);
      }
      override getPublic(request: GetPublicRequest) {
        asked.push(`file ${request.priority}`);
        return super.getPublic(request);
      }
    }
    const w = windowedWorld(new Asked());
    const tabs = createTabs();
    const first = runtimeOf(w, tabs.join());
    const second = runtimeOf(w, tabs.join());
    first.runtime.start('alice');
    second.runtime.start('alice');
    await settle();
    asked.length = 0;

    expect(await second.runtime.backfill('bob', ACTIVITY, 1, { priority: 'background' })).toMatchObject({ pages: 1 });

    expect(new Set(asked)).toEqual(new Set(['stream background', 'file background']));
  });

  it('settles a step the crawling tab ran with that step', async () => {
    const w = windowedWorld();
    const tabs = createTabs();
    const first = runtimeOf(w, tabs.join());
    const second = runtimeOf(w, tabs.join());
    first.runtime.start('alice');
    second.runtime.start('alice');
    await settle();

    expect(await second.runtime.backfill('bob', ACTIVITY, 1)).toEqual({
      tail: CURSOR_ZERO,
      pages: 1,
      events: 2,
      files: 2,
    });
    expect(second.state.reads).toEqual([]);
  });
});

describe('createIndexerRuntime leaves', () => {
  it('runs the leaves asked in one turn as one crawl, reading them at once', async () => {
    const w = world();
    const { runtime, state } = runtimeOf(w);
    runtime.start(null);
    await settle();

    await Promise.all([
      runtime.ensureLeaf({ author: 'carol', group: 'post', paths: [POSTS] }),
      runtime.ensureLeaf({ author: 'dave', group: 'post', paths: [POSTS] }),
    ]);

    expect(state.reads.filter((read) => !read.reverse && !isMarkCheck(read)).map((read) => read.users)).toEqual([
      ['carol'],
      ['dave'],
    ]);
    expect(state.peak).toBe(2);
    expect(await w.store.readCoverage({ author: 'dave', homeserver: 'hs1', group: 'post' })).toHaveLength(1);
  });

  it('refuses an invalid leaf of a batch alone', async () => {
    const w = world();
    const { runtime } = runtimeOf(w);
    runtime.start(null);
    await settle();

    const [bad, good] = await Promise.allSettled([
      runtime.ensureLeaf({ author: 'carol', group: GRAPH, paths: [POSTS] }),
      runtime.ensureLeaf({ author: 'dave', group: 'post', paths: [POSTS] }),
    ]);

    expect(bad.status).toBe('rejected');
    expect(good.status).toBe('fulfilled');
  });
});

describe('createIndexerRuntime visits', () => {
  it('ends the least recently asked visit past its limit, keeps members, and loads it again on the next ensure', async () => {
    const w = world();
    const { runtime, state } = runtimeOf(w, undefined, { visitLimits: { user: 1, leaf: 1 } });
    const changes: StoreChange[] = [];
    runtime.onChange((change) => changes.push(change));
    runtime.start('alice');
    await settle();
    await runtime.ensureUser('carol');
    await runtime.ensureLeaf({ author: 'dave', group: 'post', paths: [POSTS] });

    // bob is a member: his visit pushes carol's out, and his scopes stay; dave's other leaf pushes his first one out.
    await runtime.ensureUser('bob');
    await runtime.ensureLeaf({ author: 'dave', group: 'other', paths: [POSTS] });
    await w.time.advance(DEBOUNCE);

    const left = (await w.store.listScopes()).map(scopeId);
    expect(left.filter((id) => id.includes('carol') || id.includes('"post"'))).toEqual([]);
    expect(left.some((id) => id.includes('bob'))).toBe(true);
    expect(idsOf(changes.flatMap((change) => change.forgotten ?? []))).toEqual(
      idsOf([
        { author: 'carol', homeserver: 'hs1', group: ACTIVITY },
        { author: 'dave', homeserver: 'hs1', group: 'post' },
      ]),
    );
    expect((await w.store.readVisits()).map(({ author, group }) => [author, group]).sort()).toEqual([
      ['bob', null],
      ['dave', 'other'],
    ]);
    const mark = state.reads.length;
    await runtime.ensureUser('carol');
    expect(crawlOrder(state.reads.slice(mark))).toEqual(['carol']);
  });

  it('ends a visit another tab made in every tab, the one that does not crawl included', async () => {
    const w = world();
    const tabs = createTabs();
    const first = runtimeOf(w, tabs.join(), { visitLimits: { user: 1 } });
    const second = runtimeOf(w, tabs.join(), { visitLimits: { user: 1 } });
    const heard: StoreChange[] = [];
    first.runtime.onChange((change) => heard.push(change));
    first.runtime.start('alice');
    second.runtime.start('alice');
    await settle();
    await first.runtime.ensureUser('carol');
    expect((await w.store.listScopes()).some(({ author }) => author === 'carol')).toBe(true);

    await second.runtime.ensureUser('dave');
    await w.time.advance(DEBOUNCE);

    expect((await w.store.listScopes()).some(({ author }) => author === 'carol')).toBe(false);
    expect(heard.flatMap((change) => change.forgotten ?? []).map(({ author }) => author)).toContain('carol');
  });

  it('ends a visit not asked for again within a day at the next scope sync, and keeps one asked for since', async () => {
    const w = world();
    const { runtime } = runtimeOf(w);
    runtime.start('alice');
    await settle();
    await runtime.ensureUser('carol');
    await runtime.ensureUser('dave');
    // A session closed for most of a day, then dave asked for again.
    runtime.stop();
    w.time.clock.now += DAY_MS - INTERVAL;
    runtime.start('alice');
    await runtime.ensureUser('dave');
    await settle();
    expect((await w.store.readVisits()).map(({ author }) => author).sort()).toEqual(['carol', 'dave']);

    await w.time.advance(2 * INTERVAL);

    const authors = new Set((await w.store.listScopes()).map(({ author }) => author));
    expect(authors.has('carol')).toBe(false);
    expect(authors.has('dave')).toBe(true);
    expect((await w.store.readVisits()).map(({ author }) => author)).toEqual(['dave']);
  });
});

describe('createIndexerRuntime restores', () => {
  it('forgets the visits a restore dropped, so the next ensure loads them again at once', async () => {
    const w = world();
    // Posts bob deleted, which a rebuilt log no longer holds: its cursors restart lower.
    for (let i = 0; i < 5; i += 1) {
      w.network.putJson('bob', postPath(2 * DAY_MS + i), { text: 'gone' });
      w.network.del('bob', postPath(2 * DAY_MS + i));
    }
    const { runtime, state } = runtimeOf(w);
    const changes: StoreChange[] = [];
    runtime.onChange((change) => changes.push(change));
    runtime.start('alice');
    await settle();
    await runtime.ensureUser('carol');
    expect((await w.store.listScopes()).some(({ author }) => author === 'carol')).toBe(true);

    // The log is rebuilt; the next scope sync finds it so and drops everything stored for hs1.
    w.network.restore('hs1');
    await w.time.advance(INTERVAL);
    await w.time.advance(DEBOUNCE);

    expect(changes.flatMap((change) => change.forgotten ?? []).map(({ author }) => author)).toContain('carol');
    const mark = state.reads.length;
    await runtime.ensureUser('carol');
    expect(crawlOrder(state.reads.slice(mark))).toEqual(['carol']);
    expect((await w.store.listScopes()).some(({ author }) => author === 'carol')).toBe(true);
    runtime.stop();
  });
});

describe('createIndexerRuntime changes', () => {
  it('reports commits merged, at most once per debounce period', async () => {
    const w = world();
    const { runtime } = runtimeOf(w);
    const changes: StoreChange[] = [];
    runtime.onChange((change) => changes.push(change));

    runtime.start('alice');
    await settle();
    expect(changes).toEqual([]);
    await w.time.advance(DEBOUNCE);

    const alice = { author: 'alice', homeserver: 'hs1' };
    const bob = { author: 'bob', homeserver: 'hs1' };
    expect(changes).toHaveLength(1);
    expect(idsOf(changes[0].scopes)).toEqual(
      idsOf([
        { ...alice, group: GRAPH },
        { ...bob, group: ACTIVITY },
      ]),
    );
    expect(changes[0].seeds).toEqual(['alice']);

    w.network.putJson('bob', postPath(DAY_MS / 2), { text: 'again' });
    await runtime.refresh();
    await runtime.refresh(['bob']);
    expect(changes).toHaveLength(1);
    await w.time.advance(DEBOUNCE);
    expect(changes).toHaveLength(2);
    const activity = { ...bob, group: ACTIVITY };
    expect(changes[1]).toEqual({
      scopes: [activity],
      seeds: [],
      written: [
        {
          scope: activity,
          from: expect.any(Number),
          to: expect.any(Number),
          coverage: expect.any(Array),
          entries: wrote(postPath(DAY_MS / 2)),
        },
      ],
    });
  });
});

describe('createIndexerRuntime visibility', () => {
  it('ends the scope sync it runs when paused, starts nothing else while paused, and catches up on resume', async () => {
    const w = world();
    const { runtime, state } = runtimeOf(w);

    runtime.start('alice');
    runtime.pause();
    await settle();
    // The sync under way ends, however long it takes; nothing starts after it.
    expect(scopeSyncs(state.reads)).toBe(1);
    const before = state.reads.length;

    const carol = runtime.ensureUser('carol');
    await w.time.advance(2 * INTERVAL);
    expect(state.reads).toHaveLength(before);

    runtime.resume();
    await settle();
    await carol;
    expect(new Set(crawlOrder(state.reads.slice(before)))).toEqual(new Set(['carol', 'scope']));
    expect(scopeSyncs(state.reads)).toBe(2);

    // Synced just now: a resume waits out the rest of the interval.
    runtime.pause();
    runtime.resume();
    await settle();
    expect(scopeSyncs(state.reads)).toBe(2);
    await w.time.advance(INTERVAL);
    expect(scopeSyncs(state.reads)).toBe(3);
  });
});

describe('createIndexerRuntime coordination', () => {
  it('crawls in one tab; the other sends it requests, hears its changes and takes over when it stops', async () => {
    const w = world();
    const tabs = createTabs();
    const first = runtimeOf(w, tabs.join());
    const second = runtimeOf(w, tabs.join());
    const heard: StoreChange[] = [];
    second.runtime.onChange((change) => heard.push(change));

    first.runtime.start('alice');
    second.runtime.start('alice');
    await settle();
    expect(scopeSyncs(first.state.reads)).toBe(1);
    expect(second.state.reads).toEqual([]);
    // The reading tab's report, within a report period: what it knows is what the other shows.
    await w.time.advance(REPORT);
    expect(second.runtime.status()).toMatchObject({ firstSyncPending: false, lastSyncAt: NOW, asOf: NOW });
    expect(second.runtime.status().state).toBe(first.runtime.status().state);

    await w.time.advance(DEBOUNCE);
    expect(heard).toHaveLength(1);
    expect(heard[0].seeds).toEqual(['alice']);

    await second.runtime.ensureUser('carol');
    expect(crawlOrder(first.state.reads)).toEqual(['scope', 'carol']);
    expect(second.state.reads).toEqual([]);

    first.runtime.stop();
    await settle();
    expect(second.runtime.status().reader).toBe('this');
    // The first tab's sync is the store's last: the next is due an interval after it.
    expect(scopeSyncs(second.state.reads)).toBe(0);
    await w.time.advance(INTERVAL);
    expect(scopeSyncs(second.state.reads)).toBe(1);
  });

  it('hands crawling to another tab while paused', async () => {
    const w = world();
    const tabs = createTabs();
    const first = runtimeOf(w, tabs.join());
    const second = runtimeOf(w, tabs.join());
    first.runtime.start('alice');
    second.runtime.start('alice');
    await settle();

    first.runtime.pause();
    await settle();
    expect(second.runtime.status().reader).toBe('this');
    // The sync the first tab just ran counts here too: the next one is due an interval after it.
    expect(scopeSyncs(second.state.reads)).toBe(0);
    await first.runtime.ensureUser('dave');
    expect(crawlOrder(second.state.reads)).toEqual(['dave']);
    await w.time.advance(INTERVAL);
    expect(scopeSyncs(second.state.reads)).toBe(1);
    expect(scopeSyncs(first.state.reads)).toBe(1);
  });
});
