// @vitest-environment node
import { buildFollow, buildUser } from 'pubky-social-specs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeNetwork } from '../fakeNetwork';
import { indexState } from '../indexState';
import { createMemoryStore } from '../memoryStore';
import { fakeTime } from '../runtime.fixtures';
import type { IndexerTransport } from '../transport.types';
import { ALICE, at, blake3Hash, BRAN, CLEO, DION, MINUTE_MS, socialNetwork, T0 } from './social.fixtures';
import type { SocialData } from './social.types';
import { expectNoViewMismatch } from './social.view.fixtures';
import { createSocialIndexer, type SocialIndexer } from './socialIndexer';

const DAY_MS = 24 * 60 * MINUTE_MS;
const DEBOUNCE = 250;
/** Past the time a stored homeserver is used before the resolvers are asked again. */
const LOOKUP_LIFETIME_MS = 7 * 60 * MINUTE_MS;

/** Each update of every view is checked against a full build of the same records. */
vi.mock('./social.view', async (importOriginal) => {
  const { checkedUpdates } = await import('./social.view.fixtures');
  return checkedUpdates(await importOriginal<typeof import('./social.view')>());
});

afterEach(expectNoViewMismatch);

/** Polls with real timers, for work the fake clock does not drive. */
async function until(check: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 1000; i += 1) {
    if (check()) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 2));
  }
  throw new Error(`timed out waiting for ${what}`);
}

/** The fixture network on hs1 and hs2, and hs3 that holds nobody's data, as a homeserver someone just signed up on. */
function movedWorld() {
  const fixture = socialNetwork();
  const network = new FakeNetwork(blake3Hash).addHomeserver('hs1').addHomeserver('hs2').addHomeserver('hs3');
  network.addUser(ALICE, 'hs1').addUser(BRAN, 'hs1').addUser(CLEO, 'hs2').addUser(DION, 'hs2');
  for (const { author, path, body } of fixture.writes) network.put(author, path, body);
  for (const { author, path } of fixture.deletes) network.del(author, path);
  const store = createMemoryStore<SocialData>();
  const time = fakeTime(T0 + DAY_MS);
  const indexerOf = (transport: IndexerTransport = network) => {
    const indexer = createSocialIndexer({
      transport,
      store,
      now: () => time.clock.now,
      schedule: time.schedule,
    });
    return indexer;
  };
  /** A sync after the stored homeservers aged out, so every user is looked up again. */
  const syncLater = async (indexer: SocialIndexer) => {
    time.clock.now += LOOKUP_LIFETIME_MS;
    const synced = indexer.refresh();
    await time.advance(MINUTE_MS);
    await synced;
    await time.advance(DEBOUNCE);
  };
  return { network, store, time, indexerOf, syncLater };
}

const sorted = (users: readonly string[]) => [...users].sort();
const postIds = (indexer: SocialIndexer, author: string) =>
  indexer
    .view()
    .postsBy(author)
    .map(({ postId }) => postId);
const stateOf = (indexer: SocialIndexer) => indexState(indexer.status(), { online: true });

describe('a record that moves to a homeserver that holds none of the data', () => {
  it('keeps the account’s follows and posts read before, and says its homeserver holds none of them', async () => {
    const { network, indexerOf, syncLater } = movedWorld();
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();
    const posts = postIds(indexer, ALICE);
    expect(sorted(indexer.view().following(ALICE))).toEqual(sorted([BRAN, CLEO]));

    network.addUser(ALICE, 'hs3');
    await syncLater(indexer);

    expect(sorted(indexer.view().following(ALICE))).toEqual(sorted([BRAN, CLEO]));
    expect(postIds(indexer, ALICE)).toEqual(posts);
    // Who her follows follow stay in the network: her graph still links them.
    expect(indexer.view().authors).toContain(DION);
    const entry = {
      user: ALICE,
      reason: 'notOnHomeserver',
      homeserver: 'hs3',
      previous: 'hs1',
      error: null,
      retryAt: null,
    };
    expect(indexer.missing()).toEqual([{ ...entry, triedAt: expect.any(Number) }]);
    expect(indexer.status().seedMissing).toMatchObject(entry);
    expect(stateOf(indexer)).toBe('partial');
  });

  it('keeps them when the move is found by a read that went on after a reload during the tags', async () => {
    const { network, indexerOf, time } = movedWorld();
    // Every tag file waits: the first read stays at its tags.
    const held = { tags: 0 };
    const stalled: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: (request) => network.readEvents(request),
      getPublic: async (request) => {
        if (request.path.includes('/tags/')) {
          held.tags += 1;
          return new Promise(() => undefined);
        }
        return network.getPublic(request);
      },
      indexFiles: network.indexFiles,
    };
    const first = indexerOf(stalled);
    first.start(ALICE);
    await until(() => held.tags > 0, 'the first read to reach the tags');
    await time.advance(DEBOUNCE);
    expect(sorted(first.view().following(ALICE))).toEqual(sorted([BRAN, CLEO]));
    const posts = postIds(first, ALICE);
    first.stop();

    network.addUser(ALICE, 'hs3');
    time.clock.now += LOOKUP_LIFETIME_MS;
    const reloaded = indexerOf();
    reloaded.start(ALICE);
    const synced = reloaded.whenSynced();
    await time.advance(MINUTE_MS);
    await synced;
    await time.advance(DEBOUNCE);

    expect(sorted(reloaded.view().following(ALICE))).toEqual(sorted([BRAN, CLEO]));
    expect(postIds(reloaded, ALICE)).toEqual(posts);
    expect(reloaded.missing().map(({ user, reason, previous }) => [user, reason, previous])).toEqual([
      [ALICE, 'notOnHomeserver', 'hs1'],
    ]);
    expect(stateOf(reloaded)).not.toBe('upToDate');
  });

  it('keeps a followed person’s posts and follows read before, and names them missing', async () => {
    const { network, indexerOf, syncLater } = movedWorld();
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();
    const posts = postIds(indexer, CLEO);
    expect(posts.length).toBeGreaterThan(0);

    network.addUser(CLEO, 'hs3');
    await syncLater(indexer);

    expect(postIds(indexer, CLEO)).toEqual(posts);
    expect(indexer.view().following(CLEO)).toEqual([DION]);
    expect(indexer.view().authors).toContain(DION);
    expect(
      indexer.missing().map(({ user, reason, homeserver, previous }) => [user, reason, homeserver, previous]),
    ).toEqual([[CLEO, 'notOnHomeserver', 'hs3', 'hs2']]);
    expect(stateOf(indexer)).toBe('partial');
  });

  it('keeps everything through a move and back, reading the homeserver it came back to on from where it was', async () => {
    const { network, indexerOf, syncLater } = movedWorld();
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();
    const posts = postIds(indexer, ALICE);

    network.addUser(ALICE, 'hs3');
    await syncLater(indexer);
    network.addUser(ALICE, 'hs1');
    const before = network.reads.length;
    await syncLater(indexer);

    expect(sorted(indexer.view().following(ALICE))).toEqual(sorted([BRAN, CLEO]));
    expect(postIds(indexer, ALICE)).toEqual(posts);
    const reread = network.reads
      .slice(before)
      // A restore check reads one event; a page read again from the stream start reads them all.
      .filter(({ homeserver, limit }) => homeserver === 'hs1' && limit > 1)
      .flatMap(({ events }) => events.filter(({ author }) => author === ALICE));
    expect(reread).toEqual([]);
    expect(indexer.missing()).toEqual([]);
    expect(stateOf(indexer)).toBe('upToDate');
  });

  it('keeps them when the homeserver the record moved to does not answer, and names it failing', async () => {
    const { network, indexerOf, syncLater } = movedWorld();
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();
    const posts = postIds(indexer, ALICE);

    network.addUser(ALICE, 'hs3');
    network.setDown('hs3', true);
    await syncLater(indexer);

    expect(sorted(indexer.view().following(ALICE))).toEqual(sorted([BRAN, CLEO]));
    expect(postIds(indexer, ALICE)).toEqual(posts);
    expect(indexer.view().authors).toContain(DION);
    expect(
      indexer.missing().map(({ user, reason, homeserver, previous }) => [user, reason, homeserver, previous]),
    ).toEqual([[ALICE, 'homeserverFailing', 'hs3', 'hs1']]);
    expect(indexer.status().seedMissing).toMatchObject({ reason: 'homeserverFailing', previous: 'hs1' });
    expect(stateOf(indexer)).toBe('partial');
  });

  it('takes the new homeserver’s records once it holds any, and drops the ones read before', async () => {
    const { network, store, indexerOf, syncLater } = movedWorld();
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();

    network.addUser(ALICE, 'hs3');
    for (const built of at(30, () => [buildUser(ALICE, { name: 'Alice, moved' }), buildFollow(ALICE, DION)])) {
      network.put(ALICE, built.path, built.body);
    }
    await syncLater(indexer);

    expect(indexer.view().following(ALICE)).toEqual([DION]);
    expect(indexer.view().profile(ALICE)?.name).toBe('Alice, moved');
    expect(indexer.missing()).toEqual([]);
    expect(indexer.status().seedMissing).toBeNull();
    expect(stateOf(indexer)).toBe('upToDate');
    const left = (await store.listScopes()).filter(
      ({ author, homeserver }) => author === ALICE && homeserver === 'hs1',
    );
    expect(left).toEqual([]);
  });
});
