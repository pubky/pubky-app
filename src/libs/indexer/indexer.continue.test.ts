// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DAY_MS, FOLLOWS, NOW, type Post, postPath, POSTS, testDomain } from './crawler.fixtures';
import { isMarkCheck } from './fakeNetwork';
import { createIndexerRuntime } from './indexer';
import { indexState } from './indexState';
import { createMemoryStore } from './memoryStore';
import { createTabs, fakeTime, GatedNetwork, settle, tracked } from './runtime.fixtures';
import { type Coordination, type CoordinationMessage, type RuntimeOptions, TAB_PROTOCOL } from './runtime.types';

const REPORT = 1000;

/** alice follows bob, carol and dave, each on a homeserver of their own but bob, so each is read in a batch apart. */
function world() {
  const network = new GatedNetwork().addHomeserver('hs1').addHomeserver('hs2').addHomeserver('hs3');
  network.addUser('alice', 'hs1').addUser('bob', 'hs1').addUser('carol', 'hs2').addUser('dave', 'hs3');
  for (const user of ['bob', 'carol', 'dave']) {
    network.put('alice', `${FOLLOWS}${user}`);
    network.putJson(user, postPath(DAY_MS), { text: user });
  }
  return { network, store: createMemoryStore<Post>(), time: fakeTime(NOW) };
}

type World = ReturnType<typeof world>;

function tabOf(w: World, coordination?: Coordination, options?: Partial<RuntimeOptions>) {
  const { transport, state } = tracked(w.network);
  const runtime = createIndexerRuntime({
    transport,
    store: w.store,
    domain: testDomain,
    now: () => w.time.clock.now,
    schedule: w.time.schedule,
    coordination,
    options,
  });
  const shares: Array<number | null> = [];
  runtime.onStatus(({ progress }) => shares.push(progress.share));
  return { runtime, state, shares };
}

/** The users of the stream reads made, mark checks aside. */
const readUsers = (tab: ReturnType<typeof tabOf>) =>
  new Set(tab.state.reads.filter((read) => !isMarkCheck(read)).flatMap(({ users }) => users));

const firstShare = (shares: ReadonlyArray<number | null>) => shares.find((share) => share !== null) ?? null;

/** A first read held at dave's window: alice, bob and carol are read, and every graph. */
async function heldAtDave(w: World, tab: ReturnType<typeof tabOf>) {
  w.network.hold('dave', POSTS);
  tab.runtime.start('alice');
  await settle();
  await w.time.advance(REPORT);
  expect(w.network.holding).toBe(true);
  const share = tab.runtime.status().progress.share;
  expect(share).not.toBeNull();
  return share ?? 0;
}

describe('a sync that goes on from where another stopped', () => {
  it('goes on in the tab that waits when the reader goes to the background, its bar no lower', async () => {
    const w = world();
    const tabs = createTabs();
    const first = tabOf(w, tabs.join());
    const second = tabOf(w, tabs.join());
    const before = await heldAtDave(w, first);
    second.runtime.start('alice');
    await settle();
    expect(second.runtime.status()).toMatchObject({ reader: 'tab', progress: { share: before } });

    second.shares.length = 0;
    first.runtime.pause();
    await settle();
    expect(second.runtime.status().reader).toBe('this');
    await w.time.advance(REPORT);
    expect(firstShare(second.shares)).toBeGreaterThanOrEqual(before);
    expect(readUsers(second)).toEqual(new Set(['dave']));
    expect(second.runtime.status()).toMatchObject({ firstSyncPending: false, progress: { stage: null } });
    for (const tab of [first, second]) tab.runtime.stop();
  });

  it('goes on after a pause from whom the stopped sync read, its bar no lower', async () => {
    const w = world();
    const tab = tabOf(w);
    const before = await heldAtDave(w, tab);
    const reads = tab.state.reads.length;

    tab.runtime.hold(true);
    tab.shares.length = 0;
    tab.runtime.hold(false);
    await w.time.advance(REPORT);
    expect(firstShare(tab.shares)).toBeGreaterThanOrEqual(before);
    const after = tab.state.reads.slice(reads).filter((read) => !isMarkCheck(read));
    expect(new Set(after.flatMap(({ users }) => users))).toEqual(new Set(['dave']));
    expect(tab.runtime.status().firstSyncPending).toBe(false);
    tab.runtime.stop();
  });

  it('goes on after a reload from whom the session before read, its bar no lower', async () => {
    const w = world();
    const before = tabOf(w);
    const share = await heldAtDave(w, before);
    before.runtime.stop();

    const after = tabOf(w);
    after.runtime.start('alice');
    await w.time.advance(REPORT);
    expect(firstShare(after.shares)).toBeGreaterThanOrEqual(share);
    expect(readUsers(after)).toEqual(new Set(['dave']));
    after.runtime.stop();
  });

  it('reads the saved copy again after a sync that ended, not after one a pause stopped', async () => {
    const w = world();
    let refuse = true;
    const reads: string[] = [];
    const { transport } = tracked(w.network);
    const runtime = createIndexerRuntime({
      transport: {
        ...transport,
        indexFiles: w.network.indexFiles.with({
          list: async (prefix) => {
            reads.push(`list ${prefix}`);
            if (refuse) throw new Error('refused');
            return w.network.indexFiles.list(prefix);
          },
        }),
      },
      store: w.store,
      domain: testDomain,
      now: () => w.time.clock.now,
      schedule: w.time.schedule,
      options: { savedIndex: true },
    });
    w.network.hold('dave');
    runtime.start('alice');
    await w.time.advance(5 * REPORT);
    expect(w.network.holding).toBe(true);
    const listed = reads.length;
    expect(listed).toBeGreaterThan(0);

    runtime.hold(true);
    w.network.hold('dave');
    runtime.hold(false);
    await w.time.advance(REPORT);
    expect(w.network.holding).toBe(true);
    expect(reads.length).toBe(listed);
    refuse = false;
    w.network.letThrough();
    await w.time.advance(5 * REPORT);
    expect(runtime.status().lastSyncAt).not.toBeNull();
    expect(reads.length).toBeGreaterThan(listed);
    runtime.stop();
  });

  it('reads everyone again once a sync ended, however soon the next one starts', async () => {
    const w = world();
    const tab = tabOf(w);
    tab.runtime.start('alice');
    await w.time.advance(REPORT);
    expect(tab.runtime.status().lastSyncAt).not.toBeNull();
    const reads = tab.state.reads.length;
    await tab.runtime.refresh();
    const after = tab.state.reads.slice(reads).filter((read) => !isMarkCheck(read));
    expect(new Set(after.flatMap(({ users }) => users))).toEqual(new Set(['alice', 'bob', 'carol', 'dave']));
    tab.runtime.stop();
  });
});

describe('the reader’s record across a handover', () => {
  it('keeps the saved copy’s time and the counters of the tab that read before', async () => {
    const w = world();
    const tabs = createTabs();
    const options = { savedIndex: true, saveMinIntervalMs: 0 };
    const first = tabOf(w, tabs.join(), options);
    const second = tabOf(w, tabs.join(), options);
    first.runtime.start('alice');
    second.runtime.start('alice');
    for (let i = 0; i < 100 && first.runtime.status().savedIndex?.lastSavedAt == null; i += 1) {
      await w.time.advance(100);
    }
    await w.time.advance(REPORT);
    const { savedIndex, stats } = first.runtime.status();
    expect(savedIndex?.lastSavedAt).not.toBeNull();
    expect(stats.streamRequests).toBeGreaterThan(0);
    // The second tab started before the first saved, so the store said nothing of a saved copy to it.
    expect(second.runtime.status().reader).toBe('tab');

    first.runtime.pause();
    await w.time.advance(REPORT);
    const taken = second.runtime.status();
    expect(taken.reader).toBe('this');
    expect(taken.savedIndex?.lastSavedAt).toBe(first.runtime.status().savedIndex?.lastSavedAt);
    expect(taken.stats.streamRequests).toBeGreaterThanOrEqual(stats.streamRequests);
    expect(taken.stats.lookups).toBeGreaterThanOrEqual(stats.lookups);
    expect(second.runtime.homeservers().map(({ homeserver }) => homeserver)).toEqual(
      first.runtime.homeservers().map(({ homeserver }) => homeserver),
    );
    for (const tab of [first, second]) tab.runtime.stop();
  });

  it('shows the reading tab’s homeservers in a tab it reads for, not its own', async () => {
    const w = world();
    const tabs = createTabs();
    const first = tabOf(w, tabs.join());
    first.runtime.start('alice');
    await w.time.advance(REPORT);
    const second = tabOf(w, tabs.join());
    second.runtime.start('alice');
    await settle();
    expect(second.state.reads).toEqual([]);
    expect(second.runtime.homeservers()).toEqual(first.runtime.homeservers());
    expect(second.runtime.homeservers()).toHaveLength(3);
    for (const tab of [first, second]) tab.runtime.stop();
  });

  it('keeps a later reader’s report over a late one of the reader before it', async () => {
    const w = world();
    const tabs = createTabs();
    const spy = tabs.join();
    const said: CoordinationMessage[] = [];
    spy.subscribe((message) => said.push(message));
    const first = tabOf(w, tabs.join());
    const second = tabOf(w, tabs.join());
    first.runtime.start('alice');
    second.runtime.start('alice');
    await w.time.advance(REPORT);
    first.runtime.pause();
    await w.time.advance(REPORT);
    expect(second.runtime.status().reader).toBe('this');
    const third = tabOf(w, tabs.join());
    third.runtime.start('alice');
    await settle();
    expect(third.runtime.status().reader).toBe('tab');

    // The first tab's word that it stopped reading, arriving after the second started to read.
    const stepped = said.find((message) => message.type === 'reading' && !message.reading);
    expect(stepped).toBeDefined();
    if (stepped !== undefined) spy.post(stepped);
    await settle();
    expect(third.runtime.status().reader).toBe('tab');
    expect(third.runtime.activity().from).toBe('tab');
    for (const tab of [first, second, third]) tab.runtime.stop();
  });

  it('counts the activity of the tab that reads after a crash apart from the crashed one', async () => {
    const w = world();
    const tabs = createTabs();
    const crashed = tabs.join();
    const first = tabOf(w, crashed);
    const second = tabOf(w, tabs.join());
    const third = tabOf(w, tabs.join());
    first.runtime.start('alice');
    second.runtime.start('alice');
    third.runtime.start('alice');
    await w.time.advance(5 * REPORT);
    expect(third.runtime.activity().totals.requests).toBeGreaterThan(0);

    // The reading tab dies without a word: its lock goes, and the next tab reads.
    crashed.crash();
    await w.time.advance(5 * REPORT);
    expect(second.runtime.status().reader).toBe('this');
    await second.runtime.refresh();
    await w.time.advance(2 * REPORT);
    const shown = third.runtime.activity();
    expect(shown.totals).toEqual(second.runtime.activity().totals);
    const summed = shown.samples.reduce((sum, sample) => sum + sample.requests, 0);
    expect(summed).toBe(second.runtime.activity().totals.requests);
    for (const tab of [first, second, third]) tab.runtime.stop();
  });

  it('says nothing is paused in a tab whose reader stopped', async () => {
    const w = world();
    const tabs = createTabs();
    const first = tabOf(w, tabs.join());
    first.runtime.start('alice');
    await w.time.advance(REPORT);
    const second = tabOf(w, tabs.join(), { crawler: { hops: 1 } });
    const shown: string[] = [];
    second.runtime.onStatus((status) => shown.push(indexState({ ...status, answering: true }, { online: true })));
    second.runtime.start('alice');
    await settle();
    first.runtime.stop();
    await w.time.advance(REPORT);
    expect(shown).not.toContain('paused');
    second.runtime.stop();
  });
});

describe('a tab of an older build', () => {
  it('stops reading when a tab of a newer protocol opens, and asks for a reload', async () => {
    const w = world();
    const tabs = createTabs();
    const older = tabOf(w, tabs.join());
    older.runtime.start('alice');
    await w.time.advance(REPORT);
    expect(older.runtime.status().reader).toBe('this');

    const newer = tabs.join();
    newer.post({ type: 'hello', seed: 'alice', protocol: TAB_PROTOCOL + 1 } as CoordinationMessage);
    await settle();
    const status = older.runtime.status();
    expect(status).toMatchObject({ outdated: true, reader: 'none' });
    expect(indexState({ ...status, answering: true }, { online: true })).toBe('outdated');
    // The lock is free for the newer build, and the older tab never takes it again.
    let led = false;
    await newer.runExclusive('reader:alice', async () => {
      led = true;
    });
    expect(led).toBe(true);
    older.runtime.start('alice');
    expect(older.runtime.status().outdated).toBe(true);
    await expect(older.runtime.refresh()).rejects.toThrow();
  });

  it('ignores a tab of an older protocol, which stops once it hears this one', async () => {
    const w = world();
    const tabs = createTabs();
    const tab = tabOf(w, tabs.join());
    tab.runtime.start('alice');
    await w.time.advance(REPORT);
    const older = tabs.join();
    older.post({ type: 'leader', seed: 'alice', protocol: TAB_PROTOCOL - 1 } as CoordinationMessage);
    await settle();
    expect(tab.runtime.status()).toMatchObject({ outdated: false, reader: 'this' });
    tab.runtime.stop();
  });
});
