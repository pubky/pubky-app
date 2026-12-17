import { postKinds } from 'pubky-social-specs';
import { DEFAULT_CRAWLER_OPTIONS } from '../../crawler.types';
import type { CapabilityId } from '../capabilities';
import type { SocialPost, SocialView } from '../social.view';
import { isCrawled, webOfTrust } from './graph';
import { latestStart, partlyLoaded, scopeMergeNote } from './loaded';
import { compareText, firstSorted, labelsOf, limitOf, oneOf, page, skipOf } from './params';
import { postOrNotFound } from './presence';
import { InvalidQueryError, UnavailableQueryError } from './queries.errors';
import { type Answer, exact, isoOf, type MoreHint, type PostKeyStreamJson, scoped, withMore } from './queries.types';
import { postKeyOf } from './wire';

const QUERY = 'stream/posts/keys';

const POST_STREAM_SOURCES = [
  'all',
  'following',
  'followers',
  'friends',
  'author',
  'author_replies',
  'post_replies',
  'post_collections',
  'collection',
  'wot',
  'wot_domain',
] as const;
type PostStreamSource = (typeof POST_STREAM_SOURCES)[number];

/** The feature each source serves, which its scoped answers and its refusals name. */
const SOURCE_CAPABILITY: Record<PostStreamSource, CapabilityId> = {
  all: 'feed.all',
  following: 'feed.following',
  followers: 'followers',
  friends: 'feed.friends',
  author: 'counts',
  author_replies: 'counts',
  post_replies: 'replies',
  post_collections: 'collections',
  wot: 'feed.wot',
  wot_domain: 'feed.tagged_as',
  collection: 'collections',
};

const SORTINGS = ['timeline', 'total_engagement'] as const;
const ORDERS = ['descending', 'ascending'] as const;
/** The `/v1` kind names; `unknown` names posts of a kind the writer's version did not know. */
export const KIND_NAMES: readonly string[] = [...postKinds, 'unknown'];

/** The query of `GET /v1/stream/posts/keys`, as the app writes it. */
export interface PostStreamParams {
  source?: string;
  observer_id?: string;
  author_id?: string;
  post_id?: string;
  /** Changes no key: it only personalizes hydrated posts. */
  viewer_id?: string;
  sorting?: string;
  order?: string;
  tags?: readonly string[];
  kind?: string;
  exclude_kinds?: readonly string[];
  locked?: boolean;
  depth?: number;
  domain_tags?: readonly string[];
  /** The highest score served, inclusive. */
  start?: number;
  /** The lowest score served, inclusive. */
  end?: number;
  skip?: number;
  limit?: number;
}

/** The rejections the central indexer makes before it reads anything, in its order. */
function validateCompat(source: PostStreamSource, params: PostStreamParams): void {
  const invalid = (name: string, reason: string) => new InvalidQueryError(QUERY, name, reason);
  if (params.kind !== undefined && params.exclude_kinds !== undefined) {
    throw invalid('exclude_kinds', '`kind` and `exclude_kinds` are mutually exclusive');
  }
  if (params.locked === true && (params.kind !== undefined || params.exclude_kinds !== undefined)) {
    throw invalid('locked', 'cannot be combined with `kind` or `exclude_kinds`');
  }
  if (source === 'post_replies' || source === 'author_replies' || source === 'post_collections') {
    const filter = params.kind !== undefined ? 'kind' : params.exclude_kinds !== undefined ? 'exclude_kinds' : 'locked';
    if (filter !== 'locked' || params.locked === true) throw invalid(filter, `not supported with source=${source}`);
  }
  if (source !== 'collection') return;
  const incompatible: [string, boolean][] = [
    ['tags', params.tags !== undefined],
    ['kind', params.kind !== undefined],
    ['exclude_kinds', params.exclude_kinds !== undefined],
    ['locked', params.locked === true],
    ['sorting', params.sorting !== undefined],
    ['order', params.order !== undefined],
    ['start', params.start !== undefined],
    ['end', params.end !== undefined],
  ];
  const found = incompatible.find(([, present]) => present);
  if (found !== undefined) throw invalid(found[0], 'not supported with source=collection');
}

function required(value: string | undefined, name: string, source: string): string {
  if (value === undefined) throw new InvalidQueryError(QUERY, name, `source=${source} requires it`);
  return value;
}

function requireCrawled(view: SocialView, user: string, source: PostStreamSource): void {
  if (!isCrawled(view, user)) {
    throw new UnavailableQueryError(QUERY, SOURCE_CAPABILITY[source], `source=${source} for a user not loaded`);
  }
}

const isRoot = (post: SocialPost) => post.data.parent === null;

interface Candidates {
  posts: SocialPost[];
  exact: boolean;
  /** The authors whose own history the stream is complete with, when it can be. */
  streamed: readonly string[];
}

/** Everyone's root posts by these authors, the observer left out. */
function rootPostsBy(view: SocialView, authors: Iterable<string>, observer?: string): SocialPost[] {
  return [...new Set(authors)].filter((author) => author !== observer).flatMap((author) => view.rootPostsBy(author));
}

/** What the source streams before filters and paging; every source but the reply ones streams root posts only. */
function candidatesOf(
  view: SocialView,
  source: Exclude<PostStreamSource, 'collection'>,
  params: PostStreamParams,
  hops: number,
): Candidates {
  switch (source) {
    case 'all':
      return { posts: rootPostsBy(view, view.authors), exact: false, streamed: [] };
    case 'following': {
      const observer = required(params.observer_id, 'observer_id', source);
      requireCrawled(view, observer, source);
      const followees = view.following(observer);
      return {
        posts: rootPostsBy(view, followees, observer),
        exact: followees.every((followee) => isCrawled(view, followee)),
        streamed: followees.filter((followee) => followee !== observer && isCrawled(view, followee)),
      };
    }
    case 'followers': {
      const observer = required(params.observer_id, 'observer_id', source);
      return { posts: rootPostsBy(view, view.followers(observer), observer), exact: false, streamed: [] };
    }
    case 'friends': {
      const observer = required(params.observer_id, 'observer_id', source);
      requireCrawled(view, observer, source);
      return { posts: rootPostsBy(view, view.friends(observer), observer), exact: false, streamed: [] };
    }
    case 'author': {
      const author = required(params.author_id, 'author_id', source);
      return { posts: [...view.rootPostsBy(author)], exact: true, streamed: [author] };
    }
    case 'author_replies': {
      const author = required(params.author_id, 'author_id', source);
      return { posts: [...view.repliesBy(author)], exact: true, streamed: [author] };
    }
    case 'post_replies': {
      const postId = required(params.post_id, 'post_id', source);
      const author = required(params.author_id, 'author_id', source);
      return { posts: [...view.repliesTo(author, postId)], exact: false, streamed: [] };
    }
    case 'post_collections': {
      const author = required(params.author_id, 'author_id', source);
      const postId = required(params.post_id, 'post_id', source);
      return { posts: view.collectionsContaining(author, postId).filter(isRoot), exact: false, streamed: [] };
    }
    case 'wot': {
      const observer = required(params.observer_id, 'observer_id', source);
      const depth = params.depth ?? 2;
      if (!Number.isInteger(depth) || depth < 1 || depth > 3) {
        throw new InvalidQueryError(QUERY, 'depth', 'must be 1 to 3');
      }
      // Only the crawled hops are read whole: a deeper reach would stream a part as if it were all of it.
      if (depth > hops)
        throw new UnavailableQueryError(
          QUERY,
          'feed.wot',
          `source=wot at depth ${depth} reaches past the crawled hops`,
        );
      requireCrawled(view, observer, source);
      return { posts: rootPostsBy(view, webOfTrust(view, observer, depth), observer), exact: false, streamed: [] };
    }
    case 'wot_domain': {
      const observer = required(params.observer_id, 'observer_id', source);
      const labels = labelsOf(QUERY, 'domain_tags', params.domain_tags);
      if (labels === null) throw new InvalidQueryError(QUERY, 'domain_tags', `source=${source} requires it`);
      const depth = params.depth ?? 2;
      if (!Number.isInteger(depth) || depth < 0 || depth > 3) {
        throw new InvalidQueryError(QUERY, 'depth', 'must be 0 to 3');
      }
      if (depth > hops) {
        throw new UnavailableQueryError(
          QUERY,
          'feed.tagged_as',
          `source=wot_domain at depth ${depth} reaches past the crawled hops`,
        );
      }
      requireCrawled(view, observer, source);
      // Every tagger within the hops is read, so who they tagged is known; the posts are those the view holds.
      const taggers = depth === 0 ? [observer] : webOfTrust(view, observer, depth);
      const tagged = new Set<string>();
      for (const tagger of taggers) {
        for (const tag of view.tagsBy(tagger)) {
          if (tag.target.kind === 'user' && labels.includes(tag.label)) tagged.add(tag.target.author);
        }
      }
      return { posts: rootPostsBy(view, tagged), exact: false, streamed: [] };
    }
  }
}

/**
 * How many posts a feed of the observer streams before filters and paging, `null` when the view cannot answer it,
 * as for an observer it has not loaded.
 */
export function feedSize(
  view: SocialView,
  source: 'all' | 'following' | 'friends' | 'wot',
  observer: string,
  hops = DEFAULT_CRAWLER_OPTIONS.hops,
): number | null {
  try {
    return candidatesOf(view, source, { observer_id: observer }, hops).posts.length;
  } catch (error) {
    if (error instanceof UnavailableQueryError) return null;
    throw error;
  }
}

/** The keys of a collection in its curator's order: the one stream with no score. */
function collectionKeys(
  view: SocialView,
  params: PostStreamParams,
  skip: number,
  limit: number,
): Answer<PostKeyStreamJson> {
  const author = required(params.author_id, 'author_id', 'collection');
  const postId = required(params.post_id, 'post_id', 'collection');
  const collection = postOrNotFound(view, QUERY, author, postId);
  const keys: string[] =
    collection.data.kind !== 'collection'
      ? []
      : (collection.data.items ?? []).flatMap(({ target }) =>
          target.kind === 'post' ? [postKeyOf(target.author, target.postId)] : [],
        );
  return exact({ post_keys: page(keys, skip, limit), last_post_score: null });
}

/**
 * The page of post keys a source streams. Scores are a post's creation time in milliseconds for `timeline`, its
 * replies, reposts and tags summed for `total_engagement`. `start` and `end` bound the score inclusively, `start`
 * from above and `end` from below whatever the order; equal scores order by key, as one sorted set does.
 * A stream of authors is exact only over their whole histories. Sorted by time, a page never skips a post the index
 * will load on its own, and never waits for one it will not: it holds no post older than the latest start of the
 * loaded histories a sync still extends, since below it a post not loaded yet could belong between, so the page comes
 * back short instead of skipping it. An author whose history a sync will not extend, at a window cap or on a failing
 * homeserver (`History.held`), bounds nothing: the coverage names them partial. `more` asks for an author's backfill
 * when an older post of theirs could join the page or the page after it: one of them is short, or would continue past
 * what is loaded for them. Looking one page ahead lets a reader load that history while this page is read, rather than
 * wait for it on the next. For an author whose own records are not loaded it asks for the user.
 */
export function postStreamKeys(
  view: SocialView,
  params: PostStreamParams,
  hops = DEFAULT_CRAWLER_OPTIONS.hops,
): Answer<PostKeyStreamJson> {
  const source = oneOf(QUERY, 'source', POST_STREAM_SOURCES, params.source, 'all');
  validateCompat(source, params);
  const skip = skipOf(QUERY, params.skip);
  const limit = limitOf(QUERY, params.limit, { fallback: 10, max: 50 });
  if (source === 'collection') return collectionKeys(view, params, skip, limit);

  const sorting = oneOf(QUERY, 'sorting', SORTINGS, params.sorting, 'timeline');
  const order = oneOf(QUERY, 'order', ORDERS, params.order, 'descending');
  const tags = labelsOf(QUERY, 'tags', params.tags);
  const kind = params.kind === undefined ? null : oneOf(QUERY, 'kind', KIND_NAMES, params.kind, 'note');
  const excluded = new Set(
    (params.exclude_kinds ?? []).map((name) => oneOf(QUERY, 'exclude_kinds', KIND_NAMES, name, 'note')),
  );
  if (params.exclude_kinds !== undefined && excluded.size === 0) {
    throw new InvalidQueryError(QUERY, 'exclude_kinds', 'takes at least one kind');
  }

  if (source === 'author' || source === 'author_replies') {
    const author = required(params.author_id, 'author_id', source);
    // A post loaded alone says nothing of the rest of its author's stream.
    if (!isCrawled(view, author)) {
      return withMore(
        scoped({ post_keys: [], last_post_score: null }, 'outside.on_demand', `the posts of ${author} are not loaded`),
        [{ kind: 'user', user: author }],
      );
    }
  }
  const candidates = candidatesOf(view, source, params, hops);
  const tagged = (post: SocialPost) =>
    tags === null || view.tagsOnPost(post.author, post.postId).some(({ label }) => tags.includes(label));
  const ofKind = (post: SocialPost) =>
    (kind === null || post.data.kind === kind) &&
    !excluded.has(post.data.kind) &&
    (params.locked !== true || post.data.lock !== null);
  const scoreOf = (post: SocialPost) => {
    if (sorting === 'timeline') return post.createdAtMs;
    const counts = view.postCounts(post.author, post.postId);
    return counts.tags + counts.replies + counts.reposts;
  };
  const sign = order === 'descending' ? -1 : 1;
  const partial = partlyLoaded(view, candidates.streamed);
  // A post older than where an author's loaded history starts may sit between older posts of theirs not loaded yet,
  // so a time-sorted page stops above the latest such start of the histories a sync still extends: it comes back
  // short, asking for those authors' history. Waiting on one no sync extends would keep the page short for good.
  const boundMs = sorting !== 'timeline' ? null : latestStart(partial.filter(({ held }) => !held));
  // Oldest first, a page starts at its lowest score: only one starting above the bound skips nothing.
  const above = (score: number) =>
    boundMs === null || (order === 'descending' ? score > boundMs : (params.end ?? Number.NEGATIVE_INFINITY) > boundMs);
  const kept: Array<{ post: SocialPost; score: number }> = [];
  for (const post of candidates.posts) {
    if (!tagged(post) || !ofKind(post)) continue;
    const score = scoreOf(post);
    if (params.start !== undefined && score > params.start) continue;
    if (params.end !== undefined && score < params.end) continue;
    if (above(score)) kept.push({ post, score });
  }
  const keyOf = ({ post }: { post: SocialPost }) => postKeyOf(post.author, post.postId);
  // This page and the next are all a read looks at.
  const scored = firstSorted(
    kept,
    skip + 2 * limit,
    (a, b) => sign * (a.score - b.score || compareText(keyOf(a), keyOf(b))),
  ).map((item) => ({ key: keyOf(item), score: item.score }));
  const selected = page(scored, skip, limit);
  const last = selected[selected.length - 1];
  const data = {
    post_keys: selected.map(({ key }) => key),
    last_post_score: last === undefined ? null : Math.round(last.score),
  };

  if (partial.length === 0) {
    if (candidates.exact && sorting === 'timeline' && tags === null) return exact(data);
    // A source over the scope's authors, rather than named ones, says how far its time order is complete.
    const merged = sorting === 'timeline' && candidates.streamed.length === 0 ? scopeMergeNote(view) : null;
    return scoped(data, SOURCE_CAPABILITY[source], merged ?? undefined);
  }
  // The oldest creation time a post may have and still land in this page or the next: two full newest-first pages end
  // at their last post, which lies above every loaded start, anything shorter at `end`. Engagement scores say nothing
  // of age, so any older post may land there.
  const ahead = page(scored, skip, 2 * limit);
  const aheadLast = ahead[ahead.length - 1];
  const floorMs =
    sorting !== 'timeline'
      ? null
      : order === 'descending' && ahead.length === 2 * limit && aheadLast !== undefined
        ? aheadLast.score
        : (params.end ?? Number.NEGATIVE_INFINITY);
  const reached = ({ sinceMs }: { sinceMs: number | null }) =>
    floorMs === null || sinceMs === null || floorMs < sinceMs;
  const more = partial.filter(reached).map(({ author }): MoreHint => ({ kind: 'backfill', author }));
  const loaded = partial
    .map(({ author, sinceMs, held }) => `${author} since ${isoOf(sinceMs)}${held ? ', not loading further' : ''}`)
    .join(', ');
  const served = boundMs === null ? '' : `; served only above ${isoOf(boundMs)}`;
  return withMore(scoped(data, 'feed.older', `activity loaded only partly, estimated: ${loaded}${served}`), more);
}
