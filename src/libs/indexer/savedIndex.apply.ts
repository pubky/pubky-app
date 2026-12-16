import type { StoreChange } from './crawler.types';
import type { Domain } from './domain.types';
import { contactEpoch, type Epoch, NO_EPOCH, restoreEpoch } from './epoch';
import { shortHash } from './hash';
import { windowStartOf } from './history';
import { IndexerAbortedError, InvalidIndexInputError } from './indexer.errors';
import type { Run } from './indexer.types';
import type { IndexFileModel } from './indexFile';
import { mergeRuns } from './merge';
import { type KnownScopes, withApplied } from './savedIndex.known';
import {
  appliesTo,
  belowOwn,
  joiningRuns,
  type LogPlan,
  marksOf,
  outcomeOf,
  planOf,
  toVerify,
} from './savedIndex.plan';
import { fullGroupsOf, leavesFiles, markKey, sameMembers, scopeId, scopeOf } from './store.helpers';
import type { HighWater, IndexStore, MarkVerdict, ReadAt, ScopeKey, StoreBatch } from './store.types';
import { isOnTime, type TimeSample } from './timeTable';

/** Microseconds per millisecond, the unit a domain dates a path in and the one a clock keeps. */
const MICROS_PER_MS = BigInt(1000);
/** Plans one apply of files makes at most, each after a commit a restore or a first read overtook. */
const PLANS = 3;

/**
 * What one load or fold found of marks, each asked once, keyed by the epoch the store named the homeserver's log by
 * when it was asked: an answer speaks of that log only. `live`: the verdict on the mark. `stored`: whether the store
 * holds the mark's event itself.
 */
export interface Checks {
  live: Map<string, Promise<MarkVerdict>>;
  stored: Map<string, Promise<boolean>>;
}

export const newChecks = (): Checks => ({ live: new Map(), stored: new Map() });

/**
 * What applying files did, by `FileOutcome`: the files applied and pending, and how many were refused; how many runs
 * of full groups it left out as they joined nothing stored from the stream start (`joiningRuns`); what the store
 * changed, which it announced; and the leaf runs, of groups the domain does not read, read from a log the store holds,
 * which never go in the store.
 */
export interface Applied<D> {
  applied: IndexFileModel<D>[];
  refused: number;
  pending: IndexFileModel<D>[];
  skipped: number;
  change: StoreChange;
  leaves: Run<D>[];
}

/**
 * The plan of each homeserver, and the epoch its runs apply under: the store's, a new one when the store's log goes, or
 * the first one when runs apply to a homeserver never read.
 */
interface Plans {
  plans: Map<string, LogPlan>;
  epochs: Map<string, Epoch>;
}

interface ApplierParams<D> {
  store: IndexStore<D>;
  domain: Domain<D>;
  seed: string;
  now: () => number;
  /** The window's length: its history waits for a backfill, never for a fill. */
  windowDays: number;
  verifyMark: (homeserver: string, mark: HighWater) => Promise<MarkVerdict>;
  /**
   * Each change a commit of files made, as it lands, whoever applied them: a load, a pack, a fold's take-in; with
   * whether it stored records without the files they need.
   */
  announce: (change: StoreChange, filesLeft: boolean) => void;
  /**
   * Another writer keeps the files (`RuntimeOptions.indexerLock`): no scope sync of this store chooses its members,
   * so a `hot` among the files sets them, the members it names replacing the stored ones.
   */
  membersFromHot?: () => boolean;
}

/** Applies saved files to the store, per homeserver only the runs a plan (`savedIndex.plan.ts`) says were read live. */
export function createApplier<D>({
  store,
  domain,
  seed,
  now,
  windowDays,
  verifyMark,
  announce,
  membersFromHot,
}: ApplierParams<D>) {
  const full = fullGroupsOf(domain.groups);
  const readGroups = new Set(domain.groups.map(({ id }) => id));

  /** `ask` once per homeserver, epoch and mark. */
  function once<T>(
    memo: Map<string, Promise<T>>,
    homeserver: string,
    epoch: Epoch,
    mark: HighWater,
    ask: () => Promise<T>,
  ) {
    const key = JSON.stringify([homeserver, epoch, markKey(mark)]);
    let known = memo.get(key);
    if (known === undefined) {
      known = ask();
      memo.set(key, known);
    }
    return known;
  }

  /** The verdict on the mark: a stream read. */
  const verify = (checks: Checks, homeserver: string, epoch: Epoch, mark: HighWater) =>
    once(checks.live, homeserver, epoch, mark, () =>
      verifyMark(homeserver, mark).catch((error: unknown): MarkVerdict => {
        if (error instanceof IndexerAbortedError) throw error;
        return 'unanswered';
      }),
    );

  /** Whether the store holds the mark's event, as the entry of its path at its cursor: a read of the store. */
  const storeHoldsEvent = (checks: Checks, homeserver: string, epoch: Epoch, { cursor, author, event }: HighWater) =>
    once(checks.stored, homeserver, epoch, { cursor, author, event }, async () => {
      const { path } = event;
      for (const { id, paths } of domain.groups) {
        if (!paths.some((prefix) => path.startsWith(prefix))) continue;
        const entry = (await store.readScope({ author, homeserver, group: id })).entries.get(path);
        if (entry === undefined || entry.cursor !== cursor) continue;
        if (entry.kind === 'tombstone') return event.type === 'DEL';
        if (event.type !== 'PUT') return false;
        return (
          event.hash === undefined || (entry.hash !== undefined && shortHash(entry.hash) === shortHash(event.hash))
        );
      }
      return false;
    });

  /**
   * Per homeserver of the files, the plan from what the store holds and the verdicts its marks need. Every answer is
   * keyed by the epoch the plan read, which the commit states: a restore found since refuses it, and the plan after it
   * asks again.
   */
  async function plansOf(models: readonly IndexFileModel<D>[], homeservers: ReadonlySet<string>, checks: Checks) {
    const out: Plans = { plans: new Map(), epochs: new Map() };
    for (const homeserver of homeservers) {
      const state = await store.readHomeserverState(homeserver);
      const marks = marksOf(models, homeserver);
      const heldBelow = new Set<string>();
      for (const mark of belowOwn(state, marks)) {
        if (await storeHoldsEvent(checks, homeserver, state.epoch, mark)) heldBelow.add(markKey(mark));
      }
      const view = { state, heldBelow };
      const asked = toVerify(view, marks);
      const answers = await Promise.all(asked.map((mark) => verify(checks, homeserver, state.epoch, mark)));
      const plan = planOf(view, marks, new Map(asked.map((mark, i) => [markKey(mark), answers[i]])));
      out.plans.set(homeserver, plan);
      const first = state.epoch === NO_EPOCH && plan.apply.size > 0;
      const epoch = plan.restore ? restoreEpoch(state.epoch, now()) : first ? contactEpoch(now()) : state.epoch;
      out.epochs.set(homeserver, epoch);
    }
    return out;
  }

  /**
   * The batch of what the plans keep of the files: per homeserver only the runs read from the live log, and of those
   * only the runs and member rows of the store's members, the seed included. A store with no members yet takes the
   * files' members, which its first scope sync replaces: what another device's file still names after this store's sync
   * dropped it never comes back. The batch is made on the members read, so a commit that changed them since refuses it.
   * Of a full group only the runs that keep its scope whole go in (`joiningRuns`).
   */
  async function batchOf(models: readonly IndexFileModel<D>[], { plans, epochs }: Plans) {
    const fileMembers = new Map<string, number>();
    for (const { members } of models) {
      for (const { user, hop } of members) fileMembers.set(user, Math.min(fileMembers.get(user) ?? hop, hop));
    }
    const stored = await store.readScopeMembers(seed);
    const hot = membersFromHot?.() === true ? models.find(({ part }) => part.kind === 'hot') : undefined;
    const hotMembers = hot === undefined ? null : new Map(hot.members.map(({ user, hop }) => [user, hop]));
    const members = hotMembers ?? (stored.size > 0 ? stored : fileMembers);
    const served = (user: string) => user === seed || members.has(user);
    const live = models.map((model) => ({
      ...model,
      members: model.members.filter(({ user }) => served(user)),
      homeservers: model.homeservers.filter((row) => appliesTo(model, row.homeserver, plans)),
      runs: model.runs.filter(
        (run) => appliesTo(model, run.homeserver, plans) && served(run.author) && readGroups.has(run.group),
      ),
    }));
    // A leaf, of paths the domain does not read, never goes in the store; a fold carries it on as it was.
    const leaves = models.flatMap((model) =>
      model.runs.filter((run) => !readGroups.has(run.group) && appliesTo(model, run.homeserver, plans)),
    );
    const candidates = live.flatMap(({ runs }) => runs);
    const wholes = [...new Map(candidates.filter((run) => full.has(run.group)).map((run) => [scopeId(run), run]))];
    const read = await store.exportScopes(
      wholes.map(([, run]) => scopeOf(run)),
      { runs: false },
    );
    // What a restore drops is no base to join.
    const storedHead = (scope: ScopeKey) => {
      const coverage = plans.get(scope.homeserver)?.restore ? undefined : read.coverage.get(scopeId(scope));
      return coverage === undefined || coverage.length === 0 ? null : coverage[coverage.length - 1].head;
    };
    const joined = joiningRuns(candidates, full, storedHead);
    const kept = live.map((model) => ({ ...model, runs: model.runs.filter((run) => joined.kept.has(run)) }));
    // Another device's resolutions, which the store takes as it takes a lookup's: only one signed later replaces. When
    // that device asked is on its own clock: never later than now here, so a clock running ahead holds no lookup back
    // past the time this store's own would.
    const userHomeservers = kept.flatMap(({ members }) =>
      members.flatMap(({ user, homeserver: at }) =>
        at === null ? [] : [{ user, value: { ...at, resolvedAt: Math.min(at.resolvedAt, now()) } }],
      ),
    );
    // Each dated record is a sample of its homeserver's clock, as if it had been read.
    const clocks = new Map<string, TimeSample[]>();
    for (const run of kept.flatMap(({ runs }) => runs)) {
      for (const entry of run.entries) {
        const time = entry.kind === 'record' ? domain.timeOfPath(entry.path) : null;
        const sample = time === null ? null : { cursor: entry.cursor, ms: Number(time / MICROS_PER_MS) };
        if (sample === null || !isOnTime(sample, now())) continue;
        const samples = clocks.get(run.homeserver) ?? [];
        samples.push(sample);
        clocks.set(run.homeserver, samples);
      }
    }
    const named = hotMembers ?? fileMembers;
    const seeds = (hotMembers !== null ? !sameMembers(stored, hotMembers) : stored.size === 0 && fileMembers.size > 0)
      ? [seed]
      : [];
    const batch: StoreBatch<D> = {
      // A restore or a first read committed since the plan voids it.
      readAt: [...plans].map(([homeserver, { state }]): ReadAt => ({ homeserver, epoch: state.epoch })),
      ...(joined.continues.length === 0 ? {} : { continues: joined.continues }),
      deleteHomeservers: [...plans].flatMap(([homeserver, { restore }]) =>
        restore ? [{ homeserver, epoch: epochs.get(homeserver) ?? NO_EPOCH }] : [],
      ),
      applyRuns: kept.flatMap(({ runs }) => runs),
      userHomeservers,
      homeserverStates: [
        // Runs applied to a homeserver never read name its log, as its first read would.
        ...[...plans].flatMap(([homeserver, { state }]) => {
          const epoch = epochs.get(homeserver) ?? NO_EPOCH;
          return state.epoch === NO_EPOCH && epoch !== NO_EPOCH ? [{ homeserver, patch: { epoch } }] : [];
        }),
        ...kept.flatMap(({ homeservers: rows }) =>
          rows.flatMap(({ homeserver, highWater }) =>
            highWater === null ? [] : [{ homeserver, patch: { highWater } }],
          ),
        ),
        ...[...clocks].map(([homeserver, clock]) => ({ homeserver, patch: { clock } })),
      ],
      readMembers: { seed, members: stored },
      ...(seeds.length > 0 ? { scopeMembers: [{ seed, members: named }] } : {}),
    };
    const scopes = [...new Map(kept.flatMap(({ runs }) => runs).map((run) => [scopeId(run), scopeOf(run)])).values()];
    return { batch, kept, leaves, skipped: candidates.length - joined.kept.size, change: { scopes, seeds } };
  }

  /**
   * Merges files into the store in one commit, and plans again when the commit is stale, a restore, a first read, a
   * change of the members or the loss of a range a run joins having committed since the plan. Files that contradict
   * each other or the store are tried one by one, each refused on its own. With `base`, each scope the commit changed
   * is known to hold what the files brought: the entries the commit stamped, over the ranges of the runs that went in.
   * Each commit's change is announced as it lands.
   */
  async function applyFiles(
    models: readonly IndexFileModel<D>[],
    checks: Checks,
    base?: KnownScopes,
  ): Promise<Applied<D>> {
    const none: Applied<D> = {
      applied: [],
      refused: 0,
      pending: [],
      skipped: 0,
      change: { scopes: [], seeds: [] },
      leaves: [],
    };
    if (models.length === 0) return none;
    const homeservers = new Set(
      models.flatMap(({ homeservers: rows, runs }) => [
        ...rows.map(({ homeserver }) => homeserver),
        ...runs.map(({ homeserver }) => homeserver),
      ]),
    );
    for (let tries = 0; tries < PLANS; tries += 1) {
      const planned = await plansOf(models, homeservers, checks);
      const { batch, kept, leaves, skipped, change } = await batchOf(models, planned);
      let committed;
      try {
        committed = await store.commit(batch);
      } catch (error) {
        if (!(error instanceof InvalidIndexInputError)) throw error;
        if (models.length === 1) return { ...none, refused: 1 };
        const outcomes: Applied<D>[] = [];
        for (const model of models) outcomes.push(await applyFiles([model], checks, base));
        return {
          applied: outcomes.flatMap(({ applied }) => applied),
          refused: outcomes.reduce((sum, { refused }) => sum + refused, 0),
          pending: outcomes.flatMap(({ pending }) => pending),
          skipped: outcomes.reduce((sum, outcome) => sum + outcome.skipped, 0),
          change: {
            scopes: outcomes.flatMap((outcome) => outcome.change.scopes),
            seeds: [...new Set(outcomes.flatMap((outcome) => outcome.change.seeds))],
            forgotten: outcomes.flatMap((outcome) => outcome.change.forgotten ?? []),
          },
          leaves: outcomes.flatMap((outcome) => outcome.leaves),
        };
      }
      if (committed.stale) continue;
      const { stamp, removed, written } = committed;
      if (base !== undefined && stamp !== null) {
        const runsOf = new Map<string, Run<D>[]>();
        for (const run of kept.flatMap(({ runs }) => runs))
          runsOf.set(scopeId(run), [...(runsOf.get(scopeId(run)) ?? []), run]);
        for (const [id, runs] of runsOf) {
          const epoch = planned.epochs.get(runs[0].homeserver) ?? NO_EPOCH;
          base[id] = withApplied(base[id], epoch, stamp, mergeRuns(runs).coverage);
        }
      }
      const outcomes = models.map((model) => outcomeOf(model, planned.plans));
      // Files the store held already change nothing to report, as on a load read again; a restore's drop forgets.
      const reported: StoreChange = {
        ...change,
        scopes: stamp === null ? [] : [...new Map([...change.scopes, ...removed].map((s) => [scopeId(s), s])).values()],
        ...(removed.length === 0 ? {} : { forgotten: removed }),
        ...(written.length === 0 ? {} : { written }),
      };
      if (reported.scopes.length > 0 || reported.seeds.length > 0 || written.length > 0) {
        announce(reported, leavesFiles(domain, batch.applyRuns ?? [], windowStartOf(now(), windowDays)));
      }
      return {
        applied: kept.filter((_, i) => outcomes[i] === 'applied'),
        refused: outcomes.filter((outcome) => outcome === 'refused').length,
        pending: [],
        skipped,
        change: reported,
        leaves,
      };
    }
    return { ...none, pending: [...models] };
  }

  return { applyFiles };
}
