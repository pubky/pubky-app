import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COLLECTIONS_COUNT_PROTECTION_MS } from '@/config/collections';
import { getModeratedTags, getModerationId } from '@/config/moderation';
import { FORCE_FETCH_NEW_POSTS, SKIP_FETCH_NEW_POSTS } from '@/controllers/stream/posts/post.constants';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { BookmarkModel } from '@/models/bookmark/bookmark';
import { buildCompositeId } from '@/models/models.utils';
import { ModerationModel } from '@/models/moderation/moderation';
import { ModerationType } from '@/models/moderation/moderation.schema';
import { PostCountsModel } from '@/models/post/counts/postCounts';
import { PostDetailsModel } from '@/models/post/details/postDetails';
import { DELETED } from '@/models/post/details/postDetails.constants';
import { PostRelationshipsModel } from '@/models/post/relationships/postRelationships';
import { PostTagsModel } from '@/models/post/tags/postTags';
import { PostTtlModel } from '@/models/post/ttl/postTtl';
import { TagModel } from '@/models/shared/tag/tag';
import { buildWotDomainStreamId, type PostStreamId, PostStreamTypes } from '@/models/stream/post/postStream.types';
import { PostStreamModel } from '@/models/stream/post/tables/postStream';
import { UnreadPostStreamModel } from '@/models/stream/post/tables/postStream.unread';
import { PostNormalizer } from '@/pipes/post/post.normalizer';
import { LocalModerationService } from '@/services/local/moderation/moderation';
import { LocalPostService } from '@/services/local/post/post';
import { recentCollectionCounts, recentCollectionEnvelopes } from '@/services/local/post/recentCollectionCounts';
import { LocalStreamPostsService } from '@/services/local/stream/posts/posts';
import {
  type NexusPost,
  type NexusPostDetails,
  type NexusPostWire,
  type NexusTag,
  StreamSorting,
} from '@/services/nexus/nexus.types';
import { asOpaque } from '@/test-utils/type-assertions';

describe('LocalStreamPostsService', () => {
  const streamId: PostStreamId = PostStreamTypes.TIMELINE_ALL_ALL;
  const DEFAULT_AUTHOR = 'user-1';
  const BASE_TIMESTAMP = 1000000;
  const NON_EXISTENT_STREAM_ID: PostStreamId = PostStreamTypes.TIMELINE_FOLLOWING_ALL;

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
      ...(overrides?.details as NexusPostDetails | undefined),
    },
    counts: {
      replies: 0,
      tags: 0,
      unique_tags: 0,
      reposts: 0,
      ...overrides?.counts,
    },
    tags: overrides?.tags ?? [],
    relationships: {
      replied: null,
      reposted: null,
      mentioned: [],
      ...overrides?.relationships,
    },
    bookmark: null,
    ...overrides,
  });

  const postId = (id: string) => buildCompositeId({ pubky: DEFAULT_AUTHOR, id });

  const createStream = async (postIds: string[]) => {
    await LocalStreamPostsService.upsert({ streamId, stream: postIds });
  };

  const verifyStream = async (expectedPostIds: string[]) => {
    const result = await LocalStreamPostsService.read({ streamId });
    expect(result).toBeTruthy();
    expect(result!.stream).toEqual(expectedPostIds);
  };

  const verifyStreamDoesNotExist = async () => {
    const result = await LocalStreamPostsService.read({ streamId });
    expect(result).toBeNull();
  };

  const verifyPostPersisted = async (compositePostId: string, expectedContent: string) => {
    const details = await PostDetailsModel.findById(compositePostId);
    expect(details).toBeTruthy();
    expect(details?.content).toBe(expectedContent);

    const counts = await PostCountsModel.findById(compositePostId);
    expect(counts).toBeTruthy();

    const relationships = await PostRelationshipsModel.findById(compositePostId);
    expect(relationships).toBeTruthy();

    const tags = await PostTagsModel.findById(compositePostId);
    expect(tags).toBeTruthy();

    const ttl = await PostTtlModel.findById(compositePostId);
    expect(ttl).toBeTruthy();
    expect(ttl?.lastUpdatedAt).toBeGreaterThan(0);
  };

  const persistAndVerifyPost = async (
    postId: string,
    author: string,
    timestamp: number = BASE_TIMESTAMP,
    overrides?: Partial<NexusPost>,
  ) => {
    const mockPost = createMockNexusPost(postId, author, timestamp, overrides);
    const compositeId = buildCompositeId({ pubky: author, id: postId });

    await LocalStreamPostsService.persistPosts({ posts: [mockPost] });
    return { compositeId, mockPost };
  };

  beforeEach(async () => {
    // Restore all mocks first to ensure clean state (removes any spies from previous tests)
    vi.restoreAllMocks();
    // Clear all mocks to reset call history
    vi.clearAllMocks();

    // Clear all relevant tables
    await PostStreamModel.table.clear();
    await UnreadPostStreamModel.table.clear();
    await PostDetailsModel.table.clear();
    await PostCountsModel.table.clear();
    await PostRelationshipsModel.table.clear();
    await PostTagsModel.table.clear();
    await PostTtlModel.table.clear();
    await BookmarkModel.table.clear();
    await ModerationModel.table.clear();
  });

  describe('upsert', () => {
    it('should create a new stream with post IDs', async () => {
      const postIds = [
        buildCompositeId({ pubky: 'user1', id: 'post1' }),
        buildCompositeId({ pubky: 'user2', id: 'post2' }),
        buildCompositeId({ pubky: 'user3', id: 'post3' }),
      ];

      await LocalStreamPostsService.upsert({ streamId, stream: postIds });

      await verifyStream(postIds);
    });

    it('should update an existing stream with new post IDs', async () => {
      const initialIds = [
        buildCompositeId({ pubky: 'user1', id: 'post1' }),
        buildCompositeId({ pubky: 'user2', id: 'post2' }),
      ];
      const updatedIds = [...initialIds, buildCompositeId({ pubky: 'user3', id: 'post3' })];

      await createStream(initialIds);
      await LocalStreamPostsService.upsert({ streamId, stream: updatedIds });

      await verifyStream(updatedIds);
    });

    it('should handle empty array', async () => {
      await LocalStreamPostsService.upsert({ streamId, stream: [] });

      await verifyStream([]);
    });

    it('should propagate error when PostStreamModel.upsert throws', async () => {
      // Mock PostStreamModel.upsert to throw database error
      const databaseError = Err.database(DatabaseErrorCode.WRITE_FAILED, 'Failed to upsert PostStream', {
        service: ErrorService.Local,
        operation: 'upsert',
        context: { streamId },
      });
      vi.spyOn(PostStreamModel, 'upsert').mockRejectedValue(databaseError);

      const postIds = [buildCompositeId({ pubky: 'user1', id: 'post1' })];

      await expect(LocalStreamPostsService.upsert({ streamId, stream: postIds })).rejects.toThrow(
        'Failed to upsert PostStream',
      );
    });
  });

  describe('keepIdsBelowRow', () => {
    const row = [postId('post-3'), postId('post-2'), postId('post-1')];

    it('keeps the page as it is when there is no cached row', async () => {
      const page = [postId('post-9'), postId('post-8')];
      await expect(LocalStreamPostsService.keepIdsBelowRow({ streamId, stream: page })).resolves.toEqual(page);
    });

    it('keeps only the ids the page lists after the last id the row already holds', async () => {
      await createStream(row);
      // An edited tail seeded the seam above the row: post-5 and post-4 are above its head,
      // post-3 and post-2 are cached already; only post-0 lies below the tail.
      const page = [postId('post-5'), postId('post-4'), postId('post-3'), postId('post-2'), postId('post-0')];

      await expect(LocalStreamPostsService.keepIdsBelowRow({ streamId, stream: page })).resolves.toEqual([
        postId('post-0'),
      ]);
    });

    it('keeps nothing from a page that ends inside the row', async () => {
      await createStream(row);

      await expect(
        LocalStreamPostsService.keepIdsBelowRow({
          streamId,
          stream: [postId('post-4'), postId('post-3'), postId('post-2')],
        }),
      ).resolves.toEqual([]);
    });

    it('keeps a page that shares no id with the row: the seam page below the tail', async () => {
      await createStream(row);
      const below = [postId('post-0'), postId('post--1')];

      await expect(LocalStreamPostsService.keepIdsBelowRow({ streamId, stream: below })).resolves.toEqual(below);
    });
  });

  describe('bulkSave', () => {
    it('persists each row with its Nexus cursor', async () => {
      await LocalStreamPostsService.bulkSave({
        postStreams: [
          { streamId, stream: [postId('post-1')], tailCursor: BASE_TIMESTAMP + 1 },
          { streamId: NON_EXISTENT_STREAM_ID, stream: [postId('post-2')] },
        ],
      });

      expect(await LocalStreamPostsService.read({ streamId })).toMatchObject({
        stream: [postId('post-1')],
        tailCursor: BASE_TIMESTAMP + 1,
      });
      expect((await LocalStreamPostsService.read({ streamId: NON_EXISTENT_STREAM_ID }))?.tailCursor).toBeUndefined();
    });
  });

  describe('findById', () => {
    it('should return stream when it exists', async () => {
      const postIds = [
        buildCompositeId({ pubky: 'user1', id: 'post1' }),
        buildCompositeId({ pubky: 'user2', id: 'post2' }),
      ];
      await createStream(postIds);

      const result = await LocalStreamPostsService.read({ streamId });

      expect(result).toBeTruthy();
      expect(result!.stream).toEqual(postIds);
    });

    it('should return null when stream does not exist', async () => {
      const result = await LocalStreamPostsService.read({ streamId: NON_EXISTENT_STREAM_ID });

      expect(result).toBeNull();
    });

    it('should propagate error when PostStreamModel.findById throws', async () => {
      // Mock PostStreamModel.findById to throw database error
      const databaseError = Err.database(DatabaseErrorCode.QUERY_FAILED, 'Database query failed', {
        service: ErrorService.Local,
        operation: 'findById',
        context: { streamId },
      });
      vi.spyOn(PostStreamModel, 'findById').mockRejectedValue(databaseError);

      await expect(LocalStreamPostsService.read({ streamId })).rejects.toThrow('Database query failed');
    });
  });

  describe('deleteById', () => {
    it('should delete an existing stream', async () => {
      const postIds = [
        buildCompositeId({ pubky: 'user1', id: 'post1' }),
        buildCompositeId({ pubky: 'user2', id: 'post2' }),
      ];
      await createStream(postIds);
      await LocalStreamPostsService.deleteById({ streamId });
      await verifyStreamDoesNotExist();
    });

    it('should not throw error when deleting non-existent stream', async () => {
      await expect(LocalStreamPostsService.deleteById({ streamId: NON_EXISTENT_STREAM_ID })).resolves.not.toThrow();
    });

    it('should propagate error when PostStreamModel.deleteById throws', async () => {
      // Mock PostStreamModel.deleteById to throw database error
      const databaseError = Err.database(DatabaseErrorCode.DELETE_FAILED, 'Failed to delete stream', {
        service: ErrorService.Local,
        operation: 'deleteById',
        context: { streamId },
      });
      vi.spyOn(PostStreamModel, 'deleteById').mockRejectedValue(databaseError);

      await expect(LocalStreamPostsService.deleteById({ streamId })).rejects.toThrow('Failed to delete stream');
    });
  });

  describe('persistPosts', () => {
    it('should persist posts and their TTL', async () => {
      const mockPosts: NexusPost[] = [createMockNexusPost('post-1', 'user-1'), createMockNexusPost('post-2', 'user-2')];

      await LocalStreamPostsService.persistPosts({ posts: mockPosts });
      await verifyPostPersisted(buildCompositeId({ pubky: 'user-1', id: 'post-1' }), 'Post post-1 content');
      await verifyPostPersisted(buildCompositeId({ pubky: 'user-2', id: 'post-2' }), 'Post post-2 content');
    });

    it('preserves the collection local-write timestamp without extending it on Nexus reads', async () => {
      const post = createMockNexusPost('collection');
      post.details.kind = 'collection';
      const compositeId = postId('collection');
      const localUpdatedAt = Date.now() - 120_000;
      await PostDetailsModel.table.put({
        ...post.details,
        id: compositeId,
        content: 'Local collection',
        localUpdatedAt,
      });

      await LocalStreamPostsService.persistPosts({ posts: [post] });
      await LocalStreamPostsService.persistPosts({ posts: [post] });

      expect(await PostDetailsModel.findById(compositeId)).toMatchObject({
        content: post.details.content,
        localUpdatedAt,
      });
      expect((await PostTtlModel.findById(compositeId))?.lastUpdatedAt).toBeGreaterThan(localUpdatedAt);
    });

    it.each(['collection', 'short'])('does not mark Nexus %s reads as local writes', async (kind) => {
      const post = createMockNexusPost('remote');
      post.details.kind = kind;

      await LocalStreamPostsService.persistPosts({ posts: [post] });
      await LocalStreamPostsService.persistPosts({ posts: [post] });

      expect((await PostDetailsModel.findById(postId('remote')))?.localUpdatedAt).toBeUndefined();
    });

    // The read boundary runs in the Nexus services (`PostNormalizer.fromNexus`); these pin what reaches
    // the tables from a `/v1` response: local kinds, an unknown kind as served, tags with `relationship`.
    describe('from a /v1 response', () => {
      const wirePost = (id: string, kind: string, tags: NexusPostWire['tags'] = []): NexusPostWire => {
        const { details, counts, relationships } = createMockNexusPost(id);
        return { details: { ...details, kind }, counts, relationships, tags };
      };

      it.each([
        ['article', 'long'],
        ['note', 'short'],
      ])('persists the /v1 kind %s as the local kind %s (D16)', async (wire, local) => {
        await LocalStreamPostsService.persistPosts({ posts: [PostNormalizer.fromNexus(wirePost('v1', wire))] });

        expect((await PostDetailsModel.findById(postId('v1')))?.kind).toBe(local);
      });

      it('persists an unknown kind as served, so the post renders as a note and is never hidden', async () => {
        await LocalStreamPostsService.persistPosts({ posts: [PostNormalizer.fromNexus(wirePost('odd', 'unknown'))] });

        const details = await PostDetailsModel.findById(postId('odd'));
        expect(details?.kind).toBe('unknown');
        expect(details?.content).toBe('Post odd content');
      });

      it('persists every tag with the relationship derived from tag_uri', async () => {
        const post = wirePost('tagged', 'note', [
          { label: 'own', taggers: ['viewer'], taggers_count: 1, tag_uri: 'pubky://viewer/pub/social/v1/tags/T1' },
          { label: 'foreign', taggers: ['user-2'], taggers_count: 1, tag_uri: null },
        ]);

        await LocalStreamPostsService.persistPosts({
          posts: [PostNormalizer.fromNexus(post)],
          tagGuard: { viewerId: 'viewer' },
        });

        const postTags = await PostTagsModel.findById(postId('tagged'));
        expect(postTags?.tags.map((tag) => [tag.label, tag.relationship, tag.tag_uri])).toEqual([
          ['own', true, 'pubky://viewer/pub/social/v1/tags/T1'],
          ['foreign', false, null],
        ]);
      });
    });

    it('should handle posts with tags', async () => {
      const mockTag: NexusTag = {
        label: 'tech',
        taggers: ['user-2'],
        taggers_count: 1,
        relationship: true,
      };
      const { compositeId } = await persistAndVerifyPost('post-1', 'user-1', BASE_TIMESTAMP, {
        tags: [new TagModel(mockTag)],
      });

      const postTags = await PostTagsModel.findById(compositeId);
      expect(postTags).toBeTruthy();
      expect(postTags?.tags).toHaveLength(1);
      expect(postTags?.tags[0].label).toBe('tech');
      expect(postTags?.tags[0].taggers).toEqual(['user-2']);
    });

    it('should keep the viewer tag_uri of post tags', async () => {
      const tagUri = 'pubky://user-2/pub/pubky.app/tags/TAG01';
      const { compositeId } = await persistAndVerifyPost('post-1', 'user-1', BASE_TIMESTAMP, {
        tags: [
          new TagModel({ label: 'tech', taggers: ['user-2'], taggers_count: 1, relationship: true, tag_uri: tagUri }),
        ],
      });

      const postTags = await PostTagsModel.findById(compositeId);
      expect(postTags?.tags[0].tag_uri).toBe(tagUri);
    });

    it('should handle posts with relationships', async () => {
      const repliedUri = 'https://pubky.app/user-2/pub/pubky.app/posts/parent-post';
      const { compositeId } = await persistAndVerifyPost('post-1', 'user-1', BASE_TIMESTAMP, {
        relationships: {
          replied: repliedUri,
          reposted: null,
          mentioned: ['user-3'],
        },
      });

      const relationships = await PostRelationshipsModel.findById(compositeId);
      expect(relationships).toBeTruthy();
      expect(relationships?.replied).toBe(repliedUri);
      expect(relationships?.reposted).toBeNull();
      expect(relationships?.mentioned).toEqual(['user-3']);
    });

    it('should remove author from post details', async () => {
      const { compositeId } = await persistAndVerifyPost('post-1', 'user-1', BASE_TIMESTAMP);

      const postDetails = await PostDetailsModel.findById(compositeId);
      expect(postDetails).toBeTruthy();
      // Author should not be in details (it's in the composite ID)
      expect(asOpaque<{ author?: string }>(postDetails).author).toBeUndefined();
    });

    it('should handle empty array', async () => {
      const persistDetails = vi.spyOn(PostDetailsModel, 'bulkSave').mockResolvedValue(undefined);
      const persistTtl = vi.spyOn(PostTtlModel, 'bulkSave').mockResolvedValue(undefined);
      await LocalStreamPostsService.persistPosts({ posts: [] });
      expect(persistDetails).not.toHaveBeenCalled();
      expect(persistTtl).not.toHaveBeenCalled();
    });

    it('should handle posts with empty tags array', async () => {
      const { compositeId } = await persistAndVerifyPost('post-1', 'user-1', BASE_TIMESTAMP, {
        tags: [],
      });

      const postTags = await PostTagsModel.findById(compositeId);
      expect(postTags).toBeTruthy();
      expect(postTags?.tags).toEqual([]);
    });

    it('should handle posts with multiple tags', async () => {
      const mockTag1: NexusTag = {
        label: 'tech',
        taggers: ['user-2'],
        taggers_count: 1,
        relationship: true,
      };
      const mockTag2: NexusTag = {
        label: 'coding',
        taggers: ['user-3'],
        taggers_count: 1,
        relationship: false,
      };
      const { compositeId } = await persistAndVerifyPost('post-1', 'user-1', BASE_TIMESTAMP, {
        tags: [new TagModel(mockTag1), new TagModel(mockTag2)],
      });

      const postTags = await PostTagsModel.findById(compositeId);
      expect(postTags).toBeTruthy();
      expect(postTags?.tags).toHaveLength(2);
      expect(postTags?.tags[0].label).toBe('tech');
      expect(postTags?.tags[1].label).toBe('coding');
    });

    it('should handle posts with all null relationships', async () => {
      const { compositeId } = await persistAndVerifyPost('post-1', 'user-1', BASE_TIMESTAMP, {
        relationships: {
          replied: null,
          reposted: null,
          mentioned: [],
        },
      });

      const relationships = await PostRelationshipsModel.findById(compositeId);
      expect(relationships).toBeTruthy();
      expect(relationships?.replied).toBeNull();
      expect(relationships?.reposted).toBeNull();
      expect(relationships?.mentioned).toEqual([]);
    });

    it('should propagate error when bulkSave fails', async () => {
      const mockPosts: NexusPost[] = [createMockNexusPost('post-1', 'user-1')];

      // Mock PostDetailsModel.bulkSave to throw error
      const databaseError = Err.database(DatabaseErrorCode.WRITE_FAILED, 'Failed to save post details', {
        service: ErrorService.Local,
        operation: 'bulkSave',
      });
      vi.spyOn(PostDetailsModel, 'bulkSave').mockRejectedValue(databaseError);

      await expect(LocalStreamPostsService.persistPosts({ posts: mockPosts })).rejects.toThrow(
        'Failed to save post details',
      );
    });

    it('should handle posts with different authors correctly', async () => {
      const mockPosts: NexusPost[] = [
        createMockNexusPost('post-1', 'author-1'),
        createMockNexusPost('post-2', 'author-2'),
        createMockNexusPost('post-3', 'author-1'),
      ];

      await LocalStreamPostsService.persistPosts({ posts: mockPosts });

      // Verify all posts were persisted
      await verifyPostPersisted(buildCompositeId({ pubky: 'author-1', id: 'post-1' }), 'Post post-1 content');
      await verifyPostPersisted(buildCompositeId({ pubky: 'author-2', id: 'post-2' }), 'Post post-2 content');
      await verifyPostPersisted(buildCompositeId({ pubky: 'author-1', id: 'post-3' }), 'Post post-3 content');
    });

    describe('bookmark persistence', () => {
      // Bookmarks are private v1 objects Nexus never sees: the viewer's `bookmark` on a post
      // view only describes an undeletable 0.x copy, so trusting it would resurrect posts the
      // viewer un-bookmarked (ADR-0028). The table is hydrated from the homeserver listing.

      it('ignores the bookmark Nexus reports on a post view', async () => {
        const posts = [
          createMockNexusPost('p1', 'a1', BASE_TIMESTAMP, { bookmark: { id: 'bm-1', indexed_at: 1_000 } }),
          createMockNexusPost('p2', 'a2', BASE_TIMESTAMP),
        ];

        await LocalStreamPostsService.persistPosts({ posts, tagGuard: { viewerId: 'viewer-a' } });

        expect(await BookmarkModel.table.count()).toBe(0);
        expect(await PostDetailsModel.table.get(buildCompositeId({ pubky: 'a1', id: 'p1' }))).toBeTruthy();
      });

      it('keeps a local bookmark the Nexus post view does not report', async () => {
        const postId = buildCompositeId({ pubky: 'a1', id: 'p1' });
        await BookmarkModel.upsert({ id: postId, created_at: 1_000 });

        await LocalStreamPostsService.persistPosts({ posts: [createMockNexusPost('p1', 'a1', BASE_TIMESTAMP)] });

        expect(await BookmarkModel.table.get(postId)).toEqual({ id: postId, created_at: 1_000 });
      });
    });

    describe('moderation persistence', () => {
      const createModeratedPost = (id: string, author = 'author-mod', timestamp = BASE_TIMESTAMP) => {
        const moderationId = getModerationId();
        expect(moderationId).toBeDefined();
        return createMockNexusPost(id, author, timestamp, {
          tags: [
            {
              label: getModeratedTags()[0],
              taggers: [moderationId!],
              taggers_count: 1,
              relationship: false,
            },
          ],
        });
      };

      it('preserves revealed moderation state and created_at when re-persisting without refreshGuard', async () => {
        const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_000);
        const moderatedPost = createModeratedPost('post-mod-1');
        const compositeId = buildCompositeId({ pubky: moderatedPost.details.author, id: moderatedPost.details.id });

        await LocalStreamPostsService.persistPosts({ posts: [moderatedPost] });

        const initialRecord = await ModerationModel.findById(compositeId);
        expect(initialRecord).toBeTruthy();
        expect(initialRecord!.type).toBe(ModerationType.POST);
        expect(initialRecord!.is_blurred).toBe(true);
        const originalCreatedAt = initialRecord!.created_at;

        await LocalModerationService.setUnBlur(compositeId);

        nowSpy.mockReturnValue(5_000);
        await LocalStreamPostsService.persistPosts({ posts: [moderatedPost] });

        const afterRepersist = await ModerationModel.findById(compositeId);
        expect(afterRepersist).toBeTruthy();
        expect(afterRepersist!.is_blurred).toBe(false);
        expect(afterRepersist!.created_at).toBe(originalCreatedAt);
      });

      it('preserves revealed moderation state and created_at when re-persisting with refreshGuard', async () => {
        const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_000);
        const moderatedPost = createModeratedPost('post-mod-2');
        const compositeId = buildCompositeId({ pubky: moderatedPost.details.author, id: moderatedPost.details.id });

        await LocalStreamPostsService.persistPosts({ posts: [moderatedPost] });

        const initialRecord = await ModerationModel.findById(compositeId);
        expect(initialRecord).toBeTruthy();
        expect(initialRecord!.is_blurred).toBe(true);
        const originalCreatedAt = initialRecord!.created_at;

        await LocalModerationService.setUnBlur(compositeId);

        nowSpy.mockReturnValue(5_000);
        await LocalStreamPostsService.persistPosts({
          posts: [moderatedPost],
          refreshGuard: { fetchStartedAt: 4_000 },
        });

        const afterRefresh = await ModerationModel.findById(compositeId);
        expect(afterRefresh).toBeTruthy();
        expect(afterRefresh!.is_blurred).toBe(false);
        expect(afterRefresh!.created_at).toBe(originalCreatedAt);
      });

      it('inserts newly moderated posts while keeping already revealed ones unblurred in the same batch', async () => {
        const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_000);
        const revealedPost = createModeratedPost('post-revealed');
        const newPost = createModeratedPost('post-new');
        const revealedId = buildCompositeId({ pubky: revealedPost.details.author, id: revealedPost.details.id });
        const newId = buildCompositeId({ pubky: newPost.details.author, id: newPost.details.id });

        await LocalStreamPostsService.persistPosts({ posts: [revealedPost] });
        const originalCreatedAt = (await ModerationModel.findById(revealedId))!.created_at;
        await LocalModerationService.setUnBlur(revealedId);

        nowSpy.mockReturnValue(6_000);
        await LocalStreamPostsService.persistPosts({ posts: [revealedPost, newPost] });

        const revealedRecord = await ModerationModel.findById(revealedId);
        expect(revealedRecord).toBeTruthy();
        expect(revealedRecord!.is_blurred).toBe(false);
        expect(revealedRecord!.created_at).toBe(originalCreatedAt);

        const newRecord = await ModerationModel.findById(newId);
        expect(newRecord).toBeTruthy();
        expect(newRecord!.type).toBe(ModerationType.POST);
        expect(newRecord!.is_blurred).toBe(true);
        expect(newRecord!.created_at).toBe(6_000);
      });
    });
  });

  describe('persistPosts - refresh guard', () => {
    // The TTL refresh path passes `refreshGuard`. A local-first edit is newer
    // than anything Nexus returns until Nexus has re-indexed it, and the
    // owner's next edit reads the local row — so an older Nexus copy must not
    // clobber local details. Counts, tags and the TTL still refresh.
    const fetchStartedAt = BASE_TIMESTAMP + 10_000;
    const compositeId = buildCompositeId({ pubky: 'author-1', id: 'edited' });

    const seedLocalRow = async ({ indexedAt, ttlWrittenAt }: { indexedAt: number; ttlWrittenAt: number }) => {
      await PostDetailsModel.table.put({
        id: compositeId,
        content: 'local edit',
        indexed_at: indexedAt,
        kind: 'collection',
        uri: 'pubky://author-1/pub/pubky.app/posts/edited',
        attachments: null,
      });
      await PostTtlModel.table.put({ id: compositeId, lastUpdatedAt: ttlWrittenAt });
    };

    const nexusCopy = (indexedAt: number) => {
      const post = createMockNexusPost('edited', 'author-1', indexedAt, {
        counts: { replies: 7 } as NexusPost['counts'],
      });
      post.details.content = 'nexus copy';
      return post;
    };

    it('keeps details whose TTL row was written at or after the fetch started, still refreshing the rest', async () => {
      // Equality counts as "written since": the edit and the fetch can share a
      // millisecond.
      await seedLocalRow({ indexedAt: BASE_TIMESTAMP, ttlWrittenAt: fetchStartedAt });

      await LocalStreamPostsService.persistPosts({
        posts: [nexusCopy(BASE_TIMESTAMP + 20_000)],
        refreshGuard: { fetchStartedAt },
      });

      expect((await PostDetailsModel.findById(compositeId))!.content).toBe('local edit');
      expect((await PostCountsModel.findById(compositeId))!.replies).toBe(7);
      expect((await PostTtlModel.findById(compositeId))!.lastUpdatedAt).toBeGreaterThan(fetchStartedAt);
    });

    it('keeps details when the Nexus copy is not indexed after the local row', async () => {
      // Nexus has not re-indexed the local edit yet: its copy carries the
      // pre-edit indexed_at.
      await seedLocalRow({ indexedAt: BASE_TIMESTAMP + 5_000, ttlWrittenAt: BASE_TIMESTAMP });

      await LocalStreamPostsService.persistPosts({
        posts: [nexusCopy(BASE_TIMESTAMP + 5_000)],
        refreshGuard: { fetchStartedAt },
      });

      expect((await PostDetailsModel.findById(compositeId))!.content).toBe('local edit');
      expect((await PostCountsModel.findById(compositeId))!.replies).toBe(7);
    });

    it('replaces details when the Nexus copy is indexed after the local row', async () => {
      await seedLocalRow({ indexedAt: BASE_TIMESTAMP, ttlWrittenAt: BASE_TIMESTAMP });

      await LocalStreamPostsService.persistPosts({
        posts: [nexusCopy(BASE_TIMESTAMP + 5_000)],
        refreshGuard: { fetchStartedAt },
      });

      expect((await PostDetailsModel.findById(compositeId))!.content).toBe('nexus copy');
    });

    it('applies no guard to ordinary (non-refresh) persistence', async () => {
      await seedLocalRow({ indexedAt: BASE_TIMESTAMP + 5_000, ttlWrittenAt: fetchStartedAt });

      await LocalStreamPostsService.persistPosts({ posts: [nexusCopy(BASE_TIMESTAMP)] });

      expect((await PostDetailsModel.findById(compositeId))!.content).toBe('nexus copy');
    });

    describe('collections count protection', () => {
      // `recentCollectionCounts` is the only signal: an ordinary persist renews the TTL too, so
      // the TTL cannot tell a local collection write from an overlapping response.
      const localCounts = { id: compositeId, tags: 0, unique_tags: 0, replies: 1, reposts: 0, collections: 3 };

      afterEach(() => {
        recentCollectionCounts.reset();
        recentCollectionEnvelopes.reset();
      });

      it('keeps a collections count the viewer changed locally, on the TTL refresh path', async () => {
        // The save landed before the refresh request started; Nexus has not indexed it yet.
        await seedLocalRow({ indexedAt: BASE_TIMESTAMP, ttlWrittenAt: BASE_TIMESTAMP });
        await PostCountsModel.table.put(localCounts);
        recentCollectionCounts.markWritten(compositeId);

        await LocalStreamPostsService.persistPosts({
          posts: [nexusCopy(BASE_TIMESTAMP + 20_000)],
          refreshGuard: { fetchStartedAt: Date.now() },
        });

        const counts = (await PostCountsModel.findById(compositeId))!;
        expect(counts.collections).toBe(3);
        // Every other count still refreshes from the response.
        expect(counts.replies).toBe(7);
      });

      it('keeps it on forced hydration and cache-miss fills too (no refresh guard)', async () => {
        await seedLocalRow({ indexedAt: BASE_TIMESTAMP, ttlWrittenAt: BASE_TIMESTAMP });
        await PostCountsModel.table.put(localCounts);
        recentCollectionCounts.markWritten(compositeId);

        await LocalStreamPostsService.persistPosts({ posts: [nexusCopy(BASE_TIMESTAMP + 20_000)] });

        const counts = (await PostCountsModel.findById(compositeId))!;
        expect(counts.collections).toBe(3);
        expect(counts.replies).toBe(7);
        // Only the count is guarded here: details still follow the response.
        expect((await PostDetailsModel.findById(compositeId))!.content).toBe('nexus copy');
      });

      it('samples protection behind a local save already queued ahead of the response', async () => {
        // The save's transaction has started but has not marked the post yet when the response
        // arrives: persistence serializes behind it and must see the mark by then.
        await seedLocalRow({ indexedAt: BASE_TIMESTAMP, ttlWrittenAt: BASE_TIMESTAMP });
        await PostCountsModel.table.put({ ...localCounts, collections: 0 });
        const curatorId = buildCompositeId({ pubky: 'author-1', id: 'curator' });
        const envelope = (items: string[]) => JSON.stringify({ name: 'Curated', items });
        await PostDetailsModel.table.put({
          id: curatorId,
          content: envelope([]),
          indexed_at: BASE_TIMESTAMP,
          kind: 'collection',
          uri: 'pubky://author-1/pub/pubky.app/posts/curator',
          attachments: null,
        });

        const save = LocalPostService.edit({
          compositePostId: curatorId,
          content: envelope(['pubky://author-1/pub/pubky.app/posts/edited']),
        });
        await LocalStreamPostsService.persistPosts({ posts: [nexusCopy(BASE_TIMESTAMP + 20_000)] });
        await save;

        expect((await PostCountsModel.findById(compositeId))!.collections).toBe(1);
      });

      it('keeps the envelope of a collection the viewer wrote recently, on every path', async () => {
        // A tag notification on the collection forces a hydration with no refresh guard before
        // Nexus indexed the viewer's save: the copy carries the pre-save envelope.
        const curatorId = buildCompositeId({ pubky: 'author-1', id: 'curator' });
        const curatorEnvelope = (items: string[]) => JSON.stringify({ name: 'Curated', items });
        await PostDetailsModel.table.put({
          id: curatorId,
          content: curatorEnvelope(['pubky://author-1/pub/pubky.app/posts/edited']),
          indexed_at: BASE_TIMESTAMP,
          kind: 'collection',
          uri: 'pubky://author-1/pub/pubky.app/posts/curator',
          attachments: null,
        });
        recentCollectionEnvelopes.markWritten(curatorId);
        const staleCopy = createMockNexusPost('curator', 'author-1', BASE_TIMESTAMP + 20_000, {
          counts: { replies: 7 } as NexusPost['counts'],
        });
        staleCopy.details.kind = 'collection';
        staleCopy.details.content = curatorEnvelope([]);

        await LocalStreamPostsService.persistPosts({ posts: [staleCopy] });

        const details = (await PostDetailsModel.findById(curatorId))!;
        expect(details.content).toBe(curatorEnvelope(['pubky://author-1/pub/pubky.app/posts/edited']));
        // Everything else in the response still lands.
        expect((await PostCountsModel.findById(curatorId))!.replies).toBe(7);
      });

      it('does not count a membership twice when a stale hydration lands between two saves', async () => {
        // Save P into the empty collection C, let a stale copy of C arrive, save P again as the
        // picker would after seeing C unchecked: one membership, one increment.
        await seedLocalRow({ indexedAt: BASE_TIMESTAMP, ttlWrittenAt: BASE_TIMESTAMP });
        await PostCountsModel.table.put({ ...localCounts, collections: 0 });
        const curatorId = buildCompositeId({ pubky: 'author-1', id: 'curator' });
        const curatorEnvelope = (items: string[]) => JSON.stringify({ name: 'Curated', items });
        const itemUri = 'pubky://author-1/pub/pubky.app/posts/edited';
        await PostDetailsModel.table.put({
          id: curatorId,
          content: curatorEnvelope([]),
          indexed_at: BASE_TIMESTAMP,
          kind: 'collection',
          uri: 'pubky://author-1/pub/pubky.app/posts/curator',
          attachments: null,
        });

        await LocalPostService.edit({ compositePostId: curatorId, content: curatorEnvelope([itemUri]) });
        expect((await PostCountsModel.findById(compositeId))!.collections).toBe(1);

        const staleCopy = createMockNexusPost('curator', 'author-1', BASE_TIMESTAMP + 20_000);
        staleCopy.details.kind = 'collection';
        staleCopy.details.content = curatorEnvelope([]);
        await LocalStreamPostsService.persistPosts({ posts: [staleCopy] });
        expect((await PostDetailsModel.findById(curatorId))!.content).toBe(curatorEnvelope([itemUri]));

        await LocalPostService.edit({ compositePostId: curatorId, content: curatorEnvelope([itemUri]) });
        expect((await PostCountsModel.findById(compositeId))!.collections).toBe(1);
      });

      it('takes the response count from an overlapping response that only renewed the TTL', async () => {
        // A TTL batch and a notification batch overlapped: the older response persisted first
        // and stamped the TTL after this request started. No local write happened, so the
        // newer response's total is the truth.
        await seedLocalRow({ indexedAt: BASE_TIMESTAMP, ttlWrittenAt: fetchStartedAt + 1 });
        await PostCountsModel.table.put(localCounts);

        await LocalStreamPostsService.persistPosts({
          posts: [nexusCopy(BASE_TIMESTAMP + 20_000)],
          refreshGuard: { fetchStartedAt },
        });

        const counts = (await PostCountsModel.findById(compositeId))!;
        expect(counts.collections).toBe(0);
        expect(counts.replies).toBe(7);
        // The details guard is still TTL-based and keeps the local row.
        expect((await PostDetailsModel.findById(compositeId))!.content).toBe('local edit');
      });

      it('takes the response count once the protection window has passed', async () => {
        await seedLocalRow({ indexedAt: BASE_TIMESTAMP, ttlWrittenAt: BASE_TIMESTAMP });
        await PostCountsModel.table.put(localCounts);
        recentCollectionCounts.markWritten(compositeId);
        const later = Date.now() + COLLECTIONS_COUNT_PROTECTION_MS;
        const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(later);

        try {
          await LocalStreamPostsService.persistPosts({ posts: [nexusCopy(BASE_TIMESTAMP + 20_000)] });
        } finally {
          nowSpy.mockRestore();
        }

        expect((await PostCountsModel.findById(compositeId))!.collections).toBe(0);
      });

      it('retires a mark with no local counts row behind it, so the next response lands too', async () => {
        // A deleted collection marked a member that was never hydrated: the first response
        // after that is the only count there is, and a later one must still replace it.
        await seedLocalRow({ indexedAt: BASE_TIMESTAMP, ttlWrittenAt: BASE_TIMESTAMP });
        recentCollectionCounts.markWritten(compositeId);
        const withCollections = (collections: number) => {
          const post = nexusCopy(BASE_TIMESTAMP + 20_000);
          post.counts = { ...post.counts, collections };
          return post;
        };

        await LocalStreamPostsService.persistPosts({ posts: [withCollections(1)] });
        expect((await PostCountsModel.findById(compositeId))!.collections).toBe(1);
        expect(recentCollectionCounts.isProtected(compositeId)).toBe(false);

        await LocalStreamPostsService.persistPosts({ posts: [withCollections(0)] });
        expect((await PostCountsModel.findById(compositeId))!.collections).toBe(0);
      });
    });
  });

  describe('persistPosts - tombstone guard', () => {
    // Regression coverage for the bug where Nexus's by-ids endpoint could
    // return a just-deleted post (Nexus eventual consistency between the
    // delete index and the post-by-id read path), and `bulkSave` would
    // overwrite the local `[DELETED]` tombstone written by
    // `LocalPostService.delete`, effectively reanimating the post.

    it('skips writing all records for ids whose existing PostDetails.content is [DELETED]', async () => {
      const compositeId = buildCompositeId({ pubky: 'author-1', id: 'tombstoned' });

      // Seed the tombstone the way `LocalPostService.delete` does.
      await PostDetailsModel.table.put({
        id: compositeId,
        content: DELETED,
        indexed_at: BASE_TIMESTAMP,
        kind: 'collection',
        uri: 'pubky://author-1/pub/pubky.app/posts/tombstoned',
        attachments: null,
      });

      // Use the helper's default content (`Post tombstoned content`) — what
      // matters is that it differs from the `[DELETED]` tombstone we just
      // seeded, so the guard's behavior is observable.
      const reanimating = createMockNexusPost('tombstoned', 'author-1', BASE_TIMESTAMP);

      await LocalStreamPostsService.persistPosts({ posts: [reanimating] });

      // Content must remain the tombstone — Nexus must not be able to
      // overwrite it via the cache-miss flow.
      const persisted = await PostDetailsModel.findById(compositeId);
      expect(persisted!.content).toBe(DELETED);

      // Auxiliary records must NOT be repopulated either — the hard-delete
      // branch removed them deliberately; reinstating them would create
      // orphan records pointing at a deleted post.
      expect(await PostCountsModel.findById(compositeId)).toBeFalsy();
      expect(await PostRelationshipsModel.findById(compositeId)).toBeFalsy();
      expect(await PostTagsModel.findById(compositeId)).toBeFalsy();
    });

    it('still persists non-tombstoned posts in the same batch', async () => {
      const tombstonedId = buildCompositeId({ pubky: 'author-1', id: 'tombstoned' });
      const liveId = buildCompositeId({ pubky: 'author-2', id: 'live' });

      await PostDetailsModel.table.put({
        id: tombstonedId,
        content: DELETED,
        indexed_at: BASE_TIMESTAMP,
        kind: 'short',
        uri: 'pubky://author-1/pub/pubky.app/posts/tombstoned',
        attachments: null,
      });

      const batch = [
        createMockNexusPost('tombstoned', 'author-1', BASE_TIMESTAMP),
        createMockNexusPost('live', 'author-2', BASE_TIMESTAMP),
      ];

      await LocalStreamPostsService.persistPosts({ posts: batch });

      // Tombstone is preserved.
      const tombstone = await PostDetailsModel.findById(tombstonedId);
      expect(tombstone!.content).toBe(DELETED);
      expect(await PostCountsModel.findById(tombstonedId)).toBeFalsy();

      // Live post writes through normally — uses the helper's default content.
      const live = await PostDetailsModel.findById(liveId);
      expect(live!.content).toBe('Post live content');
      expect(await PostCountsModel.findById(liveId)).toBeTruthy();
    });

    it('skips the reanimating write for a Nexus-shaped tombstone (empty content, flag set)', async () => {
      const compositeId = buildCompositeId({ pubky: 'author-1', id: 'flagged' });

      // The current Nexus tombstone shape: content cleared, `deleted: true`.
      await PostDetailsModel.table.put({
        id: compositeId,
        content: '',
        deleted: true,
        indexed_at: BASE_TIMESTAMP,
        kind: 'short',
        uri: 'pubky://author-1/pub/pubky.app/posts/flagged',
        attachments: null,
      });

      await LocalStreamPostsService.persistPosts({
        posts: [createMockNexusPost('flagged', 'author-1', BASE_TIMESTAMP)],
      });

      const persisted = await PostDetailsModel.findById(compositeId);
      expect(persisted!.content).toBe('');
      expect(persisted!.deleted).toBe(true);
      expect(await PostCountsModel.findById(compositeId)).toBeFalsy();
    });

    it('refreshes the freshness record for a tombstoned id so it stops re-fetching every tick', async () => {
      const compositeId = buildCompositeId({ pubky: 'author-1', id: 'tombstoned' });

      // Seed the tombstone with an expired TTL, as the refresh path finds it
      // once `TtlApplication.findStalePostsByIds` has returned the id.
      await PostDetailsModel.table.put({
        id: compositeId,
        content: DELETED,
        indexed_at: BASE_TIMESTAMP,
        kind: 'short',
        uri: 'pubky://author-1/pub/pubky.app/posts/tombstoned',
        attachments: null,
      });
      await PostTtlModel.table.put({ id: compositeId, lastUpdatedAt: BASE_TIMESTAMP });

      const before = Date.now();
      await LocalStreamPostsService.persistPosts({
        posts: [createMockNexusPost('tombstoned', 'author-1', BASE_TIMESTAMP)],
        refreshGuard: { fetchStartedAt: before - 1_000 },
      });

      // Content and auxiliary rows stay protected...
      expect((await PostDetailsModel.findById(compositeId))!.content).toBe(DELETED);
      expect(await PostCountsModel.findById(compositeId)).toBeFalsy();
      // ...but the freshness record must advance, or `findStalePostsByIds`
      // keeps returning the id and the client re-fetches it on every tick.
      expect((await PostTtlModel.findById(compositeId))!.lastUpdatedAt).toBeGreaterThanOrEqual(before);
    });

    it('refreshes the freshness record for a Nexus-shaped tombstone (empty content, flag set)', async () => {
      const compositeId = buildCompositeId({ pubky: 'author-1', id: 'flagged' });

      await PostDetailsModel.table.put({
        id: compositeId,
        content: '',
        deleted: true,
        indexed_at: BASE_TIMESTAMP,
        kind: 'short',
        uri: 'pubky://author-1/pub/pubky.app/posts/flagged',
        attachments: null,
      });
      await PostTtlModel.table.put({ id: compositeId, lastUpdatedAt: BASE_TIMESTAMP });

      const before = Date.now();
      await LocalStreamPostsService.persistPosts({
        posts: [createMockNexusPost('flagged', 'author-1', BASE_TIMESTAMP)],
        refreshGuard: { fetchStartedAt: before - 1_000 },
      });

      const persisted = await PostDetailsModel.findById(compositeId);
      expect(persisted!.content).toBe('');
      expect(persisted!.deleted).toBe(true);
      expect(await PostCountsModel.findById(compositeId)).toBeFalsy();
      expect((await PostTtlModel.findById(compositeId))!.lastUpdatedAt).toBeGreaterThanOrEqual(before);
    });
  });

  describe('persistNewStreamChunk', () => {
    it('should append new stream chunk to existing stream', async () => {
      const initialStream = [postId('post-1'), postId('post-2')];
      const newChunk = [postId('post-3'), postId('post-4')];

      await createStream(initialStream);
      await LocalStreamPostsService.persistNewStreamChunk({ streamId, stream: newChunk });

      await verifyStream([...initialStream, ...newChunk]);
    });

    it('should create stream when it does not exist', async () => {
      const newChunk = [postId('post-1'), postId('post-2')];

      expect(await LocalStreamPostsService.read({ streamId: NON_EXISTENT_STREAM_ID })).toBeNull();

      await LocalStreamPostsService.persistNewStreamChunk({
        streamId: NON_EXISTENT_STREAM_ID,
        stream: newChunk,
      });

      const result = await LocalStreamPostsService.read({ streamId: NON_EXISTENT_STREAM_ID });
      expect(result?.stream).toEqual(newChunk);
    });

    it('should handle appending to empty stream', async () => {
      const newChunk = [postId('post-1'), postId('post-2')];

      await createStream([]);
      await LocalStreamPostsService.persistNewStreamChunk({ streamId, stream: newChunk });

      await verifyStream(newChunk);
    });

    it('should handle appending empty chunk', async () => {
      const initialStream = [postId('post-1')];

      await createStream(initialStream);
      await LocalStreamPostsService.persistNewStreamChunk({ streamId, stream: [] });

      await verifyStream(initialStream);
    });

    it('should filter duplicates when appending new chunk', async () => {
      const initialStream = [postId('post-1'), postId('post-2')];
      const newChunk = [postId('post-2'), postId('post-3')];

      await LocalStreamPostsService.persistPosts({
        posts: [
          createMockNexusPost('post-1', DEFAULT_AUTHOR, BASE_TIMESTAMP),
          createMockNexusPost('post-2', DEFAULT_AUTHOR, BASE_TIMESTAMP + 1),
          createMockNexusPost('post-3', DEFAULT_AUTHOR, BASE_TIMESTAMP + 2),
        ],
      });

      await createStream(initialStream);
      await LocalStreamPostsService.persistNewStreamChunk({
        streamId,
        stream: newChunk,
      });

      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toHaveLength(3);
      expect(result?.stream).toContain(postId('post-1'));
      expect(result?.stream).toContain(postId('post-2'));
      expect(result?.stream).toContain(postId('post-3'));
    });

    it('should sort stream by timestamp in descending order (most recent first)', async () => {
      const initialStream = [postId('post-2'), postId('post-1')];
      const newChunk = [postId('post-3')];

      await LocalStreamPostsService.persistPosts({
        posts: [
          createMockNexusPost('post-2', DEFAULT_AUTHOR, BASE_TIMESTAMP + 2),
          createMockNexusPost('post-1', DEFAULT_AUTHOR, BASE_TIMESTAMP),
          createMockNexusPost('post-3', DEFAULT_AUTHOR, BASE_TIMESTAMP + 5),
        ],
      });

      await createStream(initialStream);
      await LocalStreamPostsService.persistNewStreamChunk({ streamId, stream: newChunk });

      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toEqual([postId('post-3'), postId('post-2'), postId('post-1')]);
    });

    it('should handle posts with missing timestamps (defaults to 0)', async () => {
      const initialStream = [postId('post-1')];
      const newChunk = [postId('post-2')];

      await createStream(initialStream);
      await PostDetailsModel.create({
        id: postId('post-1'),
        content: 'Post 1',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/post-1`,
        attachments: null,
      });

      await LocalStreamPostsService.persistNewStreamChunk({ streamId, stream: newChunk });

      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toEqual([postId('post-1'), postId('post-2')]);
    });

    it('should handle posts with same timestamps (stable sort)', async () => {
      const initialStream = [postId('post-1'), postId('post-2')];
      const newChunk = [postId('post-3'), postId('post-4')];

      await createStream(initialStream);
      await LocalStreamPostsService.persistPosts({
        posts: [
          createMockNexusPost('post-1', DEFAULT_AUTHOR, BASE_TIMESTAMP),
          createMockNexusPost('post-2', DEFAULT_AUTHOR, BASE_TIMESTAMP),
          createMockNexusPost('post-3', DEFAULT_AUTHOR, BASE_TIMESTAMP),
          createMockNexusPost('post-4', DEFAULT_AUTHOR, BASE_TIMESTAMP),
        ],
      });

      await LocalStreamPostsService.persistNewStreamChunk({ streamId, stream: newChunk });

      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toEqual([postId('post-1'), postId('post-2'), postId('post-3'), postId('post-4')]);
    });

    it('should handle mixed timestamps correctly (some posts newer, some older)', async () => {
      const initialStream = [postId('post-1'), postId('post-2')];
      const newChunk = [postId('post-3'), postId('post-4')];

      await LocalStreamPostsService.persistPosts({
        posts: [
          createMockNexusPost('post-1', DEFAULT_AUTHOR, BASE_TIMESTAMP),
          createMockNexusPost('post-2', DEFAULT_AUTHOR, BASE_TIMESTAMP + 1),
          createMockNexusPost('post-3', DEFAULT_AUTHOR, BASE_TIMESTAMP + 5),
          createMockNexusPost('post-4', DEFAULT_AUTHOR, BASE_TIMESTAMP - 1),
        ],
      });

      await createStream(initialStream);
      await LocalStreamPostsService.persistNewStreamChunk({ streamId, stream: newChunk });

      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toEqual([postId('post-3'), postId('post-2'), postId('post-1'), postId('post-4')]);
    });

    it('appends a descending Nexus page in stream order and records its cursor on the row', async () => {
      // Nexus keeps edited and deleted posts at their original stream position while
      // bumping their indexed_at (#2523): a page persisted with its Nexus cursor must not
      // be re-sorted by indexed_at, or those posts float above the raw resume anchor.
      const initialStream = [postId('post-1'), postId('post-2')];
      const newChunk = [postId('post-3'), postId('edited-4')];

      await LocalStreamPostsService.persistPosts({
        posts: [
          createMockNexusPost('post-1', DEFAULT_AUTHOR, BASE_TIMESTAMP + 10),
          createMockNexusPost('post-2', DEFAULT_AUTHOR, BASE_TIMESTAMP + 9),
          createMockNexusPost('post-3', DEFAULT_AUTHOR, BASE_TIMESTAMP + 8),
          // Edited after everything else was indexed: indexed_at is the newest of all.
          createMockNexusPost('edited-4', DEFAULT_AUTHOR, BASE_TIMESTAMP + 500),
        ],
      });

      await createStream(initialStream);
      await LocalStreamPostsService.persistNewStreamChunk({
        streamId,
        stream: newChunk,
        tailCursor: BASE_TIMESTAMP + 7,
      });

      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toEqual([...initialStream, ...newChunk]);
      expect(result?.tailCursor).toBe(BASE_TIMESTAMP + 7);
    });

    it('keeps the deepest Nexus cursor when a shallower page is persisted again', async () => {
      await LocalStreamPostsService.persistNewStreamChunk({
        streamId,
        stream: [postId('post-1'), postId('post-2')],
        tailCursor: BASE_TIMESTAMP + 9,
      });
      await LocalStreamPostsService.persistNewStreamChunk({
        streamId,
        stream: [postId('post-3')],
        tailCursor: BASE_TIMESTAMP + 8,
      });
      // A concurrent walker re-fetching an already cached page must not raise the cursor.
      await LocalStreamPostsService.persistNewStreamChunk({
        streamId,
        stream: [postId('post-2'), postId('post-3')],
        tailCursor: BASE_TIMESTAMP + 9,
      });

      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toEqual([postId('post-1'), postId('post-2'), postId('post-3')]);
      expect(result?.tailCursor).toBe(BASE_TIMESTAMP + 8);
    });

    it('takes the incoming cursor when the row has no ids left to extend', async () => {
      // An emptied row (e.g. every bookmark removed) must not keep a stale deep cursor, or
      // the next seam would skip everything above it.
      await LocalStreamPostsService.upsert({ streamId, stream: [], tailCursor: BASE_TIMESTAMP + 1 });

      await LocalStreamPostsService.persistNewStreamChunk({
        streamId,
        stream: [postId('post-1')],
        tailCursor: BASE_TIMESTAMP + 50,
      });

      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toEqual([postId('post-1')]);
      expect(result?.tailCursor).toBe(BASE_TIMESTAMP + 50);
    });

    it('returns the stored row so the caller can position its resume anchor in it', async () => {
      await createStream([]);
      await expect(
        LocalStreamPostsService.persistNewStreamChunk({ streamId, stream: [postId('post-1'), postId('post-2')] }),
      ).resolves.toEqual([postId('post-1'), postId('post-2')]);
      await expect(
        LocalStreamPostsService.persistNewStreamChunk({
          streamId,
          stream: [postId('post-2'), postId('post-3')],
          tailCursor: BASE_TIMESTAMP + 3,
        }),
      ).resolves.toEqual([postId('post-1'), postId('post-2'), postId('post-3')]);
      // A page that only repeats cached ids still answers with the whole row.
      await expect(
        LocalStreamPostsService.persistNewStreamChunk({
          streamId,
          stream: [postId('post-1')],
          tailCursor: BASE_TIMESTAMP + 3,
        }),
      ).resolves.toEqual([postId('post-1'), postId('post-2'), postId('post-3')]);
    });

    it('stores a cursor-less reply row newest-first from creation and normalizes one an earlier build left unsorted', async () => {
      // Hydration creates a reply row in the by-ids response order (oldest first for an
      // ascending page); `useReplyStream` reverses the row for display, so it must be
      // newest-first from the start. A repeated page leaves a sorted row untouched, and
      // re-orders a row an earlier build stored in hydration order.
      const replyStreamId = 'post_replies:user-1:parent' as PostStreamId;
      await LocalStreamPostsService.persistPosts({
        posts: [
          createMockNexusPost('reply-old', DEFAULT_AUTHOR, BASE_TIMESTAMP + 1),
          createMockNexusPost('reply-mid', DEFAULT_AUTHOR, BASE_TIMESTAMP + 2),
          createMockNexusPost('reply-new', DEFAULT_AUTHOR, BASE_TIMESTAMP + 3),
        ],
      });
      const oldestFirst = [postId('reply-old'), postId('reply-mid'), postId('reply-new')];
      const newestFirst = [postId('reply-new'), postId('reply-mid'), postId('reply-old')];

      await expect(
        LocalStreamPostsService.persistNewStreamChunk({ streamId: replyStreamId, stream: oldestFirst }),
      ).resolves.toEqual(newestFirst);

      const upsertSpy = vi.spyOn(PostStreamModel, 'upsert');
      await expect(
        LocalStreamPostsService.persistNewStreamChunk({ streamId: replyStreamId, stream: oldestFirst }),
      ).resolves.toEqual(newestFirst);
      expect(upsertSpy).not.toHaveBeenCalled();

      // A row an earlier build left in hydration order is normalized by the repeated page.
      await LocalStreamPostsService.upsert({ streamId: replyStreamId, stream: oldestFirst });
      await expect(
        LocalStreamPostsService.persistNewStreamChunk({ streamId: replyStreamId, stream: oldestFirst }),
      ).resolves.toEqual(newestFirst);
      expect((await LocalStreamPostsService.read({ streamId: replyStreamId }))?.stream).toEqual(newestFirst);
    });

    it('does not rewrite or re-sort the row when a page adds no new ids', async () => {
      await LocalStreamPostsService.persistPosts({
        posts: [
          createMockNexusPost('post-1', DEFAULT_AUTHOR, BASE_TIMESTAMP + 1),
          // Edited after post-1: newer indexed_at, but Nexus keeps it below post-1.
          createMockNexusPost('edited-2', DEFAULT_AUTHOR, BASE_TIMESTAMP + 500),
        ],
      });
      await LocalStreamPostsService.upsert({
        streamId,
        stream: [postId('post-1'), postId('edited-2')],
        tailCursor: BASE_TIMESTAMP,
      });
      const upsertSpy = vi.spyOn(PostStreamModel, 'upsert');

      // A cursor-less all-duplicates page (e.g. the empty end page or a hydration pass) must
      // not float edited-2 above post-1 by re-sorting the whole row on indexed_at.
      await LocalStreamPostsService.persistNewStreamChunk({ streamId, stream: [postId('edited-2')] });
      await LocalStreamPostsService.persistNewStreamChunk({ streamId, stream: [], tailCursor: BASE_TIMESTAMP });

      expect(upsertSpy).not.toHaveBeenCalled();
      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toEqual([postId('post-1'), postId('edited-2')]);
      expect(result?.tailCursor).toBe(BASE_TIMESTAMP);
    });

    it('appends a cursor-less chunk to a score-backed row without re-sorting and preserves the persisted cursor', async () => {
      await LocalStreamPostsService.persistPosts({
        posts: [
          createMockNexusPost('post-1', DEFAULT_AUTHOR, BASE_TIMESTAMP + 1),
          createMockNexusPost('post-2', DEFAULT_AUTHOR, BASE_TIMESTAMP + 5),
        ],
      });
      await LocalStreamPostsService.persistNewStreamChunk({
        streamId,
        stream: [postId('post-1')],
        tailCursor: BASE_TIMESTAMP + 1,
      });

      // A hydration-discovered id carries no Nexus position; the row's order is Nexus's and
      // a newer indexed_at (an edit) must not float the id above the raw anchor.
      await LocalStreamPostsService.persistNewStreamChunk({ streamId, stream: [postId('post-2')] });

      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toEqual([postId('post-1'), postId('post-2')]);
      expect(result?.tailCursor).toBe(BASE_TIMESTAMP + 1);
    });

    it('preserves bookmark stream membership order instead of sorting by post timestamp', async () => {
      const bookmarkStreamId = PostStreamTypes.TIMELINE_BOOKMARKS_ALL;
      const initialStream = [postId('saved-newer')];
      const newChunk = [postId('saved-older')];

      await LocalStreamPostsService.persistPosts({
        posts: [
          createMockNexusPost('saved-newer', DEFAULT_AUTHOR, BASE_TIMESTAMP),
          createMockNexusPost('saved-older', DEFAULT_AUTHOR, BASE_TIMESTAMP + 10),
        ],
      });

      await LocalStreamPostsService.upsert({ streamId: bookmarkStreamId, stream: initialStream });
      await LocalStreamPostsService.persistNewStreamChunk({ streamId: bookmarkStreamId, stream: newChunk });

      const result = await LocalStreamPostsService.read({ streamId: bookmarkStreamId });
      expect(result?.stream).toEqual([postId('saved-newer'), postId('saved-older')]);
    });

    it("sorts a cursor-less chunk by timestamp on a Tagged-as feed whose only domain tag is 'bookmarks'", async () => {
      // A user tag label, not the bookmarks stream: its rows are ordered like any Nexus timeline.
      const taggedAsStreamId = buildWotDomainStreamId(StreamSorting.TIMELINE, 2, 'all', ['bookmarks'], ['rust']);
      const initialStream = [postId('tagged-older')];
      const newChunk = [postId('tagged-newer')];

      await LocalStreamPostsService.persistPosts({
        posts: [
          createMockNexusPost('tagged-older', DEFAULT_AUTHOR, BASE_TIMESTAMP),
          createMockNexusPost('tagged-newer', DEFAULT_AUTHOR, BASE_TIMESTAMP + 10),
        ],
      });

      await LocalStreamPostsService.upsert({ streamId: taggedAsStreamId, stream: initialStream });
      await LocalStreamPostsService.persistNewStreamChunk({ streamId: taggedAsStreamId, stream: newChunk });

      const result = await LocalStreamPostsService.read({ streamId: taggedAsStreamId });
      expect(result?.stream).toEqual([postId('tagged-newer'), postId('tagged-older')]);
    });

    it('should handle duplicates within new chunk itself', async () => {
      const initialStream = [postId('post-1')];
      const newChunk = [postId('post-2'), postId('post-2'), postId('post-3')];

      await LocalStreamPostsService.persistPosts({
        posts: [
          createMockNexusPost('post-1', DEFAULT_AUTHOR, BASE_TIMESTAMP),
          createMockNexusPost('post-2', DEFAULT_AUTHOR, BASE_TIMESTAMP + 1),
          createMockNexusPost('post-3', DEFAULT_AUTHOR, BASE_TIMESTAMP + 2),
        ],
      });

      await createStream(initialStream);
      await LocalStreamPostsService.persistNewStreamChunk({ streamId, stream: newChunk });

      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream.filter((id) => id === postId('post-2')).length).toBe(2);
      expect(result?.stream).toHaveLength(4);
    });

    it('should propagate error when PostStreamModel.findById throws in persistNewStreamChunk', async () => {
      const databaseError = Err.database(DatabaseErrorCode.QUERY_FAILED, 'Database query failed', {
        service: ErrorService.Local,
        operation: 'findById',
        context: { streamId },
      });
      vi.spyOn(PostStreamModel, 'findById').mockRejectedValue(databaseError);

      await expect(
        LocalStreamPostsService.persistNewStreamChunk({
          streamId,
          stream: [postId('post-1')],
        }),
      ).rejects.toThrow('Database query failed');
    });

    it('should propagate error when PostDetailsModel.findByIdsPreserveOrder throws', async () => {
      await createStream([postId('post-1')]);

      const databaseError = Err.database(DatabaseErrorCode.QUERY_FAILED, 'Database query failed', {
        service: ErrorService.Local,
        operation: 'findByIdsPreserveOrder',
      });
      vi.spyOn(PostDetailsModel, 'findByIdsPreserveOrder').mockRejectedValue(databaseError);

      await expect(
        LocalStreamPostsService.persistNewStreamChunk({
          streamId,
          stream: [postId('post-2')],
        }),
      ).rejects.toThrow('Database query failed');
    });

    it('should propagate error when PostStreamModel.upsert throws in persistNewStreamChunk', async () => {
      await createStream([postId('post-1')]);
      await LocalStreamPostsService.persistPosts({
        posts: [createMockNexusPost('post-1', DEFAULT_AUTHOR), createMockNexusPost('post-2', DEFAULT_AUTHOR)],
      });

      const databaseError = Err.database(DatabaseErrorCode.WRITE_FAILED, 'Failed to upsert stream', {
        service: ErrorService.Local,
        operation: 'upsert',
        context: { streamId },
      });
      vi.spyOn(PostStreamModel, 'upsert').mockRejectedValue(databaseError);

      await expect(
        LocalStreamPostsService.persistNewStreamChunk({
          streamId,
          stream: [postId('post-2')],
        }),
      ).rejects.toThrow('Failed to upsert stream');
    });
  });

  describe('getStreamHead', () => {
    it('should return timestamp from unread stream when it exists', async () => {
      const unreadPostId = postId('unread-post');
      const postId1 = postId('post-1');
      const timestamp = BASE_TIMESTAMP + 100;

      // Create unread stream
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [unreadPostId]);
      await PostDetailsModel.create({
        id: unreadPostId,
        content: 'Unread post',
        kind: 'short',
        indexed_at: timestamp,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/unread-post`,
        attachments: null,
      });

      // Create post stream (should not be used)
      await createStream([postId1]);
      await PostDetailsModel.create({
        id: postId1,
        content: 'Post 1',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/post-1`,
        attachments: null,
      });

      const result = await LocalStreamPostsService.getStreamHead({ streamId });

      expect(result).toBe(timestamp);
    });

    it('should return timestamp from post stream when unread stream does not exist', async () => {
      const postId1 = postId('post-1');
      const timestamp = BASE_TIMESTAMP + 50;

      await createStream([postId1]);
      await PostDetailsModel.create({
        id: postId1,
        content: 'Post 1',
        kind: 'short',
        indexed_at: timestamp,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/post-1`,
        attachments: null,
      });

      const result = await LocalStreamPostsService.getStreamHead({ streamId });

      expect(result).toBe(timestamp);
    });

    it('should return FORCE_FETCH_NEW_POSTS when stream does not exist', async () => {
      const result = await LocalStreamPostsService.getStreamHead({
        streamId: NON_EXISTENT_STREAM_ID,
      });

      expect(result).toBe(FORCE_FETCH_NEW_POSTS);
    });

    it('should return SKIP_FETCH_NEW_POSTS when post details not found', async () => {
      const postId1 = postId('post-1');

      await createStream([postId1]);
      // Don't create post details

      const result = await LocalStreamPostsService.getStreamHead({ streamId });

      expect(result).toBe(SKIP_FETCH_NEW_POSTS);
    });

    it('should propagate error when underlying model throws', async () => {
      const databaseError = Err.database(DatabaseErrorCode.QUERY_FAILED, 'Database query failed', {
        service: ErrorService.Local,
        operation: 'getStreamHead',
        context: { streamId },
      });
      vi.spyOn(UnreadPostStreamModel, 'getStreamHead').mockRejectedValue(databaseError);

      await expect(LocalStreamPostsService.getStreamHead({ streamId })).rejects.toThrow('Database query failed');
    });

    it('should return timestamp from post stream when unread stream is empty', async () => {
      const postId1 = postId('post-1');
      const timestamp = BASE_TIMESTAMP + 50;

      // Create empty unread stream
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [] as string[]);

      // Create post stream with valid post
      await createStream([postId1]);
      await PostDetailsModel.create({
        id: postId1,
        content: 'Post 1',
        kind: 'short',
        indexed_at: timestamp,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/post-1`,
        attachments: null,
      });

      const result = await LocalStreamPostsService.getStreamHead({ streamId });

      // Should fall through to post stream since unread is empty
      expect(result).toBe(timestamp);
    });

    it('should return FORCE_FETCH_NEW_POSTS when post stream is empty', async () => {
      // Create empty post stream
      await createStream([]);

      const result = await LocalStreamPostsService.getStreamHead({ streamId });

      expect(result).toBe(FORCE_FETCH_NEW_POSTS);
    });

    it('should return SKIP_FETCH_NEW_POSTS when unread stream head exists but post details missing', async () => {
      const unreadPostId = postId('unread-post');

      // Create unread stream with post ID
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [unreadPostId]);
      // Don't create post details

      const result = await LocalStreamPostsService.getStreamHead({ streamId });

      expect(result).toBe(SKIP_FETCH_NEW_POSTS);
    });

    it('should return FORCE_FETCH_NEW_POSTS when both streams are empty', async () => {
      // Create empty unread stream
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [] as string[]);
      // Create empty post stream
      await createStream([]);

      const result = await LocalStreamPostsService.getStreamHead({ streamId });

      expect(result).toBe(FORCE_FETCH_NEW_POSTS);
    });

    it('should return SKIP_FETCH_NEW_POSTS when unread stream is empty and post stream head exists but details missing', async () => {
      const postId1 = postId('post-1');

      // Create empty unread stream
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [] as string[]);

      // Create post stream with post ID but no details
      await createStream([postId1]);
      // Don't create post details

      const result = await LocalStreamPostsService.getStreamHead({ streamId });

      expect(result).toBe(SKIP_FETCH_NEW_POSTS);
    });
  });

  describe('prependToStream', () => {
    it('keeps the persisted Nexus cursor when prepending and removing', async () => {
      await LocalStreamPostsService.upsert({ streamId, stream: [postId('post-1')], tailCursor: BASE_TIMESTAMP + 3 });

      await LocalStreamPostsService.prependToStream({ streamId, compositePostId: postId('post-0') });
      expect((await LocalStreamPostsService.read({ streamId }))?.tailCursor).toBe(BASE_TIMESTAMP + 3);

      await LocalStreamPostsService.removeFromStream({ streamId, compositePostId: postId('post-0') });
      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toEqual([postId('post-1')]);
      expect(result?.tailCursor).toBe(BASE_TIMESTAMP + 3);
    });

    it('drops the Nexus cursor when a post deletion empties the row or a local prepend re-seeds it', async () => {
      // `LocalPostService` mutates rows through the model directly; the same rule applies.
      // The base model's static `this` generic does not narrow for PostStreamModel here (TS2684,
      // as in mute-pagination.test.ts); the runtime call matches production usage.
      const model = PostStreamModel as {
        removeItems: (id: PostStreamId, items: string[]) => Promise<void>;
        prependItems: (id: PostStreamId, items: string[]) => Promise<void>;
      };
      await LocalStreamPostsService.upsert({ streamId, stream: [postId('post-1')], tailCursor: BASE_TIMESTAMP + 3 });

      await model.removeItems(streamId, [postId('post-1')]);
      expect((await LocalStreamPostsService.read({ streamId }))?.tailCursor).toBeUndefined();

      await LocalStreamPostsService.upsert({ streamId, stream: [], tailCursor: BASE_TIMESTAMP + 3 });
      await model.prependItems(streamId, [postId('post-0')]);
      const reseeded = await LocalStreamPostsService.read({ streamId });
      expect(reseeded?.stream).toEqual([postId('post-0')]);
      expect(reseeded?.tailCursor).toBeUndefined();

      // A prepend onto a non-empty row keeps the cursor its ids were fetched with.
      await LocalStreamPostsService.upsert({ streamId, stream: [postId('post-1')], tailCursor: BASE_TIMESTAMP + 3 });
      await model.prependItems(streamId, [postId('post-0')]);
      expect((await LocalStreamPostsService.read({ streamId }))?.tailCursor).toBe(BASE_TIMESTAMP + 3);
    });

    it('drops the Nexus cursor when the row empties or is re-seeded from empty', async () => {
      // A cursor describes the ids below the row; once the row has none it would only make
      // the next seam skip everything above it (e.g. every bookmark removed, then one re-added).
      await LocalStreamPostsService.upsert({ streamId, stream: [postId('post-1')], tailCursor: BASE_TIMESTAMP + 3 });

      await LocalStreamPostsService.removeFromStream({ streamId, compositePostId: postId('post-1') });
      const emptied = await LocalStreamPostsService.read({ streamId });
      expect(emptied?.stream).toEqual([]);
      expect(emptied?.tailCursor).toBeUndefined();

      await LocalStreamPostsService.upsert({ streamId, stream: [], tailCursor: BASE_TIMESTAMP + 3 });
      await LocalStreamPostsService.prependToStream({ streamId, compositePostId: postId('post-0') });
      const reseeded = await LocalStreamPostsService.read({ streamId });
      expect(reseeded?.stream).toEqual([postId('post-0')]);
      expect(reseeded?.tailCursor).toBeUndefined();
    });

    it('should prepend post ID to existing stream', async () => {
      const initialStream = [postId('post-1'), postId('post-2')];
      const newPostId = postId('post-0');

      await createStream(initialStream);
      await LocalStreamPostsService.prependToStream({ streamId, compositePostId: newPostId });

      await verifyStream([newPostId, ...initialStream]);
    });

    it('should create new stream if it does not exist', async () => {
      const newPostId = postId('post-1');

      await LocalStreamPostsService.prependToStream({ streamId, compositePostId: newPostId });

      await verifyStream([newPostId]);
    });

    it('should not add if post ID already exists in stream', async () => {
      const initialStream = [postId('post-1'), postId('post-2')];
      const existingPostId = postId('post-1');

      await createStream(initialStream);
      await LocalStreamPostsService.prependToStream({ streamId, compositePostId: existingPostId });

      // Stream should remain unchanged
      await verifyStream(initialStream);
    });

    it('should propagate error when underlying model throws', async () => {
      const databaseError = Err.database(DatabaseErrorCode.QUERY_FAILED, 'Database query failed', {
        service: ErrorService.Local,
        operation: 'prependToStream',
        context: { streamId },
      });
      vi.spyOn(PostStreamModel, 'findById').mockRejectedValue(databaseError);

      await expect(
        LocalStreamPostsService.prependToStream({ streamId, compositePostId: postId('post-1') }),
      ).rejects.toThrow('Database query failed');
    });
  });

  describe('removeFromStream', () => {
    it('should remove post ID from existing stream', async () => {
      const initialStream = [postId('post-1'), postId('post-2'), postId('post-3')];
      const postToRemove = postId('post-2');

      await createStream(initialStream);
      await LocalStreamPostsService.removeFromStream({ streamId, compositePostId: postToRemove });

      await verifyStream([postId('post-1'), postId('post-3')]);
    });

    it('should do nothing if stream does not exist', async () => {
      await expect(
        LocalStreamPostsService.removeFromStream({
          streamId: NON_EXISTENT_STREAM_ID,
          compositePostId: postId('post-1'),
        }),
      ).resolves.not.toThrow();
    });

    it('should remove all occurrences if post ID appears multiple times', async () => {
      const postToRemove = postId('post-2');
      const initialStream = [postId('post-1'), postToRemove, postId('post-3'), postToRemove];

      await createStream(initialStream);
      await LocalStreamPostsService.removeFromStream({ streamId, compositePostId: postToRemove });

      await verifyStream([postId('post-1'), postId('post-3')]);
    });

    it('should propagate error when underlying model throws', async () => {
      const databaseError = Err.database(DatabaseErrorCode.QUERY_FAILED, 'Database query failed', {
        service: ErrorService.Local,
        operation: 'removeFromStream',
        context: { streamId },
      });
      vi.spyOn(PostStreamModel, 'findById').mockRejectedValue(databaseError);

      await expect(
        LocalStreamPostsService.removeFromStream({ streamId, compositePostId: postId('post-1') }),
      ).rejects.toThrow('Database query failed');
    });
  });

  describe('mergeUnreadStreamWithPostStream', () => {
    it('should merge unread and post streams', async () => {
      const unreadStream = [postId('unread-1'), postId('unread-2')];
      const postStream = [postId('post-1'), postId('post-2')];

      await UnreadPostStreamModel.upsert(streamId as PostStreamId, unreadStream);
      await createStream(postStream);

      await LocalStreamPostsService.mergeUnreadStreamWithPostStream({ streamId });

      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toEqual([...unreadStream, ...postStream]);
    });

    it('keeps the persisted Nexus cursor: unread posts extend the head, not the tail', async () => {
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [postId('unread-1')]);
      await LocalStreamPostsService.upsert({ streamId, stream: [postId('post-1')], tailCursor: BASE_TIMESTAMP + 3 });

      await LocalStreamPostsService.mergeUnreadStreamWithPostStream({ streamId });

      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toEqual([postId('unread-1'), postId('post-1')]);
      expect(result?.tailCursor).toBe(BASE_TIMESTAMP + 3);
    });

    it('keeps the polled order above the row even when the row head is an own post written after the poll', async () => {
      // Re-sorting by indexed_at would put the own post on top, but it would also promote an
      // edited row head above newer polled posts and hand its bumped indexed_at to the next
      // head poll. The own post sits below the polled ones until the next poll returns it.
      await LocalStreamPostsService.persistPosts({
        posts: [
          createMockNexusPost('polled-1', DEFAULT_AUTHOR, BASE_TIMESTAMP + 10),
          createMockNexusPost('own-new', DEFAULT_AUTHOR, BASE_TIMESTAMP + 20),
          createMockNexusPost('post-1', DEFAULT_AUTHOR, BASE_TIMESTAMP + 1),
        ],
      });
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [postId('polled-1')]);
      await LocalStreamPostsService.upsert({
        streamId,
        stream: [postId('own-new'), postId('post-1')],
        tailCursor: BASE_TIMESTAMP,
      });

      await LocalStreamPostsService.mergeUnreadStreamWithPostStream({ streamId });
      expect((await LocalStreamPostsService.read({ streamId }))?.stream).toEqual([
        postId('polled-1'),
        postId('own-new'),
        postId('post-1'),
      ]);

      // The next poll returns the own post above the polled head; the merge puts it on top.
      await LocalStreamPostsService.persistUnreadNewStreamChunk({ streamId, stream: [postId('own-new')] });
      await LocalStreamPostsService.mergeUnreadStreamWithPostStream({ streamId });
      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toEqual([postId('own-new'), postId('polled-1'), postId('post-1')]);
      expect(result?.tailCursor).toBe(BASE_TIMESTAMP);
    });

    it('lets an id both rows hold take the unread position', async () => {
      // The user's own post was prepended locally, then the poll returned it as well.
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [postId('own'), postId('polled-1')]);
      await LocalStreamPostsService.upsert({
        streamId,
        stream: [postId('own'), postId('post-1')],
        tailCursor: BASE_TIMESTAMP,
      });

      await LocalStreamPostsService.mergeUnreadStreamWithPostStream({ streamId });

      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toEqual([postId('own'), postId('polled-1'), postId('post-1')]);
    });

    it('keeps both the unread row and the cached pages in stream order, never re-sorting by indexed_at', async () => {
      await LocalStreamPostsService.persistPosts({
        posts: [
          createMockNexusPost('unread-newest', DEFAULT_AUTHOR, BASE_TIMESTAMP + 20),
          // Polled below unread-newest, then edited: its indexed_at is now the highest of all.
          createMockNexusPost('unread-edited', DEFAULT_AUTHOR, BASE_TIMESTAMP + 900),
          createMockNexusPost('post-1', DEFAULT_AUTHOR, BASE_TIMESTAMP + 1),
          // Edited after everything else: Nexus keeps it below post-1 regardless.
          createMockNexusPost('edited-2', DEFAULT_AUTHOR, BASE_TIMESTAMP + 500),
        ],
      });
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [postId('unread-newest'), postId('unread-edited')]);
      await LocalStreamPostsService.upsert({
        streamId,
        stream: [postId('post-1'), postId('edited-2')],
        tailCursor: BASE_TIMESTAMP,
      });

      await LocalStreamPostsService.mergeUnreadStreamWithPostStream({ streamId });

      const result = await LocalStreamPostsService.read({ streamId });
      expect(result?.stream).toEqual([
        postId('unread-newest'),
        postId('unread-edited'),
        postId('post-1'),
        postId('edited-2'),
      ]);
      expect(result?.tailCursor).toBe(BASE_TIMESTAMP);
    });

    it('should do nothing if unread stream does not exist', async () => {
      await createStream([postId('post-1')]);

      await LocalStreamPostsService.mergeUnreadStreamWithPostStream({ streamId });

      // Stream should remain unchanged
      await verifyStream([postId('post-1')]);
    });

    it('should do nothing if post stream does not exist', async () => {
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [postId('unread-1')]);

      await LocalStreamPostsService.mergeUnreadStreamWithPostStream({ streamId });

      // Post stream should not be created
      const result = await LocalStreamPostsService.read({ streamId });
      expect(result).toBeNull();
    });

    it('should propagate error when underlying model throws', async () => {
      const databaseError = Err.database(DatabaseErrorCode.QUERY_FAILED, 'Database query failed', {
        service: ErrorService.Local,
        operation: 'mergeUnreadStreamWithPostStream',
        context: { streamId },
      });
      vi.spyOn(UnreadPostStreamModel, 'findById').mockRejectedValue(databaseError);

      await expect(LocalStreamPostsService.mergeUnreadStreamWithPostStream({ streamId })).rejects.toThrow(
        'Database query failed',
      );
    });

    it('should deduplicate posts that exist in both streams', async () => {
      const sharedPostId = postId('shared-post');
      const unreadStream = [postId('unread-1'), sharedPostId];
      const postStream = [sharedPostId, postId('post-1')];

      await UnreadPostStreamModel.upsert(streamId as PostStreamId, unreadStream);
      await createStream(postStream);

      await LocalStreamPostsService.mergeUnreadStreamWithPostStream({ streamId });

      const result = await LocalStreamPostsService.read({ streamId });
      // Shared post should only appear once, from the unread stream
      expect(result?.stream).toEqual([postId('unread-1'), sharedPostId, postId('post-1')]);
    });

    it('should filter out deleted posts from unread stream during merge', async () => {
      // Setup: unread stream has a deleted post and a normal post
      const deletedPostId = postId('deleted-post');
      const normalUnreadPostId = postId('unread-normal');
      const unreadStream = [deletedPostId, normalUnreadPostId];
      const postStream = [postId('post-1')];

      // Create post details - one deleted, one normal
      await PostDetailsModel.create({
        id: deletedPostId,
        content: DELETED,
        kind: 'short',
        indexed_at: BASE_TIMESTAMP + 2,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/deleted-post`,
        attachments: null,
      });
      await PostDetailsModel.create({
        id: normalUnreadPostId,
        content: 'Normal unread post',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP + 1,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/unread-normal`,
        attachments: null,
      });
      await PostDetailsModel.create({
        id: postId('post-1'),
        content: 'Post 1',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/post-1`,
        attachments: null,
      });

      await UnreadPostStreamModel.upsert(streamId as PostStreamId, unreadStream);
      await createStream(postStream);

      await LocalStreamPostsService.mergeUnreadStreamWithPostStream({ streamId });

      const result = await LocalStreamPostsService.read({ streamId });
      // Deleted post should NOT be in the merged stream
      expect(result?.stream).not.toContain(deletedPostId);
      // Normal posts should be present, sorted by timestamp (descending)
      expect(result?.stream).toEqual([normalUnreadPostId, postId('post-1')]);
    });
  });

  describe('persistUnreadNewStreamChunk', () => {
    it('places a late, older poll response below the newer ids it overlaps', async () => {
      // Two tabs poll the head; the newer response lands first. The older one holds one id
      // the row does not have yet, and it is older than everything in the row.
      const newer = Array.from({ length: 10 }, (_, i) => postId(`post-${11 - i}`)); // 11..2
      const older = Array.from({ length: 10 }, (_, i) => postId(`post-${10 - i}`)); // 10..1
      await LocalStreamPostsService.persistUnreadNewStreamChunk({ streamId, stream: newer });

      await expect(LocalStreamPostsService.persistUnreadNewStreamChunk({ streamId, stream: older })).resolves.toEqual([
        postId('post-1'),
      ]);
      expect((await UnreadPostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([
        ...newer,
        postId('post-1'),
      ]);
    });

    it('puts the newer ids of a later overlapping poll on top, in page order', async () => {
      const first = [postId('post-11'), postId('post-10'), postId('post-9')];
      await LocalStreamPostsService.persistUnreadNewStreamChunk({ streamId, stream: first });

      await LocalStreamPostsService.persistUnreadNewStreamChunk({
        streamId,
        stream: [postId('post-13'), postId('post-12'), postId('post-11'), postId('post-10')],
      });

      expect((await UnreadPostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([
        postId('post-13'),
        postId('post-12'),
        postId('post-11'),
        postId('post-10'),
        postId('post-9'),
      ]);
    });

    it('should create new unread stream if it does not exist', async () => {
      const newChunk = [postId('post-1'), postId('post-2')];

      await LocalStreamPostsService.persistUnreadNewStreamChunk({
        streamId,
        stream: newChunk,
      });

      const result = await UnreadPostStreamModel.findById(streamId as PostStreamId);
      expect(result?.stream).toEqual(newChunk);
    });

    it('should prepend new posts to existing unread stream', async () => {
      const initialStream = [postId('post-3'), postId('post-4')];
      const newChunk = [postId('post-1'), postId('post-2')];

      await UnreadPostStreamModel.upsert(streamId as PostStreamId, initialStream);
      await LocalStreamPostsService.persistUnreadNewStreamChunk({
        streamId,
        stream: newChunk,
      });

      const result = await UnreadPostStreamModel.findById(streamId as PostStreamId);
      expect(result?.stream).toEqual([...newChunk, ...initialStream]);
    });

    it('filters duplicates and places an id the page lists after a cached one below it', async () => {
      const initialStream = [postId('post-1'), postId('post-2')];
      // The page is in Nexus order: post-3 comes after post-2, so it is older than post-2.
      const newChunk = [postId('post-2'), postId('post-3')];

      await UnreadPostStreamModel.upsert(streamId as PostStreamId, initialStream);
      await LocalStreamPostsService.persistUnreadNewStreamChunk({
        streamId,
        stream: newChunk,
      });

      const result = await UnreadPostStreamModel.findById(streamId as PostStreamId);
      expect(result?.stream).toEqual([...initialStream, postId('post-3')]);
    });

    it('should do nothing if all new posts are duplicates', async () => {
      const initialStream = [postId('post-1'), postId('post-2')];
      const newChunk = [postId('post-1'), postId('post-2')];

      await UnreadPostStreamModel.upsert(streamId as PostStreamId, initialStream);
      await LocalStreamPostsService.persistUnreadNewStreamChunk({
        streamId,
        stream: newChunk,
      });

      const result = await UnreadPostStreamModel.findById(streamId as PostStreamId);
      expect(result?.stream).toEqual(initialStream);
    });

    // Regression test for reply count bug: when duplicate posts arrive in batches,
    // the function must return only the actually new posts so counts are updated correctly.
    // Previously, the function returned void and the caller used the full batch size,
    // causing reply counts to inflate when the same posts arrived multiple times.
    it('should return only actually new post IDs to prevent count inflation from duplicates', async () => {
      const initialStream = [postId('post-1'), postId('post-2')];
      // Batch contains 3 posts, but 2 are duplicates
      const batchWithDuplicates = [postId('post-2'), postId('post-3'), postId('post-1')];

      await UnreadPostStreamModel.upsert(streamId as PostStreamId, initialStream);

      const newPostIds = await LocalStreamPostsService.persistUnreadNewStreamChunk({
        streamId,
        stream: batchWithDuplicates,
      });

      // Must return only the 1 new post, not 3 (the batch size)
      // This is critical: using batch size (3) instead of actual new count (1)
      // would cause reply counts to be inflated by 2 extra
      expect(newPostIds).toEqual([postId('post-3')]);
      expect(newPostIds.length).toBe(1);
    });

    it('should return all posts when stream does not exist yet', async () => {
      const newChunk = [postId('post-1'), postId('post-2'), postId('post-3')];

      const newPostIds = await LocalStreamPostsService.persistUnreadNewStreamChunk({
        streamId,
        stream: newChunk,
      });

      expect(newPostIds).toEqual(newChunk);
      expect(newPostIds.length).toBe(3);
    });

    it('should return empty array when all posts are duplicates', async () => {
      const initialStream = [postId('post-1'), postId('post-2')];
      const allDuplicates = [postId('post-1'), postId('post-2')];

      await UnreadPostStreamModel.upsert(streamId as PostStreamId, initialStream);

      const newPostIds = await LocalStreamPostsService.persistUnreadNewStreamChunk({
        streamId,
        stream: allDuplicates,
      });

      // Must return empty array, not the batch size of 2
      expect(newPostIds).toEqual([]);
      expect(newPostIds.length).toBe(0);
    });

    it('should propagate error when underlying model throws', async () => {
      const databaseError = Err.database(DatabaseErrorCode.QUERY_FAILED, 'Database query failed', {
        service: ErrorService.Local,
        operation: 'persistUnreadNewStreamChunk',
        context: { streamId },
      });
      vi.spyOn(UnreadPostStreamModel, 'findById').mockRejectedValue(databaseError);

      await expect(
        LocalStreamPostsService.persistUnreadNewStreamChunk({
          streamId,
          stream: [postId('post-1')],
        }),
      ).rejects.toThrow('Database query failed');
    });
  });

  describe('bulkSave', () => {
    it('should save multiple streams', async () => {
      const streamId1 = PostStreamTypes.TIMELINE_ALL_ALL;
      const streamId2 = PostStreamTypes.TIMELINE_FOLLOWING_ALL;
      const stream1 = [postId('post-1'), postId('post-2')];
      const stream2 = [postId('post-3'), postId('post-4')];

      await LocalStreamPostsService.bulkSave({
        postStreams: [
          { streamId: streamId1, stream: stream1 },
          { streamId: streamId2, stream: stream2 },
        ],
      });

      const result1 = await LocalStreamPostsService.read({ streamId: streamId1 });
      const result2 = await LocalStreamPostsService.read({ streamId: streamId2 });

      expect(result1?.stream).toEqual(stream1);
      expect(result2?.stream).toEqual(stream2);
    });

    it('should propagate error when upsert throws', async () => {
      const databaseError = Err.database(DatabaseErrorCode.WRITE_FAILED, 'Failed to upsert stream', {
        service: ErrorService.Local,
        operation: 'bulkSave',
        context: { streamId },
      });
      vi.spyOn(PostStreamModel, 'upsert').mockRejectedValue(databaseError);

      await expect(
        LocalStreamPostsService.bulkSave({
          postStreams: [{ streamId, stream: [postId('post-1')] }],
        }),
      ).rejects.toThrow('Failed to upsert stream');
    });
  });

  describe('readUnreadStream', () => {
    it('should return unread stream when it exists', async () => {
      const unreadPostIds = [postId('unread-1'), postId('unread-2')];
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, unreadPostIds);

      const result = await LocalStreamPostsService.readUnreadStream({ streamId });

      expect(result).toBeTruthy();
      expect(result!.stream).toEqual(unreadPostIds);
    });

    it('should return null when unread stream does not exist', async () => {
      const result = await LocalStreamPostsService.readUnreadStream({
        streamId: NON_EXISTENT_STREAM_ID,
      });

      expect(result).toBeNull();
    });

    it('should propagate error when UnreadPostStreamModel.findById throws', async () => {
      const databaseError = Err.database(DatabaseErrorCode.QUERY_FAILED, 'Database query failed', {
        service: ErrorService.Local,
        operation: 'readUnreadStream',
        context: { streamId },
      });
      vi.spyOn(UnreadPostStreamModel, 'findById').mockRejectedValue(databaseError);

      await expect(LocalStreamPostsService.readUnreadStream({ streamId })).rejects.toThrow('Database query failed');
    });
  });

  describe('markUnreadPostsAsRead', () => {
    it('moves only selected posts, retaining pending and later arrivals and the tail cursor', async () => {
      const ready = postId('ready');
      const pending = postId('pending');
      const later = postId('later');
      const existing = postId('existing');
      await LocalStreamPostsService.upsert({ streamId, stream: [existing], tailCursor: BASE_TIMESTAMP });
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [pending, ready]);
      await LocalStreamPostsService.persistUnreadNewStreamChunk({ streamId, stream: [later] });

      await LocalStreamPostsService.markUnreadPostsAsRead({ streamId, postIds: [ready] });

      expect((await PostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([ready, existing]);
      expect((await PostStreamModel.findById(streamId as PostStreamId))?.tailCursor).toBe(BASE_TIMESTAMP);
      expect((await UnreadPostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([later, pending]);
    });

    it('creates the main row before acknowledging posts when the cache is empty', async () => {
      const ready = postId('ready');
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [ready]);

      await LocalStreamPostsService.markUnreadPostsAsRead({ streamId, postIds: [ready] });

      expect((await PostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([ready]);
      expect(await UnreadPostStreamModel.findById(streamId as PostStreamId)).toBeNull();
    });

    it('rolls back the merge if acknowledgement fails', async () => {
      const ready = postId('ready');
      const pending = postId('pending');
      const existing = postId('existing');
      await createStream([existing]);
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [ready, pending]);
      const error = Err.database(DatabaseErrorCode.WRITE_FAILED, 'Could not acknowledge posts', {
        service: ErrorService.Local,
        operation: 'markUnreadPostsAsRead',
      });
      vi.spyOn(UnreadPostStreamModel, 'upsert').mockRejectedValueOnce(error);

      await expect(LocalStreamPostsService.markUnreadPostsAsRead({ streamId, postIds: [ready] })).rejects.toBe(error);

      expect((await PostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([existing]);
      expect((await UnreadPostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([ready, pending]);
    });

    it('serializes a concurrent poll with acknowledgement without restoring the read post', async () => {
      const ready = postId('ready');
      const pending = postId('pending');
      const later = postId('later');
      await createStream([postId('existing')]);
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [ready, pending]);

      await Promise.all([
        LocalStreamPostsService.persistUnreadNewStreamChunk({ streamId, stream: [later] }),
        LocalStreamPostsService.markUnreadPostsAsRead({ streamId, postIds: [ready] }),
      ]);

      expect((await UnreadPostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([later, pending]);
    });
  });

  describe('markUnreadPostsAsReadFromResolvableHead', () => {
    const createDetails = async (id: string, content = `Content for ${id}`, deleted?: boolean) => {
      await PostDetailsModel.create({
        id,
        content,
        ...(deleted !== undefined && { deleted }),
        kind: 'short',
        indexed_at: BASE_TIMESTAMP + 1,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/${id}`,
        attachments: null,
      });
    };
    // Rows cached from older builds carry the legacy sentinel; Nexus now clears content and sets the flag.
    const TOMBSTONE_SHAPES = [
      { shape: 'legacy sentinel', content: DELETED, deleted: undefined },
      { shape: 'Nexus-shaped', content: '', deleted: true },
    ];

    it('merges from the first hydrated id, keeping the pending id above it unread and the tail cursor', async () => {
      const ready = postId('ready');
      const pending = postId('pending');
      const existing = postId('existing');
      await LocalStreamPostsService.upsert({ streamId, stream: [existing], tailCursor: BASE_TIMESTAMP });
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [pending, ready]);
      await createDetails(ready);

      await LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead({ streamId });

      const postStream = await LocalStreamPostsService.read({ streamId });
      expect(postStream?.stream).toEqual([ready, existing]);
      expect(postStream?.tailCursor).toBe(BASE_TIMESTAMP);
      expect((await UnreadPostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([pending]);
    });

    it('merges a pending id below a hydrated one with it, so it keeps its polled position', async () => {
      const ready = postId('ready');
      const pending = postId('pending');
      const existing = postId('existing');
      await createStream([existing]);
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [ready, pending]);
      await createDetails(ready);

      await LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead({ streamId });

      await verifyStream([ready, pending, existing]);
      expect(await UnreadPostStreamModel.findById(streamId as PostStreamId)).toBeNull();
    });

    it('holds back only the leading run of ids without details', async () => {
      const first = postId('first-pending');
      const second = postId('second-pending');
      const ready = postId('ready');
      const between = postId('between-pending');
      const older = postId('older');
      const existing = postId('existing');
      await createStream([existing]);
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [first, second, ready, between, older]);
      await createDetails(ready);
      await createDetails(older);

      await LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead({ streamId });

      await verifyStream([ready, between, older, existing]);
      expect((await UnreadPostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([first, second]);
    });

    it.each(TOMBSTONE_SHAPES)(
      'acknowledges a leading $shape tombstone and keeps the pending id below it unread',
      async (tombstone) => {
        const deleted = postId('deleted');
        const pending = postId('pending');
        const existing = postId('existing');
        await createStream([existing]);
        await UnreadPostStreamModel.upsert(streamId as PostStreamId, [deleted, pending]);
        await createDetails(deleted, tombstone.content, tombstone.deleted);

        await LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead({ streamId });

        await verifyStream([existing]);
        expect((await UnreadPostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([pending]);
      },
    );

    it.each(TOMBSTONE_SHAPES)(
      'acknowledges a $shape tombstone between the held-back ids and the head',
      async (tombstone) => {
        const pending = postId('pending');
        const deleted = postId('deleted');
        const ready = postId('ready');
        const existing = postId('existing');
        await createStream([existing]);
        await UnreadPostStreamModel.upsert(streamId as PostStreamId, [pending, deleted, ready]);
        await createDetails(deleted, tombstone.content, tombstone.deleted);
        await createDetails(ready);

        await LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead({ streamId });

        await verifyStream([ready, existing]);
        expect((await UnreadPostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([pending]);
      },
    );

    it.each(TOMBSTONE_SHAPES)(
      'drops a $shape tombstone below the head while merging the rest in order',
      async (tombstone) => {
        const ready = postId('ready');
        const deleted = postId('deleted');
        const older = postId('older');
        const existing = postId('existing');
        await createStream([existing]);
        await UnreadPostStreamModel.upsert(streamId as PostStreamId, [ready, deleted, older]);
        await createDetails(ready);
        await createDetails(deleted, tombstone.content, tombstone.deleted);
        await createDetails(older);

        await LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead({ streamId });

        await verifyStream([ready, older, existing]);
        expect(await UnreadPostStreamModel.findById(streamId as PostStreamId)).toBeNull();
      },
    );

    it('merges a live post with empty content as the head instead of treating it as a tombstone', async () => {
      const emptyLive = postId('empty-live');
      const pending = postId('pending');
      const existing = postId('existing');
      await createStream([existing]);
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [emptyLive, pending]);
      // An attachments-only post: Nexus sends empty content with `deleted: false`.
      await createDetails(emptyLive, '', false);

      await LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead({ streamId });

      await verifyStream([emptyLive, pending, existing]);
      expect(await UnreadPostStreamModel.findById(streamId as PostStreamId)).toBeNull();
    });

    it('leaves both rows untouched when no unread id has details yet', async () => {
      const pending = postId('pending');
      const existing = postId('existing');
      await createStream([existing]);
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [pending]);
      const upsertPostStream = vi.spyOn(PostStreamModel, 'upsert');
      const upsertUnread = vi.spyOn(UnreadPostStreamModel, 'upsert');

      await LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead({ streamId });

      expect(upsertPostStream).not.toHaveBeenCalled();
      expect(upsertUnread).not.toHaveBeenCalled();
      await verifyStream([existing]);
      expect((await UnreadPostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([pending]);
    });

    it('drops the unread row without seeding a main row when the cache is empty', async () => {
      const ready = postId('ready');
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [ready]);
      await createDetails(ready);

      await LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead({ streamId });

      await verifyStreamDoesNotExist();
      expect(await UnreadPostStreamModel.findById(streamId as PostStreamId)).toBeNull();
    });

    it('drops the unread row instead of seeding a main row that removals emptied', async () => {
      const ready = postId('ready');
      const pending = postId('pending');
      const removed = postId('removed');
      await LocalStreamPostsService.upsert({ streamId, stream: [removed], tailCursor: BASE_TIMESTAMP });
      await PostStreamModel.removeItems(streamId as PostStreamId, [removed]);
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [ready, pending]);
      await createDetails(ready);

      await LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead({ streamId });

      const postStream = await LocalStreamPostsService.read({ streamId });
      expect(postStream?.stream).toEqual([]);
      expect(postStream?.tailCursor).toBeUndefined();
      expect(await UnreadPostStreamModel.findById(streamId as PostStreamId)).toBeNull();
    });

    it('leaves the main row alone when removals emptied the unread row', async () => {
      const existing = postId('existing');
      const removed = postId('removed');
      await createStream([existing]);
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [removed]);
      await UnreadPostStreamModel.removeItems(streamId as PostStreamId, [removed]);
      const upsertPostStream = vi.spyOn(PostStreamModel, 'upsert');

      await LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead({ streamId });

      expect(upsertPostStream).not.toHaveBeenCalled();
      await verifyStream([existing]);
      expect((await UnreadPostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([]);
    });

    it('rolls back the merge if acknowledgement fails', async () => {
      const pending = postId('pending');
      const ready = postId('ready');
      const existing = postId('existing');
      await createStream([existing]);
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [pending, ready]);
      await createDetails(ready);
      const error = Err.database(DatabaseErrorCode.WRITE_FAILED, 'Could not acknowledge posts', {
        service: ErrorService.Local,
        operation: 'markUnreadPostsAsReadFromResolvableHead',
      });
      vi.spyOn(UnreadPostStreamModel, 'upsert').mockRejectedValueOnce(error);

      await expect(LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead({ streamId })).rejects.toBe(error);

      await verifyStream([existing]);
      expect((await UnreadPostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([pending, ready]);
    });

    it('leaves the main row alone when there is no unread row', async () => {
      const existing = postId('existing');
      await createStream([existing]);
      const upsertPostStream = vi.spyOn(PostStreamModel, 'upsert');

      await LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead({ streamId });

      expect(upsertPostStream).not.toHaveBeenCalled();
      await verifyStream([existing]);
    });

    it('serializes a concurrent poll with the merge so a new arrival is neither lost nor acknowledged', async () => {
      const pending = postId('pending');
      const ready = postId('ready');
      const later = postId('later');
      const existing = postId('existing');
      await createStream([existing]);
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [pending, ready]);
      await createDetails(ready);

      await Promise.all([
        LocalStreamPostsService.persistUnreadNewStreamChunk({ streamId, stream: [later] }),
        LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead({ streamId }),
      ]);

      await verifyStream([ready, existing]);
      expect((await UnreadPostStreamModel.findById(streamId as PostStreamId))?.stream).toEqual([later, pending]);
    });

    it('classifies inside the transaction so an id hydrated meanwhile ends up in exactly one row', async () => {
      const pending = postId('pending');
      const existing = postId('existing');
      await createStream([existing]);
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [pending]);

      await Promise.all([
        createDetails(pending),
        LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead({ streamId }),
      ]);

      const mainHolds = (await LocalStreamPostsService.read({ streamId }))?.stream.includes(pending) ?? false;
      const unreadHolds =
        (await UnreadPostStreamModel.findById(streamId as PostStreamId))?.stream.includes(pending) ?? false;
      expect([mainHolds, unreadHolds].filter(Boolean)).toHaveLength(1);
    });
  });

  describe('clearUnreadStream', () => {
    it('acknowledges only the selected IDs and preserves later arrivals', async () => {
      const selectedId = postId('selected');
      const laterId = postId('later');
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, [selectedId]);
      const selected = (await LocalStreamPostsService.readUnreadStream({ streamId }))!.stream;
      await LocalStreamPostsService.persistUnreadNewStreamChunk({ streamId, stream: [laterId] });

      const cleared = await LocalStreamPostsService.clearUnreadStream({ streamId, postIds: selected });

      expect(cleared).toEqual([selectedId]);
      expect((await LocalStreamPostsService.readUnreadStream({ streamId }))?.stream).toEqual([laterId]);
    });

    it('leaves the unread stream intact when no IDs were selected', async () => {
      const unreadIds = [postId('pending')];
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, unreadIds);

      expect(await LocalStreamPostsService.clearUnreadStream({ streamId, postIds: [] })).toEqual([]);
      expect((await LocalStreamPostsService.readUnreadStream({ streamId }))?.stream).toEqual(unreadIds);
    });

    it('should clear unread stream and return post IDs', async () => {
      const unreadPostIds = [postId('unread-1'), postId('unread-2'), postId('unread-3')];
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, unreadPostIds);

      const result = await LocalStreamPostsService.clearUnreadStream({ streamId });

      expect(result).toEqual(unreadPostIds);
      const clearedStream = await UnreadPostStreamModel.findById(streamId as PostStreamId);
      expect(clearedStream).toBeNull();
    });

    it('should return empty array when unread stream does not exist', async () => {
      const result = await LocalStreamPostsService.clearUnreadStream({
        streamId: NON_EXISTENT_STREAM_ID,
      });

      expect(result).toEqual([]);
    });

    it('should handle empty unread stream', async () => {
      await UnreadPostStreamModel.create(streamId as PostStreamId, [] as string[]);

      const result = await LocalStreamPostsService.clearUnreadStream({ streamId });

      expect(result).toEqual([]);
      const clearedStream = await UnreadPostStreamModel.findById(streamId as PostStreamId);
      expect(clearedStream).toBeNull();
    });

    it('should propagate error when UnreadPostStreamModel.findById throws', async () => {
      const databaseError = Err.database(DatabaseErrorCode.QUERY_FAILED, 'Database query failed', {
        service: ErrorService.Local,
        operation: 'clearUnreadStream',
        context: { streamId },
      });
      vi.spyOn(UnreadPostStreamModel, 'findById').mockRejectedValue(databaseError);

      await expect(LocalStreamPostsService.clearUnreadStream({ streamId })).rejects.toThrow('Database query failed');
    });

    it('should propagate error when UnreadPostStreamModel.deleteById throws', async () => {
      const unreadPostIds = [postId('unread-1')];
      await UnreadPostStreamModel.upsert(streamId as PostStreamId, unreadPostIds);

      const databaseError = Err.database(DatabaseErrorCode.DELETE_FAILED, 'Failed to delete unread stream', {
        service: ErrorService.Local,
        operation: 'clearUnreadStream',
        context: { streamId },
      });
      vi.spyOn(UnreadPostStreamModel, 'deleteById').mockRejectedValue(databaseError);

      await expect(LocalStreamPostsService.clearUnreadStream({ streamId })).rejects.toThrow(
        'Failed to delete unread stream',
      );
    });
  });

  describe('getNotPersistedPostsInCache', () => {
    it('should return post IDs that are not in cache', async () => {
      const postIds = [postId('post-1'), postId('post-2'), postId('post-3')];
      // Only persist post-1
      await PostDetailsModel.create({
        id: postId('post-1'),
        content: 'Post 1',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/post-1`,
        attachments: null,
      });

      const result = await LocalStreamPostsService.getNotPersistedPostsInCache(postIds);

      expect(result).toEqual([postId('post-2'), postId('post-3')]);
    });

    it('should return empty array when all posts are in cache', async () => {
      const postIds = [postId('post-1'), postId('post-2')];
      // Persist both posts
      await PostDetailsModel.create({
        id: postId('post-1'),
        content: 'Post 1',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/post-1`,
        attachments: null,
      });
      await PostDetailsModel.create({
        id: postId('post-2'),
        content: 'Post 2',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP + 1,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/post-2`,
        attachments: null,
      });

      const result = await LocalStreamPostsService.getNotPersistedPostsInCache(postIds);

      expect(result).toEqual([]);
    });

    it('should return all post IDs when none are in cache', async () => {
      const postIds = [postId('post-1'), postId('post-2')];

      const result = await LocalStreamPostsService.getNotPersistedPostsInCache(postIds);

      expect(result).toEqual(postIds);
    });

    it('should handle empty array', async () => {
      const result = await LocalStreamPostsService.getNotPersistedPostsInCache([]);

      expect(result).toEqual([]);
    });

    it('should preserve order of missing posts', async () => {
      const postIds = [postId('post-1'), postId('post-2'), postId('post-3'), postId('post-4')];
      // Only persist post-2
      await PostDetailsModel.create({
        id: postId('post-2'),
        content: 'Post 2',
        kind: 'short',
        indexed_at: BASE_TIMESTAMP,
        uri: `https://pubky.app/${DEFAULT_AUTHOR}/pub/pubky.app/posts/post-2`,
        attachments: null,
      });

      const result = await LocalStreamPostsService.getNotPersistedPostsInCache(postIds);

      // Should preserve order: post-1, post-3, post-4 (post-2 is filtered out)
      expect(result).toEqual([postId('post-1'), postId('post-3'), postId('post-4')]);
    });

    it('should propagate error when PostDetailsModel.findByIdsPreserveOrder throws', async () => {
      const postIds = [postId('post-1')];
      const databaseError = Err.database(DatabaseErrorCode.QUERY_FAILED, 'Database query failed', {
        service: ErrorService.Local,
        operation: 'getNotPersistedPostsInCache',
      });
      vi.spyOn(PostDetailsModel, 'findByIdsPreserveOrder').mockRejectedValue(databaseError);

      await expect(LocalStreamPostsService.getNotPersistedPostsInCache(postIds)).rejects.toThrow(
        'Database query failed',
      );
    });
  });
});
