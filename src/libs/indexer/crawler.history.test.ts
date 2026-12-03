// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createCrawler } from './crawler';
import { ACTIVITY, DAY_MS, FOLLOWS, NOW, type Post, postPath, POSTS, servedData, testDomain } from './crawler.fixtures';
import type { CrawlerOptions } from './crawler.types';
import { CURSOR_ZERO } from './cursor';
import { FakeNetwork } from './fakeNetwork';
import { createMemoryStore } from './memoryStore';
import type { IndexerTransport } from './transport.types';

/**
 * alice follows quiet, who posted daily for 40 days, and mover, who posted daily for `days` days and then wrote copies
 * of posts as old as `ages` (in days), newest first, as a move to another tree writes an old history again.
 */
function world(ages: readonly number[], options: Partial<CrawlerOptions> = {}, days = 10) {
  const network = new FakeNetwork().addHomeserver('hs1');
  for (const user of ['alice', 'quiet', 'mover']) network.addUser(user, 'hs1');
  network.put('alice', `${FOLLOWS}quiet`);
  network.put('alice', `${FOLLOWS}mover`);
  for (let day = 40; day >= 1; day -= 1) {
    network.putJson('quiet', postPath(day * DAY_MS), { text: `q${day}` });
    if (day <= days) network.putJson('mover', postPath(day * DAY_MS + 1), { text: `m${day}` });
  }
  const copied = ages.map((age) => postPath(age * DAY_MS + 2));
  for (const path of copied) network.putJson('mover', path, { text: path });
  const store = createMemoryStore<Post>();
  const fetched: string[] = [];
  const transport: IndexerTransport = {
    resolveHomeserver: (user) => network.resolveHomeserver(user),
    readEvents: (request) => network.readEvents(request),
    getPublic: (request) => {
      fetched.push(request.path);
      return network.getPublic(request);
    },
    indexFiles: network.indexFiles,
  };
  const crawler = createCrawler<Post>({
    transport,
    store,
    domain: testDomain,
    now: () => NOW,
    sleep: async () => undefined,
    options,
  });
  const mover = { author: 'mover', homeserver: 'hs1', group: ACTIVITY };
  const copyFetches = () => fetched.filter((path) => copied.includes(path)).length;
  return { network, store, crawler, mover, copied, fetched, copyFetches };
}

/** Thirty posts a year old and older. */
const YEAR_AGO = Array.from({ length: 30 }, (_, i) => 365 + i);

describe('history: records older than the window', () => {
  it('commits a rewrite of old posts as events alone, fetching only the posts of the window', async () => {
    // A cap of 10 posts would stop a window that counted the copies as its posts.
    const { network, store, crawler, mover, copied, copyFetches } = world(YEAR_AGO, { windowMaxEntries: 10 });

    await crawler.syncScope('alice');

    expect(copyFetches()).toBe(0);
    const data = await servedData(store, 'mover', 'hs1', ACTIVITY);
    expect(copied.every((path) => data.has(path) && data.get(path) === undefined)).toBe(true);
    expect([...data].filter(([, post]) => post !== undefined)).toHaveLength(10);
    // Not capped: the range reaches below every post of the window.
    const [range] = await store.readCoverage(mover);
    expect(range.tail).toBeLessThan(network.liveOf('mover', [POSTS]).get(postPath(10 * DAY_MS + 1)) ?? CURSOR_ZERO);
  });

  it('leaves history out of the fill, which then reports nothing left to fetch', async () => {
    const { crawler, copyFetches } = world(YEAR_AGO);
    await crawler.syncScope('alice');

    expect(await crawler.hydrate()).toMatchObject({ fetched: 0, remaining: 0, failedHomeservers: [] });
    expect(copyFetches()).toBe(0);
  });

  it('leaves the history a forward read brings to a backfill too', async () => {
    const { network, store, crawler } = world([]);
    await crawler.syncScope('alice');
    const late = Array.from({ length: 5 }, (_, i) => network.putJson('mover', postPath((400 + i) * DAY_MS), { i }));
    const fresh = postPath(DAY_MS / 2);
    network.putJson('mover', fresh, { text: 'fresh' });

    await crawler.syncScope('alice');

    const data = await servedData(store, 'mover', 'hs1', ACTIVITY);
    expect(data.get(fresh)).toEqual({ text: 'fresh' });
    expect(late).toHaveLength(5);
    expect([...data].filter(([path, post]) => post === undefined && path !== fresh)).toHaveLength(5);
  });

  it('backfills older posts newest by their own time, whether stored as history or below where the read stream ends', async () => {
    // mover posted daily for 40 days, then copied the ten posts 31 to 40 days old under new paths.
    const ages = Array.from({ length: 10 }, (_, i) => 31 + i);
    const { network, crawler, fetched } = world(ages, { sliceLimit: 10 }, 40);
    await crawler.syncScope('alice');
    const original = (age: number) => postPath(age * DAY_MS + 1);
    const copy = (age: number) => postPath(age * DAY_MS + 2);
    // Every post older than the window, newest first: a post at day 30 is a millisecond older than its start.
    const older = [original(30), ...ages.flatMap((age) => [original(age), copy(age)])];
    expect(fetched.filter((path) => older.includes(path))).toEqual([]);
    fetched.length = 0;
    const reads = network.reads.length;

    // The read stream ends at quiet's day 31, the newest write dated before the window start: of the history stored
    // above it, only the post of day 30 is as late as that end.
    expect(await crawler.backfill('mover', ACTIVITY, 1)).toMatchObject({ pages: 1, events: 0, files: 1 });
    expect(fetched).toEqual([older[0]]);
    fetched.length = 0;
    // Then the slice below it, and the newest ten of everything older, copies and originals alike, newest first.
    const next = await crawler.backfill('mover', ACTIVITY, 1);
    expect(next).toMatchObject({ pages: 1, files: 10 });
    expect(next.events).toBeGreaterThan(0);
    expect(new Set(fetched)).toEqual(new Set(older.slice(1, 11)));
    expect(network.reads.slice(reads).filter(({ reverse, limit }) => reverse && limit === 10)).toHaveLength(1);
  });

  it('reads to the stream start, fetching what it brings, until every post has its file', async () => {
    const { store, crawler } = world([], { sliceLimit: 10 });
    await crawler.syncScope('alice');

    expect(await crawler.backfill('quiet', ACTIVITY, 5)).toMatchObject({ tail: CURSOR_ZERO });
    const data = await servedData(store, 'quiet', 'hs1', ACTIVITY);
    expect(data.size).toBe(40);
    expect([...data.values()].every((post) => post !== undefined)).toBe(true);
  });
});
