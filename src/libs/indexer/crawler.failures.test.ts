// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ACTIVITY, DAY_MS, FOLLOWS, GRAPH, harness, postPath, POSTS, served, servedData } from './crawler.fixtures';
import type { CrawlerOptions } from './crawler.types';
import { CURSOR_ZERO } from './cursor';
import { encodeJson, type FakeNetwork } from './fakeNetwork';
import { HomeserverUnreachableError, IndexerAbortedError, RateLimitedError } from './indexer.errors';
import { mergeRuns } from './merge';
import { validateRun } from './run';
import { assertFromStart } from './store.helpers';
import type { GetPublicRequest, IndexerTransport } from './transport.types';

const MINUTE_MS = 60 * 1000;

/** alice on hs1 follows bob on hs2 and carol on hs3, who each follow nobody and posted once. */
function threeHomeservers() {
  const setup = harness();
  const { network } = setup;
  network.addHomeserver('hs1').addHomeserver('hs2').addHomeserver('hs3');
  network.addUser('alice', 'hs1').addUser('bob', 'hs2').addUser('carol', 'hs3');
  network.put('alice', `${FOLLOWS}bob`);
  network.put('alice', `${FOLLOWS}carol`);
  network.putJson('bob', postPath(DAY_MS), { text: 'bob' });
  network.putJson('carol', postPath(DAY_MS), { text: 'carol' });
  return setup;
}

describe('syncScope failures', () => {
  it('keeps syncing the others past a dead homeserver, backs off, and retries after retryAt', async () => {
    const { network, store, crawler, clock, waits } = threeHomeservers();
    network.setDown('hs2', true);

    const first = await crawler.syncScope('alice');

    expect(first.failedHomeservers).toEqual(['hs2']);
    expect(first.members.has('bob')).toBe(true);
    // bob's graph and activity, read at once, retried three times each, each wait doubling per retry of its read.
    expect(waits.sort((a, b) => a - b)).toEqual([1000, 1000, 2000, 2000, 4000, 4000]);
    expect(await served(store, 'carol', 'hs3', ACTIVITY)).toEqual(network.liveOf('carol', [POSTS]));
    expect((await store.readHomeserverState('hs2')).failure).toEqual({ failures: 1, retryAt: clock.now + MINUTE_MS });

    clock.now += MINUTE_MS;
    await crawler.syncScope('alice');
    expect((await store.readHomeserverState('hs2')).failure).toEqual({
      failures: 2,
      retryAt: clock.now + 2 * MINUTE_MS,
    });

    network.setDown('hs2', false);
    clock.now += MINUTE_MS;
    const mark = network.reads.length;
    expect((await crawler.syncScope('alice')).failedHomeservers).toEqual(['hs2']);
    expect(network.reads.slice(mark).some((read) => read.homeserver === 'hs2')).toBe(false);

    clock.now += MINUTE_MS;
    expect((await crawler.syncScope('alice')).failedHomeservers).toEqual([]);
    expect((await store.readHomeserverState('hs2')).failure).toBeNull();
    expect(await served(store, 'bob', 'hs2', ACTIVITY)).toEqual(network.liveOf('bob', [POSTS]));
  });

  it('backs off no more once a retry reads a homeserver that has nothing new, so its files are fetched', async () => {
    const { network, store, crawler, clock } = threeHomeservers();
    await crawler.syncScope('alice');
    network.setDown('hs2', true);
    clock.now += MINUTE_MS;
    expect((await crawler.syncScope('alice')).failedHomeservers).toEqual(['hs2']);
    expect((await store.readHomeserverState('hs2')).failure).not.toBeNull();

    network.setDown('hs2', false);
    expect((await crawler.syncUsers(['bob'], undefined, true)).failedHomeservers).toEqual([]);
    expect((await store.readHomeserverState('hs2')).failure).toBeNull();
  });

  it('fails a sync whose commit breaks the store’s full group rule, failing and backing off no homeserver', async () => {
    const { store, crawler } = threeHomeservers();
    const commit = store.commit.bind(store);
    // As a writer's bug would: a commit that leaves alice's graph a range above the stream start.
    store.commit = async (batch) => {
      const graph = (batch.applyRuns ?? []).find(({ author, group }) => author === 'alice' && group === GRAPH);
      if (graph !== undefined) assertFromStart(graph, [{ tail: graph.head, head: graph.head + BigInt(1) }]);
      return commit(batch);
    };

    await expect(crawler.syncScope('alice')).rejects.toThrow('would not reach the stream start');

    expect(crawler.stats().homeserversFailed).toBe(0);
    expect((await store.readHomeserverState('hs1')).failure).toBeNull();
  });

  it('retries a rate-limited request once the asked wait is over and succeeds', async () => {
    const { network, store, crawler, waits } = threeHomeservers();
    network.rateLimit('hs3', 1, 250);

    const { failedHomeservers } = await crawler.syncScope('alice');

    expect(failedHomeservers).toEqual([]);
    expect(waits[0]).toBe(250);
    expect(await served(store, 'carol', 'hs3', ACTIVITY)).toEqual(network.liveOf('carol', [POSTS]));
  });

  it('fails a homeserver for this sync at once when it names a wait past the request deadline', async () => {
    const { network, store, crawler, clock } = threeHomeservers();
    network.rateLimit('hs3', 1, 10 * MINUTE_MS);
    const before = clock.now;

    const { failedHomeservers } = await crawler.syncScope('alice');

    expect(failedHomeservers).toEqual(['hs3']);
    expect(clock.now - before).toBeLessThan(MINUTE_MS);
    expect(await served(store, 'bob', 'hs2', ACTIVITY)).toEqual(network.liveOf('bob', [POSTS]));
    // The wait it named, not a backoff: once it passed, the homeserver is read.
    clock.now += 10 * MINUTE_MS;
    expect((await crawler.syncScope('alice')).failedHomeservers).toEqual([]);
    expect(await served(store, 'carol', 'hs3', ACTIVITY)).toEqual(network.liveOf('carol', [POSTS]));
  });

  it('gives up on a homeserver for this sync after three rate-limited retries, without backing off', async () => {
    const { network, store, crawler } = threeHomeservers();
    // carol's graph and activity reads, each refused four times.
    network.rateLimit('hs3', 8);

    const { failedHomeservers } = await crawler.syncScope('alice');

    expect(failedHomeservers).toEqual(['hs3']);
    expect((await store.readHomeserverState('hs3')).failure).toBeNull();
    expect(await served(store, 'bob', 'hs2', ACTIVITY)).toEqual(network.liveOf('bob', [POSTS]));
  });

  it('paces a rate-limited homeserver for every operation after it, one stream request per gap', async () => {
    const { network, crawlerOf, clock } = threeHomeservers();
    const starts: number[] = [];
    const crawler = crawlerOf({
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: (request) => {
        if (request.homeserver === 'hs3') starts.push(clock.now);
        return network.readEvents(request);
      },
      getPublic: (request) => network.getPublic(request),
      indexFiles: network.indexFiles,
    });
    network.rateLimit('hs3', 8);
    await crawler.syncScope('alice');
    const refused = starts.length;
    expect(refused).toBe(8);

    // The next operation finds the route paced, so its reads go one per gap instead of all at once.
    expect((await crawler.syncUsers(['carol'])).failedHomeservers).toEqual([]);
    expect(starts.length - refused).toBeGreaterThanOrEqual(2);
    const gaps = starts.slice(refused - 1).map((at, i, all) => (i === 0 ? null : at - all[i - 1]));
    expect(gaps.slice(1).every((gap) => gap !== null && gap >= 1000)).toBe(true);
  });

  it('crawls the homeservers of a hop together, so a stalled one holds up none of the others', async () => {
    const { network, store, crawlerOf } = threeHomeservers();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const stalling: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: async (request) => {
        if (request.homeserver === 'hs2') await held;
        return network.readEvents(request);
      },
      getPublic: (request) => network.getPublic(request),
      indexFiles: network.indexFiles,
    };

    network.put('carol', `${FOLLOWS}alice`);

    const sync = crawlerOf(stalling).syncScope('alice');
    for (let turn = 0; turn < 100 && (await served(store, 'carol', 'hs3', GRAPH)).size === 0; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    expect(await served(store, 'carol', 'hs3', GRAPH)).toEqual(network.liveOf('carol', [FOLLOWS]));
    expect((await store.listScopes()).some((scope) => scope.author === 'bob')).toBe(false);
    release();
    expect((await sync).failedHomeservers).toEqual([]);
    expect(await served(store, 'bob', 'hs2', ACTIVITY)).toEqual(network.liveOf('bob', [POSTS]));
  });

  it('detects a restored homeserver and resyncs it, leaving no stale record', async () => {
    const { network, store, crawler } = harness();
    network.addHomeserver('hs1').addUser('alice', 'hs1').addUser('bob', 'hs1');
    network.put('alice', `${FOLLOWS}bob`);
    const [p1, p2, p3, p4] = [4, 3, 2, 1].map((days) => postPath(days * DAY_MS));
    network.putJson('bob', p1, { text: 'p1' });
    network.putJson('bob', p2, { text: 'p2' });
    network.putJson('bob', p3, { text: 'p3' });
    network.del('bob', p2);
    network.putJson('bob', p1, { text: 'p1 edited' });
    await crawler.syncScope('alice');
    network.del('bob', p3);
    network.restore('hs1');
    network.putJson('bob', p4, { text: 'p4' });

    await crawler.syncScope('alice');

    expect(await served(store, 'bob', 'hs1', ACTIVITY)).toEqual(network.liveOf('bob', [POSTS]));
    expect(await servedData(store, 'bob', 'hs1', ACTIVITY)).toEqual(
      new Map([
        [p1, { text: 'p1 edited' }],
        [p4, { text: 'p4' }],
      ]),
    );
    expect(await served(store, 'alice', 'hs1', GRAPH)).toEqual(network.liveOf('alice', [FOLLOWS]));
    // The clock restarted with the log: no sample of the old cursors is left to date the new ones.
    const live = [...network.lastEvents('bob', [POSTS]).values()].map(({ cursor }) => cursor);
    expect((await store.readHomeserverState('hs1')).clock.map(({ cursor }) => cursor)).toEqual(live);
  });
});

/** The network, with the file fetches `fails` picks failing as unreachable, and every fetch asked logged. */
function failingGets(network: FakeNetwork, fails: (request: GetPublicRequest) => boolean) {
  const gets: GetPublicRequest[] = [];
  const transport: IndexerTransport = {
    resolveHomeserver: (user) => network.resolveHomeserver(user),
    readEvents: (request) => network.readEvents(request),
    getPublic: async (request) => {
      gets.push(request);
      if (fails(request)) throw new HomeserverUnreachableError(request.author);
      return network.getPublic(request);
    },
    indexFiles: network.indexFiles,
  };
  return { transport, gets };
}

/** alice on hs1 follows the users, each on hs1 with one post at `path`. */
function oneHomeserver(users: readonly string[], path: string, options: Partial<CrawlerOptions> = {}) {
  const setup = harness(options);
  setup.network.addHomeserver('hs1').addUser('alice', 'hs1');
  for (const user of users) {
    setup.network.addUser(user, 'hs1');
    setup.network.put('alice', `${FOLLOWS}${user}`);
    setup.network.putJson(user, path, { text: user });
  }
  return setup;
}

describe('lookups the resolvers refuse', () => {
  /** alice follows bob, whose lookups are refused `refusals` times, each saying to wait 3 s. */
  function refusing(refusals: number) {
    const setup = harness();
    setup.network.addHomeserver('hs1').addUser('alice', 'hs1').addUser('bob', 'hs1');
    setup.network.put('alice', `${FOLLOWS}bob`);
    setup.network.putJson('bob', postPath(DAY_MS), { text: 'bob' });
    let refused = 0;
    const transport: IndexerTransport = {
      resolveHomeserver: async (user) => {
        if (user === 'bob' && refused < refusals) {
          refused += 1;
          throw new RateLimitedError(user, 3000);
        }
        return setup.network.resolveHomeserver(user);
      },
      readEvents: (request) => setup.network.readEvents(request),
      getPublic: (request) => setup.network.getPublic(request),
      indexFiles: setup.network.indexFiles,
    };
    return { ...setup, crawler: setup.crawlerOf(transport) };
  }

  it('waits as the resolvers ask and asks again, reading the user once they answer', async () => {
    const { crawler, store, waits } = refusing(3);

    const result = await crawler.syncScope('alice');

    expect(result.unresolvedUsers).toEqual([]);
    expect(waits).toEqual([3000, 3000, 3000]);
    expect(await servedData(store, 'bob', 'hs1', ACTIVITY)).toEqual(new Map([[postPath(DAY_MS), { text: 'bob' }]]));
  });

  it('leaves a user unresolved as refused after three waits, and reads them at the next sync', async () => {
    const { crawler, store } = refusing(4);

    expect((await crawler.syncScope('alice')).unresolvedUsers).toEqual(['bob']);
    expect(crawler.missing().map(({ user, reason }) => [user, reason])).toEqual([['bob', 'lookupRefused']]);

    expect((await crawler.syncScope('alice')).unresolvedUsers).toEqual([]);
    expect(crawler.missing()).toEqual([]);
    expect(await servedData(store, 'bob', 'hs1', ACTIVITY)).toEqual(new Map([[postPath(DAY_MS), { text: 'bob' }]]));
  });
});

describe('syncScope request retries', () => {
  it('retries a file fetch that fails once, losing nothing and failing no homeserver', async () => {
    const users = ['u0', 'u1', 'u2'];
    const path = postPath(DAY_MS);
    const { network, store, crawlerOf, waits } = oneHomeserver(users, path);
    let fetches = 0;
    const flaky = failingGets(network, () => (fetches += 1) === 1);

    const { failedHomeservers } = await crawlerOf(flaky.transport).syncScope('alice');

    expect(failedHomeservers).toEqual([]);
    expect(waits).toEqual([1000]);
    expect((await store.readHomeserverState('hs1')).failure).toBeNull();
    for (const user of users) {
      expect(await servedData(store, user, 'hs1', ACTIVITY)).toEqual(new Map([[path, { text: user }]]));
    }
  });

  it('asks a dead homeserver at most four times per fetch in flight, then nothing while it backs off', async () => {
    const { network, store, crawlerOf } = harness({ homeserverConcurrency: 4 });
    network.addHomeserver('hs1').addHomeserver('hs2').addUser('alice', 'hs1').addUser('bob', 'hs2');
    network.put('alice', `${FOLLOWS}bob`);
    for (let i = 0; i < 40; i += 1) network.putJson('bob', postPath(DAY_MS + i), { text: `bob ${i}` });
    const dead = failingGets(network, ({ author }) => author === 'bob');
    const crawler = crawlerOf(dead.transport);

    expect((await crawler.syncScope('alice')).failedHomeservers).toEqual(['hs2']);
    expect(dead.gets.length).toBeGreaterThanOrEqual(4);
    expect(dead.gets.length).toBeLessThanOrEqual(4 * 4);
    expect(await store.readCoverage({ author: 'bob', homeserver: 'hs2', group: ACTIVITY })).toEqual([]);

    const gets = dead.gets.length;
    const reads = network.reads.length;
    expect((await crawler.syncScope('alice')).failedHomeservers).toEqual(['hs2']);
    expect(dead.gets.length).toBe(gets);
    expect(network.reads.slice(reads).some((read) => read.homeserver === 'hs2')).toBe(false);
  });

  it('commits nothing of a batch whose fetch keeps failing, and the next sync reads its users from their heads', async () => {
    const users = ['u0', 'u1', 'u2', 'u3', 'u4'];
    const first = postPath(2 * DAY_MS);
    const { network, store, crawlerOf, clock } = oneHomeserver(users, first, { batchSize: 2 });
    let broken = true;
    const flaky = failingGets(network, ({ author }) => broken && author === 'u2');
    const crawler = crawlerOf(flaky.transport);
    const coverageOf = (user: string) => store.readCoverage({ author: user, homeserver: 'hs1', group: ACTIVITY });
    const afterBackoff = async () => {
      clock.now = (await store.readHomeserverState('hs1')).failure?.retryAt ?? clock.now;
    };

    // Batches [u0, u1], [u2, u3], [u4] commit as one stream, and u2's post shares the one slice with the others'.
    expect((await crawler.syncScope('alice')).failedHomeservers).toEqual(['hs1']);
    for (const user of users) expect(await coverageOf(user)).toEqual([]);

    broken = false;
    await afterBackoff();
    expect((await crawler.syncScope('alice')).failedHomeservers).toEqual([]);
    for (const user of users) {
      expect(await servedData(store, user, 'hs1', ACTIVITY)).toEqual(new Map([[first, { text: user }]]));
    }

    // Warm, the stored coverage stays where it was, below the event whose file did not come.
    const stored = await coverageOf('u2');
    const second = postPath(DAY_MS);
    network.putJson('u2', second, { text: 'again' });
    broken = true;
    expect((await crawler.syncScope('alice')).failedHomeservers).toEqual(['hs1']);
    expect(await coverageOf('u2')).toEqual(stored);
    expect((await served(store, 'u2', 'hs1', ACTIVITY)).has(second)).toBe(false);

    broken = false;
    await afterBackoff();
    expect((await crawler.syncScope('alice')).failedHomeservers).toEqual([]);
    expect(await servedData(store, 'u2', 'hs1', ACTIVITY)).toEqual(
      new Map([
        [first, { text: 'u2' }],
        [second, { text: 'again' }],
      ]),
    );
  });
});

describe('syncScope bodies', () => {
  it('keeps a record without data on a 404 or a hash mismatch until the superseding event', async () => {
    const { network, store, crawler } = harness();
    network.addHomeserver('hs1').addUser('alice', 'hs1');
    const [gone, changed] = [postPath(2 * DAY_MS), postPath(DAY_MS)];
    network.putJson('alice', gone, { text: 'gone' });
    network.overrideFile('alice', gone, null);
    network.putJson('alice', changed, { text: 'v1' });
    network.overrideFile('alice', changed, encodeJson({ text: 'v2' }));

    await crawler.syncScope('alice');
    expect(await servedData(store, 'alice', 'hs1', ACTIVITY)).toEqual(
      new Map([
        [gone, undefined],
        [changed, undefined],
      ]),
    );

    network.putJson('alice', gone, { text: 'back' });
    network.putJson('alice', changed, { text: 'v2' });
    await crawler.syncScope('alice');
    expect(await servedData(store, 'alice', 'hs1', ACTIVITY)).toEqual(
      new Map([
        [gone, { text: 'back' }],
        [changed, { text: 'v2' }],
      ]),
    );
  });
});

describe('backfill', () => {
  it('extends the windowed tail page by page down to the stream start', async () => {
    const { network, store, crawler } = harness({ sliceLimit: 5 });
    network.addHomeserver('hs1').addUser('alice', 'hs1');
    const old = Array.from({ length: 12 }, (_, i) => network.putJson('alice', postPath((60 - i) * DAY_MS), { i }));
    network.putJson('alice', postPath(2 * DAY_MS), { text: 'recent' });
    await crawler.syncScope('alice');
    expect(await served(store, 'alice', 'hs1', ACTIVITY)).toEqual(network.liveOf('alice', [POSTS], old[11]));

    const scope = { author: 'alice', homeserver: 'hs1', group: ACTIVITY };
    const once = await crawler.backfill('alice', ACTIVITY, 1);

    expect(once).toEqual({ tail: old[7] - BigInt(1), pages: 1, events: 5, files: 5 });
    // Each page joins the top range, so the coverage stays one range.
    expect(await store.readCoverage(scope)).toHaveLength(1);
    expect(await served(store, 'alice', 'hs1', ACTIVITY)).toEqual(network.liveOf('alice', [POSTS], old[7] - BigInt(1)));

    expect(await crawler.backfill('alice', ACTIVITY, 10)).toEqual({ tail: CURSOR_ZERO, pages: 2, events: 7, files: 7 });
    expect(await served(store, 'alice', 'hs1', ACTIVITY)).toEqual(network.liveOf('alice', [POSTS]));
    expect(await store.readCoverage(scope)).toEqual([{ tail: CURSOR_ZERO, head: network.headOf('hs1') }]);
  });

  it('shares one restore check between steps that follow each other under its epoch', async () => {
    const { network, store, crawler, clock } = harness({ sliceLimit: 2 });
    network.addHomeserver('hs1').addUser('alice', 'hs1');
    for (let i = 0; i < 12; i += 1) network.putJson('alice', postPath((60 - i) * DAY_MS), { i });
    network.putJson('alice', postPath(2 * DAY_MS), { text: 'recent' });
    await crawler.syncScope('alice');
    const requestsOf = async (step: () => Promise<unknown>) => {
      const before = crawler.stats().streamRequests;
      await step();
      return crawler.stats().streamRequests - before;
    };
    const stepBack = () => crawler.backfill('alice', ACTIVITY, 1);

    // The first step checks and reads a page, the next one only reads.
    expect(await requestsOf(stepBack)).toBe(2);
    expect(await requestsOf(stepBack)).toBe(1);
    clock.now += 30 * 1000;
    expect(await requestsOf(stepBack)).toBe(2);
    // A restore another operation found moves the epoch, and the next step checks again.
    expect(await requestsOf(stepBack)).toBe(1);
    network.del('alice', postPath(2 * DAY_MS));
    await crawler.syncScope('alice');
    network.restore('hs1');
    await crawler.syncScope('alice');
    expect((await store.readHomeserverState('hs1')).epoch).toMatch(/^r/);
    expect(await requestsOf(stepBack)).toBe(2);
  });

  it('starts at the newest event of an author whose window held none of theirs', async () => {
    const { network, store, crawler } = harness({ sliceLimit: 5 });
    network.addHomeserver('hs1').addUser('alice', 'hs1');
    const old = Array.from({ length: 3 }, (_, i) => network.putJson('alice', postPath((60 - i) * DAY_MS), { i }));
    await crawler.syncScope('alice');
    const scope = { author: 'alice', homeserver: 'hs1', group: ACTIVITY };
    expect(await store.readCoverage(scope)).toEqual([]);

    expect(await crawler.backfill('alice', ACTIVITY, 1)).toEqual({ tail: CURSOR_ZERO, pages: 1, events: 3, files: 3 });

    expect(await store.readCoverage(scope)).toEqual([{ tail: CURSOR_ZERO, head: old[2] }]);
    expect(await served(store, 'alice', 'hs1', ACTIVITY)).toEqual(network.liveOf('alice', [POSTS]));
  });

  it('reads pages of its own size, fetching and committing each page before the next', async () => {
    const { network, store, crawler, crawlerOf } = harness({ sliceLimit: 4 });
    network.addHomeserver('hs1').addUser('alice', 'hs1');
    Array.from({ length: 10 }, (_, i) => network.putJson('alice', postPath((60 - i) * DAY_MS), { text: `${i}` }));
    network.putJson('alice', postPath(2 * DAY_MS), { text: 'recent' });
    await crawler.syncScope('alice');

    const limits: number[] = [];
    const log: string[] = [];
    const counting: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: (request) => {
        limits.push(request.limit);
        log.push('read');
        return network.readEvents(request);
      },
      getPublic: (request) => {
        log.push('get');
        return network.getPublic(request);
      },
      indexFiles: network.indexFiles,
    };
    const backfiller = crawlerOf(counting);
    backfiller.onCommit(() => log.push('commit'));

    await backfiller.backfill('alice', ACTIVITY, 2);

    // The restore check reads the newest event of the high-water author first.
    expect(limits).toEqual([1, 4, 4]);
    // The slice commits as events alone, then its history's files land.
    const step = ['read', 'commit', 'get', 'get', 'get', 'get', 'commit'];
    expect(log).toEqual(['read', ...step, ...step]);
    expect(await store.readCoverage({ author: 'alice', homeserver: 'hs1', group: ACTIVITY })).toHaveLength(1);
  });

  it('ends an exactly full page below its lowest cursor, and the empty page after it where a forward read proves the start', async () => {
    const { network, store, crawler } = harness({ sliceLimit: 5 });
    network.addHomeserver('hs1').addUser('alice', 'hs1').addUser('zed', 'hs1');
    // Someone else's event first, so alice's oldest post is not at cursor 1 and its page ends above zero.
    network.putJson('zed', postPath(90 * DAY_MS), { text: 'zed' });
    const old = Array.from({ length: 10 }, (_, i) => network.putJson('alice', postPath((60 - i) * DAY_MS), { i }));
    network.putJson('alice', postPath(2 * DAY_MS), { text: 'recent' });
    await crawler.syncScope('alice');
    const scope = { author: 'alice', homeserver: 'hs1', group: ACTIVITY };

    // The window starts at the newest old post, which lies outside the range: the first page reads it too.
    expect(await crawler.backfill('alice', ACTIVITY, 2)).toEqual({
      tail: old[0] - BigInt(1),
      pages: 2,
      events: 10,
      files: 10,
    });
    expect(await store.readCoverage(scope)).toHaveLength(1);
    const reads = network.reads.length;
    expect(await crawler.backfill('alice', ACTIVITY, 5)).toEqual({ tail: CURSOR_ZERO, pages: 1, events: 0, files: 0 });
    // The empty page, then alice's first event from the stream start: the lowest one read.
    expect(network.reads.slice(reads).map(({ reverse, limit, events }) => [reverse, limit, events.length])).toEqual([
      [true, 5, 0],
      [false, 1, 1],
    ]);
    expect(network.reads[network.reads.length - 1].events[0].cursor).toBe(old[0]);
    expect(await store.readCoverage(scope)).toEqual([{ tail: CURSOR_ZERO, head: network.headOf('hs1') }]);
    expect(await served(store, 'alice', 'hs1', ACTIVITY)).toEqual(network.liveOf('alice', [POSTS]));
  });

  it('claims nothing below an empty page a database error answers, nor below a short one, and reads it later', async () => {
    const { network, store, crawlerOf } = harness({ sliceLimit: 5 });
    network.addHomeserver('hs1').addUser('alice', 'hs1');
    const old = Array.from({ length: 10 }, (_, i) => network.putJson('alice', postPath((60 - i) * DAY_MS), { i }));
    network.putJson('alice', postPath(2 * DAY_MS), { text: 'recent' });
    // A database error answers a backfill's page with no events, or with the newest two of them only.
    let answer: 'empty' | 'short' | 'whole' = 'empty';
    const failing: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: async (request) => {
        const events = await network.readEvents(request);
        const backfill = request.reverse && request.users.every(({ cursor }) => cursor !== null);
        if (!backfill || answer === 'whole') return events;
        return answer === 'empty' ? [] : events.slice(0, 2);
      },
      getPublic: (request) => network.getPublic(request),
      indexFiles: network.indexFiles,
    };
    const crawler = crawlerOf(failing);
    await crawler.syncScope('alice');
    const scope = { author: 'alice', homeserver: 'hs1', group: ACTIVITY };
    const before = await store.readCoverage(scope);
    const tail = before[before.length - 1].tail;
    expect(tail).toBeGreaterThan(CURSOR_ZERO);

    expect(await crawler.backfill('alice', ACTIVITY, 1)).toEqual({ tail, pages: 1, events: 0, files: 0 });
    expect(await store.readCoverage(scope)).toEqual(before);

    answer = 'short';
    const short = await crawler.backfill('alice', ACTIVITY, 1);
    // Down to the lowest of the two events it read, no further.
    expect(short).toEqual({ tail: tail - BigInt(2), pages: 1, events: 2, files: 2 });

    answer = 'whole';
    expect((await crawler.backfill('alice', ACTIVITY, 10)).tail).toBe(CURSOR_ZERO);
    expect(await served(store, 'alice', 'hs1', ACTIVITY)).toEqual(network.liveOf('alice', [POSTS]));
    expect(old).toHaveLength(10);
  });

  it('keeps reading the window below a top range when a database error answers its page with nothing', async () => {
    const { network, store, crawlerOf, clock } = harness({ pageLimit: 4 });
    network.addHomeserver('hs1').addUser('alice', 'hs1');
    // An old post places the cutoff; the window holds six posts, more than one page.
    network.putJson('alice', postPath(31 * DAY_MS), { text: 'old' });
    const inside = Array.from({ length: 6 }, (_, i) => network.putJson('alice', postPath((20 - i) * DAY_MS), { i }));
    let failNext = 0;
    let stopAfter = Infinity;
    let pages = 0;
    const failing: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: async (request) => {
        const events = await network.readEvents(request);
        if (!request.reverse || request.limit !== 4) return events;
        pages += 1;
        if (pages > stopAfter) throw new HomeserverUnreachableError('hs1');
        if (failNext > 0) {
          failNext -= 1;
          return [];
        }
        return events;
      },
      getPublic: (request) => network.getPublic(request),
      indexFiles: network.indexFiles,
    };
    const crawler = crawlerOf(failing);
    // The first sync reads one page of the window and stops there: a top range above the cutoff.
    stopAfter = 1;
    await crawler.syncScope('alice');
    const scope = { author: 'alice', homeserver: 'hs1', group: ACTIVITY };
    const halfway = await store.readCoverage(scope);
    expect(halfway[halfway.length - 1].tail).toBe(inside[2] - BigInt(1));
    clock.now += 10 * MINUTE_MS;

    // The next one asks below it, and a database error answers nothing.
    stopAfter = Infinity;
    failNext = 1;
    expect((await crawler.syncScope('alice')).failedHomeservers).toEqual([]);
    expect(await store.readCoverage(scope)).toEqual(halfway);

    await crawler.syncScope('alice');
    expect(await served(store, 'alice', 'hs1', ACTIVITY)).toEqual(
      network.liveOf('alice', [POSTS], inside[0] - BigInt(1)),
    );
  });
});

describe('abort', () => {
  it('leaves only valid scopes behind, and a later sync completes', async () => {
    const { network, store, crawlerOf } = harness({ batchSize: 2, pageLimit: 3 });
    network.addHomeserver('hs1').addUser('alice', 'hs1');
    const users = ['u0', 'u1', 'u2', 'u3', 'u4', 'u5'];
    for (const user of users) {
      network.addUser(user, 'hs1');
      network.put('alice', `${FOLLOWS}${user}`);
      network.putJson(user, postPath(DAY_MS), { text: user });
    }
    const controller = new AbortController();
    let reads = 0;
    const aborting: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: (request) => {
        reads += 1;
        if (reads === 6) controller.abort();
        return network.readEvents(request);
      },
      getPublic: (request) => network.getPublic(request),
      indexFiles: network.indexFiles,
    };

    await expect(crawlerOf(aborting).syncScope('alice', controller.signal)).rejects.toThrow(IndexerAbortedError);

    const scopes = await store.listScopes();
    expect(scopes.length).toBeGreaterThan(0);
    for (const scope of scopes) {
      const runs = await store.exportRuns(scope);
      expect(runs.flatMap(validateRun)).toEqual([]);
      expect(await store.readScope(scope)).toEqual(mergeRuns(runs));
    }

    const { members } = await crawlerOf(network).syncScope('alice');
    expect(members.size).toBe(7);
    for (const user of users) {
      expect(await served(store, user, 'hs1', ACTIVITY)).toEqual(network.liveOf(user, [POSTS]));
    }
  });
});

/** The network seen through `wrap`, which may answer a read itself; every other call passes through. */
function through(network: FakeNetwork, wrap: Partial<IndexerTransport>): IndexerTransport {
  return {
    resolveHomeserver: (user) => network.resolveHomeserver(user),
    readEvents: (request) => network.readEvents(request),
    getPublic: (request) => network.getPublic(request),
    indexFiles: network.indexFiles,
    ...wrap,
  };
}

/** alice on hs1 follows bob, who follows carol, both on hs1; one sync has run. */
async function synced() {
  const setup = harness();
  const { network, crawler } = setup;
  network.addHomeserver('hs1').addHomeserver('hs2');
  for (const user of ['alice', 'bob', 'carol']) network.addUser(user, 'hs1');
  network.put('alice', `${FOLLOWS}bob`);
  network.put('bob', `${FOLLOWS}carol`);
  await crawler.syncScope('alice');
  return setup;
}

const LOOKUP_LIFETIME_MS = 7 * 60 * 60 * 1000;
const PARTIAL_LOOKUP_LIFETIME_MS = 11 * 60 * 1000;
const ALL = ['alice', 'bob', 'carol'];

describe('homeservers and members a sync reads', () => {
  it('counts a user unresolved when the first lookup misses, stores nothing, and asks again next sync', async () => {
    const { network, store, crawlerOf } = harness();
    network.addHomeserver('hs1');
    for (const user of ALL) network.addUser(user, 'hs1');
    network.put('alice', `${FOLLOWS}bob`);
    network.put('bob', `${FOLLOWS}carol`);
    let misses = 0;
    const missing = through(network, {
      resolveHomeserver: async (user) => {
        if (user !== 'bob' || misses >= 1) return network.resolveHomeserver(user);
        misses += 1;
        return null;
      },
    });

    const first = await crawlerOf(missing).syncScope('alice');

    expect([...first.members.keys()]).toEqual(['alice', 'bob']);
    expect(first.unresolvedUsers).toEqual(['bob']);
    expect(first.failedHomeservers).toEqual([]);
    expect(await store.readUserHomeserver('bob')).toBeNull();
    const second = await crawlerOf(missing).syncScope('alice');
    expect([...second.members.keys()]).toEqual(ALL);
    expect(second.unresolvedUsers).toEqual([]);
  });

  it('keeps a user read by a partial lookup for minutes, then asks the resolvers again, not hours later', async () => {
    const { network, store, crawlerOf, clock } = harness();
    network.addHomeserver('hs1');
    for (const user of ALL) network.addUser(user, 'hs1');
    network.put('alice', `${FOLLOWS}bob`);
    network.put('bob', `${FOLLOWS}carol`);
    const lookups: string[] = [];
    const partly = through(network, {
      resolveHomeserver: async (user) => {
        lookups.push(user);
        const found = await network.resolveHomeserver(user);
        return found !== null && user === 'bob' ? { ...found, partial: true } : found;
      },
    });

    const first = await crawlerOf(partly).syncScope('alice');

    expect([...first.members.keys()]).toEqual(ALL);
    expect(first.unresolvedUsers).toEqual([]);
    expect((await store.readUserHomeserver('bob'))?.homeserver).toBe('hs1');
    const mark = lookups.length;
    // The syncs of the next minutes serve it as it stands.
    clock.now += 60 * 1000;
    await crawlerOf(partly).syncScope('alice');
    expect(lookups.slice(mark)).toEqual([]);

    clock.now += PARTIAL_LOOKUP_LIFETIME_MS;
    await crawlerOf(partly).syncScope('alice');
    expect(lookups.slice(mark)).toEqual(['bob']);
  });

  it('counts a user unresolved when the first lookup fails', async () => {
    const { network, crawlerOf } = harness();
    network.addHomeserver('hs1');
    for (const user of ALL) network.addUser(user, 'hs1');
    network.put('alice', `${FOLLOWS}bob`);
    network.put('bob', `${FOLLOWS}carol`);
    const failing = through(network, {
      resolveHomeserver: async (user) => {
        if (user === 'bob') throw new HomeserverUnreachableError('pkarr');
        return network.resolveHomeserver(user);
      },
    });

    const { members, unresolvedUsers } = await crawlerOf(failing).syncScope('alice');

    expect([...members.keys()]).toEqual(['alice', 'bob']);
    expect(unresolvedUsers).toEqual(['bob']);
  });

  it('moves a user to the homeserver a packet signed later names, before any read there', async () => {
    const { network, store, crawlerOf, clock } = await synced();
    clock.now += LOOKUP_LIFETIME_MS;
    network.addUser('alice', 'hs2');
    network.addUser('dave', 'hs2');
    network.put('alice', `${FOLLOWS}dave`);

    const { members } = await crawlerOf(network).syncScope('alice');

    expect((await store.readUserHomeserver('alice'))?.homeserver).toBe('hs2');
    expect([...members.keys()]).toEqual(['alice', 'dave']);
  });

  it('says so when the homeserver a later packet names fails, links from what the one left served, and reads it no more', async () => {
    const { network, store, crawlerOf, clock } = await synced();
    clock.now += LOOKUP_LIFETIME_MS;
    network.addUser('alice', 'hs2');
    network.setDown('hs2', true);
    const before = network.reads.length;

    const crawler = crawlerOf(network);
    const { members, failedHomeservers } = await crawler.syncScope('alice');

    expect((await store.readUserHomeserver('alice'))?.homeserver).toBe('hs2');
    expect(failedHomeservers).toEqual(['hs2']);
    // A homeserver that served none of her records proves nothing of them: the graph hs1 served still links.
    expect([...members.keys()]).toEqual(['alice', 'bob', 'carol']);
    expect(crawler.missing().map(({ user, reason, previous }) => [user, reason, previous])).toEqual([
      ['alice', 'homeserverFailing', 'hs1'],
    ]);
    const onLeft = network.reads
      .slice(before)
      .filter(({ homeserver, users }) => homeserver === 'hs1' && users.includes('alice'));
    expect(onLeft).toEqual([]);
  });

  it('never takes a packet signed earlier over the stored one, on a store that never read the old homeserver', async () => {
    const { network, store, crawlerOf, clock } = harness();
    network.addHomeserver('hs1').addHomeserver('hs2');
    for (const user of ALL) network.addUser(user, 'hs1');
    const left = network.packetOf('alice');
    // She left hs1 for hs2 a while ago; hs1 still holds her old follows.
    network.put('alice', `${FOLLOWS}bob`);
    network.addUser('alice', 'hs2');
    network.put('alice', `${FOLLOWS}carol`);
    await crawlerOf(network).syncScope('alice');
    clock.now += LOOKUP_LIFETIME_MS;
    const stale = through(network, {
      resolveHomeserver: async (user) => (user === 'alice' ? left : network.resolveHomeserver(user)),
    });

    const { members } = await crawlerOf(stale).syncScope('alice');

    expect((await store.readUserHomeserver('alice'))?.homeserver).toBe('hs2');
    expect([...members]).toEqual([
      ['alice', 0],
      ['carol', 1],
    ]);
    expect((await store.readUserHomeserver('alice'))?.resolvedAt).toBe(clock.now);
  });

  it('drops the members a restored graph linked to while no read brings it back, saying so, until one does', async () => {
    const { network, store, crawlerOf } = await synced();
    // The store reads past a backup, then the homeserver goes back to it and another event takes the mark's cursor.
    network.putJson('carol', postPath(2 * DAY_MS), { text: 'kept' });
    const backup = network.headOf('hs1');
    network.putJson('carol', postPath(DAY_MS), { text: 'lost in the restore' });
    await crawlerOf(network).syncScope('alice');
    network.rollback('hs1', backup);
    network.putJson('bob', postPath(DAY_MS), { text: 'after the restore' });
    // Only the restore check answers: every read of more than one event fails.
    const failing = through(network, {
      readEvents: async (request) => {
        if (request.limit > 1) throw new HomeserverUnreachableError(request.homeserver);
        return network.readEvents(request);
      },
    });

    const { members, failedHomeservers } = await crawlerOf(failing).syncScope('alice');

    expect((await store.readHomeserverState('hs1')).epoch).toMatch(/^r/);
    expect(failedHomeservers).toEqual(['hs1']);
    expect([...members.keys()]).toEqual(['alice']);
    await store.commit({ homeserverStates: [{ homeserver: 'hs1', patch: { failure: null } }] });
    expect([...(await crawlerOf(network).syncScope('alice')).members.keys()]).toEqual(ALL);
  });

  it('long after a restore, keeps no member nobody links to while that homeserver fails', async () => {
    const { network, store, crawlerOf } = harness();
    network.addHomeserver('hs1').addHomeserver('hs2');
    network.addUser('alice', 'hs2').addUser('bob', 'hs1').addUser('carol', 'hs2').addUser('erin', 'hs2');
    network.put('alice', `${FOLLOWS}bob`);
    network.put('alice', `${FOLLOWS}carol`);
    network.put('carol', `${FOLLOWS}erin`);
    // bob follows no one: his graph has no coverage, ever.
    network.putJson('bob', postPath(3 * DAY_MS), { text: 'kept' });
    const backup = network.headOf('hs1');
    network.putJson('bob', postPath(2 * DAY_MS), { text: 'lost in the restore' });
    await crawlerOf(network).syncScope('alice');
    network.rollback('hs1', backup);
    network.putJson('bob', postPath(DAY_MS), { text: 'after the restore' });
    await crawlerOf(network).syncScope('alice');
    expect((await store.readHomeserverState('hs1')).epoch).toMatch(/^r/);
    // Much later carol unfollows erin, and hs1 fails for one sync.
    network.del('carol', `${FOLLOWS}erin`);
    network.setDown('hs1', true);

    const { members, failedHomeservers } = await crawlerOf(network).syncScope('alice');

    expect(failedHomeservers).toEqual(['hs1']);
    expect([...members.keys()].sort()).toEqual(['alice', 'bob', 'carol']);
  });

  it('drops a member nobody links to any more, though a user nearer the seed sits on a homeserver never read', async () => {
    const { network, crawler } = await synced();
    network.addHomeserver('hs3').addUser('dave', 'hs3');
    network.setDown('hs3', true);
    network.put('alice', `${FOLLOWS}dave`);
    expect([...(await crawler.syncScope('alice')).members.keys()].sort()).toEqual([...ALL, 'dave']);
    network.del('bob', `${FOLLOWS}carol`);

    const { members, failedHomeservers } = await crawler.syncScope('alice');

    expect(failedHomeservers).toEqual(['hs3']);
    expect([...members.keys()].sort()).toEqual(['alice', 'bob', 'dave']);
  });
});
