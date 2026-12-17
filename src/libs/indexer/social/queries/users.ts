import type { UserData } from '../social.types';
import type { SocialView } from '../social.view';
import { inScope, isCrawled, REACHES, reachOf } from './graph';
import {
  compareText,
  foldLabel,
  labelsOf,
  limitOf,
  oneOf,
  page,
  skipOf,
  TIMEFRAMES,
  type TimeWindow,
  windowOf,
} from './params';
import { hintsOf, profileOrNotFound, userHint } from './presence';
import { InvalidQueryError, UnavailableQueryError } from './queries.errors';
import {
  type Answer,
  exact,
  type IngestJson,
  isoOf,
  type MoreHint,
  noteOf,
  type QueryContext,
  scoped,
  type TagDetailsJson,
  type TaggersJson,
  type UserCountsJson,
  type UserDetailsJson,
  type UserViewJson,
  withMore,
} from './queries.types';
import {
  epochOf,
  tagDetailsJson,
  tagPageOf,
  type TagPageParams,
  userCountsJson,
  userDetailsJson,
  userUri,
  userViewJson,
  viewerTagUri,
} from './wire';

export interface UserRef {
  user_id: string;
}

export interface UserTagsParams extends UserRef, TagPageParams {
  viewer_id?: string;
  /** A trust filter over the taggers; the scope is already the observer's trust, so it changes nothing. */
  depth?: number;
}

export interface UserTaggersParams extends UserRef {
  label: string;
  viewer_id?: string;
  skip?: number;
  limit?: number;
  depth?: number;
}

export interface UsersByIdsParams {
  user_ids: readonly string[];
  viewer_id?: string;
  depth?: number;
}

export interface UserStreamParams {
  source?: string;
  user_id?: string;
  viewer_id?: string;
  skip?: number;
  limit?: number;
  reach?: string;
  timeframe?: string;
  /** The central indexer draws 3 at random; the local index serves the top 3, so a page is stable. */
  preview?: boolean;
  /** The interests of a starter pack. */
  tags?: readonly string[];
}

const INDEXED_AT_NOTE = 'indexed_at estimated from homeserver event order';

/** A profile its author deleted, as the central index keeps it: empty fields under the deleted flag. */
const DELETED_PROFILE: UserData = { type: 'user', name: '', bio: null, image: null, links: [], status: null };

/** The profile, as its author wrote it, or deleted. */
export function userDetails(view: SocialView, { user_id }: UserRef): Answer<UserDetailsJson> {
  const deleted = view.profile(user_id) === null && view.profileDeleted(user_id);
  const profile = deleted ? DELETED_PROFILE : profileOrNotFound(view, 'user/details', user_id);
  const json = userDetailsJson(user_id, profile, view.profileAtMs(user_id) ?? 0, epochOf(view, user_id));
  return exact(deleted ? { ...json, deleted: true } : json, INDEXED_AT_NOTE);
}

/**
 * Follows, posts and tags given are the user's own, as far as their history is loaded; followers, friends and
 * tags received are what the scope saw.
 */
export function userCounts(view: SocialView, { user_id }: UserRef): Answer<UserCountsJson> {
  if (!isCrawled(view, user_id))
    throw new UnavailableQueryError('user/counts', 'outside.graph', `${user_id} is not loaded`);
  const activity = view.historyOf(user_id);
  const graph = view.historyOf(user_id, 'graph');
  const note = noteOf(
    activity.complete
      ? null
      : `posts, replies and tags given count activity since ${isoOf(activity.sinceMs)}, estimated`,
    graph.complete ? null : `following counts follows since ${isoOf(graph.sinceMs)}, estimated`,
  );
  const more: MoreHint[] = activity.complete ? [] : [{ kind: 'backfill', author: user_id }];
  return withMore(scoped(userCountsJson(view, user_id), 'counts', note), more);
}

export function userTags(view: SocialView, params: UserTagsParams): Answer<TagDetailsJson[]> {
  const { user_id, viewer_id } = params;
  return scoped(
    tagDetailsJson(view.tagsOnUser(user_id), userUri(user_id), viewer_id, tagPageOf('user/tags', params)),
    'counts',
  );
}

export function userTaggers(view: SocialView, params: UserTaggersParams): Answer<TaggersJson> {
  const query = 'user/taggers';
  const { user_id, viewer_id } = params;
  const label = foldLabel(params.label);
  if (label === '') throw new InvalidQueryError(query, 'label', 'must not be empty');
  const skip = skipOf(query, params.skip);
  const limit = limitOf(query, params.limit, { fallback: 40, max: 100 });
  const taggers = view.tagsOnUser(user_id).find((group) => group.label === label)?.taggers ?? [];
  return scoped(
    { users: taggers.slice(skip, skip + limit), tag_uri: viewerTagUri(viewer_id, taggers, userUri(user_id), label) },
    'counts',
  );
}

/** The listed users with a profile in the view, in the order asked; those that may only be unloaded are in `more`. */
export function usersByIds(view: SocialView, { user_ids, viewer_id }: UsersByIdsParams): Answer<UserViewJson[]> {
  if (user_ids.length > 100) throw new InvalidQueryError('stream/users/by_ids', 'user_ids', 'takes at most 100 ids');
  const users = user_ids.flatMap((user) => userViewJson(view, user, viewer_id) ?? []);
  const more = hintsOf(user_ids.filter((user) => view.profile(user) === null).map((user) => userHint(view, user)));
  return withMore(
    scoped(users, 'outside.on_demand', `users without a profile in the scope are left out; ${INDEXED_AT_NOTE}`),
    more,
  );
}

const USER_STREAM_SOURCES = [
  'followers',
  'following',
  'friends',
  'influencers',
  'recommended',
  'most_followed',
  'starter_pack',
  'post_replies',
] as const;

/** The members with a profile, most followers in the scope first, then by id. */
function byFollowers(view: SocialView, users: Iterable<string>): string[] {
  return [...new Set(users)]
    .filter((user) => inScope(view, user) && view.profile(user) !== null)
    .sort((a, b) => view.followers(b).length - view.followers(a).length || compareText(a, b));
}

/** What a member's influence is scored from, times ascending; the follow times only once a window needs them. */
interface Activity {
  /** Tags given on anything but a target of no known kind. */
  tags: number;
  postTagMs: number[];
  postMs: number[];
  followedMs: number[] | null;
}

/** Per view, which never changes once built: a ranking per call scored every member again. */
const activities = new WeakMap<SocialView, Map<string, Activity>>();

const ascending = (times: Iterable<number | null>): number[] =>
  [...times].filter((ms): ms is number => ms !== null).sort((a, b) => a - b);

/** The index of the first time at `ms` or later. */
function firstFrom(times: readonly number[], ms: number): number {
  let low = 0;
  let high = times.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (times[mid] < ms) low = mid + 1;
    else high = mid;
  }
  return low;
}

const countIn = (times: readonly number[], { from, to }: TimeWindow): number =>
  firstFrom(times, to) - firstFrom(times, from);

function activityOf(view: SocialView, user: string): Activity {
  let known = activities.get(view);
  if (known === undefined) activities.set(view, (known = new Map()));
  let activity = known.get(user);
  if (activity === undefined) {
    const given = view.tagsBy(user);
    activity = {
      tags: given.filter(({ target }) => target.kind !== 'other').length,
      postTagMs: ascending(given.filter(({ target }) => target.kind === 'post').map(({ atMs }) => atMs)),
      postMs: ascending(view.postsBy(user).map(({ createdAtMs }) => createdAtMs)),
      followedMs: null,
    };
    known.set(user, activity);
  }
  return activity;
}

/**
 * Members with a profile by `(tags given + posts) * sqrt(followers)`, highest first, then by id, as the central
 * indexer scores influence. Inside a window only tags on posts count and, without a reach, only follows made in it.
 */
function byInfluence(view: SocialView, users: Iterable<string>, frame: TimeWindow | null, reached: boolean): string[] {
  const scoreOf = (user: string): number => {
    const activity = activityOf(view, user);
    const given =
      frame === null
        ? activity.tags + activity.postMs.length
        : countIn(activity.postTagMs, frame) + countIn(activity.postMs, frame);
    if (given === 0) return 0;
    if (frame === null || reached) return given * Math.sqrt(view.followers(user).length);
    activity.followedMs ??= ascending(view.followers(user).map((follower) => view.followedAtMs(follower, user)));
    return given * Math.sqrt(countIn(activity.followedMs, frame));
  };
  return [...new Set(users)]
    .filter((user) => inScope(view, user) && view.profile(user) !== null)
    .map((user) => ({ user, score: scoreOf(user) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || compareText(a.user, b.user))
    .map(({ user }) => user);
}

/**
 * People to follow for interests, as the central indexer builds a starter pack: per label, the members tagged with it
 * or whose posts are, by distinct taggers in the scope, then by id; the lists interleaved in the labels' order. Only
 * members who posted, never the user nor whom they follow. The central indexer weighs taggers by trust; here each
 * counts one.
 */
function starterPackFor(view: SocialView, labels: readonly string[], user: string | undefined): string[] {
  const followed = new Set(user === undefined ? [] : view.following(user));
  const ranked = labels.map((label) => {
    const taggers = new Map<string, Set<string>>();
    for (const tagger of view.authors) {
      for (const { target, label: given } of view.tagsBy(tagger)) {
        if (given !== label || target.kind === 'other') continue;
        const candidate = target.author;
        if (target.kind === 'post' && view.post(candidate, target.postId) === null) continue;
        let set = taggers.get(candidate);
        if (set === undefined) taggers.set(candidate, (set = new Set()));
        set.add(tagger);
      }
    }
    return [...taggers]
      .filter(
        ([candidate]) =>
          candidate !== user &&
          !followed.has(candidate) &&
          inScope(view, candidate) &&
          view.profile(candidate) !== null &&
          view.postsBy(candidate).length > 0,
      )
      .sort(([a, x], [b, y]) => y.size - x.size || compareText(a, b))
      .map(([candidate]) => candidate);
  });
  const picked = new Set<string>();
  for (let rank = 0; ranked.some((list) => rank < list.length); rank += 1) {
    for (const list of ranked) if (rank < list.length) picked.add(list[rank]);
  }
  return [...picked];
}

/** Members with a profile whom the user's followees follow and the user does not, most such followees first, then by id. */
function recommendedFor(view: SocialView, user: string): string[] {
  const followed = new Set(view.following(user));
  const votes = new Map<string, number>();
  for (const followee of followed) {
    for (const candidate of view.following(followee)) {
      if (candidate === user || followed.has(candidate)) continue;
      votes.set(candidate, (votes.get(candidate) ?? 0) + 1);
    }
  }
  return [...votes]
    .filter(([candidate]) => inScope(view, candidate) && view.profile(candidate) !== null)
    .sort(([a, x], [b, y]) => y - x || compareText(a, b))
    .map(([candidate]) => candidate);
}

/**
 * `GET /v1/stream/users/ids`. Rankings run over the scope's members with a profile: `most_followed` by followers
 * in the scope, `influencers` by activity in the timeframe and followers, `recommended` by how many of the user's
 * followees follow the candidate.
 */
export function userStreamIds(view: SocialView, context: QueryContext, params: UserStreamParams): Answer<string[]> {
  const query = 'stream/users/ids';
  if (params.source === undefined) throw new InvalidQueryError(query, 'source', 'is required');
  const source = oneOf(query, 'source', USER_STREAM_SOURCES, params.source, 'followers');
  const skip = skipOf(query, params.skip);
  const limit = limitOf(query, params.limit, { fallback: 5, max: 20 });
  const pageOf = (users: readonly string[]) => (params.preview === true ? users.slice(0, 3) : page(users, skip, limit));
  const userOf = (): string => {
    if (params.user_id === undefined) throw new InvalidQueryError(query, 'user_id', `source=${source} requires it`);
    return params.user_id;
  };
  const anchored = (): string => {
    const user = userOf();
    if (!isCrawled(view, user))
      throw new UnavailableQueryError(query, 'outside.graph', `source=${source} for a user not loaded`);
    return user;
  };

  switch (source) {
    case 'following':
      return exact(pageOf(view.following(anchored())));
    case 'followers':
      return scoped(pageOf(followersOldestFirst(view, userOf())), 'followers');
    case 'friends':
      return scoped(pageOf(view.friends(anchored())), 'friends');
    case 'most_followed':
      return scoped(pageOf(byFollowers(view, view.authors)), 'rankings');
    case 'influencers': {
      const frame = windowOf(oneOf(query, 'timeframe', TIMEFRAMES, params.timeframe, 'all_time'), context.now());
      const reach = params.reach === undefined ? null : oneOf(query, 'reach', REACHES, params.reach, 'wot');
      const within = reach === null || params.user_id === undefined ? null : reachOf(view, params.user_id, reach);
      return scoped(
        pageOf(byInfluence(view, within ?? view.authors, frame, within !== null)),
        'rankings',
        noteOf('ranked inside the scope', frame === null ? null : 'tag and follow times estimated'),
      );
    }
    case 'recommended':
      return scoped(pageOf(recommendedFor(view, anchored())), 'rankings');
    case 'starter_pack': {
      const labels = labelsOf(query, 'tags', params.tags);
      if (labels === null) throw new InvalidQueryError(query, 'tags', `source=${source} requires it`);
      return scoped(pageOf(starterPackFor(view, labels, params.user_id)), 'suggestions', 'ranked inside the scope');
    }
    case 'post_replies':
      throw new UnavailableQueryError(query, 'unserved', `source=${source} needs a global index`);
  }
}

/** The members who follow `user`, oldest follow first by its estimated time, as the central index lists them. */
function followersOldestFirst(view: SocialView, user: string): string[] {
  const at = new Map(view.followers(user).map((follower) => [follower, view.followedAtMs(follower, user) ?? 0]));
  return [...at.keys()].sort((a, b) => (at.get(a) ?? 0) - (at.get(b) ?? 0) || compareText(a, b));
}

/** Nothing to ingest locally; says whether the scope crawls the user. */
export function ingest(view: SocialView, { user_id }: UserRef): Answer<IngestJson> {
  return exact({ in_scope: inScope(view, user_id) });
}
