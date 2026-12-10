// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DAY_MS, FOLLOWS, NOW, type Post, postPath, taggedDomain, TAGS } from './crawler.fixtures';
import { FakeNetwork } from './fakeNetwork';
import { createIndexerRuntime } from './indexer';
import { IndexerError } from './indexer.errors';
import { indexState, isFirstRead } from './indexState';
import { createMemoryStore } from './memoryStore';
import { fakeTime } from './runtime.fixtures';
import { createEventLog } from './runtime.log';
import type { RuntimeStatus } from './runtime.types';
import type { IndexerTransport } from './transport.types';

/**
 * alice follows bob and carol, bob follows dave, and alice follows ghost, who publishes no packet. alice, bob and dave
 * are on hs1, carol on hs2. Each but ghost posted once and tagged once.
 */
function world() {
  const network = new FakeNetwork();
  network.addHomeserver('hs1').addHomeserver('hs2');
  for (const user of ['alice', 'bob', 'dave']) network.addUser(user, 'hs1');
  network.addUser('carol', 'hs2');
  for (const follow of ['bob', 'carol', 'ghost']) network.put('alice', `${FOLLOWS}${follow}`);
  network.put('bob', `${FOLLOWS}dave`);
  for (const user of ['alice', 'bob', 'carol', 'dave']) {
    network.putJson(user, postPath(DAY_MS), { text: user });
    network.putJson(user, `${TAGS}${user}`, { text: 'tag' });
  }
  return { network, store: createMemoryStore<Post>(), time: fakeTime(NOW) };
}

type World = ReturnType<typeof world>;

function runtimeOf({ network, store, time }: World, transport: IndexerTransport = network) {
  return createIndexerRuntime({
    transport,
    store,
    domain: taggedDomain,
    now: () => time.clock.now,
    schedule: time.schedule,
  });
}

/** Lookups of `failing` throw, as a relay that does not answer; of everyone when it is `*`. */
const failingLookups = (network: FakeNetwork, failing: string): IndexerTransport => ({
  resolveHomeserver: async (user) => {
    if (user === failing || failing === '*') throw new IndexerError('relays did not answer');
    return network.resolveHomeserver(user);
  },
  readEvents: (request) => network.readEvents(request),
  getPublic: (request) => network.getPublic(request),
  indexFiles: network.indexFiles,
});

// The work an `advance` lets finish yields to the host once a slice of real time is spent, so on a slow host it is
// still yielding when the clock moves on. A frozen slice clock spends none.
beforeEach(() => {
  vi.spyOn(performance, 'now').mockReturnValue(0);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('runtime status: progress', () => {
  it('counts each step against its own users and a share that never goes down, then files, never done past total', async () => {
    const w = world();
    const runtime = runtimeOf(w);
    const seen: RuntimeStatus[] = [];
    runtime.onStatus((status) => seen.push(status));

    runtime.start('alice');
    await w.time.advance(10 * 1000);

    for (const { progress } of seen) {
      for (const count of [...progress.steps, progress.files]) {
        expect(count.done).toBeLessThanOrEqual(count.total);
      }
    }
    const stages = seen.map(({ progress }) => progress.stage).filter((stage, i, all) => stage !== all[i - 1]);
    expect(stages[0]).toBe('users');
    expect(stages[stages.length - 1]).toBe(null);
    // Every step keeps the users it started with, and the share of the sync only grows until it ends.
    const shares = seen.flatMap(({ progress }) => (progress.share === null ? [] : [progress.share]));
    expect(shares.length).toBeGreaterThan(2);
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    expect(shares[shares.length - 1]).toBe(1);
    for (const [before, after] of seen.slice(1).map((status, i) => [seen[i].progress, status.progress] as const)) {
      before.steps.forEach((step, i) => {
        expect(after.steps[i]?.total).toBe(step.total);
        expect(after.steps[i]?.done).toBeGreaterThanOrEqual(step.done);
      });
    }
    const { progress } = runtime.status();
    // The files the window reads waited on are counted with their step, every one tried.
    for (const { files } of progress.steps) if (files !== undefined) expect(files.done).toBe(files.total);
    expect({ ...progress, steps: progress.steps.map(({ done, total }) => ({ done, total })) }).toEqual({
      stage: null,
      asked: false,
      again: false,
      steps: [
        { done: 1, total: 1 },
        { done: 3, total: 3 },
        { done: 1, total: 1 },
      ],
      reach: 3,
      share: null,
      files: { done: 4, total: 4 },
    });
  });

  it('counts the steps a sync never reached as done once it stops following links', async () => {
    const w = world();
    const runtime = createIndexerRuntime({
      transport: w.network,
      store: w.store,
      domain: taggedDomain,
      now: () => w.time.clock.now,
      schedule: w.time.schedule,
      options: { crawler: { hops: 3 } },
    });
    const shares: number[] = [];
    runtime.onStatus(({ progress }) => {
      if (progress.share !== null) shares.push(progress.share);
    });

    runtime.start('alice');
    await w.time.advance(10 * 1000);

    expect(runtime.status().progress.reach).toBe(4);
    expect(runtime.status().progress.steps).toHaveLength(3);
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    expect(shares[shares.length - 1]).toBe(1);
  });

  it('reads the new reach after a change and a hide in the middle of it, from where the store left off', async () => {
    const w = world();
    const near = createIndexerRuntime({
      transport: w.network,
      store: w.store,
      domain: taggedDomain,
      now: () => w.time.clock.now,
      schedule: w.time.schedule,
      options: { crawler: { hops: 1 } },
    });
    near.start('alice');
    await w.time.advance(10 * 1000);
    expect(near.status().progress.steps).toHaveLength(2);
    near.stop();

    // A reach change starts a runtime on the same store; the tab hides while it reads, and comes back.
    const far = runtimeOf(w);
    const shares: Array<number | null> = [];
    far.onStatus(({ progress }) => shares.push(progress.share));
    far.start('alice');
    await w.time.advance(0);
    far.pause();
    await w.time.advance(5 * 1000);
    // Hidden, the tab ended its sync and stepped down: it says what it read, never that a person paused.
    expect(far.status().reader).toBe('none');
    expect(indexState({ ...far.status(), answering: true }, { online: true })).not.toBe('paused');
    far.resume();
    await w.time.advance(10 * 1000);

    expect(far.status()).toMatchObject({ paused: false, firstSyncPending: false });
    expect(far.status().progress.steps.map(({ done, total }) => ({ done, total }))).toEqual([
      { done: 1, total: 1 },
      { done: 3, total: 3 },
      { done: 1, total: 1 },
    ]);
    // Each sync's share only grows; a sync stopped by the hide is followed by a new one from its start.
    const runs: number[][] = [[]];
    for (const share of shares) {
      if (share === null) runs.push([]);
      else runs[runs.length - 1].push(share);
    }
    for (const run of runs) expect(run).toEqual([...run].sort((a, b) => a - b));
    expect(indexState({ ...far.status(), answering: true }, { online: true })).toBe('partial');
    far.stop();
  });

  it('starts an asked sync from nothing, never from the last sync’s whole, even when it reads the limit first', async () => {
    const w = world();
    const runtime = createIndexerRuntime({
      transport: w.network,
      store: w.store,
      domain: taggedDomain,
      now: () => w.time.clock.now,
      schedule: w.time.schedule,
      options: { crawler: { storageLimitBytes: 10_000_000 } },
    });
    runtime.start('alice');
    await w.time.advance(10 * 1000);
    const shares: number[] = [];
    runtime.onStatus(({ progress }) => {
      if (progress.share !== null) shares.push(progress.share);
    });

    await runtime.refresh();

    expect(shares[0]).toBeLessThan(1);
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    runtime.stop();
  });

  it('marks a sync someone asked for', async () => {
    const w = world();
    const runtime = runtimeOf(w);
    runtime.start('alice');
    await w.time.advance(10 * 1000);
    const asked: boolean[] = [];
    runtime.onStatus((status) => {
      if (status.progress.stage === 'users') asked.push(status.progress.asked);
    });

    await runtime.refresh();

    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every(Boolean)).toBe(true);
    expect(runtime.status().progress.asked).toBe(false);
  });
});

describe('runtime status: the store’s history', () => {
  it('says nothing of a first read until the store said whether it synced before', async () => {
    const w = world();
    // No call answers, so no sync ends while the store's meta is read
    const hung: IndexerTransport = {
      resolveHomeserver: () => new Promise(() => undefined),
      readEvents: () => new Promise(() => undefined),
      getPublic: () => new Promise(() => undefined),
      indexFiles: w.network.indexFiles,
    };
    const first = runtimeOf(w, hung);
    first.start('alice');
    expect(first.status().syncedBefore).toBeNull();
    expect(isFirstRead(first.status())).toBe(false);
    await w.time.advance(0);
    expect(first.status().syncedBefore).toBe(false);
    expect(isFirstRead(first.status())).toBe(true);
    first.stop();

    const synced = runtimeOf(w);
    synced.start('alice');
    await w.time.advance(10 * 1000);
    synced.stop();

    const again = runtimeOf(w, hung);
    again.start('alice');
    expect(again.status().syncedBefore).toBeNull();
    expect(isFirstRead(again.status())).toBe(false);
    await w.time.advance(0);
    expect(again.status().syncedBefore).toBe(true);
    again.stop();
  });
});

describe('runtime status: homeservers', () => {
  it('keeps each homeserver’s users, last read, median time, last error and backoff', async () => {
    const w = world();
    w.network.setDown('hs2', true);
    const runtime = runtimeOf(w);
    runtime.start('alice');
    await w.time.advance(10 * 1000);

    const [hs1, hs2] = runtime.homeservers();
    expect(hs1).toMatchObject({ homeserver: 'hs1', users: 3, answering: true, lastError: null, backoffUntil: null });
    expect(hs1.lastReadAt).toBeGreaterThanOrEqual(NOW);
    // The fake answers at once.
    expect(hs1.medianMs).toBe(0);
    expect(hs2).toMatchObject({
      homeserver: 'hs2',
      users: 1,
      lastReadAt: null,
      answering: false,
      lastError: 'homeserver hs2 is unreachable',
      medianMs: null,
    });
    expect(hs2.backoffUntil).toBeGreaterThan(NOW);
  });

  it('logs a homeserver once when it fails and once when it answers again, whatever its requests', async () => {
    const w = world();
    w.network.setDown('hs2', true);
    const runtime = runtimeOf(w);
    runtime.start('alice');
    await w.time.advance(10 * 1000);
    await w.time.advance(2 * 60 * 1000);
    w.network.setDown('hs2', false);
    await w.time.advance(30 * 60 * 1000);

    const hs2 = runtime
      .log()
      .filter((entry) => 'homeserver' in entry && entry.homeserver === 'hs2' && entry.kind.startsWith('homeserver.'))
      .map(({ kind }) => kind);
    expect(hs2).toEqual(['homeserver.failed', 'homeserver.ok']);
    expect(runtime.homeservers()[1]).toMatchObject({ answering: true, backoffUntil: null });
  });
});

describe('runtime status: missing users', () => {
  it('names each user nothing could be read of, with why and when', async () => {
    const w = world();
    w.network.setDown('hs2', true);
    const runtime = runtimeOf(w, failingLookups(w.network, 'bob'));
    runtime.start('alice');
    await w.time.advance(10 * 1000);

    const byUser = new Map(runtime.missing().map((entry) => [entry.user, entry]));
    expect(byUser.get('ghost')).toEqual({
      user: 'ghost',
      reason: 'noPacket',
      homeserver: null,
      error: null,
      triedAt: expect.any(Number),
      retryAt: expect.any(Number),
    });
    expect(byUser.get('bob')).toMatchObject({ reason: 'lookupFailed', error: 'relays did not answer' });
    expect(byUser.get('carol')).toMatchObject({
      reason: 'homeserverFailing',
      homeserver: 'hs2',
      error: 'homeserver hs2 is unreachable',
    });
    expect(byUser.size).toBe(3);
    expect(runtime.status().missingUsers).toBe(3);
  });

  it('looks up a key with no packet again a minute later, then twice as long after each miss, and at once when asked', async () => {
    const w = world();
    const asked: number[] = [];
    const transport: IndexerTransport = {
      ...w.network,
      resolveHomeserver: (user) => {
        if (user === 'ghost') asked.push(w.time.clock.now - NOW);
        return w.network.resolveHomeserver(user);
      },
      readEvents: (request) => w.network.readEvents(request),
      getPublic: (request) => w.network.getPublic(request),
      indexFiles: w.network.indexFiles,
    };
    const runtime = runtimeOf(w, transport);
    runtime.start('alice');
    await w.time.advance(10 * 1000);
    const first = runtime.missing().find(({ user }) => user === 'ghost');
    expect(first).toMatchObject({ reason: 'noPacket', retryAt: (first?.triedAt ?? 0) + 60 * 1000 });

    // A scope sync runs every minute; the ghost is asked at 0, past 1, past 1 + 2 and past 1 + 2 + 4 minutes.
    await w.time.advance(10 * 60 * 1000);
    const minutes = asked.map((ms) => Math.floor(ms / 60_000));
    expect(minutes).toHaveLength(4);
    expect(minutes[1] - minutes[0]).toBeGreaterThanOrEqual(1);
    expect(minutes[2] - minutes[1]).toBeGreaterThanOrEqual(2);
    expect(minutes[3] - minutes[2]).toBeGreaterThanOrEqual(4);
    const later = runtime.missing().find(({ user }) => user === 'ghost');
    expect((later?.retryAt ?? 0) - (later?.triedAt ?? 0)).toBe(8 * 60 * 1000);

    await runtime.retry(['ghost']);
    expect(asked).toHaveLength(5);
  });

  it('tries a user again at once when asked, past their homeserver’s backoff, and forgets them once read', async () => {
    const w = world();
    w.network.setDown('hs2', true);
    const runtime = runtimeOf(w);
    runtime.start('alice');
    await w.time.advance(10 * 1000);
    expect(runtime.missing().map(({ user }) => user)).toContain('carol');
    w.network.setDown('hs2', false);

    // A refresh waits out the backoff: nothing is asked.
    await runtime.refresh(['carol']);
    expect(runtime.missing().map(({ user }) => user)).toContain('carol');

    await runtime.retry(['carol']);
    expect(runtime.missing().map(({ user }) => user)).toEqual(['ghost']);
  });

  it('keeps who the last sync missed for the next session, which says so until its own first sync ends', async () => {
    const w = world();
    w.network.setDown('hs2', true);
    const before = runtimeOf(w);
    before.start('alice');
    await w.time.advance(10 * 1000);
    expect(
      before
        .missing()
        .map(({ user }) => user)
        .sort(),
    ).toEqual(['carol', 'ghost']);
    before.stop();

    // The next session's first sync cannot end: every call hangs.
    const asked: string[] = [];
    const hung: IndexerTransport = {
      resolveHomeserver: (user) => {
        asked.push(user);
        return new Promise(() => undefined);
      },
      readEvents: () => new Promise(() => undefined),
      getPublic: () => new Promise(() => undefined),
      indexFiles: w.network.indexFiles,
    };
    const after = runtimeOf(w, hung);
    after.start('alice');
    await w.time.advance(1000);

    expect(
      after
        .missing()
        .map(({ user }) => user)
        .sort(),
    ).toEqual(['carol', 'ghost']);
    expect(after.status()).toMatchObject({
      firstSyncPending: true,
      missingUsers: 2,
      unresolvedUsers: ['ghost'],
      failedHomeservers: ['hs2'],
    });
    expect(indexState({ ...after.status(), answering: true }, { online: true })).toBe('partial');
    // The ghost's wait carries over: the new session does not look them up before it is over.
    expect(asked).not.toContain('ghost');
    after.stop();
  });

  it('leaves an excluded user out of who is missing at once, and names them again once no longer excluded', async () => {
    const w = world();
    const runtime = runtimeOf(w);
    runtime.start('alice');
    await w.time.advance(10 * 1000);
    expect(runtime.missing().map(({ user }) => user)).toEqual(['ghost']);
    const seen: RuntimeStatus[] = [];
    runtime.onStatus((status) => seen.push(status));

    runtime.setExcluded(['ghost']);

    expect(runtime.missing()).toEqual([]);
    expect(seen.at(-1)).toMatchObject({ missingUsers: 0, unresolvedUsers: [], failedHomeservers: [] });

    runtime.setExcluded([]);

    expect(runtime.missing().map(({ user }) => user)).toEqual(['ghost']);
    expect(runtime.status()).toMatchObject({ missingUsers: 1, unresolvedUsers: ['ghost'] });
  });
});

describe('runtime status: offline', () => {
  it('says a sync reached nothing only when no homeserver and no resolver answered', async () => {
    const w = world();
    let resolvers = w.network as IndexerTransport;
    const transport: IndexerTransport = {
      ...failingLookups(w.network, 'none'),
      resolveHomeserver: (user) => resolvers.resolveHomeserver(user),
    };
    const runtime = runtimeOf(w, transport);
    runtime.start('alice');
    await w.time.advance(10 * 1000);
    expect(runtime.status().networkUnreachable).toBe(false);

    w.network.setDown('hs1', true);
    w.network.setDown('hs2', true);
    // ghost has no packet, so each sync asks for it: the resolvers' miss is an answer.
    await w.time.advance(2 * 60 * 1000);
    expect(runtime.status().networkUnreachable).toBe(false);

    resolvers = failingLookups(w.network, '*');
    await w.time.advance(2 * 60 * 1000);
    expect(runtime.status().networkUnreachable).toBe(true);
  });
});

describe('runtime log', () => {
  it('logs a sync from its start to its end with what it read, and a fill once', async () => {
    const w = world();
    const runtime = runtimeOf(w);
    runtime.start('alice');
    await w.time.advance(10 * 1000);

    const kinds = runtime.log().map(({ kind }) => kind);
    expect(kinds.filter((kind) => kind === 'sync.started')).toHaveLength(1);
    expect(kinds.indexOf('sync.started')).toBeLessThan(kinds.indexOf('sync.ended'));
    expect(runtime.log().find(({ kind }) => kind === 'sync.ended')).toMatchObject({
      ok: true,
      people: 4,
      homeservers: 2,
      failedHomeservers: 0,
      unresolvedUsers: 1,
    });
    expect(runtime.log().find(({ kind }) => kind === 'fill.ended')).toMatchObject({ fetched: 4, remaining: 0 });
    const seqs = runtime.log().map(({ seq }) => seq);
    expect(seqs).toEqual(seqs.map((_, i) => seqs[0] + i));
  });

  it('logs the files a fill could not get once per homeserver, however many', async () => {
    const w = world();
    for (const user of ['alice', 'bob', 'dave']) w.network.overrideFile(user, `${TAGS}${user}`, null);
    w.network.overrideFile('carol', `${TAGS}carol`, new TextEncoder().encode('{"text":"other"}'));
    const runtime = runtimeOf(w);
    runtime.start('alice');
    await w.time.advance(10 * 1000);

    const files = runtime.log().filter(({ kind }) => kind.startsWith('file.'));
    expect(files).toEqual([
      expect.objectContaining({ kind: 'file.missing', homeserver: 'hs1', files: 3 }),
      expect.objectContaining({ kind: 'file.mismatch', homeserver: 'hs2', files: 1 }),
    ]);
  });

  it('keeps the newest entries up to its capacity, in order, and tells subscribers each one', () => {
    let at = 0;
    const log = createEventLog(() => (at += 1), 3);
    const heard: number[] = [];
    log.subscribe(({ seq }) => heard.push(seq));
    for (let scopes = 1; scopes <= 5; scopes += 1) log.add({ kind: 'evicted', scopes });

    expect(log.entries()).toEqual([
      { kind: 'evicted', scopes: 3, seq: 2, at: 3 },
      { kind: 'evicted', scopes: 4, seq: 3, at: 4 },
      { kind: 'evicted', scopes: 5, seq: 4, at: 5 },
    ]);
    expect(heard).toEqual([0, 1, 2, 3, 4]);
  });

  it('stays bounded through many syncs', async () => {
    const w = world();
    w.network.setDown('hs2', true);
    const runtime = runtimeOf(w);
    runtime.start('alice');
    for (let i = 0; i < 300; i += 1) await w.time.advance(61 * 1000);
    expect(runtime.log().length).toBe(500);
  });
});

describe('runtime diagnostics', () => {
  it('is plain JSON with the status, homeservers, missing users and log', async () => {
    const w = world();
    w.network.setDown('hs2', true);
    const runtime = runtimeOf(w);
    runtime.start('alice');
    await w.time.advance(10 * 1000);

    const diagnostics = runtime.diagnostics();
    expect(JSON.parse(JSON.stringify(diagnostics))).toEqual(diagnostics);
    expect(diagnostics.status).toMatchObject({ seed: 'alice', reader: 'this', lastError: null });
    expect(diagnostics.formats).toEqual({
      storeGeneration: expect.any(Number),
      tabProtocol: expect.any(Number),
      savedFormat: expect.any(Number),
    });
    expect(diagnostics.homeservers.map(({ homeserver }) => homeserver)).toEqual(['hs1', 'hs2']);
    expect(diagnostics.missing.map(({ user }) => user).sort()).toEqual(['carol', 'ghost']);
    expect(diagnostics.log).toEqual(runtime.log());
  });
});
