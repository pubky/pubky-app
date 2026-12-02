import type { SocialPost, SocialView } from '../social.view';
import { REACHES, reachOf } from './graph';
import { compareText, foldLabel, labelsOf, limitOf, oneOf, page, skipOf } from './params';
import { KIND_NAMES } from './postStream';
import { hintsOf, userHint } from './presence';
import { InvalidQueryError } from './queries.errors';
import { type Answer, type ContentSearchJson, scoped, type UserTagSearchJson, withMore } from './queries.types';
import { postKeyOf } from './wire';

export interface PrefixSearchParams {
  prefix: string;
  skip?: number;
  limit?: number;
}

export interface UsersByTagsParams {
  tags?: readonly string[];
  user_id?: string;
  reach?: string;
  skip?: number;
  limit?: number;
}

const ID_PREFIX_MIN = 3;

/** The authors in scope with a profile: the central indexer searches only users it has a profile of. */
const profiled = (view: SocialView) => view.authors.filter((user) => view.profile(user) !== null);

/** Users whose lowercased name starts with the lowercased prefix, by name then id. */
export function usersByName(view: SocialView, params: PrefixSearchParams): Answer<string[]> {
  const query = 'search/users/by_name';
  const prefix = params.prefix.trim().toLowerCase();
  if (prefix === '') throw new InvalidQueryError(query, 'prefix', 'must not be empty');
  const skip = skipOf(query, params.skip);
  const limit = limitOf(query, params.limit, { fallback: 50, max: 200 });
  const matches = profiled(view)
    .map((user) => ({ user, name: (view.profile(user)?.name ?? '').toLowerCase() }))
    .filter(({ name }) => name.startsWith(prefix))
    .sort((a, b) => compareText(a.name, b.name) || compareText(a.user, b.user))
    .map(({ user }) => user);
  return scoped(page(matches, skip, limit), 'search.people');
}

/** Whether the text has the form of a whole public key, which names one user whatever the scope. */
export const isWholeKey = (text: string): boolean => /^[ybndrfg8ejkmcpqxot1uwisza345h769]{52}$/.test(text);

/**
 * Members with a profile whose key starts with the prefix. A whole key also finds a user outside the scope once their
 * profile is loaded, and names them to load until it is.
 */
export function usersById(view: SocialView, params: PrefixSearchParams): Answer<string[]> {
  const query = 'search/users/by_id';
  const prefix = params.prefix.trim().toLowerCase();
  if ([...prefix].length < ID_PREFIX_MIN) {
    throw new InvalidQueryError(query, 'prefix', `must be at least ${ID_PREFIX_MIN} characters`);
  }
  const skip = skipOf(query, params.skip);
  const limit = limitOf(query, params.limit, { fallback: 50, max: 200 });
  const matches = profiled(view)
    .filter((user) => user.startsWith(prefix))
    .sort(compareText);
  if (!isWholeKey(prefix) || matches.includes(prefix)) return scoped(page(matches, skip, limit), 'search.people');
  if (view.profile(prefix) !== null) return scoped(page([prefix], skip, limit), 'search.people');
  return withMore(scoped([], 'outside.on_demand'), hintsOf([userHint(view, prefix)]));
}

/** Users tagged with any of the labels, scored by their taggers summed over the labels, highest first, then by id. */
export function usersByTags(view: SocialView, params: UsersByTagsParams): Answer<UserTagSearchJson[]> {
  const query = 'search/users/by_tags';
  const labels = labelsOf(query, 'tags', params.tags);
  if (labels === null) throw new InvalidQueryError(query, 'tags', 'is required');
  if ((params.reach === undefined) !== (params.user_id === undefined)) {
    throw new InvalidQueryError(
      query,
      params.reach === undefined ? 'reach' : 'user_id',
      'needs `user_id` and `reach` together',
    );
  }
  const skip = skipOf(query, params.skip);
  const limit = limitOf(query, params.limit, { fallback: 20, max: 200 });
  const reach = params.reach === undefined ? null : oneOf(query, 'reach', REACHES, params.reach, 'wot');
  const within = reach === null || params.user_id === undefined ? null : new Set(reachOf(view, params.user_id, reach));
  const candidates = new Set<string>();
  for (const author of view.authors) {
    for (const tag of view.tagsBy(author)) if (tag.target.kind === 'user') candidates.add(tag.target.author);
  }
  const scores = [...candidates]
    .filter((user) => within === null || within.has(user))
    .map((user) => ({
      user_id: user,
      score: view
        .tagsOnUser(user)
        .filter(({ label }) => labels.includes(label))
        .reduce((sum, { taggers }) => sum + taggers.length, 0),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || compareText(a.user_id, b.user_id));
  return scoped(page(scores, skip, limit), 'search.people');
}

/** Labels on posts and users that start with the folded prefix, in lexicographic order. */
export function tagsByPrefix(view: SocialView, params: PrefixSearchParams): Answer<string[]> {
  const query = 'search/tags/by_prefix';
  const prefix = foldLabel(params.prefix);
  if (prefix === '') throw new InvalidQueryError(query, 'prefix', 'must not be empty');
  const skip = skipOf(query, params.skip);
  const limit = limitOf(query, params.limit, { fallback: 20, max: 100 });
  const labels = new Set<string>();
  for (const author of view.authors) {
    for (const tag of view.tagsBy(author)) {
      if (tag.target.kind !== 'other' && tag.label.startsWith(prefix)) labels.add(tag.label);
    }
  }
  return scoped(page([...labels].sort(compareText), skip, limit), 'search.tags');
}

export interface ContentSearchParams {
  q: string;
  /** One author's posts, loaded as a member or on demand. */
  author?: string;
  kind?: string;
  user_id?: string;
  reach?: string;
  skip?: number;
  limit?: number;
}

// The central indexer's bounds on a query
const QUERY_MIN_CHARS = 2;
const QUERY_MAX_CHARS = 30;
const QUERY_MAX_TERMS = 4;

/** Lowercased words of letters and digits, accents dropped, so "Café-Bar" reads as `cafe` and `bar`. */
export function wordsOf(text: string): string[] {
  return (
    text
      .normalize('NFKD')
      .replace(/\p{M}+/gu, '')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

// Posts keep their object while their author's records stay the same, so a post's words are split once
const wordsByPost = new WeakMap<SocialPost, readonly string[]>();

function postWords(post: SocialPost): readonly string[] {
  let words = wordsByPost.get(post);
  if (words === undefined) {
    words = [...new Set(wordsOf(`${post.data.title ?? ''} ${post.data.content}`))];
    wordsByPost.set(post, words);
  }
  return words;
}

/**
 * `GET /v1/search/posts/by_content` over the posts the view holds: those of the scope's members, or of `author`.
 * A post matches when each word of the query starts one of its words, in its text or title. Newest first, scored by
 * creation time; the central indexer ranks by relevance and matches loosely, so the two orders differ.
 */
export function postsByContent(view: SocialView, params: ContentSearchParams): Answer<ContentSearchJson[]> {
  const query = 'search/posts/by_content';
  const length = [...params.q].length;
  if (length < QUERY_MIN_CHARS || length > QUERY_MAX_CHARS) {
    throw new InvalidQueryError(query, 'q', `must be ${QUERY_MIN_CHARS} to ${QUERY_MAX_CHARS} characters`);
  }
  if (params.q.trim().split(/\s+/).length > QUERY_MAX_TERMS) {
    throw new InvalidQueryError(query, 'q', `takes at most ${QUERY_MAX_TERMS} terms`);
  }
  if ((params.reach === undefined) !== (params.user_id === undefined)) {
    throw new InvalidQueryError(
      query,
      params.reach === undefined ? 'reach' : 'user_id',
      'needs `user_id` and `reach` together',
    );
  }
  const skip = skipOf(query, params.skip, 1000);
  const limit = limitOf(query, params.limit, { fallback: 20, max: 100 });
  const kind = params.kind === undefined ? null : oneOf(query, 'kind', KIND_NAMES, params.kind, 'note');
  const terms = wordsOf(params.q);

  let authors: readonly string[] = params.author === undefined ? view.authors : [params.author];
  if (params.reach !== undefined && params.user_id !== undefined) {
    const within = new Set(reachOf(view, params.user_id, oneOf(query, 'reach', REACHES, params.reach, 'wot')));
    within.delete(params.user_id);
    authors = authors.filter((author) => within.has(author));
  }
  const matches = (post: SocialPost) => {
    if (kind !== null && post.data.kind !== kind) return false;
    const words = postWords(post);
    return terms.every((term) => words.some((word) => word.startsWith(term)));
  };
  const hits = terms.length === 0 ? [] : authors.flatMap((author) => view.postsBy(author).filter(matches));
  const sorted = hits
    .map((post) => ({ post_key: postKeyOf(post.author, post.postId), score: post.createdAtMs }))
    .sort((a, b) => b.score - a.score || compareText(a.post_key, b.post_key));
  return scoped(page(sorted, skip, limit), 'search.posts', 'searches the posts this device holds');
}
