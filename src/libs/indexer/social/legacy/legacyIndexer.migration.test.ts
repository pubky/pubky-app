// @vitest-environment node
//
// A person moves to social v1 while a viewer's device reads them: the move copies every record to the top of their
// homeserver's log, ids and dates kept, the older ones staying where they were. Whenever the move lands, between two
// syncs, inside one or while the device was away for longer than the window, the viewer sees each post, tag, reply and
// follow of theirs once, through one tree, and every link to them from people who did not move still resolves.
import { buildFollow, buildPost, buildTag, buildUri, buildUser } from 'pubky-social-specs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { encodeJson, FakeNetwork } from '../../fakeNetwork';
import { createMemoryStore } from '../../memoryStore';
import { fakeTime } from '../../runtime.fixtures';
import type { IndexerTransport } from '../../transport.types';
import { ALICE, at, blake3Hash, BRAN, CLEO, DION, MINUTE_MS, T0 } from '../social.fixtures';
import type { SocialData } from '../social.types';
import { expectNoViewMismatch } from '../social.view.fixtures';
import { createSocialIndexer, type SocialIndexer } from '../socialIndexer';
import { legacyFollow, legacyPath, legacyPost, legacyPostUri, legacyProfile, legacyTag } from './legacy.fixtures';
import { legacySocialTree } from './legacyTree';

const DAY_MS = 24 * 60 * MINUTE_MS;
const DEBOUNCE = 250;

/** Each update of every view is checked against a full build of the same records. */
vi.mock('../social.view', async (importOriginal) => {
  const { checkedUpdates } = await import('../social.view.fixtures');
  return checkedUpdates(await importOriginal<typeof import('../social.view')>());
});

afterEach(expectNoViewMismatch);

interface PostView {
  details: { id: string; author: string; content: string; uri: string };
  counts: { tags: number; unique_tags: number; replies: number; reposts: number };
  tags: Array<{ label: string; taggers: string[]; taggers_count: number }>;
  relationships: { replied: string | null; reposted: string | null };
}

/**
 * Alice writes social v1 and follows bran and cleo; cleo follows dion. Cleo has only the older tree: a profile, a
 * follow, three posts, her own tag on the first, then a follow of alice and a tag on alice's post, saying when. Bran,
 * on v1, replied to her second post, reposted her third and tagged it, each through the v1 spelling of her post, as
 * the app writes any reference. `move()` writes what the move writes.
 */
function world({ minute = 0 } = {}) {
  const network = new FakeNetwork(blake3Hash).addHomeserver('hs1');
  for (const user of [ALICE, BRAN, CLEO, DION]) network.addUser(user, 'hs1');
  const put = (user: string, built: { path: string; body: Uint8Array }) => network.put(user, built.path, built.body);

  at(minute, () => {
    put(ALICE, buildUser(ALICE, { name: 'Alice' }));
    put(ALICE, buildFollow(ALICE, BRAN));
    put(ALICE, buildFollow(ALICE, CLEO));
    put(BRAN, buildUser(BRAN, { name: 'Bran' }));
    put(DION, buildUser(DION, { name: 'Dion' }));
  });
  // Her posts as the move will copy them, ids and all.
  const copies = [0, 1, 2].map((i) => at(minute + 10 + i, () => buildPost(CLEO, { content: `cleo ${i}` })));
  const [c0, c1, c2] = copies;
  network.put(CLEO, legacyPath.profile, legacyProfile('Cleo'));
  network.put(CLEO, legacyPath.follow(DION), legacyFollow());
  for (const [i, copy] of copies.entries())
    network.put(CLEO, legacyPath.post(copy.id), legacyPost({ content: `cleo ${i}` }));
  network.put(CLEO, legacyPath.tag('T0'), legacyTag(legacyPostUri(CLEO, c0.id), 'mine'));
  // She followed alice back once her posts were written, and tagged alice's post, saying when.
  network.put(CLEO, legacyPath.follow(ALICE), legacyFollow());
  const a0 = at(minute + 5, () => buildPost(ALICE, { content: 'alice' }));
  put(ALICE, a0);
  const taggedAt = (T0 + (minute + 13) * MINUTE_MS) * 1000;
  network.put(
    CLEO,
    legacyPath.tag('T1'),
    encodeJson({ uri: legacyPostUri(ALICE, a0.id), label: 'nice', created_at: taggedAt }),
  );

  const reply = at(minute + 20, () => buildPost(BRAN, { content: 'answer', parent: buildUri(CLEO, 'post', c1.id) }));
  const repost = at(minute + 21, () => buildPost(BRAN, { content: '', embed: buildUri(CLEO, 'post', c2.id) }));
  put(BRAN, reply);
  put(BRAN, repost);
  at(minute + 22, () => put(BRAN, buildTag(BRAN, buildUri(CLEO, 'post', c2.id), 'good')));

  const move = () =>
    at(minute + 30, () => {
      put(CLEO, buildUser(CLEO, { name: 'Cleo' }));
      put(CLEO, buildFollow(CLEO, DION));
      put(CLEO, buildFollow(CLEO, ALICE));
      for (const copy of copies) put(CLEO, copy);
      put(CLEO, buildTag(CLEO, buildUri(CLEO, 'post', c0.id), 'mine'));
      // The copy keeps the date the tag was first written.
      const copy = buildTag(CLEO, buildUri(ALICE, 'post', a0.id), 'nice');
      network.put(
        CLEO,
        copy.path,
        encodeJson({ uri: buildUri(ALICE, 'post', a0.id), label: 'nice', created_at: taggedAt }),
      );
    });

  const time = fakeTime(T0 + minute * MINUTE_MS + DAY_MS);
  const store = createMemoryStore<SocialData>();
  const indexerOf = (transport: IndexerTransport = network) => {
    const indexer = createSocialIndexer({
      transport,
      store,
      now: () => time.clock.now,
      schedule: time.schedule,
      legacyTree: legacySocialTree,
    });
    return indexer;
  };
  return { network, time, indexerOf, move, taggedAtMs: taggedAt / 1000, posts: { c0, c1, c2, reply, repost } };
}

async function postView(indexer: SocialIndexer, author: string, id: string): Promise<PostView> {
  const answer = await indexer.request({ url: `/v1/post/${author}/${id}?viewer_id=${ALICE}`, method: 'GET' });
  expect(answer.status).toBe(200);
  return answer.json as PostView;
}

async function following(indexer: SocialIndexer): Promise<string[]> {
  const answer = await indexer.request({
    url: `/v1/stream/posts/keys?source=following&observer_id=${ALICE}&sorting=timeline&limit=50`,
    method: 'GET',
  });
  return (answer.json as { post_keys: string[] }).post_keys;
}

/** What the viewer sees of cleo, the same before and after she moves but for the spelling of her posts' uris. */
async function seenOfCleo(indexer: SocialIndexer, posts: ReturnType<typeof world>['posts']) {
  const view = indexer.view();
  const [v0, v1, v2] = await Promise.all([posts.c0, posts.c1, posts.c2].map(({ id }) => postView(indexer, CLEO, id)));
  return {
    name: view.profile(CLEO)?.name,
    follows: view.following(CLEO),
    posts: view.postsBy(CLEO).map(({ postId, data }) => [postId, data.content]),
    feed: (await following(indexer)).filter((key) => key.startsWith(CLEO)),
    tagsOnFirst: v0.tags.map(({ label, taggers, taggers_count }) => [label, taggers, taggers_count]),
    countsOnFirst: v0.counts,
    repliesToSecond: v1.counts.replies,
    onThird: [v2.counts.reposts, v2.tags.map(({ label, taggers }) => [label, taggers])],
  };
}

describe('a person who moves to social v1 while the viewer reads them', () => {
  it('shows each record once and keeps every link when the move lands between two syncs', async () => {
    const { time, indexerOf, move, posts } = world();
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();
    await time.advance(DEBOUNCE);
    const before = await seenOfCleo(indexer, posts);
    expect(before.posts).toHaveLength(3);
    expect(before.tagsOnFirst).toEqual([['mine', [CLEO], 1]]);
    expect(before.repliesToSecond).toBe(1);
    expect(before.onThird).toEqual([1, [['good', [BRAN]]]]);

    move();
    const synced = indexer.refresh();
    await time.advance(MINUTE_MS);
    await synced;
    await time.advance(DEBOUNCE);

    expect(await seenOfCleo(indexer, posts)).toEqual(before);
    // Read through social v1 now.
    expect((await postView(indexer, CLEO, posts.c0.id)).details.uri).toBe(buildUri(CLEO, 'post', posts.c0.id));
  });

  it('dates her follows by their first write and her tags by their files, not by the move that copied them', async () => {
    const { time, indexerOf, move, taggedAtMs } = world();
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();
    await time.advance(DEBOUNCE);
    const notified = async () =>
      (await indexer.request({ url: `/v1/user/${ALICE}/notifications`, method: 'GET' })).json as Array<{
        timestamp: number;
        body: { type: string; followed_by?: string; tagged_by?: string };
      }>;
    const fromCleo = async () =>
      (await notified()).filter(({ body }) => body.followed_by === CLEO || body.tagged_by === CLEO);
    const before = await fromCleo();
    expect(before.map(({ body }) => body.type).sort()).toEqual(['new_friend', 'tag_post']);
    expect(before.find(({ body }) => body.type === 'tag_post')?.timestamp).toBe(taggedAtMs);

    move();
    const synced = indexer.refresh();
    await time.advance(MINUTE_MS);
    await synced;
    await time.advance(DEBOUNCE);

    expect(await fromCleo()).toEqual(before);
  });

  it('shows each record once when the move lands inside the first read', async () => {
    const { network, time, indexerOf, move, posts } = world();
    let moved = false;
    // The move lands once the first page of the log was read.
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: async (request) => {
        const events = await network.readEvents(request);
        if (!moved) {
          moved = true;
          move();
        }
        return events;
      },
      getPublic: (request) => network.getPublic(request),
      indexFiles: network.indexFiles,
    };
    const indexer = indexerOf(transport);
    indexer.start(ALICE);
    await indexer.whenSynced();
    await time.advance(DEBOUNCE);
    const first = await seenOfCleo(indexer, posts);
    expect(first.posts).toHaveLength(3);
    expect(new Set(first.feed).size).toBe(first.feed.length);
    expect(first.tagsOnFirst).toEqual([['mine', [CLEO], 1]]);

    const synced = indexer.refresh();
    await time.advance(MINUTE_MS);
    await synced;
    await time.advance(DEBOUNCE);
    const after = await seenOfCleo(indexer, posts);
    expect(after.posts).toEqual(first.posts);
    expect(after.feed).toEqual([posts.c2, posts.c1, posts.c0].map(({ id }) => `${CLEO}:${id}`));
    expect(after.tagsOnFirst).toEqual([['mine', [CLEO], 1]]);
    expect(after.repliesToSecond).toBe(1);
    expect(after.onThird).toEqual([1, [['good', [BRAN]]]]);
  });

  it('shows each record once when the move lands while the device was away for longer than the window', async () => {
    const { time, indexerOf, move, posts, network } = world();
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();
    await time.advance(DEBOUNCE);
    const before = await seenOfCleo(indexer, posts);
    indexer.stop();

    // Forty days later she moves and posts again; the device comes back after, its store as it was.
    time.clock.now += 40 * DAY_MS;
    move();
    const fresh = at(40 * 24 * 60, () => buildPost(CLEO, { content: 'back' }));
    network.put(CLEO, fresh.path, fresh.body);

    const again = indexerOf();
    again.start(ALICE);
    await again.whenSynced();
    await time.advance(DEBOUNCE);
    const view = again.view();
    // Her new post shows, each older one at most once, and never in both trees' spellings.
    const ids = view.postsBy(CLEO).map(({ postId }) => postId);
    expect(ids).toContain(fresh.id);
    expect(new Set(ids).size).toBe(ids.length);
    const feed = (await following(again)).filter((key) => key.startsWith(CLEO));
    expect(feed[0]).toBe(`${CLEO}:${fresh.id}`);
    expect(new Set(feed).size).toBe(feed.length);
    for (const { id } of [posts.c0, posts.c1, posts.c2]) {
      if (!ids.includes(id)) continue;
      const seen = await postView(again, CLEO, id);
      expect(seen.details.uri).toBe(buildUri(CLEO, 'post', id));
    }
    expect(before.posts).toHaveLength(3);
  });
});
