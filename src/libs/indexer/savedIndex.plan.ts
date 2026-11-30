import { type Epoch, NO_EPOCH } from './epoch';
import type { IndexFileModel } from './indexFile';
import { deletedState, isLogName, isVerifiable, joinedState, logNames, markKey } from './store.helpers';
import type { HighWater, HomeserverState, MarkVerdict } from './store.types';

// Planning a load, as pure functions: which marks of the files a load verifies, and from the verdicts, per homeserver,
// whose runs apply, which wait, which names join the store's log and whether the store's own log goes.
//
// A file's runs of a homeserver lie at or below its mark, so they were read from the live log when the live log holds
// the mark's event: the evidence is the mark, never the name. Two logs that hold the same event at a cursor hold the
// same events up to it, so a mark the store's log holds needs no verdict: the store's own, which the crawl verifies
// before it reads the homeserver, and one below it whose event the store holds itself. For a homeserver never read,
// the highest mark the files give becomes the store's own, for that crawl to verify. Every other mark is verified,
// and the store's own with it, so what the store holds merges only into a log it was read from: when the store's own
// is refuted, the store drops what it holds of the homeserver under a new name.

/** One mark the files carry for a homeserver, with every epoch they name its log by. */
export interface FileMark {
  mark: HighWater;
  epochs: ReadonlySet<Epoch>;
}

/** What the store says of a homeserver: its state, and the file marks below its own whose event it holds itself. */
export interface StoreView {
  state: HomeserverState;
  /** By `markKey`. */
  heldBelow: ReadonlySet<string>;
}

/**
 * What a load keeps of one homeserver: by `markKey`, the marks of the files whose runs apply and those that wait for a
 * verdict; the names of the log that join the store's, and whether the store's own log goes (a restore). The runs of
 * any other mark were read from another log.
 */
export interface LogPlan {
  state: HomeserverState;
  apply: ReadonlySet<string>;
  pending: ReadonlySet<string>;
  join: Epoch[];
  restore: boolean;
}

/** The marks the files carry for `homeserver` that a verdict can confirm, by `markKey`. */
export function marksOf<D>(models: readonly IndexFileModel<D>[], homeserver: string): Map<string, FileMark> {
  const marks = new Map<string, { mark: HighWater; epochs: Set<Epoch> }>();
  for (const model of models) {
    for (const { homeserver: of, epoch, highWater } of model.homeservers) {
      if (of !== homeserver || highWater === null || !isVerifiable(highWater)) continue;
      const key = markKey(highWater);
      const known = marks.get(key) ?? { mark: highWater, epochs: new Set<Epoch>() };
      known.epochs.add(epoch);
      marks.set(key, known);
    }
  }
  return marks;
}

/** The file marks below the store's own whose event the store may hold, to look up; none for an unverifiable own. */
export function belowOwn(state: HomeserverState, marks: ReadonlyMap<string, FileMark>): HighWater[] {
  const own = state.highWater;
  if (own === null || !isVerifiable(own)) return [];
  return [...marks].flatMap(([key, { mark }]) => (key !== markKey(own) && mark.cursor < own.cursor ? [mark] : []));
}

/** The highest of the marks, the first by key among equal cursors; `null` for none. */
const highestMark = (marks: readonly HighWater[]): HighWater | null =>
  marks.reduce<HighWater | null>(
    (top, mark) =>
      top === null || mark.cursor > top.cursor || (mark.cursor === top.cursor && markKey(mark) < markKey(top))
        ? mark
        : top,
    null,
  );

/** The marks the store's log holds, needing no verdict: the store's own, those below it it holds, an adopted one. */
function trusted(view: StoreView, marks: ReadonlyMap<string, FileMark>) {
  const own = view.state.highWater;
  const held = new Set<string>();
  if (own !== null && isVerifiable(own)) {
    for (const key of marks.keys()) if (key === markKey(own) || view.heldBelow.has(key)) held.add(key);
  }
  const adopted = view.state.epoch === NO_EPOCH ? highestMark([...marks.values()].map(({ mark }) => mark)) : null;
  return { held, adopted: adopted === null ? null : markKey(adopted) };
}

/**
 * The marks to verify: when the store's log is not known to hold some file mark, the store's own first, so what it
 * holds merges only into a log it was read from, then each such mark.
 */
export function toVerify(view: StoreView, marks: ReadonlyMap<string, FileMark>): HighWater[] {
  const { held, adopted } = trusted(view, marks);
  const asked = [...marks].filter(([key]) => !held.has(key) && key !== adopted).map(([, { mark }]) => mark);
  const own = view.state.highWater;
  return asked.length === 0 || own === null ? asked : [own, ...asked];
}

/**
 * The plan of one homeserver, from the store's view, the files' marks and the verdicts on `toVerify`'s marks by
 * `markKey`. A mark above the store's own becomes the one the crawl verifies, so it applies only once the store's own
 * holds, or goes. The names of the files whose runs apply join the store's, all of them when the store's log goes.
 */
export function planOf(
  view: StoreView,
  marks: ReadonlyMap<string, FileMark>,
  verdicts: ReadonlyMap<string, MarkVerdict>,
): LogPlan {
  const { state } = view;
  const own = state.highWater;
  const { held, adopted } = trusted(view, marks);
  const ownVerdict = own === null ? 'holds' : (verdicts.get(markKey(own)) ?? 'holds');
  const apply = new Set<string>();
  const pending = new Set<string>();
  if (ownVerdict !== 'refuted') for (const key of held) apply.add(key);
  if (adopted !== null) apply.add(adopted);
  for (const [key, { mark }] of marks) {
    if (held.has(key) || key === adopted) continue;
    const verdict = verdicts.get(key) ?? 'unanswered';
    const raising = own !== null && mark.cursor > own.cursor;
    if (verdict === 'unanswered' || (verdict === 'holds' && raising && ownVerdict === 'unanswered')) pending.add(key);
    else if (verdict === 'holds') apply.add(key);
  }
  const restore = ownVerdict === 'refuted';
  const join = [...apply].flatMap((key) =>
    [...(marks.get(key)?.epochs ?? [])].filter((epoch) => epoch !== NO_EPOCH && (restore || !isLogName(state, epoch))),
  );
  return { state, apply, pending, join: [...new Set(join)], restore };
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

/**
 * What became of a file: `pending` when a mark of it waits, `applied` when the plans apply the runs of any of its
 * homeservers, or it names none, `refused` otherwise.
 */
export function outcomeOf<D>(
  model: IndexFileModel<D>,
  plans: ReadonlyMap<string, LogPlan>,
): 'applied' | 'refused' | 'pending' {
  const parts = new Set([...model.homeservers, ...model.runs].map(({ homeserver }) => homeserver));
  let applied = parts.size === 0;
  for (const homeserver of parts) {
    const key = fileMarkKey(model, homeserver);
    if (key !== null && plans.get(homeserver)?.pending.has(key)) return 'pending';
    if (key !== null && plans.get(homeserver)?.apply.has(key)) applied = true;
  }
  return applied ? 'applied' : 'refused';
}

/**
 * The names of the log the plan applied runs of the homeserver under, as it read them, its epoch first: a restore
 * found after the commit names another log, which the files never held. `restoreEpoch` is the plan's new name.
 */
export function appliedNames(plan: LogPlan | undefined, restoreEpoch: Epoch | null): Epoch[] {
  if (plan === undefined) return [];
  const from = restoreEpoch === null ? plan.state : deletedState(plan.state, restoreEpoch);
  return logNames(plan.join.reduce(joinedState, from));
}
