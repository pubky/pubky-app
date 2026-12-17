import { afterEach, describe, expect, it } from 'vitest';
import { IndexerError, InvalidIndexInputError } from './indexer.errors';
import type { Cursor, Entry, Run, RunMeta } from './indexer.types';
import { compactRuns, evictBelow, mergeRuns } from './merge';
import { GENERATED_META, int, randomCase, seeded, shuffled } from './merge.generators';
import { readScopesOf } from './readScopes';
import { comparePaths } from './run';
import { scopeId } from './store.helpers';
import {
  type Committed,
  EMPTY_HOMESERVER_STATE,
  type HighWater,
  type IndexStore,
  type ScopeKey,
  type StoreBatch,
  type StoreOptions,
  type UnfilledAfter,
  type UnfilledPage,
  type Visit,
} from './store.types';

// Test-only: the behavior every `IndexStore` must have, registered once per implementation.

export interface Payload {
  n: number;
}

export const META: RunMeta = { author: 'alice', homeserver: 'hs1', group: 'posts' };
export const c = (n: number) => BigInt(n);
export const rec = (path: string, cursor: number, hash?: string): Entry<Payload> =>
  hash === undefined
    ? { kind: 'record', path, cursor: c(cursor), data: { n: cursor } }
    : { kind: 'record', path, cursor: c(cursor), hash, data: { n: cursor } };
export const tomb = (path: string, cursor: number): Entry<Payload> => ({ kind: 'tombstone', path, cursor: c(cursor) });
export const runWith = (tail: number, head: number, entries: Entry<Payload>[], meta: RunMeta = META): Run<Payload> => ({
  ...meta,
  tail: c(tail),
  head: c(head),
  entries,
});
/** A high-water mark at `cursor`: a write by `author` there. */
export const mark = (cursor: number, author: string): HighWater => ({
  cursor: c(cursor),
  author,
  event: { type: 'PUT', path: `/pub/${cursor}`, hash: `h${cursor}` },
});
/** A run whose only entry writes path `a` at its head. */
export const runOf = (tail: number, head: number, meta: RunMeta = META): Run<Payload> =>
  runWith(tail, head, [rec('a', head)], meta);

/** Visits in a fixed order: the interface does not promise one. */
const sortedVisits = (visits: Visit[]) =>
  [...visits].sort((a, b) => comparePaths(JSON.stringify([a.author, a.group]), JSON.stringify([b.author, b.group])));

/** Scopes in a fixed order: the interface does not promise one. */
export const sortedScopes = (scopes: ScopeKey[]) => [...scopes].sort((a, b) => comparePaths(scopeId(a), scopeId(b)));

interface ContractOptions {
  /** Random histories the equivalence property checks. */
  seeds: number;
}

/**
 * Registers the contract suite for one store implementation. `open` makes a fresh, empty store for each test;
 * `dispose` releases it afterwards.
 */
export function describeIndexStoreContract<S extends IndexStore<Payload>>(
  name: string,
  open: (options?: StoreOptions) => S,
  dispose?: (store: S) => Promise<void>,
  options: ContractOptions = { seeds: 200 },
): void {
  describe(`${name} store contract`, () => {
    const opened: S[] = [];
    const fresh = (storeOptions?: StoreOptions) => {
      const store = open(storeOptions);
      opened.push(store);
      return store;
    };

    afterEach(async () => {
      for (const store of opened.splice(0)) await dispose?.(store);
    });

    /** Asserts the stored scope is exactly what the pure functions make of `runs`. */
    async function expectScopeOf(store: S, scope: ScopeKey, runs: Run<Payload>[], label = '') {
      expect(await store.readScope(scope), label).toEqual(mergeRuns(runs));
      expect(await store.readCoverage(scope), label).toEqual(mergeRuns(runs).coverage);
      expect(await store.exportRuns(scope), label).toEqual(compactRuns(runs));
      const exported = await store.exportScopes([scope], { runs: true });
      const id = scopeId(scope);
      expect(exported.runs.get(id) ?? [], label).toEqual(compactRuns(runs));
      expect(exported.coverage.get(id) ?? [], label).toEqual(mergeRuns(runs).coverage);
    }

    it('drops a homeserver of many scopes and evicts scopes, one of them twice, in one commit', async () => {
      const store = fresh();
      const dropped = Array.from({ length: 40 }, (_, i): ScopeKey => ({ ...META, author: `a${i}`, homeserver: 'hs2' }));
      const kept = [META, { ...META, author: 'bob' }];
      await store.commit({
        applyRuns: [...dropped, ...kept].map((scope) => runWith(0, 10, [rec('a', 2), rec('b', 6)], scope)),
      });

      await store.commit({
        deleteHomeservers: [{ homeserver: 'hs2', epoch: 'r1.a' }],
        evictions: [
          { scope: META, cutoff: c(6) },
          { scope: META, cutoff: c(3) },
          { scope: kept[1], cutoff: c(3) },
        ],
      });

      expect(sortedScopes(await store.listScopes())).toEqual(sortedScopes(kept));
      await expectScopeOf(store, META, evictBelow([runWith(0, 10, [rec('a', 2), rec('b', 6)])], c(6)));
      await expectScopeOf(store, kept[1], evictBelow([runWith(0, 10, [rec('a', 2), rec('b', 6)], kept[1])], c(3)));
    });

    it('reads nothing from an empty store', async () => {
      const store = fresh();

      await expectScopeOf(store, META, []);
      expect(await store.listScopes()).toEqual([]);
      expect(await store.readUserHomeserver('alice')).toBeNull();
      expect(await store.readHomeserverState('hs1')).toEqual(EMPTY_HOMESERVER_STATE);
      expect(await store.readScopeMembers('alice')).toEqual(new Map());
    });

    it('merges runs into their scopes and lists the scopes', async () => {
      const store = fresh();
      const other: RunMeta = { ...META, group: 'graph' };

      await store.commit({ applyRuns: [runOf(0, 2), runOf(0, 1, other)] });
      await store.commit({ applyRuns: [runOf(2, 4)] });

      await expectScopeOf(store, META, [runOf(0, 2), runOf(2, 4)]);
      expect(await store.exportRuns(META)).toEqual([runOf(0, 4)]);
      await expectScopeOf(store, other, [runOf(0, 1, other)]);
      expect(sortedScopes(await store.listScopes())).toEqual(sortedScopes([META, other]));
    });

    it('reads many scopes at once as it reads each, in the order asked, sharing nothing', async () => {
      const store = fresh();
      const other: RunMeta = { ...META, author: 'bob' };
      const missing: RunMeta = { ...META, group: 'graph' };
      const runs = [runWith(0, 10, [rec('a', 4), tomb('b', 7)]), runWith(20, 30, [rec('c', 25)])];
      await store.commit({ applyRuns: [...runs, runOf(0, 3, other)] });

      const read = await readScopesOf(store, [other, missing, META, other]);

      expect(read).toEqual([
        mergeRuns([runOf(0, 3, other)]),
        mergeRuns([]),
        mergeRuns(runs),
        mergeRuns([runOf(0, 3, other)]),
      ]);
      read[0].entries.clear();
      read[0].coverage.length = 0;
      expect(read[3]).toEqual(mergeRuns([runOf(0, 3, other)]));
      expect(await readScopesOf(store, [])).toEqual([]);
    });

    it('keeps the highest cursor per path, tombstones included, and serves only above a gap', async () => {
      const store = fresh();
      const runs = [
        runWith(0, 10, [rec('a', 4), rec('b', 5)]),
        runWith(20, 30, [tomb('a', 25), rec('c', 22)]),
        runWith(10, 20, [rec('a', 15), rec('b', 12)]),
      ];

      await store.commit({ applyRuns: runs.slice(0, 2) });
      const split = await store.readScope(META);
      expect(split.coverage).toEqual([
        { tail: c(0), head: c(10) },
        { tail: c(20), head: c(30) },
      ]);
      expect([...split.live.keys()]).toEqual(['c']);
      expect(await store.exportRuns(META)).toHaveLength(2);
      await expectScopeOf(store, META, runs.slice(0, 2));

      await store.commit({ applyRuns: runs.slice(2) });
      const joined = await store.readScope(META);
      expect(joined.entries.get('a')).toEqual(tomb('a', 25));
      expect([...joined.live.keys()]).toEqual(['b', 'c']);
      await expectScopeOf(store, META, runs);
    });

    it('rejects a run that disagrees with a stored event, changing nothing', async () => {
      const store = fresh();
      const first = runWith(0, 10, [rec('a', 5, 'h1')]);
      await store.commit({ applyRuns: [first] });

      // The first run of the batch applies cleanly; the throw must undo it too.
      for (const conflicting of [tomb('a', 5), rec('a', 5, 'h2')]) {
        const batch: StoreBatch<Payload> = {
          applyRuns: [runWith(10, 12, [rec('b', 12)]), runWith(0, 10, [conflicting])],
          userHomeservers: [{ user: 'alice', value: { homeserver: 'hs1', signedAt: 3, resolvedAt: 5 } }],
        };
        await expect(store.commit(batch)).rejects.toThrow(InvalidIndexInputError);
      }
      await expectScopeOf(store, META, [first]);
      expect(await store.readUserHomeserver('alice')).toBeNull();

      await store.commit({ applyRuns: [runWith(0, 10, [rec('a', 5)])] });
      await expectScopeOf(store, META, [first]);
    });

    it('keeps scopes apart by author, homeserver and group', async () => {
      const store = fresh();
      const scopes: RunMeta[] = [
        META,
        { ...META, author: 'bob' },
        { ...META, homeserver: 'hs2' },
        { ...META, group: 'graph' },
      ];
      await store.commit({ applyRuns: scopes.map((scope, i) => runOf(0, i + 1, scope)) });

      for (const [i, scope] of scopes.entries()) await expectScopeOf(store, scope, [runOf(0, i + 1, scope)]);
      expect(sortedScopes(await store.listScopes())).toEqual(sortedScopes(scopes));
    });

    it('deletes every scope of a homeserver only', async () => {
      const store = fresh();
      const elsewhere: RunMeta = { ...META, homeserver: 'hs2' };
      await store.commit({ applyRuns: [runOf(0, 2), runOf(0, 2, { ...META, author: 'bob' }), runOf(0, 3, elsewhere)] });

      await store.commit({ deleteHomeservers: [{ homeserver: 'hs1', epoch: 'r5.a' }] });

      expect(await store.listScopes()).toEqual([elsewhere]);
      await expectScopeOf(store, META, []);
      await expectScopeOf(store, elsewhere, [runOf(0, 3, elsewhere)]);
    });

    it('sets record data only on the record still stored at that cursor, as its one-event run would', async () => {
      const store = fresh();
      const bare = (path: string, cursor: number): Entry<Payload> => ({ kind: 'record', path, cursor: c(cursor) });
      const elsewhere: RunMeta = { ...META, homeserver: 'hs2' };
      const runs = [
        runWith(0, 10, [bare('a', 4), tomb('b', 7), bare('d', 9)]),
        runWith(0, 3, [bare('a', 3)], elsewhere),
      ];
      await store.commit({ applyRuns: runs });
      const fill = (scope: RunMeta, path: string, cursor: number) => ({
        scope,
        path,
        cursor: c(cursor),
        data: { n: cursor },
      });

      await store.commit({
        // The record at its cursor; a tombstone; an older cursor of a path; a path and a scope never stored.
        recordData: [
          fill(META, 'a', 4),
          fill(META, 'b', 7),
          fill(META, 'd', 8),
          fill(META, 'e', 5),
          fill({ ...META, author: 'bob' }, 'a', 4),
        ],
      });

      await expectScopeOf(store, META, [runs[0], runWith(3, 4, [rec('a', 4)])]);
      expect(sortedScopes(await store.listScopes())).toEqual(sortedScopes([META, elsewhere]));
      await store.commit({ deleteHomeservers: [{ homeserver: 'hs2', epoch: 'r5.a' }] });
      await store.commit({ recordData: [fill(elsewhere, 'a', 3)] });
      expect(await store.listScopes()).toEqual([META]);
      await expect(store.commit({ recordData: [fill(META, 'a', -1)] })).rejects.toThrow(InvalidIndexInputError);
    });

    it('evicts at or below a cutoff as the pure eviction does, and drops a scope evicted whole', async () => {
      const store = fresh();
      const other: RunMeta = { ...META, author: 'bob' };
      const runs = [runWith(0, 10, [rec('a', 4), tomb('b', 10)]), runWith(15, 30, [rec('a', 20), rec('c', 16)])];
      await store.commit({ applyRuns: [...runs, runOf(0, 3, other)] });

      await store.commit({ evictions: [{ scope: META, cutoff: c(16) }] });

      const evicted = evictBelow(compactRuns(runs), c(16));
      expect(evicted).toEqual([runWith(16, 30, [rec('a', 20)])]);
      await expectScopeOf(store, META, evicted);
      await expectScopeOf(store, other, [runOf(0, 3, other)]);

      await store.commit({ evictions: [{ scope: META, cutoff: c(30) }] });
      await expectScopeOf(store, META, []);
      expect(await store.listScopes()).toEqual([other]);
      await expect(store.commit({ evictions: [{ scope: other, cutoff: c(-1) }] })).rejects.toThrow(
        InvalidIndexInputError,
      );
      await expectScopeOf(store, other, [runOf(0, 3, other)]);
    });

    it('applies the same run twice without changing anything', async () => {
      const store = fresh();
      const runs = [runWith(0, 10, [rec('a', 4), tomb('b', 7)]), runWith(20, 30, [rec('b', 25)])];
      await store.commit({ applyRuns: runs });
      const scope = await store.readScope(META);
      const exported = await store.exportRuns(META);

      await store.commit({ applyRuns: runs });
      await store.commit({ applyRuns: exported });

      expect(await store.readScope(META)).toEqual(scope);
      expect(await store.exportRuns(META)).toEqual(exported);
    });

    it('copies runs on the way in and out', async () => {
      const store = fresh();
      const run = runWith(0, 2, [rec('a', 1), tomb('b', 2)]);
      await store.commit({ applyRuns: [run] });

      run.entries.length = 0;
      run.head = c(9);
      const read = await store.readScope(META);
      read.entries.clear();
      read.live.clear();
      read.coverage.length = 0;
      (await store.readCoverage(META)).length = 0;
      const exported = await store.exportRuns(META);
      exported[0].entries.length = 0;
      exported[0].head = c(9);

      await expectScopeOf(store, META, [runWith(0, 2, [rec('a', 1), tomb('b', 2)])]);
    });

    it('copies every other value on the way in and out', async () => {
      const store = fresh();
      const user = { homeserver: 'hs1', signedAt: 3, resolvedAt: 5 };
      const highWater = mark(9, 'alice');
      const members = new Map([['alice', 0]]);
      await store.commit({ userHomeservers: [{ user: 'alice', value: user }] });
      await store.commit({ homeserverStates: [{ homeserver: 'hs1', patch: { highWater } }] });
      await store.commit({ scopeMembers: [{ seed: 'alice', members }] });

      user.resolvedAt = 6;
      highWater.cursor = c(10);
      highWater.event.path = '/pub/other';
      members.set('bob', 1);
      const readUser = await store.readUserHomeserver('alice');
      if (readUser !== null) readUser.resolvedAt = 7;
      const readState = await store.readHomeserverState('hs1');
      if (readState.highWater !== null) readState.highWater.cursor = c(11);
      if (readState.highWater?.event) readState.highWater.event.path = '/pub/again';
      readState.failure = { failures: 1, retryAt: 1 };
      (await store.readScopeMembers('alice')).set('carol', 2);

      expect(await store.readUserHomeserver('alice')).toEqual({ homeserver: 'hs1', signedAt: 3, resolvedAt: 5 });
      expect(await store.readHomeserverState('hs1')).toEqual({
        ...EMPTY_HOMESERVER_STATE,
        highWater: mark(9, 'alice'),
      });
      expect(await store.readScopeMembers('alice')).toEqual(new Map([['alice', 0]]));
    });

    it('rejects an invalid run, changing nothing', async () => {
      const store = fresh();

      await expect(store.commit({ applyRuns: [runOf(0, 2), runOf(3, 3)] })).rejects.toThrow(InvalidIndexInputError);
      await expect(store.commit({ applyRuns: [runOf(0, 2), runWith(0, 2, [rec('a', 3)])] })).rejects.toThrow(
        InvalidIndexInputError,
      );
      expect(await store.listScopes()).toEqual([]);
    });

    it('applies a commit whole or not at all', async () => {
      const store = fresh();
      await store.commit({ applyRuns: [runOf(0, 2)] });
      const batch: StoreBatch<Payload> = {
        deleteHomeservers: [{ homeserver: 'hs1', epoch: 'r5.a' }],
        userHomeservers: [{ user: 'alice', value: { homeserver: 'hs1', signedAt: 3, resolvedAt: 5 } }],
        homeserverStates: [{ homeserver: 'hs1', patch: { failure: { failures: 1, retryAt: 60 } } }],
        scopeMembers: [{ seed: 'alice', members: new Map([['alice', 0]]) }],
      };

      await expect(store.commit({ ...batch, applyRuns: [runOf(2, 4), runOf(5, 5)] })).rejects.toThrow(
        InvalidIndexInputError,
      );
      await expectScopeOf(store, META, [runOf(0, 2)]);
      expect(await store.readUserHomeserver('alice')).toBeNull();
      expect(await store.readHomeserverState('hs1')).toEqual(EMPTY_HOMESERVER_STATE);
      expect(await store.readScopeMembers('alice')).toEqual(new Map());

      await store.commit({ ...batch, applyRuns: [runOf(2, 4)] });
      await expectScopeOf(store, META, [runOf(2, 4)]);
      expect(await store.readUserHomeserver('alice')).toEqual({ homeserver: 'hs1', signedAt: 3, resolvedAt: 5 });
      expect((await store.readHomeserverState('hs1')).failure).toEqual({ failures: 1, retryAt: 60 });
      expect(await store.readScopeMembers('alice')).toEqual(new Map([['alice', 0]]));
    });

    it('applies a commit in order: deletions, evictions, then runs', async () => {
      const store = fresh();
      await store.commit({ applyRuns: [runOf(0, 2)] });

      await store.commit({
        deleteHomeservers: [{ homeserver: 'hs1', epoch: 'r5.a' }],
        evictions: [{ scope: META, cutoff: c(3) }],
        applyRuns: [runOf(2, 5)],
      });

      await expectScopeOf(store, META, [runOf(2, 5)]);
    });

    it('applies the runs of one scope in a commit in order, then data on what those runs left', async () => {
      const store = fresh();
      const bob: ScopeKey = { ...META, author: 'bob' };
      const runs = [runWith(0, 5, [rec('a', 3)]), runWith(5, 9, [rec('a', 8), tomb('b', 9)])];
      const bare: Entry<Payload> = { kind: 'record', path: 'x', cursor: c(2) };

      const { stamp } = await store.commit({
        applyRuns: [...runs, runWith(0, 2, [bare], bob)],
        recordData: [
          { scope: bob, path: 'x', cursor: c(2), data: { n: 42 } },
          // Replaced by the second run of the same commit: sets nothing.
          { scope: META, path: 'a', cursor: c(3), data: { n: 7 } },
          { scope: { ...META, author: 'carol' }, path: 'x', cursor: c(2), data: { n: 1 } },
        ],
      });

      await expectScopeOf(store, META, runs);
      await expectScopeOf(store, bob, [runWith(0, 2, [{ ...bare, data: { n: 42 } }], bob)]);
      expect(await store.listScopes()).toHaveLength(2);
      const exported = await store.exportScopes([META, bob], { runs: true });
      expect([...exported.stamps.values()]).toEqual([stamp, stamp]);
      expect(exported.written.get(scopeId(bob))).toEqual(new Map([['x', stamp]]));
    });

    it('keeps homeserver state fields a patch leaves out, per homeserver', async () => {
      const store = fresh();

      await store.commit({ homeserverStates: [{ homeserver: 'hs1', patch: { highWater: mark(9, 'alice') } }] });
      await store.commit({
        homeserverStates: [{ homeserver: 'hs1', patch: { failure: { failures: 1, retryAt: 60 } } }],
      });
      await store.commit({
        homeserverStates: [{ homeserver: 'hs2', patch: { failure: { failures: 2, retryAt: 70 } } }],
      });
      await store.commit({ homeserverStates: [{ homeserver: 'hs1', patch: { failure: null } }] });

      expect(await store.readHomeserverState('hs1')).toEqual({
        ...EMPTY_HOMESERVER_STATE,
        highWater: mark(9, 'alice'),
      });
      expect(await store.readHomeserverState('hs2')).toEqual({
        ...EMPTY_HOMESERVER_STATE,
        failure: { failures: 2, retryAt: 70 },
      });
    });

    it('only ever raises the high-water mark, whatever order the patches come in', async () => {
      const store = fresh();

      await store.commit({ homeserverStates: [{ homeserver: 'hs1', patch: { highWater: mark(9, 'alice') } }] });
      await store.commit({
        homeserverStates: [
          { homeserver: 'hs1', patch: { highWater: mark(4, 'bob') } },
          { homeserver: 'hs1', patch: { highWater: mark(9, 'carol') } },
        ],
      });
      expect((await store.readHomeserverState('hs1')).highWater).toEqual(mark(9, 'alice'));

      await store.commit({ homeserverStates: [{ homeserver: 'hs1', patch: { highWater: mark(12, 'bob') } }] });
      expect((await store.readHomeserverState('hs1')).highWater).toEqual(mark(12, 'bob'));
    });

    it('starts the epoch it names without a mark when it deletes a homeserver, keeping its failures', async () => {
      const store = fresh();
      await store.commit({ applyRuns: [runOf(0, 2), runOf(0, 3, { ...META, homeserver: 'hs2' })] });
      await store.commit({
        homeserverStates: [
          {
            homeserver: 'hs1',
            patch: {
              highWater: mark(9, 'alice'),
              failure: { failures: 1, retryAt: 60 },
            },
          },
        ],
      });

      await store.commit({ deleteHomeservers: [{ homeserver: 'hs1', epoch: 'r5.a' }] });
      await store.commit({
        deleteHomeservers: [{ homeserver: 'hs1', epoch: 'r6.b' }],
        homeserverStates: [{ homeserver: 'hs1', patch: { highWater: mark(2, 'bob') } }],
      });

      expect(await store.readHomeserverState('hs1')).toEqual({
        ...EMPTY_HOMESERVER_STATE,
        highWater: mark(2, 'bob'),
        epoch: 'r6.b',
        failure: { failures: 1, retryAt: 60 },
      });
      expect(await store.readHomeserverState('hs2')).toEqual(EMPTY_HOMESERVER_STATE);
      expect(await store.listScopes()).toEqual([{ ...META, homeserver: 'hs2' }]);
    });

    it('changes nothing for a batch read under an epoch that is no longer current', async () => {
      const store = fresh();
      const hs2: RunMeta = { ...META, homeserver: 'hs2' };
      await store.commit({ applyRuns: [runOf(0, 2), runOf(0, 2, hs2)] });
      await store.commit({ deleteHomeservers: [{ homeserver: 'hs1', epoch: 'r5.a' }] });
      const stale: StoreBatch<Payload> = {
        readAt: [
          { homeserver: 'hs1', epoch: '' },
          { homeserver: 'hs2', epoch: '' },
        ],
        deleteHomeservers: [{ homeserver: 'hs2', epoch: 'r5.b' }],
        applyRuns: [runOf(2, 4), runOf(2, 4, hs2)],
        recordData: [{ scope: hs2, path: 'a', cursor: c(2), data: { n: 7 } }],
        userHomeservers: [{ user: 'alice', value: { homeserver: 'hs1', signedAt: 3, resolvedAt: 5 } }],
        homeserverStates: [
          { homeserver: 'hs1', patch: { highWater: mark(4, 'alice') } },
          { homeserver: 'hs2', patch: { clock: [{ cursor: c(3), ms: 3 }] } },
        ],
        scopeMembers: [{ seed: 'alice', members: new Map([['alice', 0]]) }],
      };

      expect(await store.commit(stale)).toEqual({ stale: true, stamp: null, removed: [], written: [] });

      await expectScopeOf(store, META, []);
      await expectScopeOf(store, hs2, [runOf(0, 2, hs2)]);
      expect(await store.readUserHomeserver('alice')).toBeNull();
      expect(await store.readHomeserverState('hs1')).toEqual({ ...EMPTY_HOMESERVER_STATE, epoch: 'r5.a' });
      expect(await store.readHomeserverState('hs2')).toEqual(EMPTY_HOMESERVER_STATE);
      expect(await store.readScopeMembers('alice')).toEqual(new Map());

      const current = { ...stale, readAt: [{ homeserver: 'hs1', epoch: 'r5.a' }], deleteHomeservers: [] };
      expect(await store.commit(current)).toMatchObject({ stale: false, stamp: expect.any(Number) });
      await expectScopeOf(store, META, [runOf(2, 4)]);
      expect((await store.readHomeserverState('hs1')).highWater).toEqual(mark(4, 'alice'));
      // Taken, though it changed no scope: what it holds is in the store already.
      expect(await store.commit({ readAt: current.readAt, applyRuns: [runOf(2, 4)] })).toEqual({
        stale: false,
        stamp: null,
        removed: [],
        written: [],
      });
    });

    it('changes nothing for a batch whose run continues a head no longer in its scope’s top range', async () => {
      const store = fresh();
      const other: RunMeta = { ...META, author: 'bob' };
      await store.commit({ applyRuns: [runOf(0, 4), runOf(0, 4, other)] });
      // A head inside the top range, its end included, continues it; one in a lower range or past the head does not.
      const continuing = (head: number, meta: RunMeta = META): StoreBatch<Payload> => ({
        continues: [{ scope: meta, at: c(head) }],
        applyRuns: [runOf(head, 9, meta)],
        visits: [{ author: 'alice', group: null, paths: [], kind: 'user', at: 1 }],
      });
      expect(await store.commit(continuing(5))).toEqual({ stale: true, stamp: null, removed: [], written: [] });
      expect(await store.commit(continuing(2))).toMatchObject({ stale: false });
      await expectScopeOf(store, META, [runWith(0, 9, [rec('a', 9)])]);

      expect(await store.commit({ evictions: [{ scope: other, cutoff: c(10) }] })).toMatchObject({ removed: [other] });
      expect(await store.commit(continuing(4, other))).toEqual({ stale: true, stamp: null, removed: [], written: [] });
      await expectScopeOf(store, other, []);
      expect(await store.readVisits()).toEqual([{ author: 'alice', group: null, paths: [], kind: 'user', at: 1 }]);
      await store.commit({ applyRuns: [runOf(10, 12), runOf(0, 6, other)] });
      expect(await store.commit(continuing(4, other))).toMatchObject({ stale: false });
      await expectScopeOf(store, other, [runWith(0, 9, [rec('a', 9)], other)]);
    });

    it('changes nothing for a batch whose run continues a tail downwards once it is no longer the top range’s', async () => {
      const store = fresh();
      await store.commit({ applyRuns: [runOf(6, 9)] });
      // A slice read below the stored tail 6: refused once the scope is gone, as after an eviction.
      const below: StoreBatch<Payload> = { continues: [{ scope: META, at: c(6) }], applyRuns: [runOf(3, 6)] };
      await store.commit({ evictions: [{ scope: META, cutoff: c(9) }] });
      expect(await store.commit(below)).toEqual({ stale: true, stamp: null, removed: [], written: [] });
      await expectScopeOf(store, META, []);
      // A newer range read since that holds the tail takes it.
      await store.commit({ applyRuns: [runOf(5, 12)] });
      expect(await store.commit(below)).toMatchObject({ stale: false });
      await expectScopeOf(store, META, [runWith(3, 12, [rec('a', 12)])]);
    });

    it('changes nothing for a batch made on members that are no longer the stored ones', async () => {
      const store = fresh();
      const empty = new Map<string, number>();
      const published = new Map([
        ['alice', 0],
        ['bob', 1],
      ]);
      const made: StoreBatch<Payload> = {
        readMembers: { seed: 'alice', members: empty },
        applyRuns: [runOf(0, 4)],
        scopeMembers: [{ seed: 'alice', members: new Map([['alice', 0]]) }],
      };
      await store.commit({ scopeMembers: [{ seed: 'alice', members: published }] });
      expect(await store.commit(made)).toEqual({ stale: true, stamp: null, removed: [], written: [] });
      expect(await store.readScopeMembers('alice')).toEqual(published);
      await expectScopeOf(store, META, []);
      expect(await store.commit({ ...made, readMembers: { seed: 'alice', members: published } })).toMatchObject({
        stale: false,
      });
      expect(await store.readScopeMembers('alice')).toEqual(new Map([['alice', 0]]));
    });

    it('reports the scopes a commit removed whole, and none a run of the same batch wrote again', async () => {
      const store = fresh();
      const hs2: RunMeta = { ...META, homeserver: 'hs2' };
      const bob: RunMeta = { ...META, author: 'bob' };
      await store.commit({ applyRuns: [runOf(0, 4), runOf(0, 4, hs2), runOf(0, 4, bob)] });
      expect(await store.commit({ evictions: [{ scope: META, cutoff: c(2) }] })).toMatchObject({ removed: [] });
      const dropped = await store.commit({
        deleteHomeservers: [{ homeserver: 'hs2', epoch: 'r5.a' }],
        evictions: [{ scope: META, cutoff: c(9) }],
      });
      expect(sortedScopes(dropped.removed)).toEqual(sortedScopes([META, hs2]));
      const again = await store.commit({
        deleteHomeservers: [{ homeserver: 'hs1', epoch: 'r6.a' }],
        applyRuns: [runOf(0, 2, bob)],
      });
      expect(again.removed).toEqual([]);
    });

    it('keeps a visit per author and group at its latest time, and ends one unless asked for since', async () => {
      const store = fresh();
      const user = { author: 'alice', group: null, paths: [], kind: 'user', at: 5 };
      const leaf = { author: 'alice', group: 'post:1', paths: ['/p/1'], kind: 'post', at: 5 };
      await store.commit({ visits: [user, leaf, { ...user, at: 3 }] });
      expect(sortedVisits(await store.readVisits())).toEqual(sortedVisits([user, leaf]));

      await store.commit({ visits: [{ ...leaf, at: 9 }], endVisits: [{ author: 'alice', group: 'post:1', at: 5 }] });
      await store.commit({ endVisits: [{ author: 'alice', group: null, at: 5 }] });

      expect(await store.readVisits()).toEqual([{ ...leaf, at: 9 }]);
      await expect(store.commit({ visits: [{ ...user, at: Number.NaN }] })).rejects.toThrow(InvalidIndexInputError);
    });

    it('stamps a scope higher at each commit that changes it, and each entry with the commit that wrote it', async () => {
      const store = fresh();
      const other: RunMeta = { ...META, author: 'bob' };
      const bare = (path: string, cursor: number): Entry<Payload> => ({ kind: 'record', path, cursor: c(cursor) });
      const read = async () => {
        const exported = await store.exportScopes([META, other], { runs: true });
        return {
          stamp: exported.stamps.get(scopeId(META)) ?? -1,
          written: exported.written.get(scopeId(META)) ?? new Map<string, number>(),
          other: exported.stamps.get(scopeId(other)) ?? -1,
        };
      };

      await store.commit({ applyRuns: [runWith(10, 20, [bare('a', 12), rec('b', 15)])] });
      const first = await read();
      expect(first.written).toEqual(
        new Map([
          ['a', first.stamp],
          ['b', first.stamp],
        ]),
      );
      expect((await store.exportScopes([META], { runs: false })).stamps.get(scopeId(META))).toBe(first.stamp);

      // The same run again, another scope, data for a record no longer stored: nothing of the scope changes.
      await store.commit({ applyRuns: [runWith(10, 20, [bare('a', 12), rec('b', 15)])] });
      await store.commit({ applyRuns: [runOf(0, 3, other)] });
      await store.commit({ recordData: [{ scope: META, path: 'a', cursor: c(11), data: { n: 1 } }] });
      const still = await read();
      expect([still.stamp, still.written]).toEqual([first.stamp, first.written]);
      expect(still.other).toBeGreaterThan(first.stamp);

      await store.commit({ recordData: [{ scope: META, path: 'a', cursor: c(12), data: { n: 12 } }] });
      const filled = await read();
      expect(filled.stamp).toBeGreaterThan(still.other);
      expect(filled.written).toEqual(
        new Map([
          ['a', filled.stamp],
          ['b', first.stamp],
        ]),
      );
      expect(filled.other).toBe(still.other);

      // Coverage alone moves it, below as above.
      await store.commit({ applyRuns: [runWith(5, 10, [])] });
      const below = await read();
      expect(below.stamp).toBeGreaterThan(filled.stamp);
      expect(below.written).toEqual(filled.written);
      await store.commit({ evictions: [{ scope: META, cutoff: c(12) }] });
      const evicted = await read();
      expect(evicted.stamp).toBeGreaterThan(below.stamp);
      expect(evicted.written).toEqual(new Map([['b', first.stamp]]));

      await store.commit({ deleteHomeservers: [{ homeserver: 'hs1', epoch: 'r5.a' }] });
      await store.commit({ applyRuns: [runWith(10, 20, [rec('b', 15)])] });
      const again = await read();
      expect(again.stamp).toBeGreaterThan(evicted.stamp);
      expect(again.written).toEqual(new Map([['b', again.stamp]]));
    });

    it('merges clock samples into the stored clock, which a deletion empties', async () => {
      const store = fresh();
      const HOUR = 60 * 60 * 1000;
      const sample = (cursor: number, hours: number) => ({ cursor: c(cursor), ms: hours * HOUR });

      await store.commit({
        homeserverStates: [{ homeserver: 'hs1', patch: { clock: [sample(10, 1), sample(30, 3)] } }],
      });
      await store.commit({
        homeserverStates: [
          { homeserver: 'hs1', patch: { clock: [sample(20, 2), sample(25, 0), sample(26, 2)] } },
          { homeserver: 'hs1', patch: { highWater: mark(30, 'bob') } },
        ],
      });
      await store.commit({
        homeserverStates: [{ homeserver: 'hs1', patch: { failure: { failures: 1, retryAt: 60 } } }],
      });

      expect(await store.readHomeserverState('hs1')).toEqual({
        ...EMPTY_HOMESERVER_STATE,
        highWater: mark(30, 'bob'),
        failure: { failures: 1, retryAt: 60 },
        // Per hour the sample at the lowest cursor, a backdated one included: the table built from it leaves that out.
        clock: [sample(10, 1), sample(20, 2), sample(25, 0), sample(30, 3)],
      });
      await store.commit({ deleteHomeservers: [{ homeserver: 'hs1', epoch: 'r5.a' }] });
      expect((await store.readHomeserverState('hs1')).clock).toEqual([]);
    });

    it('names a homeserver never read once, and only a deletion names it again', async () => {
      const store = fresh();
      await store.commit({ applyRuns: [runOf(0, 2)] });

      await store.commit({ homeserverStates: [{ homeserver: 'hs1', patch: { epoch: 'c5.a' } }] });
      await store.commit({ homeserverStates: [{ homeserver: 'hs1', patch: { epoch: 'c4.b' } }] });

      expect((await store.readHomeserverState('hs1')).epoch).toBe('c5.a');
      await expectScopeOf(store, META, [runOf(0, 2)]);
      await store.commit({ deleteHomeservers: [{ homeserver: 'hs1', epoch: 'r6.c' }] });
      await store.commit({ homeserverStates: [{ homeserver: 'hs1', patch: { epoch: 'c4.b' } }] });
      expect((await store.readHomeserverState('hs1')).epoch).toBe('r6.c');
      await expect(
        store.commit({ homeserverStates: [{ homeserver: 'hs1', patch: { epoch: 'not one' } }] }),
      ).rejects.toThrow(InvalidIndexInputError);
      await expect(store.commit({ deleteHomeservers: [{ homeserver: 'hs1', epoch: '-1' }] })).rejects.toThrow(
        InvalidIndexInputError,
      );
    });

    it('exports scopes with the state of their homeservers, read together', async () => {
      const store = fresh();
      const hs2: RunMeta = { ...META, homeserver: 'hs2' };
      const missing: RunMeta = { ...META, author: 'bob' };
      const runs = [runWith(0, 10, [rec('a', 4), tomb('b', 7)]), runWith(20, 30, [rec('c', 25)])];
      await store.commit({ applyRuns: [...runs, runOf(0, 3, hs2)] });
      await store.commit({
        homeserverStates: [{ homeserver: 'hs1', patch: { epoch: 'c5.a', highWater: mark(30, 'alice') } }],
      });

      const coverage = await store.exportScopes([META, hs2, missing], { runs: false });
      expect(coverage.homeservers).toEqual(
        new Map([
          ['hs1', await store.readHomeserverState('hs1')],
          ['hs2', EMPTY_HOMESERVER_STATE],
        ]),
      );
      expect(coverage.coverage).toEqual(
        new Map([
          [scopeId(META), mergeRuns(runs).coverage],
          [scopeId(hs2), [{ tail: c(0), head: c(3) }]],
        ]),
      );
      expect(coverage.runs).toEqual(new Map());

      // A deletion committed while the export reads: the runs and the epoch come from the same side of it.
      const [exported] = await Promise.all([
        store.exportScopes([META, hs2], { runs: true }),
        store.commit({
          readAt: [{ homeserver: 'hs1', epoch: 'c5.a' }],
          deleteHomeservers: [{ homeserver: 'hs1', epoch: 'r6.b' }],
        }),
      ]);
      const epoch = exported.homeservers.get('hs1')?.epoch;
      expect(exported.runs.get(scopeId(META)) ?? []).toEqual(epoch === 'c5.a' ? compactRuns(runs) : []);
      expect(exported.runs.get(scopeId(hs2))).toEqual([runOf(0, 3, hs2)]);
      const after = await store.exportScopes([META], { runs: true });
      expect([after.homeservers.get('hs1')?.epoch, after.runs.size]).toEqual(['r6.b', 0]);
    });

    it('stores user homeservers and scope members per key, a scope member list the last write winning', async () => {
      const store = fresh();

      await store.commit({
        userHomeservers: [{ user: 'bob', value: { homeserver: 'hs1', signedAt: 2, resolvedAt: 5 } }],
        scopeMembers: [{ seed: 'alice', members: new Map([['alice', 0]]) }],
      });
      await store.commit({
        userHomeservers: [{ user: 'carol', value: { homeserver: 'hs2', signedAt: 4, resolvedAt: 6 } }],
      });
      await store.commit({
        scopeMembers: [
          {
            seed: 'alice',
            members: new Map([
              ['alice', 0],
              ['bob', 1],
            ]),
          },
        ],
      });

      expect(await store.readUserHomeserver('bob')).toEqual({ homeserver: 'hs1', signedAt: 2, resolvedAt: 5 });
      expect(await store.readUserHomeserver('carol')).toEqual({ homeserver: 'hs2', signedAt: 4, resolvedAt: 6 });
      expect(await store.readUserHomeserver('dave')).toBeNull();
      expect(await store.readUserHomeservers(['carol', 'dave', 'bob'])).toEqual(
        new Map([
          ['carol', { homeserver: 'hs2', signedAt: 4, resolvedAt: 6 }],
          ['bob', { homeserver: 'hs1', signedAt: 2, resolvedAt: 5 }],
        ]),
      );
      expect(await store.readUserHomeservers([])).toEqual(new Map());
      expect(await store.readScopeMembers('alice')).toEqual(
        new Map([
          ['alice', 0],
          ['bob', 1],
        ]),
      );
      expect(await store.readScopeMembers('bob')).toEqual(new Map());
    });

    it('lists the records stored without data until data, a later entry, an eviction, a drop or unfillable ends it', async () => {
      const store = fresh();
      const bare = (path: string, cursor: number): Entry<Payload> => ({
        kind: 'record',
        path,
        cursor: c(cursor),
        hash: `h${cursor}`,
      });
      const listed = async () =>
        (await store.readUnfilled()).items.map(({ scope, record, epoch }) => [
          scope.author,
          record.path,
          Number(record.cursor),
          record.hash,
          epoch,
        ]);
      await store.commit({ homeserverStates: [{ homeserver: 'hs1', patch: { epoch: 'c1.a' } }] });
      await store.commit({ applyRuns: [runWith(0, 4, [bare('a', 1), rec('b', 2), tomb('c', 3), bare('d', 4)])] });
      expect(await listed()).toEqual([
        ['alice', 'a', 1, 'h1', 'c1.a'],
        ['alice', 'd', 4, 'h4', 'c1.a'],
      ]);

      await store.commit({ recordData: [{ scope: META, path: 'a', cursor: c(1), data: { n: 1 } }] });
      await store.commit({ unfillable: [{ scope: META, path: 'd', cursor: c(3) }] });
      expect(await listed()).toEqual([['alice', 'd', 4, 'h4', 'c1.a']]);
      await store.commit({ unfillable: [{ scope: META, path: 'd', cursor: c(4) }] });
      expect(await listed()).toEqual([]);
      // A later write of the path is another record, listed again; a delete ends it.
      await store.commit({ applyRuns: [runWith(4, 6, [bare('d', 5), bare('e', 6)])] });
      expect(await listed()).toEqual([
        ['alice', 'd', 5, 'h5', 'c1.a'],
        ['alice', 'e', 6, 'h6', 'c1.a'],
      ]);
      await store.commit({ applyRuns: [runWith(6, 7, [tomb('d', 7)])] });
      expect(await listed()).toEqual([['alice', 'e', 6, 'h6', 'c1.a']]);
      await store.commit({ evictions: [{ scope: META, cutoff: c(6) }] });
      expect(await listed()).toEqual([]);

      const bob = { ...META, author: 'bob' };
      await store.commit({ applyRuns: [runWith(0, 2, [bare('f', 2)], bob)] });
      await store.commit({ deleteHomeservers: [{ homeserver: 'hs1', epoch: 'r2.b' }] });
      // A log read again after a restore reuses cursors: no mark of the old one outlives it.
      await store.commit({ applyRuns: [runWith(0, 2, [bare('f', 2)], bob)] });
      expect(await listed()).toEqual([['bob', 'f', 2, 'h2', 'r2.b']]);
    });

    it('lists only the records whose path one of its `filePaths` matches whole', async () => {
      const store = fresh({
        filePaths: [
          ['/profile.json'],
          ['/tags/', { any: 'rest' }],
          ['/posts/', { any: 'timestampId' }, '/', { any: 'segmentOrEmpty' }, '.json'],
          ['/files/', { any: 'segment' }],
        ],
      });
      const bare = (path: string, cursor: number): Entry<Payload> => ({ kind: 'record', path, cursor: c(cursor) });
      const listed = [
        '/profile.json',
        '/tags/',
        '/tags/a/b',
        '/posts/0000000000000/.json',
        '/posts/0034ZDN9SS9N0/edit.json',
        '/posts/00FZZZZZZZZZY/x.json',
        '/posts/ZZG0000000002/x.json',
        '/posts/ZZZZZZZZZZZZY/x.json',
        '/files/a',
      ];
      const left = [
        '/profile.json.bak',
        '/x/profile.json',
        '/tag',
        // A last character that is odd, an alias, a time past a safe integer either way, a wrong length.
        '/posts/000000000000Z/x.json',
        '/posts/0000000000O00/x.json',
        '/posts/00000000000a0/x.json',
        '/posts/00G0000000000/x.json',
        '/posts/0100000000000/x.json',
        '/posts/ZZG0000000000/x.json',
        '/posts/000000000000/x.json',
        '/posts/00000000000000/x.json',
        '/posts/0000000000000/a/b.json',
        '/posts/0000000000000/x.jsonl',
        '/files/',
        '/files/a/b',
      ];
      const paths = [...listed, ...left].sort(comparePaths);
      await store.commit({
        applyRuns: [
          runWith(
            0,
            paths.length,
            paths.map((path, i) => bare(path, i + 1)),
          ),
        ],
      });

      expect((await store.readUnfilled()).items.map(({ record }) => record.path)).toEqual(
        [...listed].sort(comparePaths),
      );
    });

    it('lists none with no `filePaths`, and every one without the option', async () => {
      const bare = (path: string, cursor: number): Entry<Payload> => ({ kind: 'record', path, cursor: c(cursor) });
      const run = runWith(0, 2, [bare('a', 1), bare('b', 2)]);
      const none = fresh({ filePaths: [] });
      const every = fresh();
      await none.commit({ applyRuns: [run] });
      await every.commit({ applyRuns: [run] });

      expect((await none.readUnfilled()).items).toEqual([]);
      expect((await every.readUnfilled()).items.map(({ record }) => record.path)).toEqual(['a', 'b']);
    });

    it('lists the records of the scopes asked alone, and every one past a page of reads', async () => {
      const store = fresh();
      const other: ScopeKey = { ...META, author: 'bob' };
      const bare = (path: string, cursor: number): Entry<Payload> => ({ kind: 'record', path, cursor: c(cursor) });
      const many = Array.from({ length: 2500 }, (_, i) => bare(`p${String(i).padStart(5, '0')}`, i + 1));
      await store.commit({ applyRuns: [runWith(0, 2500, many), runWith(0, 1, [bare('b', 1)], other)] });

      expect((await store.readUnfilled([other])).items.map(({ record }) => record.path)).toEqual(['b']);
      expect((await store.readUnfilled([{ ...META, author: 'nobody' }])).items).toEqual([]);
      const mine = (await store.readUnfilled([META])).items;
      expect(mine.map(({ record }) => record.path)).toEqual(many.map(({ path }) => path));
      expect((await store.readUnfilled()).items).toHaveLength(2501);
      expect((await store.readScope(META)).entries.size).toBe(2500);
    });

    it('reads them a page at a time, each on from where the last ended, as one read does', async () => {
      const store = fresh();
      const other: ScopeKey = { ...META, author: 'bob' };
      const bare = (path: string, cursor: number): Entry<Payload> => ({ kind: 'record', path, cursor: c(cursor) });
      const many = Array.from({ length: 1500 }, (_, i) => bare(`p${String(i).padStart(5, '0')}`, i + 1));
      const few = [bare('a', 1), bare('b', 2), bare('c', 3)];
      await store.commit({ applyRuns: [runWith(0, 1500, many), runWith(0, 3, few, other)] });

      for (const scopes of [undefined, [other, META]]) {
        const whole = (await store.readUnfilled(scopes)).items;
        expect(whole).toHaveLength(1503);
        const paged: typeof whole = [];
        let after: UnfilledAfter | null = null;
        do {
          // 501 a page: the last page is full, and the one after it is none.
          const page: UnfilledPage<Payload> = await store.readUnfilled(scopes, { after, limit: 501 });
          expect(page.items.length).toBe(501);
          paged.push(...page.items);
          after = page.next;
        } while (after !== null);
        expect(paged).toEqual(whole);
      }
    });

    it('reads the records of a homeserver newest first, under a cursor, as many as asked', async () => {
      const store = fresh();
      const bob: ScopeKey = { ...META, author: 'bob' };
      const elsewhere: ScopeKey = { ...META, author: 'carol', homeserver: 'hs2' };
      const bare = (path: string, cursor: number): Entry<Payload> => ({
        kind: 'record',
        path,
        cursor: c(cursor),
        hash: `h${cursor}`,
      });
      await store.commit({ homeserverStates: [{ homeserver: 'hs1', patch: { epoch: 'c1.a' } }] });
      await store.commit({
        applyRuns: [
          runWith(0, 9, [bare('a', 1), bare('b', 5), rec('c', 6), bare('d', 9)]),
          runWith(0, 8, [bare('e', 2), bare('f', 8)], bob),
          runWith(0, 7, [bare('g', 7)], elsewhere),
        ],
      });
      await store.commit({ unfillable: [{ scope: META, path: 'b', cursor: c(5) }] });
      const newest = async (below: number | null, limit: number) => {
        const items = await store.readUnfilledNewest('hs1', below === null ? null : c(below), limit);
        return items.map(({ scope: s, record: r, epoch }) => [s.author, r.path, r.cursor, r.hash, epoch]);
      };
      const all = [
        ['alice', 'd', c(9), 'h9', 'c1.a'],
        ['bob', 'f', c(8), 'h8', 'c1.a'],
        ['bob', 'e', c(2), 'h2', 'c1.a'],
        ['alice', 'a', c(1), 'h1', 'c1.a'],
      ];

      expect(await newest(null, 10)).toEqual(all);
      expect(await newest(null, 2)).toEqual(all.slice(0, 2));
      expect(await newest(8, 10)).toEqual(all.slice(2));
      expect(await newest(9, 1)).toEqual(all.slice(1, 2));
      expect(await newest(1, 10)).toEqual([]);
      expect(await store.readUnfilledNewest('hs3', null, 10)).toEqual([]);
      await store.commit({ recordData: [{ scope: bob, path: 'f', cursor: c(8), data: { n: 8 } }] });
      expect(await newest(null, 10)).toEqual([all[0], ...all.slice(2)]);
    });

    it('reads on from the last cursor of a read to every record of the homeserver readUnfilled lists', async () => {
      const store = fresh();
      const other: ScopeKey = { ...META, author: 'bob', homeserver: 'hs2' };
      const bare = (path: string, cursor: number): Entry<Payload> => ({ kind: 'record', path, cursor: c(cursor) });
      const name = (i: number) => `p${String(i).padStart(5, '0')}`;
      // Cursors out of the paths' order.
      const many = Array.from({ length: 1500 }, (_, i) => bare(name(i), ((i * 7) % 1500) + 1));
      await store.commit({ applyRuns: [runWith(0, 1500, many), runWith(0, 3, [bare('x', 3)], other)] });

      const read: string[] = [];
      let page = await store.readUnfilledNewest('hs1', null, 501);
      read.push(...page.map(({ record }) => record.path));
      while (page.length === 501) {
        page = await store.readUnfilledNewest('hs1', page[page.length - 1].record.cursor, 501);
        read.push(...page.map(({ record }) => record.path));
      }
      const listed = (await store.readUnfilled()).items.filter(({ scope }) => scope.homeserver === 'hs1');
      const newestFirst = listed.sort((a, b) => Number(b.record.cursor - a.record.cursor));
      expect(read).toEqual(newestFirst.map(({ record }) => record.path));
    });

    it('keeps every scope of a full group whole from the stream start, whatever the batch, and others as given', async () => {
      const graph: ScopeKey = { ...META, group: 'graph' };
      const store = fresh({
        groups: [
          { id: 'graph', paths: ['/f/'], history: 'full' },
          { id: 'posts', paths: ['/p/'], history: 'window' },
        ],
      });
      // A writer's bug and never its input, so no error a crawl takes for a homeserver's fault.
      const refused = async (batch: StoreBatch<Payload>) => {
        const before = await store.exportScopes([graph, META], { runs: true });
        const error = await store.commit(batch).then(
          () => null,
          (thrown: unknown) => thrown,
        );
        expect(error).toBeInstanceOf(IndexerError);
        expect(error).not.toBeInstanceOf(InvalidIndexInputError);
        expect(await store.exportScopes([graph, META], { runs: true })).toEqual(before);
      };

      // Its newest part alone, with a windowed run that would apply on its own.
      await refused({ applyRuns: [runOf(4, 10, graph), runOf(20, 30)] });
      await store.commit({ applyRuns: [runOf(20, 30)] });
      await store.commit({ applyRuns: [runOf(0, 10, graph)] });
      // A gap above what is stored, or an eviction that would leave the newest part.
      await refused({ applyRuns: [runOf(12, 15, graph)] });
      await refused({ evictions: [{ scope: graph, cutoff: c(4) }] });
      // A run from the stream start in the same batch fills what the eviction leaves.
      await store.commit({ evictions: [{ scope: graph, cutoff: c(4) }], applyRuns: [runOf(0, 12, graph)] });
      await store.commit({ applyRuns: [runOf(12, 15, graph)] });
      await store.commit({ evictions: [{ scope: graph, cutoff: c(15) }] });

      expect(await store.readCoverage(graph)).toEqual([]);
      expect(await store.readCoverage(META)).toEqual([{ tail: c(20), head: c(30) }]);
    });

    it('keeps the resolution signed later, an older or equal one only moving the time it was asked', async () => {
      const store = fresh();
      const at = (homeserver: string, signedAt: number, resolvedAt: number) => ({
        user: 'bob',
        value: { homeserver, signedAt, resolvedAt },
      });

      await store.commit({ userHomeservers: [at('hs2', 20, 100)] });
      await store.commit({ userHomeservers: [at('hs1', 10, 200)] });
      expect(await store.readUserHomeserver('bob')).toEqual({ homeserver: 'hs2', signedAt: 20, resolvedAt: 200 });
      await store.commit({ userHomeservers: [at('hs2', 20, 150)] });
      expect(await store.readUserHomeserver('bob')).toEqual({ homeserver: 'hs2', signedAt: 20, resolvedAt: 200 });
      // Two in one batch: the later packet wins whichever comes first.
      await store.commit({ userHomeservers: [at('hs3', 30, 250), at('hs1', 11, 300)] });
      expect(await store.readUserHomeserver('bob')).toEqual({ homeserver: 'hs3', signedAt: 30, resolvedAt: 300 });
    });

    it(`equals the pure merge after every run of two scopes applied in any order (${options.seeds} seeds)`, async () => {
      const other: RunMeta = { ...GENERATED_META, author: 'bob' };
      for (let seed = 1; seed <= options.seeds; seed++) {
        const rng = seeded(seed);
        const store = fresh();
        const cases = [randomCase<Payload>(rng), randomCase<Payload>(rng, other)];
        const applied = new Map<ScopeKey, Run<Payload>[]>([
          [GENERATED_META, []],
          [other, []],
        ]);
        const scopeOfRun = (run: Run<Payload>) => (run.author === other.author ? other : GENERATED_META);

        for (const run of shuffled(rng, [...cases[0].runs, ...cases[1].runs])) {
          await store.commit({ applyRuns: [run] });
          applied.get(scopeOfRun(run))?.push(run);
          for (const [scope, runs] of applied) await expectScopeOf(store, scope, runs, `seed ${seed}`);
        }

        const cutoff: Cursor = c(int(rng, 0, cases[0].history.n));
        const evicted = evictBelow(compactRuns(applied.get(GENERATED_META) ?? []), cutoff);
        await store.commit({ evictions: [{ scope: GENERATED_META, cutoff }] });
        await expectScopeOf(store, GENERATED_META, evicted, `seed ${seed} cutoff ${cutoff}`);
        await expectScopeOf(store, other, applied.get(other) ?? [], `seed ${seed}`);
      }
    }, 60_000);

    it("gives a commit's written entries as copies the store keeps no reference to", async () => {
      const store = fresh();
      const { written } = await store.commit({ applyRuns: [runWith(0, 10, [rec('a', 4), rec('b', 5)])] });
      const before = await store.readScope(META);
      const entry = written[0].entries.get('a');
      if (entry?.kind === 'record') entry.data = { n: 99 };
      written[0].entries.clear();
      written[0].coverage.length = 0;

      expect(await store.readScope(META)).toEqual(before);
    });

    it(`tells each commit's writes so that a reader applying them holds every scope without a read (${options.seeds} seeds)`, async () => {
      const other: RunMeta = { ...GENERATED_META, author: 'bob' };
      for (let seed = 1; seed <= options.seeds; seed++) {
        const rng = seeded(seed);
        const store = fresh();
        const cases = [randomCase<Payload>(rng), randomCase<Payload>(rng, other)];
        // The reader's copy of each scope: its stamp, coverage and entries, made only of what the commits said.
        const held = new Map<string, { stamp: number; coverage: unknown; entries: Map<string, Entry<Payload>> }>();
        const follow = async (committed: Committed<Payload>) => {
          for (const scope of committed.removed) held.delete(scopeId(scope));
          for (const { scope, from, to, coverage, entries } of committed.written) {
            const known = held.get(scopeId(scope)) ?? { stamp: 0, coverage: [], entries: new Map() };
            expect(from, `seed ${seed}`).toBe(known.stamp);
            for (const [path, entry] of entries) {
              if (entry === undefined) known.entries.delete(path);
              else known.entries.set(path, entry);
            }
            held.set(scopeId(scope), { stamp: to, coverage, entries: known.entries });
          }
          for (const scope of [GENERATED_META, other]) {
            const stored = await store.readScope(scope);
            const copy = held.get(scopeId(scope));
            expect(copy?.coverage ?? [], `seed ${seed}`).toEqual(stored.coverage);
            expect(new Map([...(copy?.entries ?? [])].sort(([a], [b]) => comparePaths(a, b))), `seed ${seed}`).toEqual(
              stored.entries,
            );
          }
        };
        for (const run of shuffled(rng, [...cases[0].runs, ...cases[1].runs])) {
          await follow(await store.commit({ applyRuns: [run] }));
          // Data set on a record the run left, as a fill does.
          const record = run.entries.find((entry) => entry.kind === 'record');
          if (record !== undefined && int(rng, 0, 1) === 1) {
            await follow(
              await store.commit({
                recordData: [{ scope: run, path: record.path, cursor: record.cursor, data: { n: -1 } }],
              }),
            );
          }
        }
        const cutoff: Cursor = c(int(rng, 0, cases[0].history.n));
        await follow(await store.commit({ evictions: [{ scope: GENERATED_META, cutoff }] }));
        await follow(await store.commit({ evictions: [{ scope: other, cutoff: c(Number.MAX_SAFE_INTEGER) }] }));
        expect(held.has(scopeId(other)), `seed ${seed}`).toBe(false);
      }
    }, 60_000);
  });
}
