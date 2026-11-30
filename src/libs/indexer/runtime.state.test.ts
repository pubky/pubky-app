import { describe, expect, it } from 'vitest';
import {
  crawlEnded,
  fillEnded,
  led,
  loadEnded,
  phaseOf,
  plan,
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
  scanDue: false,
  ...patch,
});

const NONE = { requests: false, scope: false };

describe('runtime state', () => {
  it.each<[string, RunState, { requests: boolean; scope: boolean }, Work[]]>([
    ['nothing while stopped', { ...crawling({ syncDue: true }), started: false }, NONE, []],
    ['nothing while paused', crawling({ syncDue: true, paused: true }), NONE, []],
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
    ['no second request while one runs', crawling({ request: true }), { requests: true, scope: false }, []],
    [
      'no scope sync in visitor mode',
      { ...crawling({ syncDue: true }), seed: null },
      { requests: true, scope: true },
      ['request'],
    ],
    ['a fill beside the crawls', crawling({ fillDue: true, scope: true }), NONE, ['fill']],
    ['no fill while the crawls wait for the load', crawling({ fillDue: true, load: true, awaitLoad: true }), NONE, []],
    ['no fill while a load is due', crawling({ scanDue: true, loadDue: true, load: true }), NONE, []],
  ])('starts %s', (_name, state, waiting, starts) => {
    expect(plan(state, waiting).starts).toEqual(starts);
  });

  it('starts only the work asked for, and marks each start in the state', () => {
    const due = crawling({ syncDue: true, fillDue: true, scanDue: true });

    expect(plan(due, NONE, ['fill'])).toMatchObject({ starts: ['fill'], scan: true });
    expect(plan(due, NONE).state).toMatchObject({
      scope: true,
      fill: true,
      syncDue: false,
      scanDue: false,
      fillDue: false,
    });
    expect(plan(crawling({ loadDue: true }), NONE).state).toMatchObject({
      load: true,
      loadDue: false,
      awaitLoad: true,
    });
  });

  it.each<[string, RunState, boolean, ReturnType<typeof phaseOf>]>([
    ['stopped', STOPPED, false, 'stopped'],
    ['idle', crawling(), false, 'idle'],
    ['error after a failed crawl', crawling(), true, 'error'],
    ['syncing while a request runs', crawling({ request: true }), true, 'syncing'],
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

  it.each<[string, Parameters<typeof fillEnded>[1], Partial<RunState>]>([
    [
      'brought files with more left: another fill is due',
      { aborted: false, scan: false, committed: true, unfilled: true },
      { fillDue: true, scanDue: false },
    ],
    [
      'brought none: waits for a crawl',
      { aborted: false, scan: false, committed: false, unfilled: true },
      { fillDue: false },
    ],
    [
      'aborted: due again, with its scan',
      { aborted: true, scan: true, committed: true, unfilled: false },
      { fillDue: true, scanDue: true },
    ],
  ])('ends a fill that %s', (_name, end, expected) => {
    expect(fillEnded(crawling({ fill: true }), end)).toMatchObject({ fill: false, ...expected });
  });

  it('syncs at once when the interval passed since the last sync, else after the rest of it', () => {
    const idle = { ...crawling(), leading: false };

    expect(led(idle, 100, 60)).toMatchObject({ state: { leading: true, syncDue: true }, waitMs: null });
    expect(led({ ...idle, lastSyncAt: 70 }, 100, 60)).toMatchObject({ state: { syncDue: false }, waitMs: 30 });
    expect(led({ ...idle, seed: null, syncDue: true }, 100, 60)).toMatchObject({
      state: { syncDue: false },
      waitMs: null,
    });
    expect(steppedDown(crawling({ syncDue: true }))).toMatchObject({ leading: false, syncDue: false });
  });

  it('reads the files again after a scope sync once a load left some, and syncs after files changed the store', () => {
    const left = crawling({ scope: true, loadAgain: true });

    expect(scopeSettled(left, 9)).toMatchObject({ loadDue: true, loadAgain: false, lastSyncAt: 9 });
    expect(scopeSettled(left, null)).toMatchObject({ loadDue: true, lastSyncAt: null });
    expect(crawlEnded(left, 'scope', true)).toMatchObject({ scope: false, fillDue: true });
    expect(loadEnded(crawling({ load: true, awaitLoad: true }), true, false)).toMatchObject({
      load: false,
      awaitLoad: false,
      syncDue: true,
    });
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
      scanDue: true,
    });
    expect(startRun(STOPPED, null, true)).toMatchObject({ seed: null, loadDue: false });
  });
});
