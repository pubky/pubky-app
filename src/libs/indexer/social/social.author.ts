import { idMicros } from 'pubky-social-specs';
import type { Cursor, RecordEntry } from '../indexer.types';
import type { TimeSample } from '../timeTable';
import { socialV1Tree } from './social.domain';
import type { AuthorRecords, SocialData, SocialTarget, SocialTree, TagData, UserData } from './social.types';
import type { SocialFile, SocialPost } from './social.view';

export const NONE: readonly never[] = Object.freeze([]);
const NO_RECORDS: ReadonlyMap<string, RecordEntry<SocialData>> = new Map();

export const postKey = (author: string, postId: string) => `${author}/${postId}`;
export const userKey = (user: string) => `user/${user}`;

/** The key of what a target names, `null` for a target outside the social tree. */
export function targetKey(target: SocialTarget): string | null {
  if (target.kind === 'post') return postKey(target.author, target.postId);
  if (target.kind === 'user') return userKey(target.author);
  return null;
}

const msOf = (id: string) => Math.floor(idMicros(id) / 1000);
export const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Newest first; at the same millisecond by author, then the newer id first. */
export function compareNewest(a: SocialPost, b: SocialPost): number {
  return b.createdAtMs - a.createdAtMs || compareText(a.author, b.author) || compareText(b.postId, a.postId);
}

/** The reverse edges a post makes. */
export type EdgeKind = 'replies' | 'reposts' | 'mentions' | 'collections';

/** Calls `edge` for each reverse edge of the post: a key once per edge, a mention once per time it is listed. */
export function forEachEdge(post: SocialPost, edge: (kind: EdgeKind, key: string) => void): void {
  const { parent, embed, items, mentions } = post.data;
  const parentKey = parent === null ? null : targetKey(parent);
  if (parentKey !== null) edge('replies', parentKey);
  const embedKey = embed === null ? null : targetKey(embed);
  if (embedKey !== null) edge('reposts', embedKey);
  for (const user of mentions) edge('mentions', user);
  const itemKeys = new Set((items ?? []).map(({ target }) => targetKey(target)));
  for (const key of itemKeys) if (key !== null) edge('collections', key);
}

/** A tag the author wrote, with the cursor that dates it and its path. */
export interface AuthoredTag {
  data: TagData;
  cursor: Cursor;
  path: string;
}

/** Labels, then URIs, then paths: one order whatever the order the tags came in. */
export const compareTags = (a: AuthoredTag, b: AuthoredTag) =>
  compareText(a.data.label, b.data.label) || compareText(a.data.uri, b.data.uri) || compareText(a.path, b.path);

/** What one live activity record says: a post version by its path, a tag or a file by its data. */
interface Fact {
  version: { postId: string; editId: string } | null;
  tag: AuthoredTag | null;
  file: SocialFile | null;
}

/** What the activity's records say, kept to change by the paths that change. Never changed once made. */
interface ActivityIndex {
  /** By path, each live record's fact. */
  facts: ReadonlyMap<string, Fact>;
  /** By post id, its live versions by edit id. */
  versions: ReadonlyMap<string, ReadonlyMap<string, RecordEntry<SocialData>>>;
  /** By post id, the stream's post, or when its newest version waits for its file, when that version was written. */
  newest: ReadonlyMap<string, SocialPost | number>;
  /** By path, the sample of each live post version. */
  samples: ReadonlyMap<string, TimeSample>;
  /** By path, each live file record. */
  files: ReadonlyMap<string, SocialFile>;
  /** By target key and label as `key\u0000label`, how many of the tags name them: what the reverse edges of tags are made of. */
  tagCounts: ReadonlyMap<string, number>;
}

/** Everything derived from one author's own records alone; reverse edges and times are combined over all authors. */
export interface AuthorPart {
  /** What the part is derived from: the same object, never mutated, derives the same part. */
  readonly records: AuthorRecords;
  readonly profile: UserData | null;
  readonly profileCursor: Cursor | null;
  /** Sorted; empty for a referenced author. */
  readonly following: readonly string[];
  readonly followCursors: ReadonlyMap<string, Cursor>;
  /** The author's stream, newest first; empty for a referenced author. */
  readonly posts: readonly SocialPost[];
  /** When each post of the stream whose newest version is stored without its file was written, newest first. */
  readonly unfilled: readonly number[];
  /** By post id: the stream's posts over the ones loaded alone. */
  readonly byId: ReadonlyMap<string, SocialPost>;
  /** By label, then URI, then path; empty for a referenced author. */
  readonly tags: readonly AuthoredTag[];
  /** Every post version the author's homeserver table learns from: the stream's by path, the loose ones after. */
  readonly samples: ReadonlyMap<string, TimeSample>;
  /** File records by path: the stream's over the ones loaded alone. */
  readonly files: ReadonlyMap<string, SocialFile>;
  /** What the activity says, to change by the paths that change. */
  readonly index: ActivityIndex;
}

const NO_INDEX: ActivityIndex = {
  facts: new Map(),
  versions: new Map(),
  newest: new Map(),
  samples: new Map(),
  files: new Map(),
  tagCounts: new Map(),
};

const EMPTY_STREAM: Pick<AuthorPart, 'index' | 'posts' | 'unfilled' | 'tags'> = {
  index: NO_INDEX,
  posts: NONE,
  unfilled: NONE,
  tags: NONE,
};

/** Whom the graph follows, sorted, and the cursor of each follow. */
function followsOf(tree: SocialTree, graph: ReadonlyMap<string, RecordEntry<SocialData>>) {
  const following: string[] = [];
  const followCursors = new Map<string, Cursor>();
  for (const [path, record] of graph) {
    const followee = tree.followeeOf(path);
    if (followee === null) continue;
    following.push(followee);
    followCursors.set(followee, record.cursor);
  }
  return { following: following.sort(compareText), followCursors };
}

/** The key a tag counts under in `ActivityIndex.tagCounts`, `null` for a target outside the social tree. */
function countKey({ data }: AuthoredTag): string | null {
  const key = targetKey(data.target);
  return key === null ? null : `${key}\u0000${data.label}`;
}

function factOf(tree: SocialTree, author: string, path: string, record: RecordEntry<SocialData>): Fact {
  // Naming a path costs a parse: only one under the posts prefix can name a post.
  const key = path.startsWith(tree.postsPrefix) || record.data?.type === 'file' ? tree.keyOf(author, path) : null;
  const { data } = record;
  return {
    version: key?.kind === 'post' ? { postId: key.postId, editId: key.editId } : null,
    tag: data?.type === 'tag' ? { data, cursor: record.cursor, path } : null,
    file: data?.type === 'file' && key?.kind === 'file' ? { author, path, fileId: key.fileId, data } : null,
  };
}

/** The post's newest live version in the stream: its post, the time it was written when it has no file, or nothing. */
function newestOf(
  author: string,
  postId: string,
  versions: ReadonlyMap<string, RecordEntry<SocialData>> | undefined,
): SocialPost | number | null {
  let editId: string | null = null;
  for (const id of versions?.keys() ?? []) if (editId === null || id > editId) editId = id;
  if (editId === null || versions === undefined) return null;
  const record = versions.get(editId);
  if (record === undefined) return null;
  if (record.data === undefined) return msOf(editId);
  if (record.data.type !== 'post') return null;
  const editedAtMs = editId === postId ? null : msOf(editId);
  return { author, postId, editId, createdAtMs: msOf(postId), editedAtMs, data: record.data };
}

/** Where `item` goes in the sorted list. */
function insertAt<T>(list: readonly T[], item: T, compare: (a: T, b: T) => number): number {
  let low = 0;
  let high = list.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (compare(list[middle], item) < 0) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** The sorted list less `removed` and with `added`, by splices when they are few, else sorted again. */
function patchSorted<T>(
  list: readonly T[],
  removed: readonly T[],
  added: readonly T[],
  compare: (a: T, b: T) => number,
): readonly T[] {
  if (removed.length === 0 && added.length === 0) return list;
  if ((removed.length + added.length) * 8 > list.length) {
    const gone = new Set(removed);
    return [...list.filter((item) => !gone.has(item)), ...added].sort(compare);
  }
  const out = [...list];
  for (const item of removed) {
    // Equal ones may sit on either side of where it would go.
    let at = insertAt(out, item, compare);
    while (at < out.length && out[at] !== item && compare(out[at], item) === 0) at += 1;
    if (out[at] === item) out.splice(at, 1);
  }
  for (const item of added) out.splice(insertAt(out, item, compare), 0, item);
  return out;
}

const newestFirst = (a: number, b: number) => b - a;

/** The activity's index and lists after a change of these paths, from `before`. */
function patchActivity(
  tree: SocialTree,
  author: string,
  activity: ReadonlyMap<string, RecordEntry<SocialData>>,
  before: Pick<AuthorPart, 'index' | 'posts' | 'unfilled' | 'tags'>,
  changed: Iterable<string>,
): Pick<AuthorPart, 'index' | 'posts' | 'unfilled' | 'tags'> {
  const facts = new Map(before.index.facts);
  const versions = new Map(before.index.versions);
  const newest = new Map(before.index.newest);
  const samples = new Map(before.index.samples);
  const files = new Map(before.index.files);
  const tagCounts = new Map(before.index.tagCounts);
  const count = (tag: AuthoredTag, by: number) => {
    const key = countKey(tag);
    if (key === null) return;
    const left = (tagCounts.get(key) ?? 0) + by;
    if (left === 0) tagCounts.delete(key);
    else tagCounts.set(key, left);
  };
  const touched = new Set<string>();
  const tagsGone: AuthoredTag[] = [];
  const tagsCame: AuthoredTag[] = [];
  const setVersion = (postId: string, editId: string, record: RecordEntry<SocialData> | null) => {
    const known = new Map(versions.get(postId) ?? []);
    if (record === null) known.delete(editId);
    else known.set(editId, record);
    if (known.size === 0) versions.delete(postId);
    else versions.set(postId, known);
    touched.add(postId);
  };
  for (const path of changed) {
    const old = facts.get(path);
    const record = activity.get(path);
    const fact = record === undefined ? undefined : factOf(tree, author, path, record);
    if (old?.version) {
      setVersion(old.version.postId, old.version.editId, null);
      samples.delete(path);
    }
    if (old?.tag) {
      tagsGone.push(old.tag);
      count(old.tag, -1);
    }
    if (old?.file) files.delete(path);
    if (fact === undefined || record === undefined) {
      facts.delete(path);
      continue;
    }
    facts.set(path, fact);
    if (fact.version) {
      setVersion(fact.version.postId, fact.version.editId, record);
      samples.set(path, { cursor: record.cursor, ms: msOf(fact.version.editId) });
    }
    if (fact.tag) {
      tagsCame.push(fact.tag);
      count(fact.tag, 1);
    }
    if (fact.file) files.set(path, fact.file);
  }
  const postsGone: SocialPost[] = [];
  const postsCame: SocialPost[] = [];
  const unfilledGone: number[] = [];
  const unfilledCame: number[] = [];
  for (const postId of touched) {
    const was = newest.get(postId);
    const now = newestOf(author, postId, versions.get(postId));
    if (typeof was === 'number') unfilledGone.push(was);
    else if (was !== undefined) postsGone.push(was);
    if (now === null) {
      newest.delete(postId);
      continue;
    }
    newest.set(postId, now);
    if (typeof now === 'number') unfilledCame.push(now);
    else postsCame.push(now);
  }
  return {
    index: { facts, versions, newest, samples, files, tagCounts },
    posts: patchSorted(before.posts, postsGone, postsCame, compareNewest),
    unfilled: patchSorted(before.unfilled, unfilledGone, unfilledCame, newestFirst),
    tags: patchSorted(before.tags, tagsGone, tagsCame, compareTags),
  };
}

/** Keys of the loose records' samples, apart from the stream's paths. */
const LOOSE = '\u0000loose:';

/**
 * The author's part, made from `before` by the activity paths that changed (`RecordsChange.activity`) when nothing else
 * of what it is made of did, else whole: either way the same answers.
 */
export function authorPartOf(
  records: AuthorRecords,
  before?: { part: AuthorPart; activity: Iterable<string> },
): AuthorPart {
  const { author, membership } = records;
  const tree = records.tree ?? socialV1Tree;
  const loose = records.loose ?? NO_RECORDS;
  const stored = records.graph.get(tree.profilePath);
  const profile = stored?.data?.type === 'user' ? stored.data : null;
  const profileCursor = profile === null || stored === undefined ? null : stored.cursor;
  const looseFacts = [...loose].map(([path, record]) => [path, factOf(tree, author, path, record), record] as const);
  const loosePosts = new Map<string, SocialPost>();
  {
    const byPost = new Map<string, Map<string, RecordEntry<SocialData>>>();
    for (const [, fact, record] of looseFacts) {
      if (fact.version === null) continue;
      const versions = byPost.get(fact.version.postId) ?? new Map<string, RecordEntry<SocialData>>();
      byPost.set(fact.version.postId, versions.set(fact.version.editId, record));
    }
    for (const [postId, versions] of byPost) {
      const post = newestOf(author, postId, versions);
      if (post !== null && typeof post !== 'number') loosePosts.set(postId, post);
    }
  }
  const looseSamples = looseFacts.flatMap(([path, fact, record]): Array<[string, TimeSample]> =>
    fact.version === null ? [] : [[`${LOOSE}${path}`, { cursor: record.cursor, ms: msOf(fact.version.editId) }]],
  );
  const looseFiles = looseFacts.flatMap(([path, fact]): Array<[string, SocialFile]> =>
    fact.file === null ? [] : [[path, fact.file]],
  );
  if (membership === 'referenced') {
    return {
      records,
      profile,
      profileCursor,
      byId: loosePosts,
      samples: new Map(looseSamples),
      files: new Map(looseFiles),
      following: NONE,
      followCursors: new Map(),
      posts: NONE,
      unfilled: NONE,
      tags: NONE,
      index: NO_INDEX,
    };
  }
  const prior = before?.part;
  const follows =
    before !== undefined &&
    prior !== undefined &&
    prior.records.membership === membership &&
    prior.records.author === author &&
    (prior.records.tree ?? socialV1Tree) === tree;
  const stream = follows
    ? patchActivity(tree, author, records.activity, prior, before.activity)
    : patchActivity(tree, author, records.activity, EMPTY_STREAM, records.activity.keys());
  const { following, followCursors } =
    follows && prior.records.graph === records.graph ? prior : followsOf(tree, records.graph);
  const byId = new Map(loosePosts);
  for (const post of stream.posts) byId.set(post.postId, post);
  const files = new Map([...looseFiles, ...stream.index.files]);
  return {
    records,
    profile,
    profileCursor,
    following,
    followCursors,
    posts: stream.posts,
    unfilled: stream.unfilled,
    byId,
    tags: stream.tags,
    samples: looseSamples.length === 0 ? stream.index.samples : new Map([...stream.index.samples, ...looseSamples]),
    files,
    index: stream.index,
  };
}
