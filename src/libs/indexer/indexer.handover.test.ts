// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DAY_MS, FOLLOWS, NOW, type Post, postPath, testDomain } from './crawler.fixtures';
import { FakeNetwork, isMarkCheck } from './fakeNetwork';
import { createIndexerRuntime } from './indexer';
import { IndexerAbortedError } from './indexer.errors';
import { indexState } from './indexState';
import { createMemoryStore } from './memoryStore';
import { createTabs, fakeTime, settle, tracked, type TrackedRead } from './runtime.fixtures';
import type { Coordination, RuntimeOptions } from './runtime.types';
import type { IndexStore } from './store.types';
import type { IndexerTransport, ReadEventsRequest } from './transport.types';

const REPORT = 1000;
const INTERVAL = 60 * 1000;

/** What a promise settled with so far: `pending`, `resolved`, or the error. */
function outcome(promise: Promise<unknown>): { value: unknown } {
  const seen: { value: unknown } = { value: 'pending' };
  promise.then(
    () => {
      seen.value = 'resolved';
    },
    (error: unknown) => {
      seen.value = error;
    },
  );
  return seen;
}

/** Holds the next stream read naming a user until it is let through, or until its signal fires, as a fetch does. */
class GatedNetwork extends FakeNetwork {
  private held: string | null = null;
  private release: (() => void) | null = null;

  hold(user: string): void {
    this.held = user;
  }

  get holding(): boolean {
    return this.release !== null;
  }

  letThrough(): void {
    const release = this.release;
    this.release = null;
    release?.();
  }

  override async readEvents(request: ReadEventsRequest) {
    if (this.held !== null && request.users.some(({ user }) => user === this.held)) {
      this.held = null;
      await new Promise<void>((resolve, reject) => {
        this.release = resolve;
        request.signal?.addEventListener(
          'abort',
          () => {
            this.release = null;
            reject(new Error('read aborted'));
          },
          { once: true },
        );
      });
    }
    return super.readEvents(request);
  }
}

/** alice follows bob; carol is outside her scope. Everyone but alice posted once. */
function world() {
  const network = new GatedNetwork().addHomeserver('hs1');
  for (const user of ['alice', 'bob', 'carol']) network.addUser(user, 'hs1');
  network.put('alice', `${FOLLOWS}bob`);
  for (const user of ['bob', 'carol']) network.putJson(user, postPath(DAY_MS), { text: user });
  return { network, store: createMemoryStore<Post>(), time: fakeTime(NOW) };
}

type World = ReturnType<typeof world>;

/** A tab's runtime over the world, its stream reads tracked; each read reports `bodyBytes` received when given. */
function tabOf(w: World, coordination?: Coordination, bodyBytes?: number) {
  const { transport, state } = tracked(w.network);
  const measured: IndexerTransport = {
    ...transport,
    readEvents: async (request) => {
      const events = await transport.readEvents(request);
      if (bodyBytes !== undefined) request.onReceived?.(bodyBytes);
      return events;
    },
  };
  const runtime = createIndexerRuntime({
    transport: measured,
    store: w.store,
    domain: testDomain,
    now: () => w.time.clock.now,
    schedule: w.time.schedule,
    coordination,
  });
  return { runtime, state };
}

const scopeSyncs = (reads: readonly TrackedRead[]) =>
  reads.filter(
    (read) => !read.reverse && !isMarkCheck(read) && read.paths.includes(FOLLOWS) && read.users.includes('alice'),
  ).length;

/** A store whose commits wait while held, as a slow IndexedDB transaction does: an abort does not end one. */
function slowCommits<D>(store: IndexStore<D>) {
  const gate = { held: false, waiting: [] as Array<() => void> };
  const slow = new Proxy(store, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver) as unknown;
      if (key !== 'commit' || typeof value !== 'function')
        return typeof value === 'function' ? value.bind(target) : value;
      return async (...args: unknown[]) => {
        if (gate.held) await new Promise<void>((resolve) => gate.waiting.push(resolve));
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
  const release = () => {
    gate.held = false;
    gate.waiting.splice(0).forEach((resume) => resume());
  };
  return { store: slow, gate, release };
}

const stateOf = (tab: ReturnType<typeof tabOf>) =>
  indexState({ ...tab.runtime.status(), answering: true }, { online: true });

describe('handing the lock on', () => {
  it('reads again at once in a tab that resumes before its step down ended, never waiting for itself', async () => {
    const w = world();
    const tab = tabOf(w, createTabs().join());
    tab.runtime.start('alice');
    await settle();
    w.network.hold('carol');
    const carol = tab.runtime.ensureUser('carol');
    await settle();
    expect(w.network.holding).toBe(true);

    // Hidden and shown again while a request someone waits for still runs: the tab holds its own lock all along.
    tab.runtime.pause();
    await settle();
    expect(tab.runtime.status()).toMatchObject({ reader: 'none', paused: true });
    tab.runtime.resume();
    await settle();
    expect(w.network.holding).toBe(true);
    expect(tab.runtime.status().reader).toBe('this');
    expect(stateOf(tab)).not.toBe('paused');

    w.network.letThrough();
    await carol;
    tab.runtime.stop();
  });

  it('lets the next runtime of the tab read at once after a stop, as a change of settings does', async () => {
    const w = world();
    const tabs = createTabs();
    const before = tabOf(w, tabs.join());
    before.runtime.start('alice');
    await settle();
    w.network.hold('carol');
    const carol = before.runtime.ensureUser('carol').catch((error: unknown) => error);
    await settle();
    expect(w.network.holding).toBe(true);

    before.runtime.stop();
    const after = tabOf(w, tabs.join());
    after.runtime.start('alice');
    await settle();
    expect(after.runtime.status().reader).toBe('this');
    expect(await carol).toBeInstanceOf(Error);
    after.runtime.stop();
  });

  it('ends its scope sync before handing over when the reading tab is hidden, answering the other tab meanwhile', async () => {
    const w = world();
    const tabs = createTabs();
    const first = tabOf(w, tabs.join());
    const second = tabOf(w, tabs.join());
    w.network.hold('bob');
    first.runtime.start('alice');
    second.runtime.start('alice');
    await settle();
    expect(w.network.holding).toBe(true);
    expect(second.runtime.status().reader).toBe('tab');

    first.runtime.pause();
    await settle();
    // The held read is waited for, never aborted: the first tab still reads, for both.
    expect(w.network.holding).toBe(true);
    expect(second.runtime.status().reader).toBe('tab');
    await second.runtime.ensureUser('carol');
    expect(first.state.reads.some(({ users }) => users.includes('carol'))).toBe(true);
    expect(second.state.reads).toEqual([]);

    w.network.letThrough();
    await w.time.advance(REPORT);
    expect(second.runtime.status().reader).toBe('this');
    expect(first.runtime.status().reader).toBe('tab');
    // The sync it ended is the store's last: the second tab does not read it all again.
    expect(scopeSyncs(first.state.reads)).toBe(1);
    expect(scopeSyncs(second.state.reads)).toBe(0);
    expect(second.runtime.status()).toMatchObject({ firstSyncPending: false });
    for (const tab of [first, second]) tab.runtime.stop();
  });

  it('settles a sync asked of a reading tab hidden meanwhile once that sync ends, there', async () => {
    const w = world();
    const tabs = createTabs();
    const first = tabOf(w, tabs.join());
    const second = tabOf(w, tabs.join());
    first.runtime.start('alice');
    second.runtime.start('alice');
    await settle();
    w.network.hold('bob');
    const asked = first.runtime.refresh();
    await settle();
    expect(w.network.holding).toBe(true);

    first.runtime.pause();
    await settle();
    w.network.letThrough();
    await asked;
    expect(scopeSyncs(first.state.reads)).toBe(2);
    await w.time.advance(REPORT);
    expect(second.runtime.status().reader).toBe('this');
    for (const tab of [first, second]) tab.runtime.stop();
  });
});

describe('one tab alone', () => {
  /** Each control of the Network page that restarts the runtime, and a reload, as a new runtime of the same tab. */
  const RESTARTS: Array<[name: string, options: Partial<RuntimeOptions>, fresh: boolean]> = [
    ['reach', { crawler: { hops: 1 } }, false],
    ['history', { crawler: { windowDays: 7 } }, false],
    ['storage limit', { crawler: { storageLimitBytes: 50_000 } }, false],
    ['saved copy', { savedIndex: true }, false],
    ['a reload', {}, false],
    ['clear', {}, true],
  ];

  it.each(RESTARTS)(
    'reads at once after %s, while the stopped runtime still waits on a commit',
    async (_name, options, fresh) => {
      const w = world();
      const slow = slowCommits(w.store);
      const tabs = createTabs();
      const runtimeOn = (store: IndexStore<Post>, runOptions: Partial<RuntimeOptions>) =>
        createIndexerRuntime({
          transport: w.network,
          store,
          domain: testDomain,
          now: () => w.time.clock.now,
          schedule: w.time.schedule,
          coordination: tabs.join(),
          options: runOptions,
        });
      const before = runtimeOn(slow.store, {});
      slow.gate.held = true;
      before.start('alice');
      await settle();
      expect(slow.gate.waiting.length).toBeGreaterThan(0);

      before.stop();
      const after = runtimeOn(fresh ? createMemoryStore<Post>() : slow.store, options);
      after.start('alice');
      await settle();
      expect(after.status().reader).toBe('this');
      expect(indexState({ ...after.status(), answering: true }, { online: true })).not.toBe('paused');

      slow.release();
      await w.time.advance(REPORT);
      expect(after.status()).toMatchObject({ reader: 'this', firstSyncPending: false });
      after.stop();
    },
  );

  it('reads again at once when shown after being hidden in the middle of a sync', async () => {
    const w = world();
    const slow = slowCommits(w.store);
    const runtime = createIndexerRuntime({
      transport: w.network,
      store: slow.store,
      domain: testDomain,
      now: () => w.time.clock.now,
      schedule: w.time.schedule,
      coordination: createTabs().join(),
    });
    slow.gate.held = true;
    runtime.start('alice');
    await settle();
    runtime.pause();
    await settle();
    runtime.resume();
    await settle();
    expect(runtime.status().reader).toBe('this');
    expect(indexState({ ...runtime.status(), answering: true }, { online: true })).not.toBe('paused');
    slow.release();
    await w.time.advance(REPORT);
    expect(runtime.status()).toMatchObject({ reader: 'this', firstSyncPending: false });
    runtime.stop();
  });

  it('says paused, by the person, under the Pause control, and still reads itself', async () => {
    const w = world();
    const tab = tabOf(w, createTabs().join());
    tab.runtime.start('alice');
    await settle();
    tab.runtime.hold(true);
    expect(tab.runtime.status()).toMatchObject({ reader: 'this', held: true });
    expect(stateOf(tab)).toBe('paused');
    tab.runtime.hold(false);
    expect(stateOf(tab)).not.toBe('paused');
    tab.runtime.stop();
  });
});

describe('a tab another tab reads for', () => {
  it('shows the reading tab’s progress and activity, never paused', async () => {
    const w = world();
    const tabs = createTabs();
    const first = tabOf(w, tabs.join(), 100);
    const second = tabOf(w, tabs.join());
    w.network.hold('bob');
    first.runtime.start('alice');
    second.runtime.start('alice');
    await w.time.advance(REPORT);
    expect(w.network.holding).toBe(true);

    expect(second.runtime.status()).toMatchObject({ reader: 'tab', firstSyncPending: true });
    expect(second.runtime.status().progress).toEqual(first.runtime.status().progress);
    expect(stateOf(second)).toBe(stateOf(first));
    expect(['starting', 'reading']).toContain(stateOf(second));
    const told = second.runtime.activity();
    expect(told.from).toBe('tab');
    expect(told.totals).toEqual(first.runtime.activity().totals);
    // The held read is work under way, in the reading tab and in the one it tells.
    expect(first.runtime.activity().open).toBeGreaterThan(0);
    expect(told.open).toBe(first.runtime.activity().open);
    // Every read but the held one answered, and the files read count too.
    expect(told.totals.bytes).toBeGreaterThan(100 * (first.state.reads.length - 1));

    w.network.letThrough();
    await w.time.advance(2 * REPORT);
    expect(stateOf(second)).toBe('upToDate');
    expect(second.runtime.activity().totals).toEqual(first.runtime.activity().totals);
    const summed = second.runtime.activity().samples.reduce((sum, sample) => sum + sample.requests, 0);
    expect(summed).toBe(first.runtime.activity().totals.requests);
    for (const tab of [first, second]) tab.runtime.stop();
  });

  it('learns who reads and what it did when it joins a reading tab that is idle', async () => {
    const w = world();
    const tabs = createTabs();
    const first = tabOf(w, tabs.join());
    first.runtime.start('alice');
    await w.time.advance(5 * REPORT);
    const reports = w.time.pending();

    const second = tabOf(w, tabs.join());
    second.runtime.start('alice');
    await settle();
    expect(second.runtime.status().reader).toBe('tab');
    expect(second.runtime.activity()).toMatchObject({ from: 'tab', totals: first.runtime.activity().totals });
    // An idle reading tab keeps no report timer of its own.
    expect(w.time.pending()).toBe(reports);
    for (const tab of [first, second]) tab.runtime.stop();
  });

  it('asks the reading tab for a sync and sees it run there', async () => {
    const w = world();
    const tabs = createTabs();
    const first = tabOf(w, tabs.join());
    const second = tabOf(w, tabs.join());
    first.runtime.start('alice');
    second.runtime.start('alice');
    await w.time.advance(REPORT);
    expect(scopeSyncs(first.state.reads)).toBe(1);

    w.network.hold('bob');
    const asked = second.runtime.refresh();
    await w.time.advance(REPORT);
    // The reading tab runs it, held at its restore check of bob's homeserver.
    expect(w.network.holding).toBe(true);
    expect(first.runtime.status().progress.asked).toBe(true);
    expect(second.runtime.status().progress.asked).toBe(true);
    expect(stateOf(second)).toBe('reading');

    w.network.letThrough();
    await asked;
    await w.time.advance(REPORT);
    expect(scopeSyncs(first.state.reads)).toBe(2);
    expect(second.runtime.status().progress.asked).toBe(false);
    expect(second.state.reads).toEqual([]);
    for (const tab of [first, second]) tab.runtime.stop();
  });

  it('says nobody reads while paused alone', async () => {
    const w = world();
    const tab = tabOf(w, createTabs().join());
    tab.runtime.start('alice');
    await settle();
    tab.runtime.pause();
    await settle();
    expect(tab.runtime.status().reader).toBe('none');
    expect(stateOf(tab)).toBe('paused');
    tab.runtime.stop();
  });
});

describe('one record of what the reading tab knows', () => {
  /** alice also follows ghost, a key with no packet: every sync misses them. */
  const partialWorld = () => {
    const w = world();
    w.network.put('alice', `${FOLLOWS}ghost`);
    return w;
  };

  const sameAsReader = (tab: ReturnType<typeof tabOf>, reader: ReturnType<typeof tabOf>) => {
    expect(stateOf(tab)).toBe(stateOf(reader));
    const { reader: _who, ...shown } = tab.runtime.status();
    const { reader: _them, ...known } = reader.runtime.status();
    expect(shown).toEqual(known);
    expect(tab.runtime.missing()).toEqual(reader.runtime.missing());
    expect(tab.runtime.activity().totals).toEqual(reader.runtime.activity().totals);
  };

  it('pairs every sample of the other tab with what the reading tab showed within a report period', async () => {
    const w = partialWorld();
    const tabs = createTabs();
    const first = tabOf(w, tabs.join());
    const second = tabOf(w, tabs.join());
    const shown = (status: ReturnType<typeof first.runtime.status>) => {
      const { reader: _who, ...rest } = status;
      const sorted = (value: unknown): unknown =>
        value === null || typeof value !== 'object'
          ? value
          : Array.isArray(value)
            ? value.map(sorted)
            : Object.fromEntries(
                Object.entries(value)
                  .sort(([a], [b]) => (a < b ? -1 : 1))
                  .map(([key, item]) => [key, sorted(item)]),
              );
      return JSON.stringify(sorted({ ...rest, state: indexState({ ...status, answering: true }, { online: true }) }));
    };
    const seen: Array<{ at: number; key: string }> = [];
    first.runtime.onStatus((status) => seen.push({ at: w.time.clock.now, key: shown(status) }));
    w.network.hold('bob');
    first.runtime.start('alice');
    second.runtime.start('alice');
    for (let tick = 0; tick < 12; tick += 1) {
      if (tick === 6) w.network.letThrough();
      await w.time.advance(REPORT / 2);
      const now = w.time.clock.now;
      const recent = new Set([
        shown(first.runtime.status()),
        ...seen.filter(({ at }) => at >= now - REPORT).map(({ key }) => key),
      ]);
      expect(recent.has(shown(second.runtime.status())), `sample ${tick}`).toBe(true);
    }
    for (const tab of [first, second]) tab.runtime.stop();
  });

  it('shows a partial reading tab’s state, missing people and totals in a tab opened after its sync', async () => {
    const w = partialWorld();
    const tabs = createTabs();
    const first = tabOf(w, tabs.join(), 10);
    first.runtime.start('alice');
    await w.time.advance(10 * REPORT);
    expect(stateOf(first)).toBe('partial');

    const second = tabOf(w, tabs.join());
    second.runtime.start('alice');
    await settle();
    expect(second.runtime.status()).toMatchObject({ reader: 'tab', missingUsers: 1, unresolvedUsers: ['ghost'] });
    sameAsReader(second, first);
    for (const tab of [first, second]) tab.runtime.stop();
  });

  it('names the reading tab’s missing people, not its own, in a tab open when that sync ends', async () => {
    const w = partialWorld();
    const tabs = createTabs();
    const first = tabOf(w, tabs.join());
    const second = tabOf(w, tabs.join());
    first.runtime.start('alice');
    second.runtime.start('alice');
    await w.time.advance(10 * REPORT);
    expect(stateOf(first)).toBe('partial');
    sameAsReader(second, first);
    expect(second.runtime.missing().map(({ user }) => user)).toEqual(['ghost']);
    for (const tab of [first, second]) tab.runtime.stop();
  });

  it('shows offline in a tab opened while the reading tab’s last sync reached nothing', async () => {
    const w = world();
    const tabs = createTabs();
    let offline = false;
    const transport: IndexerTransport = {
      resolveHomeserver: (user) =>
        offline ? Promise.reject(new Error('relays did not answer')) : w.network.resolveHomeserver(user),
      readEvents: (request) => w.network.readEvents(request),
      getPublic: (request) => w.network.getPublic(request),
      indexFiles: w.network.indexFiles,
    };
    const first = createIndexerRuntime({
      transport,
      store: w.store,
      domain: testDomain,
      now: () => w.time.clock.now,
      schedule: w.time.schedule,
      coordination: tabs.join(),
    });
    first.start('alice');
    await w.time.advance(10 * REPORT);
    offline = true;
    w.network.setDown('hs1', true);
    await w.time.advance(2 * INTERVAL);
    expect(indexState({ ...first.status(), answering: true }, { online: true })).toBe('offline');

    const second = tabOf(w, tabs.join());
    second.runtime.start('alice');
    await settle();
    expect(stateOf(second)).toBe('offline');
    expect(second.runtime.status().networkUnreachable).toBe(true);
    first.stop();
    second.runtime.stop();
  });

  it('says a sync runs while the reading tab’s interval sync runs, however quiet', async () => {
    const w = world();
    const tabs = createTabs();
    const first = tabOf(w, tabs.join());
    const second = tabOf(w, tabs.join());
    first.runtime.start('alice');
    second.runtime.start('alice');
    await w.time.advance(5 * REPORT);
    expect(second.runtime.status().state).toBe('idle');

    w.network.hold('bob');
    await w.time.advance(INTERVAL);
    expect(w.network.holding).toBe(true);
    expect(first.runtime.status()).toMatchObject({ state: 'syncing', progress: { asked: false } });
    expect(second.runtime.status().state).toBe('syncing');
    expect(second.runtime.status().progress.stage).toBe(first.runtime.status().progress.stage);
    expect(stateOf(second)).toBe('upToDate');
    w.network.letThrough();
    for (const tab of [first, second]) tab.runtime.stop();
  });

  it('keeps what the reader before it knew when a tab starts to read, and tells it to the tab that comes back', async () => {
    const w = partialWorld();
    const tabs = createTabs();
    const first = tabOf(w, tabs.join());
    const second = tabOf(w, tabs.join());
    first.runtime.start('alice');
    second.runtime.start('alice');
    await w.time.advance(10 * REPORT);
    expect(first.runtime.missing().map(({ user }) => user)).toEqual(['ghost']);

    // The first tab goes to the background: the second reads, and knows who the last sync missed without a sync.
    first.runtime.pause();
    await w.time.advance(REPORT);
    expect(second.runtime.status().reader).toBe('this');
    expect(scopeSyncs(second.state.reads)).toBe(0);
    expect(second.runtime.missing().map(({ user }) => user)).toEqual(['ghost']);
    expect(stateOf(second)).toBe('partial');

    // ghost publishes; the second tab's next sync reads them, and the first, back, shows that rather than its own.
    w.network.addUser('ghost', 'hs1');
    await w.time.advance(INTERVAL + 5 * REPORT);
    expect(scopeSyncs(second.state.reads)).toBe(1);
    first.runtime.resume();
    await w.time.advance(REPORT);
    expect(first.runtime.status().reader).toBe('tab');
    expect(first.runtime.missing()).toEqual([]);
    expect(stateOf(first)).toBe('upToDate');
    sameAsReader(first, second);
    for (const tab of [first, second]) tab.runtime.stop();
  });
});

describe('a sync someone asked for', () => {
  it('settles with the abort when reading is paused, in the reading tab and in the tab that asked it', async () => {
    const w = world();
    const tabs = createTabs();
    const first = tabOf(w, tabs.join());
    const second = tabOf(w, tabs.join());
    first.runtime.start('alice');
    second.runtime.start('alice');
    await w.time.advance(5 * REPORT);

    w.network.hold('bob');
    const here = outcome(first.runtime.refresh());
    const there = outcome(second.runtime.refresh());
    await w.time.advance(REPORT);
    expect(w.network.holding).toBe(true);

    // Pause holds every tab of the device.
    for (const tab of [first, second]) tab.runtime.hold(true);
    await settle();
    expect(here.value).toBeInstanceOf(IndexerAbortedError);
    expect(there.value).toBeInstanceOf(IndexerAbortedError);
    expect(first.runtime.status().progress.stage).toBe(null);

    // Released, the sync it stopped runs again on its own.
    for (const tab of [first, second]) tab.runtime.hold(false);
    await w.time.advance(5 * REPORT);
    const started = first.runtime.log().filter(({ kind }) => kind === 'sync.started');
    expect(started).toHaveLength(3);
    expect(first.runtime.log().filter(({ kind }) => kind === 'sync.ended')).toHaveLength(2);
    for (const tab of [first, second]) tab.runtime.stop();
  });

  it('settles a retry asked of a reading tab that closes while it runs, in the tab that reads next', async () => {
    const w = world();
    const tabs = createTabs();
    const first = tabOf(w, tabs.join());
    const second = tabOf(w, tabs.join());
    first.runtime.start('alice');
    second.runtime.start('alice');
    await w.time.advance(5 * REPORT);

    w.network.hold('carol');
    const retried = outcome(second.runtime.retry(['carol']));
    await settle();
    expect(w.network.holding).toBe(true);
    first.runtime.stop();
    await w.time.advance(REPORT);
    expect(second.runtime.status().reader).toBe('this');
    expect(retried.value).toBe('resolved');
    expect(second.state.reads.some(({ users }) => users.includes('carol'))).toBe(true);
    second.runtime.stop();
  });
});

describe('a tab hidden while it reads', () => {
  it('ends the sync it runs rather than starting it again, so a long first read never goes back', async () => {
    const w = world();
    const tab = tabOf(w, createTabs().join());
    const shares: Array<number | null> = [];
    tab.runtime.onStatus(({ progress }) => shares.push(progress.share));
    w.network.hold('bob');
    tab.runtime.start('alice');
    await settle();
    expect(w.network.holding).toBe(true);

    tab.runtime.pause();
    await w.time.advance(5 * REPORT);
    tab.runtime.resume();
    await settle();
    expect(w.network.holding).toBe(true);
    w.network.letThrough();
    await w.time.advance(5 * REPORT);

    expect(scopeSyncs(tab.state.reads)).toBe(1);
    const running = shares.slice(0, shares.lastIndexOf(null) === -1 ? shares.length : shares.indexOf(null, 1));
    const read = running.filter((share): share is number => share !== null);
    expect(read).toEqual([...read].sort((a, b) => a - b));
    expect(read[read.length - 1]).toBe(1);
    expect(tab.runtime.status()).toMatchObject({ reader: 'this', firstSyncPending: false });
    tab.runtime.stop();
  });

  it('ends the sync it runs when hidden alone, then reads nothing more until shown', async () => {
    const w = world();
    const tab = tabOf(w, createTabs().join());
    w.network.hold('bob');
    tab.runtime.start('alice');
    await settle();
    tab.runtime.pause();
    w.network.letThrough();
    await w.time.advance(5 * REPORT);
    expect(tab.runtime.status()).toMatchObject({ reader: 'none', firstSyncPending: false });
    expect(stateOf(tab)).toBe('paused');
    await w.time.advance(3 * INTERVAL);
    expect(scopeSyncs(tab.state.reads)).toBe(1);
    tab.runtime.resume();
    await w.time.advance(REPORT);
    expect(scopeSyncs(tab.state.reads)).toBe(2);
    tab.runtime.stop();
  });
});

describe('the saved copy', () => {
  it('says when this device last saved it, in a runtime started after the one that saved', async () => {
    const w = world();
    const session = () =>
      createIndexerRuntime({
        transport: w.network,
        store: w.store,
        domain: testDomain,
        now: () => w.time.clock.now,
        schedule: w.time.schedule,
        options: { savedIndex: true, saveMinIntervalMs: 0 },
      });
    const before = session();
    before.start('alice');
    for (let i = 0; i < 100 && before.status().savedIndex?.lastSavedAt == null; i += 1) await w.time.advance(100);
    const savedAt = before.status().savedIndex?.lastSavedAt ?? null;
    expect(savedAt).not.toBe(null);
    before.stop();

    const after = session();
    after.start('alice');
    await settle();
    expect(after.status().savedIndex?.lastSavedAt).toBe(savedAt);
    after.stop();
  });
});

describe('activity', () => {
  it('counts the requests, events, files and bytes of this tab per second, in diagnostics too', async () => {
    const w = world();
    const tab = tabOf(w, undefined, 50);
    tab.runtime.start('alice');
    await settle();
    await w.time.advance(REPORT);

    const { from, samples, totals } = tab.runtime.activity();
    expect(from).toBe('this');
    expect(samples).toHaveLength(300);
    const stats = tab.runtime.status().stats;
    expect(totals.requests).toBe(stats.lookups + stats.streamRequests + stats.bodyRequests);
    expect(totals.events).toBe(stats.events);
    expect(totals.files).toBe(stats.bodyRequests);
    expect(totals.bytes).toBeGreaterThan(50 * tab.state.reads.length);
    const last = samples[samples.length - 1];
    expect(last.at).toBe(Math.floor(w.time.clock.now / 1000) * 1000 - 1000);
    expect(samples.reduce((sum, sample) => sum + sample.events, 0)).toBe(totals.events);
    expect(tab.runtime.diagnostics().activity.totals).toEqual(totals);
    tab.runtime.stop();
  });
});
