import { CURSOR_ZERO } from './cursor';
import { NO_EPOCH } from './epoch';
import type { Cursor, Run } from './indexer.types';
import type { IndexFileModel } from './indexFile';
import { isVerifiable, markKey, scopeId, scopeOf } from './store.helpers';
import type { Continuation, HighWater, HomeserverState, MarkVerdict, ScopeKey } from './store.types';

// Planning a load, as pure functions: which marks of the files a load verifies, and from the verdicts, per homeserver,
// whose runs apply, which wait and whether the store's own log goes. Runs that apply go in under the store's own name
// of the log: the name a file carries is its writer's, and a store never takes it, so a name a restore retired never
// names a log again.
//
// A file's runs of a homeserver lie at or below its mark, so they were read from the live log when the live log holds
// the mark's event: the evidence is the mark, never the name. Two logs that hold the same event at a cursor hold the
// same events up to it, so a mark the store's log holds needs no verdict: the store's own, which the crawl verifies
// before it reads the homeserver, and one below it whose event the store holds itself. For a homeserver never read,
// a lone mark the files give becomes the store's own, for that crawl to verify; when they give several, a mark merged
// with others unverified could name another log, so each is verified and applies on its own verdict. Every other mark
// is verified, and the store's own with it, so what the store holds merges only into a log it was read from: when the
// store's own is refuted, the store drops what it holds of the homeserver under a new name. A mark no verdict proves,
// `unanswered`, keeps its runs out as a refuted one does, for good: the crawl reads that homeserver itself, and no load
// or fold waits on a homeserver that may never answer.

/** What the store says of a homeserver: its state, and the file marks below its own whose event it holds itself. */
export interface StoreView {
  state: HomeserverState;
  /** By `markKey`. */
  heldBelow: ReadonlySet<string>;
}

/**
 * What a load keeps of one homeserver: by `markKey`, the marks of the files whose runs apply, and whether the store's
 * own log goes (a restore). The runs of any other mark were read from another log, or from one no verdict proved.
 */
export interface LogPlan {
  state: HomeserverState;
  apply: ReadonlySet<string>;
  restore: boolean;
}

/** The marks the files carry for `homeserver` that a verdict can confirm, by `markKey`. */
export function marksOf<D>(models: readonly IndexFileModel<D>[], homeserver: string): Map<string, HighWater> {
  const marks = new Map<string, HighWater>();
  for (const model of models) {
    for (const { homeserver: of, highWater } of model.homeservers) {
      if (of === homeserver && highWater !== null && isVerifiable(highWater)) marks.set(markKey(highWater), highWater);
    }
  }
  return marks;
}

/** The file marks below the store's own whose event the store may hold, to look up; none for an unverifiable own. */
export function belowOwn(state: HomeserverState, marks: ReadonlyMap<string, HighWater>): HighWater[] {
  const own = state.highWater;
  if (own === null || !isVerifiable(own)) return [];
  return [...marks].flatMap(([key, mark]) => (key !== markKey(own) && mark.cursor < own.cursor ? [mark] : []));
}

/**
 * The marks the store's log holds, needing no verdict: the store's own, those below it it holds, and the lone mark of
 * a homeserver never read.
 */
function trusted(view: StoreView, marks: ReadonlyMap<string, HighWater>) {
  const own = view.state.highWater;
  const held = new Set<string>();
  if (own !== null && isVerifiable(own)) {
    for (const key of marks.keys()) if (key === markKey(own) || view.heldBelow.has(key)) held.add(key);
  }
  const lone = view.state.epoch === NO_EPOCH && own === null && marks.size === 1;
  return { held, adopted: lone ? [...marks.keys()][0] : null };
}

/**
 * The marks to verify: when the store's log is not known to hold some file mark, the store's own first, so what it
 * holds merges only into a log it was read from, then each such mark.
 */
export function toVerify(view: StoreView, marks: ReadonlyMap<string, HighWater>): HighWater[] {
  const { held, adopted } = trusted(view, marks);
  const asked = [...marks].filter(([key]) => !held.has(key) && key !== adopted).map(([, mark]) => mark);
  const own = view.state.highWater;
  return asked.length === 0 || own === null ? asked : [own, ...asked];
}

/**
 * The plan of one homeserver, from the store's view, the files' marks and the verdicts on `toVerify`'s marks by
 * `markKey`. A mark above the store's own becomes the one the crawl verifies, so it applies only when the store's own
 * holds, or goes.
 */
export function planOf(
  view: StoreView,
  marks: ReadonlyMap<string, HighWater>,
  verdicts: ReadonlyMap<string, MarkVerdict>,
): LogPlan {
  const { state } = view;
  const own = state.highWater;
  const { held, adopted } = trusted(view, marks);
  const ownVerdict = own === null ? 'holds' : (verdicts.get(markKey(own)) ?? 'holds');
  const apply = new Set<string>();
  if (ownVerdict !== 'refuted') for (const key of held) apply.add(key);
  if (adopted !== null) apply.add(adopted);
  for (const [key, mark] of marks) {
    if (held.has(key) || key === adopted || verdicts.get(key) !== 'holds') continue;
    const raising = own !== null && mark.cursor > own.cursor;
    if (!raising || ownVerdict !== 'unanswered') apply.add(key);
  }
  return { state, apply, restore: ownVerdict === 'refuted' };
}

/** The mark a file carries for `homeserver`, by `markKey`; `null` for none. */
const fileMarkKey = <D>(model: IndexFileModel<D>, homeserver: string): string | null => {
  const mark = model.homeservers.find((row) => row.homeserver === homeserver)?.highWater ?? null;
  return mark === null ? null : markKey(mark);
};

/** Whether the plan applies the file's runs of `homeserver`: they were read from the live log. */
export function appliesTo<D>(model: IndexFileModel<D>, homeserver: string, plans: ReadonlyMap<string, LogPlan>) {
  const key = fileMarkKey(model, homeserver);
  return key !== null && (plans.get(homeserver)?.apply.has(key) ?? false);
}

/** What became of a file: `applied` when the plans apply the runs of any of its homeservers, or it names none. */
export function outcomeOf<D>(model: IndexFileModel<D>, plans: ReadonlyMap<string, LogPlan>): 'applied' | 'refused' {
  const parts = new Set([...model.homeservers, ...model.runs].map(({ homeserver }) => homeserver));
  return parts.size === 0 || [...parts].some((homeserver) => appliesTo(model, homeserver, plans))
    ? 'applied'
    : 'refused';
}

/**
 * Of the runs a load would apply, those it applies: every run of a windowed group, and of a full group, per scope in
 * order of their tails, each that starts at the stream start or joins the stored range (`stored`, the head of a scope
 * the store keeps) or a run kept before it. A run that joins the stored range continues it, so a commit after that
 * range went refuses the batch. The rest, such as a delta's newest part of a graph whose older part is in a pack not
 * landed, are left out: the crawl reads that scope from where the store holds it, or from the start.
 */
export function joiningRuns<D>(
  runs: readonly Run<D>[],
  full: ReadonlySet<string>,
  stored: (scope: ScopeKey) => Cursor | null,
): { kept: ReadonlySet<Run<D>>; continues: Continuation[] } {
  const kept = new Set<Run<D>>();
  const continues: Continuation[] = [];
  const byScope = new Map<string, Run<D>[]>();
  for (const run of runs) {
    if (full.has(run.group)) byScope.set(scopeId(run), [...(byScope.get(scopeId(run)) ?? []), run]);
    else kept.add(run);
  }
  for (const scoped of byScope.values()) {
    const base = stored(scoped[0]);
    let head = base;
    for (const run of [...scoped].sort((a, b) => (a.tail < b.tail ? -1 : a.tail > b.tail ? 1 : 0))) {
      const fromStart = run.tail === CURSOR_ZERO;
      if (!fromStart && (head === null || run.tail > head)) continue;
      kept.add(run);
      if (!fromStart && base !== null && run.tail <= base) continues.push({ scope: scopeOf(run), at: run.tail });
      if (head === null || run.head > head) head = run.head;
    }
  }
  return { kept, continues };
}
