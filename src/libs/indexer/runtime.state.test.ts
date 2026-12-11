import { describe, expect, it } from 'vitest';
import {
  committed,
  crawlEnded,
  filesLanded,
  fillEnded,
  led,
  loadEnded,
  lockChecked,
  phaseOf,
  plan,
  rereadDue,
  type RunState,
  scopeSettled,
  startRun,
  steppedDown,
  STOPPED,
  stopRun,
  type Work,
} from './runtime.state';

/** A run of alice that leads, nothing due and nothing running, with `patch` applied. */
const crawling = (patch: Partial<RunState> = {}): RunState => ({
  ...startRun(STOPPED, 'alice', false),
  leading: true,
  ...patch,
});

const NONE = { requests: false, scope: false };

describe('runtime state', () => {
  it.each<[string, RunState, { requests: boolean; scope: boolean }, Work[]]>([
    ['nothing while stopped', { ...crawling({ syncDue: true }), started: false }, NONE, []],
    ['nothing while paused', crawling({ syncDue: true, paused: true }), NONE, []],
    [
      'requests and the fill of its sync, no other sync, while paused and still leading',
      crawling({ syncDue: true, fillDue: true, scope: true, paused: true }),
      { requests: true, scope: true },
      ['request', 'fill'],
    ],
    [
      'requests alone while held',
      crawling({ syncDue: true, fillDue: true, held: true }),
      { requests: true, scope: true },
      ['request'],
    ],
    ['nothing while another tab leads', crawling({ syncDue: true, leading: false }), NONE, []],
    [
      'the load alone at a start, the crawls waiting for it',
      crawling({ loadDue: true, syncDue: true }),
      { requests: true, scope: true },
      ['load'],
    ],
    [
      'a load read again after a sync, the crawls beside it',
      crawling({ loadDue: true, lastSyncAt: 5, syncDue: true }),
      { requests: true, scope: false },
      ['load', 'request', 'scope'],
    ],
    [
      'the request and the scope sync side by side',
      crawling({ syncDue: true }),
      { requests: true, scope: false },
      ['request', 'scope'],
    ],
    ['a scope sync someone asked for', crawling(), { requests: false, scope: true }, ['scope']],
    ['a second request beside one running', crawling({ request: 1 }), { requests: true, scope: false }, ['request']],
    [
      'no scope sync in visitor mode',
      { ...crawling({ syncDue: true }), seed: null },
      { requests: true, scope: true },
      ['request'],
    ],
    ['a fill beside the crawls', crawling({ fillDue: true, scope: true }), NONE, ['fill']],
    ['no fill while the crawls wait for the load', crawling({ fillDue: true, load: true, awaitLoad: true }), NONE, []],
    ['no fill while a load is due', crawling({ fillDue: true, loadDue: true, load: true }), NONE, []],
  ])('starts %s', (_name, state, waiting, starts) => {
    expect(plan(state, waiting).starts).toEqual(starts);
  });

  it('starts only the work asked for, and marks each start in the state', () => {
    const due = crawling({ syncDue: true, fillDue: true });

    expect(plan(due, NONE, ['fill'])).toMatchObject({ starts: ['fill'] });
    expect(plan(due, NONE).state).toMatchObject({
      scope: true,
      fill: true,
      syncDue: false,
      fillDue: false,
    });
    expect(plan(crawling({ loadDue: true }), NONE).state).toMatchObject({
      load: true,
      loadDue: false,
      awaitLoad: true,
    });
  });

  it.each<[string, RunState, boolean, ReturnType<typeof phaseOf>]>([
    ['idle once stopped, nothing running', STOPPED, false, 'idle'],
    ['idle', crawling(), false, 'idle'],
    ['error after a failed crawl', crawling(), true, 'error'],
    ['syncing while a request runs', crawling({ request: 1 }), true, 'syncing'],
    ['syncing while the crawls wait for the load', crawling({ awaitLoad: true }), false, 'syncing'],
    ['idle while a load runs beside the crawls', crawling({ load: true }), false, 'idle'],
    ['syncing while a fill is due here', crawling({ fillDue: true }), false, 'syncing'],
    [
      'idle while a fill is due in a tab that does not crawl',
      crawling({ fillDue: true, leading: false }),
      false,
      'idle',
    ],
  ])('reads as %s', (_name, state, failed, phase) => {
    expect(phaseOf(state, failed)).toBe(phase);
  });

  it.each<[string, boolean, Partial<RunState>]>([
    ['ended: waits for a crawl or a commit that leaves files', false, { fillDue: false }],
    ['aborted: due again', true, { fillDue: true }],
  ])('ends a fill that %s', (_name, aborted, expected) => {
    expect(fillEnded(crawling({ fill: true }), aborted)).toMatchObject({ fill: false, ...expected });
  });

  it('keeps a fill due that a commit asked for while one ran', () => {
    expect(fillEnded(committed(crawling({ fill: true })), false)).toMatchObject({ fill: false, fillDue: true });
  });

  it('fills what the store lists each time it leads, a first time or again', () => {
    const again = { ...crawling({ lastSyncAt: 70 }), leading: false };

    expect(led(steppedDown(again), 100, 60).state).toMatchObject({ leading: true, fillDue: true });
  });

  it('syncs at once when the interval passed since the last sync, else after the rest of it', () => {
    const idle = { ...crawling(), leading: false };

    expect(led(idle, 100, 60)).toMatchObject({ state: { leading: true, syncDue: true, fillDue: true }, waitMs: null });
    expect(led({ ...idle, lastSyncAt: 70 }, 100, 60)).toMatchObject({ state: { syncDue: false }, waitMs: 30 });
    // The reading tab before it synced later: the interval runs from that sync.
    expect(led({ ...idle, lastSyncAt: 20 }, 100, 60, 80)).toMatchObject({
      state: { syncDue: false, lastSyncAt: 80 },
      waitMs: 40,
    });
    expect(led({ ...idle, lastSyncAt: 90 }, 100, 60, 80)).toMatchObject({ state: { lastSyncAt: 90 }, waitMs: 50 });
    expect(led({ ...idle, seed: null, syncDue: true }, 100, 60)).toMatchObject({
      state: { syncDue: false },
      waitMs: null,
    });
    expect(steppedDown(crawling({ syncDue: true }))).toMatchObject({ leading: false, syncDue: false });
  });

  it('counts the requests running side by side', () => {
    const running = plan(crawling({ request: 1 }), { requests: true, scope: false }).state;

    expect(running.request).toBe(2);
    expect(crawlEnded(running, 'request', false)).toMatchObject({ request: 1, scope: false });
  });

  it('reads the files again after a scope sync once a load left some, and syncs after files changed the store', () => {
    const left = crawling({ scope: true, loadAgain: true });

    expect(scopeSettled(left, 9)).toMatchObject({ loadDue: true, loadAgain: false, lastSyncAt: 9 });
    expect(scopeSettled(left, null)).toMatchObject({ loadDue: true, lastSyncAt: null });
    expect(crawlEnded(left, 'scope', true)).toMatchObject({ scope: false, fillDue: true });
    expect(loadEnded(crawling({ load: true, awaitLoad: true }), true)).toMatchObject({
      load: false,
      awaitLoad: false,
      syncDue: true,
      fillDue: false,
    });
    // A delta or a pack syncs after it lands only when it dropped scopes.
    expect(filesLanded(crawling(), { changed: true, dropped: false, again: false })).toMatchObject({ syncDue: false });
    expect(filesLanded(crawling(), { changed: true, dropped: true, again: false })).toMatchObject({
      syncDue: true,
      loadAgain: false,
    });
  });

  it('syncs nothing while another indexer holds the lock, nor before the first check of it', () => {
    const asked = { requests: true, scope: true };
    const checking = { ...startRun(STOPPED, 'alice', true, true), leading: true, syncDue: true };
    expect(checking.checking).toBe(true);
    // The load and the requests go on; the scope sync waits for the check.
    expect(plan(checking, asked).starts).toEqual(['load']);
    expect(plan({ ...checking, load: false, loadDue: false }, asked).starts).toEqual(['request']);

    const reading = lockChecked({ ...crawling({ syncDue: true, fillDue: true }), checking: true }, true);
    expect(reading).toMatchObject({ checking: false, reading: true, syncDue: false });
    expect(plan(reading, asked).starts).toEqual(['request', 'fill']);
    // Each check while the files are read loads them again, beside the rest: no wait once a load ended.
    const again = plan(rereadDue({ ...reading, loaded: true }), NONE);
    expect(again.starts).toEqual(['load', 'fill']);
    expect(again.state.awaitLoad).toBe(false);
    expect(rereadDue(crawling())).toEqual(crawling());

    // The lock free again: a sync runs at once. Free at the first check: whatever was due stays so.
    expect(lockChecked(reading, false)).toMatchObject({ reading: false, syncDue: true });
    expect(lockChecked({ ...crawling(), checking: true }, false)).toMatchObject({ checking: false, syncDue: false });
  });

  it('keeps only the pause across runs, and the seed once stopped', () => {
    const paused = crawling({ paused: true, lastSyncAt: 4, fillDue: true });

    expect(stopRun(paused)).toMatchObject({ started: false, seed: 'alice', leading: true });
    expect(startRun(stopRun(paused), 'bob', true)).toEqual({
      ...STOPPED,
      started: true,
      seed: 'bob',
      paused: true,
      loadDue: true,
    });
    expect(startRun(STOPPED, null, true)).toMatchObject({ seed: null, loadDue: false });
  });
});
