import { CURSOR_ZERO } from '../cursor';
import type { Cursor, Entry, MergedRuns, RecordEntry } from '../indexer.types';
import { replaces } from '../merge';
import type { TimeSample } from '../timeTable';
import type { SocialDomain } from './social.domain';
import type { AuthorRecords, GroupHistory, Membership, SocialData, SocialTree } from './social.types';

/** What the store holds for one author of the view. */
export interface Loaded {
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

/** An author's records made before, with what they were made of, and the activity paths changed since. */
export interface RecordsBefore {
  loaded: Loaded;
  records: AuthorRecords;
  /** The paths of `loaded.activity` whose entry, or whether it is trusted, differ in the activity now. */
  activity: ReadonlySet<string>;
}

/** Records made from others: the activity paths whose served record or deletion may differ. */
export interface RecordsChange {
  records: AuthorRecords;
  /** `null` when made whole: then anything may differ. */
  activity: ReadonlySet<string> | null;
}

const historyOf = ({ trusted }: MergedRuns<SocialData>, held: boolean): GroupHistory => ({
  complete: trusted !== null && trusted.tail === CURSOR_ZERO,
  tail: trusted === null ? null : trusted.tail,
  held,
});

/** Whether the entry lies in the scope's trusted range, where no later event can hide in a gap. */
const isTrusted = ({ trusted }: MergedRuns<SocialData>, { cursor }: Entry<SocialData>): boolean =>
  trusted !== null && cursor > trusted.tail && cursor <= trusted.head;

/** The records the tree owns, the same map when it is the only tree read. */
function ownRecords(
  domain: SocialDomain,
  tree: SocialTree,
  records: ReadonlyMap<string, RecordEntry<SocialData>>,
): ReadonlyMap<string, RecordEntry<SocialData>> {
  return domain.trees.length === 1 ? records : new Map([...records].filter(([path]) => tree.owns(path)));
}

/**
 * Sets what the author's other trees say on records read through `tree`: since when each follow stands (a move copies
 * follows, so a follow stands since its first write in any tree) and their dated writes, real events of the log.
 */
function withOtherTrees(
  domain: SocialDomain,
  tree: SocialTree,
  records: AuthorRecords,
  graph: ReadonlyMap<string, RecordEntry<SocialData>>,
  activity: ReadonlyMap<string, RecordEntry<SocialData>>,
): void {
  const since = followedSince(domain, tree, graph);
  if (since.size > 0) records.followedSince = since;
  const samples = olderSamples(domain, tree, activity);
  if (samples.length > 0) records.olderSamples = samples;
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

/** Per post id, the newest entry of each of its paths in one scope, and whether a trusted tombstone is that entry. */
type PostEntries = ReadonlyMap<string, ReadonlyMap<string, boolean>>;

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

/**
 * Per records made with no leaf, each post's paths in the activity with whether a trusted tombstone ends each: a change
 * of some paths then decides those posts' deletion alone.
 */
const postEntriesOf = new WeakMap<AuthorRecords, PostEntries>();

function postEntries(tree: SocialTree, author: string, activity: MergedRuns<SocialData>): PostEntries {
  const out = new Map<string, Map<string, boolean>>();
  for (const path of activity.entries.keys()) addPostEntry(tree, author, activity, out, path);
  return out;
}

function addPostEntry(
  tree: SocialTree,
  author: string,
  activity: MergedRuns<SocialData>,
  out: Map<string, Map<string, boolean>>,
  path: string,
): void {
  const entry = activity.entries.get(path);
  if (entry === undefined || !path.startsWith(tree.postsPrefix)) return;
  const key = tree.keyOf(author, path);
  if (key === null || key.kind !== 'post') return;
  const paths = out.get(key.postId) ?? new Map<string, boolean>();
  out.set(key.postId, paths.set(path, entry.kind === 'tombstone' && isTrusted(activity, entry)));
}

const deletedOf = (entries: PostEntries): Set<string> =>
  new Set([...entries].flatMap(([postId, paths]) => ([...paths.values()].every(Boolean) ? [postId] : [])));

/** The deletions after a change of these activity paths, from the ones before; the same set when none changed. */
function patchDeleted(
  tree: SocialTree,
  author: string,
  activity: MergedRuns<SocialData>,
  before: { entries: PostEntries; posts: ReadonlySet<string> },
  changed: ReadonlySet<string>,
): { entries: PostEntries; posts: ReadonlySet<string> } {
  const entries = new Map(before.entries);
  const touched = new Set<string>();
  for (const path of changed) {
    if (!path.startsWith(tree.postsPrefix)) continue;
    const key = tree.keyOf(author, path);
    if (key === null || key.kind !== 'post') continue;
    const paths = new Map(entries.get(key.postId) ?? []);
    const entry = activity.entries.get(path);
    if (entry === undefined) paths.delete(path);
    else paths.set(path, entry.kind === 'tombstone' && isTrusted(activity, entry));
    if (paths.size === 0) entries.delete(key.postId);
    else entries.set(key.postId, paths);
    touched.add(key.postId);
  }
  if (touched.size === 0) return { entries: before.entries, posts: before.posts };
  const posts = new Set(before.posts);
  for (const postId of touched) {
    const paths = entries.get(postId);
    if (paths !== undefined && [...paths.values()].every(Boolean)) posts.add(postId);
    else posts.delete(postId);
  }
  return { entries, posts };
}

/** The own records after a change of these paths of the live map, from the ones before. */
function patchOwn(
  domain: SocialDomain,
  tree: SocialTree,
  live: ReadonlyMap<string, RecordEntry<SocialData>>,
  before: ReadonlyMap<string, RecordEntry<SocialData>>,
  changed: ReadonlySet<string>,
): ReadonlyMap<string, RecordEntry<SocialData>> {
  if (domain.trees.length === 1) return live;
  const own = new Map(before);
  for (const path of changed) {
    const record = live.get(path);
    if (record !== undefined && tree.owns(path)) own.set(path, record);
    else own.delete(path);
  }
  return own;
}

/**
 * The author's records, made from `before` by the activity paths that changed when only the activity and what dates
 * its history did: the same records as made whole, each map holding the same entries, the order of paths aside.
 */
export function authorRecords(
  domain: SocialDomain,
  author: string,
  loaded: Loaded,
  before?: RecordsBefore,
): RecordsChange {
  const { homeserver, membership, hop, graph, activity, leaves, failing, capped } = loaded;
  const tree = domain.treeOf([graph.entries, activity.entries, ...leaves.map(({ entries }) => entries)]);
  const profile = graph.entries.get(tree.profilePath);
  const history = { graph: historyOf(graph, failing), activity: historyOf(activity, failing || capped) };
  const deletedProfile = profile !== undefined && profile.kind === 'tombstone' && isTrusted(graph, profile);
  const was = before?.loaded;
  const knownEntries = before === undefined ? undefined : postEntriesOf.get(before.records);
  const followsBefore =
    before !== undefined &&
    was !== undefined &&
    knownEntries !== undefined &&
    leaves.length === 0 &&
    was.leaves.length === 0 &&
    was.homeserver === homeserver &&
    was.membership === membership &&
    was.graph === graph &&
    (before.records.tree ?? domain.trees[0]) === tree;
  if (followsBefore) {
    const deleted = patchDeleted(
      tree,
      author,
      activity,
      { entries: knownEntries, posts: before.records.deleted?.posts ?? new Set() },
      before.activity,
    );
    const records: AuthorRecords = {
      ...before.records,
      hop,
      activity: patchOwn(domain, tree, activity.live, before.records.activity, before.activity),
      deleted: { posts: deleted.posts, profile: deletedProfile },
      history,
    };
    postEntriesOf.set(records, deleted.entries);
    // The other trees' dated writes move only with a path of theirs.
    if (domain.trees.length > 1 && [...before.activity].some((path) => !tree.owns(path))) {
      delete records.olderSamples;
      const samples = olderSamples(domain, tree, activity.live);
      if (samples.length > 0) records.olderSamples = samples;
    }
    const owned =
      domain.trees.length === 1 ? before.activity : new Set([...before.activity].filter((path) => tree.owns(path)));
    return { records, activity: owned };
  }
  const loose = new Map<string, RecordEntry<SocialData>>();
  const leafPosts = new Set<string>();
  for (const leaf of leaves) {
    for (const [path, record] of leaf.live) {
      const key = tree.keyOf(author, path);
      if (key?.kind === 'post') leafPosts.add(key.postId);
      // As in a merge of one scope: the stream's copy of the event wins unless only the leaf's has the file, as for
      // history the window stores without one.
      if (replaces(activity.entries.get(path), record)) loose.set(path, record);
    }
  }
  const records: AuthorRecords = {
    author,
    homeserver,
    membership,
    hop,
    graph: ownRecords(domain, tree, graph.live),
    activity: ownRecords(domain, tree, activity.live),
    loose: ownRecords(domain, tree, loose),
    leafPosts,
    deleted: {
      posts: leaves.length === 0 ? new Set() : deletedPosts(tree, author, [activity, ...leaves]),
      profile: deletedProfile,
    },
    history,
  };
  if (leaves.length === 0) {
    const entries = postEntries(tree, author, activity);
    postEntriesOf.set(records, entries);
    records.deleted = { posts: deletedOf(entries), profile: deletedProfile };
  }
  if (domain.trees.length > 1) {
    records.tree = tree;
    withOtherTrees(domain, tree, records, graph.live, activity.live);
  }
  return { records, activity: null };
}

/**
 * The records of an author with no leaf made whole, a slice of activity paths at a time between which other tasks
 * run: the same records as `authorRecords`, for an author too large for one task.
 */
export async function authorRecordsInSlices(
  domain: SocialDomain,
  author: string,
  loaded: Loaded,
  slice: number,
  between: () => Promise<void>,
): Promise<AuthorRecords> {
  const { graph, activity } = loaded;
  const tree = domain.treeOf([graph.entries, activity.entries]);
  const bare = {
    ...loaded,
    activity: { entries: new Map(), live: new Map(), coverage: activity.coverage, trusted: activity.trusted },
  };
  const made = authorRecords(domain, author, bare).records;
  if (loaded.leaves.length > 0 || (made.tree ?? domain.trees[0]) !== tree)
    return authorRecords(domain, author, loaded).records;
  const own = new Map<string, RecordEntry<SocialData>>();
  const entries = new Map<string, Map<string, boolean>>();
  const paths = [...activity.entries.keys()];
  for (let i = 0; i < paths.length; i += slice) {
    for (const path of paths.slice(i, i + slice)) {
      const record = activity.live.get(path);
      if (record !== undefined && tree.owns(path)) own.set(path, record);
      addPostEntry(tree, author, activity, entries, path);
    }
    await between();
  }
  const records: AuthorRecords = {
    ...made,
    activity: domain.trees.length === 1 ? activity.live : own,
    deleted: { posts: deletedOf(entries), profile: made.deleted?.profile ?? false },
  };
  if (domain.trees.length > 1) {
    delete records.olderSamples;
    const samples = olderSamples(domain, tree, activity.live);
    if (samples.length > 0) records.olderSamples = samples;
  }
  postEntriesOf.set(records, entries);
  return records;
}
