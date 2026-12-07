// @vitest-environment node
//
// Shaped like a production first read: 61 followees who follow 423 more, about 485
// members, and a tags stage of 2,300 tag files, most of them one hop-2 bot's. On a phone that stage kept the main
// thread busy 80% of the time with tasks up to 2.2 s (4x CPU throttle, headless Chrome): every view rebuild asked the
// runtime for its status once per member, and every status copied the set of files the fill had tried; and the
// runtime told a whole status for every file request. Later, at 4x, the save after the first sync encoded every record
// it read in one 1.5 s task.
import { buildFollow, buildPost, buildTag, buildUri, buildUser } from 'pubky-social-specs';
import { describe, expect, it } from 'vitest';
import { FakeNetwork } from '../fakeNetwork';
import { answersInTasks, startGapProfile } from '../gapProfile.fixtures';
import { createMemoryStore } from '../memoryStore';
import type { StoreBatch } from '../store.types';
import type { IndexerTransport } from '../transport.types';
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
const BOT = HOP2[0];
const TAG_FILES = 2300;

function network() {
  const net = new FakeNetwork(blake3Hash).addHomeserver(HS);
  const write = (author: string, built: { path: string; body: Uint8Array }) => net.put(author, built.path, built.body);
  for (const user of [SEED, ...HOP1, ...HOP2]) {
    net.addUser(user, HS);
    write(user, buildUser(user, { name: `u${user.slice(0, 6)}` }));
  }
  for (const user of HOP1) write(SEED, buildFollow(SEED, user));
  HOP1.forEach((user, i) => {
    for (let j = 0; j < 7; j += 1) write(user, buildFollow(user, HOP2[(i * 7 + j) % HOP2.length]));
  });
  // A post each from the followees, and the bot's tags on them and on people, as the tags stage fetches.
  const posts = HOP1.map((user) => {
    const post = buildPost(user, { content: `hello from ${user.slice(0, 6)}` });
    write(user, post);
    return buildUri(user, 'post', post.id);
  });
  for (let i = 0; i < TAG_FILES; i += 1) {
    const target = i % 2 === 0 ? posts[i % posts.length] : buildUri(HOP2[1 + (i % 400)], 'user');
    write(BOT, buildTag(BOT, target, `label${i}`));
  }
  return net;
}

/**
 * Encoding text costs the clock a tenth of a microsecond a byte, beside real time, so the index ends a slice after so
 * much of it on any machine; a phone at 4x spends about as long on a byte of a saved file.
 */
const MS_PER_BYTE = 0.0001;

/**
 * Bytes of text encoded in one task, the most of them: the slices the saved index is written in, counted in work, not
 * in this machine's speed. The clock charges each byte; a task ends at the index's `scheduler.yield`, as in a browser,
 * or as an answer comes in (`newTask`).
 */
function encodedPerTask() {
  const realNow = performance.now.bind(performance);
  const realEncode = TextEncoder.prototype.encode;
  const host = globalThis as { scheduler?: unknown };
  const realScheduler = host.scheduler;
  const work = { bytes: 0, inTask: 0, most: 0, yields: 0 };
  TextEncoder.prototype.encode = function encode(this: TextEncoder, input?: string) {
    const out = realEncode.call(this, input);
    work.bytes += out.length;
    work.inTask += out.length;
    work.most = Math.max(work.most, work.inTask);
    return out;
  };
  performance.now = () => realNow() + work.bytes * MS_PER_BYTE;
  const newTask = () => {
    work.inTask = 0;
  };
  host.scheduler = {
    yield: () => {
      newTask();
      work.yields += 1;
      return new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
    },
  };
  const restore = () => {
    TextEncoder.prototype.encode = realEncode;
    performance.now = realNow;
    host.scheduler = realScheduler;
  };
  return { work, newTask, restore };
}

describe('the tags stage of a first read the size of a production network', () => {
  it('keeps the main thread free: no task longer than 50 ms, at most 4 status reports a second', async () => {
    const net = network();
    const memory = createMemoryStore<SocialData>();
    let fillCommits = 0;
    const store = {
      ...memory,
      commit: (batch: StoreBatch<SocialData>) => {
        if (batch.recordData !== undefined && batch.applyRuns === undefined) fillCommits += 1;
        return memory.commit(batch);
      },
    };
    // Every answer comes in a task of its own, as a fetch's does.
    const later = answersInTasks();
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => later(() => net.resolveHomeserver(user)),
      readEvents: (request) => later(() => net.readEvents(request)),
      getPublic: (request) => later(() => net.getPublic(request)),
      indexFiles: net.indexFiles,
    };
    const indexer = createSocialIndexer({ transport, store, now: () => Date.now(), coordination: null });

    // The longest stretch the event loop could not take a turn, while the tags stage runs.
    let inFiles = false;
    let filesStartedAt = 0;
    let filesMs = 0;
    let statusesInFiles = 0;
    let filesSinceTick = false;
    indexer.onStatus((status) => {
      const files = status.progress.stage === 'files';
      if (files) filesSinceTick = true;
      if (files && !inFiles) filesStartedAt = performance.now();
      if (!files && inFiles) filesMs += performance.now() - filesStartedAt;
      inFiles = files;
      if (files) statusesInFiles += 1;
    });
    let last = performance.now();
    let longestGap = 0;
    const probe = setInterval(() => {
      const now = performance.now();
      if (inFiles || filesSinceTick) longestGap = Math.max(longestGap, now - last);
      filesSinceTick = false;
      last = now;
    }, 2);

    const profile = await startGapProfile(25);
    profile.state.measuring = true;
    indexer.start(SEED);
    await indexer.whenSynced();
    clearInterval(probe);
    const explain = await profile.stop();
    if (inFiles) filesMs += performance.now() - filesStartedAt;
    indexer.stop();

    const seconds = Math.max(filesMs / 1000, 0.25);
    // What the test measured, for the record when it fails.
    console.log(
      `tags stage ${filesMs.toFixed(0)} ms, longest gap ${longestGap.toFixed(0)} ms, ${statusesInFiles} status reports, ${fillCommits} fill commits`,
    );
    // What ran in each gap over the limit, the tags stage's or not, so a failure names its long task.
    const gaps = explain(50);
    if (gaps !== '') console.log(gaps);
    expect(filesMs).toBeGreaterThan(0);
    expect(longestGap, gaps).toBeLessThan(50);
    expect(statusesInFiles).toBeLessThanOrEqual(Math.ceil(seconds * 4) + 2);
  }, 120_000);

  it('encodes no more than a slice of the saved index in one task, the whole first read in its first save', async () => {
    const net = network();
    const { work, newTask, restore } = encodedPerTask();
    // Each answer starts a task of its own, as a fetch's does.
    const inTasks = answersInTasks();
    const later = <T>(value: () => Promise<T>) =>
      inTasks(() => {
        newTask();
        return value();
      });
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => later(() => net.resolveHomeserver(user)),
      readEvents: (request) => later(() => net.readEvents(request)),
      getPublic: (request) => later(() => net.getPublic(request)),
      indexFiles: net.indexFiles,
    };
    try {
      const indexer = createSocialIndexer({
        transport,
        store: createMemoryStore<SocialData>(),
        now: () => Date.now(),
        coordination: null,
        options: { savedIndex: true, saveMinIntervalMs: 0 },
      });
      indexer.start(SEED);
      await indexer.whenSynced();
      // The save after the first sync writes every record it read, a fold as the folder has no `hot` yet.
      while (net.indexFiles.files.size === 0) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      indexer.stop();
    } finally {
      restore();
    }
    console.log(`${work.bytes} bytes encoded, ${work.yields} yields, at most ${work.most} in one task`);
    expect([...net.indexFiles.files.keys()].some((path) => path.endsWith('/hot'))).toBe(true);
    // A slice is 8 ms of the clock, 80,000 bytes, and the piece under way at most.
    expect(work.most).toBeLessThan(160_000);
  });
});
