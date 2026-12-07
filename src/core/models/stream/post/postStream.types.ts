import { getMaxStreamTags } from '@/libs/runtime-config/runtime-config';
import { toContentSearchKey } from '@/libs/search/contentSearch';
import type { Pubky } from '@/models/models.types';
import { StreamSorting } from '@/services/nexus/nexus.types';
import { isNexusSearchReach, type NexusSearchReach } from '@/services/nexus/search/search.types';
import { POST_STREAM_TAG_DELIMITER } from '@/services/nexus/stream/posts/postStream.constants';
import { StreamKind, StreamSource } from '@/services/nexus/stream/posts/postStream.types';

// Post Stream ID Pattern: sorting:source:kind
// - SORTING: timeline (recent), total_engagement (popularity)
// - SOURCE: all, following, friends, me, bookmarks, post_replies, author, author_replies
// - KIND: all, short (posts), long (articles), image, video, link, file, collection, locked (posts with a lock, any kind)
//
// Dynamic Post Reply Stream ID Pattern: postReplies:compositePostId
// - compositePostId format: author:postId (e.g., "did:key:abc123:post456")
// - Example: "postReplies:did:key:abc123:post456"
//
// Full-text Content Search Stream ID Pattern: content_search:q~<encodedQuery>:kind[:<authorPubky>|:reach:<reach>]
// - The query is lowercased: "Bitcoin Wallets" and "bitcoin wallets" share one stream
// - Example: "content_search:q~bitcoin%20wallets:all:reach:wot" (see buildContentSearchStreamId)

// Note: In some cases that we reference PostStreamTypes enum, we need to cast to PostStreamId to avoid type errors.
// TypeScript's generic inference narrows PostStreamTypes enum to the enum type instead of widening to PostStreamId union.
export enum PostStreamTypes {
  // ============================================
  // TIMELINE (Recent) - ALL Sources
  // ============================================
  TIMELINE_ALL_ALL = 'timeline:all:all',
  TIMELINE_ALL_SHORT = 'timeline:all:short',
  TIMELINE_ALL_LONG = 'timeline:all:long',
  TIMELINE_ALL_IMAGE = 'timeline:all:image',
  TIMELINE_ALL_VIDEO = 'timeline:all:video',
  TIMELINE_ALL_LINK = 'timeline:all:link',
  TIMELINE_ALL_FILE = 'timeline:all:file',
  TIMELINE_ALL_COLLECTION = 'timeline:all:collection',
  TIMELINE_ALL_LOCKED = 'timeline:all:locked',

  // ============================================
  // TIMELINE (Recent) - FOLLOWING Source
  // ============================================
  TIMELINE_FOLLOWING_ALL = 'timeline:following:all',
  TIMELINE_FOLLOWING_SHORT = 'timeline:following:short',
  TIMELINE_FOLLOWING_LONG = 'timeline:following:long',
  TIMELINE_FOLLOWING_IMAGE = 'timeline:following:image',
  TIMELINE_FOLLOWING_VIDEO = 'timeline:following:video',
  TIMELINE_FOLLOWING_LINK = 'timeline:following:link',
  TIMELINE_FOLLOWING_FILE = 'timeline:following:file',
  TIMELINE_FOLLOWING_COLLECTION = 'timeline:following:collection',
  TIMELINE_FOLLOWING_LOCKED = 'timeline:following:locked',

  // ============================================
  // TIMELINE (Recent) - FRIENDS Source
  // ============================================
  TIMELINE_FRIENDS_ALL = 'timeline:friends:all',
  TIMELINE_FRIENDS_SHORT = 'timeline:friends:short',
  TIMELINE_FRIENDS_LONG = 'timeline:friends:long',
  TIMELINE_FRIENDS_IMAGE = 'timeline:friends:image',
  TIMELINE_FRIENDS_VIDEO = 'timeline:friends:video',
  TIMELINE_FRIENDS_LINK = 'timeline:friends:link',
  TIMELINE_FRIENDS_FILE = 'timeline:friends:file',
  TIMELINE_FRIENDS_COLLECTION = 'timeline:friends:collection',
  TIMELINE_FRIENDS_LOCKED = 'timeline:friends:locked',

  // ============================================
  // TIMELINE (Recent) - BOOKMARKS Source
  // ============================================
  // One local stream holds every bookmark, collections included, newest bookmark
  // first: it backs the bookmarks feed (which drops collections on read) and the
  // FollowedCollections hydration. Bookmarks are private, so Nexus has no copy of
  // it (ADR-0028).
  TIMELINE_BOOKMARKS_ALL = 'timeline:bookmarks:all',

  // ============================================
  // POPULARITY (Total Engagement) - ALL Sources
  // ============================================
  POPULARITY_ALL_ALL = 'total_engagement:all:all',
  POPULARITY_ALL_SHORT = 'total_engagement:all:short',
  POPULARITY_ALL_LONG = 'total_engagement:all:long',
  POPULARITY_ALL_IMAGE = 'total_engagement:all:image',
  POPULARITY_ALL_VIDEO = 'total_engagement:all:video',
  POPULARITY_ALL_LINK = 'total_engagement:all:link',
  POPULARITY_ALL_FILE = 'total_engagement:all:file',
  POPULARITY_ALL_COLLECTION = 'total_engagement:all:collection',
  POPULARITY_ALL_LOCKED = 'total_engagement:all:locked',

  // ============================================
  // POPULARITY (Total Engagement) - FOLLOWING Source
  // ============================================
  POPULARITY_FOLLOWING_ALL = 'total_engagement:following:all',
  POPULARITY_FOLLOWING_SHORT = 'total_engagement:following:short',
  POPULARITY_FOLLOWING_LONG = 'total_engagement:following:long',
  POPULARITY_FOLLOWING_IMAGE = 'total_engagement:following:image',
  POPULARITY_FOLLOWING_VIDEO = 'total_engagement:following:video',
  POPULARITY_FOLLOWING_LINK = 'total_engagement:following:link',
  POPULARITY_FOLLOWING_FILE = 'total_engagement:following:file',
  POPULARITY_FOLLOWING_COLLECTION = 'total_engagement:following:collection',
  POPULARITY_FOLLOWING_LOCKED = 'total_engagement:following:locked',

  // ============================================
  // POPULARITY (Total Engagement) - FRIENDS Source
  // ============================================
  POPULARITY_FRIENDS_ALL = 'total_engagement:friends:all',
  POPULARITY_FRIENDS_SHORT = 'total_engagement:friends:short',
  POPULARITY_FRIENDS_LONG = 'total_engagement:friends:long',
  POPULARITY_FRIENDS_IMAGE = 'total_engagement:friends:image',
  POPULARITY_FRIENDS_VIDEO = 'total_engagement:friends:video',
  POPULARITY_FRIENDS_LINK = 'total_engagement:friends:link',
  POPULARITY_FRIENDS_FILE = 'total_engagement:friends:file',
  POPULARITY_FRIENDS_COLLECTION = 'total_engagement:friends:collection',
  POPULARITY_FRIENDS_LOCKED = 'total_engagement:friends:locked',
}

export type ReplyStreamCompositeId = `${StreamSource.REPLIES}:${string}`;
export type AuthorStreamCompositeId = `${StreamSource.AUTHOR}:${string}`;
export type AuthorRepliesStreamCompositeId = `${StreamSource.AUTHOR_REPLIES}:${string}`;
export type PostStreamKindSegment = 'all' | 'locked' | StreamKind;
export type WotDomainDepth = 0 | 1 | 2;
export type StreamDependencyScope = 'follow_graph' | 'friends' | 'profile_tag';
export type WotStreamId =
  | `${StreamSorting}:${StreamSource.WOT}:${PostStreamKindSegment}`
  | `${StreamSorting}:${StreamSource.WOT}:${PostStreamKindSegment}:${string}`;
export type WotDomainStreamCompositeId =
  | `${StreamSorting}:${StreamSource.WOT_DOMAIN}:${WotDomainDepth}:${PostStreamKindSegment}:${string}`
  | `${StreamSorting}:${StreamSource.WOT_DOMAIN}:${WotDomainDepth}:${PostStreamKindSegment}:${string}:${string}`;
export type SortedAuthorStreamCompositeId =
  | `${StreamSorting}:${StreamSource.AUTHOR}:${string}:${PostStreamKindSegment}`
  | `${StreamSorting}:${StreamSource.AUTHOR}:${string}:${PostStreamKindSegment}:${string}`;

// Collections feature (see `.plans/2026/may/collections-feature-foundation.md`).
//
// Stream id shapes:
// - Author's own collections (kind=collection filter on author endpoint):
//     `<authorPubky>:author:collection`
// - Followed collections (the viewer's bookmarked collections): no stream of their own; the
//   section walks the local bookmarks stream `timeline:bookmarks:all` (ADR-0028).
// - Discover collections (popularity, all sources, kind=collection):
//     `total_engagement:all:collection`
// - Single-collection items (posts inside one collection):
//     `collection:<authorPubky>:<postId>` (source-first composite, mirrors REPLIES).
// - Collections containing one post (the save picker's "Also in collections" list):
//     `post_collections:<authorPubky>:<postId>` (source-first composite, skip-paginated,
//     served from Nexus's COLLECTED edges — pubky-nexus#1067).
export type AuthorCollectionsStreamId = `${string}:${StreamSource.AUTHOR}:${StreamKind.COLLECTION}`;
export type DiscoverCollectionsStreamId = `${StreamSorting.ENGAGEMENT}:${StreamSource.ALL}:${StreamKind.COLLECTION}`;
export type CollectionItemsStreamCompositeId = `${StreamSource.COLLECTION}:${string}:${string}`;
export type PostCollectionsStreamCompositeId = `${StreamSource.POST_COLLECTIONS}:${string}:${string}`;
export const CONTENT_SEARCH_STREAM_PREFIX = 'content_search' as const;
// The marker plus encodeURIComponent (which escapes ':') guarantees the query segment can never
// satisfy any legacy segment-based classifier (reserved words like 'bookmarks'/'author'/'wot').
const CONTENT_SEARCH_QUERY_MARKER = 'q~' as const;
const CONTENT_SEARCH_REACH_MARKER = 'reach' as const;
/** Nexus text search has no lock filter (#3046), so a content-search stream never carries `locked`. */
export type ContentSearchKindSegment = Exclude<PostStreamKindSegment, 'locked'>;
// Optional scope suffix: `:<authorPubky>` for profile "Filter posts", or
// `:reach:<following|friends|wot>` for Search. Pubkys contain no ':'.
export type ContentSearchStreamId =
  `${typeof CONTENT_SEARCH_STREAM_PREFIX}:${typeof CONTENT_SEARCH_QUERY_MARKER}${string}:${ContentSearchKindSegment}${'' | `:${string}`}`;

type ContentSearchScope = { type: 'author'; author: Pubky } | { type: 'reach'; reach: NexusSearchReach };

export function buildPostReplyStreamId(compositePostId: string): ReplyStreamCompositeId {
  return `${StreamSource.REPLIES}:${compositePostId}`;
}

export function buildWotDomainStreamId(
  sorting: StreamSorting,
  depth: WotDomainDepth,
  kind: PostStreamKindSegment,
  domainTags: string[],
  postTags: string[] = [],
): WotDomainStreamCompositeId {
  const canonicalDomainTags = [...domainTags].sort().join(',');
  const baseStreamId = `${sorting}:${StreamSource.WOT_DOMAIN}:${depth}:${kind}:${canonicalDomainTags}`;
  return (postTags.length > 0 ? `${baseStreamId}:${postTags.join(',')}` : baseStreamId) as WotDomainStreamCompositeId;
}

export function buildSortedAuthorStreamId(
  sorting: StreamSorting,
  authorPubky: Pubky,
  kind: PostStreamKindSegment,
  postTags: string[] = [],
): SortedAuthorStreamCompositeId {
  const baseStreamId = `${sorting}:${StreamSource.AUTHOR}:${authorPubky}:${kind}`;
  return (
    postTags.length > 0 ? `${baseStreamId}:${postTags.join(',')}` : baseStreamId
  ) as SortedAuthorStreamCompositeId;
}

export function buildAuthorCollectionsStreamId(authorPubky: Pubky): AuthorCollectionsStreamId {
  return `${authorPubky}:${StreamSource.AUTHOR}:${StreamKind.COLLECTION}`;
}

/**
 * Author-scoped profile streams intentionally include posts from muted users
 * (viewing someone's profile shows their full timeline, same as bookmarks #1804).
 * Author-scoped content search filters that same profile timeline, so it inherits the stance.
 */
export function isAuthorStreamSkippingMuteFilter(streamId: string): boolean {
  const [firstSegment, secondSegment] = streamId.split(':');
  return (
    firstSegment === StreamSource.AUTHOR ||
    firstSegment === StreamSource.AUTHOR_REPLIES ||
    secondSegment === StreamSource.AUTHOR ||
    isAuthorScopedContentSearchStream(streamId)
  );
}

export function buildDiscoverCollectionsStreamId(): DiscoverCollectionsStreamId {
  return `${StreamSorting.ENGAGEMENT}:${StreamSource.ALL}:${StreamKind.COLLECTION}`;
}

/** The global "Discover Collections" stream (engagement-sorted, all sources, collection kind). */
export function isDiscoverCollectionsStream(streamId: string): boolean {
  return streamId === buildDiscoverCollectionsStreamId();
}

export function buildCollectionItemsStreamId(authorPubky: Pubky, postId: string): CollectionItemsStreamCompositeId {
  return `${StreamSource.COLLECTION}:${authorPubky}:${postId}`;
}

export function buildPostCollectionsStreamId(authorPubky: Pubky, postId: string): PostCollectionsStreamCompositeId {
  return `${StreamSource.POST_COLLECTIONS}:${authorPubky}:${postId}`;
}

export function buildContentSearchStreamId(
  query: string,
  kind: ContentSearchKindSegment = 'all',
  scope?: ContentSearchScope,
): ContentSearchStreamId {
  // Keyed case-insensitively so casing never splits one search into separate stream caches.
  const base =
    `${CONTENT_SEARCH_STREAM_PREFIX}:${CONTENT_SEARCH_QUERY_MARKER}${encodeURIComponent(toContentSearchKey(query))}:${kind}` as const;
  if (scope?.type === 'author') return `${base}:${scope.author}`;
  if (scope?.type === 'reach') return `${base}:${CONTENT_SEARCH_REACH_MARKER}:${scope.reach}`;
  return base;
}

export function parseContentSearchStreamId(
  streamId: string,
): { query: string; kind: ContentSearchKindSegment; author?: Pubky; reach?: NexusSearchReach } | null {
  const [prefix, markedQuery, kind, ...scope] = streamId.split(':');
  const parsedKind = toPostStreamKindSegment(kind);
  if (
    prefix !== CONTENT_SEARCH_STREAM_PREFIX ||
    !markedQuery?.startsWith(CONTENT_SEARCH_QUERY_MARKER) ||
    !parsedKind ||
    parsedKind === 'locked' ||
    scope.length > 2 ||
    scope.some((segment) => !segment)
  ) {
    return null;
  }

  try {
    const query = decodeURIComponent(markedQuery.slice(CONTENT_SEARCH_QUERY_MARKER.length));
    if (!query) {
      return null;
    }
    const result = { query, kind: parsedKind };
    if (scope.length === 0) return result;
    const [scopeKey, scopeValue] = scope;
    if (scope.length === 1 && scopeKey !== CONTENT_SEARCH_REACH_MARKER) return { ...result, author: scopeKey };
    if (scopeKey === CONTENT_SEARCH_REACH_MARKER && isNexusSearchReach(scopeValue)) {
      return { ...result, reach: scopeValue };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Prefix shape check (like `isCollectionItemsStream`): true for any id in the content-search
 * family, including malformed ones — those must still be treated as skip-paginated and never
 * touch the timestamp-keyed cache. Use `parseContentSearchStreamId` where the query is consumed.
 */
export function isContentSearchStream(streamId: string): streamId is ContentSearchStreamId {
  return streamId.startsWith(`${CONTENT_SEARCH_STREAM_PREFIX}:`);
}

/**
 * Author-scoped content-search streams (`content_search:q~…:<kind>:<author>`) back the profile
 * "Filter posts" bar. They inherit profile-tab semantics — no mute filter, no collections —
 * unlike the global (unscoped) content search.
 */
export function isAuthorScopedContentSearchStream(streamId: string): boolean {
  return parseContentSearchStreamId(streamId)?.author !== undefined;
}

export function isCollectionItemsStream(streamId: string): streamId is CollectionItemsStreamCompositeId {
  return streamId.startsWith(`${StreamSource.COLLECTION}:`);
}

/** Collections-containing-a-post streams (`post_collections:<author>:<postId>`); every post in them is a collection. */
export function isPostCollectionsStream(streamId: string): streamId is PostCollectionsStreamCompositeId {
  return streamId.startsWith(`${StreamSource.POST_COLLECTIONS}:`);
}

export function isWotDomainStream(streamId: string): streamId is WotDomainStreamCompositeId {
  return streamId.split(':')[1] === StreamSource.WOT_DOMAIN;
}

/**
 * The WoT-sourced stream that does not carry the viewer's own new posts:
 * 'Tagged as' (`wot_domain`) holds them only when the viewer's network tagged
 * the viewer with a matching label. 'My network' (`wot`), like the other reach
 * feeds, always includes the viewer's own posts (#2733). Consumers must not
 * optimistically insert the viewer's own new posts into a 'Tagged as' stream,
 * or the post flashes and is lost on the next stream reset (#2308).
 */
export function isViewerExcludedWotStream(streamId: string): boolean {
  return isWotDomainStream(streamId);
}

const POST_STREAM_KIND_SEGMENTS: ReadonlySet<string> = new Set(['all', 'locked', ...Object.values<string>(StreamKind)]);

function toPostStreamKindSegment(segment: string | undefined): PostStreamKindSegment | undefined {
  return segment !== undefined && POST_STREAM_KIND_SEGMENTS.has(segment)
    ? (segment as PostStreamKindSegment)
    : undefined;
}

/**
 * Extracts the post kind segment from any known stream id shape, or `undefined`
 * for shapes that encode no kind (`author:<pubky>`, `author_replies:<pubky>`,
 * `post_replies:<pubky>:<postId>`, `collection:<pubky>:<postId>`,
 * `post_collections:<pubky>:<postId>`).
 *
 * This is the canonical kind parser: consumers gating posts by kind (e.g.
 * `postBelongsToStream`) must use it instead of splitting the id themselves.
 */
export function getPostStreamKind(streamId: string): PostStreamKindSegment | undefined {
  const contentSearch = parseContentSearchStreamId(streamId);
  if (contentSearch) {
    return contentSearch.kind;
  }

  const parts = streamId.split(':');
  const [first, second] = parts;

  // `${sorting}:wot_domain:<depth>:<kind>:<domainTags>[:postTags]`
  if (second === StreamSource.WOT_DOMAIN) {
    return toPostStreamKindSegment(parts[3]);
  }

  const isSortingFirst = Object.values<string>(StreamSorting).includes(first);

  // Sorted-author shape (#2190): `${sorting}:author:<pubky>:<kind>[:tags]`.
  // Must precede the generic sorting-first branch or the pubky reads as the kind.
  if (isSortingFirst && second === StreamSource.AUTHOR) {
    return toPostStreamKindSegment(parts[3]);
  }

  // `${sorting}:source:<kind>[:tags]` (timeline enums, wot, bookmarks, tag streams).
  if (isSortingFirst) {
    return toPostStreamKindSegment(parts[2]);
  }

  // Author-kind shape: `<pubky>:author:<kind>`.
  if (second === StreamSource.AUTHOR) {
    return toPostStreamKindSegment(parts[2]);
  }

  return undefined;
}

/** The first `getMaxStreamTags()` labels of a stream-id tag segment; Nexus is sent no more. */
function limitStreamTags(segment: string | undefined): string[] {
  return segment ? segment.split(POST_STREAM_TAG_DELIMITER).slice(0, getMaxStreamTags()) : [];
}

/**
 * The tag filters a stream id carries, as Nexus applies them. `tags` is the
 * post-tag filter, any one of which a post must carry. `domainTags` holds the
 * profile tags of a 'Tagged as' (`wot_domain`) stream, which are not post tags.
 * Both are empty for a shape without the segment.
 *
 * This is the canonical stream-tag parser: `breakDownStreamId` builds the Nexus
 * request from it, and consumers gating posts by tag must use it instead of
 * splitting the id themselves.
 */
export function getPostStreamTagFilters(streamId: string): { tags: string[]; domainTags: string[] } {
  if (isContentSearchStream(streamId)) return { tags: [], domainTags: [] };

  const parts = streamId.split(':');
  const [first, second] = parts;

  // `${sorting}:wot_domain:<depth>:<kind>:<domainTags>[:postTags]`
  if (second === StreamSource.WOT_DOMAIN) {
    return { tags: limitStreamTags(parts[5]), domainTags: limitStreamTags(parts[4]) };
  }

  // Sorted-author shape (#2190): `${sorting}:author:<pubky>:<kind>[:tags]`.
  if (second === StreamSource.AUTHOR && Object.values<string>(StreamSorting).includes(first) && parts[2]) {
    return { tags: limitStreamTags(parts[4]), domainTags: [] };
  }

  // Every other shape carries its tags fourth: `${sorting}:source:<kind>[:tags]`,
  // `<pubky>:author:<kind>[:tags]` and the post-anchored `<source>:<pubky>:<postId>[:tags]`.
  return { tags: limitStreamTags(parts[3]), domainTags: [] };
}

const NO_DEPENDENCY_SCOPES: ReadonlySet<StreamDependencyScope> = new Set();

/**
 * Classifies streams whose cached membership depends on local mutations:
 *
 * - `follow_graph`: follow/unfollow changes membership — Following, My network
 *   (`wot`) and `wot_domain` depths 1–2, whose reach is graph-derived.
 * - `friends`: only friendship transitions change membership. Depth-1 domain
 *   streams are deliberately graph-scoped instead: Following and Friends both
 *   serialize to depth 1, so their original reach cannot be reconstructed
 *   from the stream id.
 * - `profile_tag`: profile-tag create/delete changes membership — `wot_domain`
 *   at every depth, since the domain tag set defines the trust set (#2302).
 */
export function getStreamDependencyScopes(streamId: string): ReadonlySet<StreamDependencyScope> {
  const parts = streamId.split(':');
  const [sorting, source, thirdSegment] = parts;
  const isKnownSorting = Object.values<string>(StreamSorting).includes(sorting);

  if (!isKnownSorting || !getPostStreamKind(streamId)) {
    return NO_DEPENDENCY_SCOPES;
  }

  if (source === StreamSource.WOT_DOMAIN) {
    if (parts.length < 5 || parts.length > 6 || !parts[4] || (parts.length === 6 && !parts[5])) {
      return NO_DEPENDENCY_SCOPES;
    }
    if (thirdSegment === '0') {
      return new Set(['profile_tag']);
    }
    if (thirdSegment === '1' || thirdSegment === '2') {
      return new Set(['follow_graph', 'profile_tag']);
    }
    return NO_DEPENDENCY_SCOPES;
  }

  // The existing custom-feed builder emits a trailing colon for an empty post-tag
  // list. The request parser treats that segment as absent, so classification does too.
  if (parts.length > 4) {
    return NO_DEPENDENCY_SCOPES;
  }

  if (source === StreamSource.FRIENDS) {
    return new Set(['friends']);
  }

  if (source === StreamSource.FOLLOWING || source === StreamSource.WOT) {
    return new Set(['follow_graph']);
  }

  return NO_DEPENDENCY_SCOPES;
}

/**
 * Single-collection item feeds (`collection:<author>:<postId>`) and the
 * bookmarks stream (`timeline:bookmarks:all`) intentionally keep deleted
 * posts in the stream so the feed still renders the saved/collected slot with the
 * post component's deleted-state placeholder, rather than silently dropping it.
 * Every other stream filters deleted posts out entirely. The `FollowedCollections`
 * section, which walks the bookmarks stream too, hides deleted collections in its
 * own live query.
 */
export function isDeletedRetainingStream(streamId: string): boolean {
  return isCollectionItemsStream(streamId) || isBookmarkStream(streamId);
}

export type PostStreamId =
  | PostStreamTypes
  | WotStreamId
  | WotDomainStreamCompositeId
  | SortedAuthorStreamCompositeId
  | ReplyStreamCompositeId
  | AuthorStreamCompositeId
  | AuthorRepliesStreamCompositeId
  | AuthorCollectionsStreamId
  | DiscoverCollectionsStreamId
  | CollectionItemsStreamCompositeId
  | PostCollectionsStreamCompositeId
  | ContentSearchStreamId;

/**
 * Streams that paginate by offset (`skip`) rather than a timestamp/score cursor.
 *
 * Nexus returns `last_post_score: null` for these, so a timestamp cursor never advances —
 * they must page by `skip` and bypass the timestamp-based local stream cache:
 * - Engagement streams (`total_engagement:…`) — popularity-ranked, no stable score cursor.
 * - Single-collection item streams (`collection:…`) — returned in the collection's own
 *   item order, paginated by index.
 * - Post-collections streams (`post_collections:…`) — served from the graph, newest first,
 *   paginated by `skip`/`limit` (pubky-nexus#1067).
 * - Full-text content search (`content_search:…`) — relevance-ranked and paginated by offset.
 */
export function isSkipPaginatedStream(streamId: string): boolean {
  const head = streamId.split(':')[0];
  return (
    head === StreamSorting.ENGAGEMENT ||
    isCollectionItemsStream(streamId) ||
    isPostCollectionsStream(streamId) ||
    isContentSearchStream(streamId)
  );
}

/**
 * Advance a stream's pagination cursor by RAW backend data only, never by the post-filter
 * visible count - so a fully-filtered page still moves forward and never re-requests posts.
 * Skip streams: advance the `skip` offset by the raw page size. Score streams: resume from
 * the last raw `last_post_score` (hold position when it's absent, e.g. an empty page).
 */
export function advanceCursor(
  streamId: string,
  prevCursor: number,
  rawPage: { ids: string[]; lastScore: number | null | undefined },
): number {
  if (isSkipPaginatedStream(streamId)) {
    return prevCursor + rawPage.ids.length;
  }
  return rawPage.lastScore ?? prevCursor;
}

/**
 * The bookmarks stream, matched by its exact id `timeline:bookmarks:all`: local only, written
 * from the homeserver listing and this tab's bookmark writes in bookmark order, never fetched
 * from Nexus (ADR-0028). Never a substring match: a Tagged-as feed whose only domain tag is
 * `bookmarks` (`timeline:wot_domain:2:all:bookmarks:rust`) is a Nexus stream.
 */
export function isBookmarkStream(streamId: string): boolean {
  return streamId === PostStreamTypes.TIMELINE_BOOKMARKS_ALL;
}
