import type { Activity } from '../activity';
import { timerSchedule, yieldToBrowser } from '../concurrency';
import type { HomeserverFacts, MissingUser } from '../crawler.facts';
import { DEFAULT_CRAWLER_OPTIONS, type LeafRequest } from '../crawler.types';
import { atWindowCap, heldAt, type HeldDates, heldDatesOf } from '../crawler.window';
import { CURSOR_ZERO } from '../cursor';
import { heldOnOf, readHeld } from '../held';
import { windowStartOf } from '../history';
import { createIndexerRuntime, statusJson, USER_VISIT } from '../indexer';
import { IndexerNotStartedError } from '../indexer.errors';
import type { Cursor, Entry, MergedRuns, RecordEntry } from '../indexer.types';
import type { ViewedStatus } from '../indexState';
import { coalesced } from '../notify';
import { readScopesOf } from '../readScopes';
import type { LogEntry } from '../runtime.log';
import type { Coordination, RuntimeDiagnostics, RuntimeOptions, RuntimeStatus, Schedule } from '../runtime.types';
import { scopeId } from '../store.helpers';
import {
  EMPTY_HOMESERVER_STATE,
  type HomeserverState,
  type IndexStore,
  type ScopeKey,
  type Visit,
} from '../store.types';
import type { TimeSample } from '../timeTable';
import type { IndexerTransport } from '../transport.types';
import { createNexusRouter, type NexusRequest, type NexusResponse, type NexusRouter } from './nexusRouter';
import { createSocialQueries } from './queries/socialQueries';
import { userCountsJson } from './queries/wire';
import { createSocialDomain, SOCIAL_ACTIVITY, type SocialDomain } from './social.domain';
import { type SocialStats, socialStats, type SocialStatsSummary, summaryOf } from './social.stats';
import type { AuthorRecords, GroupHistory, Membership, SocialData, SocialTree } from './social.types';
import { findViewMismatch, ViewMismatchError } from './social.verify';
import {
  buildSocialState,
  buildSocialView,
  type Clocks,
  partOf,
  type SocialState,
  type SocialView,
  updateSocialState,
} from './social.view';

/**
 * What the store keeps loaded on demand, for every tab together. Past a limit the least recently ensured item leaves
 * every view and its scopes leave the store.
 */
export interface SocialLimits {
  /** Users loaded with `ensureUser`. */
  maxVisitedUsers: number;
  /** Posts loaded with `ensurePost`. */
  maxLoosePosts: number;
  /** Profiles loaded with `ensureProfile`. */
  maxProfiles: number;
  /** File records loaded with `ensureFile`. */
  maxFiles: number;
}

const DEFAULT_SOCIAL_LIMITS: Readonly<SocialLimits> = Object.freeze({
  maxVisitedUsers: 50,
  maxLoosePosts: 500,
  maxProfiles: 500,
  maxFiles: 500,
});

export interface SocialViewOptions {
  /**
   * Also builds the view from scratch after each update and fails with `ViewMismatchError` on any difference, for
   * tests: it costs a full build per change. The error stays in `status()` and rejects requests from then on.
   */
  verifyView: boolean;
}

export interface SocialIndexerParams {
  transport: IndexerTransport;
  store: IndexStore<SocialData>;
  /** Wall clock in ms. */
  now: () => number;
  schedule?: Schedule;
  /** Its owner closes it: the indexer never does. */
  coordination?: Coordination | null;
  options?: Partial<RuntimeOptions & SocialLimits & SocialViewOptions>;
  /**
   * An older tree to read as well, for the authors who have not moved to social v1: each author is read through one
   * tree (`SocialDomain.treeOf`). Off without it.
   */
  legacyTree?: SocialTree;
}

/** What changed, for narrow invalidation: follows, posts and tags, or profiles. */
export type SocialChangeKind = 'graph' | 'activity' | 'profile';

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
   * `force` (30 s). Resolves once the view holds the step, at once when the step committed
   * nothing; rejects when the step fails.
   */
  backfill(author: string, group: string, pages: number, options?: { force?: boolean }): Promise<BackfillOutcome>;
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

/** Main thread time a rebuild spends deriving authors before it lets other tasks run. */
const DERIVE_SLICE_MS = 10;

const V1_DOMAIN = createSocialDomain();

/** The leaf scope holding a user's profile alone, with social v1 alone. */
export const profileLeaf = (user: string): LeafRequest => V1_DOMAIN.profileLeaf(user);

/** The kinds of the visits the social indexer makes, each counted against its limit. */
const POST_VISIT = 'post';
const PROFILE_VISIT = 'profile';
const FILE_VISIT = 'file';

/** The leaf a visit names, `null` for a visit of a user. */
const leafOf = ({ author, group, paths }: Visit): LeafRequest | null =>
  group === null ? null : { author, group, paths };

/** The leaf scope holding every version of one post, with social v1 alone. */
export const postLeaf = (author: string, postId: string): LeafRequest => V1_DOMAIN.postLeaf(author, postId);

const NOTHING: MergedRuns<SocialData> = { entries: new Map(), live: new Map(), coverage: [], trusted: null };

const asError = (error: unknown): Error => (error instanceof Error ? error : new Error(String(error)));

const historyOf = ({ trusted }: MergedRuns<SocialData>, held: boolean): GroupHistory => ({
  complete: trusted !== null && trusted.tail === CURSOR_ZERO,
  tail: trusted === null ? null : trusted.tail,
  held,
});

/** Whether the entry lies in the scope's trusted range, where no later event can hide in a gap. */
const isTrusted = ({ trusted }: MergedRuns<SocialData>, { cursor }: Entry<SocialData>): boolean =>
  trusted !== null && cursor > trusted.tail && cursor <= trusted.head;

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

/** The posts whose every version's newest entry over these scopes of one author is a trusted tombstone. */
function deletedPosts(tree: SocialTree, author: string, scopes: readonly MergedRuns<SocialData>[]): Set<string> {
  const newest = new Map<string, { cursor: Cursor; proof: boolean }>();
  for (const scope of scopes) {
    for (const [path, entry] of scope.entries) {
      const proof = entry.kind === 'tombstone' && isTrusted(scope, entry);
      const known = newest.get(path);
      // One event seen by two scopes proves what the more trusted one says.
      if (known !== undefined && known.cursor === entry.cursor) known.proof = known.proof || proof;
      else if (known === undefined || entry.cursor > known.cursor) newest.set(path, { cursor: entry.cursor, proof });
    }
  }
  const verdicts = new Map<string, boolean>();
  for (const [path, { proof }] of newest) {
    if (!path.startsWith(tree.postsPrefix)) continue;
    const key = tree.keyOf(author, path);
    if (key === null || key.kind !== 'post') continue;
    verdicts.set(key.postId, (verdicts.get(key.postId) ?? true) && proof);
  }
  return new Set([...verdicts].flatMap(([postId, deleted]) => (deleted ? [postId] : [])));
}

/** What the store holds for one author of the view. */
interface Loaded {
  homeserver: string;
  membership: Membership;
  hop: number | null;
  graph: MergedRuns<SocialData>;
  activity: MergedRuns<SocialData>;
  /** The leaf scopes of the author's visited posts and files. */
  leaves: MergedRuns<SocialData>[];
  /** Whether their homeserver failed the last read of it. */
  failing: boolean;
  /** Whether their activity window is at a cap. */
  capped: boolean;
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

/** The records the tree owns, the same map when it is the only tree read. */
function ownRecords(
  domain: SocialDomain,
  tree: SocialTree,
  records: ReadonlyMap<string, RecordEntry<SocialData>>,
): ReadonlyMap<string, RecordEntry<SocialData>> {
  return domain.trees.length === 1 ? records : new Map([...records].filter(([path]) => tree.owns(path)));
}

function authorRecords(domain: SocialDomain, author: string, loaded: Loaded): AuthorRecords {
  const { homeserver, membership, hop, graph, activity, leaves, failing, capped } = loaded;
  const tree = domain.treeOf([graph.entries, activity.entries, ...leaves.map(({ entries }) => entries)]);
  const loose = new Map<string, RecordEntry<SocialData>>();
  for (const leaf of leaves) {
    for (const [path, record] of leaf.live) {
      const stored = activity.entries.get(path);
      if (stored === undefined || record.cursor > stored.cursor) loose.set(path, record);
    }
  }
  const profile = graph.entries.get(tree.profilePath);
  const records: AuthorRecords = {
    author,
    homeserver,
    membership,
    hop,
    graph: ownRecords(domain, tree, graph.live),
    activity: ownRecords(domain, tree, activity.live),
    loose: ownRecords(domain, tree, loose),
    deleted: {
      posts: deletedPosts(tree, author, [activity, ...leaves]),
      profile: profile !== undefined && profile.kind === 'tombstone' && isTrusted(graph, profile),
    },
    history: { graph: historyOf(graph, failing), activity: historyOf(activity, failing || capped) },
  };
  if (domain.trees.length > 1) {
    records.tree = tree;
    const since = followedSince(domain, tree, graph.live);
    if (since.size > 0) records.followedSince = since;
    const samples = olderSamples(domain, tree, activity.live);
    if (samples.length > 0) records.olderSamples = samples;
  }
  return records;
}

function olderSamples(
  domain: SocialDomain,
  tree: SocialTree,
  activity: ReadonlyMap<string, RecordEntry<SocialData>>,
): TimeSample[] {
  const samples: TimeSample[] = [];
  for (const [path, record] of activity) {
    if (tree.owns(path)) continue;
    const micros = domain.timeOfPath(path);
    if (micros !== null) samples.push({ cursor: record.cursor, ms: Math.floor(Number(micros) / 1000) });
  }
  return samples;
}

/** The earliest write of each follow of `tree` that another tree of the author holds as well, when it is earlier. */
function followedSince(
  domain: SocialDomain,
  tree: SocialTree,
  graph: ReadonlyMap<string, RecordEntry<SocialData>>,
): Map<string, Cursor> {
  const own = new Map<string, Cursor>();
  const older = new Map<string, Cursor>();
  for (const [path, record] of graph) {
    const owner = domain.trees.find((other) => other.owns(path));
    const followee = owner?.followeeOf(path) ?? null;
    if (followee === null) continue;
    const at = owner === tree ? own : older;
    const known = at.get(followee);
    if (known === undefined || record.cursor < known) at.set(followee, record.cursor);
  }
  const since = new Map<string, Cursor>();
  for (const [followee, cursor] of older) {
    const current = own.get(followee);
    if (current !== undefined && cursor < current) since.set(followee, cursor);
  }
  return since;
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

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

/** The users whose counts these authors' records can change, as `userCounts` answers them, that differ now. */
async function countsChangedOf(before: SocialView, after: SocialView, authors: ReadonlySet<string>): Promise<string[]> {
  const candidates = new Set<string>();
  for (const author of authors) {
    candidates.add(author);
    for (const view of [before, after]) {
      for (const user of view.following(author)) candidates.add(user);
      for (const { target } of view.tagsBy(author)) if (target.kind === 'user') candidates.add(target.author);
    }
  }
  const countsOf = (view: SocialView, user: string) => JSON.stringify(userCountsJson(view, user));
  const changed: string[] = [];
  let sliceStart = performance.now();
  for (const user of candidates) {
    if (countsOf(before, user) !== countsOf(after, user)) changed.push(user);
    if (performance.now() - sliceStart < DERIVE_SLICE_MS) continue;
    await yieldToBrowser();
    sliceStart = performance.now();
  }
  return changed;
}

/** Each user's membership, so that a change of it alone counts as a change of the user. */
const membershipsOf = (loaded: ReadonlyMap<string, Loaded>) =>
  new Map([...loaded].map(([author, { membership }]): [string, Membership] => [author, membership]));

export function createSocialIndexer(params: SocialIndexerParams): SocialIndexer {
  const { store, now } = params;
  const limits: SocialLimits = { ...DEFAULT_SOCIAL_LIMITS, ...params.options };
  const domain = createSocialDomain(params.legacyTree);
  const { graphGroup, activityGroup, profileGroup } = domain;
  const visitLimits = {
    [USER_VISIT]: limits.maxVisitedUsers,
    [POST_VISIT]: limits.maxLoosePosts,
    [PROFILE_VISIT]: limits.maxProfiles,
    [FILE_VISIT]: limits.maxFiles,
  };
  const runtime = createIndexerRuntime({ ...params, domain, options: { ...params.options, visitLimits } });
  const crawlerOptions = { ...DEFAULT_CRAWLER_OPTIONS, ...params.options?.crawler };
  const verifyView = params.options?.verifyView ?? false;
  const emptyState = buildSocialState([], undefined, undefined, crawlerOptions.windowDays);
  /** Where a storage limit made the window start, as the runtime last heard it. */
  const keptFromMs = () => runtime.status().storage?.keptFromMs ?? null;
  const windowStartMs = () =>
    Math.max(windowStartOf(now(), crawlerOptions.windowDays), keptFromMs() ?? Number.NEGATIVE_INFINITY);
  const empty = emptyState.view;

  let seed: string | null = null;
  let started = false;
  /** Bumped by each start, so a rebuild begun for an earlier one is dropped. */
  let generation = 0;
  let state = emptyState;
  let current = empty;
  /**
   * Each author's records with what they were made of. Reused while the inputs are the same objects, which lets the
   * view update only the authors whose records changed.
   */
  const built = new Map<string, { inputs: readonly unknown[]; records: AuthorRecords }>();
  /** A failed verification is a bug: it is never cleared. */
  let mismatch: ViewMismatchError | null = null;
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
   * stamps of their scopes with their homeservers' states, then the scopes whose stamp moved. Activity only for `full`.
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
    const read = await readScopesOf(
      store,
      stale.map(([, scope]) => scope),
    );
    stale.forEach(([id], i) => {
      const known = cache.get(id)?.merged;
      // A sync moves every scope's head; one that read nothing new keeps its object, and so the author's records.
      const merged = known !== undefined && sameServed(known, read[i]) ? known : read[i];
      cache.set(id, { merged, stamp: exported.stamps.get(id) ?? 0 });
    });
    // What no build asks for any more, or the store no longer holds, leaves the cache.
    for (const id of cache.keys()) if (!exported.stamps.has(id)) cache.delete(id);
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
    if (known === undefined) {
      const { trusted } = activity;
      known = heldDatesOf(
        domain,
        activityGroup,
        [...activity.entries.values()].flatMap(({ cursor, path }) =>
          trusted !== null && cursor > trusted.tail ? [path] : [],
        ),
      );
      datesHeld.set(activity, known);
    }
    return known;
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
    const capped = atWindowCap(heldAt(heldDates(activity), startMs), crawlerOptions);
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
  function recordsOf(author: string, loaded: Loaded): AuthorRecords {
    const inputs = inputsOf(loaded);
    const known = built.get(author);
    if (known !== undefined && sameInputs(known.inputs, inputs)) return known.records;
    const records = authorRecords(domain, author, loaded);
    built.set(author, { inputs, records });
    return records;
  }

  /** The view of the records, updated from the current state for the authors whose records changed. */
  function viewOf(records: readonly AuthorRecords[], clocks: Clocks): SocialState {
    const nowMs = now();
    const next = updateSocialState(state, records, clocks, nowMs, keptFromMs());
    if (verifyView) {
      const difference = findViewMismatch(
        buildSocialView(records, clocks, nowMs, crawlerOptions.windowDays, keptFromMs()),
        next.view,
        records,
      );
      if (difference !== null) throw new ViewMismatchError(difference);
    }
    return next;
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
    for (const [author, hop] of hops) load(input, loaded, author, 'member', hop);
    if (forSeed !== null && excluded.size > 0) pruneExcluded(loaded, forSeed);
    for (const user of users) if (!loaded.has(user)) load(input, loaded, user, 'visited', null);
    addLeaves(input, loaded, leaves);
    addProfiles(input, loaded, profiles);
    for (const author of built.keys()) if (!loaded.has(author)) built.delete(author);
    const records: AuthorRecords[] = [];
    let sliceStart = performance.now();
    for (const [author, entry] of loaded) {
      // Derived now, so the state built after has only the combining left; a slice per task keeps each task short.
      records.push(recordsOf(author, entry));
      partOf(records[records.length - 1]);
      if (performance.now() - sliceStart < DERIVE_SLICE_MS) continue;
      await yieldToBrowser();
      sliceStart = performance.now();
    }
    const clocks = new Map<string, readonly TimeSample[]>();
    for (const { homeserver } of loaded.values()) {
      if (!clocks.has(homeserver)) clocks.set(homeserver, snapshot.state(homeserver)?.clock ?? []);
    }
    await yieldToBrowser();
    return { next: viewOf(records, clocks), memberships: membershipsOf(loaded), hasScope: members.size > 0 };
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
        const previous = current;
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
        if (afterFirst) markSynced();
        if (changed.size > 0) {
          const counts = await countsChangedOf(previous, view, changed);
          const change: SocialChange = { authors: [...changed], membersChanged, kinds, counts };
          for (const listener of listeners) listener(change);
        }
      } catch (error) {
        pendingActivity = pendingActivity || activity;
        viewError = asError(error);
        if (error instanceof ViewMismatchError) mismatch = error;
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
    for (const scope of change.scopes) {
      if (scope.group !== graphGroup && scope.group !== profileGroup) pendingActivity = true;
    }
    void requestRebuild(change.scopes.map(({ author }) => author));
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
    options?: { force?: boolean },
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
        [domain.postLeaf(target.author, target.postId), POST_VISIT, limits.maxLoosePosts],
      ];
      if (current.profile(target.author) === null) {
        leaves.push([domain.profileLeaf(target.author), PROFILE_VISIT, limits.maxProfiles]);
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
    const unfilled = await store.readUnfilled();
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
    const error = mismatch ?? (base.state === 'stopped' ? null : viewError);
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
      if (mismatch !== null) throw mismatch;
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
