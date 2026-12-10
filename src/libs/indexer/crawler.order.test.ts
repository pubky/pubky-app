// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createCrawler } from './crawler';
import {
  ACTIVITY,
  DAY_MS,
  FOLLOWS,
  GRAPH,
  NOW,
  type Post,
  postPath,
  POSTS,
  served,
  testDomain,
} from './crawler.fixtures';
import type { CrawlerOptions } from './crawler.types';
import type { Domain } from './domain.types';
import { FakeNetwork } from './fakeNetwork';
import { HomeserverUnreachableError } from './indexer.errors';
import type { Cursor, Run } from './indexer.types';
import { createMemoryStore } from './memoryStore';
import type { IndexStore } from './store.types';
import type { IndexerTransport } from './transport.types';

const HOP1 = ['u0', 'u1', 'u2', 'u3'];
const HOP2 = ['v0', 'v1'];
const MINUTE_MS = 60 * 1000;

/**
 * alice follows the hop 1 users and u0 follows the hop 2 users, all on hs1. Each user wrote a post older than the
 * window, hop 1 last, then one a day for 20 days, the users' posts interleaved and the newest last. `after` writes
 * more once a day's posts are in. The homeserver's clock places the window's start at the last old post, `start`.
 */
function world(after: (day: number, network: FakeNetwork) => void = () => undefined) {
  const network = new FakeNetwork().addHomeserver('hs1');
  for (const user of ['alice', ...HOP1, ...HOP2]) network.addUser(user, 'hs1');
  for (const user of HOP1) network.put('alice', `${FOLLOWS}${user}`);
  for (const user of HOP2) network.put('u0', `${FOLLOWS}${user}`);
  let start: Cursor = BigInt(0);
  [...HOP2, ...HOP1].forEach((user, i) => {
    start = network.putJson(user, postPath(31 * DAY_MS - i * MINUTE_MS), { text: `old ${user}` });
  });
  let top: Cursor = BigInt(0);
  for (let day = 20; day >= 1; day -= 1) {
    [...HOP1, ...HOP2].forEach((user, i) => {
      const cursor = network.putJson(user, postPath(day * DAY_MS + i * MINUTE_MS), { text: `${user} ${day}` });
      if (HOP1.includes(user)) top = cursor;
    });
    after(day, network);
  }
  return { network, start, top };
}

type Step =
  | { kind: 'read'; users: string[]; paths: string[] }
  | { kind: 'get'; author: string; path: string }
  | { kind: 'commit' };

/** A crawler whose transport and store log, in order, every read, file fetch and commit, keeping the runs committed. */
function recorded(network: FakeNetwork, options: Partial<CrawlerOptions>, fails = (_path: string) => false) {
  const steps: Step[] = [];
  const runs: Array<{ step: number; run: Run<Post> }> = [];
  const memory = createMemoryStore<Post>();
  const store: IndexStore<Post> = {
    ...memory,
    async commit(batch) {
      const committed = await memory.commit(batch);
      steps.push({ kind: 'commit' });
      for (const run of batch.applyRuns ?? []) runs.push({ step: steps.length - 1, run: structuredClone(run) });
      return committed;
    },
  };
  const transport: IndexerTransport = {
    resolveHomeserver: (user) => network.resolveHomeserver(user),
    readEvents: (request) => {
      steps.push({ kind: 'read', users: request.users.map(({ user }) => user), paths: request.paths });
      return network.readEvents(request);
    },
    getPublic: async (request) => {
      steps.push({ kind: 'get', author: request.author, path: request.path });
      if (fails(request.path)) throw new HomeserverUnreachableError(request.author);
      return network.getPublic(request);
    },
    indexFiles: network.indexFiles,
  };
  const clock = { now: NOW };
  const crawler = createCrawler<Post>({
    transport,
    store,
    domain: testDomain,
    now: () => clock.now,
    sleep: async (ms) => {
      clock.now += ms;
    },
    options: { sliceLimit: 10, ...options },
  });
  return { crawler, store, steps, runs, clock };
}

const activityOf = (runs: ReadonlyArray<{ step: number; run: Run<Post> }>, users: readonly string[]) =>
  runs.filter(({ run }) => run.group === ACTIVITY && users.includes(run.author));

describe('syncScope newest first', () => {
  it("commits a first sync's window a slice at a time, newest first, each once its posts are in", async () => {
    const { network, start } = world();
    const { crawler, store, steps, runs } = recorded(network, { hops: 1 });

    await crawler.syncScope('alice');

    const hop1 = activityOf(runs, HOP1);
    const commits = [...new Set(hop1.map(({ step }) => step))];
    expect(commits.length).toBeGreaterThan(1);
    // Each commit sits right below the one before it, for every user: the top range only grows downwards.
    for (const user of HOP1) {
      const own = hop1.filter(({ run }) => run.author === user).map(({ run }) => run);
      for (let i = 1; i < own.length; i += 1) expect(own[i].head).toBe(own[i - 1].tail);
      expect(own[own.length - 1].tail).toBe(start);
    }
    // No record commits before its file is in.
    for (const { run } of hop1) {
      for (const entry of run.entries) if (entry.kind === 'record') expect(entry.data).toBeDefined();
    }
    // The first commit holds the newest posts, while older ones are still to fetch.
    const first = hop1.filter(({ step }) => step === commits[0]).flatMap(({ run }) => run.entries);
    const newest = HOP1.map((user, i) => postPath(DAY_MS + i * MINUTE_MS));
    expect(first.map(({ path }) => path)).toEqual(expect.arrayContaining(newest));
    const lastGet = steps.findLastIndex((step) => step.kind === 'get' && HOP1.includes(step.author));
    expect(commits[0]).toBeLessThan(lastGet);
    for (const user of HOP1) {
      const scope = { author: user, homeserver: 'hs1', group: ACTIVITY };
      expect(await served(store, user, 'hs1', ACTIVITY)).toEqual(network.liveOf(user, [POSTS], start));
      expect(await store.readCoverage(scope)).toEqual([{ tail: start, head: expect.anything() }]);
    }
  });

  it('commits the slices whose posts came during a commit together, in the next one', async () => {
    const { network, start } = world();
    const memory = createMemoryStore<Post>();
    const commits: Array<Array<Run<Post>>> = [];
    let held: Promise<void> | null = null;
    const store: IndexStore<Post> = {
      ...memory,
      async commit(batch) {
        const hop1 = (batch.applyRuns ?? []).filter((run) => run.group === ACTIVITY && HOP1.includes(run.author));
        if (hop1.length > 0) {
          commits.push(hop1);
          // The first slice's commit takes long: every other post comes meanwhile.
          held ??= new Promise((resolve) => setTimeout(resolve, 50));
          await held;
        }
        return memory.commit(batch);
      },
    };
    const crawler = createCrawler<Post>({
      transport: network,
      store,
      domain: testDomain,
      now: () => NOW,
      options: { hops: 1, sliceLimit: 10 },
    });

    await crawler.syncScope('alice');

    // Eight slices of ten posts, in at most two commits; the store holds each user's window whole.
    expect(commits.length).toBeLessThanOrEqual(2);
    for (const user of HOP1) {
      expect(await served(store, user, 'hs1', ACTIVITY)).toEqual(network.liveOf(user, [POSTS], start));
      expect(await store.readCoverage({ author: user, homeserver: 'hs1', group: ACTIVITY })).toEqual([
        { tail: start, head: expect.anything() },
      ]);
    }
  });

  it("reads hop 1's activity beside its graph, and starts hop 2 once hop 1's graph is in", async () => {
    const { network } = world();
    const { crawler, steps, runs } = recorded(network, { hops: 2 });

    await crawler.syncScope('alice');

    const isRead = (step: Step, users: readonly string[]) =>
      step.kind === 'read' && step.users.some((user) => users.includes(user));
    const hop1Reads = steps.flatMap((step, index) => (isRead(step, HOP1) ? [index] : []));
    const hop1Graph = Math.min(
      ...runs.filter(({ run }) => run.group === GRAPH && HOP1.includes(run.author)).map(({ step }) => step),
    );
    // Both of hop 1's reads go out before its graph commits, and hop 2 waits for that commit alone.
    expect(hop1Reads.slice(0, 2).every((index) => index < hop1Graph)).toBe(true);
    const firstHop2 = steps.findIndex(
      (step) => isRead(step, HOP2) || (step.kind === 'get' && HOP2.includes(step.author)),
    );
    expect(firstHop2).toBeGreaterThan(hop1Graph);
  });

  it("reads a hop's graph batches of one homeserver side by side, each page after its batch's last", async () => {
    const { network } = world();
    const { crawler, steps, runs } = recorded(network, { hops: 1, batchSize: 2 });

    await crawler.syncScope('alice');

    const graphRead = (users: readonly string[]) =>
      steps.findIndex(
        (step) => step.kind === 'read' && step.paths.includes(FOLLOWS) && step.users.every((u) => users.includes(u)),
      );
    const firstGraphCommit = Math.min(
      ...runs.filter(({ run }) => run.group === GRAPH && HOP1.includes(run.author)).map(({ step }) => step),
    );
    // The second batch does not wait for the first one's pages, files and commit.
    expect(graphRead(['u0', 'u1'])).toBeGreaterThan(-1);
    expect(graphRead(['u2', 'u3'])).toBeGreaterThan(-1);
    expect(graphRead(['u2', 'u3'])).toBeLessThan(firstGraphCommit);
  });

  it("fetches a hop's window files once its graph is read, before the graph's own files, as its graph says", async () => {
    // Two trees: an author with a profile is read through the posts, one without through the old posts alone.
    const PROFILE = '/profile';
    const OLD = '/old/';
    const twoTrees: Domain<Post> = {
      ...testDomain,
      groups: [
        { id: GRAPH, paths: [FOLLOWS, PROFILE], history: 'full' },
        { id: ACTIVITY, paths: [POSTS, OLD], history: 'window' },
      ],
      linksOf: (live) =>
        [...live.keys()].flatMap((path) => (path.startsWith(FOLLOWS) ? [path.slice(FOLLOWS.length)] : [])),
      needsBody: (path) => (path === PROFILE || path.startsWith(POSTS) || path.startsWith(OLD) ? 'render' : null),
      timeOfPath: (path) => testDomain.timeOfPath(path.startsWith(OLD) ? `${POSTS}${path.slice(OLD.length)}` : path),
      filesRead: async (scopes) => {
        for await (const entries of scopes) if (entries.has(PROFILE)) return (path) => !path.startsWith(OLD);
        return (path) => !path.startsWith(POSTS);
      },
    };
    const network = new FakeNetwork().addHomeserver('hs1');
    for (const user of ['alice', ...HOP1]) network.addUser(user, 'hs1');
    for (const user of HOP1) network.put('alice', `${FOLLOWS}${user}`);
    const moved = ['u0', 'u1'];
    for (const user of moved) network.putJson(user, PROFILE, { text: `${user} profile` });
    HOP1.forEach((user, i) => {
      const at = DAY_MS + i * MINUTE_MS;
      network.putJson(user, `${OLD}${BigInt(NOW - at) * BigInt(1000)}`, { text: `${user} old` });
      network.putJson(user, postPath(at), { text: `${user} new` });
    });
    // A profile's file holds until a post's file is asked for, or a while: the window does not wait for it.
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
      setTimeout(resolve, 200);
    });
    const steps: Step[] = [];
    const memory = createMemoryStore<Post>();
    const store: IndexStore<Post> = {
      ...memory,
      async commit(batch) {
        const committed = await memory.commit(batch);
        if ((batch.applyRuns ?? []).some((run) => run.group === GRAPH && HOP1.includes(run.author))) {
          steps.push({ kind: 'commit' });
        }
        return committed;
      },
    };
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: (request) => network.readEvents(request),
      getPublic: async (request) => {
        steps.push({ kind: 'get', author: request.author, path: request.path });
        if (request.path === PROFILE) await held;
        else release();
        return network.getPublic(request);
      },
      indexFiles: network.indexFiles,
    };
    const crawler = createCrawler<Post>({ transport, store, domain: twoTrees, now: () => NOW, options: { hops: 1 } });

    await crawler.syncScope('alice');

    const graphCommit = steps.findIndex((step) => step.kind === 'commit');
    const firstPost = steps.findIndex(
      (step) => step.kind === 'get' && HOP1.includes(step.author) && step.path !== PROFILE,
    );
    expect(firstPost).toBeGreaterThan(-1);
    expect(firstPost).toBeLessThan(graphCommit);
    const posts = steps.flatMap((step) =>
      step.kind === 'get' && HOP1.includes(step.author) && step.path !== PROFILE ? [`${step.author}${step.path}`] : [],
    );
    for (const user of HOP1) {
      const read = moved.includes(user) ? POSTS : OLD;
      expect(
        posts.filter((post) => post.startsWith(user)).map((post) => post.slice(user.length, user.length + read.length)),
      ).toEqual([read]);
    }
  });

  it('reads the scopes that say which files a round fetches in one read per group, not one per author', async () => {
    const { network } = world();
    const counted = async (domain: Domain<Post>) => {
      const memory = createMemoryStore<Post>();
      let single = 0;
      const store: IndexStore<Post> = {
        ...memory,
        readScope: (scope) => {
          single += 1;
          return memory.readScope(scope);
        },
        readScopes: (scopes) => Promise.all(scopes.map((scope) => memory.readScope(scope))),
      };
      const crawler = createCrawler<Post>({ transport: network, store, domain, now: () => NOW, options: { hops: 1 } });
      await crawler.syncScope('alice');
      return single;
    };
    // A domain that looks at every scope before it says: what it reads goes through the bulk read alone.
    const looking: Domain<Post> = {
      ...testDomain,
      filesRead: async (scopes) => {
        for await (const entries of scopes) void entries;
        return () => true;
      },
    };
    expect(await counted(looking)).toBe(await counted(testDomain));
  });

  it("commits a homeserver's batches as one stream, newest first, reading the next page while a page's posts come", async () => {
    const { network, start } = world();
    const { crawler, store, steps, runs } = recorded(network, { hops: 1, batchSize: 2, pageLimit: 10 });

    await crawler.syncScope('alice');

    const hop1 = activityOf(runs, HOP1);
    const commits = [...new Set(hop1.map(({ step }) => step))];
    // The first commit holds the newest post of every user, whichever batch read it.
    const first = hop1.filter(({ step }) => step === commits[0]).flatMap(({ run }) => run.entries);
    const newest = HOP1.map((user, i) => postPath(DAY_MS + i * MINUTE_MS));
    expect(first.map(({ path }) => path)).toEqual(expect.arrayContaining(newest));
    // Each commit sits right below the one before it, for every user, down to the window's start.
    for (const user of HOP1) {
      const own = hop1.filter(({ run }) => run.author === user).map(({ run }) => run);
      for (let i = 1; i < own.length; i += 1) expect(own[i].head).toBe(own[i - 1].tail);
      expect(own[own.length - 1].tail).toBe(start);
      expect(await served(store, user, 'hs1', ACTIVITY)).toEqual(network.liveOf(user, [POSTS], start));
    }
    // A window read goes out before the posts of the page read before it are all in.
    const reads = steps.flatMap((step, index) =>
      step.kind === 'read' && step.users.some((user) => HOP1.includes(user)) ? [index] : [],
    );
    const gets = steps.flatMap((step, index) => (step.kind === 'get' && HOP1.includes(step.author) ? [index] : []));
    expect(reads.some((read, i) => i > 0 && gets.some((get) => get < read) && gets.some((get) => get > read))).toBe(
      true,
    );
  });

  it('reads the window once, with no search for its start, and fetches each post in it once', async () => {
    const { network, start } = world();
    const inWindow = ['alice', ...HOP1, ...HOP2].flatMap((user) =>
      [...network.liveOf(user, [POSTS], start).keys()].map((path) => `${user}${path}`),
    );
    const whole = recorded(network, { hops: 2 });
    await whole.crawler.syncScope('alice');
    // Per hop one graph read and one window read: the clock places the window's start from what that read brings.
    expect(whole.crawler.stats().streamRequests).toBe(6);

    // Batches merged into one stream read no event twice.
    const mark = network.reads.length;
    const paged = recorded(network, { hops: 2, batchSize: 2, pageLimit: 10 });
    await paged.crawler.syncScope('alice');
    const read = network.reads
      .slice(mark)
      .filter(({ reverse }) => reverse)
      .flatMap(({ events }) => events.map(({ author, cursor }) => `${author}:${cursor}`));
    expect(new Set(read).size).toBe(read.length);

    for (const { steps } of [whole, paged]) {
      const gets = steps.flatMap((step) => (step.kind === 'get' ? [`${step.author}${step.path}`] : []));
      expect(gets.sort()).toEqual([...inWindow].sort());
    }
  });

  it('keeps the tombstones of every slice and the slices above a fetch that keeps failing, then completes', async () => {
    const deleted = postPath(15 * DAY_MS);
    const { network, start, top } = world((day, net) => {
      if (day === 15) net.del('u0', deleted);
    });
    const failing = postPath(10 * DAY_MS + MINUTE_MS);
    let broken = true;
    const { crawler, store, clock } = recorded(network, { hops: 1 }, (path) => broken && path === failing);
    const scope = (user: string) => ({ author: user, homeserver: 'hs1', group: ACTIVITY });

    expect((await crawler.syncScope('alice')).failedHomeservers).toEqual(['hs1']);

    // Everything above the post whose file never came is in, with its data; nothing at or below it is claimed.
    for (const user of HOP1) {
      const [range] = await store.readCoverage(scope(user));
      expect(range.tail).toBeGreaterThan(start);
      expect(network.liveOf(user, [POSTS], range.tail)).toEqual(await served(store, user, 'hs1', ACTIVITY));
      for (const record of (await store.readScope(scope(user))).live.values()) expect(record.data).toBeDefined();
    }
    expect((await store.readScope(scope('u1'))).live.has(failing)).toBe(false);

    broken = false;
    clock.now = (await store.readHomeserverState('hs1')).failure?.retryAt ?? clock.now;
    expect((await crawler.syncScope('alice')).failedHomeservers).toEqual([]);

    for (const user of HOP1) {
      expect(await served(store, user, 'hs1', ACTIVITY)).toEqual(network.liveOf(user, [POSTS], start));
      expect(await store.readCoverage(scope(user))).toEqual([{ tail: start, head: top }]);
    }
    expect((await store.readScope(scope('u0'))).entries.get(deleted)?.kind).toBe('tombstone');
  });

  it('commits runs that give the same store applied in any order', async () => {
    const { network } = world();
    const { crawler, store, runs } = recorded(network, { hops: 2, batchSize: 2, pageLimit: 10 });

    await crawler.syncScope('alice');

    const reversed = createMemoryStore<Post>();
    await reversed.commit({ applyRuns: runs.map(({ run }) => run).reverse() });
    for (const scope of await store.listScopes()) {
      expect(await reversed.readScope(scope)).toEqual(await store.readScope(scope));
      expect(await reversed.readCoverage(scope)).toEqual(await store.readCoverage(scope));
    }
  });
});
