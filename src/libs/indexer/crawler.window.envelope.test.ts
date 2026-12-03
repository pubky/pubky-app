// @vitest-environment node
//
// Where a window read stops when nothing older than the read is known: no post of the seed's own, no stored clock. The
// window starts at the newest write the envelope of dates (`timeTable.ts`) places before its start, and a person whose
// last dated record read is still inside the window reads on below it.
import { describe, expect, it } from 'vitest';
import { createCrawler } from './crawler';
import { DAY_MS, FOLLOWS, NOW, type Post, POSTS, taggedDomain, TAGS } from './crawler.fixtures';
import { FakeNetwork } from './fakeNetwork';
import { createMemoryStore } from './memoryStore';

const HOUR_MS = DAY_MS / 24;
const SEED = 'seed';
const LIVE = Array.from({ length: 25 }, (_, i) => `live${i}`);
const QUIET = Array.from({ length: 10 }, (_, i) => `quiet${i}`);
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
/** A post path dated `atMs`, unique per `n` for one date: a copy in another tree keeps the date. */
const postAt = (atMs: number, n = 0) => `${POSTS}${BigInt(Math.floor(atMs)) * BigInt(1000) + BigInt(n)}`;
const dateOf = (path: string) => Number(BigInt(path.slice(POSTS.length)) / BigInt(1000));

/**
 * hs1: the seed, who never posted, follows `users`. The quiet ones posted once, 200 days ago; then 40 days of live
 * posting, each live person once a day with a tag every third day.
 */
function world(users: readonly string[] = []) {
  const net = new FakeNetwork().addHomeserver('hs1');
  for (const user of [SEED, ...LIVE, ...QUIET, ...users]) net.addUser(user, 'hs1');
  for (const user of [...LIVE, ...QUIET, ...users]) net.put(SEED, `${FOLLOWS}${user}`);
  for (const user of QUIET) net.putJson(user, postAt(NOW - 200 * DAY_MS), { text: 'old' });
  const live = (day: number) => {
    for (const [i, user] of LIVE.entries()) {
      net.putJson(user, postAt(NOW - day * DAY_MS + i * 60_000), { text: `${user} d${day}` });
      if ((day + i) % 3 === 0) net.put(user, `${TAGS}${user}-${day}`, encode({ text: 'tag' }));
    }
  };
  return { net, live };
}

async function firstSync(net: FakeNetwork) {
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
  const pathsOf = async (author: string, homeserver = 'hs1') => [
    ...(await store.readScope({ author, homeserver, group: 'activity' })).live.keys(),
  ];
  /** Live followees short of 28 posts of the window, with how many they have. */
  const shortWindows = async (users: readonly string[] = LIVE) => {
    const short: string[] = [];
    for (const user of users) {
      const posts = (await pathsOf(user)).filter(
        (path) => path.startsWith(POSTS) && dateOf(path) >= NOW - 28.5 * DAY_MS,
      );
      if (posts.length < 28) short.push(`${user}: ${posts.length}`);
    }
    return short;
  };
  return { store, pathsOf, shortWindows };
}

describe('a window read with nothing older known', () => {
  it('reads every followee’s 30 days through one person’s move above them', async () => {
    const { net, live } = world(['mover']);
    for (let day = 40; day >= 1; day -= 1) live(day);
    // Six hours ago: a year of the mover's posts copied oldest first, each with two tags.
    for (let n = 365; n >= 1; n -= 1) {
      net.putJson('mover', postAt(NOW - n * DAY_MS + HOUR_MS, 1), { text: `copy ${n}` });
      net.put('mover', `${TAGS}c${n}a`, encode({ text: 'tag' }));
      net.put('mover', `${TAGS}c${n}b`, encode({ text: 'tag' }));
    }
    for (const user of LIVE.slice(0, 3)) net.putJson(user, postAt(NOW - 2 * HOUR_MS), { text: `${user} now` });

    const { pathsOf, shortWindows } = await firstSync(net);

    expect(await shortWindows()).toEqual([]);
    const copies = (await pathsOf('mover')).filter(
      (path) => path.startsWith(POSTS) && dateOf(path) >= NOW - 30 * DAY_MS,
    );
    expect(copies).toHaveLength(30);
    // Nothing near the stream start is read.
    for (const user of QUIET) expect(await pathsOf(user)).toEqual([]);
  });

  it('reads every followee’s 30 days through many moves at once, interleaved', async () => {
    const movers = LIVE.slice(0, 10);
    const { net, live } = world();
    for (let day = 40; day >= 1; day -= 1) live(day);
    // Ten live people move together: each copies their 40 days into new paths, in turns, oldest first.
    for (let day = 40; day >= 1; day -= 1) {
      for (const [i, user] of movers.entries()) {
        net.putJson(user, postAt(NOW - day * DAY_MS + i * 60_000, 1), { text: `${user} copy d${day}` });
      }
    }
    net.putJson(LIVE[20], postAt(NOW - 2 * HOUR_MS), { text: 'now' });

    const { pathsOf, shortWindows } = await firstSync(net);

    expect(await shortWindows()).toEqual([]);
    for (const user of QUIET) expect(await pathsOf(user)).toEqual([]);
  });

  it('reads the window of a person who only tags, and not their tags of long ago', async () => {
    const { net, live } = world(['tagger']);
    const old = Array.from({ length: 5 }, (_, i) => `${TAGS}old${i}`);
    for (const path of old) net.put('tagger', path, encode({ text: 'old tag' }));
    for (let day = 40; day >= 1; day -= 1) {
      live(day);
      net.put('tagger', `${TAGS}t${day}`, encode({ text: 'tag' }));
    }

    const { pathsOf, shortWindows } = await firstSync(net);

    expect(await shortWindows()).toEqual([]);
    const tags = await pathsOf('tagger');
    for (let day = 28; day >= 1; day -= 1) expect(tags).toContain(`${TAGS}t${day}`);
    for (const path of old) expect(tags).not.toContain(path);
  });

  it('takes no date ahead of the read as a sign the log is recent', async () => {
    const { net, live } = world();
    // Long ago, under a clock a year ahead, the seed posted with a date still in the future: read first, with its hop.
    net.putJson(SEED, postAt(NOW + 365 * DAY_MS), { text: 'ahead' });
    for (let day = 40; day >= 1; day -= 1) live(day);

    const { pathsOf, shortWindows } = await firstSync(net);

    expect(await shortWindows()).toEqual([]);
    // Taken in, it would date the whole log above it inside the window: forty days read instead of thirty.
    for (const user of LIVE) {
      const older = (await pathsOf(user)).filter((path) => path.startsWith(POSTS) && dateOf(path) < NOW - 32 * DAY_MS);
      expect(older).toEqual([]);
    }
  });

  it('keeps a window through an edit and a delete of old posts at the newest cursors', async () => {
    const { net, live } = world();
    const edited = postAt(NOW - 60 * DAY_MS);
    const deleted = postAt(NOW - 50 * DAY_MS);
    net.putJson(LIVE[5], edited, { text: 'first' });
    net.putJson(LIVE[5], deleted, { text: 'gone' });
    for (let day = 40; day >= 1; day -= 1) live(day);
    net.putJson(LIVE[5], edited, { text: 'edited' });
    net.del(LIVE[5], deleted);

    const { shortWindows } = await firstSync(net);

    expect(await shortWindows()).toEqual([]);
  });

  it('reads a quiet homeserver down to its newest dated write, the newer undated ones above it', async () => {
    const { net, live } = world();
    net.addHomeserver('hs2');
    const far = ['far0', 'far1', 'far2'];
    for (const user of far) {
      net.addUser(user, 'hs2');
      net.put(SEED, `${FOLLOWS}${user}`);
      net.putJson(user, postAt(NOW - 120 * DAY_MS), { text: 'older' });
    }
    for (const user of far) net.putJson(user, postAt(NOW - 90 * DAY_MS), { text: 'newest' });
    for (const user of far) net.put(user, `${TAGS}${user}-recent`, encode({ text: 'tag' }));
    for (let day = 40; day >= 1; day -= 1) live(day);

    const { pathsOf } = await firstSync(net);

    for (const user of far.slice(0, 2)) {
      const paths = await pathsOf(user, 'hs2');
      expect(paths).toContain(`${TAGS}${user}-recent`);
      expect(paths).not.toContain(postAt(NOW - 120 * DAY_MS));
    }
  });
});
