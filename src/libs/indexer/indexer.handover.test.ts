// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DAY_MS, FOLLOWS, NOW, type Post, postPath, testDomain } from './crawler.fixtures';
import { FakeNetwork, isMarkCheck } from './fakeNetwork';
import { createIndexerRuntime } from './indexer';
import { indexState } from './indexState';
import { createMemoryStore } from './memoryStore';
import { createTabs, fakeTime, settle, tracked, type TrackedRead } from './runtime.fixtures';
import type { Coordination, RuntimeOptions } from './runtime.types';
import type { IndexStore } from './store.types';
import type { IndexerTransport, ReadEventsRequest } from './transport.types';

const REPORT = 1000;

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

const stateOf = (tab: ReturnType<typeof tabOf>) => indexState(tab.runtime.status(), { online: true });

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

  it('hands over without finishing its scope sync when the reading tab pauses', async () => {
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
    // The held read was aborted rather than waited for: the other tab reads now.
    expect(w.network.holding).toBe(false);
    expect(second.runtime.status().reader).toBe('this');
    expect(scopeSyncs(second.state.reads)).toBe(1);
    await w.time.advance(REPORT);
    expect(first.runtime.status().reader).toBe('tab');
    expect(second.runtime.status()).toMatchObject({ firstSyncPending: false });
    for (const tab of [first, second]) tab.runtime.stop();
  });

  it('syncs for a sync asked in a tab whose reading tab stepped down meanwhile', async () => {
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
    await asked;
    expect(scopeSyncs(second.state.reads)).toBeGreaterThanOrEqual(1);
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
      expect(indexState(after.status(), { online: true })).not.toBe('paused');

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
    expect(indexState(runtime.status(), { online: true })).not.toBe('paused');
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
