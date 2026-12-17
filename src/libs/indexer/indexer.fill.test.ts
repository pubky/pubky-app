// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  ACTIVITY,
  DAY_MS,
  FOLLOWS,
  NOW,
  type Post,
  postPath,
  servedData,
  taggedDomain,
  TAGS,
} from './crawler.fixtures';
import type { StoreChange } from './crawler.types';
import { FakeNetwork } from './fakeNetwork';
import { createIndexerRuntime } from './indexer';
import { HomeserverUnreachableError } from './indexer.errors';
import { indexState } from './indexState';
import { createMemoryStore } from './memoryStore';
import { createTabs, fakeTime, settle } from './runtime.fixtures';
import type { Coordination, RuntimeOptions, RuntimeStatus, Schedule } from './runtime.types';
import { scopeId } from './store.helpers';
import type { IndexStore } from './store.types';
import type { IndexerTransport } from './transport.types';

const DEBOUNCE = 250;
/** The reading tab tells the others what it knows at most this often. */
const REPORT_MS = 1000;
const COMMIT_MS = 50;
const READ_MS = 5;
const MINUTE_MS = 60 * 1000;
const BOB = { author: 'bob', homeserver: 'hs1', group: ACTIVITY };

/**
 * alice follows bob; bob posted and tagged twice, carol posted. Tag fetches can be held until `open`, each one also
 * ending when its signal fires as a fetch does, or failed as unreachable.
 */
function world(coordination?: Coordination, options?: Partial<RuntimeOptions>) {
  const network = new FakeNetwork().addHomeserver('hs1');
  for (const user of ['alice', 'bob', 'carol']) network.addUser(user, 'hs1');
  network.put('alice', `${FOLLOWS}bob`);
  const post = postPath(DAY_MS);
  network.putJson('bob', post, { text: 'bob' });
  network.putJson('bob', `${TAGS}t1`, { text: 't1' });
  network.putJson('bob', `${TAGS}t2`, { text: 't2' });
  network.putJson('carol', post, { text: 'carol' });
  const tags = { hold: false, fail: false, held: new Set<() => void>(), asked: 0, aborted: 0 };
  const transport: IndexerTransport = {
    resolveHomeserver: (user) => network.resolveHomeserver(user),
    readEvents: (request) => network.readEvents(request),
    getPublic: async (request) => {
      if (request.path.startsWith(TAGS)) {
        tags.asked += 1;
        if (tags.fail) throw new HomeserverUnreachableError(request.author);
        if (tags.hold) {
          await new Promise<void>((resolve, reject) => {
            const release = () => {
              tags.held.delete(release);
              resolve();
            };
            tags.held.add(release);
            request.signal?.addEventListener(
              'abort',
              () => {
                tags.held.delete(release);
                tags.aborted += 1;
                reject(new Error('fetch aborted'));
              },
              { once: true },
            );
          });
        }
      }
      return network.getPublic(request);
    },
    indexFiles: network.indexFiles,
  };
  const open = () => {
    tags.hold = false;
    for (const release of [...tags.held]) release();
  };
  const store = createMemoryStore<Post>();
  const time = fakeTime(NOW);
  /** Another runtime on the same network and store, as another tab. */
  const runtimeOn = (tab?: Coordination) =>
    createIndexerRuntime({
      transport,
      store,
      domain: taggedDomain,
      now: () => time.clock.now,
      schedule: time.schedule,
      coordination: tab,
      options,
    });
  const runtime = runtimeOn(coordination);
  const changes: StoreChange[] = [];
  runtime.onChange((change) => changes.push(change));
  /** Whether a change reported since the last call named bob's activity. */
  const bobChanged = () => changes.splice(0).some(({ scopes }) => scopes.some((s) => scopeId(s) === scopeId(BOB)));
  const bob = () => servedData(store, 'bob', 'hs1', ACTIVITY);
  return { network, post, tags, open, store, time, runtime, runtimeOn, bobChanged, bob };
}

/**
 * The store with every call queued behind the ones before and taking time, a commit `COMMIT_MS` and any other call
 * `READ_MS`, as IndexedDB runs transactions over the same tables. Counts the fill's commits, those setting record data
 * alone, waiting or running at once.
 */
function queuedStore(inner: IndexStore<Post>, schedule: Schedule) {
  const stats = { fillCommitsQueued: 0, mostFillCommitsQueued: 0 };
  let last: Promise<unknown> = Promise.resolve();
  const queue =
    <A extends unknown[], R>(ms: number, call: (...args: A) => Promise<R>) =>
    (...args: A): Promise<R> => {
      const turn = last.then(() => new Promise<void>((resolve) => schedule(resolve, ms)).then(() => call(...args)));
      last = turn.catch(() => undefined);
      return turn;
    };
  const read = <A extends unknown[], R>(call: (...args: A) => Promise<R>) => queue(READ_MS, call);
  const commit = queue(COMMIT_MS, inner.commit);
  const store: IndexStore<Post> = {
    readScope: read(inner.readScope),
    readCoverage: read(inner.readCoverage),
    exportRuns: read(inner.exportRuns),
    exportScopes: read(inner.exportScopes),
    listScopes: read(inner.listScopes),
    readUnfilled: read(inner.readUnfilled),
    readUnfilledNewest: read(inner.readUnfilledNewest),
    readUserHomeserver: read(inner.readUserHomeserver),
    readUserHomeservers: read(inner.readUserHomeservers),
    readHomeserverState: read(inner.readHomeserverState),
    readScopeMembers: read(inner.readScopeMembers),
    readVisits: read(inner.readVisits),
    readMeta: inner.readMeta === undefined ? undefined : read(inner.readMeta),
    writeMeta: inner.writeMeta === undefined ? undefined : queue(COMMIT_MS, inner.writeMeta),
    commit: async (batch) => {
      const fill = batch.recordData !== undefined && batch.applyRuns === undefined;
      if (fill) {
        stats.fillCommitsQueued += 1;
        stats.mostFillCommitsQueued = Math.max(stats.mostFillCommitsQueued, stats.fillCommitsQueued);
      }
      try {
        return await commit(batch);
      } finally {
        if (fill) stats.fillCommitsQueued -= 1;
      }
    },
  };
  return { store, stats };
}

describe('createIndexerRuntime fill', () => {
  it('reports the fill of a first sync as pending from the sync’s end to its own, never idle in between', async () => {
    const { tags, open, runtime } = world();
    const seen: RuntimeStatus[] = [];
    runtime.onStatus((status) => seen.push(status));
    tags.hold = true;

    runtime.start('alice');
    await settle();

    expect(tags.held.size).toBe(2);
    const synced = seen.filter(({ lastSyncAt }) => lastSyncAt !== null);
    expect(synced.length).toBeGreaterThan(0);
    for (const status of synced) expect(status).toMatchObject({ state: 'syncing', bodiesPending: true });
    expect(runtime.status()).toMatchObject({ state: 'syncing', firstSyncPending: false, bodiesPending: true });

    open();
    await settle();
    expect(runtime.status()).toMatchObject({ state: 'idle', bodiesPending: false });
    expect(seen.filter(({ state }) => state === 'idle').every(({ bodiesPending }) => !bodiesPending)).toBe(true);
  });

  it('reports every change of the fill before the status that says it ended', async () => {
    const { open, tags, runtime, bobChanged } = world();
    tags.hold = true;
    runtime.start('alice');
    await settle();
    bobChanged();
    const changedWhenDone: boolean[] = [];
    runtime.onStatus((status) => {
      if (!status.bodiesPending) changedWhenDone.push(bobChanged());
    });

    open();
    await settle();

    // No debounce period passed: the fill's commits were reported when it ended.
    expect(changedWhenDone[0]).toBe(true);
  });

  it('aborts the fill when its tab steps down; the other tab hears it pending and fills the rest', async () => {
    const tabs = createTabs();
    const first = world(tabs.join());
    const second = first.runtimeOn(tabs.join());
    first.tags.hold = true;
    first.runtime.start('alice');
    second.start('alice');
    await settle();
    expect(first.tags.held.size).toBe(2);
    // The reading tab's report reaches the other within a report period.
    await first.time.advance(REPORT_MS);
    expect(second.status()).toMatchObject({ firstSyncPending: false, bodiesPending: true });

    first.runtime.pause();
    await settle();
    expect(first.tags.aborted).toBe(2);

    first.open();
    await first.time.advance(REPORT_MS);
    expect((await first.bob()).get(`${TAGS}t1`)).toEqual({ text: 't1' });
    expect(second.status()).toMatchObject({ state: 'idle', bodiesPending: false });
    expect(first.runtime.status()).toMatchObject({ bodiesPending: false });
  });

  it('fills what another tab left when it leads a second time, with no commit to say so', async () => {
    const tabs = createTabs();
    const first = world(tabs.join());
    const other = first.runtimeOn(tabs.join());
    other.start('alice');
    await settle();
    expect((await first.bob()).get(`${TAGS}t2`)).toEqual({ text: 't2' });
    other.pause();
    await settle();
    // The first tab leads, stores a new tag and closes before its fill gets it.
    first.network.putJson('bob', `${TAGS}t3`, { text: 't3' });
    first.tags.hold = true;
    first.runtime.start('alice');
    await settle();
    expect(first.tags.held.size).toBe(1);
    first.runtime.stop();
    await settle();
    first.tags.hold = false;

    other.resume();
    await settle();

    expect((await first.bob()).get(`${TAGS}t3`)).toEqual({ text: 't3' });
    expect(other.status()).toMatchObject({ bodiesPending: false, bodiesFailing: [] });
  });

  it('drops a file another tab made obsolete, and fails no homeserver for it', async () => {
    const tabs = createTabs();
    const first = world(tabs.join());
    const other = first.runtimeOn(tabs.join());
    first.network.overrideFile('bob', `${TAGS}t1`, null);
    other.start('alice');
    await settle();
    expect(other.status().bodiesFailing).toEqual(['hs1']);
    other.pause();
    await settle();
    // The first tab leads and stores bob's delete of the tag, then closes.
    first.network.del('bob', `${TAGS}t1`);
    first.runtime.start('alice');
    await settle();
    first.runtime.stop();
    await settle();
    await first.time.advance(MINUTE_MS);
    const asked = first.tags.asked;

    other.resume();
    await settle();

    expect(other.status()).toMatchObject({ bodiesPending: false, bodiesFailing: [] });
    expect(first.tags.asked).toBe(asked);
  });

  it('settles a visit once the posts are in, then fetches the tags, reporting both commits', async () => {
    const { post, tags, open, time, runtime, bobChanged, bob } = world();
    runtime.start(null);
    await settle();
    tags.hold = true;

    await runtime.ensureUser('bob');
    await settle();

    expect(tags.held.size).toBe(2);
    expect(await bob()).toEqual(
      new Map([
        [post, { text: 'bob' }],
        [`${TAGS}t1`, undefined],
        [`${TAGS}t2`, undefined],
      ]),
    );
    await time.advance(DEBOUNCE);
    expect(bobChanged()).toBe(true);

    open();
    await time.advance(DEBOUNCE);
    expect(bobChanged()).toBe(true);
    expect(await bob()).toEqual(
      new Map([
        [post, { text: 'bob' }],
        [`${TAGS}t1`, { text: 't1' }],
        [`${TAGS}t2`, { text: 't2' }],
      ]),
    );
    expect(runtime.status()).toMatchObject({ state: 'idle', lastError: null });
  });

  it('stops asking for the files of a user who left the scope, and says nothing is missing', async () => {
    const { network, store, time, runtime } = world();
    network.put('bob', `${FOLLOWS}carol`);
    network.putJson('carol', `${TAGS}c1`, { text: 'c1' });
    // Gone before the fill asks, its DEL not read yet: a 404 that proves nothing while carol is read.
    network.overrideFile('carol', `${TAGS}c1`, null);
    let asked = 0;
    const getPublic = network.getPublic.bind(network);
    network.getPublic = (request) => {
      if (request.path === `${TAGS}c1`) asked += 1;
      return getPublic(request);
    };
    runtime.start('alice');
    await settle();
    expect(runtime.status()).toMatchObject({ bodiesFailing: ['hs1'] });

    network.del('bob', `${FOLLOWS}carol`);
    await runtime.refresh();
    await settle();
    expect(runtime.status()).toMatchObject({ state: 'idle', bodiesFailing: [] });
    const before = asked;
    await time.advance(2 * 60 * MINUTE_MS);
    expect(asked).toBe(before);
    expect(runtime.status()).toMatchObject({ bodiesFailing: [] });
    // Forgotten with the sync that dropped her: the store lists none of her files.
    expect((await servedData(store, 'carol', 'hs1', ACTIVITY)).has(`${TAGS}c1`)).toBe(false);
    expect((await store.readUnfilled()).items.filter(({ scope }) => scope.author === 'carol')).toEqual([]);
    runtime.stop();
  });

  it('fills the files of a user another tab asked for after the tab that crawled them steps down', async () => {
    const tabs = createTabs();
    const first = world(tabs.join());
    const second = first.runtimeOn(tabs.join());
    first.network.putJson('carol', `${TAGS}c1`, { text: 'c1' });
    first.runtime.start('alice');
    second.start('alice');
    await settle();
    first.tags.hold = true;

    await second.ensureUser('carol');
    await settle();
    expect(first.tags.held.size).toBe(1);
    first.runtime.pause();
    await settle();
    expect(first.tags.aborted).toBe(1);
    const carol = () => servedData(first.store, 'carol', 'hs1', ACTIVITY);
    expect((await carol()).get(`${TAGS}c1`)).toBeUndefined();
    // The tab that leads now never asked for carol itself; the store says she is shown.
    expect(first.tags.held.size).toBe(1);
    expect(second.status()).toMatchObject({ bodiesPending: true });

    first.open();
    await settle();
    expect((await carol()).get(`${TAGS}c1`)).toEqual({ text: 'c1' });
    expect(second.status()).toMatchObject({ state: 'idle', bodiesPending: false, bodiesFailing: [] });
    second.stop();
    first.runtime.stop();
  });

  it('fills the files of a user visited outside the scope', async () => {
    const { network, store, runtime } = world();
    network.putJson('carol', `${TAGS}c1`, { text: 'c1' });
    runtime.start('alice');
    await settle();

    await runtime.ensureUser('carol');
    await settle();
    expect((await servedData(store, 'carol', 'hs1', ACTIVITY)).get(`${TAGS}c1`)).toEqual({ text: 'c1' });
    expect(runtime.status()).toMatchObject({ state: 'idle', bodiesFailing: [] });
    runtime.stop();
  });

  it('runs a request beside the fill, aborting none of its fetches, and keeps the files they bring', async () => {
    const { post, tags, open, store, runtime, bob } = world();
    runtime.start(null);
    tags.hold = true;
    await runtime.ensureUser('bob');
    await settle();
    expect(tags.held.size).toBe(2);

    // Settles while the tag fetches still hang: the request waited for none of them.
    await runtime.ensureUser('carol');

    expect((await servedData(store, 'carol', 'hs1', ACTIVITY)).get(post)).toEqual({ text: 'carol' });
    expect(tags.held.size).toBe(2);
    expect(tags.aborted).toBe(0);
    open();
    await settle();
    expect((await bob()).get(`${TAGS}t1`)).toEqual({ text: 't1' });
    expect((await bob()).get(`${TAGS}t2`)).toEqual({ text: 't2' });
    expect(tags.asked).toBe(2);
    expect(runtime.status()).toMatchObject({ state: 'idle', lastError: null });
  });

  it('runs a scope sync beside the fill without aborting its fetches', async () => {
    const { tags, open, runtime, bob } = world();
    tags.hold = true;
    runtime.start('alice');
    await settle();
    expect(tags.held.size).toBe(2);

    await runtime.refresh();

    expect(runtime.status().lastSyncAt).toBe(NOW);
    expect((await bob()).get(`${TAGS}t1`)).toBeUndefined();
    expect(tags.aborted).toBe(0);
    open();
    await settle();
    expect((await bob()).get(`${TAGS}t1`)).toEqual({ text: 't1' });
  });

  it('stores nothing from a file that arrives after its user’s visit ended', async () => {
    const { tags, open, store, runtime } = world(undefined, { visitLimits: { user: 1 } });
    runtime.start(null);
    tags.hold = true;
    await runtime.ensureUser('bob');
    await settle();
    expect(tags.held.size).toBe(2);

    await runtime.ensureUser('carol');
    open();
    await settle();

    expect((await store.listScopes()).filter(({ author }) => author === 'bob')).toEqual([]);
    expect(await store.readCoverage(BOB)).toEqual([]);
  });

  it('stops filling a visit that ended by its limit, in every tab', async () => {
    const tabs = createTabs();
    const { network, store, time, runtime, runtimeOn } = world(tabs.join(), { visitLimits: { user: 1 } });
    const second = runtimeOn(tabs.join());
    network.addUser('dave', 'hs1');
    network.putJson('dave', postPath(DAY_MS), { text: 'dave' });
    // carol's tag answers 404 for good, as a file its homeserver lost.
    network.putJson('carol', `${TAGS}c1`, { text: 'c1' });
    network.overrideFile('carol', `${TAGS}c1`, null);
    runtime.start('alice');
    second.start('alice');
    await settle();

    await second.ensureUser('carol');
    await time.advance(REPORT_MS);
    expect(runtime.status()).toMatchObject({ bodiesPending: false, bodiesFailing: ['hs1'] });
    expect(second.status()).toMatchObject({ bodiesPending: false, bodiesFailing: ['hs1'] });

    // A visit of dave, the limit one, ends carol's.
    await second.ensureUser('dave');
    await time.advance(2 * MINUTE_MS);

    expect((await store.listScopes()).filter(({ author }) => author === 'carol')).toEqual([]);
    expect((await store.readUnfilled()).items.filter(({ scope }) => scope.author === 'carol')).toEqual([]);
    expect(runtime.status()).toMatchObject({ bodiesPending: false, bodiesFailing: [] });
    expect(second.status()).toMatchObject({ bodiesPending: false, bodiesFailing: [] });
    second.stop();
    runtime.stop();
  });

  it('stops the fill with the runtime, which fetches the rest after the next start', async () => {
    const { tags, open, runtime, bob } = world();
    runtime.start(null);
    tags.hold = true;
    await runtime.ensureUser('bob');
    await settle();

    runtime.stop();
    await settle();
    expect(tags.aborted).toBe(2);

    open();
    runtime.start(null);
    await settle();
    expect((await bob()).get(`${TAGS}t1`)).toEqual({ text: 't1' });
  });

  it('keeps the posts when the fill fails, and fetches the tags after the next crawl', async () => {
    const { post, tags, store, time, runtime, bob } = world();
    runtime.start(null);
    tags.fail = true;
    await runtime.ensureUser('bob');
    // Past every retry wait of both tags.
    await time.advance(30 * 1000);

    expect(await bob()).toEqual(
      new Map([
        [post, { text: 'bob' }],
        [`${TAGS}t1`, undefined],
        [`${TAGS}t2`, undefined],
      ]),
    );
    expect((await store.readHomeserverState('hs1')).failure).not.toBeNull();
    // Nothing runs or is due, yet the files are missing: the homeserver keeping them is named.
    expect(runtime.status()).toMatchObject({ state: 'idle', bodiesPending: false, bodiesFailing: ['hs1'] });
    const asked = tags.asked;
    await time.advance(2 * MINUTE_MS);
    expect(tags.asked).toBe(asked);

    tags.fail = false;
    await runtime.ensureUser('carol');
    await settle();
    expect((await bob()).get(`${TAGS}t2`)).toEqual({ text: 't2' });
    expect(runtime.status()).toMatchObject({ state: 'idle', bodiesPending: false, bodiesFailing: [] });
  });

  it('fetches the files a scope sync leaves while the sync still runs', async () => {
    const network = new FakeNetwork().addHomeserver('hs1');
    for (const user of ['alice', 'bob', 'carol']) network.addUser(user, 'hs1');
    network.put('alice', `${FOLLOWS}bob`);
    network.put('bob', `${FOLLOWS}carol`);
    network.putJson('bob', postPath(DAY_MS), { text: 'bob' });
    network.putJson('bob', `${TAGS}t1`, { text: 't1' });
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    // Hop 2 never answers until released, so the sync runs on.
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: async (request) => {
        if (request.users.some(({ user }) => user === 'carol')) await held;
        return network.readEvents(request);
      },
      getPublic: (request) => network.getPublic(request),
      indexFiles: network.indexFiles,
    };
    const store = createMemoryStore<Post>();
    const time = fakeTime(NOW);
    const runtime = createIndexerRuntime({
      transport,
      store,
      domain: taggedDomain,
      now: () => time.clock.now,
      schedule: time.schedule,
    });

    runtime.start('alice');
    await settle();

    expect(runtime.status()).toMatchObject({ state: 'syncing', firstSyncPending: true });
    expect((await servedData(store, 'bob', 'hs1', ACTIVITY)).get(`${TAGS}t1`)).toEqual({ text: 't1' });
    release();
    await settle();
    expect(runtime.status()).toMatchObject({ state: 'idle', firstSyncPending: false, bodiesPending: false });
    runtime.stop();
  });

  it('lets a scroll step back past a fill of many files after a reload, its store running one call at a time', async () => {
    // As on the profile of an author followed by the signed-in user, after a page reload: the folder's first read
    // fails until the session is restored, a scroll steps back twice below the window, and the first step leaves
    // tags for the fill while the folder read again lands beside it.
    const network = new FakeNetwork().addHomeserver('hs1').addUser('viewer', 'hs1').addUser('author', 'hs1');
    network.put('viewer', `${FOLLOWS}author`);
    network.putJson('author', postPath(40 * DAY_MS), { text: 'oldest' });
    network.putJson('author', postPath(39 * DAY_MS), { text: 'older' });
    for (let i = 0; i < 40; i += 1) network.putJson('author', `${TAGS}t${i}`, { text: `tag ${i}` });
    network.putJson('author', postPath(38 * DAY_MS), { text: 'edge' });
    for (let i = 12; i >= 1; i -= 1) network.putJson('author', postPath(i * MINUTE_MS), { text: `recent ${i}` });
    const time = fakeTime(NOW);
    network.indexFiles.now = () => time.clock.now;
    const inner = createMemoryStore<Post>();
    const queued = queuedStore(inner, time.schedule);
    let hotFails = false;
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: (request) => network.readEvents(request),
      getPublic: (request) => network.getPublic(request),
      indexFiles: network.indexFiles.with({
        read: async (path) => {
          if (hotFails && path.endsWith('/hot')) {
            hotFails = false;
            throw new HomeserverUnreachableError('hs1');
          }
          return network.indexFiles.read(path);
        },
      }),
    };
    const session = () =>
      createIndexerRuntime({
        transport,
        store: queued.store,
        domain: taggedDomain,
        now: () => time.clock.now,
        schedule: time.schedule,
        options: { savedIndex: true },
      });
    const advanceUntil = async (done: () => boolean, stepMs = 10) => {
      for (let i = 0; i < 400 && !done(); i += 1) await time.advance(stepMs);
      expect(done()).toBe(true);
    };
    const before = session();
    before.start('viewer');
    await advanceUntil(() => before.status().savedIndex?.lastSavedAt != null && before.status().state === 'idle');
    before.stop();

    hotFails = true;
    const runtime = session();
    runtime.start('viewer');
    await advanceUntil(() => runtime.status().lastSyncAt !== null);
    const steps: number[] = [];
    void runtime
      .backfill('author', ACTIVITY, 1, { force: true })
      .then(() => steps.push(time.clock.now))
      .then(() => runtime.backfill('author', ACTIVITY, 1, { force: true }))
      .then(() => steps.push(time.clock.now));
    await advanceUntil(() => steps.length === 2);

    // Each store call of a step waits behind one fill commit at most, never behind one per file fetched; the other
    // commit setting data alone is the step's own, of the posts older than the window.
    expect(steps[1] - steps[0]).toBeLessThan(15 * COMMIT_MS);
    expect(queued.stats.mostFillCommitsQueued).toBeLessThanOrEqual(2);
    await advanceUntil(() => runtime.status().state === 'idle', 100);
    const files = [...(await servedData(inner, 'author', 'hs1', ACTIVITY)).values()];
    expect(files.length).toBe(55);
    expect(files.every((data) => data !== undefined)).toBe(true);
    runtime.stop();
  });
});

describe('the files of a read in the status', () => {
  it('stays reading, files counted, while a fill has files left, even as the next sync runs beside it', async () => {
    const { tags, open, time, runtime } = world();
    tags.hold = true;
    runtime.start('alice');
    await time.advance(REPORT_MS);
    expect(tags.held.size).toBe(2);
    expect(runtime.status()).toMatchObject({ firstSyncPending: false, progress: { files: { done: 0, total: 2 } } });

    // The interval brings a sync while the two files still wait: the count goes on, and up to date waits for them.
    await time.advance(MINUTE_MS);
    expect(runtime.log().filter(({ kind }) => kind === 'sync.ended')).toHaveLength(2);
    expect(runtime.status().progress.files).toEqual({ done: 0, total: 2 });
    expect(indexState({ ...runtime.status(), answering: true }, { online: true })).toBe('reading');

    // Past the request deadline the held reads are asked again, after a backoff.
    open();
    await time.advance(10 * REPORT_MS);
    expect(runtime.status().progress.files).toEqual({ done: 2, total: 2 });
    expect(indexState({ ...runtime.status(), answering: true }, { online: true })).toBe('upToDate');
    runtime.stop();
  });

  /** Ten tags of bob's, more than a homeserver fetches at once: a fill that stops leaves some never asked. */
  const moreTags = (network: FakeNetwork) => {
    for (let i = 3; i <= 10; i += 1) network.putJson('bob', `${TAGS}t${i}`, { text: `t${i}` });
  };

  it('lets the count go once another tab fetched the files a stopped fill had listed', async () => {
    const tabs = createTabs();
    const { network, tags, open, time, runtime, runtimeOn } = world(tabs.join());
    moreTags(network);
    const second = runtimeOn(tabs.join());
    tags.hold = true;
    runtime.start('alice');
    second.start('alice');
    await time.advance(REPORT_MS);
    expect(runtime.status().progress.files).toEqual({ done: 0, total: 10 });

    // The first tab goes to the background with the files untried; the second fetches them all.
    runtime.pause();
    await settle();
    expect(second.status().reader).toBe('this');
    open();
    await time.advance(REPORT_MS);
    second.pause();
    runtime.resume();
    await time.advance(REPORT_MS);
    expect(runtime.status().reader).toBe('this');
    const { files } = runtime.status().progress;
    expect(files.done).toBe(files.total);
    await time.advance(MINUTE_MS + REPORT_MS);
    expect(indexState({ ...runtime.status(), answering: true }, { online: true })).toBe('upToDate');
    for (const tab of [runtime, second]) tab.stop();
  });

  it('takes the files a stopped fill never asked out of the count, and counts what the store lists after', async () => {
    const { tags, open, network, time, runtime } = world();
    moreTags(network);
    tags.hold = true;
    runtime.start('alice');
    await time.advance(REPORT_MS);
    expect(runtime.status().progress.files).toEqual({ done: 0, total: 10 });

    // Held, the fill stops: what it was fetching counts as tried, what it never asked leaves the count.
    runtime.hold(true);
    await settle();
    const stopped = runtime.status().progress.files;
    expect(stopped.done).toBe(stopped.total);

    // alice unfollows bob; the sync after the hold forgets his tags, and no count waits for them.
    network.del('alice', `${FOLLOWS}bob`);
    open();
    runtime.hold(false);
    await runtime.refresh();
    await time.advance(REPORT_MS);
    const { files } = runtime.status().progress;
    expect(files.done).toBe(files.total);
    expect(indexState({ ...runtime.status(), answering: true }, { online: true })).toBe('upToDate');
    runtime.stop();
  });

  it('ends the fill of its sync in the background when no tab waits, saying it reads, then steps down', async () => {
    const tabs = createTabs();
    const { tags, open, time, runtime } = world(tabs.join());
    tags.hold = true;
    runtime.start('alice');
    await time.advance(REPORT_MS);
    expect(tags.held.size).toBe(2);

    runtime.pause();
    await settle();
    expect(tags.aborted).toBe(0);
    expect(runtime.status().reader).toBe('this');
    expect(indexState({ ...runtime.status(), answering: true }, { online: true })).toBe('reading');
    open();
    await time.advance(REPORT_MS);
    expect(runtime.status()).toMatchObject({ reader: 'none', progress: { files: { done: 2, total: 2 } } });
    runtime.stop();
  });

  it('counts a file that answers 404 for good as tried, and says partial rather than reading again', async () => {
    const { network, time, runtime } = world();
    network.overrideFile('bob', `${TAGS}t1`, null);
    const states: string[] = [];
    runtime.onStatus((status) => states.push(indexState({ ...status, answering: true }, { online: true })));
    runtime.start('alice');
    await time.advance(REPORT_MS);
    expect(indexState({ ...runtime.status(), answering: true }, { online: true })).toBe('partial');

    // Syncs and the file's retries come and go: none of them reads as work a person waits on.
    states.length = 0;
    await time.advance(10 * MINUTE_MS);
    expect(runtime.log().filter(({ kind }) => kind === 'sync.ended').length).toBeGreaterThan(5);
    expect(states).not.toContain('reading');
    runtime.stop();
  });
});
