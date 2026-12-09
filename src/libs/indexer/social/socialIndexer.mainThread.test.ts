// @vitest-environment node
//
// A first read and a periodic sync the size of a production network keep the main thread free. Shaped like the
// recorded one: 61 followees who follow 423 more, a few posts each, and a tags stage of 2,300 tag files, most of them one
// hop-2 bot's. Work is counted, not timed (`workCount.fixtures.ts`), so the verdict is the same on any machine.
import { buildFollow, buildPost, buildTag, buildUri, buildUser } from 'pubky-social-specs';
import { describe, expect, it, vi } from 'vitest';
import { FakeNetwork } from '../fakeNetwork';
import { createMemoryStore } from '../memoryStore';
import type { IndexStore, ScopeKey } from '../store.types';
import type { IndexerTransport } from '../transport.types';
import { answersInTasks, LONG_TASK_OPS, workPerTurn } from '../workCount.fixtures';
import { createSocialDomain } from './social.domain';
import { blake3Hash } from './social.fixtures';
import type { SocialData } from './social.types';
import { createSocialIndexer } from './socialIndexer';

/** Turns the index's slicing off, for the run that shows the bound catches a task left whole. */
const slicing = vi.hoisted(() => ({ off: false }));
vi.mock('../concurrency', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../concurrency')>();
  return { ...actual, yieldIfSpent: () => (slicing.off ? Promise.resolve() : actual.yieldIfSpent()) };
});

const Z32 = 'ybndrfg8ejkmcpqxot1uwisza345h769';

/** A well-formed public key, the z-base-32 of 32 bytes made from `n`. */
function keyOf(n: number): string {
  const bytes = new Uint8Array(32);
  let x = (n + 1) * 2654435761;
  for (let i = 0; i < 32; i += 1) {
    x = (x * 1103515245 + 12345) % 2147483648;
    bytes[i] = x & 255;
  }
  let out = '';
  let held = 0;
  let bits = 0;
  for (const byte of bytes) {
    held = (held << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += Z32[(held >> bits) & 31];
    }
    held &= (1 << bits) - 1;
  }
  return bits > 0 ? out + Z32[(held << (5 - bits)) & 31] : out;
}

const HS = 'hs1';
const SEED = keyOf(0);
const HOP1 = Array.from({ length: 61 }, (_, i) => keyOf(1 + i));
const HOP2 = Array.from({ length: 423 }, (_, i) => keyOf(100 + i));
const MEMBERS = 1 + HOP1.length + HOP2.length;
const BOT = HOP2[0];
const POSTS_EACH = 8;
const TAG_FILES = 2300;
const PER_SECOND = 4;

function network() {
  const net = new FakeNetwork(blake3Hash).addHomeserver(HS);
  const write = (author: string, built: { path: string; body: Uint8Array }) => net.put(author, built.path, built.body);
  for (const user of [SEED, ...HOP1, ...HOP2]) {
    net.addUser(user, HS);
    write(user, buildUser(user, { name: `u${user.slice(0, 6)}` }));
    for (let i = 0; i < POSTS_EACH; i += 1)
      write(user, buildPost(user, { content: `post ${i} from ${user.slice(0, 6)}` }));
  }
  for (const user of HOP1) write(SEED, buildFollow(SEED, user));
  HOP1.forEach((user, i) => {
    for (let j = 0; j < 7; j += 1) write(user, buildFollow(user, HOP2[(i * 7 + j) % HOP2.length]));
  });
  for (let i = 0; i < TAG_FILES; i += 1) {
    const target = buildUri(i % 2 === 0 ? HOP1[i % HOP1.length] : HOP2[1 + (i % 400)], 'user');
    write(BOT, buildTag(BOT, target, `label${i}`));
  }
  return net;
}

/**
 * A first read of the network, then, unless `firstOnly`, a periodic sync that finds nothing new. The store answers in
 * a task of its own, as IndexedDB does, or with `storeInline` within the task, as the memory store of visitor mode does.
 */
async function run({ firstOnly = false, storeInline = false } = {}) {
  const net = network();
  const memory = createMemoryStore<SocialData>();
  const activityGroup = createSocialDomain().activityGroup;
  // Scope entries read, by group: what a quiet sync must not spend on every member.
  const read = { activity: 0, other: 0 };
  const count = (scopes: readonly ScopeKey[]) => {
    for (const { group } of scopes) read[group === activityGroup ? 'activity' : 'other'] += 1;
  };
  const work = workPerTurn();
  // Every answer comes in a task of its own, as a fetch's does and an IndexedDB request's.
  const later = answersInTasks();
  // Store calls by name: a quiet sync must not make one per member.
  const calls = new Map<string, number>();
  const inTask: IndexStore<SocialData> = new Proxy(memory, {
    get: (target, name) => {
      const call = Reflect.get(target, name);
      if (typeof call !== 'function') return call;
      return (...args: unknown[]) => {
        work.uncounted(() => calls.set(String(name), (calls.get(String(name)) ?? 0) + 1));
        return storeInline ? call(...args) : later(() => call(...args), 0);
      };
    },
  });
  const store: IndexStore<SocialData> = {
    ...inTask,
    readScope: (scope) => {
      count([scope]);
      return inTask.readScope(scope);
    },
    readPaths: (scope, paths) => {
      count([scope]);
      return inTask.readPaths(scope, paths);
    },
  };
  // The network's own work runs elsewhere in a browser.
  const transport: IndexerTransport = {
    resolveHomeserver: (user) => later(() => work.uncounted(() => net.resolveHomeserver(user))),
    readEvents: (request) => later(() => work.uncounted(() => net.readEvents(request))),
    getPublic: (request) => later(() => work.uncounted(() => net.getPublic(request))),
    indexFiles: net.indexFiles,
  };
  try {
    const indexer = createSocialIndexer({ transport, store, now: () => Date.now(), coordination: null });
    let statuses = 0;
    let changes = 0;
    indexer.onStatus(() => {
      statuses += 1;
    });
    indexer.onChange(() => {
      changes += 1;
    });

    const startedAt = Date.now();
    indexer.start(SEED);
    await indexer.whenSynced();
    const first = {
      ms: Date.now() - startedAt,
      mostOps: work.turns.most,
      ops: work.work.ops,
      turns: work.turns.count,
      statuses,
      changes,
    };
    const members = indexer.view().authors.length;
    if (firstOnly) {
      indexer.stop();
      return { first, members, sync: null, calls: {} };
    }

    work.turns.most = 0;
    statuses = 0;
    changes = 0;
    read.activity = 0;
    read.other = 0;
    calls.clear();
    const syncAt = Date.now();
    await indexer.refresh();
    // Its changes and statuses come within the notification period.
    await new Promise((resolve) => setTimeout(resolve, 600));
    const sync = { ms: Date.now() - syncAt, mostOps: work.turns.most, statuses, changes, read: { ...read } };
    indexer.stop();
    return { first, sync, members, calls: Object.fromEntries(calls) };
  } finally {
    work.stop();
  }
}

const seconds = (ms: number) => Math.max(ms / 1000, 0.25);

describe('the main thread through a first read and a periodic sync the size of a production network', () => {
  it('runs no task over 50 ms of work, tells at most 4 statuses and changes a second, and a quiet sync reads no member whole', async () => {
    const { first, sync, members, calls } = await run();

    console.log(JSON.stringify({ first, sync, calls, longTaskOps: LONG_TASK_OPS }));
    expect(members).toBe(MEMBERS);
    expect(first.mostOps).toBeLessThan(LONG_TASK_OPS);
    expect(first.statuses).toBeLessThanOrEqual(Math.ceil(seconds(first.ms) * PER_SECOND) + 2);
    expect(first.changes).toBeLessThanOrEqual(Math.ceil(seconds(first.ms) * PER_SECOND) + 2);
    expect(sync?.mostOps).toBeLessThan(LONG_TASK_OPS);
    expect(sync?.statuses).toBeLessThanOrEqual(Math.ceil(seconds(sync?.ms ?? 0) * PER_SECOND) + 2);
    // Nothing new: no change, no member's activity read, and graphs read for the hops alone, not for every member.
    expect(sync?.changes).toBe(0);
    expect(sync?.read.activity).toBe(0);
    expect(sync?.read.other).toBeLessThan(MEMBERS / 4);
    const storeCalls = Object.values(calls).reduce((sum, n) => sum + n, 0);
    expect(storeCalls).toBeLessThan(MEMBERS / 2);
  }, 120_000);

  it('keeps every turn under the bound by slicing alone when the store answers within the task', async () => {
    const { first } = await run({ firstOnly: true, storeInline: true });

    console.log(JSON.stringify({ inline: first, longTaskOps: LONG_TASK_OPS }));
    expect(first.mostOps).toBeLessThan(LONG_TASK_OPS);
  }, 120_000);

  it('would fail an index that never yields: with the store answering within the task, a turn runs over the bound', async () => {
    slicing.off = true;
    try {
      const { first } = await run({ firstOnly: true, storeInline: true });

      console.log(JSON.stringify({ unsliced: first, longTaskOps: LONG_TASK_OPS }));
      expect(first.mostOps).toBeGreaterThan(LONG_TASK_OPS);
    } finally {
      slicing.off = false;
    }
  }, 120_000);
});
