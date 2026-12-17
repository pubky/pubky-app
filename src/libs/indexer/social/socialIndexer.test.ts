// @vitest-environment node
import { buildFollow, buildPost, buildTag, buildUri, buildUser, type BuiltPost } from 'pubky-social-specs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CrawlerOptions } from '../crawler.types';
import { FakeNetwork } from '../fakeNetwork';
import { IndexerNotStartedError } from '../indexer.errors';
import { decodeIndexFile, encodeIndexFile } from '../indexFile';
import { createMemoryStore } from '../memoryStore';
import { createTabs, fakeTime, settle } from '../runtime.fixtures';
import type { RuntimeOptions } from '../runtime.types';
import type { IndexStore } from '../store.types';
import type { IndexerTransport } from '../transport.types';
import { UnavailableQueryError } from './queries/queries.errors';
import { SOCIAL_ACTIVITY, SOCIAL_GRAPH } from './social.domain';
import { ALICE, at, blake3Hash, BRAN, CLEO, DION, MINUTE_MS, socialNetwork, T0 } from './social.fixtures';
import type { SocialData } from './social.types';
import { expectNoViewMismatch } from './social.view.fixtures';
import { createSocialIndexer, type SocialChange } from './socialIndexer';

const DAY_MS = 24 * 60 * MINUTE_MS;
const DEBOUNCE = 250;
/** The reading tab tells the others what it knows at most this often. */
const REPORT_MS = 1000;
const FOLLOWING = `/v1/stream/posts/keys?source=following&viewer_id=${ALICE}&sorting=timeline&limit=10&observer_id=${ALICE}`;
const authorStream = (author: string) =>
  `/v1/stream/posts/keys?source=author&viewer_id=${ALICE}&sorting=timeline&limit=10&author_id=${author}`;
const key = (author: string, post: BuiltPost) => `${author}:${post.id}`;

/** Polls with real timers: the saved index gzips outside the fake clock. */
async function until(check: () => boolean | Promise<boolean>, what: string): Promise<void> {
  for (let i = 0; i < 1000; i += 1) {
    if (await check()) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 2));
  }
  throw new Error(`timed out waiting for ${what}`);
}

/** The network as a transport that counts the index files it writes. */
function countingWrites(network: FakeNetwork) {
  const state = { writes: 0 };
  const transport: IndexerTransport = {
    resolveHomeserver: (user) => network.resolveHomeserver(user),
    readEvents: (request) => network.readEvents(request),
    getPublic: (request) => network.getPublic(request),
    indexFiles: network.indexFiles.with({
      write: (path, bytes, lock) => {
        state.writes += 1;
        return network.indexFiles.write(path, bytes, lock);
      },
    }),
  };
  return { transport, state };
}

/** Every saved index file in the network, decoded. */
async function savedFiles(network: FakeNetwork) {
  const paths = await network.indexFiles.list('');
  return Promise.all(
    paths.map(async (path) => decodeIndexFile((await network.indexFiles.read(path)) ?? new Uint8Array())),
  );
}

/** The network as a transport that holds every stream read naming one of `users` until `release` runs. */
function holding(network: FakeNetwork, users: readonly string[]) {
  const state = { held: 0, open: false, release: (): void => undefined };
  const opened = new Promise<void>((resolve) => {
    state.release = () => {
      state.open = true;
      resolve();
    };
  });
  const transport: IndexerTransport = {
    resolveHomeserver: (user) => network.resolveHomeserver(user),
    readEvents: async (request) => {
      if (!state.open && request.users.some(({ user }) => users.includes(user))) {
        state.held += 1;
        await opened;
      }
      return network.readEvents(request);
    },
    getPublic: (request) => network.getPublic(request),
    indexFiles: network.indexFiles,
  };
  return { transport, state };
}

/** The network as a transport that holds every tag file fetch until `release` runs. */
function holdingTags(network: FakeNetwork) {
  const state = { held: 0, release: (): void => undefined };
  const opened = new Promise<void>((resolve) => {
    state.release = resolve;
  });
  const transport: IndexerTransport = {
    resolveHomeserver: (user) => network.resolveHomeserver(user),
    readEvents: (request) => network.readEvents(request),
    getPublic: async (request) => {
      if (request.path.includes('/tags/')) {
        state.held += 1;
        await opened;
      }
      return network.getPublic(request);
    },
    indexFiles: network.indexFiles,
  };
  return { transport, state };
}

/** Each update of every view is checked against a full build of the same records. */
vi.mock('./social.view', async (importOriginal) => {
  const { checkedUpdates } = await import('./social.view.fixtures');
  return checkedUpdates(await importOriginal<typeof import('./social.view')>());
});

afterEach(expectNoViewMismatch);

/** The fixture network on two homeservers, a shared store, and an indexer over any transport and store. */
function socialWorld(crawler: Partial<CrawlerOptions> = {}, runtime: Partial<RuntimeOptions> = {}) {
  const fixture = socialNetwork();
  const network = new FakeNetwork(blake3Hash).addHomeserver('hs1').addHomeserver('hs2');
  network.addUser(ALICE, 'hs1').addUser(BRAN, 'hs1').addUser(CLEO, 'hs2').addUser(DION, 'hs2');
  for (const { author, path, body } of fixture.writes) network.put(author, path, body);
  for (const { author, path } of fixture.deletes) network.del(author, path);
  const store = createMemoryStore<SocialData>();
  const time = fakeTime(T0 + DAY_MS);
  const indexerOf = (transport: IndexerTransport = network, on: IndexStore<SocialData> = store) => {
    const indexer = createSocialIndexer({
      transport,
      store: on,
      now: () => time.clock.now,
      schedule: time.schedule,
      options: { ...runtime, crawler },
    });
    return indexer;
  };
  return { fixture, network, time, indexerOf, store };
}

describe('createSocialIndexer', () => {
  it('answers the seed following stream after the first sync, and a new post after a refresh', async () => {
    const { fixture, network, time, indexerOf } = socialWorld();
    const { image, quote, repost } = fixture.posts;
    const indexer = indexerOf();

    indexer.start(ALICE);
    await indexer.whenSynced();
    const first = await indexer.request({ url: FOLLOWING, method: 'GET' });

    expect(first.json).toMatchObject({ post_keys: [key(BRAN, image), key(CLEO, quote), key(BRAN, repost)] });

    await time.advance(DEBOUNCE);
    const changes: SocialChange[] = [];
    indexer.onChange((change) => changes.push(change));
    const fresh = at(20, () => buildPost(BRAN, { content: 'Fresh' }));
    network.put(BRAN, fresh.path, fresh.body);
    await indexer.refresh();
    await time.advance(DEBOUNCE);

    // Bran's post counts for Bran alone
    expect(changes).toEqual([
      { authors: [BRAN], membersChanged: false, kinds: ['activity'], counts: [BRAN], tagged: { users: [], posts: [] } },
    ]);
    const next = await indexer.request({ url: FOLLOWING, method: 'GET' });
    expect(next.json).toMatchObject({
      post_keys: [key(BRAN, fresh), key(BRAN, image), key(CLEO, quote), key(BRAN, repost)],
    });
  });

  it('rebuilds in three store reads whatever the scope holds, plus a read of each scope whose stamp moved', async () => {
    const { network, store, indexerOf } = socialWorld();
    const counts = new Map<string, number>();
    const count =
      <A extends unknown[], R>(name: string, call: (...args: A) => Promise<R>) =>
      (...args: A) => {
        counts.set(name, (counts.get(name) ?? 0) + 1);
        return call(...args);
      };
    const counted: IndexStore<SocialData> = {
      ...store,
      readScope: count('readScope', store.readScope),
      readCoverage: count('readCoverage', store.readCoverage),
      readUserHomeserver: count('readUserHomeserver', store.readUserHomeserver),
      readUserHomeservers: count('readUserHomeservers', store.readUserHomeservers),
      readHomeserverState: count('readHomeserverState', store.readHomeserverState),
      readScopeMembers: count('readScopeMembers', store.readScopeMembers),
      exportScopes: count('exportScopes', store.exportScopes),
    };
    const indexer = indexerOf(network, counted);
    indexer.start(ALICE);
    await indexer.whenSynced();
    const scope = (await store.listScopes()).find(({ author, group }) => author === BRAN && group === SOCIAL_ACTIVITY);
    if (scope === undefined) throw new Error('the sync stored no activity of BRAN');
    const coverage = await store.readCoverage(scope);
    const { head } = coverage[coverage.length - 1];

    // A run that only moves the coverage: no answer changes, so no change is reported, yet the stamp moves.
    await store.commit({ applyRuns: [{ ...scope, tail: head, head: head + BigInt(1), entries: [] }] });
    counts.clear();
    indexer.setExcluded([]);
    await settle();

    expect(Object.fromEntries(counts)).toEqual({
      readScopeMembers: 1,
      readUserHomeservers: 1,
      exportScopes: 1,
      readScope: 1,
    });
  });

  it('takes in a commit it heard from the entries the commit wrote, reading none of them back', async () => {
    const { network, store, time, indexerOf } = socialWorld();
    const calls: string[] = [];
    const counted = new Proxy(store, {
      get: (target, name) => {
        const value: unknown = Reflect.get(target, name);
        if (typeof value !== 'function') return value;
        return (...args: unknown[]) => {
          calls.push(String(name));
          return (value as (...a: unknown[]) => unknown).apply(target, args);
        };
      },
    });
    const indexer = indexerOf(network, counted);
    indexer.start(ALICE);
    await indexer.whenSynced();
    await time.advance(DEBOUNCE);
    const fresh = at(20, () => buildPost(BRAN, { content: 'Fresh' }));
    network.put(BRAN, fresh.path, fresh.body);

    // The crawl reads the store itself; the view's rebuild comes once the change is told.
    await indexer.refresh();
    calls.length = 0;
    await time.advance(DEBOUNCE);
    await settle();
    const answer = await indexer.request({ url: authorStream(BRAN), method: 'GET' });

    expect((answer.json as { post_keys: string[] }).post_keys).toContain(key(BRAN, fresh));
    expect(calls.filter((name) => /^read(Scope|Scopes|Paths|PathsOf)$/.test(name))).toEqual([]);
  });

  it('names a followee at the window cap partial in the following feed instead of waiting on them', async () => {
    const { indexerOf } = socialWorld({ windowMaxEntries: 1 });
    const indexer = indexerOf();

    indexer.start(ALICE);
    await indexer.whenSynced();
    const answer = await indexer.request({ url: FOLLOWING, method: 'GET' });

    // Each followee's newest post only; no sync loads either further, so neither bounds the page.
    const note = answer.coverage.kind === 'scope' ? (answer.coverage.note ?? '') : '';
    expect(note.match(/, not loading further/g)).toHaveLength(2);
    expect(note).toContain(`${BRAN} since`);
    expect(note).not.toContain('served only above');
    expect(answer.more).toEqual(expect.arrayContaining([{ kind: 'backfill', author: BRAN }]));
  });

  it('shows a post, marked not complete, while the tags on it are fetched, and complete once they are in', async () => {
    const { fixture, network, time, indexerOf } = socialWorld();
    const url = `/v1/post/${ALICE}/${fixture.posts.a1.id}`;
    const held = holdingTags(network);
    const indexer = indexerOf(held.transport);
    let synced = false;

    indexer.start(ALICE);
    void indexer.whenSynced().then(() => {
      synced = true;
    });
    await until(() => indexer.status().lastSyncAt !== null, 'the first sync');
    await time.advance(DEBOUNCE);

    expect(held.state.held).toBeGreaterThan(0);
    expect(indexer.status()).toMatchObject({ state: 'syncing', firstSyncPending: false, bodiesPending: true });
    const pending = await indexer.request({ url, method: 'GET' });
    expect(pending).toMatchObject({ complete: false });
    expect(pending.json).toMatchObject({ details: { id: fixture.posts.a1.id }, counts: { tags: 0 }, tags: [] });
    const early = await indexer.request({ url: `/v1/bootstrap/${ALICE}`, method: 'GET' });
    expect(early.json).toMatchObject({ indexed: false });
    expect(synced).toBe(false);

    held.state.release();
    // Settles as the last file commits, with no debounce to wait for.
    await indexer.whenSynced();
    const filled = await indexer.request({ url, method: 'GET' });
    expect(filled).toMatchObject({ complete: true });
    expect(filled.json).toMatchObject({ tags: expect.arrayContaining([expect.objectContaining({ label: 'rust' })]) });
    expect(indexer.status()).toMatchObject({ state: 'idle', bodiesPending: false });
  });

  it('marks answers not complete while a later crawl’s tags are fetched, and complete only with them', async () => {
    const { fixture, network, indexerOf } = socialWorld();
    const url = `/v1/post/${ALICE}/${fixture.posts.a1.id}`;
    const tags = { hold: false, waiting: [] as Array<() => void> };
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: (request) => network.readEvents(request),
      getPublic: async (request) => {
        if (tags.hold && request.path.includes('/tags/')) await new Promise<void>((go) => tags.waiting.push(go));
        return network.getPublic(request);
      },
      indexFiles: network.indexFiles,
    };
    const indexer = indexerOf(transport);
    indexer.start(ALICE);
    await indexer.whenSynced();
    const states: string[] = [];
    indexer.onStatus((status) => states.push(status.state));

    tags.hold = true;
    const tag = buildTag(BRAN, buildUri(ALICE, 'post', fixture.posts.a1.id), 'go');
    network.put(BRAN, tag.path, tag.body);
    await indexer.refresh([BRAN]);
    await settle();

    expect(tags.waiting).toHaveLength(1);
    expect(indexer.status()).toMatchObject({ state: 'syncing', bodiesPending: true });
    expect(await indexer.request({ url, method: 'GET' })).toMatchObject({ complete: false });
    expect(states).not.toContain('idle');

    for (const go of tags.waiting.splice(0)) go();
    const labels = async () => {
      const answer = await indexer.request({ url, method: 'GET' });
      // A complete answer holds the tag: until it does, it says it is not complete.
      if (answer.complete === true) {
        expect(answer.json).toMatchObject({ tags: expect.arrayContaining([expect.objectContaining({ label: 'go' })]) });
      }
      return answer.complete === true;
    };
    await until(labels, 'a complete answer');
  });

  it('settles past a member’s homeserver that fails, answering as not complete until a sync reads it', async () => {
    const { network, time, indexerOf } = socialWorld();
    network.setDown('hs2', true);
    const indexer = indexerOf();
    indexer.start(ALICE);
    // Past every retry wait of the reads of hs2.
    await time.advance(30 * 1000);

    await indexer.whenSynced();
    expect(indexer.status()).toMatchObject({ failedHomeservers: ['hs2'] });
    expect(await indexer.request({ url: FOLLOWING, method: 'GET' })).toMatchObject({ complete: false });

    network.setDown('hs2', false);
    await time.advance(2 * MINUTE_MS);
    await indexer.refresh();
    await settle();
    expect(indexer.status()).toMatchObject({ failedHomeservers: [] });
    expect(await indexer.request({ url: FOLLOWING, method: 'GET' })).toMatchObject({ complete: true });
  });

  it('goes idle past a homeserver that never answers and a key with no packet, answers not complete and names both', async () => {
    const { network, time, indexerOf } = socialWorld();
    const ghost = `${'k'.repeat(51)}o`;
    const follow = buildFollow(ALICE, ghost);
    network.put(ALICE, follow.path, follow.body);
    network.setDown('hs2', true);
    const indexer = indexerOf();
    indexer.start(ALICE);
    await time.advance(30 * 1000);
    await indexer.whenSynced();

    for (let sync = 0; sync < 4; sync += 1) {
      const lastSync = indexer.status().lastSyncAt;
      await settle();
      expect(indexer.status()).toMatchObject({
        state: 'idle',
        firstSyncPending: false,
        bodiesPending: false,
        failedHomeservers: ['hs2'],
        unresolvedUsers: [ghost],
        syncFailed: false,
      });
      expect(await indexer.request({ url: FOLLOWING, method: 'GET' })).toMatchObject({ complete: false });
      // The next interval sync, past every retry wait of hs2, then idle again.
      await time.advance(MINUTE_MS + 30 * 1000);
      expect(indexer.status().lastSyncAt).toBeGreaterThan(lastSync ?? 0);
    }
  });

  it('answers as not complete in every tab after a scope sync that throws, first run or not, until a sync succeeds', async () => {
    const { network, store, time } = socialWorld();
    let broken = true;
    const failing: IndexStore<SocialData> = {
      ...store,
      commit: (batch) => (broken ? Promise.reject(new Error('quota exceeded')) : store.commit(batch)),
    };
    const tabs = createTabs();
    const tab = () => {
      const indexer = createSocialIndexer({
        transport: network,
        store: failing,
        now: () => time.clock.now,
        schedule: time.schedule,
        coordination: tabs.join(),
      });
      return indexer;
    };
    const crawling = tab();
    const other = tab();
    const complete = async () =>
      Promise.all(
        [crawling, other].map(
          async (indexer) => (await indexer.request({ url: authorStream(ALICE), method: 'GET' })).complete,
        ),
      );
    crawling.start(ALICE);
    other.start(ALICE);
    await crawling.whenSynced();
    // The other tab hears the reading tab's report within a report period.
    await time.advance(REPORT_MS);
    await other.whenSynced();
    expect(crawling.status()).toMatchObject({ syncFailed: true, failedHomeservers: [] });
    expect(await complete()).toEqual([false, false]);

    broken = false;
    await time.advance(2 * MINUTE_MS);
    await crawling.refresh();
    await time.advance(REPORT_MS);
    expect(await complete()).toEqual([true, true]);

    broken = true;
    await time.advance(2 * MINUTE_MS);
    await expect(crawling.refresh()).rejects.toThrow('quota exceeded');
    await time.advance(REPORT_MS);
    expect(other.status()).toMatchObject({ syncFailed: true });
    expect(await complete()).toEqual([false, false]);
  });

  it('settles while a tag’s file answers 404, answering as not complete until the file is fetched', async () => {
    const { fixture, network, time, indexerOf } = socialWorld();
    const url = `/v1/post/${ALICE}/${fixture.posts.a1.id}`;
    const tags = { gone: true };
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: (request) => network.readEvents(request),
      getPublic: async (request) => (tags.gone && request.path.includes('/tags/') ? null : network.getPublic(request)),
      indexFiles: network.indexFiles,
    };
    const indexer = indexerOf(transport);
    indexer.start(ALICE);

    await indexer.whenSynced();
    expect(indexer.status().bodiesFailing.length).toBeGreaterThan(0);
    expect(await indexer.request({ url, method: 'GET' })).toMatchObject({ complete: false });

    tags.gone = false;
    await time.advance(2 * MINUTE_MS);
    await indexer.refresh();
    await until(async () => (await indexer.request({ url, method: 'GET' })).complete === true, 'a complete answer');
    expect(indexer.status().bodiesFailing).toEqual([]);
  });

  it('says it answers only once ready, and tells its status listeners when it starts to', async () => {
    const { indexerOf } = socialWorld({ hops: 1 });
    const indexer = indexerOf();
    const answering: boolean[] = [];
    indexer.onStatus((status) => answering.push(status.answering));
    indexer.start(ALICE);
    expect(indexer.status().answering).toBe(false);

    await indexer.ready();

    expect(indexer.status().answering).toBe(true);
    expect(answering[answering.length - 1]).toBe(true);
    expect(answering.indexOf(true)).toBeGreaterThan(answering.indexOf(false));
  });

  it('resolves whenSynced once a view built after the first sync and its fill ends, though the next sync started', async () => {
    const { network, store, indexerOf } = socialWorld();
    const tag = buildTag(BRAN, buildUri(ALICE, 'user'), 'later');
    // The file of a tag the next sync brings never answers: that sync's fill does not end.
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: (request) => network.readEvents(request),
      getPublic: (request) => (request.path === tag.path ? new Promise(() => undefined) : network.getPublic(request)),
      indexFiles: network.indexFiles,
    };
    let indexer: ReturnType<typeof indexerOf> | null = null;
    let restarted = false;
    // The rebuild that follows the first fill's end finds the next sync's fill due, as one 60 s after a long first read
    // does.
    const racing: IndexStore<SocialData> = {
      ...store,
      readScopeMembers: async (seed) => {
        const status = indexer?.status();
        if (!restarted && status !== undefined && !status.firstSyncPending && !status.bodiesPending) {
          restarted = true;
          network.put(BRAN, tag.path, tag.body);
          void indexer?.refresh().catch(() => undefined);
          for (let i = 0; i < 20 && indexer?.status().bodiesPending !== true; i += 1) await settle();
        }
        return store.readScopeMembers(seed);
      },
    };
    indexer = indexerOf(transport, racing);
    indexer.start(ALICE);

    await indexer.whenSynced();
    expect(restarted).toBe(true);
    expect(indexer.status().bodiesPending).toBe(true);
  });

  it('answers when the excluded users are set before it starts', async () => {
    const { indexerOf } = socialWorld();
    const indexer = indexerOf();
    indexer.setExcluded([CLEO]);
    indexer.start(ALICE);
    await indexer.whenSynced();

    const answer = await indexer.request({ url: FOLLOWING, method: 'GET' });
    expect(answer.status).toBe(200);
  });

  it('serves an author outside the scope once ensured, still outside the scope', async () => {
    const { fixture, indexerOf } = socialWorld({ hops: 1 });
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.ready();

    const before = await indexer.request({ url: authorStream(DION), method: 'GET' });
    expect(before).toMatchObject({ status: 200, json: { post_keys: [] }, more: [{ kind: 'user', user: DION }] });
    await indexer.ensureUser(DION);

    const answer = await indexer.request({ url: authorStream(DION), method: 'GET' });
    expect(answer.json).toMatchObject({ post_keys: [key(DION, fixture.posts.collection)] });
    expect(answer.more).toBeUndefined();
    expect(indexer.view().hopOf(DION)).toBeNull();
    expect(indexer.view().membershipOf(DION)).toBe('visited');
    expect(indexer.view().authors).not.toContain(DION);
  });

  it('loads a single post of an author outside the scope without making them a member', async () => {
    const { fixture, indexerOf } = socialWorld({ hops: 1 });
    const { collection, orphan } = fixture.posts;
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.ready();
    expect(indexer.view().post(DION, collection.id)).toBeNull();

    await indexer.ensurePost(DION, collection.id);

    const view = indexer.view();
    expect(view.post(DION, collection.id)?.data.title).toBe('Best of');
    expect(view.post(DION, orphan.id)).toBeNull();
    expect(view.membershipOf(DION)).toBe('referenced');
    expect(view.authors).not.toContain(DION);
    expect(view.collectionsContaining(ALICE, fixture.posts.a1.id)).toEqual([]);
    const stream = await indexer.request({ url: authorStream(DION), method: 'GET' });
    expect(stream).toMatchObject({ json: { post_keys: [] }, more: [{ kind: 'user', user: DION }] });
  });

  it('counts a reply to the seed by someone outside the network as a leaf, never as a visit of their profile', async () => {
    const { fixture, network, indexerOf } = socialWorld({ hops: 0 }, { visitLimits: { user: 1 } });
    const { a1 } = fixture.posts;
    const reply = at(20, () => buildPost(DION, { content: 'Late to this', parent: buildUri(ALICE, 'post', a1.id) }));
    network.put(DION, reply.path, reply.body);
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();
    const counted = async () => {
      const replies = indexer.view().repliesTo(ALICE, a1.id);
      const answer = await indexer.request({ url: `/v1/user/${ALICE}/notifications?skip=0&limit=30`, method: 'GET' });
      return {
        replies: replies.some(({ author, postId }) => author === DION && postId === reply.id),
        notified: JSON.stringify(answer.json).includes(reply.id),
      };
    };
    const none = { replies: false, notified: false };
    const both = { replies: true, notified: true };
    expect(await counted()).toEqual(none);

    await indexer.ensureUser(DION);
    expect(indexer.view().membershipOf(DION)).toBe('visited');
    expect(indexer.view().post(DION, reply.id)).not.toBeNull();
    expect(await counted()).toEqual(none);

    // Loaded alone, as a leaf a saved file names is fetched, it counts during the visit and once it ends.
    await indexer.ensurePost(DION, reply.id);
    expect(await counted()).toEqual(both);
    await indexer.ensureUser(CLEO);
    expect(indexer.view().membershipOf(DION)).toBe('referenced');
    expect(await counted()).toEqual(both);
  });

  it('serves a post loaded alone that the seed’s window holds as history, after the sync, the fill and when asked again', async () => {
    const { network, time, indexerOf } = socialWorld();
    // An old post copied today: its id dates it before the window, its write lies inside it, so the window stores it
    // without its file.
    const old = at(-200 * 24 * 60, () => buildPost(ALICE, { content: 'Copied from the older tree' }));
    network.put(ALICE, old.path, old.body);
    const url = `/v1/post/${ALICE}/${old.id}`;
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.ready();

    await indexer.ensurePost(ALICE, old.id);
    expect(indexer.view().post(ALICE, old.id)?.data.content).toBe('Copied from the older tree');

    await indexer.whenSynced();
    await time.advance(DEBOUNCE);
    expect(indexer.view().post(ALICE, old.id)?.data.content).toBe('Copied from the older tree');

    await indexer.refresh();
    await time.advance(DEBOUNCE);
    expect(indexer.view().post(ALICE, old.id)?.data.content).toBe('Copied from the older tree');

    // Past the reuse of the first call, asking again reads the leaf again.
    time.clock.now += 6 * MINUTE_MS;
    await indexer.ensurePost(ALICE, old.id);
    const answer = await indexer.request({ url, method: 'GET' });
    expect(answer.status).toBe(200);
    expect(answer.more).toBeUndefined();
  });

  it('proves a post deleted from the tombstones of its loaded history, outside the window', async () => {
    const { fixture, network, indexerOf } = socialWorld({ hops: 1, windowDays: 0.5 });
    // Every write is older than the half-day window: alice's last ones, written after the delete, put the tombstone
    // below the window's start, outside what the scope sync reads.
    const later = at(14, () => buildPost(ALICE, { content: 'Written after the delete' }));
    network.put(ALICE, later.path, later.body);
    const url = `/v1/post/${ALICE}/${fixture.posts.gone.id}`;
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.ready();

    const unknown = await indexer.request({ url, method: 'GET' });
    expect(unknown).toMatchObject({
      status: 404,
      more: [{ kind: 'post', author: ALICE, postId: fixture.posts.gone.id }],
    });
    await indexer.ensurePost(ALICE, fixture.posts.gone.id);

    const known = await indexer.request({ url, method: 'GET' });
    expect(known).toMatchObject({
      status: 404,
      json: { error: `post: post ${ALICE}:${fixture.posts.gone.id} not found` },
    });
    expect(known.more).toBeUndefined();
  });

  it('resolves a backfill once the view holds the step, before the debounced change, saying what it did', async () => {
    const { fixture, network, indexerOf } = socialWorld({ hops: 1, windowDays: 0.5 });
    // Every write is older than the window, so alice's posts all lie below its start.
    const later = at(14, () => buildPost(ALICE, { content: 'Written last' }));
    network.put(ALICE, later.path, later.body);
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();
    const url = authorStream(ALICE);
    const before = await indexer.request({ url, method: 'GET' });
    expect((before.json as { post_keys: string[] }).post_keys).not.toContain(key(ALICE, fixture.posts.a1));
    expect(before.more).toEqual([{ kind: 'backfill', author: ALICE }]);
    const known = indexer.view().postsBy(ALICE).length;

    const outcome = await indexer.backfill(ALICE, SOCIAL_ACTIVITY, 1);

    // No clock advance: the change event is still pending, the view already holds the step.
    const after = await indexer.request({ url, method: 'GET' });
    expect((after.json as { post_keys: string[] }).post_keys).toContain(key(ALICE, fixture.posts.a1));
    expect(after.more).toBeUndefined();
    expect(outcome).toMatchObject({ status: 'ran', complete: true, sinceMs: null });
    expect(outcome.events).toBeGreaterThan(0);
    expect(outcome.posts).toBe(indexer.view().postsBy(ALICE).length - known);
    expect(outcome.posts).toBeGreaterThan(0);

    const skipped = { status: 'skipped', complete: true, events: 0, files: 0, posts: 0, sinceMs: null };
    expect(await indexer.backfill(ALICE, SOCIAL_ACTIVITY, 1)).toEqual(skipped);
    const empty = { ...skipped, status: 'ran' };
    expect(await indexer.backfill(ALICE, SOCIAL_ACTIVITY, 1, { force: true })).toEqual(empty);
  });

  it('resolves a backfill with the next rebuild while changes keep coming, as a fill brings files', async () => {
    const { network, indexerOf, store } = socialWorld({ hops: 1, windowDays: 0.5 });
    const later = at(14, () => buildPost(ALICE, { content: 'Written last' }));
    network.put(ALICE, later.path, later.body);
    // A build that reads the store across turns, as IndexedDB does, so changes arrive while it runs.
    const slow: IndexStore<SocialData> = {
      ...store,
      readCoverage: async (scope) => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        return store.readCoverage(scope);
      },
    };
    const indexer = indexerOf(network, slow);
    indexer.start(ALICE);
    await indexer.whenSynced();
    let poking = true;
    let pokes = 0;
    const poke = async () => {
      // Each asks for a rebuild, the way a file the fill commits does.
      for (; poking && pokes < 500; pokes += 1) {
        indexer.setExcluded([]);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    };
    const pokedUntil = poke();

    const outcome = await indexer.backfill(ALICE, SOCIAL_ACTIVITY, 1);
    const pokedBefore = pokes;
    poking = false;
    await pokedUntil;

    expect(outcome.status).toBe('ran');
    expect(pokedBefore).toBeLessThan(500);
  });

  it('is ready from a store a previous session filled, without calling the transport', async () => {
    const { fixture, indexerOf } = socialWorld();
    const { image, quote, repost } = fixture.posts;
    const previous = indexerOf();
    previous.start(ALICE);
    await previous.whenSynced();
    const syncedAt = previous.status().lastSyncAt;
    previous.stop();
    let calls = 0;
    const silent = <T>(): Promise<T> => {
      calls += 1;
      return new Promise<T>(() => undefined);
    };
    const offline: IndexerTransport = {
      resolveHomeserver: () => silent(),
      readEvents: () => silent(),
      getPublic: () => silent(),
      indexFiles: {
        list: () => silent(),
        read: () => silent(),
        write: () => silent(),
        delete: () => silent(),
        lock: () => silent(),
        refresh: () => silent(),
        unlock: () => silent(),
      },
    };
    const indexer = indexerOf(offline);

    // A tab opened in the background starts paused: only the store can make it ready.
    indexer.pause();
    indexer.start(ALICE);
    await indexer.ready();
    const answer = await indexer.request({ url: FOLLOWING, method: 'GET' });
    await settle();

    expect(answer.json).toMatchObject({ post_keys: [key(BRAN, image), key(CLEO, quote), key(BRAN, repost)] });
    expect(answer).toMatchObject({ complete: false, asOf: syncedAt });
    expect(calls).toBe(0);
  });

  it('starts a second device from the first one’s saved index and serves its posts once fetched', async () => {
    const { fixture, network, indexerOf } = socialWorld({}, { savedIndex: true });
    const { image, quote, repost } = fixture.posts;
    const first = indexerOf();
    first.start(ALICE);
    await first.whenSynced();
    await until(async () => (await network.indexFiles.list('')).length === 1, 'the first save');

    const second = indexerOf(network, createMemoryStore<SocialData>());
    second.start(ALICE);
    await second.whenSynced();
    const answer = await second.request({ url: FOLLOWING, method: 'GET' });

    expect(second.status().savedIndex).toMatchObject({ appliedFiles: 1, error: null });
    expect(answer.json).toMatchObject({ post_keys: [key(BRAN, image), key(CLEO, quote), key(BRAN, repost)] });
  });

  it('fetches each leaf a saved file names once, and links a reply it holds aimed at the seed', async () => {
    const { fixture, network, time, indexerOf } = socialWorld({ hops: 1 }, { savedIndex: true, indexerLock: true });
    const { gone, orphan } = fixture.posts;
    const first = indexerOf();
    first.start(ALICE);
    await first.whenSynced();
    await until(async () => (await network.indexFiles.list('')).length === 1, 'the first save');
    first.stop();
    // A reply of Dion's, outside the network, saved beside it as another writer saves a leaf: what a load of it stores.
    const loaded = createMemoryStore<SocialData>();
    const loader = indexerOf(network, loaded);
    loader.start(null);
    await loader.ensurePost(DION, orphan.id);
    loader.stop();
    const leaves = (await loaded.listScopes()).filter(({ author }) => author === DION);
    expect(leaves.length).toBeGreaterThan(0);
    const [hotPath] = await network.indexFiles.list('');
    const hot = await decodeIndexFile<SocialData>((await network.indexFiles.read(hotPath)) ?? new Uint8Array());
    const leafRuns = (await Promise.all(leaves.map((scope) => loaded.exportRuns(scope)))).flat();
    await network.indexFiles.write(hotPath, await encodeIndexFile({ ...hot, runs: [...hot.runs, ...leafRuns] }));
    await network.indexFiles.lock('indexer.lock', 60);

    let dionReads = 0;
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: (request) => {
        if (request.users.some(({ user }) => user === DION)) dionReads += 1;
        return network.readEvents(request);
      },
      getPublic: (request) => network.getPublic(request),
      indexFiles: network.indexFiles,
    };
    const device = indexerOf(transport, createMemoryStore<SocialData>());
    device.start(ALICE);
    await until(() => device.status().indexedElsewhere && !device.status().firstSyncPending, 'reading the files');
    const replies = () => device.view().repliesTo(ALICE, gone.id);
    await until(() => replies().some(({ author }) => author === DION), 'the leaf');
    expect(device.view().membershipOf(DION)).not.toBe('member');
    const fetched = dionReads;
    expect(fetched).toBeGreaterThan(0);

    // The next load of the files names the leaves again: held already, they are not fetched again.
    const lists = () => network.indexFiles.requests.filter(({ op }) => op === 'list').length;
    const listed = lists();
    await time.advance(30 * 1000);
    await until(() => lists() > listed && device.status().state === 'idle', 'the next load');
    await settle();
    expect(dionReads).toBe(fetched);
    device.stop();
  });

  it('never writes a visited user or a post loaded alone into the saved index', async () => {
    const { fixture, network, indexerOf } = socialWorld({ hops: 1 }, { savedIndex: true });
    const { transport, state } = countingWrites(network);
    const indexer = indexerOf(transport);
    indexer.start(ALICE);
    await indexer.whenSynced();
    await until(() => state.writes === 1, 'the first save');

    await indexer.ensureUser(DION);
    await indexer.ensurePost(ALICE, fixture.posts.gone.id);
    indexer.pause();
    await settle();

    // The save on pause found no member's scope changed: nothing more is written.
    expect(state.writes).toBe(1);
    const [file] = await savedFiles(network);
    expect(file.members.map(({ user }) => user).sort()).toEqual([ALICE, BRAN, CLEO].sort());
    expect(file.runs.length).toBeGreaterThan(0);
    expect(file.runs.map(({ author }) => author)).not.toContain(DION);
    expect(file.runs.every(({ group }) => group === SOCIAL_GRAPH || group === SOCIAL_ACTIVITY)).toBe(true);
  });

  it('is ready once the seed’s hop is committed and answers, marked not complete, while the first sync runs', async () => {
    const { fixture, network, time, indexerOf } = socialWorld();
    const { transport, state } = holding(network, [BRAN, CLEO]);
    const indexer = indexerOf(transport);
    let ready = false;
    indexer.start(ALICE);
    void indexer.ready().then(() => {
      ready = true;
    });

    await time.advance(DEBOUNCE);
    await settle();

    expect(ready).toBe(true);
    expect(state.held).toBeGreaterThan(0);
    const own = await indexer.request({ url: authorStream(ALICE), method: 'GET' });
    expect(own).toMatchObject({ status: 200, complete: false });
    expect(own.json).toMatchObject({ post_keys: expect.arrayContaining([key(ALICE, fixture.posts.a1)]) });
    const early = await indexer.request({ url: `/v1/bootstrap/${ALICE}`, method: 'GET' });
    expect(early.json).toMatchObject({ indexed: false });

    state.release();
    await indexer.whenSynced();
    const following = await indexer.request({ url: FOLLOWING, method: 'GET' });
    expect(following).toMatchObject({ complete: true });
    expect(following.json).toMatchObject({ post_keys: expect.arrayContaining([key(BRAN, fixture.posts.image)]) });
    const late = await indexer.request({ url: `/v1/bootstrap/${ALICE}`, method: 'GET' });
    expect(late.json).toMatchObject({ indexed: true });
  });

  it('is ready with an empty view when the seed’s homeserver does not resolve, and says so', async () => {
    const { network, indexerOf } = socialWorld();
    const unresolved: IndexerTransport = {
      resolveHomeserver: async (user) => (user === ALICE ? null : network.resolveHomeserver(user)),
      readEvents: (request) => network.readEvents(request),
      getPublic: (request) => network.getPublic(request),
      indexFiles: network.indexFiles,
    };
    const indexer = indexerOf(unresolved);

    indexer.start(ALICE);
    await indexer.ready();

    expect(indexer.status().stats.seed).toEqual({ homeserver: null, failed: false });
    const own = await indexer.request({ url: authorStream(ALICE), method: 'GET' });
    expect(own.json).toMatchObject({ post_keys: [] });
  });

  it('rejects a request before start and after stop with a typed error', async () => {
    const { indexerOf } = socialWorld();
    const indexer = indexerOf();

    await expect(indexer.request({ url: FOLLOWING, method: 'GET' })).rejects.toBeInstanceOf(IndexerNotStartedError);
    indexer.start(ALICE);
    await indexer.ready();
    indexer.stop();
    await expect(indexer.request({ url: FOLLOWING, method: 'GET' })).rejects.toBeInstanceOf(IndexerNotStartedError);
  });

  describe('as a visitor', () => {
    /** A visitor over the fixture network, with a saved index on that it must never touch. */
    function visitor() {
      const world = socialWorld({}, { savedIndex: true });
      const touched = { files: 0 };
      const { network } = world;
      const transport: IndexerTransport = {
        resolveHomeserver: (user) => network.resolveHomeserver(user),
        readEvents: (request) => network.readEvents(request),
        getPublic: (request) => network.getPublic(request),
        indexFiles: network.indexFiles.with({
          list: (prefix) => {
            touched.files += 1;
            return network.indexFiles.list(prefix);
          },
          read: (path) => {
            touched.files += 1;
            return network.indexFiles.read(path);
          },
          write: (path, bytes, lock) => {
            touched.files += 1;
            return network.indexFiles.write(path, bytes, lock);
          },
          delete: (path, lock) => {
            touched.files += 1;
            return network.indexFiles.delete(path, lock);
          },
          lock: (path, seconds) => {
            touched.files += 1;
            return network.indexFiles.lock(path, seconds);
          },
        }),
      };
      const indexer = world.indexerOf(transport);
      indexer.start(null);
      return { ...world, indexer, touched };
    }

    it('opens a post and the post it replies to, loaded on demand', async () => {
      const { fixture, network, indexer, touched } = visitor();
      const { a1, b1 } = fixture.posts;
      await indexer.ready();
      await indexer.whenSynced();
      expect(network.reads).toEqual([]);

      await indexer.ensurePost(BRAN, b1.id);
      const reply = await indexer.request({ url: `/v1/post/${BRAN}/${b1.id}`, method: 'GET' });
      await indexer.ensurePost(ALICE, a1.id);
      const parent = await indexer.request({ url: `/v1/post/${ALICE}/${a1.id}`, method: 'GET' });

      expect(reply).toMatchObject({ status: 200, complete: true, json: { details: { content: 'Welcome' } } });
      expect(reply.json).toMatchObject({ relationships: { replied: buildUri(ALICE, 'post', a1.id) } });
      expect(parent).toMatchObject({ status: 200, json: { details: { id: a1.id, author: ALICE } } });
      expect(indexer.view().authors).toEqual([]);
      expect(touched.files).toBe(0);
    });

    it('loads a post with its author profile, then the post it replies to ahead of the ask', async () => {
      const { fixture, indexer } = visitor();
      const { a1, b1 } = fixture.posts;
      await indexer.ready();

      await indexer.ensurePost(BRAN, b1.id);
      const author = await indexer.request({
        url: '/v1/stream/users/by_ids',
        method: 'POST',
        body: { user_ids: [BRAN] },
      });
      await until(() => indexer.view().post(ALICE, a1.id) !== null, 'the parent post');

      expect(author).toMatchObject({ status: 200, json: [{ details: { id: BRAN } }] });
      expect(author.more).toBeUndefined();
      expect(indexer.view().profile(ALICE)).not.toBeNull();
    });

    it('keeps prefetched posts under the limit, evicting them before any post asked for', async () => {
      const world = socialWorld({}, { visitLimits: { post: 2 } });
      const { b1, c1, orphan } = world.fixture.posts;
      const indexer = world.indexerOf();
      indexer.start(null);
      await indexer.ready();
      const postScopes = async () =>
        (await world.store.listScopes())
          .filter(({ group }) => group.startsWith('post:'))
          .map(({ group }) => group)
          .sort();

      await indexer.ensurePost(CLEO, c1.id);
      await until(() => indexer.view().post(BRAN, b1.id) !== null, 'the prefetched parent');
      await indexer.ensurePost(DION, orphan.id);
      await until(async () => !(await postScopes()).includes(`post:${b1.id}`), 'the prefetched parent to be forgotten');

      // The orphan's parent is not prefetched: the limit is reached by posts asked for.
      expect(await postScopes()).toEqual([`post:${c1.id}`, `post:${orphan.id}`].sort());
      expect(indexer.view().post(CLEO, c1.id)).not.toBeNull();

      await indexer.ensurePost(BRAN, b1.id);
      expect(indexer.view().post(BRAN, b1.id)).not.toBeNull();
    });

    it('opens a profile with its own stream', async () => {
      const { fixture, indexer, touched } = visitor();

      await indexer.ensureUser(CLEO);
      const details = await indexer.request({ url: `/v1/user/${CLEO}/details`, method: 'GET' });
      const stream = await indexer.request({ url: authorStream(CLEO), method: 'GET' });

      expect(details).toMatchObject({ status: 200, json: { name: 'Cleo' } });
      expect(stream.json).toMatchObject({ post_keys: expect.arrayContaining([key(CLEO, fixture.posts.quote)]) });
      expect(indexer.view().membershipOf(CLEO)).toBe('visited');
      expect(touched.files).toBe(0);
    });

    it('answers no scope-wide stream, ranking or search', async () => {
      const { indexer } = visitor();
      await indexer.ensureUser(CLEO);

      for (const url of [
        '/v1/stream/posts/keys?source=all',
        '/v1/stream/users/ids?source=most_followed',
        '/v1/search/users/by_name/cl',
        '/v1/tags/hot',
        `/v1/user/${CLEO}/notifications`,
      ]) {
        await expect(indexer.request({ url, method: 'GET' }), url).rejects.toBeInstanceOf(UnavailableQueryError);
      }
      await indexer.refresh();
    });
  });

  it('loads a profile alone, for an avatar, without the user’s follows or posts', async () => {
    const { indexerOf, store } = socialWorld({ hops: 0 });
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();

    await indexer.ensureProfile(CLEO);

    const view = indexer.view();
    expect(view.profile(CLEO)).toMatchObject({ name: 'Cleo', image: 'https://example.com/cleo.png' });
    expect(view.membershipOf(CLEO)).toBe('referenced');
    expect(view.postsBy(CLEO)).toEqual([]);
    const groups = (await store.listScopes()).filter(({ author }) => author === CLEO).map(({ group }) => group);
    expect(groups).toEqual(['profile']);
  });

  it('forgets the least recently loaded user and post past the limits, and loads them again on demand', async () => {
    const { fixture, indexerOf, store } = socialWorld({ hops: 0 }, { visitLimits: { user: 1, post: 1 } });
    const { collection, orphan } = fixture.posts;
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();
    const scopesOf = async (author: string) =>
      (await store.listScopes()).filter((scope) => scope.author === author).map(({ group }) => group);

    await indexer.ensureUser(BRAN);
    await indexer.ensureUser(CLEO);
    await indexer.ensurePost(DION, collection.id);
    await indexer.ensurePost(DION, orphan.id);

    const view = indexer.view();
    expect(view.membershipOf(BRAN)).toBeNull();
    expect(view.membershipOf(CLEO)).toBe('visited');
    expect(await scopesOf(BRAN)).toEqual([]);
    expect(view.post(DION, collection.id)).toBeNull();
    expect(view.post(DION, orphan.id)).not.toBeNull();
    // Dion's profile is asked for with the first post, but Dion wrote none: an empty read stores no scope.
    expect(await scopesOf(DION)).toEqual([`post:${orphan.id}`]);

    await indexer.ensureUser(BRAN);
    expect(indexer.view().profile(BRAN)).toMatchObject({ name: 'Bran' });
    expect(indexer.view().membershipOf(CLEO)).toBeNull();
  });

  it('ends a visit past the limit in every tab at once, whichever tab made it', async () => {
    const { network, store, time } = socialWorld({ hops: 0 });
    const tabs = createTabs();
    const tab = () => {
      const indexer = createSocialIndexer({
        transport: network,
        store,
        now: () => time.clock.now,
        schedule: time.schedule,
        coordination: tabs.join(),
        options: { crawler: { hops: 0 }, visitLimits: { user: 1 } },
      });
      return indexer;
    };
    const crawling = tab();
    const other = tab();
    crawling.start(ALICE);
    other.start(ALICE);
    await crawling.whenSynced();
    await other.ensureUser(BRAN);
    await time.advance(DEBOUNCE);
    await settle();
    expect(crawling.view().membershipOf(BRAN)).toBe('visited');

    await crawling.ensureUser(CLEO);
    for (let turn = 0; turn < 4; turn += 1) {
      await time.advance(DEBOUNCE);
      await settle();
    }

    expect(other.view().membershipOf(BRAN)).toBeNull();
    expect(crawling.view().membershipOf(BRAN)).toBeNull();
    expect(other.view().membershipOf(CLEO)).toBe('visited');
    expect((await store.listScopes()).some(({ author }) => author === BRAN)).toBe(false);
  });

  it('keeps the name and avatar on a post card of an author who stops being a member', async () => {
    const { fixture, network, time, indexerOf, store } = socialWorld({ hops: 1 });
    const { quote } = fixture.posts;
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();
    const groupsOf = async (author: string) =>
      (await store.listScopes())
        .filter((scope) => scope.author === author)
        .map(({ group }) => group)
        .sort();
    // Cleo is a member: the card's name and avatar come from her graph, and no profile leaf is loaded.
    await indexer.ensurePost(CLEO, quote.id);
    expect(await groupsOf(CLEO)).toEqual([SOCIAL_ACTIVITY, SOCIAL_GRAPH, `post:${quote.id}`].sort());

    network.del(ALICE, buildFollow(ALICE, CLEO).path);
    await indexer.refresh();
    for (let turn = 0; turn < 4; turn += 1) {
      await time.advance(DEBOUNCE);
      await settle();
    }

    expect(await groupsOf(CLEO)).toEqual([`post:${quote.id}`, 'profile'].sort());
    const view = indexer.view();
    expect(view.membershipOf(CLEO)).toBe('referenced');
    expect(view.post(CLEO, quote.id)).not.toBeNull();
    expect(view.profile(CLEO)).toMatchObject({ name: 'Cleo', image: 'https://example.com/cleo.png' });
  });

  it('leaves an excluded user out of the view at once and of the scope at the next sync', async () => {
    const { indexerOf, store, time } = socialWorld();
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();
    expect([...indexer.view().authors].sort()).toEqual([ALICE, BRAN, CLEO, DION].sort());
    // What the sync told last may still be on its way, as `whenSynced` waits for the view, not for the notifications.
    await time.advance(DEBOUNCE);
    const changes: SocialChange[] = [];
    indexer.onChange((change) => changes.push(change));

    indexer.setExcluded([CLEO]);
    await settle();

    // Dion is reached only through Cleo.
    expect([...indexer.view().authors].sort()).toEqual([ALICE, BRAN].sort());
    expect(changes).toEqual([
      {
        authors: expect.arrayContaining([CLEO, DION]),
        membersChanged: true,
        kinds: expect.arrayContaining(['graph', 'activity']),
        counts: expect.arrayContaining([CLEO, DION]),
        tagged: expect.any(Object),
      },
    ]);
    await indexer.refresh();
    expect([...(await store.readScopeMembers(ALICE)).keys()].sort()).toEqual([ALICE, BRAN].sort());
  });

  it('tells a profile change from a change of follows, and dates its answers', async () => {
    const { network, time, indexerOf } = socialWorld();
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();
    const syncedAt = time.clock.now;
    await time.advance(DEBOUNCE);
    const changes: SocialChange[] = [];
    indexer.onChange((change) => changes.push(change));

    const profile = buildUser(BRAN, { name: 'Bran again' });
    network.put(BRAN, profile.path, profile.body);
    await indexer.refresh([BRAN]);
    await time.advance(DEBOUNCE);
    const follow = buildFollow(BRAN, DION);
    network.put(BRAN, follow.path, follow.body);
    await indexer.refresh([BRAN]);
    await time.advance(DEBOUNCE);

    expect(changes).toEqual([
      // A profile counts nothing; a follow counts for the follower and the followed
      { authors: [BRAN], membersChanged: false, kinds: ['profile'], counts: [], tagged: { users: [], posts: [] } },
      {
        authors: [BRAN],
        membersChanged: false,
        kinds: ['graph'],
        counts: [BRAN, DION],
        tagged: { users: [], posts: [] },
      },
    ]);
    const answer = await indexer.request({ url: FOLLOWING, method: 'GET' });
    expect(answer).toMatchObject({ complete: true, asOf: syncedAt });
  });

  it('names the posts and users the viewer tags or untags, once the tag files are in, so kept tags are read again', async () => {
    const { fixture, network, time, indexerOf } = socialWorld();
    const indexer = indexerOf();
    indexer.start(ALICE);
    await indexer.whenSynced();
    await time.advance(DEBOUNCE);
    const changes: SocialChange[] = [];
    indexer.onChange((change) => changes.push(change));
    const onPost = buildTag(ALICE, buildUri(CLEO, 'post', fixture.posts.quote.id), 'mine');
    const onUser = buildTag(ALICE, buildUri(DION, 'user'), 'friendly');

    network.put(ALICE, onPost.path, onPost.body);
    network.put(ALICE, onUser.path, onUser.body);
    await indexer.refresh([ALICE]);
    await settle();
    await time.advance(DEBOUNCE);
    const tagged = changes.flatMap((change) => [...change.tagged.posts, ...change.tagged.users]);
    expect(tagged.sort()).toEqual([`${CLEO}:${fixture.posts.quote.id}`, DION].sort());

    changes.length = 0;
    network.del(ALICE, onPost.path);
    await indexer.refresh([ALICE]);
    await settle();
    await time.advance(DEBOUNCE);
    expect(changes.map(({ tagged }) => tagged)).toEqual([{ users: [], posts: [`${CLEO}:${fixture.posts.quote.id}`] }]);
  });

  it('serves the following feed from another device’s file before any stream or body answers', async () => {
    const { fixture, network, time, indexerOf } = socialWorld({}, { savedIndex: true });
    const { image, quote, repost } = fixture.posts;
    const first = indexerOf();
    first.start(ALICE);
    await first.whenSynced();
    await until(async () => (await network.indexFiles.list('')).length === 1, 'the first save');
    const [file] = await savedFiles(network);
    first.stop();

    // Nothing from a homeserver ever answers.
    const offline: IndexerTransport = {
      resolveHomeserver: () => new Promise<never>(() => undefined),
      readEvents: () => new Promise(() => undefined),
      getPublic: () => new Promise(() => undefined),
      indexFiles: network.indexFiles,
    };
    const second = indexerOf(offline, createMemoryStore<SocialData>());
    second.start(ALICE);
    await until(() => second.status().savedIndex?.appliedFiles === 1, 'the file to load');
    await time.advance(DEBOUNCE);
    await second.ready();

    const feed = await second.request({ url: FOLLOWING, method: 'GET' });
    const posts = await second.request({
      url: '/v1/stream/posts/by_ids',
      method: 'POST',
      body: { post_ids: [key(BRAN, image)] },
    });

    expect(feed).toMatchObject({ complete: false, asOf: file.writtenAt });
    expect(feed.json).toMatchObject({ post_keys: [key(BRAN, image), key(CLEO, quote), key(BRAN, repost)] });
    expect(posts.json).toMatchObject([{ details: { id: image.id, author: BRAN } }]);
    second.stop();
  });
});
