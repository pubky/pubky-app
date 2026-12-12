// @vitest-environment node
//
// Shaped like a production first read: the seed follows 61 people on one homeserver, 25 of
// them post every day, and one followee copied their whole history into a new tree a few hours ago: hundreds of posts
// written now with the ids, and so the dates, they had when first written, plus their tags. The window read of the
// followees stops where the homeserver clock places the window start; that clock trusted the copies and placed the
// start a few hours back, so the first sync stored the copier's history and only the last hours of everyone else.
import { describe, expect, it } from 'vitest';
import { createCrawler } from './crawler';
import { DAY_MS, FOLLOWS, NOW, type Post, POSTS, taggedDomain, TAGS } from './crawler.fixtures';
import { FakeNetwork } from './fakeNetwork';
import { createMemoryStore } from './memoryStore';

const HOUR_MS = DAY_MS / 24;
const HS = 'hs1';
const SEED = 'seed';
const COPIER = 'copier';
const LIVE = Array.from({ length: 25 }, (_, i) => `live${i}`);
const QUIET = Array.from({ length: 35 }, (_, i) => `quiet${i}`);
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
/** A post path dated `atMs`: its id is the time in microseconds, unique per author through `n`. */
const postAt = (atMs: number, n = 0) => `${POSTS}${BigInt(Math.floor(atMs)) * BigInt(1000) + BigInt(n)}`;

function network() {
  const net = new FakeNetwork().addHomeserver(HS);
  for (const user of [SEED, COPIER, ...LIVE, ...QUIET]) net.addUser(user, HS);
  for (const user of [COPIER, ...LIVE, ...QUIET]) net.put(SEED, `${FOLLOWS}${user}`);
  // The seed's own year of posts, one a week, read first as hop 0: true dates.
  for (let week = 52; week >= 1; week -= 1) net.putJson(SEED, postAt(NOW - week * 7 * DAY_MS), { text: `s${week}` });
  // The quiet ones posted once, long ago.
  for (const user of QUIET) net.putJson(user, postAt(NOW - 200 * DAY_MS), { text: 'old' });
  // 40 days of live posting: every live followee posts each day, written when dated, with a tag or two between.
  for (let day = 40; day >= 1; day -= 1) {
    for (const [i, user] of LIVE.entries()) {
      net.putJson(user, postAt(NOW - day * DAY_MS + i * 60_000), { text: `${user} d${day}` });
      if (i % 3 === 0) net.put(user, `${TAGS}${user}-${day}`, encode({ text: 'tag' }));
    }
  }
  // Six hours ago the copier wrote 400 posts dated over the last 400 days, oldest first, each with two tags.
  for (let n = 400; n >= 1; n -= 1) {
    net.putJson(COPIER, postAt(NOW - n * DAY_MS + 30 * 60_000, n), { text: `copy ${n}` });
    net.put(COPIER, `${TAGS}c${n}a`, encode({ text: 'tag' }));
    net.put(COPIER, `${TAGS}c${n}b`, encode({ text: 'tag' }));
  }
  // The last hours: a few live posts above the copies.
  for (const user of LIVE.slice(0, 3)) net.putJson(user, postAt(NOW - 2 * HOUR_MS), { text: `${user} now` });
  return net;
}

async function storedPosts(store: ReturnType<typeof createMemoryStore<Post>>, author: string) {
  const { live } = await store.readScope({ author, homeserver: HS, group: 'activity' });
  return [...live.keys()].filter((path) => path.startsWith(POSTS));
}

describe('window read after a backdated copy of one followee’s history', () => {
  it('stores every followee’s posts of the last 30 days after the first sync, not only the copier’s', async () => {
    const net = network();
    const store = createMemoryStore<Post>();
    const crawler = createCrawler<Post>({
      transport: net,
      store,
      domain: taggedDomain,
      now: () => NOW,
      sleep: async () => undefined,
      // Pages and slices scaled down with the network: the production read pages 1,000 events of 50 people.
      options: { pageLimit: 200, sliceLimit: 50 },
    });

    await crawler.syncScope(SEED);

    const windowStart = NOW - 30 * DAY_MS;
    const dateOf = (path: string) => Number(BigInt(path.slice(POSTS.length)) / BigInt(1000));
    const inWindow = (path: string) => dateOf(path) >= windowStart;
    const clearlyInWindow = (path: string) => dateOf(path) >= NOW - 28.5 * DAY_MS;
    const authorsWithWindowPosts: string[] = [];
    const missing: string[] = [];
    for (const user of LIVE) {
      const posts = (await storedPosts(store, user)).filter(inWindow);
      if (posts.length > 0) authorsWithWindowPosts.push(user);
      // Each live followee wrote 30 posts in the window; the clock may place its start a little off, never days off.
      if (posts.filter(clearlyInWindow).length < 28) missing.push(`${user}: ${posts.length}`);
    }
    expect(missing).toEqual([]);
    expect(authorsWithWindowPosts).toHaveLength(LIVE.length);
    // The copier's copies of the window are theirs to show too.
    expect((await storedPosts(store, COPIER)).filter(clearlyInWindow).length).toBeGreaterThanOrEqual(28);
  });

  it('places the window start at 30 days ago, whatever a burst of copies claims', async () => {
    const net = network();
    const store = createMemoryStore<Post>();
    const crawler = createCrawler<Post>({
      transport: net,
      store,
      domain: taggedDomain,
      now: () => NOW,
      sleep: async () => undefined,
      options: { pageLimit: 200, sliceLimit: 50 },
    });

    await crawler.syncScope(SEED);

    // A live followee's stored range reaches below their posts of 28 days ago.
    const coverage = await store.readCoverage({ author: LIVE[10], homeserver: HS, group: 'activity' });
    const top = coverage[coverage.length - 1];
    const windowPosts = [...net.lastEvents(LIVE[10], [POSTS])].filter(
      ([path]) => Number(BigInt(path.slice(POSTS.length)) / BigInt(1000)) >= NOW - 28.5 * DAY_MS,
    );
    const firstInWindow = windowPosts.map(([, event]) => event).sort((a, b) => (a.cursor < b.cursor ? -1 : 1))[0];
    expect(firstInWindow).toBeDefined();
    expect(top.tail < (firstInWindow?.cursor ?? BigInt(0))).toBe(true);
  });
});
