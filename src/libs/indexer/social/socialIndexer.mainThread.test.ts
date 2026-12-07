// @vitest-environment node
//
// A first read and a periodic sync the size of a production network keep the main thread free. Shaped like the
// recorded one: 61 followees who follow 423 more, a post each, and a tags stage of 2,300 tag files, most of them one
// hop-2 bot's. Unthrottled Node is about 4 to 6 times a phone, so 50 ms here is the most a phone could take.
import { buildFollow, buildPost, buildTag, buildUri, buildUser } from 'pubky-social-specs';
import { describe, expect, it } from 'vitest';
import { FakeNetwork } from '../fakeNetwork';
import { startGapProfile } from '../gapProfile.fixtures';
import { createMemoryStore } from '../memoryStore';
import type { IndexStore, ScopeKey } from '../store.types';
import type { IndexerTransport } from '../transport.types';
import { createSocialDomain } from './social.domain';
import { blake3Hash } from './social.fixtures';
import type { SocialData } from './social.types';
import { createSocialIndexer } from './socialIndexer';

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
const TAG_FILES = 2300;
const GAP_MS = 50;
const PER_SECOND = 4;

function network() {
  const net = new FakeNetwork(blake3Hash).addHomeserver(HS);
  const write = (author: string, built: { path: string; body: Uint8Array }) => net.put(author, built.path, built.body);
  for (const user of [SEED, ...HOP1, ...HOP2]) {
    net.addUser(user, HS);
    write(user, buildUser(user, { name: `u${user.slice(0, 6)}` }));
    write(user, buildPost(user, { content: `hello from ${user.slice(0, 6)}` }));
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

describe('the main thread through a first read and a periodic sync the size of a production network', () => {
  it('runs no task over 50 ms, tells at most 4 statuses and changes a second, and a quiet sync reads no member whole', async () => {
    const net = network();
    const memory = createMemoryStore<SocialData>();
    const activityGroup = createSocialDomain().activityGroup;
    // Scope entries read, by group: what a quiet sync must not spend on every member.
    const read = { activity: 0, other: 0 };
    const count = (scopes: readonly ScopeKey[]) => {
      for (const { group } of scopes) read[group === activityGroup ? 'activity' : 'other'] += 1;
    };
    // Every answer comes in a task of its own, as a fetch's does and an IndexedDB request's. Node runs every due timer
    // in one turn of its loop, where a browser runs each as a task, so due answers are handed over one per turn: the
    // probe then sees the tasks a browser would.
    const due: Array<() => void> = [];
    const handOver = () => {
      due.shift()?.();
      if (due.length > 0) setImmediate(handOver);
    };
    const later = <T>(value: () => Promise<T>, ms = 1) =>
      new Promise<T>((resolve, reject) =>
        setTimeout(() => {
          due.push(() => void value().then(resolve, reject));
          if (due.length === 1) setImmediate(handOver);
        }, ms),
      );
    // Store calls by name: a quiet sync must not make one per member.
    const calls = new Map<string, number>();
    const inTask: IndexStore<SocialData> = new Proxy(memory, {
      get: (target, name) => {
        const call = Reflect.get(target, name);
        if (typeof call !== 'function') return call;
        return (...args: unknown[]) => {
          calls.set(String(name), (calls.get(String(name)) ?? 0) + 1);
          return later(() => call(...args), 0);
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
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => later(() => net.resolveHomeserver(user)),
      readEvents: (request) => later(() => net.readEvents(request)),
      getPublic: (request) => later(() => net.getPublic(request)),
      indexFiles: net.indexFiles,
    };
    const indexer = createSocialIndexer({ transport, store, now: () => Date.now(), coordination: null });
    let statuses = 0;
    let changes = 0;
    indexer.onStatus(() => {
      statuses += 1;
    });
    indexer.onChange(() => {
      changes += 1;
    });
    const probe = await startGapProfile(GAP_MS / 2);

    probe.state.measuring = true;
    const startedAt = performance.now();
    indexer.start(SEED);
    await indexer.whenSynced();
    const firstMs = performance.now() - startedAt;
    const first = { gap: probe.state.longest, statuses, changes };

    probe.state.longest = 0;
    statuses = 0;
    changes = 0;
    read.activity = 0;
    read.other = 0;
    calls.clear();
    const syncAt = performance.now();
    await indexer.refresh();
    // Its changes and statuses come within the notification period.
    await new Promise((resolve) => setTimeout(resolve, 600));
    const syncMs = performance.now() - syncAt;
    const explain = await probe.stop();
    indexer.stop();

    const seconds = (ms: number) => Math.max(ms / 1000, 0.25);
    console.log(
      `first read ${firstMs.toFixed(0)} ms, longest gap ${first.gap.toFixed(0)} ms, ${first.statuses} statuses, ${first.changes} changes; ` +
        `quiet sync ${syncMs.toFixed(0)} ms, longest gap ${probe.state.longest.toFixed(0)} ms, ${statuses} statuses, ${changes} changes, scopes read ${JSON.stringify(read)}, store calls ${JSON.stringify(Object.fromEntries(calls))}`,
    );
    // What ran in each gap over the limit, so a failure names its long task.
    const gaps = explain(GAP_MS);
    if (gaps !== '') console.log(gaps);
    expect(indexer.view().authors.length).toBe(MEMBERS);
    expect(first.gap, gaps).toBeLessThan(GAP_MS);
    expect(first.statuses).toBeLessThanOrEqual(Math.ceil(seconds(firstMs) * PER_SECOND) + 2);
    expect(first.changes).toBeLessThanOrEqual(Math.ceil(seconds(firstMs) * PER_SECOND) + 2);
    expect(probe.state.longest, gaps).toBeLessThan(GAP_MS);
    expect(statuses).toBeLessThanOrEqual(Math.ceil(seconds(syncMs) * PER_SECOND) + 2);
    // Nothing new: no change, no member's activity read, and graphs read for the hops alone, not for every member.
    expect(changes).toBe(0);
    expect(read.activity).toBe(0);
    expect(read.other).toBeLessThan(MEMBERS / 4);
    const storeCalls = [...calls.values()].reduce((sum, n) => sum + n, 0);
    expect(storeCalls).toBeLessThan(MEMBERS / 2);
  }, 120_000);
});
