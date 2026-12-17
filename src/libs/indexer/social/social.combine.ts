import {
  type AuthorPart,
  compareNewest,
  compareTags,
  compareText,
  type EdgeKind,
  forEachEdge,
  NONE,
  targetKey,
} from './social.author';
import type { SocialPost } from './social.view';

/** Lists of posts by the key of what they point at, newest first. */
type PostLists = ReadonlyMap<string, readonly SocialPost[]>;

/** By target key, each label and the users who put it there. */
type TagsOn = ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>>;

/**
 * The reverse edges the members' records make, and those aimed at the seed by anyone else in view. Never changed once
 * built: a patch copies what it changes.
 */
export interface Combined {
  /** By followee, the members following, sorted. */
  readonly followers: ReadonlyMap<string, readonly string[]>;
  readonly tagsOn: TagsOn;
  readonly edges: Readonly<Record<EdgeKind, PostLists>>;
}

/** One author's part before and after a change; `undefined` for an author not in view. */
export interface AuthorChange {
  before: AuthorPart | undefined;
  after: AuthorPart | undefined;
}

const EDGE_KINDS: readonly EdgeKind[] = ['replies', 'reposts', 'mentions', 'collections'];

const isMember = (part: AuthorPart | undefined): part is AuthorPart => part?.records.membership === 'member';

/** The seed: the member at hop 0, `null` while none is in view. */
export function seedOf(parts: Iterable<AuthorPart>): string | null {
  for (const part of parts) if (isMember(part) && part.records.hop === 0) return part.records.author;
  return null;
}

/** Whether an edge points at the seed: a reply to or repost of their post, or a mention of them. */
const aimsAt = (seed: string, kind: EdgeKind, key: string) =>
  kind === 'mentions' ? key === seed : (kind === 'replies' || kind === 'reposts') && key.startsWith(`${seed}/`);

/**
 * The posts whose reverse edges count, newest first, and which of their edges: every edge of a member's posts; of
 * anyone else's, only the edges aimed at the seed of their posts loaded alone, as a leaf another writer saved of a
 * reply to the seed is. Visiting someone's profile changes no count, the seed's included.
 */
function edgeSource(part: AuthorPart | undefined, seed: string | null) {
  if (part?.records.membership === 'member') return { posts: part.posts, keeps: () => true };
  const leafPosts = part?.records.leafPosts;
  if (seed === null || part === undefined || leafPosts === undefined) return { posts: NONE, keeps: () => false };
  const aimed = [...leafPosts].flatMap((postId) => {
    const post = part.byId.get(postId);
    if (post === undefined) return [];
    let found = false;
    forEachEdge(post, (kind, key) => {
      found ||= aimsAt(seed, kind, key);
    });
    return found ? [post] : [];
  });
  return { posts: aimed.sort(compareNewest), keeps: (kind: EdgeKind, key: string) => aimsAt(seed, kind, key) };
}

function push<V>(map: Map<string, V[]>, key: string, value: V): void {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
}

function edgeMaps<V>(make: (kind: EdgeKind) => V): Record<EdgeKind, V> {
  return {
    replies: make('replies'),
    reposts: make('reposts'),
    mentions: make('mentions'),
    collections: make('collections'),
  };
}

/** The reverse edges of every member, and those aimed at the seed by anyone else in view, built at once. */
export function combine(parts: Iterable<AuthorPart>, seed: string | null = null): Combined {
  const followers = new Map<string, string[]>();
  const tagsOn = new Map<string, Map<string, Set<string>>>();
  const edges = edgeMaps(() => new Map<string, SocialPost[]>());
  const memberPosts: Array<[SocialPost, (kind: EdgeKind, key: string) => boolean]> = [];
  for (const part of parts) {
    const source = edgeSource(part, seed);
    for (const post of source.posts) memberPosts.push([post, source.keeps]);
    if (!isMember(part)) continue;
    const { author } = part.records;
    for (const followee of part.following) push(followers, followee, author);
    for (const { data } of part.tags) {
      const key = targetKey(data.target);
      if (key === null) continue;
      const byLabel = tagsOn.get(key) ?? new Map<string, Set<string>>();
      tagsOn.set(key, byLabel);
      const taggers = byLabel.get(data.label) ?? new Set<string>();
      byLabel.set(data.label, taggers.add(author));
    }
  }
  memberPosts.sort(([a], [b]) => compareNewest(a, b));
  for (const [post, keeps] of memberPosts) {
    forEachEdge(post, (kind, key) => {
      if (keeps(kind, key)) push(edges[kind], key, post);
    });
  }
  for (const list of followers.values()) list.sort(compareText);
  return { followers, tagsOn, edges };
}

/** A copy of `source` to change: a value is copied the first time it is written, so `source` stays as it was. */
function copyOnWrite<R, W extends R>(source: ReadonlyMap<string, R>, copy: (value: R) => W) {
  const map = new Map<string, R>(source);
  const written = new Map<string, W>();
  return {
    map,
    /** The value to change in place, `undefined` when absent. */
    writable(key: string): W | undefined {
      const known = written.get(key);
      if (known !== undefined) return known;
      const value = map.get(key);
      if (value === undefined) return undefined;
      const fresh = copy(value);
      map.set(key, fresh);
      written.set(key, fresh);
      return fresh;
    },
    set(key: string, value: W): void {
      map.set(key, value);
      written.set(key, value);
    },
    delete(key: string): void {
      map.delete(key);
      written.delete(key);
    },
  };
}

/** Both lists newest first, merged. */
function merge(a: readonly SocialPost[], b: readonly SocialPost[]): SocialPost[] {
  const out: SocialPost[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) out.push(compareNewest(a[i], b[j]) <= 0 ? a[i++] : b[j++]);
  while (i < a.length) out.push(a[i++]);
  while (j < b.length) out.push(b[j++]);
  return out;
}

/** Where `item` goes in the sorted list. */
function sortedIndex(list: readonly string[], item: string): number {
  let low = 0;
  let high = list.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (compareText(list[middle], item) < 0) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** What is in `a` and not `b` and the other way, of two lists sorted by `compare`; an item is one object or none. */
function diffSorted<T>(a: readonly T[], b: readonly T[], compare: (x: T, y: T) => number): { gone: T[]; came: T[] } {
  const gone: T[] = [];
  const came: T[] = [];
  if (a === b) return { gone, came };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    const order = compare(a[i], b[j]);
    if (order <= 0) gone.push(a[i++]);
    if (order >= 0) came.push(b[j++]);
  }
  while (i < a.length) gone.push(a[i++]);
  while (j < b.length) came.push(b[j++]);
  return { gone, came };
}

/** The target key and label pairs whose tags the author has or lacks after the change and not before. */
function taggings(before: AuthorPart | undefined, after: AuthorPart | undefined) {
  const was = before?.index.tagCounts ?? NO_COUNTS;
  const now = after?.index.tagCounts ?? NO_COUNTS;
  const gone: string[] = [];
  const came: string[] = [];
  if (was === now) return { gone, came };
  for (const key of was.keys()) if (!now.has(key)) gone.push(key);
  for (const key of now.keys()) if (!was.has(key)) came.push(key);
  return { gone, came };
}

const NO_COUNTS: ReadonlyMap<string, number> = new Map();

/** The users whose counts a change of the part can move: the author, whom they follow or tag that changed. */
export function usersTouched(before: AuthorPart | undefined, after: AuthorPart | undefined): Set<string> {
  const users = new Set<string>();
  const part = before ?? after;
  if (part !== undefined) users.add(part.records.author);
  const member = (p: AuthorPart | undefined) => (isMember(p) ? p : undefined);
  const follows = diffSorted(member(before)?.following ?? NONE, member(after)?.following ?? NONE, compareText);
  for (const user of [...follows.gone, ...follows.came]) users.add(user);
  const tagged = diffSorted(member(before)?.tags ?? NONE, member(after)?.tags ?? NONE, compareTags);
  for (const { data } of [...tagged.gone, ...tagged.came])
    if (data.target.kind === 'user') users.add(data.target.author);
  return users;
}

/**
 * The keys of what a change of the part tags or untags (`targetKey`): those whose tags answer it changes, as the reverse
 * edges take them.
 */
export function tagTargetsTouched(before: AuthorPart | undefined, after: AuthorPart | undefined): Set<string> {
  const member = (p: AuthorPart | undefined) => (isMember(p) ? p : undefined);
  const { gone, came } = taggings(member(before), member(after));
  return new Set([...gone, ...came].map((pair) => pair.slice(0, pair.indexOf('\u0000'))));
}

/**
 * The reverse edges after the changes: what each changed author's part changed, follows, tags and posts, is taken out
 * or put in, every other author's left as they are. Gives what `combine` gives over the parts after the changes.
 */
export function patchCombined(
  previous: Combined,
  changes: readonly AuthorChange[],
  seed: string | null = null,
): Combined {
  const followers = copyOnWrite(previous.followers, (list): string[] => [...list]);
  const tagsOn = copyOnWrite(
    previous.tagsOn,
    (byLabel) => new Map([...byLabel].map(([label, taggers]): [string, Set<string>] => [label, new Set(taggers)])),
  );
  const edges = edgeMaps((kind) => new Map(previous.edges[kind]));
  const splitKey = (pair: string) => {
    const at = pair.indexOf('\u0000');
    return { key: pair.slice(0, at), label: pair.slice(at + 1) };
  };

  for (const { before, after } of changes) {
    const part = before ?? after;
    if (part === undefined) continue;
    const { author } = part.records;
    const was = isMember(before) ? before : undefined;
    const now = isMember(after) ? after : undefined;
    const follows = diffSorted(was?.following ?? NONE, now?.following ?? NONE, compareText);
    for (const followee of follows.gone) {
      const list = followers.writable(followee);
      const at = list === undefined ? -1 : list.indexOf(author);
      if (list === undefined || at === -1) continue;
      list.splice(at, 1);
      if (list.length === 0) followers.delete(followee);
    }
    for (const followee of follows.came) {
      const list = followers.writable(followee);
      if (list === undefined) followers.set(followee, [author]);
      else list.splice(sortedIndex(list, author), 0, author);
    }
    const tags = taggings(was, now);
    for (const pair of tags.gone) {
      const { key, label } = splitKey(pair);
      const byLabel = tagsOn.writable(key);
      const taggers = byLabel?.get(label);
      if (byLabel === undefined || taggers === undefined) continue;
      taggers.delete(author);
      if (taggers.size === 0) byLabel.delete(label);
      if (byLabel.size === 0) tagsOn.delete(key);
    }
    for (const pair of tags.came) {
      const { key, label } = splitKey(pair);
      let byLabel = tagsOn.writable(key);
      if (byLabel === undefined) {
        byLabel = new Map<string, Set<string>>();
        tagsOn.set(key, byLabel);
      }
      const taggers = byLabel.get(label);
      if (taggers === undefined) byLabel.set(label, new Set([author]));
      else taggers.add(author);
    }
    const sourceBefore = edgeSource(before, seed);
    const sourceAfter = edgeSource(after, seed);
    const posts = diffSorted(sourceBefore.posts, sourceAfter.posts, compareNewest);
    const gone = new Set(posts.gone);
    const touched = edgeMaps(() => new Set<string>());
    const added = edgeMaps(() => new Map<string, SocialPost[]>());
    for (const post of posts.gone) {
      forEachEdge(post, (kind, key) => {
        if (sourceBefore.keeps(kind, key)) touched[kind].add(key);
      });
    }
    // The came posts are newest first, so each key's list of added posts is too.
    for (const post of posts.came) {
      forEachEdge(post, (kind, key) => {
        if (!sourceAfter.keeps(kind, key)) return;
        touched[kind].add(key);
        push(added[kind], key, post);
      });
    }
    for (const kind of EDGE_KINDS) {
      const lists = edges[kind];
      for (const key of touched[kind]) {
        const kept = (lists.get(key) ?? NONE).filter((post) => !gone.has(post));
        const list = merge(kept, added[kind].get(key) ?? NONE);
        if (list.length === 0) lists.delete(key);
        else lists.set(key, list);
      }
    }
  }
  return { followers: followers.map, tagsOn: tagsOn.map, edges };
}
