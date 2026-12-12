// @vitest-environment node
import { buildFollow, buildPost } from 'pubky-social-specs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CrawlerOptions } from '../crawler.types';
import { FakeNetwork } from '../fakeNetwork';
import { createMemoryStore } from '../memoryStore';
import { fakeTime, settle } from '../runtime.fixtures';
import type { IndexStore } from '../store.types';
import { ALICE, at, blake3Hash, BRAN, CLEO, DAY_MS, DION, socialNetwork, T0 } from './social.fixtures';
import { emptyCounts, type RecordCounts, recordsIn, type SocialStats } from './social.stats';
import type { SocialData } from './social.types';
import { expectNoViewMismatch } from './social.view.fixtures';
import { createSocialIndexer } from './socialIndexer';

/** Each update of every view is checked against a full build of the same records. */
vi.mock('./social.view', async (importOriginal) => {
  const { checkedUpdates } = await import('./social.view.fixtures');
  return checkedUpdates(await importOriginal<typeof import('./social.view')>());
});

afterEach(expectNoViewMismatch);

/** The fixture network on two homeservers: alice and bran on hs1, cleo and dion on hs2. */
function world(crawler: Partial<CrawlerOptions> = {}, wrap = (store: IndexStore<SocialData>) => store) {
  const fixture = socialNetwork();
  const network = new FakeNetwork(blake3Hash).addHomeserver('hs1').addHomeserver('hs2');
  network.addUser(ALICE, 'hs1').addUser(BRAN, 'hs1').addUser(CLEO, 'hs2').addUser(DION, 'hs2');
  for (const { author, path, body } of fixture.writes) network.put(author, path, body);
  for (const { author, path } of fixture.deletes) network.del(author, path);
  const time = fakeTime(T0 + DAY_MS);
  const indexer = createSocialIndexer({
    transport: network,
    store: wrap(createMemoryStore<SocialData>()),
    now: () => time.clock.now,
    schedule: time.schedule,
    options: { crawler },
  });
  return { network, time, indexer };
}

function sum(counts: readonly RecordCounts[]): RecordCounts {
  const total = emptyCounts();
  for (const one of counts) {
    for (const key of Object.keys(total) as Array<keyof RecordCounts>) total[key] += one[key];
  }
  return total;
}

/** Totals are the sum of the hops and of the people, and the homeservers' records the sum of their people's. */
function expectConsistent(stats: SocialStats): void {
  expect(sum(stats.hops.map(({ records }) => records))).toEqual(stats.totals);
  expect(sum(stats.persons.map(({ records }) => records))).toEqual(stats.totals);
  expect(stats.hops.reduce((people, hop) => people + hop.people, 0)).toBe(stats.people);
  expect(stats.homeservers.reduce((people, { people: served }) => people + served, 0)).toBe(
    stats.persons.filter(({ homeserver }) => homeserver !== null).length,
  );
  expect(stats.homeservers.reduce((records, { records: held }) => records + held, 0)).toBe(recordsIn(stats.totals));
}

describe('SocialIndexer.stats', () => {
  it('counts who one more hop would add from the graphs the farthest hop stored, and who it cannot tell', async () => {
    // One hop crawled: the graphs of alice's follows name dion, two hops out.
    const { indexer } = world({ hops: 1 });
    indexer.start(ALICE);
    await indexer.whenSynced();

    const stats = await indexer.stats();

    expect(stats.hops.map(({ people }) => people)).toEqual([1, 2]);
    expect(stats.next).toEqual({ hop: 2, people: 1, unknown: 0, capped: false });
    expect(stats.feeds.find(({ feed }) => feed === 'network')?.posts).toBeNull();
    expect(stats.totals.windowedBytes).toBeGreaterThan(0);
    expect(stats.totals.windowedBytes).toBeLessThan(stats.totals.estimatedBytes);
  });

  it('streams the posts of every hop read in the All feed, and of no hop past it', async () => {
    const all = async (hops: number) => {
      const { indexer } = world({ hops });
      indexer.start(ALICE);
      await indexer.whenSynced();
      return (await indexer.stats()).feeds.find(({ feed }) => feed === 'all')?.posts;
    };
    const [one, two] = [await all(1), await all(2)];
    expect(two).toBeGreaterThan(one ?? 0);
    expect(await all(3)).toBe(two);
  });

  it('caps who one more hop would add at the users the scope may still take', async () => {
    const { indexer } = world({ hops: 1, maxUsers: 3 });
    indexer.start(ALICE);
    await indexer.whenSynced();

    expect((await indexer.stats()).next).toEqual({ hop: 2, people: 0, unknown: 0, capped: true });
  });

  it('counts what the store holds per hop, person, homeserver and feed, adding up across each', async () => {
    const { indexer } = world();
    indexer.start(ALICE);
    await indexer.whenSynced();

    const stats = await indexer.stats();

    expectConsistent(stats);
    expect(stats).toMatchObject({ seed: ALICE, people: 4, leftover: emptyCounts() });
    expect(stats.hops.map(({ people }) => people)).toEqual([1, 2, 1]);
    expect(stats.totals).toMatchObject({
      // A post whose file holds no valid post is still a stored post.
      posts: 5,
      replies: 3,
      reposts: 2,
      postTags: 4,
      userTags: 3,
      otherTags: 1,
      follows: 5,
      profiles: 3,
      waiting: 0,
    });
    expect(stats.totals.tombstones).toBeGreaterThanOrEqual(1);
    expect(stats.totals.estimatedBytes).toBeGreaterThan(0);
    expect(stats.persons.map(({ user, hop }) => [user, hop])).toEqual([
      [ALICE, 0],
      ...[BRAN, CLEO].sort().map((user) => [user, 1]),
      [DION, 2],
    ]);
    const alice = stats.persons[0];
    expect(alice).toMatchObject({ homeserver: 'hs1', name: 'Alice', historyComplete: true, state: 'ok' });
    expect(alice.records).toMatchObject({ posts: 2, follows: 2, profiles: 1, tombstones: 1 });
    expect(alice.oldestMs).not.toBeNull();
    expect(alice.newestMs ?? 0).toBeGreaterThanOrEqual(alice.oldestMs ?? 0);
    expect(stats.homeservers.map(({ homeserver, people, state }) => [homeserver, people, state])).toEqual([
      ['hs1', 2, 'ok'],
      ['hs2', 2, 'ok'],
    ]);
    expect(Object.fromEntries(stats.feeds.map(({ feed, posts }) => [feed, posts]))).toMatchObject({
      me: 2,
      following: 3,
    });
    expect(stats.visits.kinds.every(({ held }) => held === 0)).toBe(true);
    expect(recordsIn(stats.visits.records)).toBe(0);
  });

  it('counts a visited user outside the scope under visits, not under any hop', async () => {
    const { indexer } = world({ hops: 1 });
    indexer.start(ALICE);
    await indexer.whenSynced();
    const before = await indexer.stats();

    await indexer.ensureUser(DION);
    const stats = await indexer.stats();

    expectConsistent(stats);
    expect(stats.totals).toEqual(before.totals);
    expect(stats.hops.map(({ people }) => people)).toEqual([1, 2]);
    expect(stats.persons.map(({ user }) => user)).not.toContain(DION);
    expect(stats.visits.kinds.find(({ kind }) => kind === 'user')).toEqual({ kind: 'user', held: 1, limit: 50 });
    // Dion's reply and collection.
    expect(stats.visits.records).toMatchObject({ replies: 1, posts: 1 });
  });

  it('counts posts older than the window apart from the files a fill waits for, and never as partial', async () => {
    const { network, indexer } = world({ windowDays: 0.5 });
    // A day on, alice posts, then copies an old post under a new path: history to a half-day window.
    const today = at(1430, () => buildPost(ALICE, { content: 'today' }));
    network.put(ALICE, today.path, today.body);
    const copy = at(5, () => buildPost(ALICE, { content: 'copied' }));
    network.put(ALICE, copy.path, copy.body);
    indexer.start(ALICE);
    await indexer.whenSynced();

    const stats = await indexer.stats();

    expectConsistent(stats);
    const alice = stats.persons.find(({ user }) => user === ALICE);
    expect(alice?.records).toMatchObject({ older: 1, waiting: 0 });
    expect(alice?.state).toBe('ok');
    // Served from where the read stream ends, at the newest write dated before the window start: the copy is older.
    const { sinceMs } = indexer.view().historyOf(ALICE);
    expect(sinceMs).toBeLessThan(T0 + DAY_MS / 2);
    expect(sinceMs).toBeGreaterThan(T0 + 5 * 60 * 1000);
  });

  it('marks a member whose homeserver fails, and one with no homeserver, as unreachable', async () => {
    const { network, time, indexer } = world();
    const ghost = `${'k'.repeat(51)}o`;
    const follow = buildFollow(ALICE, ghost);
    network.put(ALICE, follow.path, follow.body);
    network.setDown('hs2', true);
    indexer.start(ALICE);
    // Past every retry wait of the reads of hs2.
    await time.advance(30 * 1000);
    await indexer.whenSynced();

    const stats = await indexer.stats();

    expectConsistent(stats);
    const state = Object.fromEntries(stats.persons.map(({ user, state: of }) => [user, of]));
    expect(state).toEqual({ [ALICE]: 'ok', [BRAN]: 'ok', [CLEO]: 'unreachable', [ghost]: 'unreachable' });
    expect(stats.persons.find(({ user }) => user === ghost)).toMatchObject({ homeserver: null, hop: 1 });
    expect(stats.homeservers.find(({ homeserver }) => homeserver === 'hs2')).toMatchObject({ people: 1, records: 0 });
    expect(stats.homeservers.find(({ homeserver }) => homeserver === 'hs2')?.state).not.toBe('ok');
  });

  it('gives diagnostics as plain JSON: status, homeservers, missing users, log and a summary without the lists', async () => {
    const { network, time, indexer } = world();
    const ghost = `${'k'.repeat(51)}o`;
    const follow = buildFollow(ALICE, ghost);
    network.put(ALICE, follow.path, follow.body);
    network.setDown('hs2', true);
    indexer.start(ALICE);
    await time.advance(30 * 1000);
    await indexer.whenSynced();

    const diagnostics = await indexer.diagnostics();

    expect(JSON.parse(JSON.stringify(diagnostics))).toEqual(diagnostics);
    expect(diagnostics.stats).toMatchObject({ seed: ALICE, people: 4, homeservers: 2, unreachable: 2 });
    expect(diagnostics.stats).not.toHaveProperty('persons');
    expect(diagnostics.missing.map(({ user, reason }) => [user, reason]).sort()).toEqual(
      [
        [CLEO, 'homeserverFailing'],
        [ghost, 'noPacket'],
      ].sort(),
    );
    expect(diagnostics.log.map(({ kind }) => kind)).toContain('sync.ended');
    expect(diagnostics.status.seed).toBe(ALICE);
  });

  it('reads again no scope the view holds at the same stamp', async () => {
    const reads = { scopes: 0 };
    const { indexer } = world({}, (store) => ({
      ...store,
      readScope: (scope) => {
        reads.scopes += 1;
        return store.readScope(scope);
      },
    }));
    indexer.start(ALICE);
    await indexer.whenSynced();
    await settle();

    reads.scopes = 0;
    const stats = await indexer.stats();

    expect(stats.people).toBe(4);
    expect(reads.scopes).toBe(0);
  });
});
