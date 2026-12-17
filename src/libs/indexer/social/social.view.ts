import type { KnownPostKind } from 'pubky-social-specs';
import { windowStartOf } from '../history';
import type { Cursor } from '../indexer.types';
import { buildTimeTable, CLOCK_SKEW_MS, estimateMs, isOnTime, type TimeSample } from '../timeTable';
import {
  type AuthorPart,
  authorPartOf,
  compareNewest,
  compareText,
  type EdgeKind,
  NONE,
  postKey,
  userKey,
} from './social.author';
import { type AuthorChange, combine, type Combined, patchCombined, seedOf } from './social.combine';
import { socialV1Tree } from './social.domain';
import type { AuthorRecords, FileData, Membership, PostData, SocialTree, TagData, UserData } from './social.types';

/** A logical post: its newest live version. */
export interface SocialPost {
  author: string;
  postId: string;
  editId: string;
  createdAtMs: number;
  /** When the newest version was written, `null` for a post never edited. */
  editedAtMs: number | null;
  data: PostData;
}

/** A file record: what a tree that keeps one says about a file. */
export interface SocialFile {
  author: string;
  path: string;
  fileId: string;
  data: FileData;
}

/** A tag with the estimated time it was written, `null` when unknown. */
interface SocialTag extends TagData {
  atMs: number | null;
}

/** How much of an author's history is loaded. */
export interface History {
  /** Whether it reaches back to the author's first event, with no post older than the window waiting for its file. */
  complete: boolean;
  /**
   * The estimated time from which it is loaded, `null` when complete or unknown: where the read stream ends, or later,
   * the newest post older than the window still waiting for its file.
   */
  sinceMs: number | null;
  /** Whether a sync will not load it further back (`GroupHistory.held`). */
  held: boolean;
}

/** One label on a target and the users who put it there, sorted. */
export interface TagGroup {
  label: string;
  taggers: readonly string[];
}

interface PostCounts {
  replies: number;
  reposts: number;
  /** Every label of every tagger. */
  tags: number;
  uniqueTags: number;
}

interface UserCounts {
  /** Replies included. */
  posts: number;
  replies: number;
  following: number;
  followers: number;
  friends: number;
  tagsGiven: number;
  tagged: number;
}

interface TimelineOptions {
  /** Every kind when absent. */
  kinds?: readonly KnownPostKind[];
  /** False by default. */
  includeReplies?: boolean;
}

/**
 * What the records in view say. Reverse edges and the counts built on them come from members' records, and of anyone
 * else only from their posts loaded alone aimed at the seed, so visiting a user changes no count; a visited author
 * serves their own records, a post loaded alone is resolvable by key. Lists of posts are newest first.
 */
export interface SocialView {
  /** The scope's members, in the order of the records: the users every network-wide answer ranges over. */
  readonly authors: readonly string[];
  /** `null` for a user nothing is loaded of. */
  membershipOf(user: string): Membership | null;
  hopOf(user: string): number | null;
  profile(user: string): UserData | null;
  /** Every user the user follows, in scope or not, oldest follow first. */
  following(user: string): readonly string[];
  /** The members who follow the user, by id. */
  followers(user: string): readonly string[];
  /** The tree the user's own records are read through, `null` for a user nothing is loaded of. */
  treeOf(user: string): SocialTree | null;
  /** Users followed back, oldest follow first. */
  friends(user: string): readonly string[];
  post(author: string, postId: string): SocialPost | null;
  /** Whether the author's records list the post with its newest version still waiting for its file. */
  postAwaitingFile(author: string, postId: string): boolean;
  postsBy(author: string): readonly SocialPost[];
  rootPostsBy(author: string): readonly SocialPost[];
  repliesBy(author: string): readonly SocialPost[];
  repliesTo(author: string, postId: string): readonly SocialPost[];
  /** Posts embedding it, as a repost or a quote. */
  repostsOf(author: string, postId: string): readonly SocialPost[];
  mentionsOf(user: string): readonly SocialPost[];
  tagsOnPost(author: string, postId: string): readonly TagGroup[];
  tagsOnUser(user: string): readonly TagGroup[];
  tagsBy(user: string): readonly SocialTag[];
  collectionsContaining(author: string, postId: string): readonly SocialPost[];
  postCounts(author: string, postId: string): PostCounts;
  userCounts(user: string): UserCounts;
  /** The authors' posts merged, newest first. */
  timeline(authors: Iterable<string>, options?: TimelineOptions): SocialPost[];
  /**
   * The estimated time of an event of the author's homeserver, from the posts written there; `null` when that
   * homeserver has no post. The same records give the same estimate on any device.
   */
  timeOf(author: string, cursor: Cursor): number | null;
  /** Unknown for an author whose own records are not loaded. */
  historyOf(author: string, group?: 'graph' | 'activity'): History;
  /** Whether tombstones prove every version of the post deleted. */
  postDeleted(author: string, postId: string): boolean;
  /** Whether a tombstone proves the profile deleted. */
  profileDeleted(user: string): boolean;
  /** The file record at the path of the author's tree, `null` when none is loaded. */
  file(author: string, path: string): SocialFile | null;
  /** The estimated time of the profile's last write. */
  profileAtMs(user: string): number | null;
  /** The estimated time `follower` followed `followee`, `null` when unknown or not following. */
  followedAtMs(follower: string, followee: string): number | null;
}

/**
 * The view with what it is built from, to update when records change. Its answers never change once built: an update
 * makes a new state and copies whatever it changes.
 */
export interface SocialState {
  readonly view: SocialView;
  /** By author, in the order the records came. */
  readonly parts: ReadonlyMap<string, AuthorPart>;
  readonly combined: Combined;
  /**
   * Each homeserver's time table, built on first use, until its earliest sample not on time at `nowMs` comes on time.
   */
  readonly tables: Map<string, Table>;
  /** Each homeserver's stored clock, which its table is built from with the loaded records' samples. */
  readonly clocks: Clocks;
  /** When the state was built: a sample dated later is a lie for now. */
  readonly nowMs: number;
  /** The crawl window's length: a post older than its start is history, fetched only by a backfill. */
  readonly windowDays: number;
  /** Where a storage limit made the window start, when later than `windowDays` ago; `null` when it does not. */
  readonly keptFromMs: number | null;
}

interface Table {
  table: readonly TimeSample[];
  until: number;
}

/** Each homeserver's stored clock, by homeserver. */
type Clocks = ReadonlyMap<string, readonly TimeSample[]>;

const NO_CLOCKS: Clocks = new Map();

/** Labels by number of taggers, most first, then by label. */
function groupTags(taggersByLabel: ReadonlyMap<string, ReadonlySet<string>> | undefined): TagGroup[] {
  if (taggersByLabel === undefined) return [];
  return [...taggersByLabel]
    .map(([label, taggers]) => ({ label, taggers: [...taggers].sort(compareText) }))
    .sort((a, b) => b.taggers.length - a.taggers.length || compareText(a.label, b.label));
}

function stateOf(
  parts: ReadonlyMap<string, AuthorPart>,
  combined: Combined,
  tables: Map<string, Table>,
  clocks: Clocks,
  nowMs: number,
  windowDays: number,
  keptFromMs: number | null,
): SocialState {
  const { followers: followersOf, tagsOn, edges } = combined;
  const historyStartMs = Math.max(
    Number.isFinite(windowDays) ? windowStartOf(nowMs, windowDays) : Number.NEGATIVE_INFINITY,
    keptFromMs ?? Number.NEGATIVE_INFINITY,
  );
  const tableOf = (homeserver: string): readonly TimeSample[] => {
    const known = tables.get(homeserver);
    if (known !== undefined) return known.table;
    // The stored clock holds the writes the crawl read and did not keep, such as those below the window.
    const samples: TimeSample[] = [...(clocks.get(homeserver) ?? [])];
    for (const part of parts.values()) {
      if (part.records.homeserver === homeserver) for (const sample of part.samples.values()) samples.push(sample);
    }
    const table = buildTimeTable(samples, nowMs);
    const until = samples.reduce(
      (first, sample) =>
        !isOnTime(sample, nowMs) && sample.ms - CLOCK_SKEW_MS < first ? sample.ms - CLOCK_SKEW_MS : first,
      Number.POSITIVE_INFINITY,
    );
    tables.set(homeserver, { table, until });
    return table;
  };
  const timeOf = (author: string, cursor: Cursor): number | null => {
    const part = parts.get(author);
    return part === undefined ? null : estimateMs(tableOf(part.records.homeserver), cursor);
  };
  /**
   * When a tag was made: the date its file gives, as a post's id gives one, unless past the reader's clock; else the
   * estimated time of its write.
   */
  const tagTime = (tagger: string, data: TagData, cursor: Cursor): number | null => {
    const ms = data.createdAt === undefined ? null : Math.floor(data.createdAt / 1000);
    return ms !== null && isOnTime({ cursor, ms }, nowMs) ? ms : timeOf(tagger, cursor);
  };
  /** Tags with their times, made on first use: the times depend on every author of the homeserver. */
  const given = new Map<string, readonly SocialTag[]>();
  const tagsBy = (user: string): readonly SocialTag[] => {
    const known = given.get(user);
    if (known !== undefined) return known;
    const tags = parts.get(user)?.tags ?? NONE;
    const dated =
      tags.length === 0 ? NONE : tags.map(({ data, cursor }) => ({ ...data, atMs: tagTime(user, data, cursor) }));
    given.set(user, dated);
    return dated;
  };

  const authors = Object.freeze(
    [...parts.values()].filter(({ records }) => records.membership === 'member').map(({ records }) => records.author),
  );
  const following = (user: string): readonly string[] => parts.get(user)?.following ?? NONE;
  const followers = (user: string): readonly string[] => followersOf.get(user) ?? NONE;
  const friends = (user: string): string[] => {
    const back = new Set(followers(user));
    return following(user).filter((followee) => back.has(followee));
  };
  const postsBy = (author: string): readonly SocialPost[] => parts.get(author)?.posts ?? NONE;
  const isReply = (post: SocialPost) => post.data.parent !== null;
  /** Every feed reads them per author, made on first use. */
  const roots = new Map<string, readonly SocialPost[]>();
  const listOf = (kind: EdgeKind, key: string): readonly SocialPost[] => edges[kind].get(key) ?? NONE;
  const tagsOnPost = (author: string, postId: string) => groupTags(tagsOn.get(postKey(author, postId)));
  const tagsOnUser = (user: string) => groupTags(tagsOn.get(userKey(user)));
  const taggings = (groups: readonly TagGroup[]) => groups.reduce((sum, group) => sum + group.taggers.length, 0);

  const view: SocialView = {
    authors,
    membershipOf: (user) => parts.get(user)?.records.membership ?? null,
    hopOf: (user) => parts.get(user)?.records.hop ?? null,
    profile: (user) => parts.get(user)?.profile ?? null,
    following,
    followers,
    treeOf: (user) => {
      const part = parts.get(user);
      return part === undefined ? null : (part.records.tree ?? socialV1Tree);
    },
    friends,
    post: (author, postId) => parts.get(author)?.byId.get(postId) ?? null,
    postAwaitingFile: (author, postId) => typeof parts.get(author)?.index.newest.get(postId) === 'number',
    postsBy,
    rootPostsBy: (author) => {
      let known = roots.get(author);
      if (known === undefined) roots.set(author, (known = postsBy(author).filter((post) => !isReply(post))));
      return known;
    },
    repliesBy: (author) => postsBy(author).filter(isReply),
    repliesTo: (author, postId) => listOf('replies', postKey(author, postId)),
    repostsOf: (author, postId) => listOf('reposts', postKey(author, postId)),
    mentionsOf: (user) => listOf('mentions', user),
    tagsOnPost,
    tagsOnUser,
    tagsBy,
    collectionsContaining: (author, postId) => listOf('collections', postKey(author, postId)),
    postCounts: (author, postId) => {
      const tags = tagsOnPost(author, postId);
      return {
        replies: listOf('replies', postKey(author, postId)).length,
        reposts: listOf('reposts', postKey(author, postId)).length,
        tags: taggings(tags),
        uniqueTags: tags.length,
      };
    },
    userCounts: (user) => {
      const all = postsBy(user);
      return {
        posts: all.length,
        replies: all.filter(isReply).length,
        following: following(user).length,
        followers: followers(user).length,
        friends: friends(user).length,
        tagsGiven: tagsBy(user).length,
        tagged: taggings(tagsOnUser(user)),
      };
    },
    timeline: (from, options = {}) => {
      const kinds = options.kinds === undefined ? null : new Set<string>(options.kinds);
      return [...new Set(from)]
        .flatMap((author) => postsBy(author))
        .filter((post) => (options.includeReplies ?? false) || !isReply(post))
        .filter((post) => kinds === null || kinds.has(post.data.kind))
        .sort(compareNewest);
    },
    timeOf,
    historyOf: (author, group = 'activity') => {
      const part = parts.get(author);
      const records = part?.records;
      const history = records === undefined || records.membership === 'referenced' ? undefined : records.history[group];
      if (part === undefined || history === undefined) return { complete: false, sinceMs: null, held: false };
      const { complete, tail, held } = history;
      // A post older than the window waiting for its file is history no sync fetches: nothing below it is served yet.
      const unfilled = group === 'activity' ? (part.unfilled.find((ms) => ms < historyStartMs) ?? null) : null;
      if (complete && unfilled === null) return { complete, sinceMs: null, held };
      const tailMs = complete || tail === null ? null : timeOf(author, tail);
      const sinceMs = tailMs === null ? unfilled : unfilled === null ? tailMs : Math.max(tailMs, unfilled);
      return { complete: false, sinceMs, held };
    },
    postDeleted: (author, postId) => parts.get(author)?.records.deleted?.posts.has(postId) ?? false,
    profileDeleted: (user) => parts.get(user)?.records.deleted?.profile ?? false,
    file: (author, path) => parts.get(author)?.files.get(path) ?? null,
    profileAtMs: (user) => {
      const cursor = parts.get(user)?.profileCursor ?? null;
      return cursor === null ? null : timeOf(user, cursor);
    },
    followedAtMs: (follower, followee) => {
      const cursor = parts.get(follower)?.followCursors.get(followee);
      return cursor === undefined ? null : timeOf(follower, cursor);
    },
  };
  return { view, parts, combined, tables, clocks, nowMs, windowDays, keptFromMs };
}

/** Parts by the records they derive from: records are never mutated, so the same object derives the same part. */
const derived = new WeakMap<AuthorRecords, AuthorPart>();

/**
 * The author's part, derived once per records object: a caller may derive the parts of many authors ahead, a slice at
 * a time, and the state built from them after reuses them.
 */
export function partOf(records: AuthorRecords, before?: { part: AuthorPart; activity: Iterable<string> }): AuthorPart {
  const known = derived.get(records);
  if (known !== undefined) return known;
  const part = authorPartOf(records, before);
  derived.set(records, part);
  return part;
}

/** Takes a part made elsewhere of these records, as `authorPartInSlices` makes one, for `partOf` to give. */
export function rememberPart(records: AuthorRecords, part: AuthorPart): void {
  derived.set(records, part);
}

/** Each author's part, a later entry of an author replacing an earlier one; `previous` lends its unchanged parts. */
function partsOf(records: Iterable<AuthorRecords>, previous: SocialState | null): Map<string, AuthorPart> {
  const parts = new Map<string, AuthorPart>();
  for (const entry of records) {
    const known = previous?.parts.get(entry.author);
    parts.set(entry.author, known !== undefined && known.records === entry ? known : partOf(entry));
  }
  return parts;
}

/**
 * The view of the records and the homeservers' stored clocks, built from scratch. Records name each author once; a
 * later entry replaces an earlier one.
 */
export function buildSocialState(
  records: Iterable<AuthorRecords>,
  clocks: Clocks = NO_CLOCKS,
  nowMs = Number.POSITIVE_INFINITY,
  windowDays = Number.POSITIVE_INFINITY,
  keptFromMs: number | null = null,
): SocialState {
  const parts = partsOf(records, null);
  return stateOf(
    parts,
    combine(parts.values(), seedOf(parts.values())),
    new Map(),
    clocks,
    nowMs,
    windowDays,
    keptFromMs,
  );
}

export function buildSocialView(
  records: Iterable<AuthorRecords>,
  clocks: Clocks = NO_CLOCKS,
  nowMs = Number.POSITIVE_INFINITY,
  windowDays = Number.POSITIVE_INFINITY,
  keptFromMs: number | null = null,
): SocialView {
  return buildSocialState(records, clocks, nowMs, windowDays, keptFromMs).view;
}

const sameClock = (a: readonly TimeSample[] | undefined, b: readonly TimeSample[] | undefined): boolean =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.length === b.length &&
    a.every(({ cursor, ms }, i) => cursor === b[i].cursor && ms === b[i].ms));

const sameSamples = (a: AuthorPart | undefined, b: AuthorPart | undefined): boolean =>
  a !== undefined &&
  b !== undefined &&
  a.records.homeserver === b.records.homeserver &&
  (a.samples === b.samples ||
    (a.samples.size === b.samples.size &&
      [...a.samples].every(([key, { cursor, ms }]) => {
        const other = b.samples.get(key);
        return other !== undefined && other.cursor === cursor && other.ms === ms;
      })));

export const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * The state of the records, from `previous` and the authors whose records changed: an author whose `AuthorRecords`
 * is the same object as in `previous` is unchanged, so callers hand over the same object for unchanged records and
 * never mutate one. Answers exactly as `buildSocialState(records, clocks, nowMs, previous.windowDays, keptFromMs)`.
 */
export function updateSocialState(
  previous: SocialState,
  records: Iterable<AuthorRecords>,
  clocks: Clocks = previous.clocks,
  nowMs = previous.nowMs,
  keptFromMs = previous.keptFromMs,
): SocialState {
  const parts = partsOf(records, previous);
  const changes: AuthorChange[] = [];
  for (const [author, after] of parts) {
    const before = previous.parts.get(author);
    if (before !== after) changes.push({ before, after });
  }
  for (const [author, before] of previous.parts) if (!parts.has(author)) changes.push({ before, after: undefined });
  const members = [...parts.values()].filter(({ records }) => records.membership === 'member');
  // A table stays valid while its homeserver's clock and every sample of its authors stay the same.
  const stale = new Set<string>();
  for (const homeserver of new Set([...previous.clocks.keys(), ...clocks.keys()])) {
    if (!sameClock(previous.clocks.get(homeserver), clocks.get(homeserver))) stale.add(homeserver);
  }
  for (const [homeserver, { until }] of previous.tables) if (until <= nowMs) stale.add(homeserver);
  if (
    changes.length === 0 &&
    stale.size === 0 &&
    nowMs === previous.nowMs &&
    keptFromMs === previous.keptFromMs &&
    sameList(
      previous.view.authors,
      members.map(({ records }) => records.author),
    )
  ) {
    return previous;
  }
  for (const { before, after } of changes) {
    if (sameSamples(before, after)) continue;
    if (before !== undefined) stale.add(before.records.homeserver);
    if (after !== undefined) stale.add(after.records.homeserver);
  }
  const tables = new Map([...previous.tables].filter(([homeserver]) => !stale.has(homeserver)));
  // A patch costs what the changed authors' records changed, so it costs no more than combining all from nothing.
  // Which edges of an author who is no member count depends on the seed: a new seed combines from nothing.
  const seed = seedOf(parts.values());
  const combined =
    previous.parts.size === 0 || seedOf(previous.parts.values()) !== seed
      ? combine(parts.values(), seed)
      : patchCombined(previous.combined, changes, seed);
  return stateOf(parts, combined, tables, clocks, nowMs, previous.windowDays, keptFromMs);
}
