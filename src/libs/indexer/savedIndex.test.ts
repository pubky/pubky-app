// @vitest-environment node
import { gunzipSync, gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { type Schedule, timerSchedule } from './concurrency';
import { createCrawler } from './crawler';
import {
  ACTIVITY,
  DAY_MS,
  FOLLOWS,
  GRAPH,
  NOW,
  type Post,
  postPath,
  POSTS,
  served,
  taggedDomain,
  TAGS,
  testDomain,
} from './crawler.fixtures';
import type { Crawler, StoreChange } from './crawler.types';
import { CURSOR_ZERO } from './cursor';
import type { Domain } from './domain.types';
import { contactEpoch, restoreEpoch } from './epoch';
import { FakeIndexFiles, FakeNetwork, isMarkCheck } from './fakeNetwork';
import { createIndexerRuntime } from './indexer';
import {
  HomeserverUnreachableError,
  IndexerAbortedError,
  IndexFileLockedError,
  RateLimitedError,
  StorageFullError,
} from './indexer.errors';
import type { Cursor, Entry, Run } from './indexer.types';
import {
  decodeIndexFile,
  encodeIndexFile,
  INDEX_FILE_MAX_BYTES,
  type IndexFileModel,
  type ReviveData,
} from './indexFile';
import { createIndexSealer } from './indexSealer';
import { isFirstRead } from './indexState';
import { createMemoryStore } from './memoryStore';
import { mergeRuns } from './merge';
import { fakeTime, settle } from './runtime.fixtures';
import { createSavedIndexDriver } from './runtime.saved';
import {
  DEFAULT_RUNTIME_OPTIONS,
  INDEX_FILE_TIMEOUT_MS,
  type IndexerRuntime,
  type IndexSealer,
  type RuntimeOptions,
  SYNC_INTERVAL_MS,
} from './runtime.types';
import {
  createSavedIndex,
  type LoadOutcome,
  type SavedIndex,
  type SavedIndexLimits,
  type SavedLeaf,
} from './savedIndex';
import { type KnownScopes, knowsAll } from './savedIndex.known';
import {
  bucketOf,
  deleteSavedIndex,
  deltaPath,
  fitToBudget,
  folderOf,
  hotPath,
  packPath,
  parseState,
  stateKey,
} from './savedIndex.layout';
import { scopeId } from './store.helpers';
import type { HighWater, IndexStore, MarkVerdict, ScopeKey } from './store.types';
import type { IndexerTransport, IndexFiles, ReadEventsRequest } from './transport.types';

const HOUR_MS = 60 * 60 * 1000;
const PATHS: Record<string, string[]> = { [GRAPH]: [FOLLOWS], [ACTIVITY]: [POSTS, TAGS] };
/** The folder of the test domain's groups: the first 5 hex digits of the SHA-256 of `activity,graph`. */
const FOLDER = '6/gbb13a/';
const USERS = ['alice', 'bob', 'carol'];

/** Polls with real timers: gzip runs outside the fake clock. */
async function until(check: () => boolean | Promise<boolean>, what = 'condition'): Promise<void> {
  for (let i = 0; i < 1000; i += 1) {
    if (await check()) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 2));
  }
  throw new Error(`timed out waiting for ${what}`);
}

const isPost = (value: unknown): value is Post =>
  typeof value === 'object' && value !== null && 'text' in value && typeof value.text === 'string';
const revivePost: ReviveData<Post> = (_author, _path, value) => (isPost(value) ? value : null);
/** The test domain reading payloads back from saved files, as the social domain does. */
const savedDomain: Domain<Post> = { ...testDomain, reviveData: revivePost };

/** Text that does not compress, the same for the same seed. */
function noise(seed: number, length: number): string {
  let state = seed * 2654435761;
  let out = '';
  while (out.length < length) {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    out += state.toString(36);
  }
  return out.slice(0, length);
}

/**
 * alice follows bob, bob follows carol; each posted `posts[user]` times, an hour apart. `wide` more users, each with
 * a post, are followed by bob, at hop 2, so an index grows past a small `hot`. The users in `old` wrote a post 90 days
 * ago first, outside the window.
 */
function world(posts: Record<string, number> = { alice: 2, bob: 3, carol: 4 }, wide = 0, old: readonly string[] = []) {
  const network = new FakeNetwork().addHomeserver('hs1');
  const clock = { now: NOW };
  network.indexFiles.now = () => clock.now;
  for (const user of USERS) network.addUser(user, 'hs1');
  for (const user of old) network.putJson(user, postPath(90 * DAY_MS), { text: `${user} old` });
  network.put('alice', `${FOLLOWS}bob`);
  network.put('bob', `${FOLLOWS}carol`);
  for (let i = 0; i < wide; i += 1) {
    network.addUser(`u${i}`, 'hs1');
    network.put('bob', `${FOLLOWS}u${i}`);
    network.putJson(`u${i}`, postPath(HOUR_MS * (i + 1)), { text: noise(i + 1, 200) });
  }
  for (const [user, count] of Object.entries(posts)) {
    for (let k = 1; k <= count; k += 1) network.putJson(user, postPath(k * HOUR_MS), { text: `${user} ${k}` });
  }
  return { network, clock, files: network.indexFiles };
}

type World = ReturnType<typeof world>;

interface DeviceOptions {
  store?: IndexStore<Post>;
  files?: IndexFiles;
  sealer?: IndexSealer;
  limits?: Partial<SavedIndexLimits>;
  budget?: number;
  /** `SavedIndexParams.content`. */
  content?: boolean;
  domain?: Domain<Post>;
  /** In place of the crawler's check of a mark. */
  verifyMark?: (homeserver: string, mark: HighWater) => Promise<MarkVerdict>;
  schedule?: Schedule;
  onChange?: (change: StoreChange) => void;
  transport?: IndexerTransport;
  /** The crawler reads a member whose runs wait in a pack the last load found due once it settled, as the runtime's. */
  waitsForPacks?: boolean;
}

/** One device: its store, a crawler, and its saved index, made again by `restart` as a new session does. */
function device(w: World, writer: string, options: DeviceOptions = {}) {
  const domain = options.domain ?? savedDomain;
  const store = options.store ?? createMemoryStore<Post>({ groups: domain.groups });
  const crawler: Crawler = createCrawler<Post>({
    transport: options.transport ?? w.network,
    store,
    domain,
    now: () => w.clock.now,
    sleep: async (ms) => {
      w.clock.now += ms;
    },
    savedRunsOf: options.waitsForPacks ? (user, history) => saved.pendingFor(user, history) : undefined,
  });
  const make = (): SavedIndex =>
    createSavedIndex({
      files: options.files ?? w.files,
      store,
      domain,
      seed: 'alice',
      writer,
      now: () => w.clock.now,
      hops: 2,
      windowDays: 30,
      budget: options.budget ?? Infinity,
      content: options.content,
      expiryMs: 30 * DAY_MS,
      sealer: options.sealer,
      limits: options.limits,
      schedule: options.schedule,
      verifyMark: options.verifyMark ?? crawler.verifyMark,
      onChange: options.onChange ?? (() => undefined),
    });
  let saved = make();
  /** `hot`, then the deltas, counted together. */
  const loadFirst = async () => {
    const hot = await saved.load();
    const deltas = await saved.loadDeltas();
    return {
      ...hot,
      applied: hot.applied + deltas.applied,
      refused: hot.refused + deltas.refused,
      pending: hot.pending + deltas.pending,
      skipped: hot.skipped + deltas.skipped,
    };
  };
  return {
    store,
    crawler,
    sync: () => crawler.syncScope('alice'),
    /** `hot` and the deltas, then the packs, counted together. */
    load: async () => {
      const first = await loadFirst();
      const rest = await saved.loadPacks();
      return {
        ...first,
        applied: first.applied + rest.applied,
        refused: first.refused + rest.refused,
        pending: first.pending + rest.pending,
        packs: rest,
      };
    },
    /** `hot` and the deltas alone, then the packs, as the runtime calls them apart. */
    loadFirst,
    loadHot: () => saved.load(),
    loadDeltas: () => saved.loadDeltas(),
    loadPacks: () => saved.loadPacks(),
    flush: (mayFold = true) => saved.flush(mayFold),
    pendingFor: (user: string) => saved.pendingFor(user, 'window'),
    restart: () => {
      saved = make();
    },
  };
}

/** Counts the stream reads made of the network from now on. */
function readsOf(network: FakeNetwork) {
  const reads = { count: 0 };
  const read = network.readEvents.bind(network);
  network.readEvents = (request) => {
    reads.count += 1;
    return read(request);
  };
  return reads;
}

const sortedScopes = async (store: IndexStore<Post>) =>
  [...(await store.listScopes())].sort((a, b) => (scopeId(a) < scopeId(b) ? -1 : 1));

/** Every scope the store holds, exported with data. */
async function everything(store: IndexStore<Post>) {
  const scopes = await sortedScopes(store);
  return { scopes: scopes.map(scopeId), runs: await Promise.all(scopes.map((scope) => store.exportRuns(scope))) };
}

/** What each user's scopes serve, by path and cursor. */
async function servedAll(store: IndexStore<Post>, users: readonly string[]) {
  const out: Record<string, Array<[string, Cursor]>> = {};
  for (const user of users) {
    for (const group of [GRAPH, ACTIVITY]) out[`${user} ${group}`] = [...(await served(store, user, 'hs1', group))];
  }
  return out;
}

/** What a full crawl serves for each user, by path and cursor. */
function truthOf(network: FakeNetwork, users: readonly string[]) {
  const out: Record<string, Array<[string, Cursor]>> = {};
  for (const user of users) {
    for (const group of [GRAPH, ACTIVITY]) out[`${user} ${group}`] = [...network.liveOf(user, PATHS[group])];
  }
  return out;
}

/**
 * Every record the store serves is its homeserver's truth over the range it trusts: exactly the paths whose last
 * event in that range is a write, at that event.
 */
async function expectTruthful(store: IndexStore<Post>, network: FakeNetwork, what: string) {
  for (const scope of await store.listScopes()) {
    const { live, trusted } = await store.readScope(scope);
    if (trusted === null) continue;
    const truth = [...network.lastEvents(scope.author, PATHS[scope.group], trusted.tail, trusted.head)]
      .filter(([, event]) => event.type === 'PUT')
      .map(([path, event]): [string, Cursor] => [path, event.cursor])
      .sort(([a], [b]) => (a < b ? -1 : 1));
    const kept = [...live].map(([path, record]): [string, Cursor] => [path, record.cursor]);
    expect(kept, `${what}: ${scopeId(scope)}`).toEqual(truth);
  }
}

async function decoded(files: FakeIndexFiles, path: string): Promise<IndexFileModel<Post>> {
  return decodeIndexFile((await files.read(path)) ?? new Uint8Array(), revivePost);
}

const requestsSince = (files: FakeIndexFiles, from: number) =>
  files.requests.slice(from).map(({ op, path }) => `${op} ${path.slice(FOLDER.length)}`);

const authorsOf = (runs: readonly Run<Post>[]) => [...new Set(runs.map(({ author }) => author))].sort();

const shardsOf = (model: IndexFileModel<Post>) => (model.part.kind === 'hot' ? model.part.shards : -1);

/**
 * Writes the path of the mark `hot` carries again, so a device that reads on holds a later event there: the mark is
 * past nothing it read, yet it does not hold the mark's event, and a load checks it.
 */
async function rewriteMarkPath(w: World) {
  const mark = (await decoded(w.files, hotPath(FOLDER))).homeservers[0].highWater;
  if (mark === null) throw new Error('hot carries no mark');
  w.network.putJson(mark.author, mark.event.path, { text: 'written again' });
  return mark;
}

/** The mark of each delta in the folder, as `author cursor`. */
async function deltaMarks(w: World): Promise<string[]> {
  const paths = (await w.files.list('')).filter((path) => path.includes('/d/'));
  const models = await Promise.all(paths.map((path) => decoded(w.files, path)));
  return models.flatMap(({ homeservers }) =>
    homeservers.flatMap(({ highWater }) => (highWater === null ? [] : [`${highWater.author} ${highWater.cursor}`])),
  );
}

const PACKED = { hotMaxBytes: 1500, firstShards: 2, packSplitBytes: 1200, packMergeBytes: 10, deltaFoldBytes: 0 };

type Device = ReturnType<typeof device>;

/**
 * A folded folder, and a delta holding bob's history older than the window, which only a backfill reads: no crawl
 * brings it to another device.
 */
async function backfilledFolder() {
  const network = new FakeNetwork().addHomeserver('hs1');
  const w = { network, clock: { now: NOW }, files: network.indexFiles };
  network.indexFiles.now = () => w.clock.now;
  for (const user of USERS) network.addUser(user, 'hs1');
  // Older than the window, written first: the window stops above them.
  for (const user of USERS) network.putJson(user, postPath(41 * DAY_MS), { text: `${user} older` });
  for (let i = 0; i < 5; i += 1) network.putJson('bob', postPath(40 * DAY_MS - i * HOUR_MS), { text: `old ${i}` });
  network.put('alice', `${FOLLOWS}bob`);
  network.put('bob', `${FOLLOWS}carol`);
  for (const user of USERS) network.putJson(user, postPath(HOUR_MS), { text: `${user} recent` });
  const recent = device(w, 'wa');
  await recent.sync();
  expect(await recent.flush()).toBe('folded');
  const scope = { author: 'bob', homeserver: 'hs1', group: ACTIVITY };
  const before = await recent.store.readCoverage(scope);
  expect(await recent.crawler.backfill('bob', ACTIVITY, 5)).toMatchObject({ tail: CURSOR_ZERO });
  expect(await recent.store.readCoverage(scope)).not.toEqual(before);
  expect(await recent.flush(false)).toBe('delta');
  return { w, recent, scope };
}
type LoadOrder = 'hot first' | 'deltas first';

/**
 * The folder's calls, which the next `load` reads in an order: `hot first`, the listing of the deltas answering only
 * once `hot` applied; `deltas first`, `hot` landing only once every delta was read, as a load that waited for all of
 * them before applying any did.
 */
function orderedFiles(w: World) {
  let order: LoadOrder | null = null;
  let answerList: () => void = () => undefined;
  let listAnswered = Promise.resolve();
  let deltas: { listed: number; read: number } | null = null;
  let deltasRead: () => void = () => undefined;
  let allRead = Promise.resolve();
  const readAll = () => {
    if (deltas !== null && deltas.read === deltas.listed) deltasRead();
  };
  const files = w.files.with({
    list: async (path) => {
      if (order === 'hot first') await listAnswered;
      const paths = await w.files.list(path);
      if (order === 'deltas first' && deltas === null) {
        deltas = { listed: paths.length, read: 0 };
        readAll();
      }
      return paths;
    },
    read: async (path) => {
      if (order === 'deltas first' && path.endsWith('/hot')) await allRead;
      const bytes = await w.files.read(path);
      if (order === 'deltas first' && path.includes('/d/') && deltas !== null) {
        deltas.read += 1;
        readAll();
      }
      return bytes;
    },
  });

  /** Loads `hot`, the deltas, then the packs in `order`; what the store and the state of the folder hold after. */
  async function load(loader: Device, how: LoadOrder) {
    order = how;
    deltas = null;
    listAnswered = new Promise<void>((resolve) => {
      answerList = resolve;
    });
    allRead = new Promise<void>((resolve) => {
      deltasRead = resolve;
    });
    if (how === 'deltas first') {
      const [hot, rest] = await Promise.all([loader.loadHot(), loader.loadDeltas()]);
      expect(deltas).not.toBeNull();
      await loader.loadPacks();
      order = null;
      return { hot, rest };
    }
    const hot = await loader.loadHot();
    // `hot` applied while the listing has not answered.
    answerList();
    const rest = await loader.loadDeltas();
    await loader.loadPacks();
    order = null;
    return { hot, rest };
  }
  return { files, load };
}

/** `value` with each log name's random part replaced by its rank of first appearance, so two builds compare. */
function namedInOrder<T>(value: T): T {
  const names = new Map<string, string>();
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') {
      const named = /^([cr]\d+)\.[a-z0-9]+$/.exec(v);
      if (named === null) return v;
      if (!names.has(v)) names.set(v, `${named[1]}.#${names.size}`);
      return names.get(v);
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v !== null && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(value) as T;
}

/**
 * What each known claims of the store as it is: its log, its ranges, the paths whose entries it holds shared and whether
 * it holds all of the scope. Its stamps name the store's commits, which packs landing in another order number apart.
 */
async function claimsOf(store: IndexStore<Post>, knowns: KnownScopes) {
  const out: Record<string, unknown> = {};
  for (const [id, known] of Object.entries(knowns)) {
    const [author, homeserver, group] = JSON.parse(id) as [string, string, string];
    const scope = { author, homeserver, group };
    const read = await store.exportScopes([scope], { runs: true });
    const written = [...(read.written.get(id) ?? new Map<string, number>())];
    out[id] = {
      epoch: known.epoch,
      ranges: known.ranges,
      shared: written
        .filter(([, stamp]) => stamp <= known.stamp || known.also.includes(stamp))
        .map(([path]) => path)
        .sort(),
      all: knowsAll(known, read, scope),
    };
  }
  return out;
}

/** What a load leaves: every scope with its data, the members, each homeserver's state, and the state of the folder. */
async function loadedState(store: IndexStore<Post>) {
  const { base, sent, ...saved } = parseState((await store.readMeta?.(stateKey('alice'))) ?? null);
  return {
    everything: await everything(store),
    members: [...(await store.readScopeMembers('alice'))].sort(),
    homeserver: await store.readHomeserverState('hs1'),
    saved: { ...saved, base: await claimsOf(store, base), sent: await claimsOf(store, sent) },
  };
}

/**
 * Builds the same folder and loading device twice, the device on the folder's calls given, and loads it once applying
 * `hot` before the listing of the deltas answers and once only after every delta was read: the store, the members and
 * what the device records as held by the folder come out the same, and so does what `extra` reads.
 */
async function expectSameEitherOrder(
  build: (files: (w: World) => IndexFiles) => Promise<{ loader: Device; extra?: () => unknown }>,
) {
  const out: unknown[] = [];
  for (const how of ['hot first', 'deltas first'] as const) {
    const made: { ordered?: ReturnType<typeof orderedFiles> } = {};
    const { loader, extra } = await build((w) => {
      made.ordered = orderedFiles(w);
      return made.ordered.files;
    });
    if (made.ordered === undefined) throw new Error('the loader reads no folder');
    const { hot, rest } = await made.ordered.load(loader, how);
    out.push(namedInOrder({ hot, rest, state: await loadedState(loader.store), extra: extra?.() }));
  }
  expect(out[0]).toEqual(out[1]);
  return out[0] as { hot: LoadOutcome; rest: LoadOutcome };
}

describe('saved index folder', () => {
  it('names the folder by its groups', async () => {
    expect(await folderOf(testDomain.groups.map(({ id }) => id))).toBe(FOLDER);
    expect(await folderOf(['graph', 'activity'])).toBe(FOLDER);
    expect(await folderOf(['graph+legacy', 'activity+legacy'])).not.toBe(FOLDER);
  });

  it('keeps the whole index in hot while it fits, and a new device starts from hot and the deltas in 3 requests', async () => {
    const w = world();
    const a = device(w, 'wa');
    await a.sync();
    expect(await a.flush()).toBe('folded');
    expect([...w.files.files.keys()]).toEqual([hotPath(FOLDER)]);
    const hot = await decoded(w.files, hotPath(FOLDER));
    expect(hot.part).toMatchObject({ kind: 'hot', shards: 0, packs: [], cut: [] });
    expect(authorsOf(hot.runs)).toEqual(USERS);

    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'new' });
    await a.sync();
    expect(await a.flush()).toBe('delta');

    const b = device(w, 'wb');
    const from = w.files.requests.length;
    const outcome = await b.load();

    expect(requestsSince(w.files, from).sort()).toEqual(['list d/', 'read d/wa', 'read hot']);
    expect(outcome).toMatchObject({ applied: 2, refused: 0 });
    expect(await everything(b.store)).toEqual(await everything(a.store));
    expect(await b.store.readScopeMembers('alice')).toEqual(await a.store.readScopeMembers('alice'));
    await expectTruthful(b.store, w.network, 'loaded');
  });

  it('writes nothing when no member changed, and one delta under 64 KB when two authors did', async () => {
    const w = world();
    const a = device(w, 'wa');
    await a.sync();
    await a.flush();
    const before = w.network.headOf('hs1');

    let from = w.files.requests.length;
    expect(await a.flush()).toBe('unchanged');
    expect(w.files.requests.length).toBe(from);

    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'bob new' });
    w.network.putJson('carol', postPath(HOUR_MS / 3), { text: 'carol new' });
    await a.sync();
    from = w.files.requests.length;
    expect(await a.flush()).toBe('delta');

    expect(requestsSince(w.files, from)).toEqual(['write d/wa']);
    expect(w.files.requests[from].bytes).toBeLessThan(64 * 1024);
    const delta = await decoded(w.files, deltaPath(FOLDER, 'wa'));
    expect(delta.part).toEqual({ kind: 'delta', gen: 1, base: 0 });
    expect(authorsOf(delta.runs)).toEqual(['bob', 'carol']);
    for (const run of delta.runs) {
      expect(run.group).toBe(ACTIVITY);
      expect(run.tail <= before).toBe(true);
      expect(run.entries).toHaveLength(1);
    }

    // A save after a commit that changed no member's heads leaves the delta as it is.
    from = w.files.requests.length;
    expect(await a.flush()).toBe('unchanged');
    expect(w.files.requests.length).toBe(from);
  });

  it('reads from the store only what changed since the files took it in, though a sync moved every head', async () => {
    const w = world();
    const inner = createMemoryStore<Post>({ groups: savedDomain.groups });
    let entries = 0;
    const store: IndexStore<Post> = {
      ...inner,
      exportScopes: async (scopes, options) => {
        const read = await inner.exportScopes(scopes, options);
        for (const runs of read.runs.values()) for (const run of runs) entries += run.entries.length;
        return read;
      },
    };
    const a = device(w, 'wa', { store });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'bob new' });
    await a.sync();

    entries = 0;
    expect(await a.flush(false)).toBe('delta');
    expect(entries).toBe(1);
  });

  it('rebases its delta once hot records its generation folded, and then carries only what came after', async () => {
    const w = world();
    const a = device(w, 'wa');
    await a.sync();
    await a.flush();
    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'bob new' });
    await a.sync();
    expect(await a.flush()).toBe('delta');

    const b = device(w, 'wb', { limits: { deltaFoldBytes: 0 } });
    await b.load();
    w.network.putJson('carol', postPath(HOUR_MS / 3), { text: 'carol new' });
    await b.sync();
    expect(await b.flush()).toBe('folded');
    expect((await decoded(w.files, hotPath(FOLDER))).part).toMatchObject({ folded: [{ writer: 'wa', gen: 1 }] });

    a.restart();
    await a.load();
    w.network.putJson('alice', postPath(HOUR_MS / 4), { text: 'alice new' });
    await a.sync();
    expect(await a.flush()).toBe('delta');

    const delta = await decoded(w.files, deltaPath(FOLDER, 'wa'));
    expect(delta.part).toEqual({ kind: 'delta', gen: 2, base: 1 });
    expect(authorsOf(delta.runs)).toEqual(['alice']);
  });

  it('never writes one delta generation twice, even when the tab dies between the write and its state', async () => {
    const w = world();
    const first = await (async () => {
      const a = device(w, 'wa');
      await a.sync();
      await a.flush();
      return a;
    })();
    // The state write right after the delta lands fails, as a tab closed between the two does.
    let armed = false;
    let closed = false;
    const memory = first.store;
    const store: IndexStore<Post> = {
      ...memory,
      writeMeta: async (key, value) => {
        if (armed) {
          armed = false;
          throw new Error('tab closed');
        }
        await memory.writeMeta?.(key, value);
      },
    };
    const files = w.files.with({
      write: async (path, bytes, lock) => {
        await w.files.write(path, bytes, lock);
        if (path === deltaPath(FOLDER, 'wa') && !closed) {
          closed = true;
          armed = true;
        }
      },
    });
    const a = device(w, 'wa', { store, files });
    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'bob new' });
    await a.sync();
    await expect(a.flush(false)).rejects.toThrow('tab closed');
    const lost = await decoded(w.files, deltaPath(FOLDER, 'wa'));

    a.restart();
    w.network.putJson('carol', postPath(HOUR_MS / 3), { text: 'carol new' });
    await a.sync();
    expect(await a.flush(false)).toBe('delta');
    const next = await decoded(w.files, deltaPath(FOLDER, 'wa'));
    expect(next.part.kind === 'delta' && lost.part.kind === 'delta' && next.part.gen > lost.part.gen).toBe(true);
  });

  it('folds under the lock on hot, and leaves the fold to a writer that holds it', async () => {
    const w = world();
    const a = device(w, 'wa');
    await a.sync();
    const held = await w.files.lock(hotPath(FOLDER), 30);

    expect(await a.flush()).toBe('delta');
    expect(w.files.files.has(hotPath(FOLDER))).toBe(false);

    await w.files.unlock(held);
    const from = w.files.requests.length;
    expect(await a.flush()).toBe('folded');
    const fold = requestsSince(w.files, from);
    expect(fold[0]).toBe('lock hot');
    expect(fold[fold.length - 1]).toBe('unlock hot');
    expect(fold).toContain('write hot');
    expect(w.files.locked(hotPath(FOLDER))).toBe(false);
  });

  it('refreshes the lock on hot every 10 s for as long as a fold holds it, a slow call under it included', async () => {
    const w = world();
    // Timers on the world's clock, which the folder's locks expire by.
    const timers: Array<{ at: number; fire: () => void }> = [];
    const schedule: Schedule = (fire, ms) => {
      const timer = { at: w.clock.now + ms, fire };
      timers.push(timer);
      return () => {
        if (timers.includes(timer)) timers.splice(timers.indexOf(timer), 1);
      };
    };
    const slow: { open: (() => void) | null } = { open: null };
    const files = w.files.with({
      read: async (path) => {
        if (slow.open === null && path === hotPath(FOLDER) && w.files.locked(path)) {
          await new Promise<void>((resolve) => {
            slow.open = resolve;
          });
        }
        return w.files.read(path);
      },
    });
    const a = device(w, 'wa', { files, schedule, limits: { deltaFoldBytes: 0 } });
    await a.sync();
    const folding = a.flush();
    await until(() => slow.open !== null, 'the fold to read hot under its lock');

    // The read takes 35 s, past the lock's 30 s life.
    const end = w.clock.now + 35 * 1000;
    for (let due = timers.find(({ at }) => at <= end); due !== undefined; due = timers.find(({ at }) => at <= end)) {
      timers.splice(timers.indexOf(due), 1);
      w.clock.now = due.at;
      due.fire();
      await settle();
    }
    w.clock.now = end;
    const from = w.files.requests.length;
    slow.open?.();

    expect(await folding).toBe('folded');
    expect(w.files.requests.filter(({ op }) => op === 'refresh')).toHaveLength(3);
    expect(requestsSince(w.files, from)).toContain('write hot');
    expect(timers).toEqual([]);
  });

  /**
   * Two writers with a change each, `b` folding first and holding its write of `hot` until `a` has flushed: the
   * interleaving where an unlocked read, merge, write loses the work of the writer that wrote first.
   */
  async function race() {
    const w = world();
    const a = device(w, 'wa', { limits: { deltaFoldBytes: 0 } });
    await a.sync();
    await a.flush();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const files = w.files.with({
      write: async (path, bytes, lock) => {
        if (path === hotPath(FOLDER)) await held;
        return w.files.write(path, bytes, lock);
      },
    });
    const b = device(w, 'wb', { limits: { deltaFoldBytes: 0 }, files });
    await b.load();
    w.network.putJson('carol', postPath(HOUR_MS / 3), { text: 'carol new' });
    await b.sync();
    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'bob new' });
    await a.sync();

    const from = w.files.requests.length;
    const second = b.flush();
    const readsHot = () =>
      w.files.requests.slice(from).some(({ op, path }) => op === 'read' && path === hotPath(FOLDER));
    await until(readsHot, 'b to read hot');
    const first = await a.flush();
    release();
    return { w, outcomes: [first, await second] };
  }

  it('lets one of two writers folding at once fold, the other keeping its changes in its delta', async () => {
    const { w, outcomes } = await race();

    expect(outcomes).toEqual(['delta', 'folded']);
    const reader = device(w, 'wr');
    await reader.load();
    await expectTruthful(reader.store, w.network, 'after the race');
    expect(await servedAll(reader.store, USERS)).toEqual(truthOf(w.network, USERS));
  });

  it('without locks writes only its own delta: no change is lost and no shared file is written or deleted', async () => {
    const w = world();
    w.files.locking = false;
    const a = device(w, 'wa', { limits: { deltaFoldBytes: 0 } });
    await a.sync();
    expect(await a.flush()).toBe('delta');
    const b = device(w, 'wb', { limits: { deltaFoldBytes: 0 } });
    await b.load();
    w.network.putJson('carol', postPath(HOUR_MS / 3), { text: 'carol new' });
    await b.sync();
    expect(await b.flush()).toBe('delta');
    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'bob new' });
    await a.sync();
    expect(await a.flush()).toBe('delta');

    expect([...w.files.files.keys()].sort()).toEqual([deltaPath(FOLDER, 'wa'), deltaPath(FOLDER, 'wb')]);
    expect(w.files.requests.filter(({ op }) => op === 'delete')).toEqual([]);
    const reader = device(w, 'wr');
    await reader.load();
    await expectTruthful(reader.store, w.network, 'after unlocked saves');
    expect(await servedAll(reader.store, USERS)).toEqual(truthOf(w.network, USERS));
  });

  it('writes nothing shared when its lock is lost mid-fold, and folds again later', async () => {
    const w = world();
    const a = device(w, 'wa', { limits: { deltaFoldBytes: 0 } });
    await a.sync();
    await a.flush();
    const before = await w.files.read(hotPath(FOLDER));
    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'bob new' });
    await a.sync();
    w.files.fault = ({ op, path }) => {
      // A tab paused past its lock's lifetime: the lock is gone when the write arrives.
      if (op === 'write' && path === hotPath(FOLDER)) w.files.expire(path);
    };

    expect(await a.flush()).toBe('delta');
    expect(await w.files.read(hotPath(FOLDER))).toEqual(before);
    w.files.fault = null;
    const reader = device(w, 'wr');
    await reader.load();
    expect(await servedAll(reader.store, USERS)).toEqual(truthOf(w.network, USERS));

    w.network.putJson('carol', postPath(HOUR_MS / 3), { text: 'carol new' });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const again = device(w, 'wr2');
    await again.load();
    expect(await servedAll(again.store, USERS)).toEqual(truthOf(w.network, USERS));
  });

  it('leaves a truthful folder after a crash between any two requests, and loses nothing for good', async () => {
    const users = [...USERS, 'u0', 'u1', 'u2', 'u3'];
    const limits = { hotMaxBytes: 800, firstShards: 2, deltaFoldBytes: 0 };
    /** A folded folder, then two authors' changes synced and folded, every request from `crashAt` on failing. */
    const run = async (crashAt: number) => {
      const w = world({ alice: 2, bob: 3, carol: 4 }, 4);
      const a = device(w, 'wa', { limits });
      await a.sync();
      await a.flush();
      w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'bob new' });
      w.network.putJson('u1', postPath(HOUR_MS / 3), { text: 'u1 new' });
      await a.sync();
      let sent = 0;
      w.files.fault = () => {
        sent += 1;
        if (sent > crashAt) throw new Error('the tab closed');
      };
      const outcome = await a.flush().catch(() => 'crashed');
      w.files.fault = null;
      return { w, a, outcome, sent };
    };
    const clean = await run(Infinity);
    expect(clean.outcome).toBe('folded');
    expect(shardsOf(await decoded(clean.w.files, hotPath(FOLDER)))).toBe(2);

    for (let crashAt = 0; crashAt < clean.sent; crashAt += 1) {
      // A crash in the unlock or the deletions after `hot` is written leaves the fold done.
      const { w, a } = await run(crashAt);
      const reader = device(w, 'wr');
      await reader.load();
      await expectTruthful(reader.store, w.network, `crash after ${crashAt}`);
      await reader.sync();
      expect(await servedAll(reader.store, users), `crash after ${crashAt}`).toEqual(truthOf(w.network, users));

      a.restart();
      await a.load();
      await a.flush();
      const later = device(w, 'wl');
      await later.load();
      expect(await servedAll(later.store, users), `recovered after ${crashAt}`).toEqual(truthOf(w.network, users));
    }
  });

  it('spreads authors over packs past the hot size, and splits each bucket when the packs double', async () => {
    const users = [...USERS, ...Array.from({ length: 8 }, (_, i) => `u${i}`)];
    const w = world({ alice: 2, bob: 3, carol: 4 }, 8);
    const limits = { hotMaxBytes: 1500, firstShards: 2, packSplitBytes: 1200, packMergeBytes: 10, deltaFoldBytes: 0 };
    const a = device(w, 'wa', { limits });
    await a.sync();
    expect(await a.flush()).toBe('folded');

    const hot = await decoded(w.files, hotPath(FOLDER));
    const shards = shardsOf(hot);
    expect(shards).toBeGreaterThanOrEqual(2);
    // Hops 0 and 1 only: alice and bob.
    expect(authorsOf(hot.runs)).toEqual(['alice', 'bob']);
    for (let bucket = 0; bucket < shards; bucket += 1) {
      const pack = await decoded(w.files, packPath(FOLDER, shards, bucket));
      for (const author of authorsOf(pack.runs)) expect(bucketOf(author, shards)).toBe(bucket);
    }
    const b = device(w, 'wb');
    const from = w.files.requests.length;
    await b.load();
    expect(w.files.requests.length - from).toBe(2 + shards);
    expect(await servedAll(b.store, users)).toEqual(await servedAll(a.store, users));

    for (let i = 0; i < 8; i += 1) {
      for (let k = 0; k < 6; k += 1) {
        w.network.putJson(`u${i}`, postPath(Math.floor(HOUR_MS / (k + 2))), { text: noise(100 * i + k, 300) });
      }
    }
    await a.sync();
    expect(await a.flush()).toBe('folded');
    // The directory now records the grown packs, so the next fold doubles them.
    expect(shardsOf(await decoded(w.files, hotPath(FOLDER)))).toBe(shards);
    w.network.putJson('alice', postPath(Math.floor(HOUR_MS / 7)), { text: 'alice new' });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const doubled = shardsOf(await decoded(w.files, hotPath(FOLDER)));
    expect(doubled).toBeGreaterThan(shards);
    expect([...w.files.files.keys()].some((path) => path.startsWith(`${FOLDER}p/${shards}/`))).toBe(false);
    for (let bucket = 0; bucket < doubled; bucket += 1) {
      const pack = await decoded(w.files, packPath(FOLDER, doubled, bucket));
      for (const author of authorsOf(pack.runs)) {
        expect(bucketOf(author, doubled)).toBe(bucket);
        expect(bucketOf(author, doubled) % shards).toBe(bucketOf(author, shards));
      }
    }
    const c = device(w, 'wc');
    await c.load();
    expect(await servedAll(c.store, users)).toEqual(truthOf(w.network, users));
  });

  it('starts from hot and the deltas, and reads a member whose runs wait in a pack on from it once it lands', async () => {
    const users = [...USERS, ...Array.from({ length: 8 }, (_, i) => `u${i}`)];
    const w = world({ alice: 2, bob: 3, carol: 4 }, 8);
    // A member at hop 2, whose runs only a pack holds, and that pack answers once released; others of hop 2 are not in
    // it. A follow, so that both their groups have runs: a group with no event is read from its start by anyone.
    const slow = 'u0';
    w.network.put(slow, `${FOLLOWS}carol`);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const shards = shardsOf(await decoded(w.files, hotPath(FOLDER)));
    expect(shards).toBeGreaterThan(0);
    const slowBucket = bucketOf(slow, shards);
    const others = users.slice(3).filter((user) => bucketOf(user, shards) !== slowBucket);
    expect(others.length).toBeGreaterThan(0);
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const files = w.files.with({
      read: async (path) => {
        if (path === packPath(FOLDER, shards, slowBucket)) await released;
        return w.files.read(path);
      },
    });
    const reads: Array<{ user: string; cursor: Cursor | null; limit: number }> = [];
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => w.network.resolveHomeserver(user),
      readEvents: (request) => {
        for (const { user, cursor } of request.users) reads.push({ user, cursor, limit: request.limit });
        return w.network.readEvents(request);
      },
      getPublic: (request) => w.network.getPublic(request),
      indexFiles: files,
    };
    const b = device(w, 'wb', { limits: PACKED, files, transport, waitsForPacks: true });
    await b.loadHot();
    expect(b.pendingFor(slow)).not.toBeNull();
    // The packs beside a crawl, as the runtime runs them.
    const packs = b.loadDeltas().then(() => b.loadPacks());
    const sync = b.sync();
    await until(() => reads.some(({ user }) => others.includes(user)), 'a read of a member in another pack');
    // A check of one event aside, as of a mark whose author they are.
    expect(reads.filter(({ user, limit }) => user === slow && limit > 1)).toEqual([]);

    release();
    await Promise.all([sync, packs]);

    // Read on from the pack's runs: never from the stream start.
    const readOfSlow = reads.filter(({ user, limit }) => user === slow && limit > 1);
    expect(readOfSlow.length).toBeGreaterThan(0);
    expect(readOfSlow.filter(({ cursor }) => cursor === null)).toEqual([]);
    expect(b.pendingFor(slow)).toBeNull();
    expect(await servedAll(b.store, users)).toEqual(truthOf(w.network, users));
  });

  it('reads a member normally once the pack holding their runs fails', async () => {
    const w = world({ alice: 2, bob: 3, carol: 4 }, 8);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    await a.flush();
    const shards = shardsOf(await decoded(w.files, hotPath(FOLDER)));
    const failing = packPath(FOLDER, shards, bucketOf('u0', shards));
    const files = w.files.with({
      read: async (path) => {
        if (path === failing) throw new HomeserverUnreachableError('hs1');
        return w.files.read(path);
      },
    });
    const b = device(w, 'wb', { limits: PACKED, files, waitsForPacks: true });
    await b.loadFirst();
    expect(b.pendingFor('u0')).not.toBeNull();
    await Promise.all([b.sync(), b.loadPacks()]);
    expect(b.pendingFor('u0')).toBeNull();
    const users = [...USERS, ...Array.from({ length: 8 }, (_, i) => `u${i}`)];
    expect(await servedAll(b.store, users)).toEqual(truthOf(w.network, users));
  });

  it('applies `hot` before the listing answers, leaving the store and the base as a load that read every delta first', async () => {
    // `hot` and another writer's delta.
    const one = await expectSameEitherOrder(async (files) => {
      const w = world();
      const a = device(w, 'wa');
      await a.sync();
      expect(await a.flush()).toBe('folded');
      w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'new' });
      await a.sync();
      expect(await a.flush()).toBe('delta');
      return { loader: device(w, 'wb', { files: files(w) }) };
    });
    expect([one.hot.applied, one.rest.applied]).toEqual([1, 1]);

    // Two writers' deltas over `hot`.
    await expectSameEitherOrder(async (files) => {
      const w = world();
      const a = device(w, 'wa', { limits: { deltaFoldBytes: 1024 * 1024 } });
      await a.sync();
      expect(await a.flush()).toBe('folded');
      for (const [i, writer] of ['wc', 'wd'].entries()) {
        const other = device(w, writer, { limits: { deltaFoldBytes: 1024 * 1024 } });
        w.network.putJson('carol', postPath((10 + i) * HOUR_MS), { text: `read by ${i}` });
        await other.load();
        await other.sync();
        expect(await other.flush(false)).toBe('delta');
      }
      return { loader: device(w, 'wb', { files: files(w) }) };
    });

    // A writer whose delta `hot` records folded: it rebases.
    const rebased = await expectSameEitherOrder(async (files) => {
      const w = world();
      const a = device(w, 'wa', { files: files(w) });
      await a.sync();
      await a.flush();
      w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'bob new' });
      await a.sync();
      expect(await a.flush()).toBe('delta');
      const b = device(w, 'wb', { limits: { deltaFoldBytes: 0 } });
      await b.load();
      w.network.putJson('carol', postPath(HOUR_MS / 3), { text: 'carol new' });
      await b.sync();
      expect(await b.flush()).toBe('folded');
      a.restart();
      return { loader: a };
    });
    expect(rebased).toMatchObject({ hot: { applied: 1 } });

    // No `hot`: the deltas give their members to a store with none.
    await expectSameEitherOrder(async (files) => {
      const w = world();
      const a = device(w, 'wa');
      await a.sync();
      expect(await a.flush(false)).toBe('delta');
      return { loader: device(w, 'wb', { files: files(w) }) };
    });
  });

  it('folds truthfully over a crawl that committed between `hot` and the deltas, keeping another device’s delta', async () => {
    const { w, recent, scope } = await backfilledFolder();
    const b = device(w, 'wb', { limits: { deltaFoldBytes: 0 } });
    await b.loadHot();
    w.network.putJson('carol', postPath(HOUR_MS / 2), { text: 'carol new' });
    await b.sync();
    await b.loadDeltas();
    await b.loadPacks();
    expect(await b.flush()).toBe('folded');

    await expectTruthful(b.store, w.network, 'the folding device');
    const hot = await decoded(w.files, hotPath(FOLDER));
    const kept = mergeRuns(hot.runs.filter((run) => scopeId(run) === scopeId(scope))).coverage;
    expect(kept).toEqual(await recent.store.readCoverage(scope));
    const fresh = device(w, 'wf');
    await fresh.load();
    await expectTruthful(fresh.store, w.network, 'a new device');
    expect(await servedAll(fresh.store, USERS)).toEqual(await servedAll(b.store, USERS));
  });

  it('applies every delta again at the next start after a close between `hot` and the deltas, the base claiming none', async () => {
    const { w, recent, scope } = await backfilledFolder();
    const b = device(w, 'wb');
    await b.loadHot();
    // The tab closes here.
    const state = async () => parseState((await b.store.readMeta?.(stateKey('alice'))) ?? null);
    const claimed = (await state()).base[scopeId(scope)]?.ranges ?? [];
    expect(claimed.some(([tail]) => BigInt(tail) === CURSOR_ZERO)).toBe(false);

    b.restart();
    expect(await b.loadFirst()).toMatchObject({ applied: 2, pending: 0 });
    await b.loadPacks();
    expect(await b.store.readCoverage(scope)).toEqual(await recent.store.readCoverage(scope));
    expect(await servedAll(b.store, USERS)).toEqual(await servedAll(recent.store, USERS));
    await expectTruthful(b.store, w.network, 'loaded again');
  });

  it('checks the same marks whichever lands first, `hot` or the deltas, each once', async () => {
    await expectSameEitherOrder(async (files) => {
      const w = world(undefined, 30);
      const a = device(w, 'wa', { limits: PACKED });
      await a.sync();
      expect(await a.flush()).toBe('folded');
      w.network.putJson('carol', postPath(10 * HOUR_MS), { text: 'carol 10' });
      await a.sync();
      expect(await a.flush()).toBe('folded');
      const asked: string[] = [];
      const b = device(w, 'wb', {
        limits: PACKED,
        files: files(w),
        verifyMark: async (homeserver, mark) => {
          asked.push(`${mark.author} ${mark.cursor}`);
          return b.crawler.verifyMark(homeserver, mark);
        },
      });
      await b.sync();
      for (const [writer, user, hour] of [
        ['wc', 'bob', 12],
        ['wd', 'alice', 13],
      ] as const) {
        w.network.putJson(user, postPath(hour * HOUR_MS), { text: `${user} ${hour}` });
        const other = device(w, writer, { limits: { ...PACKED, deltaFoldBytes: 1024 * 1024 } });
        await other.sync();
        expect(await other.flush(false)).toBe('delta');
      }
      const reads = readsOf(w.network);
      return { loader: b, extra: () => ({ asked: [...asked].sort(), reads: reads.count }) };
    });
  });

  it('refuses to fold over a hot the listing shows when its read answers 404, and deletes no pack', async () => {
    const w = world({ alice: 2, bob: 3, carol: 4 }, 8);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const before = new Map(w.files.files);
    expect([...before.keys()].some((path) => path.includes('/p/'))).toBe(true);

    // A device that holds nothing yet, whose read of hot answers 404 though hot is there.
    const missing = w.files.with({
      read: (path) => (path === hotPath(FOLDER) ? Promise.resolve(null) : w.files.read(path)),
    });
    const b = device(w, 'wb', { limits: PACKED, files: missing });
    expect(await b.flush()).not.toBe('folded');
    expect(new Map(w.files.files)).toEqual(before);

    // Nor when the listing leaves it out too, on a device whose load found it.
    let lying = false;
    const hidden = w.files.with({
      read: (path) => (lying && path === hotPath(FOLDER) ? Promise.resolve(null) : w.files.read(path)),
      list: async (prefix) => (await w.files.list(prefix)).filter((path) => !lying || path !== hotPath(FOLDER)),
    });
    const c = device(w, 'wc', { limits: PACKED, files: hidden });
    await c.load();
    w.network.putJson('carol', postPath(HOUR_MS / 5), { text: 'carol new' });
    await c.sync();
    lying = true;
    expect(await c.flush()).not.toBe('folded');
    expect([...w.files.files.keys()].filter((path) => path !== deltaPath(FOLDER, 'wc'))).toEqual([...before.keys()]);
  });

  it('refuses a reshard when a pack of the layout it replaces answers 404 though the listing shows it', async () => {
    const w = world({ alice: 2, bob: 3, carol: 4 }, 8);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const shards = shardsOf(await decoded(w.files, hotPath(FOLDER)));
    const hidden = packPath(FOLDER, shards, 0);
    let lying = false;
    const files = w.files.with({
      read: (path) => (lying && path === hidden ? Promise.resolve(null) : w.files.read(path)),
    });
    // Packs this small make the next fold double them.
    const b = device(w, 'wb', { limits: { ...PACKED, packSplitBytes: 1 }, files });
    await b.load();
    w.network.putJson('carol', postPath(HOUR_MS / 5), { text: 'carol new' });
    await b.sync();
    lying = true;

    expect(await b.flush()).not.toBe('folded');
    expect(shardsOf(await decoded(w.files, hotPath(FOLDER)))).toBe(shards);
    expect(w.files.files.has(hidden)).toBe(true);
  });

  it('takes in the packs of a folder whose hot is gone before it writes anew', async () => {
    const users = [...USERS, ...Array.from({ length: 8 }, (_, i) => `u${i}`)];
    // An old post of carol's, outside the window: only a backfill reads it, and only the packs keep it.
    const w = world({ alice: 2, bob: 3, carol: 4 }, 8, ['carol']);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    expect((await a.crawler.backfill('carol', ACTIVITY, 10)).tail).toBe(CURSOR_ZERO);
    expect(await a.flush()).toBe('folded');
    w.files.files.delete(hotPath(FOLDER));

    // Another device folds the folder anew after its sync, into hot alone: what the packs held goes into it.
    const b = device(w, 'wb', { limits: { ...PACKED, hotMaxBytes: 1_000_000 } });
    await b.sync();
    expect(await b.flush()).toBe('folded');
    const c = device(w, 'wc', { limits: PACKED });
    await c.load();
    expect(await servedAll(c.store, users)).toEqual(truthOf(w.network, users));
  });

  it('keeps hot within its bound, leaving the largest graphs of hop 1 to the packs', async () => {
    const users = [...USERS, ...Array.from({ length: 60 }, (_, i) => `u${i}`)];
    const w = world({ alice: 2, bob: 3, carol: 4 }, 60);
    const limits = { ...PACKED, hotMaxBytes: 1000, packSplitBytes: 100_000 };
    const a = device(w, 'wa', { limits });
    await a.sync();
    expect(await a.flush()).toBe('folded');

    expect((w.files.files.get(hotPath(FOLDER)) ?? new Uint8Array()).length).toBeLessThanOrEqual(1000);
    const hot = await decoded(w.files, hotPath(FOLDER));
    expect(shardsOf(hot)).toBeGreaterThan(0);
    // bob follows the 60: his graph is the largest of hop 1 and goes; alice's scopes stay whole.
    expect(hot.runs.some(({ author, group }) => author === 'bob' && group === GRAPH)).toBe(false);
    expect(
      hot.runs
        .filter(({ author }) => author === 'alice')
        .map(({ group }) => group)
        .sort(),
    ).toEqual([ACTIVITY, GRAPH]);
    expect(hot.members).toHaveLength(users.length);
    const b = device(w, 'wb', { limits });
    await b.load();
    expect(await servedAll(b.store, users)).toEqual(truthOf(w.network, users));
  });

  it('leaves to the packs the copies of older posts a move wrote below a member’s newer activity', async () => {
    const w = world({ alice: 0, bob: 0, carol: 0 }, 8);
    // Newer than every post of the world, which the clock places an hour back.
    const minute = (k: number) => postPath(k * 20 * 1000);
    for (let k = 120; k > 70; k -= 1) w.network.putJson('alice', minute(k), { text: `alice ${k}` });
    // A move copies bob's older posts at recent cursors: dated 90 days ago, history, so no file is fetched for them.
    const copies = Array.from({ length: 30 }, (_, k) => postPath(90 * DAY_MS + k * HOUR_MS));
    for (const path of copies) w.network.putJson('bob', path, { text: 'bob old' });
    for (let k = 70; k > 20; k -= 1) w.network.putJson('alice', minute(k), { text: `alice ${k}` });
    w.network.putJson('bob', minute(10), { text: 'bob new' });
    const a = device(w, 'wa', { limits: { ...PACKED, hotMaxBytes: 3000 } });
    await a.sync();
    expect(await a.flush()).toBe('folded');

    const hot = await decoded(w.files, hotPath(FOLDER));
    expect(shardsOf(hot)).toBeGreaterThan(0);
    const bobs = hot.runs.filter(({ author, group }) => author === 'bob' && group === ACTIVITY);
    const paths = bobs.flatMap(({ entries }) => entries.map(({ path }) => path));
    expect(paths).toContain(minute(10));
    expect(paths.filter((path) => copies.includes(path))).toEqual([]);
    // What hot leaves out lies below what it holds: its runs claim no range they lack a record of.
    expect(Math.min(...bobs.map(({ tail }) => Number(tail)))).toBeGreaterThanOrEqual(
      Math.max(...copies.map((path) => Number(w.network.liveOf('bob', [POSTS]).get(path)))),
    );
    const users = [...USERS, ...Array.from({ length: 8 }, (_, i) => `u${i}`)];
    const b = device(w, 'wb', { limits: PACKED });
    await b.load();
    expect(await servedAll(b.store, users)).toEqual(truthOf(w.network, users));
  });

  it('loads a pack another writer rewrote, even under an earlier time than its clock-fast version', async () => {
    const users = [...USERS, ...Array.from({ length: 8 }, (_, i) => `u${i}`)];
    const w = world({ alice: 2, bob: 3, carol: 4 }, 8);
    const fast = device(w, 'wf', { limits: PACKED });
    await fast.sync();
    w.clock.now += 3 * HOUR_MS;
    expect(await fast.flush()).toBe('folded');
    const reader = device(w, 'wr', { limits: PACKED });
    await reader.load();

    w.clock.now -= 3 * HOUR_MS;
    w.network.putJson('carol', postPath(HOUR_MS / 2), { text: 'carol new' });
    const right = device(w, 'wc', { limits: PACKED });
    await right.load();
    await right.sync();
    expect(await right.flush()).toBe('folded');
    reader.restart();
    await reader.load();

    expect(await servedAll(reader.store, users)).toEqual(truthOf(w.network, users));
  });

  it('runs a load beside a save one after the other, so neither writes back over the other and no generation repeats', async () => {
    const w = world();
    const a = device(w, 'wa');
    await a.sync();
    expect(await a.flush()).toBe('folded');
    // b's read of `hot` hangs until released, as a reload after a failed first load can while a save starts.
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const b = device(w, 'wb', {
      files: w.files.with({
        read: async (path) => {
          if (path === hotPath(FOLDER)) await released;
          return w.files.read(path);
        },
      }),
    });
    w.network.putJson('carol', postPath(10 * HOUR_MS), { text: 'only b read it' });
    await b.sync();

    const load = b.load();
    const save = b.flush(false);
    release();
    await Promise.all([load, save]);
    expect(await save).toBe('delta');
    const generationOf = async () => {
      const { part } = await decoded(w.files, deltaPath(FOLDER, 'wb'));
      return part.kind === 'delta' ? part.gen : -1;
    };
    expect(await generationOf()).toBe(1);

    w.network.putJson('carol', postPath(11 * HOUR_MS), { text: 'b read it too' });
    await b.sync();
    expect(await b.flush(false)).toBe('delta');
    expect(await generationOf()).toBe(2);
  });

  it('keeps a delta its writer rewrote while a fold read the one before, its follows waiting for a scope sync', async () => {
    const w = world();
    w.network.addUser('dave', 'hs1');
    const b = device(w, 'wb');
    await b.sync();
    expect(await b.flush(false)).toBe('delta');
    // Past the expiry, b's delta is one a fold deletes once folded.
    w.clock.now += 40 * DAY_MS;
    w.network.putJson('dave', postPath(-40 * DAY_MS + HOUR_MS), { text: 'dave' });
    // A follow b makes after a's scope sync: only b's delta holds dave.
    w.network.put('alice', `${FOLLOWS}dave`);
    let wrote = false;
    const files = w.files.with({
      lock: async (path, seconds) => {
        if (path === deltaPath(FOLDER, 'wb') && !wrote) {
          wrote = true;
          await b.sync();
          expect(await b.flush(false)).toBe('delta');
        }
        return w.files.lock(path, seconds);
      },
    });
    const a = device(w, 'wa', { files });
    await a.crawler.syncUsers(['alice', 'bob', 'carol']);
    await a.store.commit({
      scopeMembers: [
        {
          seed: 'alice',
          members: new Map([
            ['alice', 0],
            ['bob', 1],
            ['carol', 2],
          ]),
        },
      ],
    });
    w.clock.now += 1;
    expect(await a.flush()).toBe('folded');

    expect(wrote).toBe(true);
    expect((await decoded(w.files, deltaPath(FOLDER, 'wb'))).part).toMatchObject({ kind: 'delta', gen: 2 });
    // A new device takes the members of `hot`, the folding device's: dave, whom only b's delta names, waits for a sync.
    const c = device(w, 'wc');
    await c.load();
    expect(await c.store.readCoverage({ author: 'dave', homeserver: 'hs1', group: ACTIVITY })).toEqual([]);
    await c.sync();
    expect(await served(c.store, 'dave', 'hs1', ACTIVITY)).toEqual(w.network.liveOf('dave', [POSTS]));
  });

  it('takes another device’s member resolution only when its packet was signed later than the stored one', async () => {
    const w = world();
    w.network.addHomeserver('hs2');
    const a = device(w, 'wa');
    const b = device(w, 'wb');
    await a.sync();
    await a.flush();
    // carol moves; only device b sees the packet that says so.
    w.clock.now += 7 * HOUR_MS;
    w.network.addUser('carol', 'hs2');
    await b.sync();
    await b.flush();
    const b2 = await b.store.readUserHomeserver('carol');
    expect(b2?.homeserver).toBe('hs2');

    await a.load();
    expect(await a.store.readUserHomeserver('carol')).toEqual(b2);

    // A third device that holds the old packet only: its row, signed earlier, moves no one back.
    const c = device(w, 'wc');
    await c.store.commit({
      userHomeservers: [{ user: 'carol', value: { homeserver: 'hs1', signedAt: 1, resolvedAt: w.clock.now } }],
    });
    await c.sync();
    await c.flush(false);
    expect((await decoded(w.files, `${FOLDER}d/wc`)).members.find(({ user }) => user === 'carol')?.homeserver).toEqual({
      homeserver: 'hs1',
      signedAt: 1,
      resolvedAt: w.clock.now,
    });
    await b.load();
    expect(await b.store.readUserHomeserver('carol')).toEqual(b2);
  });

  it('writes no file its own parser cannot read: the save fails and the folder stays as it was', async () => {
    const w = world();
    const inner = createMemoryStore<Post>();
    // A row no file can carry, as a bug of a writer could leave: a fold never overwrites a file it cannot read, so a bad
    // `hot` would stop every fold of every device.
    const store: IndexStore<Post> = {
      ...inner,
      readUserHomeserver: async (user) => {
        const value = await inner.readUserHomeserver(user);
        return value === null || user !== 'carol' ? value : { ...value, signedAt: -1 };
      },
    };
    const a = device(w, 'wa', { store });
    await a.sync();

    await expect(a.flush()).rejects.toMatchObject({ code: 'malformed' });
    expect([...w.files.files.keys()]).toEqual([]);
  });

  it('takes when another device asked the resolvers as no later than now, so a clock running ahead holds no lookup back', async () => {
    const w = world();
    w.network.addHomeserver('hs2');
    const a = device(w, 'wa');
    await a.sync();
    const own = await a.store.readUserHomeserver('carol');
    // A device whose clock runs a year ahead resolved carol too, and saved.
    const ahead = device(w, 'wb');
    await ahead.sync();
    await ahead.store.commit({
      userHomeservers: [
        { user: 'carol', value: { ...(own ?? { homeserver: '', signedAt: 0 }), resolvedAt: NOW + 365 * DAY_MS } },
      ],
    });
    await ahead.flush(false);
    expect(
      (await decoded(w.files, `${FOLDER}d/wb`)).members.find(({ user }) => user === 'carol')?.homeserver,
    ).toMatchObject({
      resolvedAt: NOW + 365 * DAY_MS,
    });

    await a.load();
    expect(await a.store.readUserHomeserver('carol')).toEqual(own);
    const fresh = device(w, 'wc');
    await fresh.load();
    expect(await fresh.store.readUserHomeserver('carol')).toEqual({ ...own, resolvedAt: NOW });

    // carol moves: once the lookup is due, this device follows her.
    w.clock.now += 7 * HOUR_MS;
    w.network.addUser('carol', 'hs2');
    await a.sync();
    expect((await a.store.readUserHomeserver('carol'))?.homeserver).toBe('hs2');
  });

  it('round trips each homeserver’s mark and records still waiting for their file, a new device naming the log', async () => {
    const w = world({ alice: 1, bob: 2, carol: 1 });
    w.network.put('bob', `${TAGS}t1`, new TextEncoder().encode(JSON.stringify({ text: 'tag' })));
    const a = device(w, 'wa', { domain: taggedDomain });
    // A restore this device saw earlier.
    await a.store.commit({ deleteHomeservers: [{ homeserver: 'hs1', epoch: 'r5.a' }] });
    await a.sync();
    expect(await a.flush()).toBe('folded');

    const hot = await decoded(w.files, hotPath(FOLDER));
    expect(hot.homeservers).toMatchObject([{ homeserver: 'hs1', epoch: 'r5.a' }]);
    const tag = hot.runs.flatMap(({ entries }) => entries).find(({ path }) => path === `${TAGS}t1`);
    expect(tag).toMatchObject({ kind: 'record' });
    expect(tag?.kind === 'record' ? tag.data : null).toBeUndefined();

    const b = device(w, 'wb', { domain: taggedDomain });
    await b.load();
    const loaded = await b.store.readHomeserverState('hs1');
    expect(loaded.epoch).toMatch(/^c/);
    expect(loaded.highWater).toEqual((await a.store.readHomeserverState('hs1')).highWater);
    expect(await everything(b.store)).toEqual(await everything(a.store));
    // Rebuilt from the dated records it loaded.
    expect((await b.store.readHomeserverState('hs1')).clock.length).toBeGreaterThan(0);
    expect(await b.crawler.hydrate()).toMatchObject({ fetched: 1, remaining: 0 });
  });

  it('saves posts without their data when content is off, keeps a tag’s, and a new device fetches the posts', async () => {
    const w = world({ alice: 1, bob: 2, carol: 1 });
    w.network.put('bob', `${TAGS}t1`, new TextEncoder().encode(JSON.stringify({ text: 'tag' })));
    const a = device(w, 'wa', { domain: taggedDomain, content: false });
    await a.sync();
    await a.crawler.hydrate();
    expect(await a.flush()).toBe('folded');

    const entries = (await decoded(w.files, hotPath(FOLDER))).runs.flatMap((run) => run.entries);
    const posts = entries.filter(({ path }) => path.startsWith(POSTS));
    expect(posts).toHaveLength(4);
    for (const post of posts) {
      expect(post.kind === 'record' ? post.data : null, post.path).toBeUndefined();
      expect(post.kind === 'record' ? post.hash : null, post.path).toBeTruthy();
    }
    const tag = entries.find(({ path }) => path === `${TAGS}t1`);
    expect(tag?.kind === 'record' ? tag.data : null).toEqual({ text: 'tag' });

    const b = device(w, 'wb', { domain: taggedDomain });
    expect(await b.load()).toMatchObject({ refused: 0, pending: 0 });
    expect(await servedAll(b.store, USERS)).toEqual(truthOf(w.network, USERS));
    expect(await b.crawler.hydrate()).toMatchObject({ fetched: 4, remaining: 0 });
    // The device that wrote them kept its own data, so the new one ends up with the same store.
    expect(await everything(b.store)).toEqual(await everything(a.store));
  });

  it('saves everything with its data when content is unset', async () => {
    const w = world({ alice: 1, bob: 1, carol: 1 });
    const a = device(w, 'wa', { domain: taggedDomain });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const posts = (await decoded(w.files, hotPath(FOLDER))).runs
      .flatMap((run) => run.entries)
      .filter(({ path }) => path.startsWith(POSTS));
    expect(posts).toHaveLength(3);
    for (const post of posts) expect(post.kind === 'record' ? post.data : null, post.path).toBeDefined();
  });

  it('drops what a file holds of a homeserver another writer saw restored, and a fold purges it', async () => {
    const w = world();
    // An edit and a delete, so the rebuilt log is shorter than the one the files saw.
    w.network.putJson('carol', postPath(HOUR_MS), { text: 'edited' });
    w.network.del('bob', postPath(HOUR_MS));
    const a = device(w, 'wa', { limits: { deltaFoldBytes: 0 } });
    await a.sync();
    await a.flush();
    const c = device(w, 'wc');
    await c.load();
    w.network.putJson('carol', postPath(HOUR_MS / 2), { text: 'before the restore' });
    await c.sync();
    expect(await c.flush()).toBe('delta');

    w.network.restore('hs1');
    await a.sync();
    const { epoch } = await a.store.readHomeserverState('hs1');
    expect(epoch).toMatch(/^r/);
    expect(await a.flush()).toBe('folded');

    const hot = await decoded(w.files, hotPath(FOLDER));
    expect(hot.homeservers).toMatchObject([{ homeserver: 'hs1', epoch }]);
    const head = w.network.headOf('hs1');
    expect(hot.runs.every((run) => run.head <= head)).toBe(true);
    c.restart();
    await c.load();
    // Its own mark failed: it dropped the homeserver under a new name of its own, never the one of the files.
    const renamed = (await c.store.readHomeserverState('hs1')).epoch;
    expect(renamed).toMatch(/^r/);
    expect(renamed).not.toBe(epoch);
    await expectTruthful(c.store, w.network, 'the stale device');
    const fresh = device(w, 'wf');
    await fresh.load();
    await expectTruthful(fresh.store, w.network, 'a new device');
    expect(await servedAll(fresh.store, USERS)).toEqual(truthOf(w.network, USERS));
  });

  it('shares the files a fill fetched after the last save as runs of their one event, and no other device fetches them', async () => {
    const w = world();
    w.network.put('bob', `${TAGS}t1`, new TextEncoder().encode(JSON.stringify({ text: 'tag' })));
    const a = device(w, 'wa', { domain: taggedDomain });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    expect(await a.crawler.hydrate()).toMatchObject({ fetched: 1 });

    expect(await a.flush(false)).toBe('delta');
    const delta = await decoded(w.files, deltaPath(FOLDER, 'wa'));
    const tag = w.network.liveOf('bob', [TAGS]).get(`${TAGS}t1`) ?? BigInt(-1);
    expect(delta.runs.map(({ author, tail, head, entries }) => [author, tail, head, entries.length])).toEqual([
      ['bob', tag - BigInt(1), tag, 1],
    ]);
    expect(await a.flush(false)).toBe('unchanged');

    const b = device(w, 'wb', { domain: taggedDomain });
    await b.load();
    const scope = { author: 'bob', homeserver: 'hs1', group: ACTIVITY };
    const loaded = (await b.store.readScope(scope)).entries.get(`${TAGS}t1`);
    expect(loaded?.kind === 'record' ? loaded.data : null).toEqual({ text: 'tag' });
    expect(await b.crawler.hydrate()).toMatchObject({ fetched: 0, remaining: 0 });
  });

  it('shares history a backfill read below the head, which another device then loads', async () => {
    const { w, recent, scope } = await backfilledFolder();
    const b = device(w, 'wb');
    await b.load();
    expect(await b.store.readCoverage(scope)).toEqual(await recent.store.readCoverage(scope));
    expect(await served(b.store, 'bob', 'hs1', ACTIVITY)).toEqual(w.network.liveOf('bob', [POSTS]));
  });

  it('never takes a fill that lands while a fold reads for shared, wherever it lands', async () => {
    for (let at = 1; ; at += 1) {
      const w = world();
      w.network.put('bob', `${TAGS}t1`, new TextEncoder().encode(JSON.stringify({ text: 'tag' })));
      const inner = createMemoryStore<Post>();
      let calls = 0;
      let armed = false;
      let fired = false;
      const tag = `${TAGS}t1`;
      const scope = { author: 'bob', homeserver: 'hs1', group: ACTIVITY };
      /** What a fill running beside the fold commits, at the `at`-th store read of the fold. */
      const read =
        <A extends unknown[], R>(call: (...args: A) => Promise<R>) =>
        async (...args: A): Promise<R> => {
          if (armed && ++calls === at) {
            fired = true;
            const entry = (await inner.readScope(scope)).entries.get(tag);
            if (entry !== undefined) {
              await inner.commit({ recordData: [{ scope, path: tag, cursor: entry.cursor, data: { text: 'tag' } }] });
            }
          }
          return call(...args);
        };
      const store: IndexStore<Post> = {
        ...inner,
        exportScopes: read(inner.exportScopes),
        readHomeserverState: read(inner.readHomeserverState),
        readScopeMembers: read(inner.readScopeMembers),
        readUserHomeserver: read(inner.readUserHomeserver),
        readUserHomeservers: read(inner.readUserHomeservers),
      };
      const a = device(w, 'wa', { store, domain: taggedDomain, limits: { deltaFoldBytes: 0 } });
      await a.sync();
      expect(await a.flush()).toBe('folded');
      w.network.putJson('carol', postPath(HOUR_MS / 2), { text: 'carol new' });
      await a.sync();
      armed = true;
      expect(await a.flush()).toBe('folded');
      armed = false;
      if (!fired) break;
      await a.flush(false);

      const b = device(w, 'wb', { domain: taggedDomain });
      await b.load();
      const loaded = (await b.store.readScope(scope)).entries.get(tag);
      expect(loaded?.kind === 'record' ? loaded.data : null, `fill at read ${at}`).toEqual({ text: 'tag' });
    }
  });

  it('writes its delta when a fold fails on any request, whichever it is', async () => {
    const failing: Array<[string, (request: { op: string; path: string }) => boolean]> = [
      ['the lock on hot', ({ op, path }) => op === 'lock' && path.endsWith('/hot')],
      ['the read of hot', ({ op, path }) => op === 'read' && path.endsWith('/hot')],
      ['the listing', ({ op }) => op === 'list'],
      ['the write of hot', ({ op, path }) => op === 'write' && path.endsWith('/hot')],
    ];
    for (const [what, fails] of failing) {
      const w = world();
      const a = device(w, 'wa', { limits: { deltaFoldBytes: 0 } });
      await a.sync();
      expect(await a.flush()).toBe('folded');
      w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'bob new' });
      await a.sync();
      w.files.fault = (request) => {
        if (fails(request)) throw new Error('503');
      };

      expect(await a.flush(), what).toBe('delta');
      w.files.fault = null;
      const b = device(w, 'wb');
      await b.load();
      expect(await servedAll(b.store, USERS), what).toEqual(truthOf(w.network, USERS));
    }
  });

  it('never pairs runs read before a restore with the epoch after it, wherever the restore lands in a save', async () => {
    for (const mayFold of [false, true]) {
      for (let at = 1; ; at += 1) {
        const w = world();
        w.network.putJson('carol', postPath(HOUR_MS), { text: 'edited' });
        w.network.del('bob', postPath(HOUR_MS));
        const inner = createMemoryStore<Post>();
        let calls = 0;
        let armed = false;
        let fired = false;
        /** What a concurrent operation's restore check commits, at the `at`-th store read of the save. */
        const read =
          <A extends unknown[], R>(call: (...args: A) => Promise<R>) =>
          async (...args: A): Promise<R> => {
            if (armed && ++calls === at) {
              fired = true;
              const { epoch } = await inner.readHomeserverState('hs1');
              await inner.commit({
                readAt: [{ homeserver: 'hs1', epoch }],
                deleteHomeservers: [{ homeserver: 'hs1', epoch: restoreEpoch(epoch, w.clock.now) }],
              });
            }
            return call(...args);
          };
        const store: IndexStore<Post> = {
          ...inner,
          exportScopes: read(inner.exportScopes),
          readCoverage: read(inner.readCoverage),
          readHomeserverState: read(inner.readHomeserverState),
          readScopeMembers: read(inner.readScopeMembers),
          readUserHomeserver: read(inner.readUserHomeserver),
          readUserHomeservers: read(inner.readUserHomeservers),
        };
        const a = device(w, 'wa', { store, limits: { deltaFoldBytes: mayFold ? 0 : 48 * 1024 } });
        await a.sync();
        expect(await a.flush()).toBe('folded');
        w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'bob new' });
        w.network.putJson('carol', postPath(HOUR_MS / 3), { text: 'carol new' });
        await a.sync();
        w.network.restore('hs1');
        armed = true;
        await a.flush(mayFold);
        armed = false;
        if (!fired) break;

        // A device loading what the save wrote, then syncing: a run kept under its old log's mark is caught.
        const b = device(w, 'wb');
        await b.load();
        await b.sync();
        await expectTruthful(b.store, w.network, `${mayFold ? 'fold' : 'delta'}, restore at read ${at}`);
      }
    }
  });

  it('keeps apart runs of two restores another writer and this one each saw first', async () => {
    const w = world();
    const a = device(w, 'wa');
    await a.sync();
    w.network.putJson('carol', postPath(HOUR_MS), { text: 'edited' });
    w.network.del('bob', postPath(HOUR_MS));
    w.network.restore('hs1');
    w.clock.now += HOUR_MS;
    await a.sync();
    // Started after that restore, without the folder: it never saw it.
    const b = device(w, 'wb');
    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'bob new' });
    w.network.putJson('carol', postPath(HOUR_MS / 3), { text: 'carol new' });
    await b.sync();
    await a.sync();
    expect(await a.flush(false)).toBe('delta');

    w.network.del('carol', postPath(HOUR_MS / 3));
    w.network.restore('hs1');
    w.clock.now += HOUR_MS;
    await b.sync();
    expect((await b.store.readHomeserverState('hs1')).epoch).toMatch(/^r/);
    await b.load();

    // Each writer saw one restore; their runs come from different logs and never merge.
    await expectTruthful(b.store, w.network, 'after loading the other restore');
    expect(await servedAll(b.store, USERS)).toEqual(truthOf(w.network, USERS));
  });

  it('keeps its own name of a log another device read first, keeping what it read and reading nothing again', async () => {
    const w = world();
    const a = device(w, 'wa');
    await a.sync();
    expect(await a.flush()).toBe('folded');
    w.clock.now += HOUR_MS;
    await rewriteMarkPath(w);
    const b = device(w, 'wb');
    await b.sync();
    const own = (await b.store.readHomeserverState('hs1')).epoch;
    const before = await everything(b.store);
    const reads = readsOf(w.network);

    await b.load();

    expect((await b.store.readHomeserverState('hs1')).epoch).toBe(own);
    expect(await everything(b.store)).toEqual(before);
    // Two checks: the event of each mark, this store's and the file's.
    expect(reads.count).toBe(2);
    expect(await servedAll(b.store, USERS)).toEqual(truthOf(w.network, USERS));
  });

  it('takes in the files of two devices that named a log apart, each store keeping its own name', async () => {
    const w = world();
    const a = device(w, 'wa', { limits: { deltaFoldBytes: 1024 * 1024 } });
    const b = device(w, 'wb', { limits: { deltaFoldBytes: 1024 * 1024 } });
    await a.sync();
    w.clock.now += HOUR_MS;
    await b.sync();
    w.network.putJson('bob', postPath(10 * HOUR_MS), { text: 'only a read it' });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    w.network.putJson('carol', postPath(11 * HOUR_MS), { text: 'only b read it' });
    await b.sync();
    expect(await b.flush(false)).toBe('delta');
    const nameOf = async (store: IndexStore<Post>) => (await store.readHomeserverState('hs1')).epoch;
    const [first, second] = [await nameOf(a.store), await nameOf(b.store)];
    expect(first).not.toBe(second);

    // A new device meets both names in one load: each mark holds, so neither file loses its runs.
    const c = device(w, 'wc');
    await c.load();
    const named = await nameOf(c.store);
    expect([first, second]).not.toContain(named);
    expect(await servedAll(c.store, USERS)).toEqual(truthOf(w.network, USERS));

    await b.load();
    expect(await nameOf(b.store)).toBe(second);
    expect(await device(w, 'wb', { store: b.store, limits: { deltaFoldBytes: 0 } }).flush()).toBe('folded');
    const hot = await decoded(w.files, hotPath(FOLDER));
    expect(hot.homeservers).toMatchObject([{ homeserver: 'hs1', epoch: second }]);
    // A load checks each mark it did not read itself, whatever name a file gives: the new device the one of the delta
    // and the one of `hot` it took, a the two and its own.
    w.network.putJson('bob', postPath(12 * HOUR_MS), { text: 'after the fold' });
    await b.sync();
    expect(await b.flush(false)).toBe('delta');
    const fresh = device(w, 'wf');
    const reads = readsOf(w.network);
    await fresh.load();
    await a.load();
    expect(reads.count).toBe(5);
    expect(await servedAll(fresh.store, USERS)).toEqual(truthOf(w.network, USERS));
    expect(await servedAll(a.store, USERS)).toEqual(truthOf(w.network, USERS));
  });

  it('never takes in a file read before a restore once the restored log regrew past its mark', async () => {
    const w = world();
    const a = device(w, 'wa');
    // Edits before the restore: the old log runs past what a rebuild numbers.
    for (let e = 0; e < 10; e += 1) w.network.putJson('carol', postPath(4 * HOUR_MS), { text: `carol 4 edit ${e}` });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const old = (await a.store.readHomeserverState('hs1')).highWater;

    // The rebuilt log restarts from 1; carol deletes the post and writes until the log passes the old mark.
    w.network.restore('hs1');
    w.clock.now += DAY_MS;
    w.network.del('carol', postPath(4 * HOUR_MS));
    for (let k = 20; w.network.headOf('hs1') <= (old?.cursor ?? CURSOR_ZERO); k += 1) {
      w.network.putJson('carol', postPath(k * HOUR_MS), { text: `after the restore ${k}` });
    }
    const b = device(w, 'wb');
    await b.sync();
    const own = await b.store.readHomeserverState('hs1');

    await b.load();

    expect(await b.store.readHomeserverState('hs1')).toMatchObject({
      epoch: own.epoch,
      highWater: own.highWater,
    });
    expect((await served(b.store, 'carol', 'hs1', ACTIVITY)).has(postPath(4 * HOUR_MS))).toBe(false);
    expect(await servedAll(b.store, USERS)).toEqual(truthOf(w.network, USERS));
  });

  it('keeps a file read up to the point a restore went back to, and leaves out one read past it', async () => {
    const w = world();
    const a = device(w, 'wa', { limits: { deltaFoldBytes: 1024 * 1024 } });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const backup = w.network.headOf('hs1');
    // b reads on past the backup and writes its delta; then the homeserver goes back to the backup.
    w.network.putJson('carol', postPath(10 * HOUR_MS), { text: 'lost in the restore' });
    const b = device(w, 'wb');
    await b.load();
    await b.sync();
    expect(await b.flush(false)).toBe('delta');
    w.network.rollback('hs1', backup);
    for (let k = 20; w.network.headOf('hs1') <= backup + BigInt(3); k += 1) {
      w.network.putJson('bob', postPath(k * HOUR_MS), { text: `after the restore ${k}` });
    }

    // A device that never read the homeserver takes `hot`, then checks the delta's mark, which the new log lacks.
    const c = device(w, 'wc');
    await c.load();
    expect((await served(c.store, 'carol', 'hs1', ACTIVITY)).has(postPath(10 * HOUR_MS))).toBe(false);
    await c.sync();
    expect((await c.store.readHomeserverState('hs1')).epoch).toMatch(/^c/);
    expect(await servedAll(c.store, USERS)).toEqual(truthOf(w.network, USERS));
    await expectTruthful(c.store, w.network, 'a new device');
  });

  it('applies files a first read overtook, planning again, and counts as loaded only files whose runs went in', async () => {
    const w = world();
    const a = device(w, 'wa');
    await a.sync();
    expect(await a.flush()).toBe('folded');
    // A new device: the crawl's first read of hs1 names its log between the load's plan and its commit.
    const inner = createMemoryStore<Post>();
    let fired = false;
    const store: IndexStore<Post> = {
      ...inner,
      readScopeMembers: async (seed) => {
        if (!fired) {
          fired = true;
          await inner.commit({
            readAt: [{ homeserver: 'hs1', epoch: '' }],
            homeserverStates: [{ homeserver: 'hs1', patch: { epoch: 'c99.zz' } }],
          });
        }
        return inner.readScopeMembers(seed);
      },
    };
    const b = device(w, 'wb', { store });

    const outcome = await b.load();

    expect(fired).toBe(true);
    expect(await servedAll(inner, USERS)).toEqual(truthOf(w.network, USERS));
    expect(outcome).toMatchObject({ applied: 1, refused: 0, pending: 0 });
    expect((await inner.readHomeserverState('hs1')).epoch).toBe('c99.zz');
  });

  it('keeps out the runs of files whose check could not be made, fetches none again, and folds over them', async () => {
    const w = world(undefined, 30);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const packs = (await w.files.list('')).filter((path) => path.includes('/p/'));
    expect(packs.length).toBeGreaterThan(0);
    // b read hs1 itself, past the files' mark, so their marks need a check, which the homeserver cannot answer at first.
    await rewriteMarkPath(w);
    let down = true;
    const b = device(w, 'wb', {
      limits: PACKED,
      verifyMark: async (homeserver, mark) => {
        if (down) throw new HomeserverUnreachableError(homeserver);
        return b.crawler.verifyMark(homeserver, mark);
      },
    });
    await b.sync();

    const first = await b.load();
    expect(first).toMatchObject({ applied: 0, refused: 1 + packs.length, pending: 0 });
    const from = w.files.requests.length;
    expect(await b.load()).toMatchObject({ pending: 0 });
    expect(requestsSince(w.files, from).filter((request) => request.startsWith('read p/'))).toHaveLength(0);
    expect(await servedAll(b.store, USERS)).toEqual(truthOf(w.network, USERS));
    // A fold waits for no check either: it writes what this store read.
    expect(await b.flush()).toBe('folded');
    down = false;
    const reader = device(w, 'wr', { limits: PACKED });
    await reader.load();
    await expectTruthful(reader.store, w.network, 'after a fold over files left unchecked');
  });

  it('applies no pack on a check made before a restore the crawl found meanwhile, and serves nothing it removed', async () => {
    const w = world(undefined, 30);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const backup = w.network.headOf('hs1');
    // carol writes past the backup and a folds again, so carol's pack carries the post with a mark past the backup.
    const lost = postPath(10 * HOUR_MS);
    w.network.putJson('carol', lost, { text: 'lost in the restore' });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    // b read hs1 itself past the files' marks and loads `hot`; its packs come later.
    w.network.putJson('bob', postPath(11 * HOUR_MS), { text: 'bob after' });
    const b = device(w, 'wb', { limits: PACKED });
    await b.sync();
    await b.loadFirst();

    // hs1 goes back to the backup and regrows past the old cursors; b's next sync finds the restore first.
    w.network.rollback('hs1', backup);
    for (let k = 20; w.network.headOf('hs1') <= backup + BigInt(40); k += 1) {
      w.network.putJson('bob', postPath(k * HOUR_MS), { text: `after the restore ${k}` });
    }
    await b.sync();
    await b.loadPacks();
    expect((await served(b.store, 'carol', 'hs1', ACTIVITY)).has(lost)).toBe(false);
    await b.sync();

    expect((await served(b.store, 'carol', 'hs1', ACTIVITY)).has(lost)).toBe(false);
    expect(await servedAll(b.store, USERS)).toEqual(truthOf(w.network, USERS));
    await expectTruthful(b.store, w.network, 'after the packs');
  });

  it('never counts what a load applied as shared under the log of a restore found right after its commit', async () => {
    const w = world();
    const a = device(w, 'wa');
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const inner = createMemoryStore<Post>();
    let restoreNext = false;
    const store: IndexStore<Post> = {
      ...inner,
      commit: async (batch) => {
        const committed = await inner.commit(batch);
        if (restoreNext && (batch.applyRuns ?? []).length > 0) {
          restoreNext = false;
          const { epoch } = await inner.readHomeserverState('hs1');
          await inner.commit({ deleteHomeservers: [{ homeserver: 'hs1', epoch: restoreEpoch(epoch, NOW) }] });
        }
        return committed;
      },
    };
    const b = device(w, 'wb', { store });
    restoreNext = true;
    await b.loadFirst();
    await b.sync();

    expect(await b.flush(false)).toBe('delta');
    // The files hold those runs under the old log only: the delta carries every scope whole.
    const delta = await decoded(w.files, deltaPath(FOLDER, 'wb'));
    for (const scope of await inner.listScopes()) {
      const runs = delta.runs.filter((run) => scopeId(run) === scopeId(scope));
      expect(mergeRuns(runs).coverage, scopeId(scope)).toEqual(await inner.readCoverage(scope));
    }
  });

  it('checks each mark once per load, and none whose event the store holds', async () => {
    const w = world(undefined, 30);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    // A second fold rewrites carol's pack and `hot` under a later mark; the other packs keep the first.
    w.network.putJson('carol', postPath(10 * HOUR_MS), { text: 'carol 10' });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const asked: string[] = [];
    const b = device(w, 'wb', {
      limits: PACKED,
      verifyMark: async (homeserver, mark) => {
        asked.push(`${mark.author} ${mark.cursor}`);
        return b.crawler.verifyMark(homeserver, mark);
      },
    });
    await b.sync();
    // Two devices read on past b and each write a delta, whose marks b holds no event of.
    for (const [writer, user, hour] of [
      ['wc', 'bob', 12],
      ['wd', 'alice', 13],
    ] as const) {
      w.network.putJson(user, postPath(hour * HOUR_MS), { text: `${user} ${hour}` });
      const other = device(w, writer, { limits: { ...PACKED, deltaFoldBytes: 1024 * 1024 } });
      await other.sync();
      expect(await other.flush(false)).toBe('delta');
    }
    const packs = (await w.files.list('')).filter((path) => path.includes('/p/'));
    const own = (await b.store.readHomeserverState('hs1')).highWater;

    const outcome = await b.load();

    expect(outcome).toMatchObject({ applied: 3 + packs.length, refused: 0, pending: 0 });
    // The marks of `hot` and of every pack are events b read: only the deltas' marks and b's own are asked, once.
    expect(asked.sort()).toEqual([`${own?.author} ${own?.cursor}`, ...(await deltaMarks(w))].sort());
    expect(await servedAll(b.store, USERS)).toEqual(truthOf(w.network, USERS));
  });

  it('keeps out files whose check comes back empty, keeping the store, and waits for nothing', async () => {
    const w = world(undefined, 30);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const packs = (await w.files.list('')).filter((path) => path.includes('/p/'));
    await rewriteMarkPath(w);
    // A cut body or a database error ends the stream like its end: an answer with no event.
    let empty = true;
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => w.network.resolveHomeserver(user),
      readEvents: async (request) => (empty && request.limit === 1 ? [] : w.network.readEvents(request)),
      getPublic: (request) => w.network.getPublic(request),
      indexFiles: w.files,
    };
    const checks = createCrawler<Post>({
      transport,
      store: createMemoryStore<Post>(),
      domain: savedDomain,
      now: () => NOW,
    });
    const b = device(w, 'wb', {
      limits: PACKED,
      verifyMark: (homeserver, mark) => checks.verifyMark(homeserver, mark),
    });
    await b.sync();
    const state = await b.store.readHomeserverState('hs1');
    const before = await everything(b.store);

    expect(await b.load()).toMatchObject({ applied: 0, refused: 1 + packs.length, pending: 0 });
    expect(await b.store.readHomeserverState('hs1')).toEqual(state);
    expect(await everything(b.store)).toEqual(before);
    empty = false;
    expect(await servedAll(b.store, USERS)).toEqual(truthOf(w.network, USERS));
  });

  it('refuses a file whose mark lies at the stream start without asking, and never fetches it again as pending', async () => {
    const w = world();
    const a = device(w, 'wa');
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const hot = await decoded(w.files, hotPath(FOLDER));
    const [row] = hot.homeservers;
    if (row.highWater === null) throw new Error('hot carries no mark');
    const atStart = { ...row.highWater, cursor: CURSOR_ZERO };
    w.files.files.set(
      hotPath(FOLDER),
      await encodeIndexFile({ ...hot, homeservers: [{ ...row, highWater: atStart }] }),
    );
    for (const read of [false, true]) {
      const b = device(w, read ? 'wb' : 'wc');
      if (read) await b.sync();
      const before = await everything(b.store);
      const checks = readsOf(w.network);

      expect(await b.load()).toMatchObject({ applied: 0, refused: 1, pending: 0 });
      expect(checks.count).toBe(0);
      expect(await everything(b.store)).toEqual(before);
    }
  });

  it('seals every file under its own path, and a device without the key neither reads nor overwrites it', async () => {
    const w = world();
    const key = new Uint8Array(32).fill(7);
    const a = device(w, 'wa', { sealer: createIndexSealer(key) });
    await a.sync();
    await a.flush();
    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'bob new' });
    await a.sync();
    await a.flush();
    const sealedHot = (await w.files.read(hotPath(FOLDER))) ?? new Uint8Array();
    await expect(decodeIndexFile(sealedHot)).rejects.toMatchObject({ code: 'malformed' });

    const b = device(w, 'wb', { sealer: createIndexSealer(key) });
    expect(await b.load()).toMatchObject({ applied: 2, refused: 0 });
    expect(await everything(b.store)).toEqual(await everything(a.store));

    const plain = device(w, 'wp', { limits: { deltaFoldBytes: 0 } });
    expect(await plain.load()).toMatchObject({ applied: 0, refused: 2 });
    await plain.sync();
    expect(await plain.flush()).toBe('delta');
    expect(await w.files.read(hotPath(FOLDER))).toEqual(sealedHot);

    const other = device(w, 'wo', { sealer: createIndexSealer(new Uint8Array(32).fill(8)) });
    expect(await other.load()).toMatchObject({ applied: 0, refused: 3 });

    // A file moved to another path, and a corrupted one, do not open.
    await w.files.write(deltaPath(FOLDER, 'moved'), sealedHot);
    const delta = (await w.files.read(deltaPath(FOLDER, 'wa'))) ?? new Uint8Array();
    delta[delta.length - 1] ^= 1;
    await w.files.write(deltaPath(FOLDER, 'wa'), delta);
    const c = device(w, 'wc', { sealer: createIndexSealer(key) });
    expect(await c.load()).toMatchObject({ applied: 1, refused: 3 });
  });

  it('counts what a fold trimmed to the budget as shared: a flush with nothing new neither folds nor writes', async () => {
    const w = world({ alice: 5, bob: 10, carol: 60 }, 8);
    const a = device(w, 'wa', { budget: 1, limits: { ...PACKED, deltaMaxBytes: 0 } });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const from = w.files.requests.length;

    expect(await a.flush()).toBe('unchanged');
    expect(requestsSince(w.files, from)).toEqual([]);

    // A new device still crawls what the packs left out.
    const c = device(w, 'wc');
    await c.load();
    await c.sync();
    expect(await servedAll(c.store, USERS)).toEqual(truthOf(w.network, USERS));
  });

  it('counts what a pack trimmed to the budget as shared, and marks folded no delta whose run it lost', async () => {
    const w = world({ alice: 5, bob: 10, carol: 60 }, 8);
    const limits = { ...PACKED, deltaMaxBytes: 0 };
    const b = device(w, 'wb', { limits });
    await b.sync();
    expect(await b.flush(false)).toBe('delta');
    const a = device(w, 'wa', { budget: 2000, limits });
    await a.sync();

    expect(await a.flush()).toBe('folded');

    const carol = { author: 'carol', homeserver: 'hs1', group: ACTIVITY };
    const hot = await decoded(w.files, hotPath(FOLDER));
    if (hot.part.kind !== 'hot') throw new Error('expected hot');
    const pack = await decoded(w.files, packPath(FOLDER, hot.part.shards, bucketOf('carol', hot.part.shards)));
    const packed = pack.runs.filter((run) => scopeId(run) === scopeId(carol));
    const sent = (await decoded(w.files, deltaPath(FOLDER, 'wb'))).runs.filter(
      (run) => scopeId(run) === scopeId(carol),
    );
    expect(packed[0].tail).toBeGreaterThan(sent[0].tail);
    expect(hot.part.folded).toEqual([]);
    const base = JSON.parse((await a.store.readMeta?.(stateKey('alice'))) ?? '{}').base[scopeId(carol)];
    const coverage = (await a.store.exportScopes([carol], { runs: false })).coverage.get(scopeId(carol)) ?? [];
    expect(base.ranges).toEqual(coverage.map(({ tail, head }) => [tail.toString(), head.toString()]));
    expect(coverage[0].tail).toBeLessThan(packed[0].tail);
  });

  it('trims a pack whose share falls below zero as one of no share: its graphs whole and nothing else', async () => {
    const w = world({ alice: 5, bob: 10, carol: 60 }, 8);
    const a = device(w, 'wa', { budget: 1, limits: { ...PACKED, deltaMaxBytes: 0 } });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    // The second fold's share is the budget less the `hot` the first one wrote: below zero.
    w.network.putJson('carol', postPath(HOUR_MS / 2), { text: 'carol new' });
    await a.sync();
    expect(await a.flush()).toBe('folded');

    const hot = await decoded(w.files, hotPath(FOLDER));
    if (hot.part.kind !== 'hot') throw new Error('expected hot');
    const { shards, packs } = hot.part;
    expect(shards).toBeGreaterThan(0);
    const files = await Promise.all(packs.map(({ bucket }) => decoded(w.files, packPath(FOLDER, shards, bucket))));
    const packed = files.flatMap(({ runs }) => runs);
    const entriesOf = (runs: readonly Run<Post>[], group: string) =>
      runs
        .filter((run) => run.group === group)
        .flatMap((run) => run.entries.map(({ path, cursor }) => `${scopeId(run)} ${path} ${cursor}`))
        .sort();
    const stored = (await everything(a.store)).runs.flat();
    expect(entriesOf(packed, GRAPH)).toEqual(entriesOf(stored, GRAPH));
    expect(entriesOf(packed, ACTIVITY)).toEqual([]);
  });

  it('deletes at the next fold the packs of a layout `hot` does not name, as a fold that lost its lock leaves', async () => {
    const w = world({ alice: 5, bob: 10, carol: 60 }, 8);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const first = await decoded(w.files, hotPath(FOLDER));
    if (first.part.kind !== 'hot') throw new Error('expected hot');
    const orphan = packPath(FOLDER, first.part.shards * 4, 1);
    const copied = packPath(FOLDER, first.part.shards, first.part.packs[0].bucket);
    await w.files.write(orphan, (await w.files.read(copied)) ?? new Uint8Array());

    w.network.putJson('carol', postPath(HOUR_MS / 2), { text: 'carol new' });
    await a.sync();
    expect(await a.flush()).toBe('folded');

    const hot = await decoded(w.files, hotPath(FOLDER));
    if (hot.part.kind !== 'hot') throw new Error('expected hot');
    const { shards, packs } = hot.part;
    const named = packs.map(({ bucket }) => packPath(FOLDER, shards, bucket)).sort();
    expect(await w.files.list(`${FOLDER}p/`)).toEqual(named);
  });

  it('deletes the packs no layout names before a fold writes, so a fold the full storage refuses leaves none', async () => {
    const w = world({ alice: 5, bob: 10, carol: 60 }, 8);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const first = await decoded(w.files, hotPath(FOLDER));
    if (first.part.kind !== 'hot') throw new Error('expected hot');
    // What a reshard cut short by a full storage leaves: packs of a layout `hot` never came to name.
    const orphan = packPath(FOLDER, first.part.shards * 4, 1);
    const copied = packPath(FOLDER, first.part.shards, first.part.packs[0].bucket);
    await w.files.write(orphan, (await w.files.read(copied)) ?? new Uint8Array());
    w.files.fault = ({ op }) => {
      if (op === 'write') throw new StorageFullError('hs1');
    };

    w.network.putJson('carol', postPath(HOUR_MS / 2), { text: 'carol new' });
    await a.sync();
    await expect(a.flush()).rejects.toBeInstanceOf(StorageFullError);

    w.files.fault = null;
    expect(w.files.files.has(orphan)).toBe(false);
    expect(w.files.files.has(copied)).toBe(true);
  });

  it('deletes the packs a fold wrote for a layout `hot` never came to name when the full storage refuses it', async () => {
    const w = world({ alice: 5, bob: 10, carol: 60 }, 8);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    w.files.fault = ({ op, path }) => {
      if (op === 'write' && path === hotPath(FOLDER)) throw new StorageFullError('hs1');
    };

    await a.flush().catch(() => undefined);

    w.files.fault = null;
    expect(w.files.requests.some(({ op, path }) => op === 'write' && path.startsWith(`${FOLDER}p/`))).toBe(true);
    expect(await w.files.list(`${FOLDER}p/`)).toEqual([]);
  });

  it('trims a fold to the budget, never the graph', async () => {
    const w = world({ alice: 5, bob: 10, carol: 60 });
    const budget = 2000;
    const a = device(w, 'wa', { budget, limits: { deltaMaxBytes: 0 } });
    await a.sync();
    await a.flush();

    const bytes = (await w.files.read(hotPath(FOLDER))) ?? new Uint8Array();
    const hot = await decodeIndexFile(bytes, revivePost);
    expect(bytes.length).toBeLessThanOrEqual(budget);
    const graph = (await everything(a.store)).runs.flat().filter(({ group }) => group === GRAPH);
    expect(hot.runs.filter(({ group }) => group === GRAPH)).toEqual(graph);
  });
});

/**
 * One device through the runtime, with a transport that counts what it asks and a gate that can hold stream reads;
 * `files` replaces calls of its folder.
 */
function runtimeDevice(
  w: World,
  options: Partial<RuntimeOptions> = {},
  store: IndexStore<Post> = createMemoryStore<Post>(),
  files: Partial<IndexFiles> = {},
  onSavedLeaves?: (leaves: readonly SavedLeaf[]) => void,
) {
  const time = fakeTime(NOW);
  w.files.now = () => time.clock.now;
  const counts = { lookups: 0, bodies: 0, writes: 0, reads: [] as ReadEventsRequest[] };
  const gate = { held: false, open: (): void => undefined };
  let opened: Promise<void> = Promise.resolve();
  const hold = () => {
    gate.held = true;
    opened = new Promise<void>((resolve) => {
      gate.open = () => {
        gate.held = false;
        resolve();
      };
    });
  };
  const transport: IndexerTransport = {
    resolveHomeserver: (user) => {
      counts.lookups += 1;
      return w.network.resolveHomeserver(user);
    },
    readEvents: async (request) => {
      counts.reads.push(request);
      if (gate.held) await opened;
      return w.network.readEvents(request);
    },
    getPublic: (request) => {
      counts.bodies += 1;
      return w.network.getPublic(request);
    },
    indexFiles: w.files.with({
      write: (path, bytes, lock) => {
        counts.writes += 1;
        return w.files.write(path, bytes, lock);
      },
      ...files,
    }),
  };
  const runtime = createIndexerRuntime({
    transport,
    store,
    domain: savedDomain,
    now: () => time.clock.now,
    schedule: time.schedule,
    options: { savedIndex: true, ...options },
    onSavedLeaves,
  });
  const synced = () => until(() => runtime.status().lastSyncAt !== null && runtime.status().state === 'idle', 'a sync');
  return { store, counts, runtime, hold, gate, synced, time };
}

const LOAD_WAIT_MS = DEFAULT_RUNTIME_OPTIONS.loadWaitMs;

/**
 * Calls of the folder whose `hot` read by a load waits for `release`, then reads it, or fails with the error given. A
 * fold reads it under its lock, unheld.
 */
function heldHot(w: World) {
  const held = { reads: 0 };
  let release: (failure?: Error) => void = () => undefined;
  const gate = new Promise<void>((resolve, reject) => {
    release = (failure) => (failure === undefined ? resolve() : reject(failure));
  });
  const files: Partial<IndexFiles> = {
    read: async (path) => {
      if (!path.endsWith('/hot') || w.files.locked(path)) return w.files.read(path);
      held.reads += 1;
      await gate;
      return w.files.read(path);
    },
  };
  return { held, files, release: (failure?: Error) => release(failure) };
}

/** What every user's scopes hold live on the network, as `servedAll` reads a store. */
function liveAll(w: World) {
  const out: Record<string, Array<[string, Cursor]>> = {};
  for (const user of USERS) {
    for (const group of [GRAPH, ACTIVITY]) out[`${user} ${group}`] = [...w.network.liveOf(user, PATHS[group])];
  }
  return out;
}

/** Every distinct saved index error the runtime reports, in order. */
function savedErrorsOf(runtime: IndexerRuntime): Error[] {
  const errors: Error[] = [];
  runtime.onStatus(({ savedIndex }) => {
    const error = savedIndex?.error ?? null;
    if (error !== null && errors[errors.length - 1] !== error) errors.push(error);
  });
  return errors;
}

/** A device that synced and saved its first fold. */
async function savedDevice(w: World, options: Partial<RuntimeOptions> = {}) {
  const a = runtimeDevice(w, options);
  a.runtime.start('alice');
  await a.synced();
  await until(() => a.counts.writes === 1, 'the first save');
  // Ended, its lock let go: a `hot` the save still holds is no file another device reads as saved.
  await until(() => a.runtime.status().savedIndex?.lastSavedAt != null, 'the first save to end');
  return a;
}

const headOf = async (store: IndexStore<Post>, scope: ScopeKey): Promise<Cursor | null> => {
  const coverage = await store.readCoverage(scope);
  return coverage.length === 0 ? null : coverage[coverage.length - 1].head;
};

/** A delta of `writer` holding nothing, written at `writtenAt`. */
const emptyDelta = (writer: string, seed: string, writtenAt: number) =>
  encodeIndexFile({
    part: { kind: 'delta', gen: 1, base: 0 },
    writer,
    writtenAt,
    seed,
    hops: 2,
    windowDays: 30,
    members: [],
    homeservers: [],
    runs: [],
  });

describe('saved index in the runtime', () => {
  it('deletes the folder under the lock on hot, hot last, and a later save writes it whole again', async () => {
    const w = world({ alice: 2, bob: 3, carol: 4 }, 8);
    const a = runtimeDevice(w, { saveMinIntervalMs: 0 });
    a.runtime.start('alice');
    await a.synced();
    await until(() => [...w.files.files.keys()].some((path) => path.endsWith('/hot')), 'a save');
    a.runtime.stop();
    const folder = await folderOf(savedDomain.groups.map(({ id }) => id));
    const written = [...w.files.files.keys()].filter((path) => path.startsWith(folder));
    const from = w.files.requests.length;
    const { gen } = parseState((await a.store.readMeta?.(stateKey('alice'))) ?? null);

    expect(await deleteSavedIndex({ files: w.files, store: a.store, domain: savedDomain, seed: 'alice' })).toBe(
      written.length,
    );

    expect([...w.files.files.keys()].filter((path) => path.startsWith(folder))).toEqual([]);
    const calls = w.files.requests.slice(from).map(({ op, path }) => `${op} ${path.slice(folder.length)}`);
    expect(calls[0]).toBe('lock hot');
    expect(calls.slice(-2)).toEqual(['delete hot', 'unlock hot']);
    const state = parseState((await a.store.readMeta?.(stateKey('alice'))) ?? null);
    expect(state).toMatchObject({ base: {}, sent: {}, packs: {} });
    expect(state.gen).toBe(gen);

    // The next save after a change writes everything the store holds, its base forgotten.
    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'bob later' });
    const b = runtimeDevice(w, { saveMinIntervalMs: 0 }, a.store);
    b.runtime.start('alice');
    await b.synced();
    await until(() => w.files.files.has(hotPath(folder)), 'a fold that writes hot again');
    b.runtime.stop();
  });

  it('deletes nothing while another device folds', async () => {
    const w = world();
    const a = runtimeDevice(w, { saveMinIntervalMs: 0 });
    a.runtime.start('alice');
    await a.synced();
    await until(() => [...w.files.files.keys()].some((path) => path.endsWith('/hot')), 'a save');
    a.runtime.stop();
    const folder = await folderOf(savedDomain.groups.map(({ id }) => id));
    const before = [...w.files.files.keys()];
    await w.files.lock(hotPath(folder), 30);

    await expect(
      deleteSavedIndex({ files: w.files, store: a.store, domain: savedDomain, seed: 'alice' }),
    ).rejects.toThrow(IndexFileLockedError);
    expect([...w.files.files.keys()]).toEqual(before);
  });

  it('counts a pack load among the work a step down waits for', async () => {
    const w = world({ alice: 2, bob: 3, carol: 4 }, 8);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    let open: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const files = w.files.with({
      read: async (path) => {
        if (path.includes('/p/')) await gate;
        return w.files.read(path);
      },
    });
    const store = createMemoryStore<Post>();
    const crawler = createCrawler<Post>({ transport: w.network, store, domain: savedDomain, now: () => w.clock.now });
    const driver = createSavedIndexDriver({
      store,
      domain: savedDomain,
      crawler,
      indexFiles: files,
      now: () => w.clock.now,
      schedule: timerSchedule,
      hops: 2,
      windowDays: 30,
      options: { savedIndex: true, saveMinIntervalMs: 0, savedBudgetBytes: DEFAULT_RUNTIME_OPTIONS.savedBudgetBytes },
      announce: () => undefined,
      heard: () => Promise.resolve(),
      log: () => undefined,
      onFiles: () => undefined,
      onSaved: () => undefined,
    });
    driver.reset(new AbortController(), 'alice');
    await driver.load();

    // `hot` landed and the packs are on their way: the state they write is not handed to another tab before they end.
    let ended = false;
    void driver.busy()?.then(() => {
      ended = true;
    });
    await until(() => true);
    expect(driver.busy()).not.toBeNull();
    expect(ended).toBe(false);
    open();
    await until(() => ended, 'the packs');
    expect(driver.busy()).toBeNull();
  });

  it('starts a second device warm from the folder', async () => {
    const w = world();
    const a = runtimeDevice(w);
    a.runtime.start('alice');
    await a.synced();
    await until(() => a.counts.writes === 1, 'the first save');

    const b = runtimeDevice(w);
    b.hold();
    b.runtime.start('alice');
    await until(() => b.counts.reads.length > 0, 'the first stream read');

    // Loaded before any stream answered: the follows, and the posts with their data.
    expect(await served(b.store, 'alice', 'hs1', GRAPH)).toEqual(await served(a.store, 'alice', 'hs1', GRAPH));
    expect(await served(b.store, 'carol', 'hs1', ACTIVITY)).toEqual(await served(a.store, 'carol', 'hs1', ACTIVITY));
    expect(await b.store.readScopeMembers('alice')).toEqual(await a.store.readScopeMembers('alice'));

    b.gate.open();
    await b.synced();
    expect(await everything(b.store)).toEqual(await everything(a.store));
    expect(b.counts.lookups).toBe(0);
    expect(b.counts.bodies).toBe(0);
    for (const read of b.counts.reads.filter((read) => !read.reverse && !isMarkCheck(read))) {
      const group = read.paths.includes(FOLLOWS) ? GRAPH : ACTIVITY;
      for (const { user, cursor } of read.users) {
        expect(cursor, `${user} ${group}`).toBe(await headOf(a.store, { author: user, homeserver: 'hs1', group }));
      }
    }
    expect(b.runtime.status().savedIndex).toMatchObject({ appliedFiles: 1, refusedFiles: 0, error: null });
  });

  it('reports the change of the files it starts from at once, with no debounce period to wait for', async () => {
    const w = world();
    await savedDevice(w);

    const b = runtimeDevice(w);
    b.hold();
    const changes: StoreChange[] = [];
    b.runtime.onChange((change) => changes.push(change));
    b.runtime.start('alice');
    await until(() => b.runtime.status().savedIndex?.appliedFiles === 1, 'the load');

    expect(changes).toHaveLength(1);
    expect(changes[0].seeds).toEqual(['alice']);
    b.gate.open();
    await b.synced();
  });

  it('shows the first screen from `hot` before the listing of the deltas answers, then applies the deltas', async () => {
    const w = world();
    const a = device(w, 'wa');
    await a.sync();
    expect(await a.flush()).toBe('folded');
    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'new' });
    await a.sync();
    expect(await a.flush()).toBe('delta');
    let answer: () => void = () => undefined;
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    let lists = 0;
    const b = runtimeDevice(w, {}, createMemoryStore<Post>(), {
      list: async (path) => {
        lists += 1;
        await answered;
        return w.files.list(path);
      },
    });
    b.hold();
    const changes: StoreChange[] = [];
    b.runtime.onChange((change) => changes.push(change));
    b.runtime.start('alice');
    await until(() => changes.length > 0, 'the first screen');

    // `hot` alone, reported with no debounce period and before the listing it was asked beside answers.
    expect(lists).toBe(1);
    expect(b.time.clock.now).toBe(NOW);
    expect(changes[0].seeds).toEqual(['alice']);
    expect(await b.store.readScopeMembers('alice')).toEqual(await a.store.readScopeMembers('alice'));
    expect(await served(b.store, 'carol', 'hs1', ACTIVITY)).toEqual(await served(a.store, 'carol', 'hs1', ACTIVITY));
    expect(await served(b.store, 'bob', 'hs1', ACTIVITY)).not.toEqual(await served(a.store, 'bob', 'hs1', ACTIVITY));
    // The first sync waits for `hot` only.
    await until(() => b.counts.reads.length > 0, 'the first sync');
    expect(b.runtime.status().savedIndex).toMatchObject({ appliedFiles: 1, pendingFiles: 0 });

    answer();
    b.gate.open();
    await until(() => b.runtime.status().savedIndex?.appliedFiles === 2, 'the delta');
    await b.synced();
    expect(await servedAll(b.store, USERS)).toEqual(truthOf(w.network, USERS));
    await expectTruthful(b.store, w.network, 'loaded');
  });

  it.each([
    ['the deltas', false],
    ['the packs', true],
  ] as const)(
    'syncs at once when %s drop a homeserver found restored after the first sync began',
    async (_stage, packed) => {
      const users = [...USERS, ...Array.from({ length: 8 }, (_, i) => `u${i}`)];
      const w = world({ alice: 2, bob: 3, carol: 4 }, 8);
      // An edit and a delete, so the rebuilt log is shorter than the one the first sync read.
      w.network.putJson('carol', postPath(HOUR_MS), { text: 'edited' });
      w.network.del('bob', postPath(HOUR_MS));
      const a = device(w, 'wa', packed ? { limits: PACKED } : {});
      await a.sync();
      expect(await a.flush()).toBe('folded');
      let answer: () => void = () => undefined;
      const answered = new Promise<void>((resolve) => {
        answer = resolve;
      });
      const b = runtimeDevice(w, {}, createMemoryStore<Post>(), {
        list: async (path) => {
          if (!packed) await answered;
          return w.files.list(path);
        },
        read: async (path) => {
          if (packed && path.includes('/p/')) await answered;
          return w.files.read(path);
        },
      });
      b.runtime.start('alice');
      // The members whose runs wait in a pack hold the first sync until it lands: it is under way then.
      if (packed) await until(() => b.counts.reads.length > 0, 'the first sync');
      else await b.synced();

      // A file whose mark is past the first sync's, then a restore: its check asks for the store's own mark, refuted.
      w.network.putJson('carol', postPath(HOUR_MS / 2), { text: 'new' });
      await a.sync();
      expect(await a.flush()).toBe(packed ? 'folded' : 'delta');
      w.network.restore('hs1');
      const reads = b.counts.reads.length;
      answer();
      await until(() => (b.runtime.status().savedIndex?.refusedFiles ?? 0) > 0, 'the drop');

      // The next sync reads the homeserver again from where the drop left it, with no interval passed.
      const synced = () => b.counts.reads.slice(reads).some((read) => !isMarkCheck(read));
      await until(() => synced() && b.runtime.status().state === 'idle', 'the sync after the drop');
      expect(await servedAll(b.store, users)).toEqual(truthOf(w.network, users));
      expect(b.time.clock.now).toBe(NOW);
      expect((await b.store.readHomeserverState('hs1')).epoch).toMatch(/^r/);
      await expectTruthful(b.store, w.network, 'synced after the drop');
    },
  );

  it('asks again for an index file answered 429 once the gate opens its route, and starts from it', async () => {
    const w = world();
    const a = await savedDevice(w);
    let refused = 0;
    w.files.fault = ({ op, path }) => {
      if (op === 'read' && path.endsWith('/hot') && refused < 1) {
        refused += 1;
        throw new RateLimitedError('hs1');
      }
    };

    const b = runtimeDevice(w);
    const errors = savedErrorsOf(b.runtime);
    b.runtime.start('alice');
    await until(async () => {
      await b.time.advance(250);
      return b.runtime.status().savedIndex?.appliedFiles === 1;
    }, 'the load');
    expect(refused).toBe(1);
    expect(errors).toEqual([]);
    expect(b.runtime.status().savedIndex).toMatchObject({ pendingFiles: 0, error: null });
    // It landed while the crawls still waited for it, so the first sync started from the files.
    await until(() => b.runtime.status().lastSyncAt !== null, 'the first sync');
    expect(b.runtime.status().lastSyncAt).toBeLessThan(NOW + LOAD_WAIT_MS);
    expect(await servedAll(b.store, USERS)).toEqual(await servedAll(a.store, USERS));
    w.files.fault = null;
  });

  it('applies the files that arrived when one read fails, and reads that one again at the next load', async () => {
    const w = world();
    const a = device(w, 'wa', { limits: { deltaFoldBytes: 1024 * 1024 } });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const writers = ['wc', 'wd'].map((writer) => device(w, writer, { limits: { deltaFoldBytes: 1024 * 1024 } }));
    for (const [i, writer] of writers.entries()) {
      w.network.putJson('carol', postPath((10 + i) * HOUR_MS), { text: `read by ${i}` });
      await writer.load();
      await writer.sync();
      expect(await writer.flush(false)).toBe('delta');
    }
    w.files.fault = ({ op, path }) => {
      if (op === 'read' && path === deltaPath(FOLDER, 'wc')) throw new HomeserverUnreachableError('hs1');
    };

    const b = device(w, 'wb');
    expect(await b.load()).toMatchObject({ applied: 2, pending: 1 });
    w.files.fault = null;
    // The files applied already are the same: only the one that failed is read in.
    expect(await b.load()).toMatchObject({ applied: 1, pending: 0 });
    expect(await servedAll(b.store, USERS)).toEqual(truthOf(w.network, USERS));
  });

  it('waits for a hanging `hot` no longer than `loadWaitMs`, syncs beside it and tries it once', async () => {
    const w = world();
    const a = await savedDevice(w);
    const { held, files } = heldHot(w);

    const b = runtimeDevice(w, {}, createMemoryStore<Post>(), files);
    b.runtime.start('alice');
    await b.time.advance(LOAD_WAIT_MS - 1);
    expect(held.reads).toBe(1);
    expect(b.counts.reads).toHaveLength(0);

    await b.time.advance(1);
    await until(() => b.runtime.status().lastSyncAt !== null, 'the first sync');
    expect(b.runtime.status().lastSyncAt).toBe(NOW + LOAD_WAIT_MS);
    expect(await servedAll(b.store, USERS)).toEqual(await servedAll(a.store, USERS));
    // A load the crawls no longer wait for runs beside them, as the packs do: nothing says it syncs.
    expect(b.runtime.status()).toMatchObject({ state: 'idle', savedIndex: { appliedFiles: 0, error: null } });

    // Past its deadline the read fails, never tried again before the next scope sync reads the folder anew; the save
    // that waited for it runs.
    expect(b.counts.writes).toBe(0);
    const timeout = INDEX_FILE_TIMEOUT_MS;
    await b.time.advance(timeout - LOAD_WAIT_MS + 2000);
    await until(() => b.counts.writes === 1, 'the save');
    expect(held.reads).toBe(1);
    await b.time.advance(SYNC_INTERVAL_MS);
    expect(held.reads).toBe(2);
  });

  it('waits past `loadWaitMs` for a `hot` whose read answered in time, until it is applied', async () => {
    const w = world();
    const a = await savedDevice(w);
    const memory = createMemoryStore<Post>();
    const applying = { held: 0, release: (): void => undefined };
    const released = new Promise<void>((resolve) => {
      applying.release = resolve;
    });
    const store: IndexStore<Post> = {
      ...memory,
      async commit(batch) {
        if (applying.held === 0 && (batch.applyRuns?.length ?? 0) > 0) {
          applying.held += 1;
          await released;
        }
        return memory.commit(batch);
      },
    };

    const b = runtimeDevice(w, {}, store);
    b.runtime.start('alice');
    await until(() => applying.held === 1, "hot's apply");
    // Its bytes are here: what is left is this device's own work, which reading the network beside it only slows
    await b.time.advance(2 * LOAD_WAIT_MS);
    expect(b.counts.reads).toHaveLength(0);

    applying.release();
    await b.synced();
    expect(b.runtime.status().savedIndex?.appliedFiles).toBeGreaterThan(0);
    expect(await servedAll(b.store, USERS)).toEqual(await servedAll(a.store, USERS));
  });

  it('says a saved copy loads while `hot` is read and applied, and a first read only once none was found', async () => {
    const w = world();
    await savedDevice(w);
    const { files, release } = heldHot(w);
    const b = runtimeDevice(w, {}, createMemoryStore<Post>(), files);
    b.runtime.start('alice');
    await until(() => b.runtime.status().savedIndex?.loading === true, 'the load');
    expect(isFirstRead(b.runtime.status())).toBe(false);

    release();
    await until(() => b.runtime.status().savedIndex?.loading === false, 'the load to end');
    expect(isFirstRead(b.runtime.status())).toBe(false);
    expect(b.runtime.status().asOf).not.toBeNull();

    // Without a saved copy, the same device reads its network the first time
    const c = runtimeDevice(world(), {}, createMemoryStore<Post>());
    c.runtime.start('alice');
    await until(() => c.runtime.status().savedIndex?.loading === false, 'the load to find nothing');
    expect(isFirstRead(c.runtime.status())).toBe(c.runtime.status().firstSyncPending);
  });

  it('applies the deltas and the packs once the listeners took in what `hot` changed', async () => {
    const w = world({ alice: 2, bob: 3, carol: 4 }, 8);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    expect(shardsOf(await decoded(w.files, hotPath(FOLDER)))).toBeGreaterThan(0);
    const packReads: string[] = [];
    const files: Partial<IndexFiles> = {
      read: (path) => {
        if (path.includes('/p/')) packReads.push(path);
        return w.files.read(path);
      },
    };

    const b = runtimeDevice(w, {}, createMemoryStore<Post>(), files);
    let takeIn!: () => void;
    const takenIn = new Promise<void>((resolve) => {
      takeIn = resolve;
    });
    const heard: StoreChange[] = [];
    // A view built from `hot` reads the store: a pack's commit would hold its reads behind it.
    b.runtime.onChange((change) => {
      heard.push(change);
      return takenIn;
    });
    b.runtime.start('alice');
    await until(() => heard.length > 0, "hot's change");
    await b.time.advance(LOAD_WAIT_MS);
    expect(packReads).toEqual([]);

    takeIn();
    await until(() => packReads.length > 0, 'the packs');
    await b.synced();
    expect(await servedAll(b.store, USERS)).toEqual(await servedAll(a.store, USERS));
  });

  it('drops the load of an account it switched away from: it is aborted, and writes nothing of the next one', async () => {
    const w = world();
    await savedDevice(w);
    const { held, files, release } = heldHot(w);
    const store = createMemoryStore<Post>();
    const b = runtimeDevice(w, {}, store, files);
    b.runtime.start('alice');
    await until(() => held.reads === 1, "alice's load");

    // Another account signs in while alice's `hot` hangs: its own folder holds another seed's files.
    b.runtime.start('bob');
    await until(() => held.reads === 2, "bob's load");
    release();
    await until(() => b.runtime.status().savedIndex?.refusedFiles === 1, "bob's load");
    await b.time.advance(LOAD_WAIT_MS);
    await until(() => b.runtime.status().lastSyncAt !== null && b.runtime.status().state === 'idle', "bob's sync");

    // Alice's load applied nothing and reported nothing: bob's scope never reaches alice.
    expect(await store.listScopes()).not.toContainEqual(expect.objectContaining({ author: 'alice' }));
    expect(b.runtime.status().savedIndex).toMatchObject({
      appliedFiles: 0,
      refusedFiles: 1,
      pendingFiles: 0,
      error: null,
    });
    expect(b.runtime.status().seed).toBe('bob');
  });

  it('waits for no load read again after the first sync: a request runs while it hangs', async () => {
    const w = world();
    await savedDevice(w);
    let reads = 0;
    const files: Partial<IndexFiles> = {
      read: async (path) => {
        if (!path.endsWith('/hot') || w.files.locked(path)) return w.files.read(path);
        reads += 1;
        if (reads === 1) throw new HomeserverUnreachableError('hs1');
        return new Promise<Uint8Array | null>(() => undefined);
      },
    };

    const b = runtimeDevice(w, {}, createMemoryStore<Post>(), files);
    b.runtime.start('alice');
    await until(() => b.runtime.status().lastSyncAt !== null && reads === 2, 'the load read again');
    let settled = false;
    void b.runtime.refresh(['carol']).then(() => {
      settled = true;
    });
    // No time passes: a request that waited for the load would never run.
    await until(() => settled, 'the request');
    expect(b.time.clock.now).toBe(NOW);
  });

  it('starts the first sync at once when `hot` fails', async () => {
    const w = world();
    await savedDevice(w);
    let reads = 0;
    w.files.fault = ({ op, path }) => {
      // A fold reads it under its lock.
      if (op !== 'read' || !path.endsWith('/hot') || w.files.locked(path)) return;
      reads += 1;
      throw new HomeserverUnreachableError('hs1');
    };

    const b = runtimeDevice(w);
    const errors = savedErrorsOf(b.runtime);
    b.runtime.start('alice');
    await until(() => b.runtime.status().lastSyncAt !== null, 'the first sync');

    // Read once at start, never again before the sync, then once more after it, and left for later each time.
    expect(b.runtime.status().lastSyncAt).toBe(NOW);
    expect(reads).toBe(2);
    expect(errors).toEqual([]);
    expect(b.runtime.status().savedIndex).toMatchObject({ appliedFiles: 0, pendingFiles: 1 });
    expect(await servedAll(b.store, USERS)).toEqual(liveAll(w));
    w.files.fault = null;
  });

  it('merges a load landing after the first sync of a device that read the log before, losing nothing', async () => {
    const w = world();
    const a = await savedDevice(w, { saveMinIntervalMs: 0 });
    const earlier = runtimeDevice(w);
    earlier.runtime.start('alice');
    await earlier.synced();
    earlier.runtime.stop();
    const { epoch } = await earlier.store.readHomeserverState('hs1');
    // The files hold bob's new post; a crawl reads its deletion and carol's new post after.
    w.network.putJson('bob', postPath(10 * HOUR_MS), { text: 'saved' });
    await a.runtime.refresh();
    await until(() => a.counts.writes === 2, 'the second save');
    w.network.del('bob', postPath(10 * HOUR_MS));
    w.network.putJson('carol', postPath(10 * HOUR_MS), { text: 'crawled' });
    const deltasBefore = [...w.files.files.keys()].filter((path) => path.startsWith(`${FOLDER}d/`));

    const { files, release } = heldHot(w);
    const b = runtimeDevice(w, {}, earlier.store, files);
    b.runtime.start('alice');
    await b.time.advance(LOAD_WAIT_MS);
    await until(() => b.runtime.status().lastSyncAt !== null, 'the first sync');
    expect(await servedAll(b.store, USERS)).toEqual(liveAll(w));
    const bodies = b.counts.bodies;
    expect(bodies).toBeGreaterThan(0);

    release();
    await until(() => b.runtime.status().savedIndex?.appliedFiles === 2 && b.runtime.status().state === 'idle', 'load');
    expect(await servedAll(b.store, USERS)).toEqual(liveAll(w));
    expect((await b.store.readHomeserverState('hs1')).epoch).toBe(epoch);
    expect(b.counts.bodies).toBe(bodies);

    // Its save, which waited for the load, carries what the crawl brought and the files lack.
    await until(() => b.counts.writes === 1, 'the save');
    const mine = [...w.files.files.keys()].filter(
      (path) => path.startsWith(`${FOLDER}d/`) && !deltasBefore.includes(path),
    );
    expect(mine).toHaveLength(1);
    const delta = await decoded(w.files, mine[0]);
    const entriesOf = (author: string) =>
      delta.runs.filter((run) => run.author === author).flatMap((run) => run.entries);
    expect(entriesOf('carol').some(({ path, kind }) => kind === 'record' && path === postPath(10 * HOUR_MS))).toBe(
      true,
    );
    expect(entriesOf('bob').some(({ path, kind }) => kind === 'tombstone' && path === postPath(10 * HOUR_MS))).toBe(
      true,
    );

    // A new device serves `hot` before any stream read answers, and the deltas once their marks are checked.
    const c = runtimeDevice(w);
    c.hold();
    c.runtime.start('alice');
    await until(() => c.counts.reads.length > 0, 'the first stream read');
    expect(await served(c.store, 'alice', 'hs1', GRAPH)).toEqual(w.network.liveOf('alice', [FOLLOWS]));
    // Its crawl reads beside the checks of the marks, none of it answered yet.
    expect(c.counts.reads.some(isMarkCheck)).toBe(true);
    c.gate.open();
    await until(() => c.runtime.status().savedIndex?.appliedFiles === 3, 'the deltas');
    expect(await servedAll(c.store, USERS)).toEqual(liveAll(w));
  });

  it('keeps what a new device crawled when the load lands after its crawl named the log, reading nothing again', async () => {
    const w = world();
    const a = await savedDevice(w);
    const theirs = (await a.store.readHomeserverState('hs1')).epoch;
    a.runtime.stop();
    const newest = postPath(10 * HOUR_MS);
    w.network.putJson('carol', newest, { text: 'only the crawl read it' });
    const { files, release } = heldHot(w);
    const inner = createMemoryStore<Post>();
    const carolsNewest = async () =>
      (await served(inner, 'carol', 'hs1', ACTIVITY)).has(newest) ? 'served' : 'missing';
    // What each commit leaves served, from the release on.
    const seen: string[] = [];
    let watching = false;
    const store: IndexStore<Post> = {
      ...inner,
      commit: async (batch) => {
        const committed = await inner.commit(batch);
        if (watching) seen.push(await carolsNewest());
        return committed;
      },
    };
    const b = runtimeDevice(w, {}, store, files);
    b.runtime.start('alice');
    await b.time.advance(LOAD_WAIT_MS);
    await until(() => b.runtime.status().lastSyncAt !== null, 'the first sync');
    const own = (await b.store.readHomeserverState('hs1')).epoch;
    expect(own).not.toBe(theirs);
    expect(await carolsNewest()).toBe('served');
    watching = true;
    const reads = b.counts.reads.length;
    const bodies = b.counts.bodies;

    release();
    await until(() => b.runtime.status().savedIndex?.appliedFiles === 1 && b.runtime.status().state === 'idle', 'load');
    expect(seen.length).toBeGreaterThan(0);
    expect(seen).not.toContain('missing');
    expect((await b.store.readHomeserverState('hs1')).epoch).toBe(own);
    expect(b.counts.bodies).toBe(bodies);
    // The files held nothing the crawl had not read: the load changed no scope, so it starts no sync, and its only
    // reads are the checks of the marks.
    expect(b.counts.reads.slice(reads).every(isMarkCheck)).toBe(true);
    await b.runtime.refresh();
    expect(await servedAll(b.store, USERS)).toEqual(liveAll(w));
  });

  it('drops a late file read before a restore, keeping everything the crawl read', async () => {
    const w = world();
    w.network.putJson('carol', postPath(HOUR_MS), { text: 'edited' });
    w.network.del('bob', postPath(HOUR_MS));
    const a = await savedDevice(w);
    const { epoch } = await a.store.readHomeserverState('hs1');
    w.network.restore('hs1');
    const { files, release } = heldHot(w);

    const b = runtimeDevice(w, {}, createMemoryStore<Post>(), files);
    b.runtime.start('alice');
    await b.time.advance(LOAD_WAIT_MS);
    await until(() => b.runtime.status().lastSyncAt === NOW + LOAD_WAIT_MS, 'the first sync');
    expect(await servedAll(b.store, USERS)).toEqual(liveAll(w));
    const own = (await b.store.readHomeserverState('hs1')).epoch;
    expect(own).not.toBe(epoch);
    const before = await everything(b.store);

    release();
    // The restored log lacks the file's mark: it was read before the restore, and none of it is loaded.
    await until(() => b.runtime.status().savedIndex?.refusedFiles === 1 && b.runtime.status().state === 'idle', 'load');
    expect(b.runtime.status().savedIndex).toMatchObject({ appliedFiles: 0, pendingFiles: 0 });
    expect((await b.store.readHomeserverState('hs1')).epoch).toBe(own);
    expect(await everything(b.store)).toEqual(before);
    expect(await servedAll(b.store, USERS)).toEqual(liveAll(w));
  });

  it('never erases data the device already has', async () => {
    const w = world();
    const b = runtimeDevice(w);
    b.runtime.start('alice');
    await b.synced();
    b.runtime.stop();
    const a = runtimeDevice(w);
    a.runtime.start('alice');
    await a.synced();
    await until(() => a.counts.writes > 0, 'the save');
    const before = await everything(b.store);

    const again = runtimeDevice(w, {}, b.store);
    again.runtime.start('alice');
    await again.synced();

    expect(again.runtime.status().savedIndex?.appliedFiles).toBeGreaterThan(0);
    expect(await everything(b.store)).toEqual(before);
    expect(again.counts.bodies).toBe(0);
  });

  it('reads the folder again after the next scope sync when it could not be read at start', async () => {
    const w = world();
    const a = runtimeDevice(w);
    a.runtime.start('alice');
    await a.synced();
    await until(() => a.counts.writes === 1, 'the first save');
    // Like an account's private storage before its session is restored.
    w.files.fault = ({ op }) => {
      if (op === 'list' || op === 'read') throw new Error('no session yet');
    };

    const b = runtimeDevice(w);
    b.runtime.start('alice');
    await b.synced();
    expect(b.runtime.status().savedIndex).toMatchObject({ appliedFiles: 0, error: { message: 'no session yet' } });

    w.files.fault = null;
    await b.runtime.refresh();
    await until(() => b.runtime.status().savedIndex?.appliedFiles === 1, 'the second load');
    expect(b.runtime.status().savedIndex?.error).toBeNull();
  });

  it('keeps out a file whose check could not be made, and reads the folder no more after each sync for it', async () => {
    const w = world();
    await savedDevice(w);
    // A device that read hs1 itself, past the file's mark and its event, so a load checks it.
    const mark = await rewriteMarkPath(w);
    const earlier = runtimeDevice(w);
    earlier.runtime.start('alice');
    await earlier.synced();
    // Its save ends before its stop, which aborts every call of the folder.
    await until(() => earlier.counts.writes === 1, 'its save');
    earlier.runtime.stop();
    let failing = true;
    const read = w.network.readEvents.bind(w.network);
    w.network.readEvents = async (request) => {
      const [first] = request.users;
      const ofMark = first?.user === mark.author && first.cursor === mark.cursor - BigInt(1);
      if (failing && request.limit === 1 && ofMark) throw new Error('the check of the mark failed');
      return read(request);
    };

    const b = runtimeDevice(w, {}, earlier.store);
    b.runtime.start('alice');
    await b.synced();
    await until(() => b.runtime.status().savedIndex?.appliedFiles === 1, 'the deltas, beside the sync');
    // Its own delta, of the mark it holds, needs no check; `hot`'s runs stay out.
    expect(b.runtime.status().savedIndex).toMatchObject({ appliedFiles: 1, refusedFiles: 1, pendingFiles: 0 });

    const from = w.files.requests.length;
    await b.runtime.refresh();
    await settle();
    expect(requestsSince(w.files, from).filter((request) => request === 'read hot')).toEqual([]);
    failing = false;
  });

  it('ignores a file of another seed, a corrupt one and one of an unknown version', async () => {
    const w = world();
    await w.files.write(deltaPath(FOLDER, 'other'), await emptyDelta('other', 'dave', NOW));
    await w.files.write(deltaPath(FOLDER, 'broken'), new Uint8Array([1, 2, 3]));
    await w.files.write(deltaPath(FOLDER, 'future'), new Uint8Array(gzipSync('[7,"future"]')));
    const a = runtimeDevice(w);

    a.runtime.start('alice');
    await a.synced();
    await until(() => a.runtime.status().savedIndex?.refusedFiles === 3, 'the deltas, beside the sync');

    expect(a.runtime.status()).toMatchObject({
      lastError: null,
      savedIndex: { appliedFiles: 0, refusedFiles: 3, error: null },
    });
    expect(await served(a.store, 'alice', 'hs1', GRAPH)).toEqual(w.network.liveOf('alice', [FOLLOWS]));
  });

  it('deletes another writer’s delta it folded once not written for the expiry time, and keeps a fresh one', async () => {
    const w = world();
    await w.files.write(deltaPath(FOLDER, 'old'), await emptyDelta('old', 'alice', NOW - 31 * DAY_MS));
    await w.files.write(deltaPath(FOLDER, 'fresh'), await emptyDelta('fresh', 'alice', NOW - DAY_MS));
    const a = runtimeDevice(w);

    a.runtime.start('alice');
    await a.synced();
    await until(() => w.files.files.has(hotPath(FOLDER)) && !w.files.locked(hotPath(FOLDER)), 'the fold');

    expect([...w.files.files.keys()].sort()).toEqual([deltaPath(FOLDER, 'fresh'), hotPath(FOLDER)]);
    expect((await decoded(w.files, hotPath(FOLDER))).part).toMatchObject({
      folded: [
        { writer: 'fresh', gen: 1 },
        { writer: 'old', gen: 1 },
      ],
    });
  });

  it('leaves the history a fold’s take-in stored without its file to a backfill, no fill pending for it', async () => {
    const w = world({ alice: 2, bob: 3, carol: 4 }, 0, ['carol']);
    const a = await savedDevice(w, { saveMinIntervalMs: 0 });
    w.network.putJson('alice', postPath(HOUR_MS / 2), { text: 'alice new' });
    await a.time.advance(SYNC_INTERVAL_MS);
    await until(() => a.counts.writes === 2 && a.runtime.status().state === 'idle', 'the delta');
    expect(a.runtime.status().bodiesPending).toBe(false);

    // b backfills carol's post from before the window, whose file it could not get, and saves before any fill.
    const b = device(w, 'wb');
    await b.sync();
    const getPublic = w.network.getPublic.bind(w.network);
    w.network.getPublic = async () => null;
    await b.crawler.backfill('carol', ACTIVITY, 1);
    expect(await b.flush(false)).toBe('delta');
    const old = postPath(90 * DAY_MS);
    let pendingAtFetch: boolean | null = null;
    w.network.getPublic = async (request) => {
      if (request.author === 'carol' && request.path === old) pendingAtFetch = a.runtime.status().bodiesPending;
      return getPublic(request);
    };

    // A day on, a's save after its sync folds, taking in b's delta.
    a.runtime.pause();
    a.time.clock.now += DAY_MS;
    w.network.putJson('alice', postPath(HOUR_MS / 3), { text: 'alice newer' });
    a.runtime.resume();
    const foldedB = async () => {
      const { part } = await decoded(w.files, hotPath(FOLDER));
      return part.kind === 'hot' && part.folded.some(({ writer }) => writer === 'wb');
    };
    await until(async () => (await foldedB()) && a.runtime.status().state === 'idle', 'the fold');

    // A post older than the window is history: no fill asks for its file, only a backfill.
    const waiting = async () =>
      (await a.store.readUnfilled()).items.flatMap(({ record }) =>
        savedDomain.needsBody(record.path) === null ? [] : [record.path],
      );
    expect(pendingAtFetch).toBe(null);
    expect(await waiting()).toEqual([old]);
    expect(a.runtime.status().bodiesPending).toBe(false);
    await a.runtime.backfill('carol', ACTIVITY, 1, { force: true });
    expect(pendingAtFetch).toBe(false);
    expect(await waiting()).toEqual([]);
    a.runtime.stop();
  });

  it('writes its delta on pause only when something changed, holding only the change', async () => {
    const w = world();
    const a = runtimeDevice(w);
    a.runtime.start('alice');
    await a.synced();
    await until(() => a.counts.writes === 1, 'the first save');

    a.runtime.pause();
    a.runtime.resume();
    w.network.putJson('carol', postPath(HOUR_MS / 2), { text: 'new' });
    await a.runtime.refresh();
    a.runtime.pause();
    await until(() => a.counts.writes === 2, 'the save on pause');

    const deltas = [...w.files.files.keys()].filter((path) => path.startsWith(`${FOLDER}d/`));
    expect(deltas).toHaveLength(1);
    const model = await decoded(w.files, deltas[0]);
    expect(model.runs.map(({ author, entries }) => [author, entries.length])).toEqual([['carol', 1]]);
  });

  it('restores a homeserver whose log went back below the loaded cursors', async () => {
    const w = world();
    w.network.putJson('carol', postPath(HOUR_MS), { text: 'edited' });
    w.network.del('bob', postPath(HOUR_MS));
    const a = runtimeDevice(w);
    a.runtime.start('alice');
    await a.synced();
    await until(() => a.counts.writes === 1, 'the save');
    w.network.restore('hs1');

    const b = runtimeDevice(w);
    b.runtime.start('alice');
    await b.synced();

    const head = w.network.headOf('hs1');
    for (const scope of await b.store.listScopes()) {
      expect(await headOf(b.store, scope), scopeId(scope)).not.toBeNull();
      expect((await headOf(b.store, scope)) ?? head, scopeId(scope)).toBeLessThanOrEqual(head);
    }
    for (const user of USERS) {
      expect(await served(b.store, user, 'hs1', ACTIVITY)).toEqual(w.network.liveOf(user, [POSTS]));
    }
  });
});

/** The model with every payload left out, as a file of pointers. */
function pointersOf(model: IndexFileModel<Post>): IndexFileModel<Post> {
  const strip = (entry: Entry<Post>): Entry<Post> =>
    entry.kind === 'tombstone' || entry.data === undefined ? entry : { ...entry, data: undefined };
  return { ...model, runs: model.runs.map((run) => ({ ...run, entries: run.entries.map(strip) })) };
}

describe('saved index budget', () => {
  const graphRuns = <D>(runs: readonly Run<D>[]) => runs.filter(({ group }) => group === GRAPH);
  const activityOf = <D>(runs: readonly Run<D>[], author: string) =>
    runs.filter((run) => run.group === ACTIVITY && run.author === author);
  const cursorsOf = <D>(runs: readonly Run<D>[], withData: boolean) =>
    runs.flatMap(({ entries }) =>
      entries.flatMap((entry) =>
        entry.kind === 'record' && (entry.data !== undefined) === withData ? [entry.cursor] : [],
      ),
    );

  /** The whole index of a synced device, as its first fold writes it into `hot`. */
  async function snapshot(): Promise<IndexFileModel<Post>> {
    const w = world({ alice: 5, bob: 10, carol: 60 });
    const a = device(w, 'w');
    await a.sync();
    await a.flush();
    return decoded(w.files, hotPath(FOLDER));
  }

  it('drops data before any pointer: the farthest hop’s oldest first', async () => {
    const model = await snapshot();
    const full = (await encodeIndexFile(model)).length;
    const carolBare = model.runs.map((run) =>
      run.author === 'carol' ? { ...run, entries: pointersOf({ ...model, runs: [run] }).runs[0].entries } : run,
    );
    const budget = Math.floor((full + (await encodeIndexFile({ ...model, runs: carolBare })).length) / 2);

    const { bytes } = await fitToBudget(model, budget, new Set([ACTIVITY]));
    const read = await decodeIndexFile(bytes, revivePost);

    expect(bytes.length).toBeLessThanOrEqual(budget);
    expect(full).toBeGreaterThan(budget);
    expect(read.runs.map(({ entries }) => entries.length)).toEqual(model.runs.map(({ entries }) => entries.length));
    expect(activityOf(read.runs, 'alice')).toEqual(activityOf(model.runs, 'alice'));
    expect(activityOf(read.runs, 'bob')).toEqual(activityOf(model.runs, 'bob'));
    const kept = cursorsOf(activityOf(read.runs, 'carol'), true);
    const dropped = cursorsOf(activityOf(read.runs, 'carol'), false);
    expect(kept.length).toBeGreaterThan(0);
    expect(dropped.length).toBeGreaterThan(0);
    expect(dropped.every((low) => kept.every((high) => low < high))).toBe(true);
  });

  it('drops the oldest history of the farthest hop first and keeps the graph', async () => {
    const model = pointersOf(await snapshot());
    const full = (await encodeIndexFile(model)).length;
    const runs = model.runs.filter((run) => !(run.author === 'carol' && run.group === ACTIVITY));
    const withoutCarol = (await encodeIndexFile({ ...model, runs })).length;
    const budget = Math.floor((full + withoutCarol) / 2);

    const { bytes } = await fitToBudget(model, budget, new Set([ACTIVITY]));
    const read = await decodeIndexFile(bytes);

    expect(bytes.length).toBeLessThanOrEqual(budget);
    expect(graphRuns(read.runs)).toEqual(graphRuns(model.runs));
    expect(activityOf(read.runs, 'alice')).toEqual(activityOf(model.runs, 'alice'));
    expect(activityOf(read.runs, 'bob')).toEqual(activityOf(model.runs, 'bob'));
    const kept = activityOf(read.runs, 'carol').flatMap(({ entries }) => entries.map(({ cursor }) => cursor));
    const all = activityOf(model.runs, 'carol').flatMap(({ entries }) => entries.map(({ cursor }) => cursor));
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeLessThan(all.length);
    const dropped = all.filter((cursor) => !kept.includes(cursor));
    expect(dropped.every((low) => kept.every((high) => low < high))).toBe(true);
  });

  it('keeps only the graph under a tiny budget, still a valid file', async () => {
    const model = await snapshot();

    const read = await decodeIndexFile((await fitToBudget(model, 1, new Set([ACTIVITY]))).bytes);

    expect(read.runs).toEqual(graphRuns(model.runs));
    expect(read.members).toEqual(model.members);
  });

  it('trims a file that would unpack past 64 MB, data first, however small it packs', async () => {
    const model = await snapshot();
    const cap = 64 * 1024 * 1024;
    // carol's 60 posts, each long and compressible: 80 MB of text that packs to a few hundred KB.
    const text = 'a'.repeat(Math.ceil(cap / 48));
    const padded = {
      ...model,
      runs: model.runs.map((run) =>
        run.author !== 'carol' || run.group !== ACTIVITY
          ? run
          : {
              ...run,
              entries: run.entries.map((entry) =>
                entry.kind === 'record' && entry.data !== undefined ? { ...entry, data: { text } } : entry,
              ),
            },
      ),
    };

    const { bytes } = await fitToBudget(padded, 8 * 1024 * 1024, new Set([ACTIVITY]));

    expect(gunzipSync(bytes).length).toBeLessThanOrEqual(cap);
    const read = await decodeIndexFile(bytes, revivePost);
    expect(graphRuns(read.runs)).toEqual(graphRuns(model.runs));
    expect(activityOf(read.runs, 'bob')).toEqual(activityOf(model.runs, 'bob'));
    expect(cursorsOf(activityOf(read.runs, 'carol'), true).length).toBeGreaterThan(0);
    expect(cursorsOf(activityOf(read.runs, 'carol'), false).length).toBeGreaterThan(0);
  }, 60_000);

  it('saves within 8 MB by default, a file unpacking to at most eight times that', () => {
    expect(DEFAULT_RUNTIME_OPTIONS.savedBudgetBytes).toBe(8 * 1024 * 1024);
    expect(INDEX_FILE_MAX_BYTES).toBe(8 * DEFAULT_RUNTIME_OPTIONS.savedBudgetBytes);
  });

  it('keeps the folder within the host’s budget with content on or off, content filling what pointers leave', async () => {
    const deltaShare = 64 * 1024;
    /** The `hot` of a device's first fold in a world of its own. */
    const hotWith = async (options: Partial<RuntimeOptions>) => {
      const w = world({ alice: 5, bob: 10, carol: 60 });
      const a = await savedDevice(w, options);
      a.runtime.stop();
      const bytes = (await w.files.read(hotPath(FOLDER))) ?? new Uint8Array();
      return { bytes: bytes.length, model: await decodeIndexFile(bytes, revivePost) };
    };
    const full = await hotWith({});
    const bare = await hotWith({ savedContent: false });
    expect(full.bytes).toBeGreaterThan(bare.bytes);
    const budget = deltaShare + Math.floor((full.bytes + bare.bytes) / 2);

    const on = await hotWith({ savedBudgetBytes: budget });
    const off = await hotWith({ savedBudgetBytes: budget, savedContent: false });

    expect(on.bytes).toBeLessThanOrEqual(budget - deltaShare);
    expect(on.bytes).toBeGreaterThan(bare.bytes);
    expect(activityOf(on.model.runs, 'alice')).toEqual(activityOf(full.model.runs, 'alice'));
    expect(cursorsOf(activityOf(on.model.runs, 'carol'), false).length).toBeGreaterThan(0);
    expect(off.bytes).toBeLessThanOrEqual(budget - deltaShare);
    expect(cursorsOf(off.model.runs, true)).toEqual([]);
  });

  it('without locks keeps its own delta within the budget: pointers whole, the nearest and newest data kept', async () => {
    const delta = async (budget: number) => {
      const w = world({ alice: 5, bob: 10, carol: 60 });
      w.files.locking = false;
      const a = device(w, 'wa', { budget, limits: { deltaFoldBytes: 0 } });
      await a.sync();
      expect(await a.flush()).toBe('delta');
      const bytes = (await w.files.read(deltaPath(FOLDER, 'wa'))) ?? new Uint8Array();
      return { bytes: bytes.length, model: await decodeIndexFile(bytes, revivePost) };
    };
    const full = await delta(Infinity);
    const bare = (await encodeIndexFile(pointersOf(full.model))).length;
    const budget = Math.floor((full.bytes + bare) / 2);

    const trimmed = await delta(budget);

    expect(full.bytes).toBeGreaterThan(budget);
    expect(trimmed.bytes).toBeLessThanOrEqual(budget);
    expect(graphRuns(trimmed.model.runs)).toEqual(graphRuns(full.model.runs));
    expect(activityOf(trimmed.model.runs, 'alice')).toEqual(activityOf(full.model.runs, 'alice'));
    const kept = cursorsOf(activityOf(trimmed.model.runs, 'carol'), true);
    const dropped = cursorsOf(activityOf(trimmed.model.runs, 'carol'), false);
    expect(kept.length).toBeGreaterThan(0);
    expect(dropped.every((low) => kept.every((high) => low < high))).toBe(true);
  });

  it('stops saving once the storage is full, says so, and leaves the folder as the last save wrote it', async () => {
    const w = world();
    const a = await savedDevice(w, { saveMinIntervalMs: 0 });
    const errors = savedErrorsOf(a.runtime);
    const before = new Map(w.files.files);
    w.files.fault = ({ op }) => {
      if (op === 'write') throw new StorageFullError('hs1');
    };

    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'bob new' });
    await a.time.advance(SYNC_INTERVAL_MS);
    await until(() => errors.length === 1, 'the refused save');
    const tried = a.counts.writes;
    const synced = a.runtime.status().lastSyncAt ?? 0;
    w.network.putJson('carol', postPath(HOUR_MS / 3), { text: 'carol new' });
    await a.time.advance(SYNC_INTERVAL_MS);
    await until(() => (a.runtime.status().lastSyncAt ?? 0) > synced, 'the next sync');
    for (let i = 0; i < 10; i += 1) await settle();

    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeInstanceOf(StorageFullError);
    expect(a.counts.writes).toBe(tried);
    expect(w.files.files).toEqual(before);
    a.runtime.stop();
    w.files.fault = null;
    const b = runtimeDevice(w);
    b.runtime.start('alice');
    await b.synced();
    expect(b.runtime.status().savedIndex).toMatchObject({ refusedFiles: 0, error: null });
    expect(b.runtime.status().savedIndex?.appliedFiles).toBeGreaterThan(0);
    b.runtime.stop();
  });
});

describe('saved index and who is served', () => {
  const authorsIn = async (store: IndexStore<Post>) =>
    [...new Set((await store.listScopes()).map(({ author }) => author))].sort();

  it('brings back no one a scope sync dropped when a fold takes in the files that still hold them', async () => {
    const w = world();
    const a = device(w, 'wa', { limits: { deltaFoldBytes: 0 } });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    // carol is reached only through bob: both leave.
    w.network.del('alice', `${FOLLOWS}bob`);
    await a.sync();
    expect(await authorsIn(a.store)).toEqual(['alice']);

    w.clock.now += 1;
    expect(await a.flush()).toBe('folded');

    expect(await authorsIn(a.store)).toEqual(['alice']);
    const hot = await decoded(w.files, hotPath(FOLDER));
    expect(hot.members.map(({ user }) => user)).toEqual(['alice']);
    expect(authorsOf(hot.runs)).toEqual(['alice']);
  });

  it('loads no one a scope sync dropped, in the next session or on a device whose files land late', async () => {
    const w = world({ alice: 2, bob: 3, carol: 4 }, 8);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    expect((await decoded(w.files, hotPath(FOLDER))).part).toMatchObject({ kind: 'hot' });
    w.network.del('alice', `${FOLLOWS}bob`);
    await a.sync();
    expect(await authorsIn(a.store)).toEqual(['alice']);

    a.restart();
    expect((await a.load()).applied).toBeGreaterThan(0);
    expect(await authorsIn(a.store)).toEqual(['alice']);

    // A device that synced after the unfollow, its saved index loading late: every pack is new to it.
    const c = device(w, 'wc', { limits: PACKED });
    await c.sync();
    expect((await c.load()).packs.applied).toBeGreaterThan(0);
    expect(await authorsIn(c.store)).toEqual(['alice']);
  });

  it('keeps out of the store and of hot whom another device’s delta still names after this one dropped them', async () => {
    const w = world();
    // b synced while alice followed bob and has not synced since: its delta names bob and carol.
    const b = device(w, 'wb');
    await b.sync();
    expect(await b.flush(false)).toBe('delta');
    const a = device(w, 'wa', { limits: { deltaFoldBytes: 0 } });
    await a.sync();
    w.network.del('alice', `${FOLLOWS}bob`);
    await a.sync();

    expect(await a.flush()).toBe('folded');

    expect(await authorsIn(a.store)).toEqual(['alice']);
    const hot = await decoded(w.files, hotPath(FOLDER));
    expect(hot.members.map(({ user }) => user)).toEqual(['alice']);
    expect(authorsOf(hot.runs)).toEqual(['alice']);
    // A new device takes hot's members, and of b's delta only what they need.
    const c = device(w, 'wc');
    await c.load();
    expect(await c.store.readScopeMembers('alice')).toEqual(new Map([['alice', 0]]));
    expect(await authorsIn(c.store)).toEqual(['alice']);
  });

  it('evicts a member who left and keeps them out of the folder, the runtime saving and folding', async () => {
    const w = world();
    const a = runtimeDevice(w, { saveMinIntervalMs: 0 });
    a.runtime.start('alice');
    await a.synced();
    await until(() => a.counts.writes === 1, 'the first save, a fold');
    w.network.del('alice', `${FOLLOWS}bob`);
    await a.time.advance(SYNC_INTERVAL_MS);
    await until(() => a.counts.writes === 2 && a.runtime.status().state === 'idle', 'the delta');
    expect(await authorsIn(a.store)).toEqual(['alice']);

    a.runtime.stop();

    // Days on, a session loads hot, which still holds bob, and the save after its sync folds, taking hot in again.
    const next = runtimeDevice(w, {}, a.store);
    next.time.clock.now += 2 * DAY_MS;
    w.network.putJson('alice', postPath(HOUR_MS / 2), { text: 'alice new' });
    next.runtime.start('alice');
    await next.synced();
    await until(() => next.counts.writes > 0 && next.runtime.status().state === 'idle', 'the fold');

    expect(next.counts.writes).toBe(1);
    expect(await authorsIn(next.store)).toEqual(['alice']);
    const hot = await decoded(w.files, hotPath(FOLDER));
    expect(hot.writtenAt).toBe(next.time.clock.now);
    expect(hot.members.map(({ user }) => user)).toEqual(['alice']);
    expect(authorsOf(hot.runs)).toEqual(['alice']);
    next.runtime.stop();
  });

  /**
   * bob follows 60 users, so his graph lives in a pack and not in `hot`. b syncs, bob follows dave, a syncs and folds,
   * bob follows erin, a syncs and writes a delta that holds only the newest part of bob's graph. b, last synced before
   * dave, starts again: its store holds bob's graph below dave and the delta's part above, a gap between.
   */
  async function graphInPackAndDelta() {
    const w = world({ alice: 2, bob: 3, carol: 4 }, 60);
    const limits = { ...PACKED, hotMaxBytes: 1000, packSplitBytes: 100_000 };
    const a = device(w, 'wa', { limits });
    const b = device(w, 'wb', { limits });
    await a.sync();
    await b.sync();
    for (const user of ['dave', 'erin'])
      w.network.addUser(user, 'hs1').putJson(user, postPath(HOUR_MS), { text: user });
    w.network.put('bob', `${FOLLOWS}dave`);
    await a.sync();
    expect(await a.flush()).toBe('folded');
    expect(
      (await decoded(w.files, hotPath(FOLDER))).runs.some(({ author, group }) => author === 'bob' && group === GRAPH),
    ).toBe(false);
    w.network.put('bob', `${FOLLOWS}erin`);
    await a.sync();
    expect(await a.flush(false)).toBe('delta');
    const part = (await decoded(w.files, deltaPath(FOLDER, 'wa'))).runs.find(
      ({ author, group }) => author === 'bob' && group === GRAPH,
    );
    expect(part?.tail).toBeGreaterThan(CURSOR_ZERO);
    const users = [...USERS, 'dave', 'erin', ...Array.from({ length: 60 }, (_, i) => `u${i}`)].sort();
    return { w, a, b, users, limits };
  }

  it('leaves out a delta’s newest part of a graph whose older part waits in a pack whichever lands first', async () => {
    const skipped = await expectSameEitherOrder(async (files) => {
      const { w, limits } = await graphInPackAndDelta();
      return { loader: device(w, 'wc', { limits, files: files(w) }) };
    });
    expect(skipped.rest).toMatchObject({ skipped: 1 });
  });

  it('leaves out a delta’s newest part of a graph whose older part waits in a pack, so no member leaves', async () => {
    const { w, b, users, limits } = await graphInPackAndDelta();
    const evicted: ScopeKey[] = [];
    const inner = b.store.commit.bind(b.store);
    b.store.commit = async (batch) => {
      evicted.push(...(batch.evictions ?? []).map(({ scope }) => scope));
      return inner(batch);
    };
    b.restart();
    await b.loadFirst();

    await b.sync();

    expect(evicted).toEqual([]);
    expect([...(await b.store.readScopeMembers('alice')).keys()].sort()).toEqual(users);
    expect(await servedAll(b.store, users)).toEqual(truthOf(w.network, users));
    // The pack lands after, and the fold that follows keeps everyone in the folder.
    await b.loadPacks();
    w.clock.now += 1;
    expect(await b.flush()).toBe('folded');
    expect((await decoded(w.files, hotPath(FOLDER))).members.map(({ user }) => user).sort()).toEqual(users);
    const c = device(w, 'wc', { limits });
    await c.load();
    expect(await servedAll(c.store, users)).toEqual(truthOf(w.network, users));
  });

  const BOB_GRAPH: ScopeKey = { author: 'bob', homeserver: 'hs1', group: GRAPH };

  /** Every scope the store's commits evict from now on. */
  function evictionsOf(store: IndexStore<Post>): ScopeKey[] {
    const evicted: ScopeKey[] = [];
    const inner = store.commit.bind(store);
    store.commit = async (batch) => {
      evicted.push(...(batch.evictions ?? []).map(({ scope }) => scope));
      return inner(batch);
    };
    return evicted;
  }

  /**
   * bob follows 60 users, so his graph lives in a pack and not in `hot`; dave's, small, is in `hot`, his follow of carol
   * the newest event of the graph group, above bob's last. After the fold dave
   * follows erin and bob writes nothing. a syncs, the page of the batch {bob, dave} moving both heads, and writes a
   * delta with dave's follow and, as a writer of an earlier build did, a run of bob's graph with no event that only
   * moves its head.
   */
  async function dormantInPack() {
    const w = world({ alice: 2, bob: 3, carol: 4 }, 60);
    for (const user of ['dave', 'erin'])
      w.network.addUser(user, 'hs1').putJson(user, postPath(HOUR_MS), { text: user });
    w.network.put('alice', `${FOLLOWS}dave`);
    // Above bob's last event: the fold's head of bob's graph lies past it.
    w.network.put('dave', `${FOLLOWS}carol`);
    const limits = { ...PACKED, hotMaxBytes: 1000, packSplitBytes: 100_000 };
    const a = device(w, 'wa', { limits });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const hot = await decoded(w.files, hotPath(FOLDER));
    const inHot = (user: string) => hot.runs.some(({ author, group }) => author === user && group === GRAPH);
    expect([inHot('bob'), inHot('dave')]).toEqual([false, true]);
    const [{ head: folded }] = await a.store.readCoverage(BOB_GRAPH);
    w.network.put('dave', `${FOLLOWS}erin`);
    await a.sync();
    const [{ head: moved }] = await a.store.readCoverage(BOB_GRAPH);
    expect(moved).toBeGreaterThan(folded);
    expect(await a.flush(false)).toBe('delta');
    const path = deltaPath(FOLDER, 'wa');
    const delta = await decoded(w.files, path);
    const isBob = ({ author, group }: Run<Post>) => author === 'bob' && group === GRAPH;
    // A head that moved with no event is not written any more.
    expect(delta.runs.some(isBob)).toBe(false);
    expect(delta.runs.some(({ author, group }) => author === 'dave' && group === GRAPH)).toBe(true);
    const moves: Run<Post> = { ...BOB_GRAPH, tail: folded, head: moved, entries: [] };
    await w.files.write(path, await encodeIndexFile({ ...delta, runs: [...delta.runs, moves] }));
    const users = [...USERS, 'dave', 'erin', ...Array.from({ length: 60 }, (_, i) => `u${i}`)].sort();
    return { w, users, limits };
  }

  it('reads a dormant graph whole whose older part waits in a pack, though a delta moved its head', async () => {
    const { w, users, limits } = await dormantInPack();
    const c = device(w, 'wc', { limits });
    const evicted = evictionsOf(c.store);
    const first = await c.loadFirst();

    await c.sync();

    expect(evicted).toEqual([]);
    expect([...(await c.store.readScopeMembers('alice')).keys()].sort()).toEqual(users);
    expect(await servedAll(c.store, users)).toEqual(truthOf(w.network, users));
    expect(first.skipped).toBe(1);
    // The pack lands after, and the fold that follows keeps everyone in the folder.
    await c.loadPacks();
    expect((await c.store.readCoverage(BOB_GRAPH)).map(({ tail }) => tail)).toEqual([CURSOR_ZERO]);
    w.clock.now += 1;
    expect(await c.flush()).toBe('folded');
    expect((await decoded(w.files, hotPath(FOLDER))).members.map(({ user }) => user).sort()).toEqual(users);
    const d = device(w, 'wd', { limits });
    await d.load();
    expect(await servedAll(d.store, users)).toEqual(truthOf(w.network, users));
  });

  it('reads a dormant graph whole whose older part waits in a pack that never arrives', async () => {
    const { w, users, limits } = await dormantInPack();
    const files = w.files.with({
      read: async (path) => {
        if (path.includes('/p/')) throw new RateLimitedError('hs1');
        return w.files.read(path);
      },
    });
    const c = device(w, 'wc', { files, limits });
    const evicted = evictionsOf(c.store);
    expect((await c.load()).packs.pending).toBeGreaterThan(0);

    await c.sync();

    expect(evicted).toEqual([]);
    expect([...(await c.store.readScopeMembers('alice')).keys()].sort()).toEqual(users);
    expect(await servedAll(c.store, users)).toEqual(truthOf(w.network, users));
    // The fold cannot read the pack and writes the delta instead, with all of bob's graph: none of it is known shared.
    expect(await c.flush()).toBe('delta');
    const sent = (await decoded(w.files, deltaPath(FOLDER, 'wc'))).runs.filter(
      ({ author, group }) => author === 'bob' && group === GRAPH,
    );
    expect(sent.map(({ tail }) => tail)).toEqual([CURSOR_ZERO]);
  });

  it('folds another device’s newer part of a graph onto the part a pack holds, and it stays in the folder', async () => {
    const w = world({ alice: 2, bob: 3, carol: 4 }, 60);
    const limits = { ...PACKED, hotMaxBytes: 1000, packSplitBytes: 100_000 };
    // a is a tab whose last good sync read bob's graph before b's fold read it further.
    const a = device(w, 'wa', { limits });
    await a.sync();
    w.network.put('bob', `${FOLLOWS}u0`);
    const b = device(w, 'wb', { limits });
    await b.sync();
    expect(await b.flush()).toBe('folded');
    expect((await decoded(w.files, hotPath(FOLDER))).runs.some((run) => scopeId(run) === scopeId(BOB_GRAPH))).toBe(
      false,
    );
    // bob follows alice, a follow only b's delta holds, above the part of bob's graph the pack holds.
    w.network.put('bob', `${FOLLOWS}alice`);
    await b.sync();
    expect(await b.flush(false)).toBe('delta');
    const part = (await decoded(w.files, deltaPath(FOLDER, 'wb'))).runs.find(
      (run) => scopeId(run) === scopeId(BOB_GRAPH),
    );
    expect(part?.tail).toBeGreaterThan(CURSOR_ZERO);

    w.clock.now += 1;
    expect(await a.flush()).toBe('folded');
    expect((await decoded(w.files, hotPath(FOLDER))).part).toMatchObject({ folded: [{ writer: 'wb', gen: 1 }] });

    // b loads, takes its delta as folded, and writes another one of something else.
    b.restart();
    await b.load();
    w.network.putJson('carol', postPath(HOUR_MS / 2), { text: 'carol new' });
    await b.sync();
    expect(await b.flush(false)).toBe('delta');
    const next = (await decoded(w.files, deltaPath(FOLDER, 'wb'))).runs;
    expect(next.some((run) => scopeId(run) === scopeId(BOB_GRAPH))).toBe(false);

    const c = device(w, 'wc', { limits });
    await c.load();
    expect([...(await served(c.store, 'bob', 'hs1', GRAPH))]).toEqual([...w.network.liveOf('bob', [FOLLOWS])]);
  });

  it('marks folded no delta whose runs the files it wrote do not all hold', async () => {
    const w = world();
    // b synced while alice followed bob: its delta names bob and carol, whom a drops before it folds.
    const b = device(w, 'wb');
    await b.sync();
    expect(await b.flush(false)).toBe('delta');
    const a = device(w, 'wa', { limits: { deltaFoldBytes: 0 } });
    await a.sync();
    w.network.del('alice', `${FOLLOWS}bob`);
    await a.sync();

    expect(await a.flush()).toBe('folded');

    expect((await decoded(w.files, hotPath(FOLDER))).part).toMatchObject({ folded: [] });
    // b's next load does not rebase: its next delta, of what `hot` changed, still holds all it sent.
    b.restart();
    await b.loadFirst();
    expect(await b.flush(false)).toBe('delta');
    expect(authorsOf((await decoded(w.files, deltaPath(FOLDER, 'wb'))).runs)).toEqual(USERS);
  });

  it('announces what a fold’s take-in changed, a restore’s drop as forgotten', async () => {
    const w = world();
    // Posts deleted, which a rebuilt log no longer holds: its cursors restart lower.
    for (let i = 0; i < 5; i += 1) {
      w.network.putJson('bob', postPath(2 * DAY_MS + i), { text: 'gone' });
      w.network.del('bob', postPath(2 * DAY_MS + i));
    }
    const changes: StoreChange[] = [];
    const b = device(w, 'wb', { limits: { deltaFoldBytes: 0 }, onChange: (change) => changes.push(change) });
    await b.sync();
    // a reads past b's mark and folds: `hot` carries a mark above b's own.
    w.network.putJson('alice', postPath(HOUR_MS / 2), { text: 'alice new' });
    const a = device(w, 'wa');
    await a.sync();
    expect(await a.flush()).toBe('folded');
    w.network.restore('hs1');

    await b.flush();

    const forgotten = changes.flatMap((change) => change.forgotten ?? []).map(({ author }) => author);
    expect([...new Set(forgotten)].sort()).toEqual(USERS);
  });

  it('keeps the members a first sync published while a load read none, the load planning again on them', async () => {
    const w = world();
    const a = device(w, 'wa', { limits: { deltaFoldBytes: 0 } });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    // alice follows dave after the fold: hot does not name him.
    w.network.addUser('dave', 'hs1').putJson('dave', postPath(HOUR_MS), { text: 'dave' });
    w.network.put('alice', `${FOLLOWS}dave`);

    const b = device(w, 'wb');
    // The sync named the log before the load read its plan, so the plan stays current.
    await b.store.commit({ homeserverStates: [{ homeserver: 'hs1', patch: { epoch: contactEpoch(NOW) } }] });
    const inner = b.store.commit.bind(b.store);
    const writes: string[][] = [];
    let raced = false;
    b.store.commit = async (batch) => {
      // The load read no member; the sync's first publish lands before the load commits.
      if (!raced && batch.applyRuns !== undefined && batch.scopeMembers !== undefined) {
        raced = true;
        await b.sync();
      }
      const committed = await inner(batch);
      if (!committed.stale) for (const { members } of batch.scopeMembers ?? []) writes.push([...members.keys()].sort());
      return committed;
    };
    await b.loadFirst();

    expect(raced).toBe(true);
    const members = ['alice', 'bob', 'carol', 'dave'];
    expect([...(await b.store.readScopeMembers('alice')).keys()].sort()).toEqual(members);
    // No write after the sync's drops dave, and the load wrote none over it.
    expect(writes[writes.length - 1]).toEqual(members);
    expect(await servedAll(b.store, members)).toEqual(truthOf(w.network, members));
  });

  it('loads no one a scope sync dropped in the next session of the runtime', async () => {
    const w = world();
    const a = runtimeDevice(w, { saveMinIntervalMs: 0 });
    a.runtime.start('alice');
    await a.synced();
    await until(() => a.counts.writes === 1, 'the first save, a fold');
    w.network.del('alice', `${FOLLOWS}bob`);
    await a.time.advance(SYNC_INTERVAL_MS);
    await until(() => a.counts.writes === 2 && a.runtime.status().state === 'idle', 'the delta');
    a.runtime.stop();

    const next = runtimeDevice(w, {}, a.store);
    next.runtime.start('alice');
    await next.synced();

    expect(next.runtime.status().savedIndex?.appliedFiles).toBeGreaterThan(0);
    expect(await authorsIn(next.store)).toEqual(['alice']);
    next.runtime.stop();
  });
});

describe('saved index kept by another writer', () => {
  // The format's indexer lock: its holder indexes for the user and keeps the folder.
  const INDEXER_LOCK = 'indexer.lock';
  const CHECK_MS = 30 * 1000;
  const crawled = (counts: { reads: ReadEventsRequest[] }) => counts.reads.filter((read) => !isMarkCheck(read));
  /** Every request to take the indexer lock from now on, granted or refused. */
  const lockAsks = (w: World) => {
    const asks: string[] = [];
    w.files.fault = ({ op, path }) => {
      if (op === 'lock' && path === INDEXER_LOCK) asks.push(path);
    };
    return asks;
  };
  const scopeAuthors = async (store: IndexStore<Post>) =>
    [...new Set((await store.listScopes()).map(({ author }) => author))].sort();

  it('reads the files and syncs nothing while another writer holds the indexer lock, then syncs once it lets go', async () => {
    const w = world();
    const peer = device(w, 'other');
    await peer.sync();
    expect(await peer.flush()).toBe('folded');
    const b = runtimeDevice(w, { indexerLock: true });
    const held = await w.files.lock(INDEXER_LOCK, 60);
    const asks = lockAsks(w);
    b.runtime.start('alice');
    const status = () => b.runtime.status();
    await until(() => status().indexedElsewhere && !status().firstSyncPending, 'reading the files');
    await until(() => status().state === 'idle', 'the load to end');

    expect(await served(b.store, 'carol', 'hs1', ACTIVITY)).toEqual(await served(peer.store, 'carol', 'hs1', ACTIVITY));
    expect(status().lastSyncAt).toBeNull();

    // The other writer reads a new post of Bob's and writes its delta: the next check loads it.
    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'new' });
    await peer.sync();
    expect(await peer.flush()).toBe('delta');
    await w.files.refresh(held, 60);
    await b.time.advance(CHECK_MS);
    await until(
      async () =>
        JSON.stringify(await served(b.store, 'bob', 'hs1', ACTIVITY)) ===
        JSON.stringify(await served(peer.store, 'bob', 'hs1', ACTIVITY)),
      'Bob’s new post from the delta',
    );

    // A sync someone asks for settles with the next load of the files instead.
    const lists = () => w.files.requests.filter(({ op }) => op === 'list').length;
    const listed = lists();
    await b.runtime.refresh();
    expect(lists()).toBeGreaterThan(listed);

    // Nothing crawled, nothing written, and the lock was never taken to look at it.
    expect(crawled(b.counts)).toEqual([]);
    expect(b.counts.writes).toBe(0);
    expect(asks).toEqual([]);

    // The other writer stops: its lock goes, and the next check syncs here.
    await w.files.unlock(held);
    await b.time.advance(CHECK_MS);
    await b.synced();
    expect(status().indexedElsewhere).toBe(false);
    expect(crawled(b.counts).length).toBeGreaterThan(0);
    b.runtime.stop();
  });

  it('reads an unchanged folder again without opening its files, and opens only a delta that changed', async () => {
    const w = world();
    const peer = device(w, 'other');
    await peer.sync();
    expect(await peer.flush()).toBe('folded');
    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'new' });
    await peer.sync();
    expect(await peer.flush()).toBe('delta');
    const opened: string[] = [];
    const sealer: IndexSealer = {
      seal: async (bytes) => bytes,
      open: async (bytes, path) => {
        opened.push(path);
        return bytes;
      },
    };
    const b = runtimeDevice(w, { indexerLock: true, sealer });
    const held = await w.files.lock(INDEXER_LOCK, 60);
    b.runtime.start('alice');
    const status = () => b.runtime.status();
    await until(() => status().indexedElsewhere && !status().firstSyncPending, 'reading the files');
    await until(() => status().state === 'idle', 'the load to end');
    expect(opened.length).toBeGreaterThan(0);
    const lists = () => w.files.requests.filter(({ op }) => op === 'list').length;

    // Nothing changed: the check lists the folder and opens none of it.
    opened.length = 0;
    const listed = lists();
    await w.files.refresh(held, 60);
    await b.time.advance(CHECK_MS);
    await until(() => lists() > listed, 'the reread');
    await until(() => status().savedIndex?.loading === false && status().state === 'idle', 'the reread to end');
    await settle();
    expect(opened).toEqual([]);

    // The other writer's delta changes: the next check opens it alone.
    w.network.putJson('bob', postPath(HOUR_MS / 3), { text: 'newer' });
    await peer.sync();
    expect(await peer.flush()).toBe('delta');
    await w.files.refresh(held, 60);
    await b.time.advance(CHECK_MS);
    await until(
      async () =>
        JSON.stringify(await served(b.store, 'bob', 'hs1', ACTIVITY)) ===
        JSON.stringify(await served(peer.store, 'bob', 'hs1', ACTIVITY)),
      'Bob’s newer post from the delta',
    );
    expect(opened).toEqual([deltaPath(FOLDER, 'other')]);
    b.runtime.stop();
  });

  it('ends the first sync once the other writer’s delta landed, not at its `hot` alone', async () => {
    const w = world();
    const peer = device(w, 'other');
    await peer.sync();
    expect(await peer.flush()).toBe('folded');
    w.network.putJson('bob', postPath(HOUR_MS / 2), { text: 'new' });
    await peer.sync();
    expect(await peer.flush()).toBe('delta');
    let answer: () => void = () => undefined;
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const b = runtimeDevice(w, { indexerLock: true }, createMemoryStore<Post>(), {
      read: async (path) => {
        if (path.includes('/d/')) await answered;
        return w.files.read(path);
      },
    });
    await w.files.lock(INDEXER_LOCK, 60);
    b.runtime.start('alice');
    await until(() => b.runtime.status().indexedElsewhere && b.runtime.status().savedIndex?.appliedFiles === 1, 'hot');
    await settle();
    expect(b.runtime.status().firstSyncPending).toBe(true);

    answer();
    await until(() => !b.runtime.status().firstSyncPending, 'the first sync');
    expect(await served(b.store, 'bob', 'hs1', ACTIVITY)).toEqual(await served(peer.store, 'bob', 'hs1', ACTIVITY));
    b.runtime.stop();
  });

  it('takes the members from `hot` while it reads, dropping whom it no longer names', async () => {
    const w = world();
    const peer = device(w, 'other', { limits: { deltaFoldBytes: 0 } });
    await peer.sync();
    expect(await peer.flush()).toBe('folded');
    const b = runtimeDevice(w, { indexerLock: true });
    await w.files.lock(INDEXER_LOCK, 60);
    b.runtime.start('alice');
    await until(() => b.runtime.status().indexedElsewhere && !b.runtime.status().firstSyncPending, 'the first sync');
    expect([...(await b.store.readScopeMembers('alice')).keys()].sort()).toEqual(['alice', 'bob', 'carol']);

    // Alice unfollows Bob: the other writer folds the smaller circle, and the next check takes it in.
    w.network.del('alice', `${FOLLOWS}bob`);
    await peer.sync();
    expect(await peer.flush()).toBe('folded');
    await b.time.advance(CHECK_MS);
    await until(async () => (await b.store.readScopeMembers('alice')).size === 1, 'the smaller circle');
    await until(async () => JSON.stringify(await scopeAuthors(b.store)) === '["alice"]', 'the eviction');
    expect(crawled(b.counts)).toEqual([]);
    b.runtime.stop();
  });

  it('checks the lock again before syncing when the tab leads again', async () => {
    const w = world();
    const b = runtimeDevice(w, { indexerLock: true });
    b.runtime.start('alice');
    await b.synced();
    b.runtime.pause();
    await until(() => b.runtime.status().reader !== 'this', 'the step down');

    // Another writer takes the lock while the tab is hidden, past the interval a sync waits for.
    await b.time.advance(SYNC_INTERVAL_MS);
    await w.files.lock(INDEXER_LOCK, 60);
    const before = crawled(b.counts).length;
    b.runtime.resume();
    await until(() => b.runtime.status().indexedElsewhere, 'the check');
    await settle();
    expect(crawled(b.counts)).toHaveLength(before);
    b.runtime.stop();
  });

  it('stops waiting for the files read again once held', async () => {
    const w = world();
    const peer = device(w, 'other');
    await peer.sync();
    expect(await peer.flush()).toBe('folded');
    let hang = false;
    const b = runtimeDevice(w, { indexerLock: true }, createMemoryStore<Post>(), {
      read: async (path) => {
        if (hang && path.endsWith('/hot')) await new Promise(() => undefined);
        return w.files.read(path);
      },
    });
    await w.files.lock(INDEXER_LOCK, 60);
    b.runtime.start('alice');
    await until(() => b.runtime.status().indexedElsewhere && !b.runtime.status().firstSyncPending, 'the first sync');

    hang = true;
    const asked = b.runtime.refresh();
    await settle();
    b.runtime.hold(true);
    await expect(asked).rejects.toBeInstanceOf(IndexerAbortedError);
    b.runtime.stop();
  });

  it('syncs as before when the indexer lock is free, and never takes it to look', async () => {
    const w = world();
    const b = runtimeDevice(w, { indexerLock: true });
    const asks = lockAsks(w);
    b.runtime.start('alice');
    await b.synced();
    await b.time.advance(CHECK_MS);
    await settle();

    expect(b.runtime.status().indexedElsewhere).toBe(false);
    // A check that took the lock, however briefly, would refuse another writer taking it then.
    expect(asks).toEqual([]);
    expect(w.files.requests.some(({ path }) => path === INDEXER_LOCK)).toBe(true);
    b.runtime.stop();
  });

  it('applies a file holding leaf runs, leaving the runs out and naming the leaves to fetch', async () => {
    const w = world();
    const peer = device(w, 'other');
    await peer.sync();
    expect(await peer.flush()).toBe('folded');
    const hot = await decoded(w.files, hotPath(FOLDER));
    const post = hot.runs.find(({ group }) => group === ACTIVITY);
    expect(post).toBeDefined();
    // A post of someone outside the circle, as a reply to the user, saved as a leaf.
    const leaf = { ...post!, author: 'dave', group: `${ACTIVITY}:0034` };
    await w.files.write(hotPath(FOLDER), await encodeIndexFile({ ...hot, runs: [...hot.runs, leaf] }));
    const named: SavedLeaf[] = [];
    const b = runtimeDevice(w, {}, undefined, {}, (leaves) => named.push(...leaves));
    b.hold();

    b.runtime.start('alice');
    await until(() => b.runtime.status().savedIndex?.appliedFiles === 1, 'the load');

    expect(b.runtime.status().savedIndex).toMatchObject({ refusedFiles: 0 });
    expect(await served(b.store, 'carol', 'hs1', ACTIVITY)).toEqual(await served(peer.store, 'carol', 'hs1', ACTIVITY));
    // The leaf's runs stay out of the store: the reader fetches it itself.
    expect((await b.store.listScopes()).filter(({ author }) => author === 'dave')).toEqual([]);
    expect(named).toEqual([{ author: 'dave', group: `${ACTIVITY}:0034` }]);
    b.gate.open();
    await b.synced();
    b.runtime.stop();
  });

  it('syncs as before on a storage without locks, where nobody holds the indexer lock', async () => {
    const w = world();
    w.files.locking = false;
    const b = runtimeDevice(w, { indexerLock: true });
    b.runtime.start('alice');
    await b.synced();

    expect(b.runtime.status().indexedElsewhere).toBe(false);
    expect(crawled(b.counts).length).toBeGreaterThan(0);
    b.runtime.stop();
  });
});

describe('saved index leaves of another writer', () => {
  /** A copy of one of `hot`'s activity runs as a leaf of someone outside the circle, as a writer that keeps them saves. */
  const leafOf = (hot: IndexFileModel<Post>, author: string, group: string): Run<Post> => {
    const post = hot.runs.find((run) => run.group === ACTIVITY && run.entries.length > 0);
    expect(post).toBeDefined();
    return { ...post!, author, group };
  };
  const leavesIn = (model: IndexFileModel<Post>) =>
    model.runs.filter(({ group }) => group !== GRAPH && group !== ACTIVITY);

  it('carries a leaf run through a fold of the whole index unchanged, its author no member', async () => {
    const w = world();
    const peer = device(w, 'other');
    await peer.sync();
    expect(await peer.flush()).toBe('folded');
    const hot = await decoded(w.files, hotPath(FOLDER));
    const leaf = leafOf(hot, 'dave', `${ACTIVITY}:0034`);
    await w.files.write(hotPath(FOLDER), await encodeIndexFile({ ...hot, runs: [...hot.runs, leaf] }));

    const b = device(w, 'wb', { limits: { deltaFoldBytes: 0 } });
    await b.sync();
    w.clock.now += 1;
    expect(await b.flush()).toBe('folded');

    const after = await decoded(w.files, hotPath(FOLDER));
    expect(after.writer).toBe('wb');
    expect(leavesIn(after)).toEqual([leaf]);
    expect(after.members.map(({ user }) => user)).not.toContain('dave');
  });

  it('moves the leaves of `hot` and of a delta into their authors’ packs, and names the delta folded', async () => {
    const w = world({ alice: 2, bob: 3, carol: 4 }, 8);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const hot = await decoded(w.files, hotPath(FOLDER));
    const shards = shardsOf(hot);
    expect(shards).toBeGreaterThan(0);
    const inHot = leafOf(hot, 'dave', 'profile');
    const inDelta = leafOf(hot, 'erin', `${ACTIVITY}:0035`);
    await w.files.write(hotPath(FOLDER), await encodeIndexFile({ ...hot, runs: [...hot.runs, inHot] }));
    const delta: IndexFileModel<Post> = {
      ...hot,
      part: { kind: 'delta', gen: 1, base: 0 },
      writer: 'wo',
      members: [],
      runs: [inDelta],
    };
    await w.files.write(deltaPath(FOLDER, 'wo'), await encodeIndexFile(delta));

    w.network.putJson('carol', postPath(HOUR_MS / 2), { text: 'carol new' });
    await a.sync();
    w.clock.now += 1;
    expect(await a.flush()).toBe('folded');

    const after = await decoded(w.files, hotPath(FOLDER));
    expect(shardsOf(after)).toBe(shards);
    expect(leavesIn(after)).toEqual([]);
    expect(after.part).toMatchObject({ folded: expect.arrayContaining([{ writer: 'wo', gen: 1 }]) });
    for (const leaf of [inHot, inDelta]) {
      const pack = await decoded(w.files, packPath(FOLDER, shards, bucketOf(leaf.author, shards)));
      expect(leavesIn(pack).filter(({ author }) => author === leaf.author)).toEqual([leaf]);
      expect(pack.members.map(({ user }) => user)).not.toContain(leaf.author);
    }
  });

  it('names a delta folded whose leaf is of someone who is a member here, dropping the leaf', async () => {
    const w = world({ alice: 2, bob: 3, carol: 4 }, 8);
    const a = device(w, 'wa', { limits: PACKED });
    await a.sync();
    expect(await a.flush()).toBe('folded');
    const hot = await decoded(w.files, hotPath(FOLDER));
    // A leaf the other writer saved before its author joined the circle; carol's own runs hold what it did.
    const leaf = leafOf(hot, 'carol', `${ACTIVITY}:0036`);
    const delta: IndexFileModel<Post> = {
      ...hot,
      part: { kind: 'delta', gen: 1, base: 0 },
      writer: 'wo',
      members: [],
      runs: [leaf],
    };
    await w.files.write(deltaPath(FOLDER, 'wo'), await encodeIndexFile(delta));

    w.network.putJson('carol', postPath(HOUR_MS / 2), { text: 'carol new' });
    await a.sync();
    w.clock.now += 1;
    expect(await a.flush()).toBe('folded');

    const after = await decoded(w.files, hotPath(FOLDER));
    expect(leavesIn(after)).toEqual([]);
    expect(after.part).toMatchObject({ folded: expect.arrayContaining([{ writer: 'wo', gen: 1 }]) });
  });
});

describe('saved index budget with leaves', () => {
  const graphRuns = <D>(runs: readonly Run<D>[]) => runs.filter(({ group }) => group === GRAPH);
  const LEAF = `${ACTIVITY}:0034`;
  const leafRuns = <D>(runs: readonly Run<D>[]) => runs.filter(({ group }) => group === LEAF);
  const withData = <D>(runs: readonly Run<D>[]) =>
    runs.flatMap(({ entries }) => entries.filter((entry) => entry.kind === 'record' && entry.data !== undefined));

  /** A synced device's whole index, with a copy of carol's activity as a leaf of dave's, its text its own. */
  async function withLeaf(): Promise<IndexFileModel<Post>> {
    const w = world({ alice: 5, bob: 10, carol: 60 });
    const a = device(w, 'w');
    await a.sync();
    await a.flush();
    const model = await decoded(w.files, hotPath(FOLDER));
    const carol = model.runs.find((run) => run.author === 'carol' && run.group === ACTIVITY);
    expect(carol).toBeDefined();
    const entries = carol!.entries.map((entry, i) =>
      entry.kind === 'record' && entry.data !== undefined ? { ...entry, data: { text: noise(i + 1, 200) } } : entry,
    );
    return { ...model, runs: [...model.runs, { ...carol!, author: 'dave', group: LEAF, entries }] };
  }

  it('drops a leaf’s data before any hop’s: the reader fetches it from its author', async () => {
    const model = await withLeaf();
    const full = (await encodeIndexFile(model)).length;
    const bare = pointersOf({ ...model, runs: leafRuns(model.runs) }).runs;
    const leafBare = (
      await encodeIndexFile({ ...model, runs: [...model.runs.filter((run) => run.group !== LEAF), ...bare] })
    ).length;
    const budget = Math.floor((full + leafBare) / 2);

    const { bytes } = await fitToBudget(model, budget, new Set([ACTIVITY]));
    const read = await decodeIndexFile(bytes, revivePost);

    expect(full).toBeGreaterThan(budget);
    expect(bytes.length).toBeLessThanOrEqual(budget);
    expect(read.runs.filter((run) => run.group !== LEAF)).toEqual(model.runs.filter((run) => run.group !== LEAF));
    expect(withData(leafRuns(read.runs)).length).toBeLessThan(withData(leafRuns(model.runs)).length);
    expect(leafRuns(read.runs).map(({ entries }) => entries.length)).toEqual(
      leafRuns(model.runs).map(({ entries }) => entries.length),
    );
  });

  it('keeps a leaf’s pointers past every hop’s windowed history, and drops them before the graph', async () => {
    const model = pointersOf(await withLeaf());
    const graphAndLeaf = { ...model, runs: model.runs.filter((run) => run.group !== ACTIVITY) };
    const budget = (await encodeIndexFile(graphAndLeaf)).length;

    const kept = await decodeIndexFile((await fitToBudget(model, budget, new Set([ACTIVITY]))).bytes);
    const tiny = await decodeIndexFile((await fitToBudget(model, 1, new Set([ACTIVITY]))).bytes);

    expect(kept.runs).toEqual(graphAndLeaf.runs);
    expect(tiny.runs).toEqual(graphRuns(model.runs));
  });
});
