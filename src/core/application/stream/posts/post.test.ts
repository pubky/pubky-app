import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileApplication } from '@/application/file/file';
import { PostStreamApplication } from '@/application/stream/posts/post';
import { COLLECTIONS_DISCOVER_MAX_FETCHES_PER_LOAD } from '@/config/collections';
import { getStreamCacheMaxAgeMs, NEXUS_STREAM_MAX_LIMIT } from '@/config/nexus';
import { FORCE_FETCH_NEW_POSTS, SKIP_FETCH_NEW_POSTS } from '@/controllers/stream/posts/post.constants';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { BookmarkModel } from '@/models/bookmark/bookmark';
import type { Pubky } from '@/models/models.types';
import { PostCountsModel } from '@/models/post/counts/postCounts';
import { PostDetailsModel } from '@/models/post/details/postDetails';
import { DELETED } from '@/models/post/details/postDetails.constants';
import { PostRelationshipsModel } from '@/models/post/relationships/postRelationships';
import {
  buildAuthorCollectionsStreamId,
  buildContentSearchStreamId,
  buildDiscoverCollectionsStreamId,
  buildPostCollectionsStreamId,
  buildPostReplyStreamId,
  buildWotDomainStreamId,
  type PostStreamId,
  PostStreamTypes,
} from '@/models/stream/post/postStream.types';
import { PostStreamModel } from '@/models/stream/post/tables/postStream';
import { UnreadPostStreamModel } from '@/models/stream/post/tables/postStream.unread';
import { UserStreamModel } from '@/models/stream/user/userStream';
import { UserStreamTypes } from '@/models/stream/user/userStream.types';
import { UserCountsModel } from '@/models/user/counts/userCounts';
import { UserDetailsModel } from '@/models/user/details/userDetails';
import type { UserDetailsModelSchema } from '@/models/user/details/userDetails.schema';
import { UserRelationshipsModel } from '@/models/user/relationships/userRelationships';
import { UserTagsModel } from '@/models/user/tags/userTags';
import { LocalStreamPostsService } from '@/services/local/stream/posts/posts';
import { postStreamDirtyRegistry } from '@/services/local/stream/posts/postStreamDirtyRegistry';
import { LocalStreamUsersService } from '@/services/local/stream/users/users';
import { LocalTagCacheService } from '@/services/local/tag/tag-cache';
import { type NexusPost, type NexusPostsKeyStream, type NexusUser, StreamSorting } from '@/services/nexus/nexus.types';
import { NexusPostStreamService } from '@/services/nexus/stream/posts/postStream';
import { StreamKind, StreamOrder, StreamSource } from '@/services/nexus/stream/posts/postStream.types';
import { NexusUserStreamService } from '@/services/nexus/stream/users/userStream';
import { asInvalid } from '@/test-utils/type-assertions';
import { MuteFilter } from './muting/mute-filter';
import { postStreamQueue } from './muting/post-stream-queue';

describe('PostStreamApplication', () => {
  const streamId = PostStreamTypes.TIMELINE_ALL_ALL as PostStreamId;
  const DEFAULT_AUTHOR = 'user-1';
  const BASE_TIMESTAMP = 1000000;
  // A Tagged-as feed whose only domain tag is the user label `bookmarks`: a Nexus stream, not the
  // local-only bookmarks stream `timeline:bookmarks:all` (ADR-0028).
  const taggedAsBookmarksStreamId = buildWotDomainStreamId(StreamSorting.TIMELINE, 2, 'all', ['bookmarks'], ['rust']);

  // ============================================================================
  // Test Helpers
  // ============================================================================

  const createMockNexusPost = (
    postId: string,
    author: string = DEFAULT_AUTHOR,
    timestamp: number = BASE_TIMESTAMP,
    overrides?: Partial<NexusPost>,
  ): NexusPost => ({
    details: {
      id: postId,
      content: `Post ${postId} content`,
      kind: 'short' as const,
      uri: `https://pubky.app/${author}/pub/pubky.app/posts/${postId}`,
      author,
      indexed_at: timestamp,
      attachments: null,
      ...overrides?.details,
    },
    counts: {
      replies: 0,
      tags: 0,
      unique_tags: 0,
      reposts: 0,
      ...overrides?.counts,
    },
    tags: [],
    relationships: {
      replied: null,
      reposted: null,
      mentioned: [],
      ...overrides?.relationships,
    },
    bookmark: null,
    ...overrides,
  });

  const createMockNexusPosts = (
    count: number,
    startIndex: number = 1,
    author: string = DEFAULT_AUTHOR,
    startTimestamp: number = BASE_TIMESTAMP,
  ): NexusPost[] => {
    return Array.from({ length: count }, (_, i) => {
      const postId = `post-${startIndex + i}`;
      return createMockNexusPost(postId, author, startTimestamp + i);
    });
  };

  const createMockNexusPostsKeyStream = (
    count: number,
    startIndex: number = 1,
    author: string = DEFAULT_AUTHOR,
    startTimestamp: number = BASE_TIMESTAMP,
  ): NexusPostsKeyStream => {
    const postKeys = Array.from({ length: count }, (_, i) => `${author}:post-${startIndex + i}`);
    const lastPostScore = startTimestamp + count - 1;
    return {
      post_keys: postKeys,
      last_post_score: lastPostScore,
    };
  };

  const createMockNexusUser = (userId: string = DEFAULT_AUTHOR, overrides?: Partial<NexusUser>): NexusUser => ({
    details: {
      id: userId,
      name: `User ${userId}`,
      bio: 'Bio',
      links: null,
      status: null,
      image: null,
      indexed_at: BASE_TIMESTAMP,
      ...overrides?.details,
    },
    counts: {
      tagged: 0,
      tags: 0,
      unique_tags: 0,
      posts: 0,
      replies: 0,
      collections: 0,
      following: 0,
      followers: 0,
      friends: 0,
      bookmarks: 0,
      ...overrides?.counts,
    },
    tags: [],
    relationship: {
      following: false,
      followed_by: false,
      ...overrides?.relationship,
    },
    ...overrides,
  });

  const createPostDetails = async (postIds: string[], startTimestamp: number = BASE_TIMESTAMP) => {
    return Promise.all(
      postIds.map((postId, i) =>
        PostDetailsModel.create({
          id: postId,
          content: `Content for ${postId}`,
          kind: 'short',
          indexed_at: startTimestamp + i,
          uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/post-${i + 1}`,
          attachments: null,
        }),
      ),
    );
  };

  const createPostDetailWithTimestamp = async (postId: string, indexedAt: number) => {
    await PostDetailsModel.create({
      id: postId,
      content: `Content for ${postId}`,
      kind: 'short',
      indexed_at: indexedAt,
      uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/${postId}`,
      attachments: null,
    });
  };

  const createPostDetailWithKind = async (postId: string, kind: 'short' | 'long' | 'collection') => {
    await PostDetailsModel.create({
      id: postId,
      content: `Content for ${postId}`,
      kind,
      indexed_at: BASE_TIMESTAMP,
      uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/${postId}`,
      attachments: null,
    });
  };

  const createStreamWithPosts = async (postIds: string[]) => {
    await PostStreamModel.create(streamId, postIds);
  };

  const expectPostIds = (result: string[], start: number, count: number, author = DEFAULT_AUTHOR) => {
    const expected = Array.from({ length: count }, (_, i) => `${author}:post-${start + i}`);
    expect(result).toEqual(expected);
  };

  const createTestData = (postCount = 1, author = DEFAULT_AUTHOR) => ({
    cacheMissPostIds: Array.from({ length: postCount }, (_, i) => `${author}:post-${i + 1}`),
    mockNexusPosts: createMockNexusPosts(postCount, 1, author),
  });

  const setupDefaultMocks = () => ({
    persistPosts: vi.spyOn(LocalStreamPostsService, 'persistPosts').mockResolvedValue(undefined),
    fetchFilesForPosts: vi.spyOn(FileApplication, 'fetchFilesForPosts').mockResolvedValue(undefined),
    getUserDetails: vi.spyOn(UserDetailsModel, 'findByIdsPreserveOrder'),
    getUserRelationships: vi
      .spyOn(UserRelationshipsModel, 'findByIds')
      .mockImplementation(async (ids) => ids.map((id) => ({ id, following: false, followed_by: false }))),
  });

  const mockAllUsersCached = (count = 1, author = DEFAULT_AUTHOR) => {
    return Array.from({ length: count }, () => ({ id: author }) as UserDetailsModelSchema);
  };

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.clearAllMocks();

    await PostStreamModel.table.clear();
    await UnreadPostStreamModel.table.clear();
    postStreamQueue.clear();
    postStreamDirtyRegistry.reset();
    await BookmarkModel.table.clear();
    await PostDetailsModel.table.clear();
    await UserDetailsModel.table.clear();
    await UserCountsModel.table.clear();
    await UserRelationshipsModel.table.clear();
    await UserTagsModel.table.clear();
    await UserStreamModel.table.clear();
  });

  afterEach(async () => {
    vi.clearAllMocks();
  });

  // ============================================================================
  // Tests
  // ============================================================================

  describe('filterStreamPosts', () => {
    it('excludes collection-kind posts from non-collection streams', async () => {
      const shortPostId = `${DEFAULT_AUTHOR}:short-post`;
      const collectionPostId = `${DEFAULT_AUTHOR}:collection-post`;
      const longPostId = `${DEFAULT_AUTHOR}:long-post`;

      await createPostDetailWithKind(shortPostId, 'short');
      await createPostDetailWithKind(collectionPostId, 'collection');
      await createPostDetailWithKind(longPostId, 'long');

      const result = await PostStreamApplication.filterStreamPosts({
        streamId: PostStreamTypes.TIMELINE_ALL_ALL,
        postIds: [shortPostId, collectionPostId, longPostId],
      });

      expect(result).toEqual([shortPostId, longPostId]);
    });

    it('keeps collection-kind posts in collection content streams', async () => {
      const collectionPostId = `${DEFAULT_AUTHOR}:collection-post`;
      await createPostDetailWithKind(collectionPostId, 'collection');

      const result = await PostStreamApplication.filterStreamPosts({
        streamId: PostStreamTypes.TIMELINE_ALL_COLLECTION,
        postIds: [collectionPostId],
      });

      expect(result).toEqual([collectionPostId]);
    });

    it('keeps collection-kind posts in post-collections streams (every post there is a collection)', async () => {
      const collectionPostId = `${DEFAULT_AUTHOR}:collection-post`;
      await createPostDetailWithKind(collectionPostId, 'collection');

      const result = await PostStreamApplication.filterStreamPosts({
        // The third segment is the curated post's id, which must not be read as a kind filter.
        streamId: buildPostCollectionsStreamId(DEFAULT_AUTHOR, 'short-post'),
        postIds: [collectionPostId],
      });

      expect(result).toEqual([collectionPostId]);
    });

    it('keeps collections alongside other post kinds in all-kinds content search', async () => {
      const shortPostId = `${DEFAULT_AUTHOR}:short-post`;
      const collectionPostId = `${DEFAULT_AUTHOR}:collection-post`;
      await createPostDetailWithKind(shortPostId, 'short');
      await createPostDetailWithKind(collectionPostId, 'collection');

      const result = await PostStreamApplication.filterStreamPosts({
        streamId: buildContentSearchStreamId('bitcoin'),
        postIds: [shortPostId, collectionPostId],
      });

      expect(result).toEqual([shortPostId, collectionPostId]);
    });

    it('excludes collection-kind posts from narrower-kind content search streams', async () => {
      // Only `kind=all` means "including collections" in content search; an
      // explicit non-collection kind keeps the local backstop like every other
      // stream family.
      const imagePostId = `${DEFAULT_AUTHOR}:image-post`;
      const collectionPostId = `${DEFAULT_AUTHOR}:collection-post`;
      await createPostDetailWithKind(imagePostId, 'short');
      await createPostDetailWithKind(collectionPostId, 'collection');

      const result = await PostStreamApplication.filterStreamPosts({
        streamId: buildContentSearchStreamId('bitcoin', StreamKind.IMAGE),
        postIds: [imagePostId, collectionPostId],
      });

      expect(result).toEqual([imagePostId]);
    });

    it('keeps collection-kind posts in collection-kind content search streams', async () => {
      const collectionPostId = `${DEFAULT_AUTHOR}:collection-post`;
      await createPostDetailWithKind(collectionPostId, 'collection');

      const result = await PostStreamApplication.filterStreamPosts({
        streamId: buildContentSearchStreamId('bitcoin', StreamKind.COLLECTION),
        postIds: [collectionPostId],
      });

      expect(result).toEqual([collectionPostId]);
    });

    it('keeps collection-kind posts in wot_domain collection content streams', async () => {
      const collectionPostId = `${DEFAULT_AUTHOR}:collection-post`;
      await createPostDetailWithKind(collectionPostId, 'collection');

      const result = await PostStreamApplication.filterStreamPosts({
        streamId: 'timeline:wot_domain:2:collection:bitcoin' as PostStreamId,
        postIds: [collectionPostId],
      });

      expect(result).toEqual([collectionPostId]);
    });

    it('excludes collection-kind posts from author profile streams', async () => {
      const authorStreamId = `author:${DEFAULT_AUTHOR}` as PostStreamId;
      const shortPostId = `${DEFAULT_AUTHOR}:short-post`;
      const collectionPostId = `${DEFAULT_AUTHOR}:collection-post`;

      await createPostDetailWithKind(shortPostId, 'short');
      await createPostDetailWithKind(collectionPostId, 'collection');

      const result = await PostStreamApplication.filterStreamPosts({
        streamId: authorStreamId,
        postIds: [shortPostId, collectionPostId],
      });

      expect(result).toEqual([shortPostId]);
    });

    it('keeps collection-kind posts in author collections streams', async () => {
      const authorCollectionsStreamId = `${DEFAULT_AUTHOR}:author:collection` as PostStreamId;
      const collectionPostId = `${DEFAULT_AUTHOR}:collection-post`;

      await createPostDetailWithKind(collectionPostId, 'collection');

      const result = await PostStreamApplication.filterStreamPosts({
        streamId: authorCollectionsStreamId,
        postIds: [collectionPostId],
      });

      expect(result).toEqual([collectionPostId]);
    });

    it('keeps posts without cached details so cache misses can be resolved', async () => {
      const missingPostId = `${DEFAULT_AUTHOR}:missing-post`;

      const result = await PostStreamApplication.filterStreamPosts({
        streamId: PostStreamTypes.TIMELINE_ALL_ALL,
        postIds: [missingPostId],
      });

      expect(result).toEqual([missingPostId]);
    });

    const createDeletedPostDetail = async (postId: string) => {
      await PostDetailsModel.create({
        id: postId,
        content: DELETED,
        kind: 'short',
        indexed_at: BASE_TIMESTAMP,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/${postId}`,
        attachments: null,
      });
    };

    it('removes deleted posts from timeline streams', async () => {
      const livePostId = `${DEFAULT_AUTHOR}:live-post`;
      const deletedPostId = `${DEFAULT_AUTHOR}:deleted-post`;
      await createPostDetailWithKind(livePostId, 'short');
      await createDeletedPostDetail(deletedPostId);

      const result = await PostStreamApplication.filterStreamPosts({
        streamId: PostStreamTypes.TIMELINE_ALL_ALL,
        postIds: [livePostId, deletedPostId],
      });

      expect(result).toEqual([livePostId]);
    });

    it('keeps deleted posts in bookmark streams so they render their deleted state', async () => {
      const livePostId = `${DEFAULT_AUTHOR}:live-post`;
      const deletedPostId = `${DEFAULT_AUTHOR}:deleted-post`;
      await createPostDetailWithKind(livePostId, 'short');
      await createDeletedPostDetail(deletedPostId);

      const result = await PostStreamApplication.filterStreamPosts({
        streamId: PostStreamTypes.TIMELINE_BOOKMARKS_ALL,
        postIds: [livePostId, deletedPostId],
      });

      expect(result).toEqual([livePostId, deletedPostId]);
    });

    it('keeps deleted posts in single-collection item streams', async () => {
      const collectionItemsStreamId = `collection:${DEFAULT_AUTHOR}:my-collection` as PostStreamId;
      const livePostId = `${DEFAULT_AUTHOR}:live-post`;
      const deletedPostId = `${DEFAULT_AUTHOR}:deleted-post`;
      await createPostDetailWithKind(livePostId, 'short');
      await createDeletedPostDetail(deletedPostId);

      const result = await PostStreamApplication.filterStreamPosts({
        streamId: collectionItemsStreamId,
        postIds: [livePostId, deletedPostId],
      });

      expect(result).toEqual([livePostId, deletedPostId]);
    });

    describe('author-scoped content search (profile "Filter posts")', () => {
      const scopedStreamId = buildContentSearchStreamId('bitcoin', 'all', {
        type: 'author',
        author: DEFAULT_AUTHOR as Pubky,
      });

      const createPostRelationships = async (postId: string, replied: string | null = null) => {
        await PostRelationshipsModel.create({ id: postId, replied, reposted: null, mentioned: [] });
      };

      it('excludes collection-kind posts (profile Posts tab contract)', async () => {
        const shortPostId = `${DEFAULT_AUTHOR}:short-post`;
        const collectionPostId = `${DEFAULT_AUTHOR}:collection-post`;
        await createPostDetailWithKind(shortPostId, 'short');
        await createPostDetailWithKind(collectionPostId, 'collection');
        await createPostRelationships(shortPostId);
        await createPostRelationships(collectionPostId);

        const result = await PostStreamApplication.filterStreamPosts({
          streamId: scopedStreamId,
          postIds: [shortPostId, collectionPostId],
        });

        expect(result).toEqual([shortPostId]);
      });

      it('drops replies classified via the local relationships row', async () => {
        const rootPostId = `${DEFAULT_AUTHOR}:root-post`;
        const replyPostId = `${DEFAULT_AUTHOR}:reply-post`;
        await createPostDetailWithKind(rootPostId, 'short');
        await createPostDetailWithKind(replyPostId, 'short');
        await createPostRelationships(rootPostId, null);
        await createPostRelationships(replyPostId, `pubky://${DEFAULT_AUTHOR}/pub/pubky.app/posts/parent-post`);

        const result = await PostStreamApplication.filterStreamPosts({
          streamId: scopedStreamId,
          postIds: [rootPostId, replyPostId],
        });

        expect(result).toEqual([rootPostId]);
      });

      it('keeps unclassifiable posts pre-hydration (fail-open first pass)', async () => {
        const unclassifiedPostId = `${DEFAULT_AUTHOR}:no-relationships-post`;
        await createPostDetailWithKind(unclassifiedPostId, 'short');

        const result = await PostStreamApplication.filterStreamPosts({
          streamId: scopedStreamId,
          postIds: [unclassifiedPostId],
        });

        expect(result).toEqual([unclassifiedPostId]);
      });

      it('drops still-unclassifiable posts in the strict post-hydration pass', async () => {
        const classifiedPostId = `${DEFAULT_AUTHOR}:classified-post`;
        const unclassifiedPostId = `${DEFAULT_AUTHOR}:no-relationships-post`;
        await createPostDetailWithKind(classifiedPostId, 'short');
        await createPostDetailWithKind(unclassifiedPostId, 'short');
        await createPostRelationships(classifiedPostId, null);

        const result = await PostStreamApplication.filterStreamPosts({
          streamId: scopedStreamId,
          postIds: [classifiedPostId, unclassifiedPostId],
          strictReplyClassification: true,
        });

        expect(result).toEqual([classifiedPostId]);
      });

      it('leaves the global (unscoped) content search untouched by the reply filter', async () => {
        const replyPostId = `${DEFAULT_AUTHOR}:reply-post`;
        await createPostDetailWithKind(replyPostId, 'short');
        await createPostRelationships(replyPostId, `pubky://${DEFAULT_AUTHOR}/pub/pubky.app/posts/parent-post`);

        const result = await PostStreamApplication.filterStreamPosts({
          streamId: buildContentSearchStreamId('bitcoin'),
          postIds: [replyPostId],
        });

        expect(result).toEqual([replyPostId]);
      });
    });
  });

  describe('getOrFetchStreamSlice', () => {
    it('fetches content-search pages in Nexus relevance order and advances their offset', async () => {
      const contentStreamId = buildContentSearchStreamId('bitcoin wallet', StreamKind.COLLECTION);
      // Relevance-ordered (post-2 before post-1); null score marks the chunk skip-paginated.
      const nexusFetchSpy = vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({
        post_keys: [`${DEFAULT_AUTHOR}:post-2`, `${DEFAULT_AUTHOR}:post-1`],
        last_post_score: null,
      });
      const persistStreamSpy = vi.spyOn(LocalStreamPostsService, 'persistNewStreamChunk');

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId: contentStreamId,
        limit: 2,
        streamHead: 0,
        streamTail: 10,
        viewerId: null,
      });

      expect(nexusFetchSpy).toHaveBeenCalledTimes(1);
      expect(nexusFetchSpy).toHaveBeenCalledWith({
        invokeEndpoint: StreamSource.CONTENT_SEARCH,
        extraParams: expect.objectContaining({ q: 'bitcoin wallet' }),
        params: expect.objectContaining({ kind: StreamKind.COLLECTION, skip: 10, limit: 2 }),
      });
      expect(result.nextPageIds).toEqual([`${DEFAULT_AUTHOR}:post-2`, `${DEFAULT_AUTHOR}:post-1`]);
      // Offset cursor advances by the raw page length (10 already loaded + 2 fetched).
      expect(result.nextCursor).toBe(12);
      expect(result.reachedEnd).toBe(false);
      // Skip-paginated streams never write to the timestamp-keyed local stream cache.
      expect(persistStreamSpy).not.toHaveBeenCalled();
    });

    describe('content-search skip bound (Nexus BoundedSkip, inclusive at 1000)', () => {
      const contentStreamId = buildContentSearchStreamId('bitcoin');

      it('still issues the request when the offset sits exactly on the bound', async () => {
        const nexusFetchSpy = vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({
          post_keys: [`${DEFAULT_AUTHOR}:post-a`, `${DEFAULT_AUTHOR}:post-b`],
          last_post_score: null,
        });

        const result = await PostStreamApplication.getOrFetchStreamSlice({
          streamId: contentStreamId,
          limit: 2,
          streamHead: 0,
          streamTail: 1000, // skip = 1000 is the last valid offset
          viewerId: null,
        });

        expect(nexusFetchSpy).toHaveBeenCalledTimes(1);
        expect(nexusFetchSpy).toHaveBeenCalledWith(
          expect.objectContaining({ params: expect.objectContaining({ skip: 1000 }) }),
        );
        // The page is consumed; only the follow-up (skip 1002 > 1000) is suppressed.
        expect(result.nextPageIds).toEqual([`${DEFAULT_AUTHOR}:post-a`, `${DEFAULT_AUTHOR}:post-b`]);
        expect(result.reachedEnd).toBe(true);
      });

      it('reports the end without calling Nexus when the incoming offset is already past the bound', async () => {
        const nexusFetchSpy = vi.spyOn(NexusPostStreamService, 'fetch');

        const result = await PostStreamApplication.getOrFetchStreamSlice({
          streamId: contentStreamId,
          limit: 2,
          streamHead: 0,
          streamTail: 1001, // Nexus would reject this skip
          viewerId: null,
        });

        expect(nexusFetchSpy).not.toHaveBeenCalled();
        expect(result.nextPageIds).toEqual([]);
        expect(result.reachedEnd).toBe(true);
      });

      it('marks a full page ended when the raw ids advance the offset past the bound', async () => {
        vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({
          post_keys: [`${DEFAULT_AUTHOR}:post-a`, `${DEFAULT_AUTHOR}:post-b`],
          last_post_score: null,
        });

        const result = await PostStreamApplication.getOrFetchStreamSlice({
          streamId: contentStreamId,
          limit: 2,
          streamHead: 0,
          streamTail: 999, // valid request, but 999 + 2 = 1001 overflows the bound
          viewerId: null,
        });

        expect(result.nextPageIds).toHaveLength(2);
        expect(result.reachedEnd).toBe(true);
      });

      it('keeps paginating when the raw ids land the next offset exactly on the bound', async () => {
        vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({
          post_keys: [`${DEFAULT_AUTHOR}:post-a`, `${DEFAULT_AUTHOR}:post-b`],
          last_post_score: null,
        });

        const result = await PostStreamApplication.getOrFetchStreamSlice({
          streamId: contentStreamId,
          limit: 2,
          streamHead: 0,
          streamTail: 998, // 998 + 2 = 1000: the next request is still valid
          viewerId: null,
        });

        expect(result.nextPageIds).toHaveLength(2);
        expect(result.nextCursor).toBe(1000);
        expect(result.reachedEnd).toBe(false);
      });
    });

    it('flags details-cached posts without a relationships row as cache misses on author-scoped search', async () => {
      // Reply exclusion classifies via relationships.replied; a post whose details are cached
      // but whose relationships row is missing must still be hydrated, or it would stay
      // fail-open (then be dropped by the strict second pass) forever.
      const scopedStreamId = buildContentSearchStreamId('bitcoin', 'all', {
        type: 'author',
        author: DEFAULT_AUTHOR as Pubky,
      });
      const classifiedPostId = `${DEFAULT_AUTHOR}:classified-post`;
      const unclassifiedPostId = `${DEFAULT_AUTHOR}:needs-hydration-post`;
      await createPostDetailWithKind(classifiedPostId, 'short');
      await createPostDetailWithKind(unclassifiedPostId, 'short');
      await PostRelationshipsModel.create({ id: classifiedPostId, replied: null, reposted: null, mentioned: [] });

      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({
        post_keys: [classifiedPostId, unclassifiedPostId],
        last_post_score: null,
      });

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId: scopedStreamId,
        limit: 2,
        streamHead: 0,
        streamTail: 0,
        viewerId: null,
      });

      expect(result.cacheMissPostIds).toEqual([unclassifiedPostId]);
      // Fail-open: the unclassified post stays visible until the controller's
      // post-hydration second pass classifies (or strictly drops) it.
      expect(result.nextPageIds).toEqual([classifiedPostId, unclassifiedPostId]);
    });

    it('does not flag locally tombstoned posts as relationships cache misses', async () => {
      // A tombstoned post keeps its details row (content = DELETED) but its relationships
      // row is deleted for good. Re-fetching can never classify it and the deleted filter
      // drops it anyway — flagging it would issue a futile by_ids on every page load.
      const scopedStreamId = buildContentSearchStreamId('bitcoin', 'all', {
        type: 'author',
        author: DEFAULT_AUTHOR as Pubky,
      });
      const tombstonedPostId = `${DEFAULT_AUTHOR}:tombstoned-post`;
      await PostDetailsModel.create({
        id: tombstonedPostId,
        content: DELETED,
        kind: 'short',
        indexed_at: BASE_TIMESTAMP,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/${tombstonedPostId}`,
        attachments: null,
      });

      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({
        post_keys: [tombstonedPostId],
        last_post_score: null,
      });

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId: scopedStreamId,
        limit: 1,
        streamHead: 0,
        streamTail: 0,
        viewerId: null,
      });

      expect(result.cacheMissPostIds).toEqual([]);
    });

    it('should return posts from cache when available (no cursor)', async () => {
      const postIds = Array.from({ length: 20 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId: 'user-viewer' as Pubky,
      });

      expect(result.nextPageIds).toHaveLength(10);
      expect(result.nextPageIds).toEqual(postIds.slice(0, 10));
      expect(result.cacheMissPostIds).toEqual([]);
      expect(result.nextCursor).toBeUndefined();
    });

    describe('bookmarks stream (local only)', () => {
      const bookmarkStreamId = PostStreamTypes.TIMELINE_BOOKMARKS_ALL as PostStreamId;
      const postIds = Array.from({ length: 12 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      const slice = (params: { limit: number; lastPostId?: string; streamHead?: number }) =>
        PostStreamApplication.getOrFetchStreamSlice({
          streamId: bookmarkStreamId,
          streamHead: 0,
          streamTail: 0,
          viewerId: 'user-viewer' as Pubky,
          ...params,
        });

      it('pages the row the homeserver listing wrote and never asks Nexus for it', async () => {
        const fetch = vi.spyOn(NexusPostStreamService, 'fetch');
        await PostStreamModel.create(bookmarkStreamId, postIds);
        // Old posts, bookmarked recently: the row order is bookmark order, kept as it is.
        for (let i = 0; i < postIds.length; i++) await createPostDetailWithTimestamp(postIds[i], BASE_TIMESTAMP - i);

        const first = await slice({ limit: 10 });
        const second = await slice({ limit: 10, lastPostId: first.lastRawPostId });

        expect(first).toMatchObject({ nextPageIds: postIds.slice(0, 10), cacheMissPostIds: [], reachedEnd: false });
        expect(first.nextCursor).toBeUndefined();
        expect(second).toMatchObject({ nextPageIds: postIds.slice(10), reachedEnd: true });
        expect(fetch).not.toHaveBeenCalled();
      });

      it('reports the bookmarked posts not cached yet for the caller to hydrate', async () => {
        await PostStreamModel.create(bookmarkStreamId, postIds.slice(0, 3));
        await createPostDetailWithTimestamp(postIds[1], BASE_TIMESTAMP);

        const result = await slice({ limit: 10 });

        expect(result.nextPageIds).toEqual(postIds.slice(0, 3));
        expect(result.cacheMissPostIds).toEqual([postIds[0], postIds[2]]);
        expect(result.reachedEnd).toBe(true);
      });

      it('drops collections from the page but still hydrates them, for Followed Collections', async () => {
        const collectionId = `${DEFAULT_AUTHOR}:coll-1`;
        await PostStreamModel.create(bookmarkStreamId, [collectionId, postIds[0], postIds[1]]);
        await createPostDetailWithKind(collectionId, 'collection');

        const result = await slice({ limit: 10 });

        expect(result.nextPageIds).toEqual([postIds[0], postIds[1]]);
        expect(result.cacheMissPostIds).toEqual([postIds[0], postIds[1]]);
      });

      it('resolves no Nexus resume cursor: the stream has no seam', async () => {
        await PostStreamModel.create(bookmarkStreamId, postIds);
        const readDetails = vi.spyOn(PostDetailsModel, 'findById');

        await expect(PostStreamApplication.getCachedLastPostTimestamp({ streamId: bookmarkStreamId })).resolves.toBe(0);
        expect(readDetails).not.toHaveBeenCalled();
      });

      it('ends at once without a row (no bookmarks listed yet)', async () => {
        const fetch = vi.spyOn(NexusPostStreamService, 'fetch');

        await expect(slice({ limit: 10 })).resolves.toMatchObject({ nextPageIds: [], reachedEnd: true });
        expect(fetch).not.toHaveBeenCalled();
      });

      it('answers a head poll with nothing', async () => {
        const fetch = vi.spyOn(NexusPostStreamService, 'fetch');
        await PostStreamModel.create(bookmarkStreamId, postIds);

        await expect(slice({ limit: 10, streamHead: BASE_TIMESTAMP })).resolves.toMatchObject({
          nextPageIds: [],
          cacheMissPostIds: [],
          reachedEnd: true,
        });
        expect(fetch).not.toHaveBeenCalled();
        expect(await UnreadPostStreamModel.findById(bookmarkStreamId)).toBeNull();
      });
    });

    it("a Tagged-as feed whose only domain tag is 'bookmarks' still pages Nexus", async () => {
      const page = createMockNexusPostsKeyStream(3);
      const fetch = vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(page);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId: taggedAsBookmarksStreamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId: 'user-viewer' as Pubky,
      });

      expect(fetch).toHaveBeenCalledTimes(1);
      expect(result.nextPageIds).toEqual(page.post_keys);
      expect(result.nextCursor).toBe(page.last_post_score);
    });

    it('should fetch from Nexus when cache is empty', async () => {
      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(5);
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);
      await createStreamWithPosts([]);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId: 'user-viewer' as Pubky,
      });

      expect(result.nextPageIds).toHaveLength(5);
      expectPostIds(result.nextPageIds, 1, 5);
      expect(result.nextCursor).toBe(BASE_TIMESTAMP + 4);
      expect(result.cacheMissPostIds).toHaveLength(5);
      expect(result.cacheMissPostIds).toEqual(result.nextPageIds);

      const cached = await PostStreamModel.findById(streamId);
      expect(cached?.stream).toEqual(result.nextPageIds);
    });

    it('should paginate using cursor (post_id and timestamp)', async () => {
      const initialPostIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(initialPostIds);
      await createPostDetails(initialPostIds, BASE_TIMESTAMP + 100); // cached row is newer than the page fetched below it

      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(5, 6, DEFAULT_AUTHOR, BASE_TIMESTAMP + 5);
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        lastPostId: `${DEFAULT_AUTHOR}:post-5`,
        streamTail: BASE_TIMESTAMP + 4,
        viewerId: 'user-viewer' as Pubky,
      });

      expect(result.nextPageIds).toHaveLength(5);
      expectPostIds(result.nextPageIds, 6, 5);
      expect(result.nextCursor).toBe(BASE_TIMESTAMP + 9);

      const cached = await PostStreamModel.findById(streamId);
      expect(cached?.stream).toHaveLength(10);
    });

    it('should return empty array when no more posts available', async () => {
      const postIds = [`${DEFAULT_AUTHOR}:post-1`, `${DEFAULT_AUTHOR}:post-2`];
      await createStreamWithPosts(postIds);
      await createPostDetails(postIds);
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({
        post_keys: [],
        last_post_score: 0,
      });

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        lastPostId: `${DEFAULT_AUTHOR}:post-2`,
        streamHead: 0,
        streamTail: BASE_TIMESTAMP + 1,
        viewerId: 'user-viewer' as Pubky,
      });

      expect(result.nextPageIds).toHaveLength(0);
      expect(result.cacheMissPostIds).toEqual([]);
    });

    it('should fetch from Nexus when cache has insufficient posts and combine results', async () => {
      // Create cache with only 3 posts (less than limit of 10)
      const cachedPostIds = Array.from({ length: 3 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(cachedPostIds);
      await createPostDetails(cachedPostIds, BASE_TIMESTAMP + 100); // cached row is newer than the page fetched below it

      // Mock more posts from Nexus
      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(5, 4, DEFAULT_AUTHOR, BASE_TIMESTAMP + 3);
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      // Request 10 posts, but cache only has 3
      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamTail: 0,
        streamHead: 0,
        viewerId: 'user-viewer' as Pubky,
      });

      // Should combine cached posts (3) + fetched posts (5) = 8 total
      expect(result.nextPageIds).toHaveLength(8);
      // First 3 should be from cache
      expectPostIds(result.nextPageIds.slice(0, 3), 1, 3);
      // Next 5 should be from Nexus
      expectPostIds(result.nextPageIds.slice(3, 8), 4, 5);
    });

    it('should handle error when getting timestamp from post ID', async () => {
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);

      vi.spyOn(PostDetailsModel, 'findById').mockRejectedValue(new Error('Database error'));
      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(5, 6, DEFAULT_AUTHOR, BASE_TIMESTAMP + 5);
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        lastPostId: `${DEFAULT_AUTHOR}:post-5`,
        streamTail: BASE_TIMESTAMP + 4,
        viewerId: 'user-viewer' as Pubky,
      });

      expect(result.nextPageIds).toHaveLength(5);
    });

    it('should handle when cache has exactly limit number of posts', async () => {
      const postIds = Array.from({ length: 10 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);
      await createPostDetails(postIds);

      const nexusFetchSpy = vi.spyOn(NexusPostStreamService, 'fetch');

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamTail: 0,
        streamHead: 0,
        viewerId: DEFAULT_AUTHOR,
      });

      expect(result.nextPageIds).toHaveLength(10);
      expect(result.nextPageIds).toEqual(postIds);
      expect(result.cacheMissPostIds).toEqual([]);
      // Full cache hit returns timestamp of last post for pagination cursor advancement
      expect(result.nextCursor).toBe(BASE_TIMESTAMP + 9);
      // Full cache hit should not fetch from Nexus
      expect(nexusFetchSpy).not.toHaveBeenCalled();
    });

    it('should handle when cache has posts but not enough after post_id', async () => {
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);
      await createPostDetails(postIds, BASE_TIMESTAMP + 100); // cached row is newer than the page fetched below it

      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(5, 6, DEFAULT_AUTHOR, BASE_TIMESTAMP + 5);
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        lastPostId: `${DEFAULT_AUTHOR}:post-3`,
        streamTail: BASE_TIMESTAMP + 2,
        viewerId: DEFAULT_AUTHOR,
      });

      // Cache has 2 posts after post-3: [post-4, post-5]
      // Fetches 5 more from Nexus: [post-6, post-7, post-8, post-9, post-10]
      // Total: 7 posts (2 cached + 5 fetched)
      expect(result.nextPageIds).toHaveLength(7);
      // First 2 should be from cache
      expectPostIds(result.nextPageIds.slice(0, 2), 4, 2);
      // Next 5 should be from Nexus
      expectPostIds(result.nextPageIds.slice(2, 7), 6, 5);
    });

    it('should propagate error when NexusPostStreamService.fetch fails', async () => {
      await createStreamWithPosts([]);
      vi.spyOn(NexusPostStreamService, 'fetch').mockRejectedValue(new Error('Network error'));

      await expect(
        PostStreamApplication.getOrFetchStreamSlice({
          streamId,
          limit: 10,
          streamTail: 0,
          streamHead: 0,
          viewerId: DEFAULT_AUTHOR,
        }),
      ).rejects.toThrow('Network error');
    });

    it('should propagate error when persistNewStreamChunk fails (stream write operation)', async () => {
      await createStreamWithPosts([]);
      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(5);
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);
      vi.spyOn(LocalStreamPostsService, 'persistNewStreamChunk').mockRejectedValue(
        new Error('Failed to persist stream chunk'),
      );

      await expect(
        PostStreamApplication.getOrFetchStreamSlice({
          streamId,
          limit: 10,
          streamTail: 0,
          streamHead: 0,
          viewerId: DEFAULT_AUTHOR,
        }),
      ).rejects.toThrow('Failed to persist stream chunk');
    });

    it('should propagate error when getNotPersistedPostsInCache fails (post details read operation)', async () => {
      await createStreamWithPosts([]);
      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(5);
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);
      vi.spyOn(LocalStreamPostsService, 'persistNewStreamChunk').mockResolvedValue([]);

      const findByIdsSpy = vi
        .spyOn(PostDetailsModel, 'findByIdsPreserveOrder')
        .mockRejectedValue(new Error('Database query failed'));

      await expect(
        PostStreamApplication.getOrFetchStreamSlice({
          streamId,
          limit: 10,
          streamTail: 0,
          streamHead: 0,
          viewerId: DEFAULT_AUTHOR,
        }),
      ).rejects.toThrow('Database query failed');

      findByIdsSpy.mockRestore();
    });

    it('should handle posts with different authors', async () => {
      await createStreamWithPosts([]);
      const mockNexusPostsKeyStream: NexusPostsKeyStream = {
        post_keys: ['author-1:post-1', 'author-2:post-2', 'author-1:post-3'],
        last_post_score: BASE_TIMESTAMP + 2,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);
      vi.spyOn(PostDetailsModel, 'findByIdsPreserveOrder').mockResolvedValue(Array(3).fill(undefined));

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamTail: 0,
        streamHead: 0,
        viewerId: DEFAULT_AUTHOR,
      });

      expect(result.nextPageIds).toHaveLength(3);
      expect(result.nextPageIds).toEqual(['author-1:post-1', 'author-2:post-2', 'author-1:post-3']);
    });

    it('should handle when limit is 0', async () => {
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);
      await createPostDetails(postIds);

      const nexusFetchSpy = vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({
        post_keys: [],
        last_post_score: 0,
      });

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 0,
        streamHead: 0,
        streamTail: 0,
        viewerId: DEFAULT_AUTHOR,
      });

      expect(result.nextPageIds).toHaveLength(0);
      expect(result.cacheMissPostIds).toEqual([]);
      expect(result.nextCursor).toBeUndefined();
      // Note: When limit is 0, getStreamFromCache returns empty immediately and doesn't fetch from Nexus
      expect(nexusFetchSpy).not.toHaveBeenCalled();
    });

    it('should handle when timestamp is provided but post_id is not', async () => {
      await createStreamWithPosts([]);
      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(5);
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);
      vi.spyOn(PostDetailsModel, 'findByIdsPreserveOrder').mockResolvedValue(Array(5).fill(undefined));

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: BASE_TIMESTAMP,
        viewerId: DEFAULT_AUTHOR,
      });

      expect(result.nextPageIds).toHaveLength(5);
    });

    it('should force streamTail to 0 on initial load with empty cache', async () => {
      await createStreamWithPosts([]);
      const staleStreamTail = BASE_TIMESTAMP + 100;
      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(5);
      const nexusFetchSpy = vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: staleStreamTail,
        lastPostId: undefined, // Initial load
        viewerId: DEFAULT_AUTHOR,
      });

      // Should fetch from beginning (streamTail reset to 0)
      expect(nexusFetchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          params: expect.not.objectContaining({
            start: expect.anything(),
          }),
        }),
      );
      expect(result.nextPageIds).toHaveLength(5);
    });

    it('should skip cache check for engagement streams', async () => {
      const engagementStreamId = `${StreamSorting.ENGAGEMENT}:all:all` as PostStreamId;
      const postIds = Array.from({ length: 10 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      // Create cache for engagement stream
      await PostStreamModel.create(engagementStreamId, postIds);
      await createPostDetails(postIds);

      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(5);
      const nexusFetchSpy = vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId: engagementStreamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId: DEFAULT_AUTHOR,
      });

      // Should fetch from Nexus even though cache exists
      expect(nexusFetchSpy).toHaveBeenCalled();
      expect(result.nextPageIds).toHaveLength(5);
      // Should not return cached posts (should return fetched posts from Nexus)
      expectPostIds(result.nextPageIds, 1, 5);
    });

    it('should skip cache check AND local persistence for collection item streams (skip-paginated)', async () => {
      // collection:<author>:<postId> pages by offset and Nexus returns no timestamp cursor, so the
      // timestamp-keyed local stream cache must be bypassed on both read and write. Regression guard
      // for the infinite-scroll flicker (a stuck null cursor re-served page 1 from cache forever).
      const collectionStreamId = 'collection:author-pubky:collection-post-1' as PostStreamId;
      const cachedPostIds = Array.from({ length: 10 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await PostStreamModel.create(collectionStreamId, cachedPostIds);
      await createPostDetails(cachedPostIds);

      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(5);
      const nexusFetchSpy = vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);
      const persistSpy = vi.spyOn(LocalStreamPostsService, 'persistNewStreamChunk');

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId: collectionStreamId,
        limit: 10,
        streamHead: SKIP_FETCH_NEW_POSTS,
        streamTail: 0,
        viewerId: DEFAULT_AUTHOR,
      });

      // Reads from Nexus despite the seeded cache, returning the fetched posts (not the cached ones)...
      expect(nexusFetchSpy).toHaveBeenCalled();
      expect(result.nextPageIds).toHaveLength(5);
      expectPostIds(result.nextPageIds, 1, 5);
      // ...and never writes the offset-paginated stream into the timestamp-keyed local cache.
      expect(persistSpy).not.toHaveBeenCalled();
    });

    it('re-walks the cache from the head when the anchor left the row and no visible ids are known', async () => {
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);
      await createPostDetails(postIds, BASE_TIMESTAMP + 100); // cached row is newer than the page fetched below it

      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(5, 6, DEFAULT_AUTHOR, BASE_TIMESTAMP + 5);
      const nexusFetchSpy = vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      // The anchor is gone from the row (deleted / un-bookmarked) and the caller passed no
      // visible ids: jumping to the row tail would skip every cached id, so the walk restarts
      // at the head (the caller dedupes) and tops the page up from Nexus below the row.
      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        lastPostId: `${DEFAULT_AUTHOR}:post-999`, // Not in cache
        streamTail: BASE_TIMESTAMP + 999,
        viewerId: DEFAULT_AUTHOR,
      });

      expect(nexusFetchSpy).toHaveBeenCalledTimes(1);
      expectPostIds(result.nextPageIds, 1, 10);
    });

    it('resumes after the deepest visible id when the anchor left the row (#2523)', async () => {
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);
      await createPostDetails(postIds, BASE_TIMESTAMP + 100); // cached row is newer than the page fetched below it

      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(5, 6, DEFAULT_AUTHOR, BASE_TIMESTAMP + 5);
      const nexusFetchSpy = vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      // The caller has rendered post-1..post-3 (in any order) and its raw anchor was removed
      // from the row: the walk re-anchors on post-3 instead of skipping to the tail.
      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        lastPostId: `${DEFAULT_AUTHOR}:post-999`,
        visiblePostIds: [`${DEFAULT_AUTHOR}:post-3`, `${DEFAULT_AUTHOR}:post-1`, `${DEFAULT_AUTHOR}:post-2`],
        streamTail: BASE_TIMESTAMP + 999,
        viewerId: DEFAULT_AUTHOR,
      });

      expect(nexusFetchSpy).toHaveBeenCalledTimes(1);
      expectPostIds(result.nextPageIds, 4, 7);
      // The next round resumes from the row tail after the Nexus page was appended.
      expect(result.lastRawPostId).toBe(`${DEFAULT_AUTHOR}:post-10`);
    });

    it('should deduplicate when fetched posts overlap with cached posts', async () => {
      // Cache has 3 posts: [post-1, post-2, post-3]
      const cachedPostIds = Array.from({ length: 3 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(cachedPostIds);
      await createPostDetails(cachedPostIds);

      // Nexus returns posts that overlap with cache: [post-3, post-4, post-5]
      // post-3 is already in cache, so it should be deduplicated
      const mockNexusPostsKeyStream: NexusPostsKeyStream = {
        post_keys: [
          `${DEFAULT_AUTHOR}:post-3`, // Overlap with cache
          `${DEFAULT_AUTHOR}:post-4`,
          `${DEFAULT_AUTHOR}:post-5`,
        ],
        last_post_score: BASE_TIMESTAMP + 4,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 5,
        streamTail: 0,
        streamHead: 0,
        viewerId: DEFAULT_AUTHOR,
      });

      // Should have 5 unique posts: [post-1, post-2, post-3, post-4, post-5]
      // post-3 should not be duplicated
      expect(result.nextPageIds).toHaveLength(5);
      expect(result.nextPageIds).toEqual([
        `${DEFAULT_AUTHOR}:post-1`,
        `${DEFAULT_AUTHOR}:post-2`,
        `${DEFAULT_AUTHOR}:post-3`,
        `${DEFAULT_AUTHOR}:post-4`,
        `${DEFAULT_AUTHOR}:post-5`,
      ]);
      // Verify no duplicates
      expect(new Set(result.nextPageIds).size).toBe(5);
    });

    it('should handle error when getting timestamp from last cached post fails', async () => {
      // Cache has 3 posts: [post-1, post-2, post-3]
      const cachedPostIds = Array.from({ length: 3 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(cachedPostIds);
      await createPostDetails(cachedPostIds, BASE_TIMESTAMP + 100); // cached row is newer than the page fetched below it

      // Mock error when getting last post details
      vi.spyOn(PostDetailsModel, 'findById').mockRejectedValueOnce(new Error('Database error'));

      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(5, 4, DEFAULT_AUTHOR, BASE_TIMESTAMP + 3);
      const nexusFetchSpy = vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: BASE_TIMESTAMP + 100, // Original streamTail
        viewerId: DEFAULT_AUTHOR,
      });

      // Should still fetch and combine successfully
      // Should use original streamTail when error occurs
      expect(nexusFetchSpy).toHaveBeenCalled();
      expect(result.nextPageIds).toHaveLength(8); // 3 cached + 5 fetched
      // First 3 should be from cache
      expectPostIds(result.nextPageIds.slice(0, 3), 1, 3);
      // Next 5 should be from Nexus
      expectPostIds(result.nextPageIds.slice(3, 8), 4, 5);
    });

    it('should combine cached + fetched posts correctly with proper order and completeness', async () => {
      // Cache has 2 posts: [post-1, post-2]
      const cachedPostIds = Array.from({ length: 2 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(cachedPostIds);
      await createPostDetails(cachedPostIds);

      // Request 5 posts, cache has 2, so fetch 3 more
      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(3, 3, DEFAULT_AUTHOR, BASE_TIMESTAMP + 2);
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 5,
        streamHead: 0,
        streamTail: 0,
        viewerId: DEFAULT_AUTHOR,
      });

      // Should combine: 2 cached + 3 fetched = 5 total
      expect(result.nextPageIds).toHaveLength(5);
      // Verify order: cached posts first, then fetched posts
      expect(result.nextPageIds).toEqual([
        `${DEFAULT_AUTHOR}:post-1`,
        `${DEFAULT_AUTHOR}:post-2`,
        `${DEFAULT_AUTHOR}:post-3`,
        `${DEFAULT_AUTHOR}:post-4`,
        `${DEFAULT_AUTHOR}:post-5`,
      ]);
      // Verify completeness: all posts are present
      expectPostIds(result.nextPageIds.slice(0, 2), 1, 2); // Cached
      expectPostIds(result.nextPageIds.slice(2, 5), 3, 3); // Fetched
    });

    it('should return empty array when lastPostId is at end of cache', async () => {
      // Cache has 5 posts: [post-1, post-2, post-3, post-4, post-5]
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);
      await createPostDetails(postIds, BASE_TIMESTAMP + 100); // cached row is newer than the page fetched below it

      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(5, 6, DEFAULT_AUTHOR, BASE_TIMESTAMP + 5);
      const nexusFetchSpy = vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      // lastPostId is the last post in cache (post-5)
      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        lastPostId: `${DEFAULT_AUTHOR}:post-5`, // Last post in cache
        streamTail: BASE_TIMESTAMP + 4,
        viewerId: DEFAULT_AUTHOR,
      });

      // getStreamFromCache should return empty (no posts after lastPostId)
      // Should fallback to Nexus fetch
      expect(nexusFetchSpy).toHaveBeenCalled();
      expect(result.nextPageIds).toHaveLength(5);
      expectPostIds(result.nextPageIds, 6, 5);
    });

    it('should return partial cache when fewer posts than limit (no lastPostId)', async () => {
      // Cache has only 3 posts, but request limit is 10
      const postIds = Array.from({ length: 3 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);
      await createPostDetails(postIds);

      const mockNexusPostsKeyStream = createMockNexusPostsKeyStream(7, 4, DEFAULT_AUTHOR, BASE_TIMESTAMP + 3);
      const nexusFetchSpy = vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId: DEFAULT_AUTHOR,
      });

      // getStreamFromCache should return all 3 cached posts (fewer than limit)
      // Should trigger partial cache hit and fetch remaining 7 from Nexus
      // Result should be 3 cached + 7 fetched = 10 total
      expect(nexusFetchSpy).toHaveBeenCalled();
      expect(result.nextPageIds).toHaveLength(10);
      // First 3 should be from cache
      expectPostIds(result.nextPageIds.slice(0, 3), 1, 3);
      // Next 7 should be from Nexus
      expectPostIds(result.nextPageIds.slice(3, 10), 4, 7);
    });

    it('starts loading the originals of reposts served from cache (full cache hit)', async () => {
      const repostAuthor = 'reposter-user';
      const originalAuthor = 'original-author';
      const originalPostId = 'original-post-123';
      const originalPostUri = `pubky://${originalAuthor}/pub/pubky.app/posts/${originalPostId}`;
      const originalPostCompositeId = `${originalAuthor}:${originalPostId}`;
      const repostCompositeId = `${repostAuthor}:repost-1`;

      // Create a repost in the stream cache (full cache hit scenario)
      await createStreamWithPosts([repostCompositeId]);

      // Create the repost's details in cache
      await PostDetailsModel.create({
        id: repostCompositeId,
        content: 'This is a repost',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP,
        uri: `pubky://${repostAuthor}/pub/pubky.app/posts/repost-1`,
        attachments: null,
      });

      // Create the repost's relationships in cache (marking it as a repost)
      await PostRelationshipsModel.table.put({
        id: repostCompositeId,
        replied: null,
        reposted: originalPostUri,
        mentioned: [],
      });

      // DO NOT create the original post in cache - this is the bug scenario
      // The original post is missing from cache

      // Mock the Nexus API to return the original post when fetched
      const originalNexusPost = createMockNexusPost(originalPostId, originalAuthor, BASE_TIMESTAMP - 1000);
      const fetchByIdsSpy = vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue([originalNexusPost]);

      // Mock other dependencies
      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue([{ id: originalAuthor } as UserDetailsModelSchema]);

      // Mock that original post is NOT in local DB
      vi.spyOn(LocalStreamPostsService, 'getNotPersistedPostsInCache').mockResolvedValue([originalPostCompositeId]);

      // Call getOrFetchStreamSlice - should return repost from cache (full cache hit)
      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 1,
        streamHead: 0,
        streamTail: 0,
        viewerId: 'viewer-user' as Pubky,
      });

      // Verify we got the repost from cache
      expect(result.nextPageIds).toEqual([repostCompositeId]);
      // This is a full cache hit, so cacheMissPostIds should be empty for the stream posts
      expect(result.cacheMissPostIds).toEqual([]);

      // The original is asked for even though cacheMissPostIds is empty (the repost was served
      // from cache, its original was not), behind the page
      await vi.waitFor(() =>
        expect(fetchByIdsSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            post_ids: expect.arrayContaining([originalPostCompositeId]),
          }),
        ),
      );
    });
  });

  describe('getCachedLastPostTimestamp', () => {
    it('should return 0 when stream does not exist', async () => {
      const result = await PostStreamApplication.getCachedLastPostTimestamp({ streamId });

      expect(result).toBe(0);
    });

    it('returns the persisted Nexus cursor when the row carries one, ignoring post timestamps', async () => {
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createPostDetails(postIds);
      await LocalStreamPostsService.persistNewStreamChunk({ streamId, stream: postIds, tailCursor: 4242 });

      const result = await PostStreamApplication.getCachedLastPostTimestamp({ streamId });

      expect(result).toBe(4242);
    });

    it('should return 0 when stream is empty', async () => {
      await createStreamWithPosts([]);

      const result = await PostStreamApplication.getCachedLastPostTimestamp({ streamId });

      expect(result).toBe(0);
    });

    it('should return timestamp of last post with details', async () => {
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);
      await createPostDetails(postIds);

      const result = await PostStreamApplication.getCachedLastPostTimestamp({ streamId });

      // Last post is post-5, which has timestamp BASE_TIMESTAMP + 4
      expect(result).toBe(BASE_TIMESTAMP + 4);
    });

    it('should iterate backwards when last post has no details', async () => {
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);
      // Only create details for first 3 posts (post-1, post-2, post-3)
      await createPostDetails(postIds.slice(0, 3));

      const result = await PostStreamApplication.getCachedLastPostTimestamp({ streamId });

      // Should find post-3 (3rd from end), which has timestamp BASE_TIMESTAMP + 2
      expect(result).toBe(BASE_TIMESTAMP + 2);
    });

    it('should return 0 when no posts have details', async () => {
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);
      // Don't create any post details

      const result = await PostStreamApplication.getCachedLastPostTimestamp({ streamId });

      expect(result).toBe(0);
    });

    it('should handle database errors gracefully', async () => {
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);
      vi.spyOn(PostStreamModel, 'findById').mockRejectedValue(new Error('Database error'));

      const result = await PostStreamApplication.getCachedLastPostTimestamp({ streamId });

      expect(result).toBe(0);
    });
  });

  describe.each(['missing', 'original'] as const)('%s post attachment hydration', (source) => {
    const postId = 'user-1:post-1';
    const hydrate = (isCurrent?: () => boolean) =>
      source === 'missing'
        ? PostStreamApplication.fetchMissingPostsFromNexus({ cacheMissPostIds: [postId], isCurrent })
        : PostStreamApplication.fetchOriginalPostsByUris({
            repostedUris: ['pubky://user-1/pub/pubky.app/posts/post-1'],
            isCurrent,
          });

    beforeEach(() => {
      vi.spyOn(LocalTagCacheService, 'captureRevisions').mockResolvedValue(new Map([[postId, null]]));
      vi.spyOn(LocalStreamPostsService, 'getNotPersistedPostsInCache').mockResolvedValue([postId]);
      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(createMockNexusPosts(1));
      vi.spyOn(LocalStreamPostsService, 'persistPosts').mockResolvedValue(undefined);
      vi.spyOn(FileApplication, 'fetchFilesForPosts').mockResolvedValue(undefined);
      vi.spyOn(UserDetailsModel, 'findByIdsPreserveOrder').mockResolvedValue([createMockNexusUser().details]);
    });

    it('fetches the batch file metadata in one call before the posts are persisted', async () => {
      const posts = createMockNexusPosts(3);
      vi.mocked(NexusPostStreamService.fetchByIds).mockResolvedValue(posts);

      await hydrate();

      expect(FileApplication.fetchFilesForPosts).toHaveBeenCalledExactlyOnceWith(posts);
      expect(LocalStreamPostsService.persistPosts).toHaveBeenCalledWith({
        posts,
        tagGuard: expect.objectContaining({ revisions: new Map([[postId, null]]) }),
      });
    });

    it('leaves post details and TTL unpublished after a file write failure, allowing retry', async () => {
      vi.mocked(FileApplication.fetchFilesForPosts).mockRejectedValueOnce(
        Err.database(DatabaseErrorCode.WRITE_FAILED, 'File storage unavailable', {
          service: ErrorService.Local,
          operation: 'createMany',
        }),
      );

      const result = await hydrate();

      if (source === 'missing') expect(result).toBe(false);
      expect(LocalStreamPostsService.persistPosts).not.toHaveBeenCalled();
      expect(UserDetailsModel.findByIdsPreserveOrder).not.toHaveBeenCalled();

      await hydrate();

      expect(FileApplication.fetchFilesForPosts).toHaveBeenCalledTimes(2);
      expect(LocalStreamPostsService.persistPosts).toHaveBeenCalledOnce();
      expect(UserDetailsModel.findByIdsPreserveOrder).toHaveBeenCalledOnce();
    });

    it('does not publish posts while attachment persistence is pending or after the session changes', async () => {
      const files = Promise.withResolvers<void>();
      vi.mocked(FileApplication.fetchFilesForPosts).mockReturnValueOnce(files.promise);
      let current = true;
      const hydration = hydrate(() => current);
      await vi.waitFor(() => expect(FileApplication.fetchFilesForPosts).toHaveBeenCalledOnce());
      expect(LocalStreamPostsService.persistPosts).not.toHaveBeenCalled();

      current = false;
      files.resolve();
      const result = await hydration;

      if (source === 'missing') expect(result).toBe(false);
      expect(LocalStreamPostsService.persistPosts).not.toHaveBeenCalled();
      expect(UserDetailsModel.findByIdsPreserveOrder).not.toHaveBeenCalled();
    });
  });

  describe('fetchMissingPostsFromNexus', () => {
    const viewerId = 'user-viewer' as Pubky;

    it('should fetch and persist posts when postBatch exists, reporting success', async () => {
      const { cacheMissPostIds, mockNexusPosts } = createTestData(2);
      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue(mockAllUsersCached(2));

      const fetchPostsByIdsSpy = vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(mockNexusPosts);

      const hydrated = await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(fetchPostsByIdsSpy).toHaveBeenCalledWith({
        post_ids: cacheMissPostIds,
        viewer_id: viewerId,
      });
      expect(mocks.persistPosts).toHaveBeenCalledWith({
        posts: mockNexusPosts,
        tagGuard: expect.objectContaining({ revisions: expect.any(Map) }),
      });
      expect(mocks.fetchFilesForPosts).toHaveBeenCalledWith(mockNexusPosts);
      expect(hydrated).toBe(true);
    });

    it('reports failure without throwing when the by_ids fetch rejects', async () => {
      // Fail-open streams render what the cache has; callers with strict
      // post-hydration filtering must be able to tell "hydration failed"
      // apart from "hydrated, genuinely no results".
      const { cacheMissPostIds } = createTestData(2);
      setupDefaultMocks();
      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockRejectedValue(new Error('network down'));

      const hydrated = await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(hydrated).toBe(false);
    });

    it('rejects with the original AppError when the caller fails on hydration errors', async () => {
      // The caller chains its own error to this one, so the captured root is not reported twice.
      const { cacheMissPostIds } = createTestData(2);
      setupDefaultMocks();
      const failure = Err.database(DatabaseErrorCode.WRITE_FAILED, 'Post storage unavailable', {
        service: ErrorService.Local,
        operation: 'persistPosts',
      });
      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockRejectedValue(failure);

      await expect(
        PostStreamApplication.fetchMissingPostsFromNexus({ cacheMissPostIds, viewerId, throwOnFailure: true }),
      ).rejects.toBe(failure);
    });

    it('normalizes an unknown failure to an AppError when the caller fails on hydration errors', async () => {
      const { cacheMissPostIds } = createTestData(2);
      setupDefaultMocks();
      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockRejectedValue(new TypeError('network down'));

      await expect(
        PostStreamApplication.fetchMissingPostsFromNexus({ cacheMissPostIds, viewerId, throwOnFailure: true }),
      ).rejects.toMatchObject({
        service: ErrorService.Local,
        operation: 'PostStreamApplication.fetchMissingPostsFromNexus',
        message: 'network down',
      });
    });

    it('still resolves false for a changed viewer session when the caller fails on hydration errors', async () => {
      const { cacheMissPostIds } = createTestData(2);
      setupDefaultMocks();
      const fetchPostsByIdsSpy = vi.spyOn(NexusPostStreamService, 'fetchByIds');

      const hydrated = await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
        isCurrent: () => false,
        throwOnFailure: true,
      });

      expect(hydrated).toBe(false);
      expect(fetchPostsByIdsSpy).not.toHaveBeenCalled();
    });

    it('reports no hydration when the viewer session changes while authors are fetched', async () => {
      // The posts persist, but their authors stop early for the old session.
      const { cacheMissPostIds, mockNexusPosts } = createTestData(1);
      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue([undefined]);
      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(mockNexusPosts);
      let current = true;
      const fetchUsersByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds').mockImplementation(async () => {
        current = false;
        return [];
      });

      const hydrated = await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
        isCurrent: () => current,
        throwOnFailure: true,
      });

      expect(fetchUsersByIdsSpy).toHaveBeenCalled();
      expect(hydrated).toBe(false);
    });

    it('should fetch and persist users when cacheMissUserIds exist', async () => {
      const { cacheMissPostIds, mockNexusPosts } = createTestData(1);
      const mockNexusUsers = [createMockNexusUser(DEFAULT_AUTHOR)];
      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue([undefined]);

      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(mockNexusPosts);
      const fetchUsersByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue(mockNexusUsers);

      const persistUsersSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers').mockResolvedValue([]);

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(fetchUsersByIdsSpy).toHaveBeenCalledWith({
        user_ids: [DEFAULT_AUTHOR],
        viewer_id: viewerId,
      });
      expect(persistUsersSpy).toHaveBeenCalledWith(
        mockNexusUsers,
        expect.objectContaining({ revisions: expect.any(Map), viewerId }),
      );
    });

    it('should handle when userBatch is null/undefined', async () => {
      const { cacheMissPostIds, mockNexusPosts } = createTestData(1);
      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue([undefined]);

      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(mockNexusPosts);
      vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue(asInvalid<NexusUser[]>(undefined));

      const persistUsersSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers').mockResolvedValue([]);

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(persistUsersSpy).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({ revisions: expect.any(Map), viewerId }),
      );
    });

    it('should not fetch users when all users are already cached', async () => {
      const { cacheMissPostIds, mockNexusPosts } = createTestData(1);
      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue(mockAllUsersCached(1));

      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(mockNexusPosts);
      const fetchUsersByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds');

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(fetchUsersByIdsSpy).not.toHaveBeenCalled();
    });

    it('should refetch an author who has details cached but no relationship when a viewer is present', async () => {
      const { cacheMissPostIds, mockNexusPosts } = createTestData(1);
      const mockNexusUsers = [createMockNexusUser(DEFAULT_AUTHOR)];
      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue(mockAllUsersCached(1));
      mocks.getUserRelationships.mockResolvedValue([]);

      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(mockNexusPosts);
      const fetchUsersByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue(mockNexusUsers);
      const persistUsersSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers').mockResolvedValue([]);

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(fetchUsersByIdsSpy).toHaveBeenCalledWith({
        user_ids: [DEFAULT_AUTHOR],
        viewer_id: viewerId,
      });
      expect(persistUsersSpy).toHaveBeenCalledWith(
        mockNexusUsers,
        expect.objectContaining({ revisions: expect.any(Map), viewerId }),
      );
    });

    it('should handle when cacheMissPostIds is empty array', async () => {
      const cacheMissPostIds: string[] = [];
      const mocks = setupDefaultMocks();

      const fetchPostsByIdsSpy = vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue([]);

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(fetchPostsByIdsSpy).toHaveBeenCalledWith({
        post_ids: [],
        viewer_id: viewerId,
      });
      expect(mocks.persistPosts).toHaveBeenCalledWith({
        posts: [],
        tagGuard: expect.objectContaining({ revisions: expect.any(Map) }),
      });
    });

    it('should handle when postBatch is empty array', async () => {
      const { cacheMissPostIds } = createTestData(1);
      const mocks = setupDefaultMocks();

      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue([]);

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(mocks.persistPosts).toHaveBeenCalledWith({
        posts: [],
        tagGuard: expect.objectContaining({ revisions: expect.any(Map) }),
      });
    });

    it('should handle when userBatch is empty array', async () => {
      const { cacheMissPostIds, mockNexusPosts } = createTestData(1);
      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue([undefined]);

      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(mockNexusPosts);
      vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([]);

      const persistUsersSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers');

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(persistUsersSpy).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ revisions: expect.any(Map), viewerId }),
      );
    });

    it('should handle error gracefully when NexusPostStreamService.fetchByIds fails', async () => {
      const { cacheMissPostIds } = createTestData(1);
      const fetchPostsByIdsSpy = vi
        .spyOn(NexusPostStreamService, 'fetchByIds')
        .mockRejectedValue(new Error('Network error'));

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(fetchPostsByIdsSpy).toHaveBeenCalled();
    });

    it('should handle error gracefully when persistPosts fails', async () => {
      const { cacheMissPostIds, mockNexusPosts } = createTestData(1);
      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(mockNexusPosts);
      vi.spyOn(LocalStreamPostsService, 'persistPosts').mockRejectedValue(new Error('Failed to persist posts'));

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(LocalStreamPostsService.persistPosts).toHaveBeenCalled();
    });

    it('should handle error gracefully when file persistence fails', async () => {
      const { cacheMissPostIds, mockNexusPosts } = createTestData(1);
      mockNexusPosts[0].details.attachments = ['pubky://user-1/pub/pubky.app/files/file-1'];
      const fetchPostsByIdsSpy = vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(mockNexusPosts);
      const persistPostsSpy = vi.spyOn(LocalStreamPostsService, 'persistPosts').mockResolvedValue(undefined);
      const fetchFilesSpy = vi
        .spyOn(FileApplication, 'fetchFilesForPosts')
        .mockRejectedValue(new Error('Failed to persist files'));

      const getUserDetailsSpy = vi.spyOn(UserDetailsModel, 'findByIdsPreserveOrder');
      const persistUsersSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers');

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(fetchFilesSpy).toHaveBeenCalledWith(mockNexusPosts);
      expect(persistPostsSpy).not.toHaveBeenCalled();
      expect(fetchPostsByIdsSpy).toHaveBeenCalledTimes(1);
      expect(getUserDetailsSpy).not.toHaveBeenCalled();
      expect(persistUsersSpy).not.toHaveBeenCalled();
    });

    it('should handle error gracefully when NexusUserStreamService.fetchByIds fails', async () => {
      const { cacheMissPostIds, mockNexusPosts } = createTestData(1);
      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue([undefined]);

      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(mockNexusPosts);
      const fetchUsersByIdsSpy = vi
        .spyOn(NexusUserStreamService, 'fetchByIds')
        .mockRejectedValue(new Error('Network error fetching users'));

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(fetchUsersByIdsSpy).toHaveBeenCalled();
    });

    it('should handle error gracefully when persistUsers fails', async () => {
      const { cacheMissPostIds, mockNexusPosts } = createTestData(1);
      const mockNexusUsers = [createMockNexusUser(DEFAULT_AUTHOR)];
      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue([undefined]);

      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(mockNexusPosts);
      vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue(mockNexusUsers);

      vi.spyOn(LocalStreamUsersService, 'persistUsers').mockRejectedValue(new Error('Failed to persist users'));

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(LocalStreamUsersService.persistUsers).toHaveBeenCalled();
    });

    it('should handle multiple posts with same author', async () => {
      const { cacheMissPostIds, mockNexusPosts } = createTestData(2);
      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue(mockAllUsersCached(2));

      const fetchPostsByIdsSpy = vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(mockNexusPosts);
      const fetchUsersByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds');
      const persistUsersSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers');

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(fetchPostsByIdsSpy).toHaveBeenCalledTimes(1);
      expect(fetchUsersByIdsSpy).not.toHaveBeenCalled();
      expect(persistUsersSpy).not.toHaveBeenCalled();
    });

    it('should handle posts with different authors', async () => {
      const cacheMissPostIds = [`author-1:post-1`, `author-2:post-2`];
      const mockNexusPosts: NexusPost[] = [
        createMockNexusPost('post-1', 'author-1', BASE_TIMESTAMP),
        createMockNexusPost('post-2', 'author-2', BASE_TIMESTAMP + 1),
      ];
      const mockNexusUsers = [createMockNexusUser('author-1'), createMockNexusUser('author-2')];
      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue([undefined, undefined]);

      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(mockNexusPosts);
      const fetchUsersByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue(mockNexusUsers);

      const persistUsersSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers').mockResolvedValue([]);

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(fetchUsersByIdsSpy).toHaveBeenCalled();
      expect(persistUsersSpy).toHaveBeenCalledWith(
        mockNexusUsers,
        expect.objectContaining({ revisions: expect.any(Map), viewerId }),
      );
    });

    it('should handle when getNotPersistedUsersInCache returns partial users', async () => {
      const cacheMissPostIds = [`author-1:post-1`, `author-2:post-2`];
      const mockNexusPosts: NexusPost[] = [
        createMockNexusPost('post-1', 'author-1', BASE_TIMESTAMP),
        createMockNexusPost('post-2', 'author-2', BASE_TIMESTAMP + 1),
      ];
      const mockNexusUsers = [createMockNexusUser('author-2')];
      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue([{ id: 'author-1' } as UserDetailsModelSchema, undefined]);

      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(mockNexusPosts);
      const fetchUsersByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue(mockNexusUsers);

      const persistUsersSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers').mockResolvedValue([]);

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(fetchUsersByIdsSpy).toHaveBeenCalledWith({
        user_ids: ['author-2'],
        viewer_id: viewerId,
      });
      expect(persistUsersSpy).toHaveBeenCalledWith(
        mockNexusUsers,
        expect.objectContaining({ revisions: expect.any(Map), viewerId }),
      );
    });

    it('should handle error gracefully when getNotPersistedUsersInCache fails', async () => {
      const { cacheMissPostIds, mockNexusPosts } = createTestData(1);
      setupDefaultMocks();

      vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValue(mockNexusPosts);
      vi.spyOn(UserDetailsModel, 'findByIdsPreserveOrder').mockRejectedValue(new Error('Database query failed'));

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      expect(UserDetailsModel.findByIdsPreserveOrder).toHaveBeenCalled();
    });

    it('reports the page hydrated before the originals of its reposts answer, and still asks for them', async () => {
      const repostAuthor = 'reposter-user';
      const originalAuthor = 'original-author';
      const originalPostUri = `pubky://${originalAuthor}/pub/pubky.app/posts/original-post`;
      const originalPostCompositeId = `${originalAuthor}:original-post`;

      // Create a repost that references an original post
      const repostNexusPost = createMockNexusPost('repost-1', repostAuthor, BASE_TIMESTAMP, {
        relationships: {
          replied: null,
          reposted: originalPostUri,
          mentioned: [],
        },
      });

      // Original post that will be fetched
      const originalNexusPost = createMockNexusPost('original-post', originalAuthor, BASE_TIMESTAMP - 1000);

      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue([{ id: repostAuthor } as UserDetailsModelSchema]);

      // The original answers only when the test says so
      const originalResponse = Promise.withResolvers<NexusPost[]>();
      const fetchPostsByIdsSpy = vi
        .spyOn(NexusPostStreamService, 'fetchByIds')
        .mockResolvedValueOnce([repostNexusPost]) // fetchMissingPostsFromNexus: posts
        .mockReturnValueOnce(originalResponse.promise); // fetchOriginalPostsByUris: original posts

      // Mock user fetching service for original post's author
      vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([createMockNexusUser(originalAuthor)]);

      // Mock that original post is NOT in cache (needs to be fetched)
      vi.spyOn(LocalStreamPostsService, 'getNotPersistedPostsInCache').mockResolvedValueOnce([originalPostCompositeId]);
      const persistSpy = mocks.persistPosts;

      await expect(
        PostStreamApplication.fetchMissingPostsFromNexus({
          cacheMissPostIds: [`${repostAuthor}:repost-1`],
          viewerId,
        }),
      ).resolves.toBe(true);

      await vi.waitFor(() =>
        expect(fetchPostsByIdsSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            post_ids: expect.arrayContaining([originalPostCompositeId]),
          }),
        ),
      );
      expect(persistSpy).toHaveBeenCalledTimes(1);

      originalResponse.resolve([originalNexusPost]);
      await vi.waitFor(() =>
        expect(persistSpy).toHaveBeenLastCalledWith(expect.objectContaining({ posts: [originalNexusPost] })),
      );
    });

    it('should not fetch original posts when they are already in local DB', async () => {
      const repostAuthor = 'reposter-user';
      const originalAuthor = 'original-author';
      const originalPostUri = `pubky://${originalAuthor}/pub/pubky.app/posts/original-post`;

      // Create a repost that references an original post
      const repostNexusPost = createMockNexusPost('repost-1', repostAuthor, BASE_TIMESTAMP, {
        relationships: {
          replied: null,
          reposted: originalPostUri,
          mentioned: [],
        },
      });

      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue([{ id: repostAuthor } as UserDetailsModelSchema]);

      const fetchPostsByIdsSpy = vi
        .spyOn(NexusPostStreamService, 'fetchByIds')
        .mockResolvedValueOnce([repostNexusPost]);

      // Mock that original post IS in cache (no need to fetch)
      vi.spyOn(LocalStreamPostsService, 'getNotPersistedPostsInCache').mockResolvedValueOnce([]);

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds: [`${repostAuthor}:repost-1`],
        viewerId,
      });

      // Should only have called fetchByIds once (for the repost, not for original)
      expect(fetchPostsByIdsSpy).toHaveBeenCalledTimes(1);
    });

    it('should not fetch original posts when there are no reposts', async () => {
      const { cacheMissPostIds, mockNexusPosts } = createTestData(2);

      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue(mockAllUsersCached(2));

      const fetchPostsByIdsSpy = vi.spyOn(NexusPostStreamService, 'fetchByIds').mockResolvedValueOnce(mockNexusPosts);

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds,
        viewerId,
      });

      // Should only have called fetchByIds once (for the posts, not for any originals)
      expect(fetchPostsByIdsSpy).toHaveBeenCalledTimes(1);
    });

    it('should handle error gracefully when fetching original posts fails', async () => {
      const repostAuthor = 'reposter-user';
      const originalAuthor = 'original-author';
      const originalPostUri = `pubky://${originalAuthor}/pub/pubky.app/posts/original-post`;
      const originalPostCompositeId = `${originalAuthor}:original-post`;

      const repostNexusPost = createMockNexusPost('repost-1', repostAuthor, BASE_TIMESTAMP, {
        relationships: {
          replied: null,
          reposted: originalPostUri,
          mentioned: [],
        },
      });

      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue([{ id: repostAuthor } as UserDetailsModelSchema]);

      const fetchPostsByIdsSpy = vi
        .spyOn(NexusPostStreamService, 'fetchByIds')
        .mockResolvedValueOnce([repostNexusPost]) // fetchMissingPostsFromNexus: posts
        .mockRejectedValueOnce(new Error('Failed to fetch original posts')); // fetchOriginalPostsByUris fails

      vi.spyOn(LocalStreamPostsService, 'getNotPersistedPostsInCache').mockResolvedValueOnce([originalPostCompositeId]);

      // The page's own hydration succeeds; the failed original is left to its card
      await expect(
        PostStreamApplication.fetchMissingPostsFromNexus({
          cacheMissPostIds: [`${repostAuthor}:repost-1`],
          viewerId,
        }),
      ).resolves.toBe(true);
      await vi.waitFor(() => expect(fetchPostsByIdsSpy).toHaveBeenCalledTimes(2));
    });

    it('should handle multiple reposts with different original posts', async () => {
      const repostAuthor = 'reposter-user';
      const originalAuthor1 = 'original-author-1';
      const originalAuthor2 = 'original-author-2';
      const originalPostUri1 = `pubky://${originalAuthor1}/pub/pubky.app/posts/original-1`;
      const originalPostUri2 = `pubky://${originalAuthor2}/pub/pubky.app/posts/original-2`;

      const repostNexusPosts = [
        createMockNexusPost('repost-1', repostAuthor, BASE_TIMESTAMP, {
          relationships: { replied: null, reposted: originalPostUri1, mentioned: [] },
        }),
        createMockNexusPost('repost-2', repostAuthor, BASE_TIMESTAMP + 1, {
          relationships: { replied: null, reposted: originalPostUri2, mentioned: [] },
        }),
      ];

      const originalNexusPosts = [
        createMockNexusPost('original-1', originalAuthor1, BASE_TIMESTAMP - 1000),
        createMockNexusPost('original-2', originalAuthor2, BASE_TIMESTAMP - 2000),
      ];

      const mocks = setupDefaultMocks();
      mocks.getUserDetails.mockResolvedValue([{ id: repostAuthor } as UserDetailsModelSchema]);

      const fetchPostsByIdsSpy = vi
        .spyOn(NexusPostStreamService, 'fetchByIds')
        .mockResolvedValueOnce(repostNexusPosts)
        .mockResolvedValueOnce(originalNexusPosts);

      vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([
        createMockNexusUser(originalAuthor1),
        createMockNexusUser(originalAuthor2),
      ]);

      vi.spyOn(LocalStreamPostsService, 'getNotPersistedPostsInCache').mockResolvedValueOnce([
        `${originalAuthor1}:original-1`,
        `${originalAuthor2}:original-2`,
      ]);

      await PostStreamApplication.fetchMissingPostsFromNexus({
        cacheMissPostIds: [`${repostAuthor}:repost-1`, `${repostAuthor}:repost-2`],
        viewerId,
      });

      // Should have fetched both original posts
      await vi.waitFor(() =>
        expect(fetchPostsByIdsSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            post_ids: expect.arrayContaining([`${originalAuthor1}:original-1`, `${originalAuthor2}:original-2`]),
          }),
        ),
      );
    });
  });

  describe('fetchMissingPostsInBatches', () => {
    const viewerId = 'user-viewer' as Pubky;
    const isCurrent = () => true;
    const cacheMissPostIds = Array.from({ length: NEXUS_STREAM_MAX_LIMIT * 2 + 1 }, (_, index) => `author:${index}`);
    const batches = [
      cacheMissPostIds.slice(0, NEXUS_STREAM_MAX_LIMIT),
      cacheMissPostIds.slice(NEXUS_STREAM_MAX_LIMIT, NEXUS_STREAM_MAX_LIMIT * 2),
      cacheMissPostIds.slice(NEXUS_STREAM_MAX_LIMIT * 2),
    ];

    it('hydrates the posts in batches of the Nexus limit, in order, under the same viewer guard', async () => {
      const hydrate = vi.spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus').mockResolvedValue(true);

      const hydrated = await PostStreamApplication.fetchMissingPostsInBatches({
        cacheMissPostIds,
        viewerId,
        isCurrent,
      });

      expect(hydrated).toBe(true);
      expect(hydrate.mock.calls.map(([params]) => params)).toEqual(
        batches.map((batch) => ({ cacheMissPostIds: batch, viewerId, isCurrent })),
      );
    });

    it('ends at the first batch that does not hydrate', async () => {
      const hydrate = vi
        .spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus')
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);

      const hydrated = await PostStreamApplication.fetchMissingPostsInBatches({
        cacheMissPostIds,
        viewerId,
        isCurrent,
      });

      expect(hydrated).toBe(false);
      expect(hydrate).toHaveBeenCalledTimes(2);
    });

    it('asks for nothing without ids', async () => {
      const hydrate = vi.spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus');

      await expect(
        PostStreamApplication.fetchMissingPostsInBatches({ cacheMissPostIds: [], viewerId, isCurrent }),
      ).resolves.toBe(true);
      expect(hydrate).not.toHaveBeenCalled();
    });
  });

  describe('getStreamHead', () => {
    it('should return stream head timestamp when stream exists with posts', async () => {
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);
      await createPostDetails(postIds);

      const result = await PostStreamApplication.getStreamHead({ streamId });

      // Should return the timestamp of the first post (head of stream)
      expect(result).toBe(BASE_TIMESTAMP);
    });

    it('should return stream head timestamp from unread stream when it exists', async () => {
      const unreadPostIds = Array.from({ length: 2 }, (_, i) => `${DEFAULT_AUTHOR}:unread-${i + 1}`);
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);

      // Create unread stream (should take precedence)
      await UnreadPostStreamModel.create(streamId, unreadPostIds);
      await createPostDetails(unreadPostIds);

      // Create post stream
      await createStreamWithPosts(postIds);
      await createPostDetails(postIds);

      const result = await PostStreamApplication.getStreamHead({ streamId });

      // Should return timestamp from unread stream head (first unread post)
      expect(result).toBe(BASE_TIMESTAMP);
    });

    it('should return FORCE_FETCH_NEW_POSTS when stream does not exist', async () => {
      const result = await PostStreamApplication.getStreamHead({ streamId });

      expect(result).toBe(FORCE_FETCH_NEW_POSTS);
    });

    it('should return SKIP_FETCH_NEW_POSTS when stream exists but head post has no details', async () => {
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);
      // Don't create post details

      const result = await PostStreamApplication.getStreamHead({ streamId });

      expect(result).toBe(SKIP_FETCH_NEW_POSTS);
    });

    it('should handle errors from underlying service gracefully', async () => {
      const getStreamHeadSpy = vi
        .spyOn(LocalStreamPostsService, 'getStreamHead')
        .mockRejectedValue(new Error('Database error'));

      await expect(PostStreamApplication.getStreamHead({ streamId })).rejects.toThrow('Database error');

      expect(getStreamHeadSpy).toHaveBeenCalledWith({ streamId });
    });

    it('should pass streamId parameter correctly to underlying service', async () => {
      const customStreamId = PostStreamTypes.TIMELINE_FOLLOWING_ALL as PostStreamId;
      const expectedTimestamp = BASE_TIMESTAMP + 50;

      const getStreamHeadSpy = vi.spyOn(LocalStreamPostsService, 'getStreamHead').mockResolvedValue(expectedTimestamp);

      const result = await PostStreamApplication.getStreamHead({ streamId: customStreamId });

      expect(getStreamHeadSpy).toHaveBeenCalledWith({ streamId: customStreamId });
      expect(result).toBe(expectedTimestamp);
    });
  });

  describe('prepareStreamForInitialLoad', () => {
    it('should clear pagination queue before preparing the stream', async () => {
      const removeSpy = vi.spyOn(postStreamQueue, 'remove');

      await PostStreamApplication.prepareStreamForInitialLoad({ streamId });

      expect(removeSpy).toHaveBeenCalledWith(streamId);
    });

    it('keeps an aged main row for the first paint, drops its unread row, and says it is aged', async () => {
      const now = BASE_TIMESTAMP + getStreamCacheMaxAgeMs() + 10;
      const staleTimestamp = now - getStreamCacheMaxAgeMs() - 1;
      vi.spyOn(Date, 'now').mockReturnValue(now);

      const mainPostId = `${DEFAULT_AUTHOR}:post-main`;
      await createStreamWithPosts([mainPostId]);
      await createPostDetailWithTimestamp(mainPostId, staleTimestamp);

      const unreadPostId = `${DEFAULT_AUTHOR}:unread-1`;
      await UnreadPostStreamModel.create(streamId, [unreadPostId]);

      const aged = await PostStreamApplication.prepareStreamForInitialLoad({ streamId });

      const postStream = await PostStreamModel.findById(streamId);
      const unreadStream = await UnreadPostStreamModel.findById(streamId);
      expect(aged).toBe(true);
      expect(postStream?.stream).toEqual([mainPostId]);
      expect(unreadStream).toBeNull();
    });

    it('serves an aged cached row at once while its source has not answered', async () => {
      const now = BASE_TIMESTAMP + getStreamCacheMaxAgeMs() + 10;
      vi.spyOn(Date, 'now').mockReturnValue(now);
      const postIds = [`${DEFAULT_AUTHOR}:post-1`, `${DEFAULT_AUTHOR}:post-2`];
      await createStreamWithPosts(postIds);
      for (const [i, id] of postIds.entries()) await createPostDetailWithTimestamp(id, BASE_TIMESTAMP - i);
      // A source that is not ready yet, as a local index still opening its store.
      vi.spyOn(NexusPostStreamService, 'fetch').mockReturnValue(new Promise(() => undefined));

      await PostStreamApplication.prepareStreamForInitialLoad({ streamId });
      const page = PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 2,
        streamHead: SKIP_FETCH_NEW_POSTS,
        streamTail: 0,
        viewerId: null,
      });
      const waited = new Promise<'waited'>((resolve) => setTimeout(() => resolve('waited'), 500));

      const served = await Promise.race([page, waited]);
      expect(served === 'waited' ? served : served.nextPageIds).toEqual(postIds);
    });

    it('never clears the bookmarks stream: it is the only copy of the bookmark order', async () => {
      const bookmarkStreamId = PostStreamTypes.TIMELINE_BOOKMARKS_ALL as PostStreamId;
      const now = BASE_TIMESTAMP + getStreamCacheMaxAgeMs() + 10;
      vi.spyOn(Date, 'now').mockReturnValue(now);
      const oldPost = `${DEFAULT_AUTHOR}:post-old`;
      const uncachedPost = `${DEFAULT_AUTHOR}:post-uncached`;
      await createPostDetailWithTimestamp(oldPost, now - getStreamCacheMaxAgeMs() - 1000);

      // A head stale by post age, then a head without details: both would rebuild any other row.
      for (const head of [oldPost, uncachedPost]) {
        await PostStreamModel.create(bookmarkStreamId, [head]);
        await PostStreamApplication.prepareStreamForInitialLoad({ streamId: bookmarkStreamId });
        expect((await PostStreamModel.findById(bookmarkStreamId))?.stream).toEqual([head]);
        await PostStreamModel.table.clear();
      }
    });

    it('should clear unread stream when unread cache is stale and main is fresh', async () => {
      const now = BASE_TIMESTAMP + getStreamCacheMaxAgeMs() + 10;
      const freshTimestamp = now - getStreamCacheMaxAgeMs() + 1;
      const staleTimestamp = now - getStreamCacheMaxAgeMs() - 1;
      vi.spyOn(Date, 'now').mockReturnValue(now);

      const mainPostId = `${DEFAULT_AUTHOR}:post-main`;
      await createStreamWithPosts([mainPostId]);
      await createPostDetailWithTimestamp(mainPostId, freshTimestamp);

      const unreadPostId = `${DEFAULT_AUTHOR}:unread-1`;
      await UnreadPostStreamModel.create(streamId, [unreadPostId]);
      await createPostDetailWithTimestamp(unreadPostId, staleTimestamp);

      await PostStreamApplication.prepareStreamForInitialLoad({ streamId });

      const postStream = await PostStreamModel.findById(streamId);
      const unreadStream = await UnreadPostStreamModel.findById(streamId);
      expect(postStream?.stream).toEqual([mainPostId]);
      expect(unreadStream).toBeNull();
    });

    it('should merge unread into main and clear unread when both streams are fresh', async () => {
      const now = BASE_TIMESTAMP + getStreamCacheMaxAgeMs() + 10;
      vi.spyOn(Date, 'now').mockReturnValue(now);

      const mainPostIds = [`${DEFAULT_AUTHOR}:post-1`, `${DEFAULT_AUTHOR}:post-2`];
      const unreadPostIds = [`${DEFAULT_AUTHOR}:unread-1`, `${DEFAULT_AUTHOR}:unread-2`];
      await createStreamWithPosts(mainPostIds);
      await UnreadPostStreamModel.create(streamId, unreadPostIds);

      const mainHeadTimestamp = now - getStreamCacheMaxAgeMs() + 2;
      const mainOlderTimestamp = now - getStreamCacheMaxAgeMs() + 1;
      const unreadNewestTimestamp = now - getStreamCacheMaxAgeMs() + 4;
      const unreadOlderTimestamp = now - getStreamCacheMaxAgeMs() + 3;

      await createPostDetailWithTimestamp(mainPostIds[0], mainHeadTimestamp);
      await createPostDetailWithTimestamp(mainPostIds[1], mainOlderTimestamp);
      await createPostDetailWithTimestamp(unreadPostIds[0], unreadNewestTimestamp);
      await createPostDetailWithTimestamp(unreadPostIds[1], unreadOlderTimestamp);

      await PostStreamApplication.prepareStreamForInitialLoad({ streamId });

      const postStream = await PostStreamModel.findById(streamId);
      const unreadStream = await UnreadPostStreamModel.findById(streamId);
      expect(postStream?.stream).toEqual([unreadPostIds[0], unreadPostIds[1], mainPostIds[0], mainPostIds[1]]);
      expect(unreadStream).toBeNull();
    });

    it('merges the unread row from its first hydrated id and keeps the pending head unread (#2608)', async () => {
      const now = BASE_TIMESTAMP + getStreamCacheMaxAgeMs() + 10;
      vi.spyOn(Date, 'now').mockReturnValue(now);

      const mainPostId = `${DEFAULT_AUTHOR}:post-main`;
      await createStreamWithPosts([mainPostId]);
      await createPostDetailWithTimestamp(mainPostId, now - 2);

      // A head poll listed `unread-pending`, but Nexus has never served its details.
      const pendingPostId = `${DEFAULT_AUTHOR}:unread-pending`;
      const readyPostId = `${DEFAULT_AUTHOR}:unread-ready`;
      await UnreadPostStreamModel.create(streamId, [pendingPostId, readyPostId]);
      await createPostDetailWithTimestamp(readyPostId, now - 1);

      await PostStreamApplication.prepareStreamForInitialLoad({ streamId });

      // The pending id never reaches the main head, which would leave the poll without a
      // timestamp; it stays unread for the poll-time hydration to keep retrying.
      const postStream = await PostStreamModel.findById(streamId);
      const unreadStream = await UnreadPostStreamModel.findById(streamId);
      expect(postStream?.stream).toEqual([readyPostId, mainPostId]);
      expect(unreadStream?.stream).toEqual([pendingPostId]);
    });

    it('merges a pending id below a hydrated one in polled order, so its edited late arrival cannot move the poll head (#2608)', async () => {
      const now = BASE_TIMESTAMP + getStreamCacheMaxAgeMs() + 10;
      vi.spyOn(Date, 'now').mockReturnValue(now);

      const mainPostId = `${DEFAULT_AUTHOR}:post-main`;
      await createStreamWithPosts([mainPostId]);
      await createPostDetailWithTimestamp(mainPostId, now - 30);

      // A head poll listed `unread-ready` above `unread-pending`; Nexus has served only the former.
      const readyPostId = `${DEFAULT_AUTHOR}:unread-ready`;
      const pendingPostId = `${DEFAULT_AUTHOR}:unread-pending`;
      await UnreadPostStreamModel.create(streamId, [readyPostId, pendingPostId]);
      await createPostDetailWithTimestamp(readyPostId, now - 20);

      await PostStreamApplication.prepareStreamForInitialLoad({ streamId });

      // Both merge in polled order: the pending id sits below a resolvable head and keeps its
      // position for when it is served.
      expect((await PostStreamModel.findById(streamId))?.stream).toEqual([readyPostId, pendingPostId, mainPostId]);
      expect(await UnreadPostStreamModel.findById(streamId)).toBeNull();
      expect(await PostStreamApplication.getStreamHead({ streamId })).toBe(now - 20);

      // Nexus serves the pending post after an edit, so its indexed_at is now newer than the
      // ready post's although its stream position has not moved, and the next poll lists a post
      // created in between. The merge keeps the row in polled order instead of floating the
      // edited post to the top, so the poll head is the newest polled post, never the edit time.
      await createPostDetailWithTimestamp(pendingPostId, now - 1);
      const newerPostId = `${DEFAULT_AUTHOR}:unread-newer`;
      await UnreadPostStreamModel.create(streamId, [newerPostId]);
      await createPostDetailWithTimestamp(newerPostId, now - 10);
      await PostStreamApplication.prepareStreamForInitialLoad({ streamId });

      expect((await PostStreamModel.findById(streamId))?.stream).toEqual([
        newerPostId,
        readyPostId,
        pendingPostId,
        mainPostId,
      ]);
      expect(await UnreadPostStreamModel.findById(streamId)).toBeNull();
      expect(await PostStreamApplication.getStreamHead({ streamId })).toBe(now - 10);
    });

    it('drops the unread ids without seeding a main row when the cache is empty', async () => {
      const now = BASE_TIMESTAMP + getStreamCacheMaxAgeMs() + 10;
      vi.spyOn(Date, 'now').mockReturnValue(now);

      // A poll ran before the first load: the head page sits in the unread row only.
      const unreadPostId = `${DEFAULT_AUTHOR}:unread-1`;
      await UnreadPostStreamModel.create(streamId, [unreadPostId]);
      await createPostDetailWithTimestamp(unreadPostId, now - 1);

      await PostStreamApplication.prepareStreamForInitialLoad({ streamId });

      // As before this fix: the first page is fetched from Nexus with a real cursor rather
      // than served from a cursor-less row seeded with the polled ids.
      expect(await PostStreamModel.findById(streamId)).toBeNull();
      expect(await UnreadPostStreamModel.findById(streamId)).toBeNull();
    });

    it('rebuilds a main row whose head has no details instead of keeping it fresh forever (#2608)', async () => {
      const now = BASE_TIMESTAMP + getStreamCacheMaxAgeMs() + 10;
      vi.spyOn(Date, 'now').mockReturnValue(now);

      // The row an earlier build left behind: its whole-row merge put an id Nexus never
      // served at the main head, so neither the age check nor a poll can read a timestamp.
      const unavailablePostId = `${DEFAULT_AUTHOR}:post-unavailable`;
      const mainPostId = `${DEFAULT_AUTHOR}:post-main`;
      await createStreamWithPosts([unavailablePostId, mainPostId]);
      await createPostDetailWithTimestamp(mainPostId, now - 1);
      expect(await PostStreamApplication.getStreamHead({ streamId })).toBe(SKIP_FETCH_NEW_POSTS);

      await PostStreamApplication.prepareStreamForInitialLoad({ streamId });

      expect(await PostStreamModel.findById(streamId)).toBeNull();
      expect(await PostStreamApplication.getStreamHead({ streamId })).toBe(FORCE_FETCH_NEW_POSTS);
    });

    describe('dirty-registry reconciliation (deferred invalidation, #2294/#2302)', () => {
      const followingStreamId = PostStreamTypes.TIMELINE_FOLLOWING_ALL as PostStreamId;

      const seedFreshFollowingStream = async () => {
        const now = BASE_TIMESTAMP + getStreamCacheMaxAgeMs() + 10;
        vi.spyOn(Date, 'now').mockReturnValue(now);

        const mainPostId = `${DEFAULT_AUTHOR}:post-main`;
        await PostStreamModel.create(followingStreamId, [mainPostId]);
        await createPostDetailWithTimestamp(mainPostId, now - 1);

        const unreadPostId = `${DEFAULT_AUTHOR}:unread-1`;
        await UnreadPostStreamModel.create(followingStreamId, [unreadPostId]);
        await createPostDetailWithTimestamp(unreadPostId, now - 1);

        return { mainPostId, unreadPostId };
      };

      it('clears both streams and reconciles when a dependency mutation marked the stream dirty', async () => {
        await seedFreshFollowingStream();
        postStreamDirtyRegistry.markDirty('follow_graph');

        await PostStreamApplication.prepareStreamForInitialLoad({ streamId: followingStreamId });

        expect(await PostStreamModel.findById(followingStreamId)).toBeNull();
        expect(await UnreadPostStreamModel.findById(followingStreamId)).toBeNull();
        expect(postStreamDirtyRegistry.isDirty(followingStreamId)).toBe(false);
      });

      it('keeps a fresh cache on later initial loads once reconciled', async () => {
        postStreamDirtyRegistry.markDirty('follow_graph');
        await PostStreamApplication.prepareStreamForInitialLoad({ streamId: followingStreamId });

        // The stream re-cached fresh data after reconciliation.
        const { mainPostId } = await seedFreshFollowingStream();

        await PostStreamApplication.prepareStreamForInitialLoad({ streamId: followingStreamId });

        expect((await PostStreamModel.findById(followingStreamId))?.stream).toContain(mainPostId);
      });

      it('leaves a fresh dependent cache intact when no mutation happened', async () => {
        const { mainPostId } = await seedFreshFollowingStream();

        await PostStreamApplication.prepareStreamForInitialLoad({ streamId: followingStreamId });

        expect((await PostStreamModel.findById(followingStreamId))?.stream).toContain(mainPostId);
      });

      it('never clears streams without dependency scopes, even when every scope is dirty', async () => {
        const now = BASE_TIMESTAMP + getStreamCacheMaxAgeMs() + 10;
        vi.spyOn(Date, 'now').mockReturnValue(now);
        const mainPostId = `${DEFAULT_AUTHOR}:post-main`;
        await createStreamWithPosts([mainPostId]);
        await createPostDetailWithTimestamp(mainPostId, now - 1);

        postStreamDirtyRegistry.markDirty('follow_graph');
        postStreamDirtyRegistry.markDirty('friends');
        postStreamDirtyRegistry.markDirty('profile_tag');

        await PostStreamApplication.prepareStreamForInitialLoad({ streamId });

        expect((await PostStreamModel.findById(streamId))?.stream).toEqual([mainPostId]);
      });
    });
  });

  describe('mergeUnreadStreamWithPostStream', () => {
    it('should merge unread stream with post stream when both exist', async () => {
      const unreadPostIds = Array.from({ length: 3 }, (_, i) => `${DEFAULT_AUTHOR}:unread-${i + 1}`);
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);

      // Create unread stream
      await UnreadPostStreamModel.create(streamId, unreadPostIds);
      // Create post stream
      await createStreamWithPosts(postIds);

      await PostStreamApplication.mergeUnreadStreamWithPostStream({ streamId });

      // Verify the streams were merged: unread posts first, then post stream
      const mergedStream = await PostStreamModel.findById(streamId);
      expect(mergedStream).toBeTruthy();
      expect(mergedStream!.stream).toEqual([...unreadPostIds, ...postIds]);
    });

    it('should handle when unread stream does not exist (no-op)', async () => {
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);

      // Should not throw and should not modify post stream
      await PostStreamApplication.mergeUnreadStreamWithPostStream({ streamId });

      const postStream = await PostStreamModel.findById(streamId);
      expect(postStream).toBeTruthy();
      expect(postStream!.stream).toEqual(postIds);
    });

    it('should handle when post stream does not exist (no-op)', async () => {
      const unreadPostIds = Array.from({ length: 3 }, (_, i) => `${DEFAULT_AUTHOR}:unread-${i + 1}`);
      await UnreadPostStreamModel.create(streamId, unreadPostIds);

      // Should not throw and should not create post stream
      await PostStreamApplication.mergeUnreadStreamWithPostStream({ streamId });

      const postStream = await PostStreamModel.findById(streamId);
      expect(postStream).toBeNull();
    });

    it('should handle when both streams do not exist (no-op)', async () => {
      // Should not throw
      await PostStreamApplication.mergeUnreadStreamWithPostStream({ streamId });

      const postStream = await PostStreamModel.findById(streamId);
      expect(postStream).toBeNull();
    });

    it('should handle errors from underlying service', async () => {
      const mergeSpy = vi
        .spyOn(LocalStreamPostsService, 'mergeUnreadStreamWithPostStream')
        .mockRejectedValue(new Error('Database error'));

      await expect(PostStreamApplication.mergeUnreadStreamWithPostStream({ streamId })).rejects.toThrow(
        'Database error',
      );

      expect(mergeSpy).toHaveBeenCalledWith({ streamId });
    });

    it('should pass streamId parameter correctly to underlying service', async () => {
      const customStreamId = PostStreamTypes.TIMELINE_FOLLOWING_ALL as PostStreamId;

      const mergeSpy = vi.spyOn(LocalStreamPostsService, 'mergeUnreadStreamWithPostStream').mockResolvedValue();

      await PostStreamApplication.mergeUnreadStreamWithPostStream({ streamId: customStreamId });

      expect(mergeSpy).toHaveBeenCalledWith({ streamId: customStreamId });
    });
  });

  describe('getUnreadStream', () => {
    it('should return unread stream when it exists', async () => {
      const unreadPostIds = Array.from({ length: 3 }, (_, i) => `${DEFAULT_AUTHOR}:unread-${i + 1}`);
      await UnreadPostStreamModel.create(streamId, unreadPostIds);

      const result = await PostStreamApplication.getUnreadStream({ streamId });

      expect(result).toBeTruthy();
      expect(result!.stream).toEqual(unreadPostIds);
    });

    it('should return null when unread stream does not exist', async () => {
      const result = await PostStreamApplication.getUnreadStream({ streamId });

      expect(result).toBeNull();
    });

    it('should handle errors from underlying service', async () => {
      const readUnreadStreamSpy = vi
        .spyOn(LocalStreamPostsService, 'readUnreadStream')
        .mockRejectedValue(new Error('Database error'));

      await expect(PostStreamApplication.getUnreadStream({ streamId })).rejects.toThrow('Database error');

      expect(readUnreadStreamSpy).toHaveBeenCalledWith({ streamId });
    });

    it('should pass streamId parameter correctly to underlying service', async () => {
      const customStreamId = PostStreamTypes.TIMELINE_FOLLOWING_ALL as PostStreamId;
      const mockUnreadStream = { stream: ['post-1', 'post-2'] };

      const readUnreadStreamSpy = vi
        .spyOn(LocalStreamPostsService, 'readUnreadStream')
        .mockResolvedValue(mockUnreadStream);

      const result = await PostStreamApplication.getUnreadStream({ streamId: customStreamId });

      expect(readUnreadStreamSpy).toHaveBeenCalledWith({ streamId: customStreamId });
      expect(result).toEqual(mockUnreadStream);
    });
  });

  describe('revalidateStream', () => {
    it('leaves the row as it is when the source holds the same top', async () => {
      const postIds = [`${DEFAULT_AUTHOR}:post-1`, `${DEFAULT_AUTHOR}:post-2`, `${DEFAULT_AUTHOR}:post-3`];
      await createStreamWithPosts(postIds);
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({
        post_keys: postIds.slice(0, 2),
        last_post_score: BASE_TIMESTAMP,
      });

      const landed = await PostStreamApplication.revalidateStream({ streamId, limit: 2, viewerId: null });

      expect(landed).toBe(false);
      expect((await PostStreamModel.findById(streamId))?.stream).toEqual(postIds);
    });

    it('keeps the posts of the source top the row lacks for the new-posts head, details in place, leaving the row', async () => {
      await createStreamWithPosts([`${DEFAULT_AUTHOR}:post-old`]);
      await UnreadPostStreamModel.create(streamId, [`${DEFAULT_AUTHOR}:unread-1`]);
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(createMockNexusPostsKeyStream(2));
      const hydrate = vi.spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus').mockResolvedValue(true);

      const landed = await PostStreamApplication.revalidateStream({ streamId, limit: 2, viewerId: null });

      expect(landed).toBe(true);
      expect(hydrate).toHaveBeenCalledWith(
        expect.objectContaining({ cacheMissPostIds: [`${DEFAULT_AUTHOR}:post-1`, `${DEFAULT_AUTHOR}:post-2`] }),
      );
      expect((await PostStreamModel.findById(streamId))?.stream).toEqual([`${DEFAULT_AUTHOR}:post-old`]);
      expect((await UnreadPostStreamModel.findById(streamId))?.stream).toEqual([
        `${DEFAULT_AUTHOR}:post-1`,
        `${DEFAULT_AUTHOR}:post-2`,
        `${DEFAULT_AUTHOR}:unread-1`,
      ]);
    });

    it('keeps what a head poll collected meanwhile, in order, whichever lands first', async () => {
      await createStreamWithPosts([`${DEFAULT_AUTHOR}:post-old`]);
      vi.spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus').mockResolvedValue(true);
      let answer!: (page: NexusPostsKeyStream) => void;
      vi.spyOn(NexusPostStreamService, 'fetch').mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      );

      const revalidation = PostStreamApplication.revalidateStream({ streamId, limit: 2, viewerId: null });
      // A head poll lands the newest post first.
      await LocalStreamPostsService.persistUnreadNewStreamChunk({ streamId, stream: [`${DEFAULT_AUTHOR}:post-0`] });
      answer({ post_keys: [`${DEFAULT_AUTHOR}:post-0`, `${DEFAULT_AUTHOR}:post-1`], last_post_score: null });
      await revalidation;

      expect((await PostStreamModel.findById(streamId))?.stream).toEqual([`${DEFAULT_AUTHOR}:post-old`]);
      expect((await UnreadPostStreamModel.findById(streamId))?.stream).toEqual([
        `${DEFAULT_AUTHOR}:post-0`,
        `${DEFAULT_AUTHOR}:post-1`,
      ]);
    });
  });

  describe('keepNewerPosts', () => {
    it('keeps for the new-posts head the posts above the feed its row does not hold yet', async () => {
      await createStreamWithPosts([`${DEFAULT_AUTHOR}:post-2`, `${DEFAULT_AUTHOR}:post-3`]);
      await UnreadPostStreamModel.create(streamId, [`${DEFAULT_AUTHOR}:unread-1`]);

      await PostStreamApplication.keepNewerPosts({
        streamId,
        postIds: [`${DEFAULT_AUTHOR}:new-0`, `${DEFAULT_AUTHOR}:unread-1`, `${DEFAULT_AUTHOR}:post-2`],
      });

      const unread = await PostStreamApplication.getUnreadStream({ streamId });
      expect(unread!.stream).toEqual([`${DEFAULT_AUTHOR}:new-0`, `${DEFAULT_AUTHOR}:unread-1`]);
    });

    it('places a post older than the newest one its row holds in the row, never on the new-posts head', async () => {
      const [newer, head, hole, tail] = ['new-0', 'post-1', 'post-2', 'post-3'].map((id) => `${DEFAULT_AUTHOR}:${id}`);
      await Promise.all(
        [newer, head, hole, tail].map((id, index) => createPostDetailWithTimestamp(id, BASE_TIMESTAMP - index)),
      );
      await createStreamWithPosts([head, tail]);

      await PostStreamApplication.keepNewerPosts({ streamId, postIds: [newer, head, hole, tail] });

      expect((await UnreadPostStreamModel.findById(streamId))?.stream).toEqual([newer]);
      expect((await PostStreamModel.findById(streamId))?.stream).toEqual([head, hole, tail]);
    });

    it('makes the row of a stream it does not hold yet out of the posts read, with nothing on the new-posts head', async () => {
      await createPostDetailWithTimestamp(`${DEFAULT_AUTHOR}:new-0`, BASE_TIMESTAMP + 2);
      await createPostDetailWithTimestamp(`${DEFAULT_AUTHOR}:new-1`, BASE_TIMESTAMP + 1);
      await PostStreamApplication.keepNewerPosts({
        streamId,
        postIds: [`${DEFAULT_AUTHOR}:new-0`, `${DEFAULT_AUTHOR}:new-1`],
      });

      expect((await PostStreamModel.findById(streamId))?.stream).toEqual([
        `${DEFAULT_AUTHOR}:new-0`,
        `${DEFAULT_AUTHOR}:new-1`,
      ]);
      expect(await UnreadPostStreamModel.findById(streamId)).toBeNull();
    });

    it('writes nothing once the account changed during its read', async () => {
      await PostStreamApplication.keepNewerPosts({
        streamId,
        postIds: [`${DEFAULT_AUTHOR}:new-0`],
        isCurrent: () => false,
      });

      expect(await PostStreamModel.findById(streamId)).toBeNull();
      expect(await UnreadPostStreamModel.findById(streamId)).toBeNull();
    });

    it('leaves the row alone once the account changed while the new-posts head was written', async () => {
      const [newer, head, hole, tail] = ['new-0', 'post-1', 'post-2', 'post-3'].map((id) => `${DEFAULT_AUTHOR}:${id}`);
      await createStreamWithPosts([head, tail]);
      const answers = [true, false];

      await PostStreamApplication.keepNewerPosts({
        streamId,
        postIds: [newer, head, hole, tail],
        isCurrent: () => answers.shift() ?? false,
      });

      expect((await UnreadPostStreamModel.findById(streamId))?.stream).toEqual([newer]);
      expect((await PostStreamModel.findById(streamId))?.stream).toEqual([head, tail]);
    });
  });

  describe('getLocalStream', () => {
    it('should return local stream when it exists', async () => {
      const postIds = Array.from({ length: 5 }, (_, i) => `${DEFAULT_AUTHOR}:post-${i + 1}`);
      await createStreamWithPosts(postIds);

      const result = await PostStreamApplication.getLocalStream({ streamId });

      expect(result).toBeTruthy();
      expect(result!.stream).toEqual(postIds);
    });

    it('should return null when stream does not exist', async () => {
      const result = await PostStreamApplication.getLocalStream({ streamId });

      expect(result).toBeNull();
    });

    it('should handle errors from underlying service', async () => {
      const getLocalStreamSpy = vi
        .spyOn(LocalStreamPostsService, 'read')
        .mockRejectedValue(new Error('Database error'));

      await expect(PostStreamApplication.getLocalStream({ streamId })).rejects.toThrow('Database error');

      expect(getLocalStreamSpy).toHaveBeenCalledWith({ streamId });
    });

    it('should pass streamId parameter correctly to underlying service', async () => {
      const customStreamId = PostStreamTypes.TIMELINE_FOLLOWING_ALL as PostStreamId;
      const mockStream = { stream: ['post-1', 'post-2'] };

      const getLocalStreamSpy = vi.spyOn(LocalStreamPostsService, 'read').mockResolvedValue(mockStream);

      const result = await PostStreamApplication.getLocalStream({ streamId: customStreamId });

      expect(getLocalStreamSpy).toHaveBeenCalledWith({ streamId: customStreamId });
      expect(result).toEqual(mockStream);
    });
  });

  describe('clearUnreadStream', () => {
    it('should clear unread stream and return post IDs', async () => {
      const unreadPostIds = Array.from({ length: 3 }, (_, i) => `${DEFAULT_AUTHOR}:unread-${i + 1}`);
      await UnreadPostStreamModel.create(streamId, unreadPostIds);

      const result = await PostStreamApplication.clearUnreadStream({ streamId });

      expect(result).toEqual(unreadPostIds);
      const clearedStream = await UnreadPostStreamModel.findById(streamId);
      expect(clearedStream).toBeNull();
    });

    it('should return empty array when unread stream does not exist', async () => {
      const result = await PostStreamApplication.clearUnreadStream({ streamId });

      expect(result).toEqual([]);
    });

    it('should handle errors from underlying service', async () => {
      const clearUnreadStreamSpy = vi
        .spyOn(LocalStreamPostsService, 'clearUnreadStream')
        .mockRejectedValue(new Error('Database error'));

      await expect(PostStreamApplication.clearUnreadStream({ streamId })).rejects.toThrow('Database error');

      expect(clearUnreadStreamSpy).toHaveBeenCalledWith({ streamId });
    });

    it('should pass streamId parameter correctly to underlying service', async () => {
      const customStreamId = PostStreamTypes.TIMELINE_FOLLOWING_ALL as PostStreamId;
      const mockPostIds = ['post-1', 'post-2'];

      const clearUnreadStreamSpy = vi
        .spyOn(LocalStreamPostsService, 'clearUnreadStream')
        .mockResolvedValue(mockPostIds);

      const result = await PostStreamApplication.clearUnreadStream({ streamId: customStreamId });

      expect(clearUnreadStreamSpy).toHaveBeenCalledWith({ streamId: customStreamId });
      expect(result).toEqual(mockPostIds);
    });
  });

  // ============================================================================
  // Mute Filtering Tests
  // ============================================================================

  describe('filterMutedPosts', () => {
    it('should return all posts when no muted users', () => {
      const postIds = ['author-1:post-1', 'author-2:post-2', 'author-3:post-3'];
      const mutedUserIds = new Set<Pubky>();

      const result = MuteFilter.filterPosts(postIds, mutedUserIds);

      expect(result).toEqual(postIds);
    });

    it('should filter out posts from muted users', () => {
      const postIds = ['author-1:post-1', 'author-2:post-2', 'author-3:post-3'];
      const mutedUserIds = new Set(['author-2'] as Pubky[]);

      const result = MuteFilter.filterPosts(postIds, mutedUserIds);

      expect(result).toEqual(['author-1:post-1', 'author-3:post-3']);
    });

    it('should filter out all posts when all authors are muted', () => {
      const postIds = ['author-1:post-1', 'author-1:post-2', 'author-1:post-3'];
      const mutedUserIds = new Set(['author-1'] as Pubky[]);

      const result = MuteFilter.filterPosts(postIds, mutedUserIds);

      expect(result).toEqual([]);
    });

    it('should handle multiple muted users', () => {
      const postIds = ['author-1:post-1', 'author-2:post-2', 'author-3:post-3', 'author-4:post-4', 'author-2:post-5'];
      const mutedUserIds = new Set(['author-2', 'author-4'] as Pubky[]);

      const result = MuteFilter.filterPosts(postIds, mutedUserIds);

      expect(result).toEqual(['author-1:post-1', 'author-3:post-3']);
    });

    it('should return empty array when input is empty', () => {
      const postIds: string[] = [];
      const mutedUserIds = new Set(['author-1'] as Pubky[]);

      const result = MuteFilter.filterPosts(postIds, mutedUserIds);

      expect(result).toEqual([]);
    });
  });

  describe('getOrFetchStreamSlice with mute filtering', () => {
    const viewerId = 'viewer-user' as Pubky;

    const setupMutedUsers = async (mutedUsers: Pubky[]) => {
      // @ts-expect-error - BaseStreamModel generic type constraint
      await UserStreamModel.upsert(UserStreamTypes.MUTED, mutedUsers);
    };

    it('should filter out posts from muted users', async () => {
      // Mute author-2
      await setupMutedUsers(['author-2'] as Pubky[]);

      // Mock Nexus to return posts from different authors
      const mockNexusPostsKeyStream: NexusPostsKeyStream = {
        post_keys: ['author-1:post-1', 'author-2:post-2', 'author-3:post-3'],
        last_post_score: BASE_TIMESTAMP + 2,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      // Should only contain posts from non-muted authors
      expect(result.nextPageIds).toEqual(['author-1:post-1', 'author-3:post-3']);
    });

    it('does not filter bookmark stream posts from muted authors', async () => {
      await setupMutedUsers(['author-2'] as Pubky[]);
      const bookmarksStreamId = PostStreamTypes.TIMELINE_BOOKMARKS_ALL as PostStreamId;
      await PostStreamModel.create(bookmarksStreamId, ['author-1:post-1', 'author-2:post-2', 'author-3:post-3']);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId: bookmarksStreamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      expect(result.nextPageIds).toEqual(['author-1:post-1', 'author-2:post-2', 'author-3:post-3']);
    });

    it("filters muted authors out of a Tagged-as feed whose only domain tag is 'bookmarks'", async () => {
      await setupMutedUsers(['author-2'] as Pubky[]);
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({
        post_keys: ['author-1:post-1', 'author-2:post-2', 'author-3:post-3'],
        last_post_score: BASE_TIMESTAMP + 2,
      });

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId: taggedAsBookmarksStreamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      expect(result.nextPageIds).toEqual(['author-1:post-1', 'author-3:post-3']);
    });

    it('does not filter author profile stream posts from muted authors', async () => {
      await setupMutedUsers([DEFAULT_AUTHOR] as Pubky[]);

      const mockNexusPostsKeyStream: NexusPostsKeyStream = {
        post_keys: [`${DEFAULT_AUTHOR}:post-1`, `${DEFAULT_AUTHOR}:post-2`],
        last_post_score: BASE_TIMESTAMP + 1,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      const authorStreamId = `author:${DEFAULT_AUTHOR}` as PostStreamId;

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId: authorStreamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      expect(result.nextPageIds).toEqual([`${DEFAULT_AUTHOR}:post-1`, `${DEFAULT_AUTHOR}:post-2`]);
    });

    it('does not filter author collections stream posts from muted authors', async () => {
      await setupMutedUsers([DEFAULT_AUTHOR] as Pubky[]);

      const mockNexusPostsKeyStream: NexusPostsKeyStream = {
        post_keys: [`${DEFAULT_AUTHOR}:collection-1`, `${DEFAULT_AUTHOR}:collection-2`],
        last_post_score: BASE_TIMESTAMP + 1,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      const authorCollectionsStreamId = buildAuthorCollectionsStreamId(DEFAULT_AUTHOR as Pubky);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId: authorCollectionsStreamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      expect(result.nextPageIds).toEqual([`${DEFAULT_AUTHOR}:collection-1`, `${DEFAULT_AUTHOR}:collection-2`]);
    });

    it('should fetch more posts until limit is reached after mute filtering', async () => {
      // Mute author-2 (7 out of 10 posts are from author-2)
      await setupMutedUsers(['author-2'] as Pubky[]);

      // First batch: 7 posts from muted user, 3 from non-muted (returns 10 posts)
      const batch1: NexusPostsKeyStream = {
        post_keys: [
          'author-1:post-1',
          'author-2:post-2',
          'author-2:post-3',
          'author-2:post-4',
          'author-1:post-5',
          'author-2:post-6',
          'author-2:post-7',
          'author-2:post-8',
          'author-2:post-9',
          'author-1:post-10',
        ],
        last_post_score: BASE_TIMESTAMP + 9,
      };

      // Second batch: all non-muted posts (returns 10 posts)
      const batch2: NexusPostsKeyStream = {
        post_keys: [
          'author-1:post-11',
          'author-3:post-12',
          'author-1:post-13',
          'author-3:post-14',
          'author-1:post-15',
          'author-3:post-16',
          'author-1:post-17',
          'author-3:post-18',
          'author-1:post-19',
          'author-3:post-20',
        ],
        last_post_score: BASE_TIMESTAMP + 19,
      };

      const nexusFetchSpy = vi
        .spyOn(NexusPostStreamService, 'fetch')
        .mockResolvedValueOnce(batch1)
        .mockResolvedValueOnce(batch2);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      // Should have fetched twice to get 10 posts after filtering
      // First batch: 3 non-muted posts, Second batch: 7 more needed
      expect(nexusFetchSpy).toHaveBeenCalledTimes(2);
      // Should return exactly 10 posts
      expect(result.nextPageIds).toHaveLength(10);
      // All posts should be from non-muted authors
      expect(result.nextPageIds.every((id) => !id.startsWith('author-2:'))).toBe(true);
    });

    it('should use queue for subsequent fetches', async () => {
      await setupMutedUsers(['author-2'] as Pubky[]);

      // Return 15 non-muted posts (enough for first request + some overflow)
      const mockNexusPostsKeyStream: NexusPostsKeyStream = {
        post_keys: Array.from({ length: 15 }, (_, i) => `author-1:post-${i + 1}`),
        last_post_score: BASE_TIMESTAMP + 14,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      // First request: get 10 posts
      const result1 = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      expect(result1.nextPageIds).toHaveLength(10);

      // Check that queue has 5 remaining posts
      const queue = postStreamQueue.get(streamId);
      expect(queue?.posts).toHaveLength(5);

      // Second request: should get posts from queue without fetching from Nexus
      vi.spyOn(NexusPostStreamService, 'fetch').mockClear();

      const result2 = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 5,
        streamHead: 0,
        streamTail: BASE_TIMESTAMP + 9,
        viewerId,
      });

      // Should return the 5 posts from queue
      expect(result2.nextPageIds).toHaveLength(5);
      // Should not have fetched from Nexus (queue had enough)
      expect(NexusPostStreamService.fetch).not.toHaveBeenCalled();
    });

    it('should handle end of stream gracefully when not enough posts', async () => {
      await setupMutedUsers(['author-2'] as Pubky[]);

      // Return only 3 non-muted posts and indicate end of stream
      const mockNexusPostsKeyStream: NexusPostsKeyStream = {
        post_keys: ['author-1:post-1', 'author-2:post-2', 'author-1:post-3', 'author-1:post-4'],
        last_post_score: BASE_TIMESTAMP + 3,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      // Should return only available non-muted posts (less than limit)
      expect(result.nextPageIds).toHaveLength(3);
      expect(result.nextPageIds).toEqual(['author-1:post-1', 'author-1:post-3', 'author-1:post-4']);
    });

    it('should re-filter queue when muted users change', async () => {
      // Initial state: no muted users, populate queue with posts from two authors
      const mockNexusPostsKeyStream: NexusPostsKeyStream = {
        post_keys: [
          'author-1:post-1',
          'author-2:post-2',
          'author-1:post-3',
          'author-2:post-4',
          'author-1:post-5',
          'author-2:post-6',
          'author-1:post-7',
          'author-2:post-8',
          'author-1:post-9',
          'author-2:post-10',
          'author-1:post-11', // Queue overflow starts here
          'author-2:post-12',
          'author-1:post-13',
          'author-2:post-14',
          'author-1:post-15',
        ],
        last_post_score: BASE_TIMESTAMP + 14,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      // Queue should have 5 posts (11-15)
      let queue = postStreamQueue.get(streamId);
      expect(queue?.posts).toHaveLength(5);

      // Now mute author-1 - the queue should be re-filtered when next fetch occurs
      await setupMutedUsers(['author-1'] as Pubky[]);

      // Queue record still exists in memory (not yet re-filtered)
      queue = postStreamQueue.get(streamId);
      expect(queue?.posts).toHaveLength(5);

      // Mock the next fetch to return more posts from author-2
      const nextBatch: NexusPostsKeyStream = {
        post_keys: Array.from({ length: 10 }, (_, i) => `author-2:post-${i + 20}`),
        last_post_score: BASE_TIMESTAMP + 29,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(nextBatch);

      // Request 5 posts - queue has 5 but only 2 are from non-muted author-2
      // (post-12, post-14 from original queue)
      // Should re-filter queue, find only 2, then fetch more from Nexus
      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 5,
        streamHead: 0,
        streamTail: BASE_TIMESTAMP + 9,
        viewerId,
      });

      // Should get 5 posts, none from muted author-1
      expect(result.nextPageIds).toHaveLength(5);
      expect(result.nextPageIds.every((id) => !id.startsWith('author-1:'))).toBe(true);
    });

    it('should work correctly with no muted users', async () => {
      // No muted users setup

      const mockNexusPostsKeyStream: NexusPostsKeyStream = {
        post_keys: Array.from({ length: 10 }, (_, i) => `author-${i}:post-${i + 1}`),
        last_post_score: BASE_TIMESTAMP + 9,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      // All posts should be returned
      expect(result.nextPageIds).toHaveLength(10);
    });

    it('should deduplicate posts across multiple fetches in queue', async () => {
      await setupMutedUsers(['author-muted'] as Pubky[]);

      // First batch has some posts (returns 10 posts, 8 muted)
      const batch1: NexusPostsKeyStream = {
        post_keys: [
          'author-1:post-1',
          'author-muted:post-m1',
          'author-1:post-3',
          'author-muted:post-m2',
          'author-muted:post-m3',
          'author-muted:post-m4',
          'author-muted:post-m5',
          'author-muted:post-m6',
          'author-muted:post-m7',
          'author-muted:post-m8',
        ],
        last_post_score: BASE_TIMESTAMP + 9,
      };

      // Second batch has overlapping post (returns 10 posts)
      const batch2: NexusPostsKeyStream = {
        post_keys: [
          'author-1:post-3', // Duplicate
          'author-1:post-4',
          'author-1:post-5',
          'author-1:post-6',
          'author-1:post-7',
          'author-1:post-8',
          'author-1:post-9',
          'author-1:post-10',
          'author-1:post-11',
          'author-1:post-12',
        ],
        last_post_score: BASE_TIMESTAMP + 19,
      };

      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValueOnce(batch1).mockResolvedValueOnce(batch2);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      // Should have 10 unique posts, no duplicates
      expect(result.nextPageIds).toHaveLength(10);
      expect(new Set(result.nextPageIds).size).toBe(10);
      // post-3 should appear only once
      expect(result.nextPageIds.filter((id) => id === 'author-1:post-3')).toHaveLength(1);
    });

    it('should stop at max fetch iterations when heavily muted', async () => {
      // Mute author-muted (all posts will be from muted user)
      await setupMutedUsers(['author-muted'] as Pubky[]);

      // Every fetch returns only muted posts
      const mutedBatch: NexusPostsKeyStream = {
        post_keys: Array.from({ length: 10 }, (_, i) => `author-muted:post-${i + 1}`),
        last_post_score: BASE_TIMESTAMP + 9,
      };

      const nexusFetchSpy = vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mutedBatch);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      // Should stop after MAX_FETCH_ITERATIONS (20) and return partial/empty results
      // rather than looping infinitely
      expect(nexusFetchSpy).toHaveBeenCalledTimes(20);
      // All posts were muted, so we get nothing
      expect(result.nextPageIds).toHaveLength(0);
      // The raw cache-walk anchor still advanced through the scanned (muted) run,
      // so the caller can resume past it instead of restarting at the cache head.
      expect(result.lastRawPostId).toBe('author-muted:post-10');
    });

    it('returns lastRawPostId equal to the caller lastPostId when a round is served purely from the overflow buffer', async () => {
      await setupMutedUsers(['author-2'] as Pubky[]);

      // First request overflows the queue: 15 non-muted posts, limit 10 → 5 buffered.
      const mockNexusPostsKeyStream: NexusPostsKeyStream = {
        post_keys: Array.from({ length: 15 }, (_, i) => `author-1:post-${i + 1}`),
        last_post_score: BASE_TIMESTAMP + 14,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      const result1 = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });
      expect(result1.nextPageIds).toHaveLength(10);
      expect(result1.lastRawPostId).toBe('author-1:post-15');

      // Second request is fully served from the buffer: nothing new is scanned, so the
      // raw anchor must hold at the caller's own lastPostId, not move backward.
      vi.spyOn(NexusPostStreamService, 'fetch').mockClear();
      const result2 = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 5,
        streamHead: 0,
        streamTail: BASE_TIMESTAMP + 14,
        lastPostId: 'author-1:post-15',
        viewerId,
      });

      expect(result2.nextPageIds).toHaveLength(5);
      expect(NexusPostStreamService.fetch).not.toHaveBeenCalled();
      expect(result2.lastRawPostId).toBe('author-1:post-15');
    });

    it('head-poll calls (streamHead > 0) bypass the pagination queue and leave the overflow buffer untouched', async () => {
      // Seed the buffer: 15 posts, limit 10 → 5 overflow buffered for the UI's next round.
      const mockNexusPostsKeyStream: NexusPostsKeyStream = {
        post_keys: Array.from({ length: 15 }, (_, i) => `author-1:post-${i + 1}`),
        last_post_score: BASE_TIMESTAMP + 14,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusPostsKeyStream);

      await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });
      const bufferedBefore = postStreamQueue.get(streamId);
      expect(bufferedBefore?.posts).toHaveLength(5);

      // A coordinator head-poll on the same stream must not consume or rewrite the buffer.
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({
        post_keys: [`author-1:post-new-1`, `author-1:post-new-2`],
        last_post_score: BASE_TIMESTAMP + 100,
      });
      await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: BASE_TIMESTAMP + 14,
        streamTail: 0,
        viewerId,
      });

      const bufferedAfter = postStreamQueue.get(streamId);
      expect(bufferedAfter).toEqual(bufferedBefore);

      // The UI's next round is still served from the intact buffer, without Nexus.
      vi.spyOn(NexusPostStreamService, 'fetch').mockClear();
      const nextRound = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 5,
        streamHead: 0,
        streamTail: BASE_TIMESTAMP + 14,
        lastPostId: 'author-1:post-15',
        viewerId,
      });
      expect(nextRound.nextPageIds).toHaveLength(5);
      expect(NexusPostStreamService.fetch).not.toHaveBeenCalled();
    });

    it('should return partial results when max fetch iterations reached with some valid posts', async () => {
      await setupMutedUsers(['author-muted'] as Pubky[]);

      // Each batch has 9 muted posts and 1 valid post
      let callCount = 0;
      vi.spyOn(NexusPostStreamService, 'fetch').mockImplementation(async () => {
        callCount++;
        return {
          post_keys: [
            `author-valid:post-${callCount}`,
            ...Array.from({ length: 9 }, (_, i) => `author-muted:post-${callCount * 10 + i}`),
          ],
          last_post_score: BASE_TIMESTAMP + callCount * 10,
        };
      });

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      // With 10 iterations, we get 10 valid posts (1 per batch), satisfying the limit
      // With MAX_FETCH_ITERATIONS=20, we can now reach the limit before hitting the cap
      expect(result.nextPageIds).toHaveLength(10);
      expect(result.nextPageIds.every((id) => id.startsWith('author-valid:'))).toBe(true);
    });

    it('should have independent queues for different streams', async () => {
      const stream1 = PostStreamTypes.TIMELINE_ALL_ALL as PostStreamId;
      const stream2 = PostStreamTypes.TIMELINE_FOLLOWING_ALL as PostStreamId;

      // Return 15 posts for each stream
      const mockBatch: NexusPostsKeyStream = {
        post_keys: Array.from({ length: 15 }, (_, i) => `author-1:post-${i + 1}`),
        last_post_score: BASE_TIMESTAMP + 14,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockBatch);

      // Fetch from stream1 - should create queue with 5 overflow posts
      await PostStreamApplication.getOrFetchStreamSlice({
        streamId: stream1,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      // Fetch from stream2 - should create separate queue
      await PostStreamApplication.getOrFetchStreamSlice({
        streamId: stream2,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      // Verify each stream has its own queue
      const queue1 = postStreamQueue.get(stream1);
      const queue2 = postStreamQueue.get(stream2);

      expect(queue1?.posts).toHaveLength(5);
      expect(queue2?.posts).toHaveLength(5);

      // Queues should be independent - consuming one doesn't affect the other
      // Request remaining posts from stream1 queue
      vi.spyOn(NexusPostStreamService, 'fetch').mockClear();

      await PostStreamApplication.getOrFetchStreamSlice({
        streamId: stream1,
        limit: 5,
        streamHead: 0,
        streamTail: BASE_TIMESTAMP + 9,
        viewerId,
      });

      const queue1After = postStreamQueue.get(stream1);
      const queue2After = postStreamQueue.get(stream2);

      // stream1 queue should be deleted (consumed all 5, empty queues are deleted)
      expect(queue1After).toBeUndefined();
      // stream2 queue should be unaffected
      expect(queue2After?.posts).toHaveLength(5);
    });

    it('should handle Nexus error mid-loop and propagate error', async () => {
      await setupMutedUsers(['author-muted'] as Pubky[]);

      // First batch succeeds with some valid posts but not enough (returns 10, only 2 valid)
      // Must return exactly `limit` posts so end-of-stream is NOT triggered
      const batch1: NexusPostsKeyStream = {
        post_keys: [
          'author-valid:post-1',
          'author-valid:post-2',
          ...Array.from({ length: 8 }, (_, i) => `author-muted:post-m${i + 1}`),
        ],
        last_post_score: BASE_TIMESTAMP + 9,
      };

      vi.spyOn(NexusPostStreamService, 'fetch')
        .mockResolvedValueOnce(batch1)
        .mockRejectedValueOnce(new Error('Network error'));

      // Should throw because the error propagates
      await expect(
        PostStreamApplication.getOrFetchStreamSlice({
          streamId,
          limit: 10,
          streamHead: 0,
          streamTail: 0,
          viewerId,
        }),
      ).rejects.toThrow('Network error');
    });

    it('should preserve streamTail across multiple pagination calls', async () => {
      // Initial fetch returns 15 posts
      const batch1: NexusPostsKeyStream = {
        post_keys: Array.from({ length: 15 }, (_, i) => `author-1:post-${i + 1}`),
        last_post_score: BASE_TIMESTAMP + 14,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(batch1);

      // First call: get 10, queue should have 5 with streamTail = BASE_TIMESTAMP + 14
      await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      const queue = postStreamQueue.get(streamId);
      expect(queue?.cursor).toBe(BASE_TIMESTAMP + 14);
      expect(queue?.posts).toHaveLength(5);

      // Second call: should use the stored streamTail for any subsequent Nexus fetches
      vi.spyOn(NexusPostStreamService, 'fetch').mockClear();

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 5,
        streamHead: 0,
        streamTail: 0, // This should be ignored in favor of queue's streamTail
        viewerId,
      });

      // Should get posts from queue
      expect(result.nextPageIds).toHaveLength(5);
      // Since queue had enough, no Nexus fetch should have been made
      expect(NexusPostStreamService.fetch).not.toHaveBeenCalled();

      // Queue should be deleted when empty (optimization)
      const queueAfter = postStreamQueue.get(streamId);
      expect(queueAfter).toBeUndefined();
    });

    it('should handle concurrent calls to the same stream', async () => {
      // This test documents the current behavior - concurrent calls may cause duplicate fetches
      // but should not corrupt data or throw errors

      const mockBatch: NexusPostsKeyStream = {
        post_keys: Array.from({ length: 15 }, (_, i) => `author-1:post-${i + 1}`),
        last_post_score: BASE_TIMESTAMP + 14,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockBatch);

      // Fire two concurrent requests
      const [result1, result2] = await Promise.all([
        PostStreamApplication.getOrFetchStreamSlice({
          streamId,
          limit: 10,
          streamHead: 0,
          streamTail: 0,
          viewerId,
        }),
        PostStreamApplication.getOrFetchStreamSlice({
          streamId,
          limit: 10,
          streamHead: 0,
          streamTail: 0,
          viewerId,
        }),
      ]);

      // Both should succeed (no errors)
      expect(result1.nextPageIds).toHaveLength(10);
      expect(result2.nextPageIds).toHaveLength(10);

      // Queue state should be consistent (one of the calls will have won the race)
      const queue = postStreamQueue.get(streamId);
      expect(queue).not.toBeUndefined();
      // Queue should have overflow posts from at least one call
      expect(queue?.posts.length).toBeGreaterThanOrEqual(0);
    });

    it('should update queue streamTail when fetching more posts', async () => {
      await setupMutedUsers(['author-muted'] as Pubky[]);

      // First batch: returns exactly limit (10) posts with only 2 valid, so loop continues
      const batch1: NexusPostsKeyStream = {
        post_keys: [
          'author-valid:post-1',
          'author-valid:post-2',
          ...Array.from({ length: 8 }, (_, i) => `author-muted:post-m${i + 1}`),
        ],
        last_post_score: BASE_TIMESTAMP + 100,
      };

      // Second batch: 10 more valid posts (overflow expected)
      const batch2: NexusPostsKeyStream = {
        post_keys: Array.from({ length: 10 }, (_, i) => `author-valid:post-${i + 10}`),
        last_post_score: BASE_TIMESTAMP + 200,
      };

      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValueOnce(batch1).mockResolvedValueOnce(batch2);

      await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 10,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      // Queue's cursor should be updated to the latest fetch's timestamp
      const queue = postStreamQueue.get(streamId);
      expect(queue?.cursor).toBe(BASE_TIMESTAMP + 200);
    });
  });

  describe('getOrFetchStreamSlice with deleted post filtering', () => {
    const viewerId = 'viewer-user' as Pubky;

    it('should filter out deleted posts and fetch more to fill the limit', async () => {
      // Setup: Request 3 posts, but first batch has 2 deleted posts
      // Queue should fetch again to fill the limit

      // First batch: 5 posts, 2 are deleted -> only 3 valid
      const batch1Posts = [
        'author-1:post-1', // normal
        'author-2:post-2', // DELETED
        'author-3:post-3', // normal
        'author-4:post-4', // DELETED
        'author-5:post-5', // normal
      ];

      // Create post details
      await PostDetailsModel.create({
        id: 'author-1:post-1',
        content: 'Normal post 1',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP,
        uri: 'https://pubky.app/author-1/pub/pubky.app/posts/post-1',
        attachments: null,
      });
      await PostDetailsModel.create({
        id: 'author-2:post-2',
        content: DELETED, // DELETED
        kind: 'short',
        indexed_at: BASE_TIMESTAMP + 1,
        uri: 'https://pubky.app/author-2/pub/pubky.app/posts/post-2',
        attachments: null,
      });
      await PostDetailsModel.create({
        id: 'author-3:post-3',
        content: 'Normal post 3',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP + 2,
        uri: 'https://pubky.app/author-3/pub/pubky.app/posts/post-3',
        attachments: null,
      });
      await PostDetailsModel.create({
        id: 'author-4:post-4',
        content: DELETED, // DELETED
        kind: 'short',
        indexed_at: BASE_TIMESTAMP + 3,
        uri: 'https://pubky.app/author-4/pub/pubky.app/posts/post-4',
        attachments: null,
      });
      await PostDetailsModel.create({
        id: 'author-5:post-5',
        content: 'Normal post 5',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP + 4,
        uri: 'https://pubky.app/author-5/pub/pubky.app/posts/post-5',
        attachments: null,
      });

      // Cache has all 5 posts
      await createStreamWithPosts(batch1Posts);

      // Mock Nexus to return empty (end of stream)
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({
        post_keys: [],
        last_post_score: 0,
      });

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 3,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      // Should return exactly 3 non-deleted posts
      expect(result.nextPageIds).toHaveLength(3);
      expect(result.nextPageIds).toEqual(['author-1:post-1', 'author-3:post-3', 'author-5:post-5']);
      expect(result.nextPageIds).not.toContain('author-2:post-2');
      expect(result.nextPageIds).not.toContain('author-4:post-4');
    });

    it('should fetch more from Nexus when cache posts are mostly deleted', async () => {
      // Cache has 3 posts but 2 are deleted -> only 1 valid
      // Should fetch from Nexus to fill the limit
      const cachePostIds = ['author-1:post-1', 'author-2:post-2', 'author-3:post-3'];
      await createStreamWithPosts(cachePostIds);

      await PostDetailsModel.create({
        id: 'author-1:post-1',
        content: DELETED, // DELETED
        kind: 'short',
        indexed_at: BASE_TIMESTAMP + 100, // cached row is newer than the page fetched below it
        uri: 'https://pubky.app/author-1/pub/pubky.app/posts/post-1',
        attachments: null,
      });
      await PostDetailsModel.create({
        id: 'author-2:post-2',
        content: 'Normal post 2',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP + 1,
        uri: 'https://pubky.app/author-2/pub/pubky.app/posts/post-2',
        attachments: null,
      });
      await PostDetailsModel.create({
        id: 'author-3:post-3',
        content: DELETED, // DELETED
        kind: 'short',
        indexed_at: BASE_TIMESTAMP + 2,
        uri: 'https://pubky.app/author-3/pub/pubky.app/posts/post-3',
        attachments: null,
      });

      // Nexus returns 2 more normal posts
      const nexusFetchSpy = vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({
        post_keys: ['author-4:post-4', 'author-5:post-5'],
        last_post_score: BASE_TIMESTAMP + 4,
      });

      // Also create details for Nexus posts
      await PostDetailsModel.create({
        id: 'author-4:post-4',
        content: 'Normal post 4',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP + 3,
        uri: 'https://pubky.app/author-4/pub/pubky.app/posts/post-4',
        attachments: null,
      });
      await PostDetailsModel.create({
        id: 'author-5:post-5',
        content: 'Normal post 5',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP + 4,
        uri: 'https://pubky.app/author-5/pub/pubky.app/posts/post-5',
        attachments: null,
      });

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId,
        limit: 3,
        streamHead: 0,
        streamTail: 0,
        viewerId,
      });

      // Should have fetched from Nexus
      expect(nexusFetchSpy).toHaveBeenCalled();
      // Should return 3 non-deleted posts
      expect(result.nextPageIds).toHaveLength(3);
      expect(result.nextPageIds).not.toContain('author-1:post-1');
      expect(result.nextPageIds).not.toContain('author-3:post-3');
    });
  });

  // Regression test for reply count double-counting bug.
  // When a reply is created locally, it's already counted. When that same reply arrives
  // via the unread stream (from Nexus polling), it should NOT be counted again.
  describe('reply count deduplication', () => {
    const parentAuthorId = 'parent-author' as Pubky;
    const parentPostId = 'parent-post-123';
    const parentPostCompositeId = `${parentAuthorId}:${parentPostId}`;
    const replyStreamId = `post_replies:${parentAuthorId}:${parentPostId}` as PostStreamId;

    beforeEach(async () => {
      await PostCountsModel.table.clear();
    });

    it('should not increment reply count when post already exists in database (locally created)', async () => {
      // Setup: Parent post with 1 reply (already counted from local creation)
      await PostCountsModel.create({
        id: parentPostCompositeId,
        replies: 1,
        tags: 0,
        unique_tags: 0,
        reposts: 0,
      });

      // Setup: The reply post already exists in database (was created locally)
      const replyPostId = `${DEFAULT_AUTHOR}:reply-1`;
      await PostDetailsModel.create({
        id: replyPostId,
        content: 'This is a reply',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/reply-1`,
        attachments: null,
      });

      // Mock Nexus returning the same reply via unread stream polling
      const mockNexusResponse: NexusPostsKeyStream = {
        post_keys: [replyPostId],
        last_post_score: BASE_TIMESTAMP,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusResponse);

      // Trigger unread stream path (streamHead > SKIP_FETCH_NEW_POSTS)
      await PostStreamApplication.getOrFetchStreamSlice({
        streamId: replyStreamId,
        limit: 10,
        streamHead: BASE_TIMESTAMP + 1000, // Triggers unread stream code path
        streamTail: 0,
        viewerId: 'viewer' as Pubky,
      });

      // Verify: Reply count should still be 1, not 2
      const parentCounts = await PostCountsModel.findById(parentPostCompositeId);
      expect(parentCounts?.replies).toBe(1);
    });

    it('should increment reply count only for truly new posts not in database', async () => {
      // Setup: Parent post with 0 replies
      await PostCountsModel.create({
        id: parentPostCompositeId,
        replies: 0,
        tags: 0,
        unique_tags: 0,
        reposts: 0,
      });

      // No reply exists in database yet

      // Mock Nexus returning a new reply via unread stream
      const newReplyPostId = `${DEFAULT_AUTHOR}:new-reply-1`;
      const mockNexusResponse: NexusPostsKeyStream = {
        post_keys: [newReplyPostId],
        last_post_score: BASE_TIMESTAMP,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusResponse);

      // Trigger unread stream path
      await PostStreamApplication.getOrFetchStreamSlice({
        streamId: replyStreamId,
        limit: 10,
        streamHead: BASE_TIMESTAMP + 1000,
        streamTail: 0,
        viewerId: 'viewer' as Pubky,
      });

      // Verify: Reply count should be incremented to 1 for the truly new reply
      const parentCounts = await PostCountsModel.findById(parentPostCompositeId);
      expect(parentCounts?.replies).toBe(1);
    });

    it('should correctly count mixed batch of new and existing posts', async () => {
      // Setup: Parent post with 2 replies already counted
      await PostCountsModel.create({
        id: parentPostCompositeId,
        replies: 2,
        tags: 0,
        unique_tags: 0,
        reposts: 0,
      });

      // Setup: 2 replies already exist in database
      const existingReply1 = `${DEFAULT_AUTHOR}:existing-reply-1`;
      const existingReply2 = `${DEFAULT_AUTHOR}:existing-reply-2`;
      await PostDetailsModel.create({
        id: existingReply1,
        content: 'Existing reply 1',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/existing-reply-1`,
        attachments: null,
      });
      await PostDetailsModel.create({
        id: existingReply2,
        content: 'Existing reply 2',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP + 1,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/existing-reply-2`,
        attachments: null,
      });

      // Mock Nexus returning batch with 2 existing + 3 new replies
      const newReply1 = `${DEFAULT_AUTHOR}:new-reply-1`;
      const newReply2 = `${DEFAULT_AUTHOR}:new-reply-2`;
      const newReply3 = `${DEFAULT_AUTHOR}:new-reply-3`;
      const mockNexusResponse: NexusPostsKeyStream = {
        post_keys: [existingReply1, newReply1, existingReply2, newReply2, newReply3],
        last_post_score: BASE_TIMESTAMP + 10,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusResponse);

      // Trigger unread stream path
      await PostStreamApplication.getOrFetchStreamSlice({
        streamId: replyStreamId,
        limit: 10,
        streamHead: BASE_TIMESTAMP + 1000,
        streamTail: 0,
        viewerId: 'viewer' as Pubky,
      });

      // Verify: Reply count should be 2 + 3 = 5 (only new replies counted)
      const parentCounts = await PostCountsModel.findById(parentPostCompositeId);
      expect(parentCounts?.replies).toBe(5);
    });

    it('should not increment reply count when post is in stream but not yet in database (race condition)', async () => {
      // This tests the race condition where:
      // 1. Local create adds reply to post stream
      // 2. Stream coordinator polls before database transaction commits
      // 3. Reply should not be double-counted

      // Setup: Parent post with 1 reply (already counted from local creation)
      await PostCountsModel.create({
        id: parentPostCompositeId,
        replies: 1,
        tags: 0,
        unique_tags: 0,
        reposts: 0,
      });

      // Setup: The reply is in the stream (added by local create) but NOT in PostDetailsModel
      // This simulates the race condition where stream update happened but DB write didn't commit
      const replyPostId = `${DEFAULT_AUTHOR}:reply-in-stream-only`;
      await PostStreamModel.upsert(replyStreamId, [replyPostId]);

      // Mock Nexus returning the same reply
      const mockNexusResponse: NexusPostsKeyStream = {
        post_keys: [replyPostId],
        last_post_score: BASE_TIMESTAMP,
      };
      vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue(mockNexusResponse);

      // Trigger unread stream path
      await PostStreamApplication.getOrFetchStreamSlice({
        streamId: replyStreamId,
        limit: 10,
        streamHead: BASE_TIMESTAMP + 1000,
        streamTail: 0,
        viewerId: 'viewer' as Pubky,
      });

      // Verify: Reply count should still be 1 (not double-counted)
      const parentCounts = await PostCountsModel.findById(parentPostCompositeId);
      expect(parentCounts?.replies).toBe(1);
    });
  });

  describe('Discover Collections filtering', () => {
    const DISCOVER = buildDiscoverCollectionsStreamId();
    const VIEWER = 'viewer-pubky' as Pubky;
    const EMPTY_KEY_STREAM = { post_keys: [], last_post_score: null };

    const createCollectionDetail = async (postId: string, items: string[]) => {
      await PostDetailsModel.create({
        id: postId,
        content: JSON.stringify({ name: 'Test', items, description: '', cover_image: '' }),
        kind: 'collection',
        indexed_at: BASE_TIMESTAMP,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/${postId}`,
        attachments: null,
      });
    };

    it('filterStreamPosts drops empty collections on the discover stream', async () => {
      const full = `${DEFAULT_AUTHOR}:full-collection`;
      const empty = `${DEFAULT_AUTHOR}:empty-collection`;
      const missing = `${DEFAULT_AUTHOR}:missing-collection`;
      await createCollectionDetail(full, ['item:1']);
      await createCollectionDetail(empty, []);
      // `missing` has no cached details -> fail-open (kept so the cache miss can resolve).

      const result = await PostStreamApplication.filterStreamPosts({
        streamId: DISCOVER,
        postIds: [full, empty, missing],
      });
      expect(result).toEqual([full, missing]);
    });

    it('filterStreamPosts keeps empty collections on a non-discover collection stream', async () => {
      const full = `${DEFAULT_AUTHOR}:full-collection`;
      const empty = `${DEFAULT_AUTHOR}:empty-collection`;
      await createCollectionDetail(full, ['item:1']);
      await createCollectionDetail(empty, []);

      // timeline:all:collection is a collection stream but not discover, so empties survive.
      const result = await PostStreamApplication.filterStreamPosts({
        streamId: PostStreamTypes.TIMELINE_ALL_COLLECTION as PostStreamId,
        postIds: [full, empty],
      });
      expect(result).toEqual([full, empty]);
    });

    it('filterStreamPosts drops a deleted collection on the discover stream', async () => {
      const live = `${DEFAULT_AUTHOR}:live-collection`;
      const deleted = `${DEFAULT_AUTHOR}:deleted-collection`;
      await createCollectionDetail(live, ['item:1']);
      await PostDetailsModel.create({
        id: deleted,
        content: DELETED,
        kind: 'collection',
        indexed_at: BASE_TIMESTAMP,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/${deleted}`,
        attachments: null,
      });

      const result = await PostStreamApplication.filterStreamPosts({ streamId: DISCOVER, postIds: [live, deleted] });
      expect(result).toEqual([live]);
    });

    it('filterDiscoverOwnAndBookmarked drops the viewer own and already-bookmarked collections', () => {
      const ids = [`${VIEWER}:c1`, 'other:c2', 'other:c3'];
      const result = PostStreamApplication.filterDiscoverOwnAndBookmarked(ids, VIEWER, new Set(['other:c3']));
      expect(result).toEqual(['other:c2']);
    });

    it('filterDiscoverOwnAndBookmarked keeps a not-owned, not-bookmarked collection for a real viewer', () => {
      const ids = [`${VIEWER}:own`, 'other:keep', 'other:bookmarked'];
      const result = PostStreamApplication.filterDiscoverOwnAndBookmarked(ids, VIEWER, new Set(['other:bookmarked']));
      expect(result).toEqual(['other:keep']);
    });

    it('filterDiscoverOwnAndBookmarked keeps a malformed id instead of throwing out of the filter', () => {
      // A junk id from Nexus (no delimiter) must be kept, not throw and fail the whole fetch.
      const ids = ['malformed-no-delimiter', 'other:keep'];
      expect(PostStreamApplication.filterDiscoverOwnAndBookmarked(ids, VIEWER, new Set())).toEqual(ids);
    });

    it('filterDiscoverOwnAndBookmarked keeps everything with no viewer and nothing bookmarked', () => {
      const ids = ['a:c1', 'b:c2'];
      expect(PostStreamApplication.filterDiscoverOwnAndBookmarked(ids, null, new Set())).toEqual(ids);
    });

    it('getOrFetchStreamSlice applies own/bookmarked/empty for the discover stream end-to-end', async () => {
      const own = `${VIEWER}:own-collection`;
      const bookmarked = 'other:bookmarked-collection';
      const empty = 'other:empty-collection';
      const keep = 'other:full-collection';
      await createCollectionDetail(own, ['x']);
      await createCollectionDetail(bookmarked, ['x']);
      await createCollectionDetail(empty, []);
      await createCollectionDetail(keep, ['x']);
      await BookmarkModel.create({ id: bookmarked, created_at: BASE_TIMESTAMP });

      vi.spyOn(NexusPostStreamService, 'fetch')
        .mockResolvedValueOnce({ post_keys: [own, bookmarked, empty, keep], last_post_score: null })
        .mockResolvedValue(EMPTY_KEY_STREAM);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId: DISCOVER,
        limit: 20,
        streamHead: 0,
        streamTail: 0,
        viewerId: VIEWER,
      });

      expect(result.nextPageIds).toEqual([keep]);
    });

    it('bounds the per-load scan at COLLECTIONS_DISCOVER_MAX_FETCHES_PER_LOAD when filtering empties every page', async () => {
      // Nexus keeps returning full pages of the viewer's own collections (all filtered).
      // Discover must give up after its per-load fetch cap — not the shared 20 — while
      // still advancing the cursor and leaving the stream open for the next click.
      let page = 0;
      const fetchSpy = vi.spyOn(NexusPostStreamService, 'fetch').mockImplementation(async () => {
        page += 1;
        return {
          post_keys: Array.from({ length: 4 }, (_, i) => `${VIEWER}:own-${page}-${i}`),
          last_post_score: null,
        };
      });

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId: DISCOVER,
        limit: 4,
        streamHead: 0,
        streamTail: 0,
        viewerId: VIEWER,
      });

      expect(fetchSpy).toHaveBeenCalledTimes(COLLECTIONS_DISCOVER_MAX_FETCHES_PER_LOAD);
      expect(result.nextPageIds).toEqual([]);
      // Raw skip offset advanced by every page scanned; stream not marked ended.
      expect(result.nextCursor).toBe(4 * COLLECTIONS_DISCOVER_MAX_FETCHES_PER_LOAD);
      expect(result.reachedEnd).toBe(false);
    });

    it('does not apply own/bookmarked filtering to non-discover streams (no viewer-post data loss)', async () => {
      const ownPost = `${VIEWER}:post-own`;
      const bookmarkedPost = 'other:post-bookmarked';
      await BookmarkModel.create({ id: bookmarkedPost, created_at: BASE_TIMESTAMP });
      await createStreamWithPosts([]);

      vi.spyOn(NexusPostStreamService, 'fetch')
        .mockResolvedValueOnce({ post_keys: [ownPost, bookmarkedPost], last_post_score: BASE_TIMESTAMP })
        .mockResolvedValue(EMPTY_KEY_STREAM);

      const result = await PostStreamApplication.getOrFetchStreamSlice({
        streamId: PostStreamTypes.TIMELINE_ALL_ALL as PostStreamId,
        limit: 20,
        streamHead: 0,
        streamTail: 0,
        viewerId: VIEWER,
      });

      expect(result.nextPageIds).toEqual([ownPost, bookmarkedPost]);
    });
  });
});

describe('PostStreamApplication reply publication', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it('awaits grouped hydration before publishing cold reply IDs', async () => {
    const streamId = buildPostReplyStreamId('author:parent');
    const replyIds = ['author:reply'];
    vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({ post_keys: replyIds, last_post_score: null });
    vi.spyOn(LocalStreamPostsService, 'getNotPersistedPostsInCache').mockResolvedValue(replyIds);
    const hydration = Promise.withResolvers<boolean>();
    vi.spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus').mockReturnValue(hydration.promise);
    const publish = vi.spyOn(LocalStreamPostsService, 'persistNewStreamChunk').mockResolvedValue([]);
    const page = PostStreamApplication.getOrFetchStreamSlice({
      streamId,
      streamHead: SKIP_FETCH_NEW_POSTS,
      streamTail: 0,
      limit: 3,
      viewerId: null,
      order: StreamOrder.ASCENDING,
    });
    await vi.waitFor(() => expect(PostStreamApplication.fetchMissingPostsFromNexus).toHaveBeenCalledTimes(1));
    expect(publish).not.toHaveBeenCalled();
    hydration.resolve(true);
    const result = await page;
    expect(publish).toHaveBeenCalledExactlyOnceWith({ stream: replyIds, streamId });
    expect(result.nextPageIds).toEqual(replyIds);
    expect(result.cacheMissPostIds).toEqual([]);
  });

  it('persists an ascending reply page newest-first while serving it in page order', async () => {
    // The row is cached newest-first; handing the page over reversed keeps ids that still
    // lack details (a failed hydration) in the right relative order under the timestamp sort.
    const streamId = buildPostReplyStreamId('author:parent');
    const replyIds = ['author:reply-1', 'author:reply-2', 'author:reply-3'];
    vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({ post_keys: replyIds, last_post_score: null });
    vi.spyOn(LocalStreamPostsService, 'getNotPersistedPostsInCache').mockResolvedValue([]);
    const publish = vi.spyOn(LocalStreamPostsService, 'persistNewStreamChunk').mockResolvedValue([]);

    const result = await PostStreamApplication.getOrFetchStreamSlice({
      streamId,
      streamHead: SKIP_FETCH_NEW_POSTS,
      streamTail: 0,
      limit: 3,
      viewerId: null,
      order: StreamOrder.ASCENDING,
    });

    expect(publish).toHaveBeenCalledExactlyOnceWith({ stream: [...replyIds].reverse(), streamId });
    expect(result.nextPageIds).toEqual(replyIds);
  });
});
