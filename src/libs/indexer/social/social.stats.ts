import { CURSOR_ZERO } from '../cursor';
import { isHistory, windowStartOf } from '../history';
import type { Cursor, Entry, MergedRuns } from '../indexer.types';
import { scopeId } from '../store.helpers';
import type { HomeserverState, ScopeKey, UnfilledRecord, Visit } from '../store.types';
import { feedSize } from './queries/postStream';
import type { SocialDomain } from './social.domain';
import type { SocialData } from './social.types';
import type { SocialView } from './social.view';

/** What a set of stored records holds, by kind. */
export interface RecordCounts {
  /** Root posts embedding nothing; a post is counted once whatever its versions. */
  posts: number;
  replies: number;
  /** Root posts embedding another post, quotes included. */
  reposts: number;
  postTags: number;
  userTags: number;
  /** Tags on anything else, or whose file is not fetched yet, so whose target is unknown. */
  otherTags: number;
  follows: number;
  profiles: number;
  /** File records: what a tree says about a file, never its bytes. */
  files: number;
  /** Records stored without the file they need, each also counted under its kind. */
  waiting: number;
  /** Posts older than the window stored without their file, which a backfill fetches; also counted under their kind. */
  older: number;
  /** Deletions kept, so a range read again keeps the path deleted. */
  tombstones: number;
  /**
   * An estimate of what the records take in the store: the characters of each entry's path, cursor, hash and JSON
   * data. Indexes, coverage and the store's own overhead are left out; the bytes of files are never stored.
   */
  estimatedBytes: number;
}

/**
 * `unreachable`: no homeserver is known for them, or theirs failed its last read. `partial`: records of theirs wait for
 * their files. `ok` otherwise.
 */
export type PersonState = 'ok' | 'partial' | 'unreachable';

export interface PersonStats {
  user: string;
  hop: number;
  /** `null` when no lookup ever found one. */
  homeserver: string | null;
  /** From their stored profile. */
  name: string | null;
  records: RecordCounts;
  /** Estimated times of the oldest and newest event stored for them, `null` when unknown. */
  oldestMs: number | null;
  newestMs: number | null;
  /** Whether their posts and tags reach back to their first event, past the window. */
  historyComplete: boolean;
  state: PersonState;
}

export interface HopStats {
  hop: number;
  people: number;
  records: RecordCounts;
}

/** `failing`: its last read failed and it may be tried now; `backingOff`: not before `retryAtMs`. */
export type HomeserverHealth = 'ok' | 'failing' | 'backingOff';

export interface HomeserverStats {
  homeserver: string;
  /** Members it serves. */
  people: number;
  /** Records stored of those members. */
  records: number;
  state: HomeserverHealth;
  failures: number;
  retryAtMs: number | null;
  /** The estimated time of the newest event read from it, `null` when unknown. The store keeps no read times. */
  newestEventMs: number | null;
}

export type FeedName = 'me' | 'following' | 'friends' | 'network' | 'all';

export interface FeedStats {
  feed: FeedName;
  /** Root posts it streams now before filters, `null` when the view cannot answer it. */
  posts: number | null;
}

export interface VisitKindStats {
  kind: string;
  held: number;
  limit: number;
}

export interface SocialStats {
  seed: string | null;
  /** When the stats were read (ms). */
  atMs: number;
  /** Members of the scope, the seed included. */
  people: number;
  /** The scope's records, the sum of `hops` and of `people` below. */
  totals: RecordCounts;
  /** By hop from the seed, the seed at 0. */
  hops: HopStats[];
  /** Every member, nearest hop first, then by user. */
  persons: PersonStats[];
  /** Every homeserver of a member or of a stored scope, by people served. */
  homeservers: HomeserverStats[];
  feeds: FeedStats[];
  /** What is loaded on demand: per kind what is held against its limit, and its records. */
  visits: { kinds: VisitKindStats[]; records: RecordCounts };
  /**
   * Records stored that nothing serves any more: a member's from a homeserver they left, or scopes a commit has yet to
   * evict. The next eviction drops them.
   */
  leftover: RecordCounts;
}

/** The stats without the lists that grow with the network: what a bug report carries. */
export type SocialStatsSummary = Omit<SocialStats, 'persons' | 'homeservers'> & {
  homeservers: number;
  /** Members by state, the `ok` ones left out. */
  partial: number;
  unreachable: number;
};

export function summaryOf({ persons, homeservers, ...rest }: SocialStats): SocialStatsSummary {
  return {
    ...rest,
    homeservers: homeservers.length,
    partial: persons.filter(({ state }) => state === 'partial').length,
    unreachable: persons.filter(({ state }) => state === 'unreachable').length,
  };
}

export interface SocialStatsInput {
  seed: string | null;
  domain: SocialDomain;
  view: SocialView;
  nowMs: number;
  /** The crawl window's length: records older than its start wait for a backfill, not for a fill. */
  windowDays: number;
  /** By member, their hop. */
  members: ReadonlyMap<string, number>;
  homeserverOf: (user: string) => string | null;
  homeserverState: (homeserver: string) => HomeserverState;
  /** Every stored scope with what it holds. */
  scopes: ReadonlyArray<{ scope: ScopeKey; merged: MergedRuns<SocialData> }>;
  unfilled: readonly UnfilledRecord<SocialData>[];
  visits: readonly Visit[];
  limits: Readonly<Record<string, number>>;
}

export const emptyCounts = (): RecordCounts => ({
  posts: 0,
  replies: 0,
  reposts: 0,
  postTags: 0,
  userTags: 0,
  otherTags: 0,
  follows: 0,
  profiles: 0,
  files: 0,
  waiting: 0,
  older: 0,
  tombstones: 0,
  estimatedBytes: 0,
});

function addCounts(into: RecordCounts, from: RecordCounts): void {
  for (const key of Object.keys(into) as Array<keyof RecordCounts>) into[key] += from[key];
}

/** The records of the counts, each once: tombstones and bytes left out. */
export const recordsIn = (counts: RecordCounts): number =>
  counts.posts +
  counts.replies +
  counts.reposts +
  counts.postTags +
  counts.userTags +
  counts.otherTags +
  counts.follows +
  counts.profiles +
  counts.files;

/** Entries are never mutated once stored, so an entry's size is measured once. */
const sizes = new WeakMap<Entry<SocialData>, number>();

function sizeOf(entry: Entry<SocialData>): number {
  const known = sizes.get(entry);
  if (known !== undefined) return known;
  let size = entry.path.length + entry.cursor.toString().length;
  if (entry.kind === 'record') {
    size += entry.hash?.length ?? 0;
    if (entry.data !== undefined) size += JSON.stringify(entry.data).length;
  }
  sizes.set(entry, size);
  return size;
}

/** Adds one scope's served records, each post once with its newest version, and its tombstones. */
function countScope(
  domain: SocialDomain,
  author: string,
  merged: MergedRuns<SocialData>,
  waiting: ReadonlySet<string>,
  older: ReadonlySet<string>,
  counts: RecordCounts,
): void {
  const newestVersion = new Map<string, { cursor: Cursor; data: SocialData | undefined }>();
  for (const entry of merged.entries.values()) {
    counts.estimatedBytes += sizeOf(entry);
    if (entry.kind === 'tombstone') counts.tombstones += 1;
  }
  for (const record of merged.live.values()) {
    // A store made without `needsFile` lists every record without data, follows included.
    if (domain.needsBody(record.path) !== null) {
      if (waiting.has(record.path)) counts.waiting += 1;
      if (older.has(record.path)) counts.older += 1;
    }
    const key = domain.trees.find((tree) => tree.owns(record.path))?.keyOf(author, record.path) ?? null;
    if (key === null) continue;
    switch (key.kind) {
      case 'profile':
        counts.profiles += 1;
        break;
      case 'follow':
        counts.follows += 1;
        break;
      case 'file':
        counts.files += 1;
        break;
      case 'tag': {
        const target = record.data?.type === 'tag' ? record.data.target.kind : null;
        if (target === 'post') counts.postTags += 1;
        else if (target === 'user') counts.userTags += 1;
        else counts.otherTags += 1;
        break;
      }
      case 'post': {
        const known = newestVersion.get(key.postId);
        if (known === undefined || record.cursor > known.cursor) {
          newestVersion.set(key.postId, { cursor: record.cursor, data: record.data });
        }
        break;
      }
    }
  }
  for (const { data } of newestVersion.values()) {
    const post = data?.type === 'post' ? data : null;
    if (post !== null && post.parent !== null) counts.replies += 1;
    else if (post !== null && post.embed !== null) counts.reposts += 1;
    else counts.posts += 1;
  }
}

function healthOf({ failure }: HomeserverState, nowMs: number): HomeserverHealth {
  if (failure === null) return 'ok';
  return failure.retryAt > nowMs ? 'backingOff' : 'failing';
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * What the store holds for the seed's scope, per hop, person and homeserver, what is loaded on demand, and how many
 * posts each feed streams. One pass over the scopes given; nothing is read.
 */
export function socialStats(input: SocialStatsInput): SocialStats {
  const { domain, view, nowMs, members, homeserverOf, homeserverState, seed } = input;
  const memberGroups = new Set([domain.graphGroup, domain.activityGroup]);
  const startMs = windowStartOf(nowMs, input.windowDays);
  const waitingByScope = new Map<string, Set<string>>();
  const olderByScope = new Map<string, Set<string>>();
  for (const { scope, record } of input.unfilled) {
    const id = scopeId(scope);
    const into = isHistory(domain, scope.group, record.path, startMs) ? olderByScope : waitingByScope;
    const paths = into.get(id) ?? new Set<string>();
    paths.add(record.path);
    into.set(id, paths);
  }
  const visitedUsers = new Set(input.visits.flatMap(({ author, group }) => (group === null ? [author] : [])));
  const visitedLeaves = new Set(
    input.visits.flatMap(({ author, group }) => (group === null ? [] : [JSON.stringify([author, group])])),
  );

  const persons = new Map<string, PersonStats & { oldest: Cursor | null; newest: Cursor | null }>();
  for (const [user, hop] of members) {
    persons.set(user, {
      user,
      hop,
      homeserver: homeserverOf(user),
      name: view.profile(user)?.name ?? null,
      records: emptyCounts(),
      oldestMs: null,
      newestMs: null,
      historyComplete: false,
      state: 'ok',
      oldest: null,
      newest: null,
    });
  }
  const visitRecords = emptyCounts();
  const leftover = emptyCounts();
  const recordsOn = new Map<string, number>();

  for (const { scope, merged } of input.scopes) {
    const waiting = waitingByScope.get(scopeId(scope)) ?? new Set<string>();
    const older = olderByScope.get(scopeId(scope)) ?? new Set<string>();
    const person = persons.get(scope.author);
    if (person !== undefined && memberGroups.has(scope.group) && person.homeserver === scope.homeserver) {
      const counts = emptyCounts();
      countScope(domain, scope.author, merged, waiting, older, counts);
      addCounts(person.records, counts);
      recordsOn.set(scope.homeserver, (recordsOn.get(scope.homeserver) ?? 0) + recordsIn(counts));
      for (const { cursor } of merged.entries.values()) {
        if (person.oldest === null || cursor < person.oldest) person.oldest = cursor;
        if (person.newest === null || cursor > person.newest) person.newest = cursor;
      }
      if (scope.group === domain.activityGroup) person.historyComplete = merged.trusted?.tail === CURSOR_ZERO;
    } else if (
      memberGroups.has(scope.group)
        ? visitedUsers.has(scope.author)
        : visitedLeaves.has(JSON.stringify([scope.author, scope.group]))
    ) {
      countScope(domain, scope.author, merged, waiting, older, visitRecords);
    } else {
      countScope(domain, scope.author, merged, waiting, older, leftover);
    }
  }

  const totals = emptyCounts();
  const hops: HopStats[] = [];
  const homeservers = new Map<string, HomeserverStats>();
  const homeserverStats = (homeserver: string): HomeserverStats => {
    const known = homeservers.get(homeserver);
    if (known !== undefined) return known;
    const state = homeserverState(homeserver);
    const mark = state.highWater;
    const stats: HomeserverStats = {
      homeserver,
      people: 0,
      records: recordsOn.get(homeserver) ?? 0,
      state: healthOf(state, nowMs),
      failures: state.failure?.failures ?? 0,
      retryAtMs: state.failure?.retryAt ?? null,
      newestEventMs: mark === null ? null : view.timeOf(mark.author, mark.cursor),
    };
    homeservers.set(homeserver, stats);
    return stats;
  };
  const listed: PersonStats[] = [];
  for (const { oldest, newest, ...person } of persons.values()) {
    const { user, homeserver, records } = person;
    const failing = homeserver !== null && homeserverStats(homeserver).state !== 'ok';
    if (homeserver === null || failing) person.state = 'unreachable';
    else if (records.waiting > 0) person.state = 'partial';
    if (homeserver !== null) homeserverStats(homeserver).people += 1;
    person.oldestMs = oldest === null ? null : view.timeOf(user, oldest);
    person.newestMs = newest === null ? null : view.timeOf(user, newest);
    while (hops.length <= person.hop) hops.push({ hop: hops.length, people: 0, records: emptyCounts() });
    hops[person.hop].people += 1;
    addCounts(hops[person.hop].records, records);
    addCounts(totals, records);
    listed.push(person);
  }
  for (const { scope } of input.scopes) homeserverStats(scope.homeserver);
  listed.sort((a, b) => a.hop - b.hop || compareText(a.user, b.user));

  const held = new Map<string, number>();
  for (const { kind } of input.visits) held.set(kind, (held.get(kind) ?? 0) + 1);
  const kinds = new Set([...Object.keys(input.limits), ...held.keys()]);

  const feeds: FeedStats[] =
    seed === null
      ? []
      : [
          { feed: 'me', posts: view.membershipOf(seed) === null ? null : view.rootPostsBy(seed).length },
          { feed: 'following', posts: feedSize(view, 'following', seed) },
          { feed: 'friends', posts: feedSize(view, 'friends', seed) },
          { feed: 'network', posts: feedSize(view, 'wot', seed) },
          { feed: 'all', posts: feedSize(view, 'all', seed) },
        ];

  return {
    seed,
    atMs: nowMs,
    people: listed.length,
    totals,
    hops,
    persons: listed,
    homeservers: [...homeservers.values()].sort(
      (a, b) => b.people - a.people || b.records - a.records || compareText(a.homeserver, b.homeserver),
    ),
    feeds,
    visits: {
      kinds: [...kinds].map((kind) => ({ kind, held: held.get(kind) ?? 0, limit: input.limits[kind] ?? 0 })),
      records: visitRecords,
    },
    leftover,
  };
}
