// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createCrawler } from './crawler';
import {
  ACTIVITY,
  DAY_MS,
  FOLLOWS,
  NOW,
  type Post,
  postPath,
  POSTS,
  servedData,
  taggedDomain,
  TAGS,
} from './crawler.fixtures';
import type { StoreChange } from './crawler.types';
import { FakeNetwork } from './fakeNetwork';
import { HomeserverUnreachableError } from './indexer.errors';
import { createMemoryStore } from './memoryStore';
import type { PathPattern } from './pathPattern';
import { createSavedIndex } from './savedIndex';
import { scopeId } from './store.helpers';
import type { IndexStore } from './store.types';
import type { GetPublicRequest, IndexerTransport } from './transport.types';

/** What a commit tells it wrote of these paths: each one's entry after it. */
const wrote = (...paths: string[]) => new Map(paths.map((path) => [path, expect.objectContaining({ path })]));

const MINUTE_MS = 60 * 1000;
const BOB = { author: 'bob', homeserver: 'hs1', group: ACTIVITY };

const isTag = ({ path }: { path: string }) => path.startsWith(TAGS);

/** alice follows bob on hs1. bob wrote a tag and a post older than the window, then a post within it and a tag. */

/** The records whose files the store lists: those the domain fetches. */
const filePaths: PathPattern[] = [
  [POSTS, { any: 'rest' }],
  [TAGS, { any: 'rest' }],
];
function world() {
  const network = new FakeNetwork().addHomeserver('hs1').addUser('alice', 'hs1').addUser('bob', 'hs1');
  network.put('alice', `${FOLLOWS}bob`);
  const paths = { tag1: `${TAGS}t1`, old: postPath(40 * DAY_MS), fresh: postPath(DAY_MS), tag2: `${TAGS}t2` };
  network.putJson('bob', paths.tag1, { text: 't1' });
  network.putJson('bob', paths.old, { text: 'old' });
  network.putJson('bob', paths.fresh, { text: 'fresh' });
  network.putJson('bob', paths.tag2, { text: 't2' });
  const state = { failTags: false, gets: [] as GetPublicRequest[] };
  const transport: IndexerTransport = {
    resolveHomeserver: (user) => network.resolveHomeserver(user),
    readEvents: (request) => network.readEvents(request),
    getPublic: async (request) => {
      state.gets.push(request);
      if (state.failTags && isTag(request)) throw new HomeserverUnreachableError(request.author);
      return network.getPublic(request);
    },
    indexFiles: network.indexFiles,
  };
  const clock = { now: NOW };
  const crawlerOf = (store: IndexStore<Post>) =>
    createCrawler<Post>({
      transport,
      store,
      domain: taggedDomain,
      now: () => clock.now,
      sleep: async (ms) => {
        clock.now += ms;
      },
    });
  const store = createMemoryStore<Post>({ filePaths });
  const crawler = crawlerOf(store);
  const commits: StoreChange[] = [];
  crawler.onCommit((change) => commits.push(change));
  return { network, paths, state, clock, store, crawler, crawlerOf, commits };
}

describe('crawler files fetched after the commit', () => {
  it('commits a run once its posts are in, and leaves its tags to hydrate, which commits each one', async () => {
    const { paths, state, store, crawler, commits } = world();

    await crawler.syncScope('alice');

    expect(state.gets.map(({ path }) => path)).toEqual([paths.fresh]);
    expect(await servedData(store, 'bob', 'hs1', ACTIVITY)).toEqual(
      new Map([
        [paths.fresh, { text: 'fresh' }],
        [paths.tag2, undefined],
      ]),
    );
    expect(commits.some(({ scopes }) => scopes.some((scope) => scopeId(scope) === scopeId(BOB)))).toBe(true);
    expect((await store.readUnfilled()).items).toHaveLength(1);
    const coverage = await store.readCoverage(BOB);
    const mark = commits.length;

    expect(await crawler.hydrate()).toMatchObject({ fetched: 1, remaining: 0, failedHomeservers: [] });

    expect((await servedData(store, 'bob', 'hs1', ACTIVITY)).get(paths.tag2)).toEqual({ text: 't2' });
    expect(await store.readCoverage(BOB)).toEqual(coverage);
    expect(commits.slice(mark)).toEqual([
      {
        scopes: [BOB],
        seeds: [],
        written: [
          { scope: BOB, from: expect.any(Number), to: expect.any(Number), coverage, entries: wrote(paths.tag2) },
        ],
      },
    ]);
    expect((await store.readUnfilled()).items).toEqual([]);
    const gets = state.gets.length;
    await crawler.syncScope('alice');
    expect(await crawler.hydrate()).toMatchObject({ fetched: 0, remaining: 0, failedHomeservers: [] });
    expect(state.gets).toHaveLength(gets);
  });

  it('keeps the posts and the coverage when the tag fetch fails, and fetches the tags on a later call', async () => {
    const { network, paths, state, clock, store, crawler } = world();
    state.failTags = true;
    await crawler.syncScope('alice');

    expect(await crawler.hydrate()).toMatchObject({ fetched: 0, remaining: 1, failedHomeservers: ['hs1'] });

    expect(await servedData(store, 'bob', 'hs1', ACTIVITY)).toEqual(
      new Map([
        [paths.fresh, { text: 'fresh' }],
        [paths.tag2, undefined],
      ]),
    );
    const coverage = await store.readCoverage(BOB);
    expect(coverage[coverage.length - 1].head).toBe(network.headOf('hs1'));
    expect((await store.readHomeserverState('hs1')).failure).toEqual({ failures: 1, retryAt: clock.now + MINUTE_MS });
    expect((await store.readUnfilled()).items).toHaveLength(1);

    state.failTags = false;
    clock.now += MINUTE_MS;
    await crawler.syncScope('alice');
    expect(await crawler.hydrate()).toMatchObject({ fetched: 1, remaining: 0, failedHomeservers: [] });
    expect((await servedData(store, 'bob', 'hs1', ACTIVITY)).get(paths.tag2)).toEqual({ text: 't2' });
  });

  it('commits a backfill page with its posts and leaves its tags to hydrate', async () => {
    const { paths, state, store, crawler } = world();
    await crawler.syncScope('alice');
    await crawler.hydrate();
    const gets = state.gets.length;

    expect(await crawler.backfill('bob', ACTIVITY, 1)).toMatchObject({ pages: 1 });

    expect(state.gets.slice(gets).map(({ path }) => path)).toEqual([paths.old]);
    const served = await servedData(store, 'bob', 'hs1', ACTIVITY);
    expect(served.get(paths.old)).toEqual({ text: 'old' });
    expect(served.has(paths.tag1)).toBe(true);
    expect(served.get(paths.tag1)).toBeUndefined();
    expect((await store.readUnfilled()).items).toHaveLength(1);

    expect(await crawler.hydrate()).toMatchObject({ fetched: 1, remaining: 0, failedHomeservers: [] });
    expect((await servedData(store, 'bob', 'hs1', ACTIVITY)).get(paths.tag1)).toEqual({ text: 't1' });
  });

  it('saves pending tags without data, and a device that loads them fetches only the tags', async () => {
    const { network, paths, state, store, crawler, crawlerOf } = world();
    await crawler.syncScope('alice');
    const savedOf = (writer: string, into: IndexStore<Post>) =>
      createSavedIndex({
        files: network.indexFiles,
        store: into,
        domain: taggedDomain,
        seed: 'alice',
        writer,
        now: () => NOW,
        hops: 2,
        windowDays: 30,
        budget: Infinity,
        expiryMs: DAY_MS,
        verifyMark: crawlerOf(into).verifyMark,
        onChange: () => undefined,
      });
    expect(await savedOf('w1', store).flush(true)).toBe('folded');

    const other = createMemoryStore<Post>({ filePaths });
    const outcome = await savedOf('w2', other).load();
    expect(outcome.applied).toBe(1);
    expect(await servedData(other, 'bob', 'hs1', ACTIVITY)).toEqual(await servedData(store, 'bob', 'hs1', ACTIVITY));

    const loader = crawlerOf(other);
    expect((await other.readUnfilled()).items).toHaveLength(1);
    const gets = state.gets.length;
    expect(await loader.hydrate()).toMatchObject({
      fetched: 1,
      remaining: 0,
      failedHomeservers: [],
    });
    expect(state.gets.slice(gets).map(({ path }) => path)).toEqual([paths.tag2]);
    await crawler.hydrate();
    expect(await other.exportRuns(BOB)).toEqual(await store.exportRuns(BOB));
  });
});
