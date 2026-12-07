// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createCrawler } from './crawler';
import {
  ACTIVITY,
  DAY_MS,
  FOLLOWS,
  GRAPH,
  harness,
  NOW,
  type Post,
  postPath,
  POSTS,
  served,
  servedData,
  testDomain,
} from './crawler.fixtures';
import { MAX_CURSOR } from './cursor';
import { restoreEpoch } from './epoch';
import { FakeNetwork, isMarkCheck } from './fakeNetwork';
import type { Entry } from './indexer.types';
import { encodeIndexFile } from './indexFile';
import { createMemoryStore } from './memoryStore';
import { createSavedIndex } from './savedIndex';
import { folderOf, hotPath } from './savedIndex.layout';
import { scopeId } from './store.helpers';
import type { IndexStore } from './store.types';
import type { IndexerTransport, ReadEventsRequest } from './transport.types';

const HOUR_MS = 60 * 60 * 1000;

// Operations that run together over one homeserver: none sets its high-water mark back, and none keeps what it read
// before another one found the homeserver restored.

/**
 * The network, with the reads `held` picks answered as the log stood when they were asked, but only once `release`
 * is called: an operation that read before something changed and commits after it.
 */
function holding(network: FakeNetwork, held: (request: ReadEventsRequest) => boolean) {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const asked: ReadEventsRequest[] = [];
  const transport: IndexerTransport = {
    resolveHomeserver: (user) => network.resolveHomeserver(user),
    readEvents: async (request) => {
      if (!held(request)) return network.readEvents(request);
      asked.push(request);
      const events = await network.readEvents(request);
      await gate;
      return events;
    },
    getPublic: (request) => network.getPublic(request),
    indexFiles: network.indexFiles,
  };
  return { transport, asked, release: () => release() };
}

async function until(check: () => boolean, what: string): Promise<void> {
  for (let turn = 0; turn < 200; turn += 1) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error(`timed out waiting for ${what}`);
}

/** Every scope the store holds with its coverage and entries, in a fixed order. */
async function everything(store: IndexStore<Post>) {
  const scopes = [...(await store.listScopes())].sort((a, b) => (scopeId(a) < scopeId(b) ? -1 : 1));
  return Promise.all(scopes.map(async (scope) => ({ id: scopeId(scope), scope: await store.readScope(scope) })));
}

/**
 * bob follows alice, then alice on hs1 follows u1, who wrote ten posts and deleted them, then the post `kept`: a
 * restore rebuilds the log from the live files alone, so its cursors restart lower.
 */
function shrinking() {
  const setup = harness();
  const { network } = setup;
  network.addHomeserver('hs1');
  for (const user of ['alice', 'u1', 'bob']) network.addUser(user, 'hs1');
  network.put('bob', `${FOLLOWS}alice`);
  network.put('alice', `${FOLLOWS}u1`);
  for (let i = 0; i < 10; i += 1) {
    network.putJson('u1', postPath(3 * DAY_MS + i), { text: 'gone' });
    network.del('u1', postPath(3 * DAY_MS + i));
  }
  const kept = postPath(2 * DAY_MS);
  network.putJson('u1', kept, { text: 'kept' });
  return { ...setup, kept };
}

describe('operations racing over one homeserver', () => {
  it('never sets the stored mark back when an operation that checked the homeserver first commits last', async () => {
    const { network, store, crawlerOf, kept } = shrinking();
    const { transport, asked, release } = holding(network, (request) =>
      request.users.some(({ user }) => user === 'bob'),
    );
    const crawler = crawlerOf(transport);

    // The leaf read is asked while the store holds no mark, and answers after the scope sync stored one.
    const leaf = crawler.syncLeaf({ author: 'bob', group: 'leaf:bob', paths: [FOLLOWS] });
    await until(() => asked.length > 0, 'the leaf read');
    await crawler.syncScope('alice');
    const mark = (await store.readHomeserverState('hs1')).highWater;
    expect(mark).not.toBeNull();
    release();
    await leaf;
    expect((await store.readHomeserverState('hs1')).highWater).toEqual(mark);

    // So the next sync still sees the log restart, drops the deleted post and reads the new one.
    network.restore('hs1');
    network.del('u1', kept);
    const fresh = postPath(DAY_MS);
    network.putJson('u1', fresh, { text: 'fresh' });
    await crawler.syncScope('alice');

    expect(await served(store, 'u1', 'hs1', ACTIVITY)).toEqual(network.liveOf('u1', [POSTS]));
    expect([...(await served(store, 'u1', 'hs1', ACTIVITY)).keys()]).toEqual([fresh]);
  });

  it('keeps nothing a backfill read before another operation found the homeserver restored, and reads it again', async () => {
    const { network, store, crawlerOf } = harness({ sliceLimit: 4 });
    network.addHomeserver('hs1').addUser('alice', 'hs1');
    for (let i = 0; i < 10; i += 1) {
      network.putJson('alice', postPath(70 * DAY_MS + i), { text: 'gone' });
      network.del('alice', postPath(70 * DAY_MS + i));
    }
    Array.from({ length: 10 }, (_, i) => network.putJson('alice', postPath((60 - i) * DAY_MS), { i }));
    network.putJson('alice', postPath(2 * DAY_MS), { text: 'recent' });
    // Only the backfill reads pages of four events below a cursor.
    const { transport, asked, release } = holding(
      network,
      ({ limit, reverse, users }) => limit === 4 && reverse && users.every(({ cursor }) => cursor !== null),
    );
    const crawler = crawlerOf(transport);
    await crawler.syncScope('alice');

    // Its restore check passes and its page is read; then the log is rebuilt and a sync finds it so.
    const backfill = crawler.backfill('alice', ACTIVITY, 1);
    await until(() => asked.length > 0, 'the backfill page');
    network.restore('hs1');
    await crawler.syncUsers(['alice']);
    const { epoch } = await store.readHomeserverState('hs1');
    release();
    const step = await backfill;

    // Its page commits nothing; the step reads again under the new name, so every entry is one of the new log.
    expect(epoch).toMatch(/^r/);
    expect((await store.readHomeserverState('hs1')).epoch).toBe(epoch);
    expect(step.pages).toBe(1);
    const live = network.liveOf('alice', [POSTS]);
    for (const { scope } of await everything(store)) {
      for (const [path, entry] of scope.entries) if (path.startsWith(POSTS)) expect(entry.cursor).toBe(live.get(path));
    }
  });

  it('keeps no backfill page read below a range evicted meanwhile, and reads the newest slice instead', async () => {
    const { network, store, crawlerOf } = harness({ sliceLimit: 4 });
    network.addHomeserver('hs1').addUser('alice', 'hs1');
    Array.from({ length: 10 }, (_, i) => network.putJson('alice', postPath((60 - i) * DAY_MS), { i }));
    network.putJson('alice', postPath(2 * DAY_MS), { text: 'recent' });
    const { transport, asked, release } = holding(
      network,
      ({ limit, reverse, users }) => limit === 4 && reverse && users.every(({ cursor }) => cursor !== null),
    );
    const crawler = crawlerOf(transport);
    await crawler.syncScope('alice');
    const scope = { author: 'alice', homeserver: 'hs1', group: ACTIVITY };

    // Its page is read below the top range's tail; then a sweep evicts the scope and a newer post lands.
    const backfill = crawler.backfill('alice', ACTIVITY, 1);
    await until(() => asked.length > 0, 'the backfill page');
    await store.commit({ evictions: [{ scope, cutoff: MAX_CURSOR }] });
    network.putJson('alice', postPath(DAY_MS), { text: 'newer' });
    release();
    await backfill;

    // The page alone would be the top range, its head below the newest post.
    const newest = [...network.liveOf('alice', [POSTS]).values()].reduce((a, b) => (a > b ? a : b));
    expect((await store.readScope(scope)).trusted?.head).toBe(newest);
  });

  it('evicts none of the members a scope sync published while a visit that ends another was made on fewer', async () => {
    const { network, store } = harness();
    network.addHomeserver('hs1');
    for (const user of ['alice', 'bob', 'carol', 'dave', 'erin']) network.addUser(user, 'hs1');
    network.put('alice', `${FOLLOWS}bob`);
    for (const user of ['bob', 'carol', 'dave', 'erin']) network.putJson(user, postPath(DAY_MS), { text: user });
    const crawler = createCrawler<Post>({
      transport: network,
      store,
      domain: testDomain,
      now: () => NOW,
      sleep: async () => undefined,
      visitLimits: { user: 1 },
    });
    await crawler.syncScope('alice');
    await crawler.visit('alice', [{ author: 'dave', group: null, paths: [], kind: 'user', at: NOW }]);
    await crawler.syncUsers(['dave']);
    // alice follows carol: a scope sync reads her and publishes her after a visit ending dave's read the members, before
    // it lists the stored scopes.
    network.put('alice', `${FOLLOWS}carol`);
    const list = store.listScopes.bind(store);
    let raced = false;
    store.listScopes = async () => {
      if (!raced) {
        raced = true;
        await crawler.syncScope('alice');
      }
      return list();
    };

    await crawler.visit('alice', [{ author: 'erin', group: null, paths: [], kind: 'user', at: NOW + 1 }]);

    expect(raced).toBe(true);
    const authors = new Set((await store.listScopes()).map(({ author }) => author));
    expect(authors.has('carol')).toBe(true);
    expect(authors.has('dave')).toBe(false);
  });

  it("keeps nothing of a scope sync's read in flight when another operation finds the homeserver restored", async () => {
    const { network, store, crawlerOf, kept } = shrinking();
    network.addUser('carol', 'hs1');
    network.putJson('carol', postPath(DAY_MS), { text: 'carol' });
    const crawler = crawlerOf(network);
    await crawler.syncScope('alice');
    // alice follows carol now: the next scope sync reads carol's window newest first, held until after the restore.
    network.put('alice', `${FOLLOWS}carol`);
    const { transport, asked, release } = holding(
      network,
      ({ users, reverse }) => reverse && users.some(({ user }) => user === 'carol'),
    );
    const held = crawlerOf(transport);
    const sync = held.syncScope('alice');
    await until(() => asked.length > 0, "carol's window read");

    network.restore('hs1');
    network.del('u1', kept);
    network.putJson('carol', postPath(DAY_MS / 2), { text: 'carol again' });
    await crawler.syncUsers(['u1']);
    release();
    await sync;
    // A sync after both reads carol under the new log: no range read before the restore is left to catch up from.
    await crawler.syncScope('alice');

    for (const user of ['alice', 'u1', 'carol']) {
      expect(await served(store, user, 'hs1', ACTIVITY)).toEqual(network.liveOf(user, [POSTS]));
      expect(await served(store, user, 'hs1', GRAPH)).toEqual(network.liveOf(user, [FOLLOWS]));
    }
  });

  it('reads a homeserver again under its new name when a restore another operation found refuses its commits', async () => {
    const { network, store, crawlerOf, kept } = shrinking();
    network.addUser('carol', 'hs1');
    network.putJson('carol', postPath(DAY_MS), { text: 'carol' });
    const crawler = crawlerOf(network);
    await crawler.syncScope('alice');
    network.put('alice', `${FOLLOWS}carol`);
    const { transport, asked, release } = holding(
      network,
      ({ users, reverse }) => reverse && users.some(({ user }) => user === 'carol'),
    );
    const held = crawlerOf(transport);
    const sync = held.syncScope('alice');
    await until(() => asked.length > 0, "carol's window read");

    network.restore('hs1');
    network.del('u1', kept);
    network.putJson('carol', postPath(DAY_MS / 2), { text: 'carol again' });
    await crawler.syncUsers(['u1']);
    release();

    // The sync that settles holds what it says it read: every member under the new log, without a second sync.
    expect((await sync).failedHomeservers).toEqual([]);
    for (const user of ['alice', 'u1', 'carol']) {
      expect(await served(store, user, 'hs1', ACTIVITY)).toEqual(network.liveOf(user, [POSTS]));
      expect(await served(store, user, 'hs1', GRAPH)).toEqual(network.liveOf(user, [FOLLOWS]));
    }
  });

  it('names the second pass of a sync whose homeserver was restored meanwhile, counting it from zero', async () => {
    const { network, crawlerOf, kept } = shrinking();
    network.addUser('carol', 'hs1');
    network.putJson('carol', postPath(DAY_MS), { text: 'carol' });
    const crawler = crawlerOf(network);
    await crawler.syncScope('alice');
    network.put('alice', `${FOLLOWS}carol`);
    const { transport, asked, release } = holding(
      network,
      ({ users, reverse }) => reverse && users.some(({ user }) => user === 'carol'),
    );
    const held = crawlerOf(transport);
    const seen: Array<{ again: boolean; share: number }> = [];
    held.subscribe(() => {
      const { again, share } = held.progress();
      if (share !== null) seen.push({ again, share });
    });
    const sync = held.syncScope('alice');
    await until(() => asked.length > 0, "carol's window read");

    network.restore('hs1');
    network.del('u1', kept);
    await crawler.syncUsers(['u1']);
    release();
    await sync;

    // Two passes, each its own: the share never goes back within one, and the second is named.
    const passes = [seen.filter(({ again }) => !again), seen.filter(({ again }) => again)];
    expect(passes[1].length).toBeGreaterThan(0);
    for (const pass of passes) {
      const shares = pass.map(({ share }) => share);
      expect(shares).toEqual([...shares].sort((a, b) => a - b));
    }
    expect(held.progress()).toMatchObject({ again: true, share: 1 });
  });

  it('fails a homeserver for the operation when another restore renames it during the second run too', async () => {
    const { network, store, crawlerOf } = shrinking();
    const crawler = crawlerOf(network);
    await crawler.syncScope('alice');
    // Before each commit of runs another operation finds a restore, so every commit of these reads is refused.
    const refusing: IndexStore<Post> = {
      ...store,
      commit: async (batch) => {
        if ((batch.applyRuns ?? []).length > 0) {
          const { epoch } = await store.readHomeserverState('hs1');
          await store.commit({ deleteHomeservers: [{ homeserver: 'hs1', epoch: restoreEpoch(epoch, NOW) }] });
        }
        return store.commit(batch);
      },
    };
    network.putJson('u1', postPath(DAY_MS), { text: 'new' });
    const stale = createCrawler({ transport: network, store: refusing, domain: testDomain, now: () => NOW });

    expect((await stale.syncUsers(['u1'])).failedHomeservers).toEqual(['hs1']);
  });

  it('reads again what it read before a restore when a load then takes in a file of the log before it', async () => {
    const { network, store, crawlerOf } = shrinking();
    network.addUser('carol', 'hs1');
    // carol wrote before the backup, so her newest event then lies below the mark the store reads past it.
    network.putJson('carol', postPath(3 * DAY_MS), { text: 'carol 0' });
    const crawler = crawlerOf(network);
    await crawler.syncScope('alice');
    const before = await store.readHomeserverState('hs1');
    const backup = network.headOf('hs1');
    // A file of that log, its mark at or below the point the homeserver goes back to, so it holds on the new log.
    const file = await encodeIndexFile({
      part: { kind: 'hot', shards: 0, folded: [], packs: [], cut: [] },
      writer: 'w1',
      writtenAt: NOW,
      seed: 'alice',
      hops: 2,
      windowDays: 30,
      members: [{ user: 'alice', hop: 0, homeserver: { homeserver: 'hs1', signedAt: 1, resolvedAt: NOW } }],
      homeservers: [{ homeserver: 'hs1', epoch: before.epoch, highWater: before.highWater }],
      runs: await store.exportRuns({ author: 'alice', homeserver: 'hs1', group: GRAPH }),
    });
    await network.indexFiles.write(hotPath(await folderOf(testDomain.groups.map(({ id }) => id))), file);
    // The store reads past the backup, then an operation reads carol's newest post, held until after the restore.
    network.putJson('carol', postPath(DAY_MS), { text: 'carol 1' });
    await crawler.syncUsers(['carol']);
    network.putJson('carol', postPath(DAY_MS / 2), { text: 'lost in the restore' });
    const { transport, asked, release } = holding(
      network,
      ({ users, paths, limit }) => limit > 1 && paths.includes(POSTS) && users.some(({ user }) => user === 'carol'),
    );
    const held = crawlerOf(transport).syncUsers(['carol']);
    await until(() => asked.length > 0, "carol's activity read");

    network.rollback('hs1', backup);
    for (let i = 0; i < 3; i += 1) network.put('bob', `${FOLLOWS}u${i}`);
    await crawler.syncUsers(['alice']);
    const renamed = (await store.readHomeserverState('hs1')).epoch;
    const outcome = await createSavedIndex({
      files: network.indexFiles,
      store,
      domain: testDomain,
      seed: 'alice',
      writer: 'w2',
      now: () => NOW,
      hops: 2,
      windowDays: 30,
      budget: Infinity,
      expiryMs: DAY_MS,
      verifyMark: crawler.verifyMark,
      onChange: () => undefined,
    }).load();
    release();

    expect(outcome).toMatchObject({ applied: 1 });
    // The file's runs went in under the store's name of the new log; the name of the old one never comes back.
    expect(renamed).not.toBe(before.epoch);
    expect((await store.readHomeserverState('hs1')).epoch).toBe(renamed);
    expect((await held).failedHomeservers).toEqual([]);
    expect(await served(store, 'carol', 'hs1', ACTIVITY)).toEqual(network.liveOf('carol', [POSTS]));
  });

  it('deletes a restored homeserver once when two operations find the restore together', async () => {
    const { network, store, crawler, kept } = shrinking();
    await crawler.syncScope('alice');
    network.restore('hs1');
    network.del('u1', kept);
    const fresh = postPath(DAY_MS);
    network.putJson('u1', fresh, { text: 'fresh' });

    await Promise.all([crawler.syncUsers(['u1']), crawler.syncUsers(['u1', 'alice'])]);

    expect((await store.readHomeserverState('hs1')).epoch).toMatch(/^r/);
    expect([...(await served(store, 'u1', 'hs1', ACTIVITY)).keys()]).toEqual([fresh]);
    expect(await served(store, 'alice', 'hs1', GRAPH)).toEqual(network.liveOf('alice', [FOLLOWS]));
  });

  it('ignores a saved index read over other paths, whose mark could name an author with no event in these', async () => {
    const { network, store, crawler } = shrinking();
    await crawler.syncScope('alice');
    const before = await everything(store);
    const { highWater: mark, epoch } = await store.readHomeserverState('hs1');
    // Written by a device reading another tree: its groups and its mark's author are none of this domain's.
    const file = await encodeIndexFile({
      part: { kind: 'hot', shards: 0, folded: [], packs: [], cut: [] },
      writer: 'w1',
      writtenAt: NOW,
      seed: 'alice',
      hops: 2,
      windowDays: 30,
      members: [{ user: 'alice', hop: 0, homeserver: { homeserver: 'hs1', signedAt: 1, resolvedAt: NOW } }],
      // A restore's epoch, newer than any the store has, which would drop what it holds.
      homeservers: [
        {
          homeserver: 'hs1',
          epoch: 'r9999999999999.z',
          highWater: { cursor: BigInt(1000), author: 'bob', event: { type: 'PUT', path: '/pub/legacy/1' } },
        },
      ],
      runs: [
        { author: 'alice', homeserver: 'hs1', group: `${GRAPH}+legacy`, tail: BigInt(0), head: BigInt(5), entries: [] },
      ],
    });
    await network.indexFiles.write(hotPath(await folderOf(testDomain.groups.map(({ id }) => id))), file);

    const outcome = await createSavedIndex({
      files: network.indexFiles,
      store,
      domain: testDomain,
      seed: 'alice',
      writer: 'w2',
      now: () => NOW,
      hops: 2,
      windowDays: 30,
      budget: Infinity,
      expiryMs: DAY_MS,
      verifyMark: crawler.verifyMark,
      onChange: () => undefined,
    }).load();
    await crawler.syncScope('alice');

    expect(outcome).toMatchObject({ applied: 0, refused: 1 });
    expect((await store.readHomeserverState('hs1')).highWater).toEqual(mark);
    expect((await store.readHomeserverState('hs1')).epoch).toBe(epoch);
    expect(await everything(store)).toEqual(before);
  });
});

describe('the restore check', () => {
  it('reads a homeserver beside its restore check, the first data request asked before the check answers', async () => {
    const { network, store, crawler, crawlerOf } = shrinking();
    await crawler.syncScope('alice');
    network.putJson('u1', postPath(DAY_MS), { text: 'new' });
    const { transport, asked, release } = holding(network, isMarkCheck);
    const reads = network.reads.length;

    const sync = crawlerOf(transport).syncScope('alice');
    await until(() => asked.length > 0, 'the restore check');
    await until(() => network.reads.slice(reads).some((read) => !isMarkCheck(read)), 'a read beside the check');
    release();

    expect((await sync).failedHomeservers).toEqual([]);
    expect(await served(store, 'u1', 'hs1', ACTIVITY)).toEqual(network.liveOf('u1', [POSTS]));
  });

  it('refuses what was read beside a check that finds a restore, and reads the homeserver again under its new name', async () => {
    const { network, store, crawler, kept } = shrinking();
    await crawler.syncScope('alice');
    const { epoch } = await store.readHomeserverState('hs1');
    network.restore('hs1');
    network.del('u1', kept);
    const fresh = postPath(DAY_MS);
    network.putJson('u1', fresh, { text: 'fresh' });
    const { transport, asked, release } = holding(network, isMarkCheck);
    let refused = 0;
    const counting: IndexStore<Post> = {
      ...store,
      commit: async (batch) => {
        const result = await store.commit(batch);
        if (result.stale) refused += 1;
        return result;
      },
    };
    const reads = network.reads.length;

    const sync = createCrawler({ transport, store: counting, domain: testDomain, now: () => NOW }).syncScope('alice');
    await until(() => asked.length > 0, 'the restore check');
    await until(() => network.reads.slice(reads).some((read) => !isMarkCheck(read)), 'a read beside the check');
    release();

    expect((await sync).failedHomeservers).toEqual([]);
    expect(refused).toBeGreaterThan(0);
    expect((await store.readHomeserverState('hs1')).epoch).not.toBe(epoch);
    expect([...(await served(store, 'u1', 'hs1', ACTIVITY)).keys()]).toEqual([fresh]);
    expect(await served(store, 'alice', 'hs1', GRAPH)).toEqual(network.liveOf('alice', [FOLLOWS]));
  });

  it('answers a saved file’s mark unanswered at once while its homeserver backs off, asking nothing', async () => {
    const { network, store, crawler } = harness();
    network.addHomeserver('hs1').addUser('alice', 'hs1');
    network.putJson('alice', postPath(DAY_MS), { text: 'a' });
    await crawler.syncScope('alice');
    const { highWater } = await store.readHomeserverState('hs1');
    if (highWater === null) throw new Error('no mark');
    await store.commit({
      homeserverStates: [{ homeserver: 'hs1', patch: { failure: { failures: 1, retryAt: NOW + 1 } } }],
    });
    const reads = network.reads.length;

    expect(await crawler.verifyMark('hs1', highWater)).toBe('unanswered');
    expect(network.reads).toHaveLength(reads);
  });

  it('finds a restore once the rebuilt log regrew past the mark and its author wrote past it again', async () => {
    const { network, store, crawler, kept } = shrinking();
    await crawler.syncScope('alice');
    const mark = (await store.readHomeserverState('hs1')).highWater;
    expect(mark?.author).toBe('u1');

    // The rebuilt log restarts low; u1 deletes the post and writes until the log passes the old mark, so their newest
    // event lies past it again. Only the event at the mark's cursor tells the logs apart.
    network.restore('hs1');
    network.del('u1', kept);
    for (let i = 0; network.headOf('hs1') <= (mark?.cursor ?? BigInt(0)); i += 1) {
      network.putJson('u1', postPath(DAY_MS - i), { text: `after ${i}` });
    }
    await crawler.syncScope('alice');

    expect((await store.readHomeserverState('hs1')).epoch).toMatch(/^r/);
    expect((await served(store, 'u1', 'hs1', ACTIVITY)).has(kept)).toBe(false);
    expect(await served(store, 'u1', 'hs1', ACTIVITY)).toEqual(network.liveOf('u1', [POSTS]));
  });

  it('keeps what it read when the log was restored to a point at or past the mark, which both logs share', async () => {
    const { network, store, crawler } = shrinking();
    await crawler.syncScope('alice');
    const { epoch, highWater: mark } = await store.readHomeserverState('hs1');
    network.putJson('u1', postPath(DAY_MS), { text: 'lost in the restore' });
    network.rollback('hs1', mark?.cursor ?? BigInt(0));
    const fresh = network.putJson('u1', postPath(DAY_MS / 2), { text: 'after the restore' });
    const reads = network.reads.length;

    await crawler.syncScope('alice');

    expect((await store.readHomeserverState('hs1')).epoch).toBe(epoch);
    // Nothing read again from the stream start: every forward read went on from the stored heads.
    const forward = network.reads.slice(reads).filter((read) => !read.reverse && !isMarkCheck(read));
    expect(forward.flatMap((read) => read.events).every((event) => event.cursor > (mark?.cursor ?? BigInt(0)))).toBe(
      true,
    );
    expect((await served(store, 'u1', 'hs1', ACTIVITY)).get(postPath(DAY_MS / 2))).toBe(fresh);
    expect(await served(store, 'u1', 'hs1', ACTIVITY)).toEqual(network.liveOf('u1', [POSTS]));
  });

  it('drops nothing on a check that comes back empty, failing the homeserver for the sync instead', async () => {
    const { network, store, crawler, crawlerOf, kept } = shrinking();
    await crawler.syncScope('alice');
    const state = await store.readHomeserverState('hs1');
    const before = await everything(store);
    // A database error ends the stream as its end does, and a cut body drops the event it cut: no event either way.
    const empty = crawlerOf({
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: async (request) => (request.limit === 1 ? [] : network.readEvents(request)),
      getPublic: (request) => network.getPublic(request),
      indexFiles: network.indexFiles,
    });

    expect((await empty.syncScope('alice')).failedHomeservers).toEqual(['hs1']);
    expect((await store.readHomeserverState('hs1')).epoch).toBe(state.epoch);
    expect(await everything(store)).toEqual(before);
    // Once the homeserver answers, the next sync reads on from what is stored.
    await store.commit({ homeserverStates: [{ homeserver: 'hs1', patch: { failure: null } }] });
    expect((await crawler.syncScope('alice')).failedHomeservers).toEqual([]);
    expect((await store.readHomeserverState('hs1')).epoch).toBe(state.epoch);
    expect((await served(store, 'u1', 'hs1', ACTIVITY)).has(kept)).toBe(true);
  });

  it('drops nothing when the check is cut short and the author’s newest event lies past the mark', async () => {
    const { network, store, crawlerOf } = shrinking();
    const cut = { on: false };
    const crawler = crawlerOf({
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: async (request) =>
        cut.on && request.limit === 1 && !request.reverse ? [] : network.readEvents(request),
      getPublic: (request) => network.getPublic(request),
      indexFiles: network.indexFiles,
    });
    await crawler.syncScope('alice');
    const { epoch } = await store.readHomeserverState('hs1');
    network.putJson('u1', postPath(DAY_MS), { text: 'after the mark' });
    cut.on = true;

    expect((await crawler.syncScope('alice')).failedHomeservers).toEqual(['hs1']);
    expect((await store.readHomeserverState('hs1')).epoch).toBe(epoch);
  });

  it('finds a restore from an empty check once the author’s newest event lies below the mark', async () => {
    const { network, store, crawler, kept } = shrinking();
    await crawler.syncScope('alice');
    const { epoch, highWater: mark } = await store.readHomeserverState('hs1');
    expect(mark?.author).toBe('u1');
    // Back to just before the mark: u1 keeps only older events, none at or past its cursor.
    network.rollback('hs1', (mark?.cursor ?? BigInt(1)) - BigInt(1));
    const reads = network.reads.length;

    await crawler.syncScope('alice');

    // The check: one event from just below the mark, none, then u1's newest event.
    const checks = network.reads
      .slice(reads)
      .filter((read) => read.limit === 1 && read.users[0] === 'u1')
      .slice(0, 2);
    expect(checks.map(({ reverse, events }) => ({ reverse, events: events.length }))).toEqual([
      { reverse: false, events: 0 },
      { reverse: true, events: 1 },
    ]);
    expect((await store.readHomeserverState('hs1')).epoch).not.toBe(epoch);
    expect((await served(store, 'u1', 'hs1', ACTIVITY)).has(kept)).toBe(false);
    expect(await served(store, 'u1', 'hs1', ACTIVITY)).toEqual(network.liveOf('u1', [POSTS]));
  });

  it('keeps none of the files a fill fetched before a restore it spanned, even where the new log reuses a cursor', async () => {
    const network = new FakeNetwork().addHomeserver('hs1').addUser('alice', 'hs1');
    const paths = [1, 2, 3].map((k) => postPath(k * HOUR_MS));
    for (const path of paths) network.putJson('alice', path, { text: `old ${path}` });
    const synced = createMemoryStore<Post>();
    const scope = { author: 'alice', homeserver: 'hs1', group: ACTIVITY };
    await createCrawler({ transport: network, store: synced, domain: testDomain, now: () => NOW }).syncScope('alice');
    // A device that loaded the runs without their files, under the log's name and mark.
    const store = createMemoryStore<Post>();
    const state = await synced.readHomeserverState('hs1');
    await store.commit({
      applyRuns: (await synced.exportRuns(scope)).map((run) => ({
        ...run,
        entries: run.entries.map((entry): Entry<Post> =>
          entry.kind === 'record' ? { ...entry, data: undefined } : entry,
        ),
      })),
      userHomeservers: [{ user: 'alice', value: { homeserver: 'hs1', signedAt: 1, resolvedAt: NOW } }],
      homeserverStates: [
        {
          homeserver: 'hs1',
          patch: { epoch: state.epoch, ...(state.highWater === null ? {} : { highWater: state.highWater }) },
        },
      ],
      scopeMembers: [{ seed: 'alice', members: new Map([['alice', 0]]) }],
    });
    // The fill's fetches are answered with the bytes as they were when asked, once released.
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let holding = true;
    const crawler = createCrawler({
      transport: {
        resolveHomeserver: (user) => network.resolveHomeserver(user),
        readEvents: (request) => network.readEvents(request),
        getPublic: async (request) => {
          const bytes = await network.getPublic(request);
          if (holding) await released;
          return bytes;
        },
        indexFiles: network.indexFiles,
      },
      store,
      domain: testDomain,
      now: () => NOW,
      sleep: async () => undefined,
    });
    const fill = crawler.hydrate();
    await until(() => crawler.stats().bodyRequests === 3, 'the fill fetches');

    // A restore to before any of it: the new log writes the same paths at the same cursors, with other content.
    network.rollback('hs1', BigInt(0));
    for (const path of paths) network.putJson('alice', path, { text: `new ${path}` });
    holding = false;
    await crawler.syncScope('alice');
    release();
    await fill;

    expect((await store.readHomeserverState('hs1')).epoch).toMatch(/^r/);
    expect(await servedData(store, 'alice', 'hs1', ACTIVITY)).toEqual(
      new Map(paths.map((path) => [path, { text: `new ${path}` }])),
    );
  });
});
