import type { Activity } from '../activity';
import { timerSchedule, yieldIfSpent, yieldToBrowser } from '../concurrency';
import type { HomeserverFacts, MissingUser } from '../crawler.facts';
import { DEFAULT_CRAWLER_OPTIONS, type LeafRequest } from '../crawler.types';
import { atWindowCap, heldAt, type HeldDates, heldDatesOf, patchHeldDates } from '../crawler.window';
import { heldOnOf, readHeld } from '../held';
import { windowStartOf } from '../history';
import { createIndexerRuntime, statusJson, USER_VISIT } from '../indexer';
import { asError, IndexerNotStartedError } from '../indexer.errors';
import type { MergedRuns } from '../indexer.types';
import type { ViewedStatus } from '../indexState';
import { coalesced } from '../notify';
import { followWrites, readScopesOf } from '../readScopes';
import type { LogEntry } from '../runtime.log';
import type {
  BackfillOptions,
  Coordination,
  RuntimeDiagnostics,
  RuntimeOptions,
  RuntimeStatus,
  Schedule,
} from '../runtime.types';
import type { SavedLeaf } from '../savedIndex';
import { scopeId } from '../store.helpers';
import {
  EMPTY_HOMESERVER_STATE,
  type HomeserverState,
  type IndexStore,
  type ScopeKey,
  type ScopeWrite,
  type Visit,
} from '../store.types';
import type { TimeSample } from '../timeTable';
import type { IndexerTransport } from '../transport.types';
import { createNexusRouter, type NexusRequest, type NexusResponse, type NexusRouter } from './nexusRouter';
import { createSocialQueries } from './queries/socialQueries';
import { postKeyOf, userCountsJson } from './queries/wire';
import { type AuthorPart, authorPartInSlices, userKey } from './social.author';
import { tagTargetsTouched, usersTouched } from './social.combine';
import { createSocialDomain, SOCIAL_ACTIVITY } from './social.domain';
import { authorRecords, authorRecordsInSlices, type Loaded, type RecordsBefore } from './social.records';
import { type SocialStats, socialStats, type SocialStatsSummary, summaryOf } from './social.stats';
import type { AuthorRecords, Membership, SocialData, SocialTree } from './social.types';
import {
  buildSocialState,
  partOf,
  rememberPart,
  sameList,
  type SocialState,
  type SocialView,
  updateSocialState,
} from './social.view';

export interface SocialIndexerParams {
  transport: IndexerTransport;
  store: IndexStore<SocialData>;
  /** Wall clock in ms. */
  now: () => number;
  schedule?: Schedule;
  /** Its owner closes it: the indexer never does. */
  coordination?: Coordination | null;
  options?: Partial<RuntimeOptions>;
  /**
   * An older tree to read as well, for the authors who have not moved to social v1: each author is read through one
   * tree (`SocialDomain.treeOf`). Off without it.
   */
  legacyTree?: SocialTree;
}

/** What changed, for narrow invalidation: follows, posts and tags, or profiles. */
type SocialChangeKind = 'graph' | 'activity' | 'profile';

const KIND_ORDER: readonly SocialChangeKind[] = ['graph', 'activity', 'profile'];

export interface SocialChange {
  /** Authors whose records or membership changed, or who entered or left the view. */
  authors: string[];
  /** Whether the scope's members changed: answers about the scope may all differ. */
  membersChanged: boolean;
  /**
   * `graph` when an author's follows changed, `activity` when posts or tags did, `profile` when a profile did. A change
   * of members brings `graph` and `activity`.
   */
  kinds: SocialChangeKind[];
  /**
   * Users whose counts differ: the authors, and whom they follow or tag before or after. An app keeping counts beside
   * its lists reads these again, so a count never trails the list it heads.
   */
  counts: string[];
  /**
   * What the authors tagged or untagged: users, and posts as `author:postId`, the key of the stream answers. Their tags
   * answers differ, so an app keeping those beside its pages reads them again.
   */
  tagged: { users: string[]; posts: string[] };
}

/** What one `backfill` call did, read from the view once it holds the step. */
export interface BackfillOutcome {
  /**
   * `skipped` when the rate limit left the call out (30 s), reading nothing; `ran` otherwise, the
   * step shared with a call still running for the same author and group included.
   */
  status: 'ran' | 'skipped';
  /** Whether the author's history of the group now reaches the start of their stream. */
  complete: boolean;
  /** Stream events the step added. */
  events: number;
  /** Files of older posts the step tried. */
  files: number;
  /** Posts of the author the view holds now and did not when the call was made. */
  posts: number;
  /** The estimated time from which the history is loaded, `null` when complete or unknown. */
  sinceMs: number | null;
}

/** The runtime's diagnostics with what the store holds, as `stats()` counts it less its per-person and homeserver lists. */
export type SocialDiagnostics = RuntimeDiagnostics & { stats: SocialStatsSummary | null };

/** The social runtime with its view kept current, answering the central indexer's requests locally. */
export interface SocialIndexer {
  /**
   * Starts for the signed-in user, or with `null` as a visitor: then nothing is synced as a scope and no saved index is
   * read or written, but users and posts load on demand, and answers about them come from what was loaded.
   */
  start(seed: string | null): void;
  stop(): void;
  pause(): void;
  resume(): void;
  /** The runtime's `hold`: reads only what someone waits for until released. */
  hold(held: boolean): void;
  /** Resolves once committed; the view follows with the next change. */
  refresh(users?: readonly string[]): Promise<void>;
  /** `refresh(users)`, asking their homeservers even while backing off: someone asked to try again. */
  retry(users: readonly string[]): Promise<void>;
  /**
   * Loads a user outside the scope and keeps them in the view with their own records, outside the scope's answers.
   * Resolves once the view holds what was loaded.
   */
  ensureUser(user: string): Promise<void>;
  /**
   * Loads one post with its whole history and keeps it resolvable by key, for a post the scope does not hold, with
   * its author's profile when the view has none, both at once. Its author joins no stream, ranking or count. Resolves
   * once the view holds the post; the posts it replies to or quotes start loading then, with their authors' profiles.
   */
  ensurePost(author: string, postId: string): Promise<void>;
  /** Loads only the user's profile, for an avatar or a name; a user the view lacks joins it as `referenced`. */
  ensureProfile(user: string): Promise<void>;
  /**
   * Loads the file record at the path of the author's tree, for a post's attachment outside the window. Resolves at
   * once when no tree read keeps a record there.
   */
  ensureFile(author: string, path: string): Promise<void>;
  /**
   * Leaves these users out of the view's members now, and of the scope from the next sync on, with whoever is reached
   * only through them.
   */
  setExcluded(users: Iterable<string>): void;
  /**
   * Loads up to `pages` pages of the author's older history of `SOCIAL_ACTIVITY`, whatever trees are read: the graph is
   * always read whole. Rate limited per author and group unless
   * `force` (30 s); its reads queue at `priority` (`BackfillOptions`). Resolves once the view holds the step, at once
   * when the step committed nothing; rejects when the step fails.
   */
  backfill(author: string, group: string, pages: number, options?: BackfillOptions): Promise<BackfillOutcome>;
  /** An empty view until the first build. */
  view(): SocialView;
  /**
   * Resolves once a view holds the seed's own scopes: from the store, from a loaded index file, or after the first
   * sync committed the seed's graph (its activity follows, answers saying `complete: false`), whichever comes first. A seed whose homeserver does not resolve or cannot be read
   * makes it resolve once that attempt is over, with `status().stats.seed` saying which.
   */
  ready(): Promise<void>;
  /**
   * Resolves once everything was tried: the first scope sync of this run has settled and the fill after it ended,
   * failures included, and the view holds all of it. A visitor's resolves once the fill of what the store lacked
   * ended. It never waits on a homeserver that fails: answers say `complete: false` until a sync reads what it holds, and
   * `status()` names it (`failedHomeservers`, `unresolvedUsers`, `bodiesFailing`, `syncFailed`).
   */
  whenSynced(): Promise<void>;
  /** Answers once `ready`; rejects with `IndexerNotStartedError` before `start` or after `stop`. */
  request(request: NexusRequest): Promise<NexusResponse>;
  /** Called after each view rebuild that changed something. */
  onChange(listener: (change: SocialChange) => void): () => void;
  status(): ViewedStatus;
  onStatus(listener: (status: ViewedStatus) => void): () => void;
  /**
   * What the store holds, read on demand in one pass: per hop, person and homeserver, what is loaded on demand, and
   * the feeds of the current view. Scopes the view already read at the same stamp are not read again.
   */
  stats(): Promise<SocialStats>;
  homeservers(): HomeserverFacts[];
  missing(): MissingUser[];
  activity(): Activity;
  log(): LogEntry[];
  onLog(listener: (entry: LogEntry) => void): () => void;
  /** Status, homeservers, missing users and log of this tab, with a summary of the stats; `stats` is `null` when they fail. */
  diagnostics(): Promise<SocialDiagnostics>;
}

const V1_DOMAIN = createSocialDomain();

/** Activity paths an author's records and part are made of per task when made whole. */
const DERIVE_PATHS = 500;

/** The leaf scope holding a user's profile alone, with social v1 alone. */
export const profileLeaf = (user: string): LeafRequest => V1_DOMAIN.profileLeaf(user);

/** The kinds of the visits the social indexer makes, each counted against its limit. */
const POST_VISIT = 'post';
const PROFILE_VISIT = 'profile';
/** How long a leaf a saved file names, whose read failed or found nothing, waits before it is asked again. */
const SAVED_LEAF_RETRY_MS = 5 * 60_000;
const FILE_VISIT = 'file';

/**
 * What the store keeps loaded on demand, for every tab together, by kind: users of `ensureUser`, posts of `ensurePost`,
 * profiles of `ensureProfile`, file records of `ensureFile`. Past a limit the least recently ensured item leaves every
 * view and its scopes leave the store.
 */
const SOCIAL_VISIT_LIMITS: Readonly<Record<string, number>> = Object.freeze({
  [USER_VISIT]: 50,
  [POST_VISIT]: 500,
  [PROFILE_VISIT]: 500,
  [FILE_VISIT]: 500,
});

/** The leaf a visit names, `null` for a visit of a user. */
const leafOf = ({ author, group, paths }: Visit): LeafRequest | null =>
  group === null ? null : { author, group, paths };

/** The leaf scope holding every version of one post, with social v1 alone. */
export const postLeaf = (author: string, postId: string): LeafRequest => V1_DOMAIN.postLeaf(author, postId);

const NOTHING: MergedRuns<SocialData> = { entries: new Map(), live: new Map(), coverage: [], trusted: null };

/**
 * Whether two reads of a scope serve the same: the same trusted tail and the same entries, each at the same cursor and
 * with or without its data. Data at a cursor is that event's file, so it never differs once there.
 */
function sameServed(a: MergedRuns<SocialData>, b: MergedRuns<SocialData>): boolean {
  if ((a.trusted?.tail ?? null) !== (b.trusted?.tail ?? null) || a.entries.size !== b.entries.size) return false;
  for (const [path, entry] of b.entries) {
    const known = a.entries.get(path);
    if (known === undefined || known.cursor !== entry.cursor || known.kind !== entry.kind) return false;
    if (
      entry.kind === 'record' &&
      known.kind === 'record' &&
      (entry.data === undefined) !== (known.data === undefined)
    ) {
      return false;
    }
  }
  return true;
}

/** What an author's records are made of: the same inputs make the same records. */
const inputsOf = ({
  homeserver,
  membership,
  hop,
  graph,
  activity,
  leaves,
  failing,
  capped,
}: Loaded): readonly unknown[] => [homeserver, membership, hop, graph, activity, failing, capped, ...leaves];

const sameInputs = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((input, i) => input === b[i]);

/** The kinds of a change from `before` to `after` for these authors; follows and profiles are compared. */
function kindsOf(
  before: SocialView,
  after: SocialView,
  authors: ReadonlySet<string>,
  activity: boolean,
  membersChanged: boolean,
): SocialChangeKind[] {
  const kinds = new Set<SocialChangeKind>(activity ? ['activity'] : []);
  if (membersChanged) kinds.add('graph');
  for (const author of authors) {
    if (!sameList(before.following(author), after.following(author))) kinds.add('graph');
    if (JSON.stringify(before.profile(author)) !== JSON.stringify(after.profile(author))) kinds.add('profile');
  }
  return KIND_ORDER.filter((kind) => kinds.has(kind));
}

/**
 * The users whose counts these authors' records can change, as `userCounts` answers them, that differ now: the authors,
 * and whom what they follow or tag that changed names.
 */
async function countsChangedOf(
  before: SocialState,
  after: SocialState,
  authors: ReadonlySet<string>,
): Promise<string[]> {
  const candidates = new Set<string>();
  for (const author of authors) {
    for (const user of usersTouched(before.parts.get(author), after.parts.get(author))) candidates.add(user);
    candidates.add(author);
    await yieldIfSpent();
  }
  const countsOf = (view: SocialView, user: string) => JSON.stringify(userCountsJson(view, user));
  const changed: string[] = [];
  for (const user of candidates) {
    if (countsOf(before.view, user) !== countsOf(after.view, user)) changed.push(user);
    await yieldIfSpent();
  }
  return changed;
}

/** The users and posts whose tags these authors' records changed. */
function taggedOf(before: SocialState, after: SocialState, authors: ReadonlySet<string>): SocialChange['tagged'] {
  const users = new Set<string>();
  const posts = new Set<string>();
  for (const author of authors) {
    for (const key of tagTargetsTouched(before.parts.get(author), after.parts.get(author))) {
      const at = key.indexOf('/');
      if (key === userKey(key.slice(at + 1))) users.add(key.slice(at + 1));
      else posts.add(postKeyOf(key.slice(0, at), key.slice(at + 1)));
    }
  }
  return { users: [...users], posts: [...posts] };
}

/** Each user's membership, so that a change of it alone counts as a change of the user. */
const membershipsOf = (loaded: ReadonlyMap<string, Loaded>) =>
  new Map([...loaded].map(([author, { membership }]): [string, Membership] => [author, membership]));

export function createSocialIndexer(params: SocialIndexerParams): SocialIndexer {
  const { store, now } = params;
  const domain = createSocialDomain(params.legacyTree);
  const { graphGroup, activityGroup, profileGroup } = domain;
  const visitLimits = { ...SOCIAL_VISIT_LIMITS, ...params.options?.visitLimits };
  const runtime = createIndexerRuntime({
    ...params,
    domain,
    options: { ...params.options, visitLimits },
    onSavedLeaves: (leaves) => void visitSavedLeaves(leaves).catch(() => undefined),
  });
  const crawlerOptions = { ...DEFAULT_CRAWLER_OPTIONS, ...params.options?.crawler };
  const emptyState = buildSocialState([], undefined, undefined, crawlerOptions.windowDays);
  /** Where a storage limit made the window start, as the runtime last heard it. */
  const keptFromMs = () => runtime.status().storage?.keptFromMs ?? null;
  const windowStartMs = () =>
    Math.max(windowStartOf(now(), crawlerOptions.windowDays), keptFromMs() ?? Number.NEGATIVE_INFINITY);
  const empty = emptyState.view;

  let seed: string | null = null;
  let started = false;
  /** When each leaf a saved file named was last asked for, by `author/group`. */
  const savedLeafTries = new Map<string, number>();
  /** Bumped by each start, so a rebuild begun for an earlier one is dropped. */
  let generation = 0;
  let state = emptyState;
  let current = empty;
  /**
   * Each author's records with what they were made of. Reused while the inputs are the same objects, which lets the
   * view update only the authors whose records changed.
   */
  const built = new Map<string, { inputs: readonly unknown[]; loaded: Loaded; records: AuthorRecords }>();
  /** Per records made from those before, the part of those and the activity paths that changed since. */
  const partsBefore = new WeakMap<AuthorRecords, { part: AuthorPart; activity: ReadonlySet<string> }>();
  let currentMemberships = new Map<string, Membership>();
  let routed: { view: SocialView; complete: boolean; router: NexusRouter } | null = null;
  let viewError: Error | null = null;
  let firstSyncSettled = false;
  /** Whether the runtime had nothing left to bring while the current view was built. */
  let viewSettled = false;
  /** Whether the runtime had nothing left to bring at its last status, and how often it got there. */
  let runtimeSettled = false;
  let completions = 0;
  /** Scopes a commit of any tab evicted, for the next build to load again what a visit still shows. */
  let pendingForgotten: ScopeKey[] = [];
  /**
   * Merged scopes by scope id, with the stamp they were read at: every commit that changes a scope, its coverage, its
   * entries or the data of one, stamps it higher, so a scope whose stamp is the same holds the same.
   */
  const cache = new Map<string, { merged: MergedRuns<SocialData>; stamp: number }>();
  /** By scope id, the writes heard of since the scope was read into the cache (`ScopeWrite`). */
  const heard = new Map<string, ScopeWrite<SocialData>[]>();
  /**
   * Per merged scope the current build's read made from another by its writes, that one and the paths that changed.
   * Only the current build's: each holds the scope before, so keeping them longer would keep every scope ever read.
   */
  const deltas = new Map<MergedRuns<SocialData>, { from: MergedRuns<SocialData>; changed: ReadonlySet<string> }>();

  /**
   * The heard writes of the scope from stamp `from` on, one after another as far as they go, and the stamp they reach;
   * `null` when they do not reach `at` or later, as when a commit was not heard of.
   */
  function writesSince(id: string, from: number, at: number): { writes: ScopeWrite<SocialData>[]; to: number } | null {
    const heardOf = heard.get(id) ?? [];
    const writes: ScopeWrite<SocialData>[] = [];
    let to = from;
    for (let next = heardOf.find((write) => write.from === to); next !== undefined;) {
      writes.push(next);
      to = next.to;
      next = heardOf.find((write) => write.from === to);
    }
    return to >= at && to > from ? { writes, to } : null;
  }
  let pendingAuthors = new Set<string>();
  /** Whether posts or tags changed since the last rebuild. */
  let pendingActivity = false;
  let excluded: ReadonlySet<string> = new Set(params.options?.crawler?.excluded ?? []);
  /** Whether a run of rebuilds is under way; set before it starts, as one with nothing to build ends before it returns. */
  let rebuilding = false;
  let again = false;
  /** Rebuilds started so far, and the callers waiting for the one numbered `after` or a later one to end. */
  let builds = 0;
  let waiting: Array<{ after: number; resolve: () => void }> = [];
  const endBuild = (number: number) => {
    const done = waiting.filter(({ after }) => after <= number);
    waiting = waiting.filter(({ after }) => after > number);
    for (const { resolve } of done) resolve();
  };
  const listeners = new Set<(change: SocialChange) => void>();

  /** Everything was tried: the first sync settled and no fill runs or is due. */
  const isSettled = (status: RuntimeStatus) => firstSyncSettled && !status.bodiesPending;
  /** Settled, and nothing failed: the answers miss no record or file the index knows of. */
  const isComplete = (status: RuntimeStatus) =>
    isSettled(status) &&
    status.failedHomeservers.length === 0 &&
    status.unresolvedUsers.length === 0 &&
    status.missingUsers === 0 &&
    status.bodiesFailing.length === 0 &&
    !status.syncFailed;

  let markReady: () => void = () => undefined;
  let readyPromise = new Promise<void>((resolve) => {
    markReady = resolve;
  });
  /** Whether `ready` resolved for this run: answers can come from the view. */
  let answering = false;
  const statusListeners = new Set<(status: ViewedStatus) => void>();
  let markSynced: () => void = () => undefined;
  let syncedPromise = new Promise<void>((resolve) => {
    markSynced = resolve;
  });

  /**
   * Reads what a build serves of these users, all of it in a few reads whatever their number: their homeservers, the
   * stamps of their scopes with their homeservers' states, then the scopes whose stamp moved by a write it did not hear
   * of; one it heard of brought its entries. Activity only for `full`.
   * A user with nothing stored on the homeserver their packet names is read where their records are (`heldOnOf`),
   * which costs a listing of the scopes and two reads more.
   */
  async function readSnapshot(users: ReadonlySet<string>, full: ReadonlySet<string>, leaves: readonly LeafRequest[]) {
    const resolved = await store.readUserHomeservers([...users]);
    const heldOn = new Map([...resolved].map(([user, { homeserver }]) => [user, homeserver]));
    const resolvedOf = (user: string) => heldOn.get(user) ?? null;
    const askAll = () => {
      const asked = new Map<string, ScopeKey>();
      const ask = (author: string, group: string) => {
        const homeserver = resolvedOf(author);
        if (homeserver !== null) asked.set(scopeId({ author, homeserver, group }), { author, homeserver, group });
      };
      for (const user of users) {
        ask(user, graphGroup);
        if (full.has(user)) ask(user, activityGroup);
      }
      for (const leaf of leaves) ask(leaf.author, leaf.group);
      return asked;
    };
    let asked = askAll();
    let exported = await store.exportScopes([...asked.values()], { runs: false });
    const holding = new Set([...asked].flatMap(([id, { author }]) => (exported.stamps.has(id) ? [author] : [])));
    const unheld = new Set([...heldOn.keys()].filter((user) => !holding.has(user)));
    if (unheld.size > 0) {
      const away = (await store.listScopes()).filter(
        ({ author, homeserver }) => unheld.has(author) && homeserver !== heldOn.get(author),
      );
      if (away.length > 0) {
        const { stamps } = await store.exportScopes(away, { runs: false });
        for (const [user, homeserver] of heldOn) {
          const stored = away.flatMap((scope) =>
            scope.author === user ? [{ homeserver: scope.homeserver, stamp: stamps.get(scopeId(scope)) ?? 0 }] : [],
          );
          heldOn.set(user, heldOnOf(homeserver, stored));
        }
        asked = askAll();
        exported = await store.exportScopes([...asked.values()], { runs: false });
      }
    }
    const stale = [...asked].filter(
      ([id]) => exported.stamps.has(id) && cache.get(id)?.stamp !== exported.stamps.get(id),
    );
    deltas.clear();
    // A scope whose every write since the cached read was heard takes in those writes; any other is read whole.
    const whole: Array<[string, ScopeKey]> = [];
    for (const [id, scope] of stale) {
      const chain = writesSince(id, cache.get(id)?.stamp ?? 0, exported.stamps.get(id) ?? 0);
      if (chain === null) {
        whole.push([id, scope]);
        continue;
      }
      const known = cache.get(id);
      const { merged, changed } = followWrites(known?.merged ?? NOTHING, chain.writes);
      if (known !== undefined && merged !== known.merged) deltas.set(merged, { from: known.merged, changed });
      cache.set(id, { merged, stamp: chain.to });
      await yieldIfSpent();
    }
    const read = await readScopesOf(
      store,
      whole.map(([, scope]) => scope),
    );
    whole.forEach(([id], i) => {
      const known = cache.get(id)?.merged;
      // A sync moves every scope's head; one that read nothing new keeps its object, and so the author's records.
      const merged = known !== undefined && sameServed(known, read[i]) ? known : read[i];
      cache.set(id, { merged, stamp: exported.stamps.get(id) ?? 0 });
    });
    // What no build asks for any more, or the store no longer holds, leaves the cache, and so do the writes heard of it.
    for (const id of cache.keys()) if (!exported.stamps.has(id)) cache.delete(id);
    for (const [id, writes] of heard) {
      // A scope asked for and not stored yet keeps the writes that make it.
      const stamp = cache.get(id)?.stamp ?? (asked.has(id) ? 0 : undefined);
      const later = stamp === undefined ? [] : writes.filter(({ to }) => to > stamp);
      if (later.length === 0) heard.delete(id);
      else heard.set(id, later);
    }
    return {
      homeserverOf: resolvedOf,
      served: (scope: ScopeKey): MergedRuns<SocialData> => cache.get(scopeId(scope))?.merged ?? NOTHING,
      state: (homeserver: string): HomeserverState | undefined => exported.homeservers.get(homeserver),
    };
  }

  type Snapshot = Awaited<ReturnType<typeof readSnapshot>>;

  /** What a build loads from, read once for all of its authors: the store's snapshot and where the window starts. */
  interface BuildInput {
    snapshot: Snapshot;
    startMs: number;
  }

  /** Per merged activity scope read, what its top range holds for any window start: a rebuild reads it, not its paths. */
  const datesHeld = new WeakMap<MergedRuns<SocialData>, HeldDates>();
  function heldDates(activity: MergedRuns<SocialData>): HeldDates {
    let known = datesHeld.get(activity);
    if (known !== undefined) return known;
    const inTop = (scope: MergedRuns<SocialData>, path: string) => {
      const entry = scope.entries.get(path);
      return entry !== undefined && scope.trusted !== null && entry.cursor > scope.trusted.tail;
    };
    const delta = deltas.get(activity);
    const before = delta === undefined ? undefined : datesHeld.get(delta.from);
    if (delta !== undefined && before !== undefined) {
      const changed = [...delta.changed];
      known = patchHeldDates(
        domain,
        activityGroup,
        before,
        changed.filter((path) => inTop(delta.from, path)),
        changed.filter((path) => inTop(activity, path)),
      );
    } else {
      known = heldDatesOf(
        domain,
        activityGroup,
        [...activity.entries.keys()].filter((path) => inTop(activity, path)),
      );
    }
    datesHeld.set(activity, known);
    return known;
  }

  /** Whether a scope has fewer entries than either cap, so it holds fewer paths and renders than it: never at one. */
  const belowCaps = (activity: MergedRuns<SocialData>) =>
    activity.entries.size < Math.min(crawlerOptions.windowMaxEntries, crawlerOptions.windowMaxPaths);

  /**
   * Counts a large scope's held dates ahead of the loads, a slice of paths at a time when nothing counted before it
   * gives a start, so that `load` finds them made.
   */
  async function countHeldDates(activity: MergedRuns<SocialData>): Promise<void> {
    if (belowCaps(activity) || datesHeld.has(activity)) return;
    const delta = deltas.get(activity);
    if (delta !== undefined && datesHeld.has(delta.from)) return;
    const { trusted } = activity;
    const paths = [...activity.entries].flatMap(([path, entry]) =>
      trusted !== null && entry.cursor > trusted.tail ? [path] : [],
    );
    let held = heldDatesOf(domain, activityGroup, []);
    for (let i = 0; i < paths.length; i += DERIVE_PATHS) {
      held = patchHeldDates(domain, activityGroup, held, [], paths.slice(i, i + DERIVE_PATHS));
      await yieldIfSpent();
    }
    datesHeld.set(activity, held);
  }

  /** A referenced author brings only their graph, for the profile. */
  function load(
    { snapshot, startMs }: BuildInput,
    loaded: Map<string, Loaded>,
    author: string,
    membership: Membership,
    hop: number | null,
  ) {
    if (loaded.has(author)) return;
    const homeserver = snapshot.homeserverOf(author);
    if (homeserver === null) return;
    const graph = snapshot.served({ author, homeserver, group: graphGroup });
    const activity =
      membership === 'referenced' ? NOTHING : snapshot.served({ author, homeserver, group: activityGroup });
    const failing = (snapshot.state(homeserver)?.failure ?? null) !== null;
    const capped = !belowCaps(activity) && atWindowCap(heldAt(heldDates(activity), startMs), crawlerOptions);
    loaded.set(author, { homeserver, membership, hop, graph, activity, leaves: [], failing, capped });
  }

  /** Adds each visited post's or file's leaf scope to its author, who is referenced when not loaded otherwise. */
  function addLeaves(input: BuildInput, loaded: Map<string, Loaded>, leaves: readonly LeafRequest[]): void {
    const { snapshot } = input;
    for (const leaf of leaves) {
      const homeserver = snapshot.homeserverOf(leaf.author);
      if (homeserver === null) continue;
      const scope = snapshot.served({ author: leaf.author, homeserver, group: leaf.group });
      if (scope.entries.size === 0) continue;
      load(input, loaded, leaf.author, 'referenced', null);
      const target = loaded.get(leaf.author);
      // Cursors of two homeservers never compare.
      if (target !== undefined && target.homeserver === homeserver) target.leaves.push(scope);
    }
  }

  /** Uses a visited profile over the stored one of an author the view holds only as referenced, when newer. */
  function addProfiles(input: BuildInput, loaded: Map<string, Loaded>, profiles: readonly LeafRequest[]): void {
    const { snapshot } = input;
    for (const leaf of profiles) {
      const homeserver = snapshot.homeserverOf(leaf.author);
      if (homeserver === null) continue;
      const scope = snapshot.served({ author: leaf.author, homeserver, group: leaf.group });
      if (scope.coverage.length === 0) continue;
      load(input, loaded, leaf.author, 'referenced', null);
      const target = loaded.get(leaf.author);
      if (target === undefined || target.membership !== 'referenced' || target.homeserver !== homeserver) continue;
      const stored = target.graph.entries.get(domain.treeOf([target.graph.entries]).profilePath);
      const fresh = scope.entries.get(domain.treeOf([scope.entries]).profilePath);
      if (fresh !== undefined && (stored === undefined || fresh.cursor > stored.cursor)) target.graph = scope;
    }
  }

  /**
   * The scopes the view reads for a visit, each with the call that loads it: a user's graph, which holds their profile,
   * and a leaf's own scope, with its author's graph for a post or a file, whose card shows the author's profile.
   */
  function shownBy(visit: Visit): Array<{ group: string; load: () => Promise<void> }> {
    const leaf = leafOf(visit);
    if (leaf === null) return [{ group: graphGroup, load: () => runtime.ensureUser(visit.author) }];
    const own = { group: leaf.group, load: () => runtime.ensureLeaf(leaf, visit.kind) };
    if (visit.kind === PROFILE_VISIT) return [own];
    // The author's graph is theirs while they are a member; once it is evicted their profile comes as a leaf.
    return [own, { group: graphGroup, load: () => ensureProfile(visit.author) }];
  }

  /** Loads again each scope a visit shows that a commit evicted, whichever tab made the visit and the eviction. */
  async function reloadForgotten(visits: readonly Visit[]): Promise<void> {
    const forgotten = pendingForgotten;
    pendingForgotten = [];
    const gone = new Set<string>();
    for (const scope of forgotten) {
      if ((await store.readCoverage(scope)).length === 0) gone.add(JSON.stringify([scope.author, scope.group]));
    }
    if (gone.size === 0) return;
    for (const visit of visits) {
      for (const { group, load } of shownBy(visit)) {
        if (gone.has(JSON.stringify([visit.author, group]))) void loadedThen(load()).catch(() => undefined);
      }
    }
  }

  /**
   * Drops the members no longer reached from the seed without passing through an excluded user, as the next scope
   * sync will.
   */
  function pruneExcluded(loaded: Map<string, Loaded>, forSeed: string): void {
    const reached = new Set([forSeed]);
    for (let frontier = [forSeed]; frontier.length > 0;) {
      const next: string[] = [];
      for (const user of frontier) {
        const graph = loaded.get(user)?.graph;
        for (const link of graph === undefined ? [] : domain.linksOf(graph.live, graph.entries)) {
          if (reached.has(link) || excluded.has(link) || loaded.get(link)?.membership !== 'member') continue;
          reached.add(link);
          next.push(link);
        }
      }
      frontier = next;
    }
    for (const [author, { membership }] of loaded) {
      if (membership === 'member' && !reached.has(author)) loaded.delete(author);
    }
  }

  /** The author's records, the same object as last time when made of the same inputs. */
  async function recordsOf(author: string, loaded: Loaded): Promise<AuthorRecords> {
    const inputs = inputsOf(loaded);
    const known = built.get(author);
    if (known !== undefined && sameInputs(known.inputs, inputs)) return known.records;
    // Made from the records before by the activity paths that changed, when those are known.
    const delta = deltas.get(loaded.activity);
    const activity =
      known === undefined
        ? null
        : known.loaded.activity === loaded.activity
          ? new Set<string>()
          : delta?.from === known.loaded.activity
            ? delta.changed
            : null;
    const before: RecordsBefore | undefined =
      known === undefined || activity === null ? undefined : { loaded: known.loaded, records: known.records, activity };
    if (
      before === undefined &&
      loaded.leaves.length === 0 &&
      loaded.membership !== 'referenced' &&
      loaded.activity.entries.size > DERIVE_PATHS
    ) {
      const records = await authorRecordsInSlices(domain, author, loaded, DERIVE_PATHS, yieldIfSpent);
      built.set(author, { inputs, loaded, records });
      return records;
    }
    const made = authorRecords(domain, author, loaded, before);
    if (known !== undefined && made.activity !== null) {
      partsBefore.set(made.records, { part: partOf(known.records), activity: made.activity });
    }
    built.set(author, { inputs, loaded, records: made.records });
    return made.records;
  }

  /**
   * The part of the records, made from the part before when there is one, else a slice of activity paths at a time:
   * a part composes by paths, so an author of thousands of records read whole never takes one long task.
   */
  async function derivePart(made: AuthorRecords): Promise<void> {
    const before = partsBefore.get(made);
    // Taken once: it holds the part before, which holds the records before, and so on back.
    partsBefore.delete(made);
    if (before !== undefined || made.membership === 'referenced' || made.activity.size <= DERIVE_PATHS) {
      partOf(made, before);
      return;
    }
    rememberPart(made, await authorPartInSlices(made, DERIVE_PATHS, yieldIfSpent));
  }

  async function buildOnce(
    forSeed: string | null,
  ): Promise<{ next: SocialState; memberships: Map<string, Membership>; hasScope: boolean }> {
    const members = forSeed === null ? new Map<string, number>() : await store.readScopeMembers(forSeed);
    const hops = new Map<string, number>(members);
    if (forSeed !== null && !hops.has(forSeed)) hops.set(forSeed, 0);
    const visits = (await store.readVisits()).sort((a, b) => a.at - b.at);
    await reloadForgotten(visits);
    const users = visits.flatMap(({ author, group }) => (group === null ? [author] : []));
    const leavesOf = (...kinds: string[]) =>
      visits.flatMap((visit) => {
        const leaf = leafOf(visit);
        return leaf !== null && kinds.includes(visit.kind) ? [leaf] : [];
      });
    const leaves = leavesOf(POST_VISIT, FILE_VISIT);
    const profiles = leavesOf(PROFILE_VISIT);
    const full = new Set([...hops.keys(), ...users]);
    const asked = [...leaves, ...profiles];
    const snapshot = await readSnapshot(new Set([...full, ...asked.map(({ author }) => author)]), full, asked);
    // Each step of a rebuild is a task of its own: reading the scopes, deriving the authors, combining them.
    await yieldToBrowser();
    const input: BuildInput = { snapshot, startMs: windowStartMs() };
    const loaded = new Map<string, Loaded>();
    for (const [author] of hops) {
      const homeserver = snapshot.homeserverOf(author);
      if (homeserver !== null) await countHeldDates(snapshot.served({ author, homeserver, group: activityGroup }));
    }
    for (const [author, hop] of hops) {
      load(input, loaded, author, 'member', hop);
      await yieldIfSpent();
    }
    if (forSeed !== null && excluded.size > 0) pruneExcluded(loaded, forSeed);
    for (const user of users) if (!loaded.has(user)) load(input, loaded, user, 'visited', null);
    addLeaves(input, loaded, leaves);
    addProfiles(input, loaded, profiles);
    for (const author of built.keys()) if (!loaded.has(author)) built.delete(author);
    const records: AuthorRecords[] = [];
    for (const [author, entry] of loaded) {
      // Derived now, so the state built after has only the combining left, in slices.
      const made = await recordsOf(author, entry);
      records.push(made);
      await derivePart(made);
      await yieldIfSpent();
    }
    const clocks = new Map<string, readonly TimeSample[]>();
    for (const { homeserver } of loaded.values()) {
      if (!clocks.has(homeserver)) clocks.set(homeserver, snapshot.state(homeserver)?.clock ?? []);
    }
    await yieldToBrowser();
    const next = updateSocialState(state, records, clocks, now(), keptFromMs());
    return { next, memberships: membershipsOf(loaded), hasScope: members.size > 0 };
  }

  async function runRebuilds(): Promise<void> {
    do {
      again = false;
      const run = generation;
      const forSeed = seed;
      if (!started) break;
      builds += 1;
      const number = builds;
      const settled = firstSyncSettled;
      const completion = runtimeSettled ? completions : -1;
      // Begun after everything was tried once, it holds all of that, whatever started since.
      const afterFirst = completions > 0;
      const changed = pendingAuthors;
      const activity = pendingActivity;
      pendingAuthors = new Set();
      pendingActivity = false;
      try {
        const { next, memberships, hasScope } = await buildOnce(forSeed);
        // Combining the view took the task: comparing it with the one before takes the next.
        await yieldIfSpent();
        const { view } = next;
        // Started again meanwhile: its own rebuild follows.
        if (generation !== run) continue;
        let membersChanged = false;
        for (const [author, membership] of memberships) {
          if (currentMemberships.get(author) === membership) continue;
          changed.add(author);
          membersChanged = membersChanged || membership === 'member' || currentMemberships.get(author) === 'member';
        }
        for (const [author, membership] of currentMemberships) {
          if (memberships.has(author)) continue;
          changed.add(author);
          membersChanged = membersChanged || membership === 'member';
        }
        const kinds = kindsOf(current, view, changed, activity || membersChanged, membersChanged);
        const previous = state;
        state = next;
        current = view;
        currentMemberships = memberships;
        const recovered = viewError !== null;
        viewError = null;
        // Settled only when nothing arrived since the build began: what did is in the view built next.
        viewSettled = runtimeSettled && completion === completions;
        if ((hasScope || settled) && !answering) {
          answering = true;
          markReady();
          // Answers wait on it: told at once.
          emitStatus();
          statusOut.flush();
        } else if (recovered) emitStatus();
        if (changed.size > 0) {
          const counts = await countsChangedOf(previous, next, changed);
          const tagged = taggedOf(previous, next, changed);
          const change: SocialChange = { authors: [...changed], membersChanged, kinds, counts, tagged };
          for (const listener of listeners) listener(change);
        }
        // After the change is told: whoever waits on it has heard every change of the view it waited for.
        if (afterFirst) markSynced();
      } catch (error) {
        pendingActivity = pendingActivity || activity;
        viewError = asError(error);
        // The view's state is its own: a tab learns it failed now, not at the runtime's next change.
        emitStatus();
      } finally {
        endBuild(number);
      }
    } while (again);
    rebuilding = false;
    // Stopped: nothing more will be built for whoever still waits.
    endBuild(Number.POSITIVE_INFINITY);
  }

  /**
   * Resolves when a rebuild that started after this call has finished, not when rebuilds stop: changes that keep
   * coming, such as a fill's files, would otherwise hold a load's caller until they end.
   */
  function requestRebuild(authors: Iterable<string>): Promise<void> {
    for (const author of authors) pendingAuthors.add(author);
    const built = new Promise<void>((resolve) => {
      waiting.push({ after: builds + 1, resolve });
    });
    if (rebuilding) again = true;
    else {
      rebuilding = true;
      void runRebuilds();
    }
    return built;
  }

  runtime.onChange((change) => {
    pendingForgotten.push(...(change.forgotten ?? []));
    // The runtime commits to this indexer's store: what its commits wrote is social data.
    for (const write of (change.written ?? []) as ScopeWrite<SocialData>[]) {
      const id = scopeId(write.scope);
      const writes = heard.get(id);
      if (writes === undefined) heard.set(id, [write]);
      else writes.push(write);
    }
    for (const scope of change.scopes) {
      if (scope.group !== graphGroup && scope.group !== profileGroup) pendingActivity = true;
    }
    // Taken in once the view holds it.
    return requestRebuild(change.scopes.map(({ author }) => author));
  });

  runtime.onStatus((status) => {
    if (status.state === 'stopped' || status.seed !== seed) return;
    // A first sync that failed still makes the view ready, empty or not, rather than leaving requests waiting.
    const firstSettles = !firstSyncSettled && !status.firstSyncPending;
    if (firstSettles) firstSyncSettled = true;
    const completes = !runtimeSettled && isSettled(status);
    runtimeSettled = isSettled(status);
    if (!runtimeSettled) viewSettled = false;
    if (completes) completions += 1;
    // A window the storage limit moved changes which posts are history, so the view is built again under it.
    const moved = state.keptFromMs !== (status.storage?.keptFromMs ?? null);
    // The view built next holds everything the runtime brought.
    if (firstSettles || completes || moved) void requestRebuild([]);
  });

  /** Waits for a load, then for the view. */
  function loadedThen(load: Promise<void>): Promise<void> {
    return load.then(() => requestRebuild([]));
  }

  /** The tail of the author's top contiguous coverage of the group in the store, `null` when none. */
  async function backfill(
    author: string,
    group: string,
    pages: number,
    options?: BackfillOptions,
  ): Promise<BackfillOutcome> {
    const before = new Set(current.postsBy(author).map(({ postId }) => postId));
    const stored = group === SOCIAL_ACTIVITY ? activityGroup : group;
    const step = await runtime.backfill(author, stored, pages, options);
    // Changes reach the view debounced; a rebuild of its own makes the step visible before this resolves.
    if (step !== null && step.pages > 0) await requestRebuild([]);
    const { complete, sinceMs } = current.historyOf(author);
    return {
      status: step === null ? 'skipped' : 'ran',
      complete,
      events: step === null ? 0 : step.events,
      files: step === null ? 0 : step.files,
      posts: current.postsBy(author).filter(({ postId }) => !before.has(postId)).length,
      sinceMs,
    };
  }

  /** Loads the leaf, then the view holding it; one past its kind's limit pushes the least recently asked one out. */
  function ensureLeaf(leaf: LeafRequest, kind: string): Promise<void> {
    return loadedThen(runtime.ensureLeaf(leaf, kind));
  }

  function ensurePostAlone(author: string, postId: string): Promise<void> {
    return ensureLeaf(domain.postLeaf(author, postId), POST_VISIT);
  }

  function ensureProfile(user: string): Promise<void> {
    return ensureLeaf(domain.profileLeaf(user), PROFILE_VISIT);
  }

  function ensureFile(author: string, path: string): Promise<void> {
    const leaf = domain.fileLeaf(author, path);
    return leaf === null ? Promise.resolve() : ensureLeaf(leaf, FILE_VISIT);
  }

  /** Never rejects: the post loads without it. */
  function ensureProfileIfMissing(user: string): Promise<void> {
    return current.profile(user) === null ? ensureProfile(user).catch(() => undefined) : Promise.resolve();
  }

  /**
   * Fetches the posts and profiles a saved file keeps as leaves, as another writer keeps a reply to the seed by someone
   * outside the circle, each as a visit of its own: the view then shows them as it shows a post opened here. Nobody
   * waits for them, so they read at `idle`, as the fill does, in the slots what someone waits for leaves. Each read
   * of the files names them again: a leaf the store holds is not asked again, and one whose read failed or found
   * nothing is asked again only after `SAVED_LEAF_RETRY_MS`.
   */
  async function visitSavedLeaves(leaves: readonly SavedLeaf[]): Promise<void> {
    const postPrefix = domain.postLeaf('', '').group;
    const profileGroup = domain.profileLeaf('').group;
    const held = new Set((await store.listScopes()).map(({ author, group }) => `${author}/${group}`));
    for (const { author, group } of leaves) {
      const key = `${author}/${group}`;
      const triedAt = savedLeafTries.get(key);
      if (held.has(key) || (triedAt !== undefined && now() - triedAt < SAVED_LEAF_RETRY_MS)) continue;
      const leaf = group.startsWith(postPrefix)
        ? { request: domain.postLeaf(author, group.slice(postPrefix.length)), kind: POST_VISIT }
        : group === profileGroup
          ? { request: domain.profileLeaf(author), kind: PROFILE_VISIT }
          : null;
      if (leaf === null) continue;
      savedLeafTries.set(key, now());
      void runtime.ensureLeaf(leaf.request, leaf.kind, undefined, 'idle').catch(() => undefined);
    }
  }

  /**
   * Loads a leaf nobody asked for yet, inside the same limit as the asked ones but never pushing one of them out: it
   * counts as asked for before every visit of its kind, so it goes first, and is skipped while the limit is reached.
   * Asking for it later makes it the most recent like any other.
   */
  async function prefetchLeaf(leaf: LeafRequest, kind: string, max: number): Promise<void> {
    const visits = (await store.readVisits()).filter((visit) => visit.kind === kind);
    if (visits.length >= max || visits.some(({ author, group }) => author === leaf.author && group === leaf.group)) {
      return;
    }
    const at = visits.reduce((first, visit) => Math.min(first, visit.at - 1), now());
    await loadedThen(runtime.ensureLeaf(leaf, kind, at));
  }

  function prefetchReferences(author: string, postId: string): void {
    const post = current.post(author, postId);
    if (post === null) return;
    for (const target of [post.data.parent, post.data.embed]) {
      if (target === null || target.kind !== 'post' || current.post(target.author, target.postId) !== null) continue;
      const leaves: Array<[LeafRequest, string, number]> = [
        [domain.postLeaf(target.author, target.postId), POST_VISIT, visitLimits[POST_VISIT]],
      ];
      if (current.profile(target.author) === null) {
        leaves.push([domain.profileLeaf(target.author), PROFILE_VISIT, visitLimits[PROFILE_VISIT]]);
      }
      for (const [leaf, kind, max] of leaves) void prefetchLeaf(leaf, kind, max).catch(() => undefined);
    }
  }

  async function stats(): Promise<SocialStats> {
    const forSeed = seed;
    const view = current;
    const members = forSeed === null ? new Map<string, number>() : await store.readScopeMembers(forSeed);
    if (forSeed !== null && !members.has(forSeed)) members.set(forSeed, 0);
    const visits = await store.readVisits();
    const unfilled = (await store.readUnfilled()).items;
    const scopes = await store.listScopes();
    const resolved = await readHeld(store, members.keys());
    const exported = await store.exportScopes(scopes, { runs: false });
    // Only what changed since the view read it is read again; the cache is left as the builds keep it.
    const unread = scopes.filter((scope) => cache.get(scopeId(scope))?.stamp !== exported.stamps.get(scopeId(scope)));
    const read = await readScopesOf(store, unread);
    const fresh = new Map(unread.map((scope, i) => [scopeId(scope), read[i]]));
    const homeservers = new Map(exported.homeservers);
    for (const { heldOn } of resolved.values()) {
      if (!homeservers.has(heldOn)) homeservers.set(heldOn, await store.readHomeserverState(heldOn));
    }
    return socialStats({
      seed: forSeed,
      domain,
      view,
      nowMs: now(),
      windowStartMs: windowStartMs(),
      hops: crawlerOptions.hops,
      maxUsers: crawlerOptions.maxUsers,
      members,
      homeserverOf: (user) => resolved.get(user)?.heldOn ?? null,
      homeserverState: (homeserver) => homeservers.get(homeserver) ?? EMPTY_HOMESERVER_STATE,
      scopes: scopes.map((scope) => ({
        scope,
        merged: fresh.get(scopeId(scope)) ?? cache.get(scopeId(scope))?.merged ?? NOTHING,
      })),
      unfilled,
      visits,
      limits: visitLimits,
    });
  }

  const status = (): ViewedStatus => {
    const base = { ...runtime.status(), answering };
    const error = base.state === 'stopped' ? null : viewError;
    return error === null ? base : { ...base, state: 'error', lastError: error };
  };

  /** The app hears the status at most once per `NOTIFY_MS`, the latest: each one wakes everything that shows it. */
  const statusOut = coalesced<null>(
    () => {
      const snapshot = status();
      for (const listener of statusListeners) listener(snapshot);
    },
    { schedule: params.schedule ?? timerSchedule, fold: () => null },
  );
  function emitStatus() {
    if (statusListeners.size > 0) statusOut.tell(null);
  }
  runtime.onStatus(emitStatus);

  return {
    start(next) {
      if (started && seed === next) return;
      if (generation > 0 && seed !== next) {
        state = emptyState;
        current = empty;
        currentMemberships = new Map();
        routed = null;
        pendingForgotten = [];
        cache.clear();
        built.clear();
        readyPromise = new Promise<void>((resolve) => {
          markReady = resolve;
        });
        answering = false;
      }
      // A visitor has no scope to sync.
      firstSyncSettled = next === null;
      viewSettled = false;
      runtimeSettled = false;
      syncedPromise = new Promise<void>((resolve) => {
        markSynced = resolve;
      });
      generation += 1;
      seed = next;
      started = true;
      runtime.start(next);
      // The store may hold a previous session's scope, served before any network.
      void requestRebuild([]);
    },
    stop() {
      started = false;
      runtime.stop();
      statusOut.flush();
    },
    pause: () => runtime.pause(),
    resume: () => runtime.resume(),
    hold: (held) => runtime.hold(held),
    refresh: (users) => runtime.refresh(users),
    retry: (users) => runtime.retry(users),
    ensureUser: (user) => loadedThen(runtime.ensureUser(user)),
    ensurePost(author, postId) {
      const post = ensurePostAlone(author, postId);
      // A card needs its author's name and avatar: asked in the same turn, the two leaves load as one batch.
      const profile = ensureProfileIfMissing(author);
      // The thread and quote the page shows next, one level ahead and never awaited.
      void post.then(() => prefetchReferences(author, postId)).catch(() => undefined);
      return Promise.all([post, profile]).then(() => undefined);
    },
    ensureProfile,
    ensureFile,
    setExcluded(users) {
      excluded = new Set(users);
      runtime.setExcluded(excluded);
      void requestRebuild([]);
    },
    backfill,
    view: () => current,
    ready: () => readyPromise,
    whenSynced: () => syncedPromise,
    async request(request) {
      if (!started) throw new IndexerNotStartedError();
      await readyPromise;
      if (!started) throw new IndexerNotStartedError();
      const complete = viewSettled && isComplete(runtime.status());
      if (routed === null || routed.view !== current || routed.complete !== complete) {
        const queries = createSocialQueries(current, { seed, now, complete, hops: crawlerOptions.hops });
        routed = { view: current, complete, router: createNexusRouter(queries) };
      }
      return { ...(await routed.router.route(request)), complete, asOf: runtime.status().asOf };
    },
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    status,
    onStatus(listener) {
      statusListeners.add(listener);
      return () => {
        statusListeners.delete(listener);
      };
    },
    stats,
    homeservers: () => runtime.homeservers(),
    missing: () => runtime.missing(),
    activity: () => runtime.activity(),
    log: () => runtime.log(),
    onLog: (listener) => runtime.onLog(listener),
    async diagnostics() {
      const summary = await stats().then(summaryOf, () => null);
      return { ...runtime.diagnostics(), status: statusJson(status()), stats: summary };
    },
  };
}
