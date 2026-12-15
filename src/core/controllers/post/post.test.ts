import { buildFile, buildPost, buildUri, decodeContent, decodeObject, toPath } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { FileApplication } from '@/application/file/file';
import { PostApplication } from '@/application/post/post';
import { TagKind } from '@/application/tag/tag.types';
import { COLLECTION_LAYOUT } from '@/config/collections';
import { POST_MAX_TAGS } from '@/config/posts';
import type { TCreatePostParams, TFetchPostTaggersParams } from '@/controllers/post/post.types';
import { db } from '@/database/franky/franky';
import { AuthErrorCode, ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { getComposerEmbedUrl } from '@/libs/post/postEmbedUrl';
import type { Pubky } from '@/models/models.types';
import { buildCompositeId } from '@/models/models.utils';
import { PostCountsModel } from '@/models/post/counts/postCounts';
import { PostDetailsModel } from '@/models/post/details/postDetails';
import type { PostDetailsModelSchema } from '@/models/post/details/postDetails.schema';
import { PostRelationshipsModel } from '@/models/post/relationships/postRelationships';
import { PostTagsModel } from '@/models/post/tags/postTags';
import type { TFileAttachmentResult } from '@/pipes/file/file.types';
import type { TCollectionEdit } from '@/pipes/pipes.types';
import { CollectionPostContent } from '@/pipes/post/post.collection';
import { postReferenceSpellings } from '@/pipes/post/post.reference';
import { HomeserverService } from '@/services/homeserver/homeserver';
import type { NexusTaggers } from '@/services/nexus/nexus.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { stubMemoryHomeserver } from '@/test-utils/homeserver';
import { mockSession } from '@/test-utils/pubky';
import { withFrozenSpecClock } from '@/test-utils/spec-clock';

// Mock HomeserverService
vi.mock('@/services/homeserver/homeserver', () => ({
  HomeserverService: {
    putBlob: vi.fn(),
    list: vi.fn(),
    listAll: vi.fn(),
    getBytes: vi.fn(),
    getBytesIfExists: vi.fn(),
    getFreshBytes: vi.fn(),
    request: vi.fn(),
    exists: vi.fn(),
    delete: vi.fn(),
    deleteIdempotent: vi.fn(),
    createWriteFence: vi.fn(() => ({ enter: () => undefined, assertCurrent: () => undefined })),
  },
}));

// Mock FileApplication
vi.mock('@/application/file/file', () => ({
  FileApplication: {
    upload: vi.fn(),
    delete: vi.fn(),
    toFileAttachment: vi.fn(),
    commitCreate: vi.fn(),
    commitDelete: vi.fn(),
    getMetadata: vi.fn(),
  },
}));

// Mock TagApplication
vi.mock('@/application/tag/tag', () => ({
  TagApplication: {
    create: vi.fn(),
    commitCreate: vi.fn().mockResolvedValue(undefined),
  },
}));

// Test data
const testData = {
  authorPubky: 'pxnu33x7jtpx9ar1ytsi4yxbp6a5o36gwhffs8zoxmbuptici1jy' as Pubky,
  postId: '0035QZPT4QG00',
  get fullPostId() {
    return buildCompositeId({ pubky: this.authorPubky, id: this.postId });
  },
};
/** The v1 reference of the fixture post. */
const postUrl = `pubky://${testData.authorPubky}/pub/social/v1/posts/${testData.postId}`;

/** The media URL an upload of `body` gets: content addressed, so known in advance. */
const mediaUrl = (body: string, type: string) =>
  buildFile(testData.authorPubky, { bytes: new TextEncoder().encode(body), type }).url;

/** An upload as the application normalizes it, without the clean-up. */
const mockUpload = async ({ file }: { file: File }): Promise<TFileAttachmentResult> => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return {
    media: buildFile(testData.authorPubky, { bytes, type: file.type }),
    bytes,
    name: file.name,
    contentType: file.type,
  };
};

/** The post the last PUT wrote, decoded as a reader would. */
const lastPutPost = () => {
  const [{ url, blob }] = vi.mocked(HomeserverService.putBlob).mock.calls.at(-1)!;
  return decodeObject(url, blob, 'post');
};

// Helper functions
const createPostParams = (content: string, parentPostId?: string): TCreatePostParams => ({
  content,
  authorId: testData.authorPubky,
  parentPostId,
});

const setupExistingPost = async () => {
  const postDetails: PostDetailsModelSchema = {
    id: testData.fullPostId,
    content: 'Test post content',
    indexed_at: Date.now(),
    kind: 'short',
    uri: `pubky://${testData.authorPubky}/pub/pubky.app/posts/${testData.postId}`,
    attachments: null,
  };

  await PostDetailsModel.table.add(postDetails);
  await PostCountsModel.table.add({
    id: testData.fullPostId,
    tags: 0,
    unique_tags: 0,
    replies: 0,
    reposts: 0,
  });
  await PostRelationshipsModel.table.add({
    id: testData.fullPostId,
    replied: null,
    reposted: null,
    mentioned: [],
  });
};

const setupAuthUser = (pubky: Pubky) => {
  const authStore = useAuthStore.getState();
  authStore.init({
    currentUserPubky: pubky,
    session: mockSession(),
    hasProfile: false,
  });
};

const cleanupAuthUser = () => {
  useAuthStore.getState().reset();
};

/**
 * The collection change the controller passed to `PostApplication.commitEdit`, and what it does to the
 * collection the controller read: the controller sends the change, not the next item list, and the
 * application applies it to the stored head under the post lock.
 */
const passedCollectionEdit = (
  commitEditSpy: MockInstance<typeof PostApplication.commitEdit>,
  details: Awaited<ReturnType<typeof PostApplication.getDetails>>,
) => {
  expect(commitEditSpy).toHaveBeenCalledTimes(1);
  const [{ compositePostId, edit }] = commitEditSpy.mock.calls[0];
  const change = edit.collection;
  if (!change) throw new Error('no collection change was passed');
  if (!details) throw new Error('no collection was read');
  const current = CollectionPostContent.parse(details.content);
  if (!current) throw new Error('the collection read is not a collection');
  return { compositePostId, change, applied: CollectionPostContent.apply(current, change) };
};

/** What an item change does to the "Saved posts" collection the tests read: the same envelope with `items`. */
const appliedItems = (items: string[]) => ({
  name: 'Saved posts',
  description: '',
  items,
  cover_image: undefined,
  layout: COLLECTION_LAYOUT.CARDS,
});

// TODO: Refactor the dynamic `await import('./post')` / application-module import.
// pattern in these tests to static top-level imports in a follow-up PR.
describe('PostController', () => {
  beforeEach(async () => {
    vi.clearAllMocks();

    // Mock the homeserver PUT to resolve successfully
    vi.spyOn(HomeserverService, 'putBlob').mockResolvedValue(undefined);
    vi.spyOn(FileApplication, 'commitCreate').mockResolvedValue(undefined);

    // Initialize database and clear tables
    await db.initialize();
    await db.transaction(
      'rw',
      [PostDetailsModel.table, PostCountsModel.table, PostRelationshipsModel.table, PostTagsModel.table],
      async () => {
        await PostDetailsModel.table.clear();
        await PostCountsModel.table.clear();
        await PostRelationshipsModel.table.clear();
        await PostTagsModel.table.clear();
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getDetails', () => {
    it('should return post details when post exists', async () => {
      await setupExistingPost();
      const { PostController } = await import('./post');

      const result = await PostController.getDetails({ compositeId: testData.fullPostId });

      expect(result).toBeDefined();
      expect(result?.id).toBe(testData.fullPostId);
      expect(result?.content).toBe('Test post content');
      expect(result?.kind).toBe('short');
      expect(result?.uri).toBe(`pubky://${testData.authorPubky}/pub/pubky.app/posts/${testData.postId}`);
    });

    it('should return null when post not found', async () => {
      const { PostController } = await import('./post');

      const result = await PostController.getDetails({ compositeId: 'nonexistent:post' });

      expect(result).toBeNull();
    });
  });

  describe('getDetailsByIds', () => {
    it('should return post details aligned to input order with undefined for missing posts', async () => {
      await setupExistingPost();
      const { PostController } = await import('./post');

      const result = await PostController.getDetailsByIds({
        compositeIds: ['nonexistent:post', testData.fullPostId],
      });

      expect(result).toHaveLength(2);
      expect(result[0]).toBeUndefined();
      expect(result[1]?.id).toBe(testData.fullPostId);
    });

    it('should return an empty array when given no ids', async () => {
      const { PostController } = await import('./post');

      const result = await PostController.getDetailsByIds({ compositeIds: [] });

      expect(result).toEqual([]);
    });
  });

  describe('getRelationshipsByIds', () => {
    it('should return relationships aligned to input order with undefined for missing posts', async () => {
      await setupExistingPost();
      const { PostController } = await import('./post');

      const result = await PostController.getRelationshipsByIds({
        compositeIds: ['nonexistent:post', testData.fullPostId],
      });

      expect(result).toHaveLength(2);
      expect(result[0]).toBeUndefined();
      expect(result[1]?.id).toBe(testData.fullPostId);
    });

    it('should return an empty array when given no ids', async () => {
      const { PostController } = await import('./post');

      const result = await PostController.getRelationshipsByIds({ compositeIds: [] });

      expect(result).toEqual([]);
    });
  });

  describe('getCounts', () => {
    it('should return post counts when they exist', async () => {
      await setupExistingPost();
      const { PostController } = await import('./post');

      const result = await PostController.getCounts({ compositeId: testData.fullPostId });

      expect(result).toBeDefined();
      expect(result!.id).toBe(testData.fullPostId);
      expect(result!.tags).toBe(0);
      expect(result!.unique_tags).toBe(0);
      expect(result!.replies).toBe(0);
      expect(result!.reposts).toBe(0);
    });

    it('should return null when post not found', async () => {
      const { PostController } = await import('./post');

      const result = await PostController.getCounts({ compositeId: 'nonexistent:post' });

      expect(result).toBeNull();
    });

    it('should include all count fields in response', async () => {
      await setupExistingPost();

      // Update counts to non-zero values
      await PostCountsModel.table.update(testData.fullPostId, {
        tags: 5,
        unique_tags: 3,
        replies: 10,
        reposts: 2,
      });

      const { PostController } = await import('./post');
      const result = await PostController.getCounts({ compositeId: testData.fullPostId });

      expect(result!.tags).toBe(5);
      expect(result!.unique_tags).toBe(3);
      expect(result!.replies).toBe(10);
      expect(result!.reposts).toBe(2);
    });
  });

  describe('getReplies', () => {
    it('returns the replies stored under either spelling of the parent, 0.x and v1 (ADR-0027)', async () => {
      const { PostController } = await import('./post');

      // Nexus serves the 0.x spelling for a reply written before the parent's author migrated; a v1 reply
      // references the parent the way `buildUri` spells it, pinned as the `postUrl` literal. One thread finds both.
      const legacyParentUri = `pubky://${testData.authorPubky}/pub/pubky.app/posts/${testData.postId}`;
      const legacyReplyId = buildCompositeId({ pubky: fakeOwner(2), id: '0035QZPT4QG01' });
      const v1ReplyId = buildCompositeId({ pubky: fakeOwner(3), id: '0035QZPT4QG02' });

      await PostRelationshipsModel.table.bulkAdd([
        { id: legacyReplyId, replied: legacyParentUri, reposted: null, mentioned: [] },
        { id: v1ReplyId, replied: postUrl, reposted: null, mentioned: [] },
        {
          id: buildCompositeId({ pubky: fakeOwner(4), id: '0035QZPT4QG03' }),
          replied: `pubky://${fakeOwner(5)}/pub/pubky.app/posts/0035QZPT4QG04`,
          reposted: null,
          mentioned: [],
        },
      ]);

      const replies = await PostController.getReplies({ compositeId: testData.fullPostId });

      expect(replies.map((reply) => reply.id).sort()).toEqual([legacyReplyId, v1ReplyId].sort());
      expect(replies.find((reply) => reply.id === legacyReplyId)?.replied).toBe(legacyParentUri);
      expect(replies.find((reply) => reply.id === v1ReplyId)?.replied).toBe(postUrl);
    });

    it('should return empty array when a post has no replies', async () => {
      const { PostController } = await import('./post');

      const replies = await PostController.getReplies({ compositeId: testData.fullPostId });

      expect(replies).toEqual([]);
    });
  });

  describe('commitCreate', () => {
    beforeEach(() => {
      vi.spyOn(FileApplication, 'toFileAttachment').mockImplementation(mockUpload);
    });

    it('should create a post and sync to homeserver', async () => {
      const { PostController } = await import('./post');

      await PostController.commitCreate(createPostParams('Hello, world!'));

      const allPosts = await PostDetailsModel.table.toArray();
      expect(allPosts.length).toBeGreaterThan(0);

      const savedPost = allPosts[0];
      expect(savedPost.content).toBe('Hello, world!');
      expect(savedPost.kind).toBe('short');

      // Verify homeserver sync was called: the first version, PUT where buildPost named it
      expect(HomeserverService.putBlob).toHaveBeenCalledWith({
        url: expect.stringContaining(`/pub/social/v1/posts/`),
        blob: expect.anything(),
      });
    });

    it('should create a reply when parentPostId is provided', async () => {
      await setupExistingPost();
      const { PostController } = await import('./post');

      await PostController.commitCreate(createPostParams('This is a reply', testData.fullPostId));

      const allPosts = await PostDetailsModel.table.toArray();
      const replyPost = allPosts.find((p) => p.content === 'This is a reply');

      expect(replyPost).toBeTruthy();
      expect(replyPost!.kind).toBe('short');

      // Verify homeserver sync was called: the first version, PUT where buildPost named it
      expect(HomeserverService.putBlob).toHaveBeenCalledWith({
        url: expect.stringContaining(`/pub/social/v1/posts/`),
        blob: expect.anything(),
      });
    });

    it('writes an external resource as the parent of a root post', async () => {
      const { PostController } = await import('./post');

      await PostController.commitCreate({
        content: 'About this page',
        authorId: testData.authorPubky,
        parentUri: 'https://example.com/page',
      });

      expect(lastPutPost().parent).toBe('https://example.com/page');
      const saved = (await PostDetailsModel.table.toArray()).find((p) => p.content === 'About this page');
      expect(saved).toBeTruthy();
      // The resource is the reply's `replied`, where Nexus serves it: no parent post, no thread.
      const relationships = await PostRelationshipsModel.table.get(saved!.id);
      expect(relationships?.replied).toBe('https://example.com/page');
    });

    it('refuses an external parent with a scheme the app does not write', async () => {
      const { PostController } = await import('./post');

      await expect(
        PostController.commitCreate({
          content: 'Nope',
          authorId: testData.authorPubky,
          parentUri: 'javascript:alert(1)',
        }),
      ).rejects.toThrow('External resource parent has an unsupported scheme');
      expect(HomeserverService.putBlob).not.toHaveBeenCalled();
    });

    it('refuses a post parent and an external parent together', async () => {
      await setupExistingPost();
      const { PostController } = await import('./post');

      await expect(
        PostController.commitCreate({
          ...createPostParams('Both', testData.fullPostId),
          parentUri: 'https://example.com/page',
        }),
      ).rejects.toThrow('A post replies to either a post or an external resource');
      expect(HomeserverService.putBlob).not.toHaveBeenCalled();
    });

    it('should infer image kind when attachments contain image files', async () => {
      const { PostController } = await import('./post');
      const imageFile = new File(['image-content'], 'photo.png', { type: 'image/png' });

      await PostController.commitCreate({
        content: 'A post with image',
        authorId: testData.authorPubky,
        attachments: [imageFile],
      });

      const allPosts = await PostDetailsModel.table.toArray();
      const savedPost = allPosts.find((p) => p.content === 'A post with image');

      expect(savedPost?.kind).toBe('image');
      expect(lastPutPost().kind).toBe('image');
    });

    it('should infer video kind when attachments contain video files', async () => {
      const { PostController } = await import('./post');
      const videoFile = new File(['video-content'], 'clip.mp4', { type: 'video/mp4' });

      await PostController.commitCreate({
        content: 'A post with video',
        authorId: testData.authorPubky,
        attachments: [videoFile],
      });

      const allPosts = await PostDetailsModel.table.toArray();
      const savedPost = allPosts.find((p) => p.content === 'A post with video');

      expect(savedPost?.kind).toBe('video');
      expect(lastPutPost().kind).toBe('video');
    });

    it('should infer file kind when attachments are non-image and non-video', async () => {
      const { PostController } = await import('./post');
      const pdfFile = new File(['pdf-content'], 'doc.pdf', { type: 'application/pdf' });

      await PostController.commitCreate({
        content: 'A post with file',
        authorId: testData.authorPubky,
        attachments: [pdfFile],
      });

      const allPosts = await PostDetailsModel.table.toArray();
      const savedPost = allPosts.find((p) => p.content === 'A post with file');

      expect(savedPost?.kind).toBe('file');
      expect(lastPutPost().kind).toBe('file');
    });

    it('should infer link kind when content has URL and no attachments', async () => {
      const { PostController } = await import('./post');

      await PostController.commitCreate({
        content: 'Visit https://pubky.app for details',
        authorId: testData.authorPubky,
      });

      const allPosts = await PostDetailsModel.table.toArray();
      const savedPost = allPosts.find((p) => p.content === 'Visit https://pubky.app for details');

      expect(savedPost?.kind).toBe('link');
      expect(lastPutPost().kind).toBe('link');
    });

    it('should infer video kind when content links to a video', async () => {
      const { PostController } = await import('./post');

      await PostController.commitCreate({
        content: 'Watch https://youtu.be/dQw4w9WgXcQ',
        authorId: testData.authorPubky,
      });

      const allPosts = await PostDetailsModel.table.toArray();
      const savedPost = allPosts.find((p) => p.content === 'Watch https://youtu.be/dQw4w9WgXcQ');

      expect(savedPost?.kind).toBe('video');
      expect(lastPutPost().kind).toBe('video');
    });

    it('should use long kind when isArticle is true', async () => {
      const { PostController } = await import('./post');

      await PostController.commitCreate({
        content: JSON.stringify({ title: 'My Article', body: 'Article body' }),
        authorId: testData.authorPubky,
        isArticle: true,
      });

      const allPosts = await PostDetailsModel.table.toArray();
      const savedPost = allPosts.find((p) => p.content.includes('My Article'));

      expect(savedPost?.kind).toBe('long');
      expect(lastPutPost().kind).toBe('article');
    });

    it('should throw error when parent post not found', async () => {
      const { PostController } = await import('./post');

      await expect(PostController.commitCreate(createPostParams('Reply', 'nonexistent:post'))).rejects.toThrow(
        'Parent post not found',
      );
    });

    it('should propagate errors from application layer', async () => {
      const { PostController } = await import('./post');

      const createSpy = vi
        .spyOn(PostApplication, 'commitCreate')
        .mockRejectedValueOnce(new Error('Database transaction failed'));

      try {
        await expect(PostController.commitCreate(createPostParams('Will fail'))).rejects.toThrow(
          'Database transaction failed',
        );
      } finally {
        createSpy.mockRestore();
      }
    });

    it('should create a repost when originalPostId is provided', async () => {
      await setupExistingPost();
      const { PostController } = await import('./post');

      await PostController.commitCreate({
        content: 'Reposting this!',
        authorId: testData.authorPubky,
        originalPostId: testData.fullPostId,
      });

      const allPosts = await PostDetailsModel.table.toArray();
      const repost = allPosts.find((p) => p.content === 'Reposting this!');

      expect(repost).toBeTruthy();
      expect(repost!.kind).toBe('short');

      // Verify homeserver sync was called: the first version, PUT where buildPost named it
      expect(HomeserverService.putBlob).toHaveBeenCalledWith({
        url: expect.stringContaining(`/pub/social/v1/posts/`),
        blob: expect.anything(),
      });
    });

    it('should throw error when original post not found for repost', async () => {
      const { PostController } = await import('./post');

      await expect(
        PostController.commitCreate({
          content: 'Reposting this!',
          authorId: testData.authorPubky,
          originalPostId: 'nonexistent:post',
        }),
      ).rejects.toThrow('Original post not found');
    });

    it('should create repost with empty content', async () => {
      await setupExistingPost();
      const { PostController } = await import('./post');

      await PostController.commitCreate({
        content: '',
        authorId: testData.authorPubky,
        originalPostId: testData.fullPostId,
      });

      const allPosts = await PostDetailsModel.table.toArray();
      const repost = allPosts.find((p) => p.content === '');

      expect(repost).toBeTruthy();

      // Verify homeserver sync was called: the first version, PUT where buildPost named it
      expect(HomeserverService.putBlob).toHaveBeenCalledWith({
        url: expect.stringContaining(`/pub/social/v1/posts/`),
        blob: expect.anything(),
      });
    });

    it('stores a web link as the post embed, kept in the text as written', async () => {
      const { PostController } = await import('./post');
      const link = 'https://en.wikipedia.org/wiki/Bitcoin';

      const createdId = await PostController.commitCreate({
        content: `Read ${link}`,
        authorId: testData.authorPubky,
        embedUrl: link,
      });

      expect(lastPutPost()).toMatchObject({ content: `Read ${link}`, embed: link, parent: null });
      const relationships = await PostRelationshipsModel.table.get(createdId);
      expect(relationships?.reposted).toBe(link);
    });

    // Whatever the composer picks must pass the data model's own reference check, or the post fails
    it.each([
      ['a port', 'https://example.com:8443/a', 'https://example.com:8443/a'],
      // linkify stops before userinfo; the link it finds is still a valid embed
      ['userinfo', 'https://reader@example.com/a', 'https://reader'],
      ['an IDN host', 'https://bücher.example/katalog', 'https://bücher.example/katalog'],
      ['a query and fragment', 'https://example.com/s?q=a+b&l=en#top', 'https://example.com/s?q=a+b&l=en#top'],
      [
        'parentheses',
        'https://en.wikipedia.org/wiki/Bitcoin_(currency)',
        'https://en.wikipedia.org/wiki/Bitcoin_(currency)',
      ],
      ['http', 'http://example.com/plain', 'http://example.com/plain'],
    ])('stores a composer embed link with %s as the post embed', async (_, link, expected) => {
      const { PostController } = await import('./post');
      const content = `See ${link} now`;
      const embedUrl = getComposerEmbedUrl(content);
      expect(embedUrl).toBe(expected);

      await PostController.commitCreate({ content, authorId: testData.authorPubky, embedUrl: embedUrl ?? undefined });

      expect(lastPutPost().embed).toBe(expected);
    });

    it('stores no embed without an embed link', async () => {
      const { PostController } = await import('./post');

      await PostController.commitCreate({
        content: 'Read https://en.wikipedia.org/wiki/Bitcoin',
        authorId: testData.authorPubky,
      });

      expect(lastPutPost().embed).toBeNull();
    });

    it('refuses a web link embed beside a repost', async () => {
      await setupExistingPost();
      const { PostController } = await import('./post');

      await expect(
        PostController.commitCreate({
          content: 'Both',
          authorId: testData.authorPubky,
          originalPostId: testData.fullPostId,
          embedUrl: 'https://example.com',
        }),
      ).rejects.toThrow('A post embeds either a post or a link');
      expect(HomeserverService.putBlob).not.toHaveBeenCalled();
    });

    it('should apply tags to the original post for a simple repost', async () => {
      await setupExistingPost();
      const postCommitSpy = vi.spyOn(PostApplication, 'commitCreate');

      const { PostController } = await import('./post');
      await PostController.commitCreate({
        content: '',
        authorId: testData.authorPubky,
        originalPostId: testData.fullPostId,
        tags: ['bitcoin'],
      });

      expect(postCommitSpy).toHaveBeenCalled();
      const { tags: tagList } = postCommitSpy.mock.calls[0][0];
      expect(tagList?.[0]?.taggedId).toBe(testData.fullPostId);
      expect(tagList?.[0]?.label).toBe('bitcoin');
    });

    it('should apply tags to the new post for a quote repost with text', async () => {
      await setupExistingPost();
      const postCommitSpy = vi.spyOn(PostApplication, 'commitCreate');

      const { PostController } = await import('./post');
      const createdId = await PostController.commitCreate({
        content: 'my comment',
        authorId: testData.authorPubky,
        originalPostId: testData.fullPostId,
        tags: ['ethereum'],
      });

      expect(postCommitSpy).toHaveBeenCalled();
      const { tags: tagList } = postCommitSpy.mock.calls[0][0];
      expect(tagList?.[0]?.taggedId).toBe(createdId);
      expect(tagList?.[0]?.label).toBe('ethereum');
    });

    it('should apply tags to the new post for a quote repost with attachment only', async () => {
      await setupExistingPost();
      const postCommitSpy = vi.spyOn(PostApplication, 'commitCreate');
      const imageFile = new File(['image-content'], 'photo.png', { type: 'image/png' });

      const { PostController } = await import('./post');
      const createdId = await PostController.commitCreate({
        content: '',
        authorId: testData.authorPubky,
        originalPostId: testData.fullPostId,
        attachments: [imageFile],
        tags: ['nft'],
      });

      expect(postCommitSpy).toHaveBeenCalled();
      const { tags: tagList } = postCommitSpy.mock.calls[0][0];
      expect(tagList?.[0]?.taggedId).toBe(createdId);
      expect(tagList?.[0]?.label).toBe('nft');
    });

    // Without it the lock publish deletes the lock behind a live announcement (#2039).
    it('forwards onPostSynced to the application', async () => {
      const postCommitSpy = vi.spyOn(PostApplication, 'commitCreate');
      const onPostSynced = vi.fn();

      const { PostController } = await import('./post');
      await PostController.commitCreate({ ...createPostParams('Lock teaser'), onPostSynced });

      expect(postCommitSpy.mock.calls[0][0].onPostSynced).toBe(onPostSynced);
      expect(onPostSynced).toHaveBeenCalledOnce();
    });

    describe('hashtags in content (#1882)', () => {
      it('creates a tag on the new post for a hashtag in the content', async () => {
        const postCommitSpy = vi.spyOn(PostApplication, 'commitCreate');

        const { PostController } = await import('./post');
        const createdId = await PostController.commitCreate(createPostParams('Shipping #pubky today'));

        const { tags: tagList } = postCommitSpy.mock.calls[0][0];
        expect(tagList).toHaveLength(1);
        expect(tagList?.[0]?.label).toBe('pubky');
        expect(tagList?.[0]?.taggedId).toBe(createdId);
        expect(tagList?.[0]?.taggedKind).toBe(TagKind.POST);
      });

      it.each([false, true])('persists a tag exposed by a table rewrite (article: %s)', async (isArticle) => {
        const body = '| Topic |\n| --- |\n| #pubky |';
        const postCommitSpy = vi.spyOn(PostApplication, 'commitCreate');
        const { PostController } = await import('./post');
        const createdId = await PostController.commitCreate({
          ...createPostParams(isArticle ? JSON.stringify({ title: 'Table', body }) : body),
          isArticle,
        });
        const { tags: tagList } = postCommitSpy.mock.calls[0][0];
        expect(tagList?.map((tag) => tag.label)).toEqual(['pubky']);
        expect(tagList?.[0]?.taggedId).toBe(createdId);
      });

      it.each([false, true])('preserves article versus short-post link semantics (article: %s)', async (isArticle) => {
        const body = '[Discuss #pubky here](https://example.com)';
        const postCommitSpy = vi.spyOn(PostApplication, 'commitCreate');
        const { PostController } = await import('./post');
        await PostController.commitCreate({
          ...createPostParams(isArticle ? JSON.stringify({ title: 'Link', body }) : body),
          isArticle,
        });
        const { tags: tagList } = postCommitSpy.mock.calls[0][0];
        expect(tagList?.map((tag) => tag.label)).toEqual(isArticle ? [] : ['pubky']);
      });

      it('keeps the composer tags first and appends the hashtags from the content', async () => {
        const postCommitSpy = vi.spyOn(PostApplication, 'commitCreate');

        const { PostController } = await import('./post');
        await PostController.commitCreate({
          ...createPostParams('More on #nostr'),
          tags: ['bitcoin'],
        });

        const { tags: tagList } = postCommitSpy.mock.calls[0][0];
        expect(tagList?.map((tag) => tag.label)).toEqual(['bitcoin', 'nostr']);
      });

      it('does not repeat a hashtag that is already a composer tag', async () => {
        const postCommitSpy = vi.spyOn(PostApplication, 'commitCreate');

        const { PostController } = await import('./post');
        await PostController.commitCreate({
          ...createPostParams('About #Bitcoin'),
          tags: ['bitcoin'],
        });

        const { tags: tagList } = postCommitSpy.mock.calls[0][0];
        expect(tagList?.map((tag) => tag.label)).toEqual(['bitcoin']);
      });

      it('stops adding hashtags at the per-post tag limit', async () => {
        const postCommitSpy = vi.spyOn(PostApplication, 'commitCreate');

        const { PostController } = await import('./post');
        await PostController.commitCreate({
          ...createPostParams('#two #three #four #five #six'),
          tags: ['one'],
        });

        const { tags: tagList } = postCommitSpy.mock.calls[0][0];
        expect(tagList).toHaveLength(POST_MAX_TAGS);
        expect(tagList?.map((tag) => tag.label)).toEqual(['one', 'two', 'three', 'four', 'five']);
      });

      it('ignores hashtags the renderer does not link', async () => {
        const postCommitSpy = vi.spyOn(PostApplication, 'commitCreate');

        const { PostController } = await import('./post');
        await PostController.commitCreate(createPostParams('# Heading with #nope\n\n```\n#nope\n```\n\nReal #tag'));

        const { tags: tagList } = postCommitSpy.mock.calls[0][0];
        expect(tagList?.map((tag) => tag.label)).toEqual(['tag']);
      });

      it('passes an empty tag list when the content has no hashtags', async () => {
        const postCommitSpy = vi.spyOn(PostApplication, 'commitCreate');

        const { PostController } = await import('./post');
        await PostController.commitCreate(createPostParams('Hello, world!'));

        const { tags: tagList } = postCommitSpy.mock.calls[0][0];
        expect(tagList).toEqual([]);
      });

      it('tags a reply from a hashtag in its content', async () => {
        await setupExistingPost();
        const postCommitSpy = vi.spyOn(PostApplication, 'commitCreate');

        const { PostController } = await import('./post');
        const createdId = await PostController.commitCreate(
          createPostParams('Replying about #nostr', testData.fullPostId),
        );

        const { tags: tagList } = postCommitSpy.mock.calls[0][0];
        expect(tagList?.map((tag) => tag.label)).toEqual(['nostr']);
        expect(tagList?.[0]?.taggedId).toBe(createdId);
      });

      it('tags an article from a hashtag in its body, not its title', async () => {
        const postCommitSpy = vi.spyOn(PostApplication, 'commitCreate');

        const { PostController } = await import('./post');
        const createdId = await PostController.commitCreate({
          authorId: testData.authorPubky,
          isArticle: true,
          content: JSON.stringify({ title: 'Title with #nope', body: 'Body with #inarticle' }),
        });

        const { tags: tagList } = postCommitSpy.mock.calls[0][0];
        expect(tagList?.map((tag) => tag.label)).toEqual(['inarticle']);
        expect(tagList?.[0]?.taggedId).toBe(createdId);
      });
    });

    it('normalizes file attachments sequentially to avoid concurrent image decodes', async () => {
      const events: string[] = [];
      vi.spyOn(FileApplication, 'toFileAttachment').mockImplementation(async (params) => {
        events.push(`start:${params.file.name}`);
        await Promise.resolve();
        events.push(`finish:${params.file.name}`);
        return mockUpload(params);
      });
      const firstFile = new File(['first'], 'first.jpg', { type: 'image/jpeg' });
      const secondFile = new File(['second'], 'second.jpg', { type: 'image/jpeg' });

      const { PostController } = await import('./post');
      await PostController.commitCreate({
        ...createPostParams('photos'),
        attachments: [firstFile, secondFile],
      });

      expect(events).toEqual(['start:first.jpg', 'finish:first.jpg', 'start:second.jpg', 'finish:second.jpg']);
    });
  });

  describe('commitDelete', () => {
    it('should call application layer when user is author', async () => {
      await setupExistingPost();
      setupAuthUser(testData.authorPubky);

      const { PostController } = await import('./post');

      const deleteSpy = vi.spyOn(PostApplication, 'commitDelete').mockResolvedValue(undefined);

      try {
        await PostController.commitDelete({ compositePostId: testData.fullPostId });

        expect(deleteSpy).toHaveBeenCalledWith({
          compositePostId: testData.fullPostId,
          canWriteLegacy: expect.any(Boolean),
        });
      } finally {
        deleteSpy.mockRestore();
        cleanupAuthUser();
      }
    });

    it('should throw error when user is not the author', async () => {
      await setupExistingPost();
      setupAuthUser('different_user_pubky' as Pubky);

      const { PostController } = await import('./post');

      try {
        await expect(PostController.commitDelete({ compositePostId: testData.fullPostId })).rejects.toThrow(
          'User is not the author of this post',
        );
      } finally {
        cleanupAuthUser();
      }
    });

    it('should propagate errors from application layer', async () => {
      await setupExistingPost();
      setupAuthUser(testData.authorPubky);

      const { PostController } = await import('./post');

      const deleteSpy = vi
        .spyOn(PostApplication, 'commitDelete')
        .mockRejectedValueOnce(new Error('Database transaction failed'));

      try {
        await expect(PostController.commitDelete({ compositePostId: testData.fullPostId })).rejects.toThrow(
          'Database transaction failed',
        );
      } finally {
        deleteSpy.mockRestore();
        cleanupAuthUser();
      }
    });
  });

  describe('commitEdit', () => {
    const keptUri = mediaUrl('kept', 'image/png');
    const removedUri = mediaUrl('removed', 'image/png');

    const createPostDetails = (overrides: Partial<PostDetailsModelSchema> = {}) =>
      ({
        id: testData.fullPostId,
        content: 'Original content',
        indexed_at: Date.now(),
        kind: 'short',
        uri: postUrl,
        attachments: null,
        is_moderated: false,
        is_blurred: false,
        ...overrides,
      }) as Awaited<ReturnType<typeof PostApplication.getDetails>>;

    it('passes a content-only edit straight through without attachment or kind overrides', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createPostDetails());
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await PostController.commitEdit({ compositePostId: testData.fullPostId, content: 'Updated content' });

        expect(commitEditSpy).toHaveBeenCalledWith({
          compositePostId: testData.fullPostId,
          edit: { content: 'Updated content' },
        });
        const commitEditArg = commitEditSpy.mock.calls[0][0];
        expect('fileAttachments' in commitEditArg).toBe(false);
        expect('attachmentUris' in commitEditArg.edit).toBe(false);
        expect('kind' in commitEditArg.edit).toBe(false);
      } finally {
        cleanupAuthUser();
      }
    });

    it('passes the embed to set or drop, and none when it stays as stored', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createPostDetails());
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        const LINK = 'https://luma.com/376whqyw';
        await PostController.commitEdit({ compositePostId: testData.fullPostId, content: LINK, embedUrl: LINK });
        await PostController.commitEdit({ compositePostId: testData.fullPostId, content: LINK, embedUrl: null });
        await PostController.commitEdit({ compositePostId: testData.fullPostId, content: LINK });

        expect(commitEditSpy.mock.calls.map(([{ edit }]) => edit)).toEqual([
          { content: LINK, embed: LINK },
          { content: LINK, embed: null },
          { content: LINK },
        ]);
        expect('embed' in commitEditSpy.mock.calls[2][0].edit).toBe(false);
      } finally {
        cleanupAuthUser();
      }
    });

    it('merges kept and newly uploaded attachment URIs and names the new ones; the removed one only leaves the post', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(
        createPostDetails({ attachments: [keptUri, removedUri] }),
      );
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);
      vi.spyOn(FileApplication, 'toFileAttachment').mockImplementation(mockUpload);
      const getMetadataSpy = vi
        .spyOn(FileApplication, 'getMetadata')
        .mockResolvedValue([{ uri: keptUri, content_type: 'image/png' }] as never);
      const imageFile = new File(['image-content'], 'photo.png', { type: 'image/png' });
      const photoUri = mediaUrl('image-content', 'image/png');

      try {
        const { PostController } = await import('./post');
        await PostController.commitEdit({
          compositePostId: testData.fullPostId,
          content: 'Updated content',
          attachments: { original: [keptUri, removedUri], kept: [keptUri], added: [imageFile] },
        });

        expect(getMetadataSpy).toHaveBeenCalledWith({ fileAttachments: [keptUri] });
        expect(commitEditSpy).toHaveBeenCalledWith({
          compositePostId: testData.fullPostId,
          edit: {
            content: 'Updated content',
            attachmentUris: [keptUri, photoUri],
            attachmentNames: { [photoUri]: 'photo.png' },
            kind: 'image',
          },
          fileAttachments: [expect.objectContaining({ media: expect.objectContaining({ url: photoUri }) })],
        });
        expect(FileApplication.commitDelete).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('keeps a file the user removed and added again: the same bytes name the same URI', async () => {
      setupAuthUser(testData.authorPubky);
      const photoUri = mediaUrl('image-content', 'image/png');
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(
        createPostDetails({ attachments: [keptUri, photoUri] }),
      );
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);
      vi.spyOn(FileApplication, 'toFileAttachment').mockImplementation(mockUpload);
      vi.spyOn(FileApplication, 'getMetadata').mockResolvedValue([
        { uri: keptUri, content_type: 'image/png' },
      ] as never);
      const imageFile = new File(['image-content'], 'photo.png', { type: 'image/png' });

      try {
        const { PostController } = await import('./post');
        await PostController.commitEdit({
          compositePostId: testData.fullPostId,
          content: 'Updated content',
          attachments: { original: [keptUri, photoUri], kept: [keptUri], added: [imageFile] },
        });

        // The re-added file goes up again (idempotent: content addressed)
        expect(commitEditSpy).toHaveBeenCalledWith(
          expect.objectContaining({ edit: expect.objectContaining({ attachmentUris: [keptUri, photoUri] }) }),
        );
      } finally {
        cleanupAuthUser();
      }
    });

    it('never removes attachments the dialog did not see when the live row grew underneath it', async () => {
      setupAuthUser(testData.authorPubky);
      const grownUri = mediaUrl('grown-elsewhere', 'image/png');
      // The live row gained `grownUri` after the edit dialog was seeded
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(
        createPostDetails({ attachments: [keptUri, grownUri] }),
      );
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);
      vi.spyOn(FileApplication, 'toFileAttachment').mockImplementation(mockUpload);
      vi.spyOn(FileApplication, 'getMetadata').mockResolvedValue([
        { uri: keptUri, content_type: 'image/png' },
      ] as never);

      try {
        const { PostController } = await import('./post');
        await PostController.commitEdit({
          compositePostId: testData.fullPostId,
          content: 'Updated content',
          attachments: {
            original: [keptUri],
            kept: [keptUri],
            added: [new File(['x'], 'new.png', { type: 'image/png' })],
          },
        });

        // The next version is built from the snapshot; the grown URI the dialog never saw is never deleted
        const commitEditArg = commitEditSpy.mock.calls[0][0];
        expect(commitEditArg.edit.attachmentUris).toEqual([keptUri, mediaUrl('x', 'image/png')]);
        expect(FileApplication.commitDelete).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('deletes nothing an edit removes: the earlier versions still reference it (ADR-0027)', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(
        createPostDetails({ kind: 'image', attachments: [keptUri, removedUri] }),
      );
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);
      vi.spyOn(FileApplication, 'getMetadata').mockResolvedValue([
        { uri: keptUri, content_type: 'image/png' },
      ] as never);

      try {
        const { PostController } = await import('./post');
        await PostController.commitEdit({
          compositePostId: testData.fullPostId,
          content: 'Updated content',
          attachments: { original: [keptUri, removedUri], kept: [keptUri], added: [] },
        });

        expect(commitEditSpy).toHaveBeenCalledWith({
          compositePostId: testData.fullPostId,
          edit: { content: 'Updated content', attachmentUris: [keptUri], attachmentNames: {}, kind: 'image' },
          fileAttachments: undefined,
        });
        expect(FileApplication.commitDelete).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects kept URIs that are not original post attachments before normalizing files', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createPostDetails({ attachments: [keptUri] }));
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit');
      const toFileAttachmentSpy = vi.spyOn(FileApplication, 'toFileAttachment');

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEdit({
            compositePostId: testData.fullPostId,
            content: 'Updated content',
            attachments: {
              original: [keptUri],
              kept: [mediaUrl('not-mine', 'image/png')],
              added: [new File(['x'], 'photo.png', { type: 'image/png' })],
            },
          }),
        ).rejects.toThrow('Kept attachments must be original post attachments');

        expect(toFileAttachmentSpy).not.toHaveBeenCalled();
        expect(commitEditSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects duplicate kept URIs', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createPostDetails({ attachments: [keptUri] }));
      const toFileAttachmentSpy = vi.spyOn(FileApplication, 'toFileAttachment');

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEdit({
            compositePostId: testData.fullPostId,
            content: 'Updated content',
            attachments: { original: [keptUri], kept: [keptUri, keptUri], added: [] },
          }),
        ).rejects.toThrow('Kept attachments must be original post attachments');

        expect(toFileAttachmentSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects a non-author before reading details or normalizing the edit', async () => {
      setupAuthUser('different_user_pubky' as Pubky);
      const getDetailsSpy = vi.spyOn(PostApplication, 'getDetails');
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit');
      const toFileAttachmentSpy = vi.spyOn(FileApplication, 'toFileAttachment');

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEdit({
            compositePostId: testData.fullPostId,
            content: 'Updated content',
            attachments: { original: [], kept: [], added: [new File(['x'], 'photo.png', { type: 'image/png' })] },
          }),
        ).rejects.toThrow('Current user is not the author of this post');

        expect(getDetailsSpy).not.toHaveBeenCalled();
        expect(commitEditSpy).not.toHaveBeenCalled();
        expect(toFileAttachmentSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects tombstoned posts (content === [DELETED]) as not-found', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createPostDetails({ content: '[DELETED]' }));
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit');

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEdit({
            compositePostId: testData.fullPostId,
            content: 'Updated content',
            attachments: { original: [], kept: [], added: [] },
          }),
        ).rejects.toThrow('Post not found');

        expect(commitEditSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    describe('kind inference', () => {
      it('infers image kind when an image is added to a short post', async () => {
        setupAuthUser(testData.authorPubky);
        vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createPostDetails());
        const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);
        vi.spyOn(FileApplication, 'toFileAttachment').mockImplementation(mockUpload);

        try {
          const { PostController } = await import('./post');
          await PostController.commitEdit({
            compositePostId: testData.fullPostId,
            content: 'Updated content',
            attachments: { original: [], kept: [], added: [new File(['x'], 'photo.png', { type: 'image/png' })] },
          });

          expect(commitEditSpy.mock.calls[0][0].edit.kind).toBe('image');
        } finally {
          cleanupAuthUser();
        }
      });

      it('resets to the note kind with an empty attachment list when every attachment is removed', async () => {
        setupAuthUser(testData.authorPubky);
        vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(
          createPostDetails({ kind: 'image', attachments: [keptUri] }),
        );
        const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

        try {
          const { PostController } = await import('./post');
          await PostController.commitEdit({
            compositePostId: testData.fullPostId,
            content: 'Updated content',
            attachments: { original: [keptUri], kept: [], added: [] },
          });

          expect(commitEditSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              edit: expect.objectContaining({ attachmentUris: [], kind: 'note' }),
            }),
          );
          // No new uploads → the application layer must not receive file attachments
          expect(commitEditSpy.mock.calls[0][0].fileAttachments).toBeUndefined();
        } finally {
          cleanupAuthUser();
        }
      });

      it('keeps the article kind for article edits without resolving kept metadata', async () => {
        setupAuthUser(testData.authorPubky);
        vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(
          createPostDetails({ kind: 'long', attachments: [keptUri] }),
        );
        const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);
        const getMetadataSpy = vi.spyOn(FileApplication, 'getMetadata');

        try {
          const { PostController } = await import('./post');
          await PostController.commitEdit({
            compositePostId: testData.fullPostId,
            content: JSON.stringify({ title: 'My Article', body: 'Updated body' }),
            attachments: { original: [keptUri], kept: [keptUri], added: [] },
          });

          expect(commitEditSpy.mock.calls[0][0].edit.kind).toBe('article');
          expect(getMetadataSpy).not.toHaveBeenCalled();
        } finally {
          cleanupAuthUser();
        }
      });

      it('prefers link kind when the content contains a URL, even with attachments', async () => {
        setupAuthUser(testData.authorPubky);
        vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createPostDetails());
        const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);
        vi.spyOn(FileApplication, 'toFileAttachment').mockImplementation(mockUpload);

        try {
          const { PostController } = await import('./post');
          await PostController.commitEdit({
            compositePostId: testData.fullPostId,
            content: 'Check https://pubky.app',
            attachments: { original: [], kept: [], added: [new File(['x'], 'photo.png', { type: 'image/png' })] },
          });

          expect(commitEditSpy.mock.calls[0][0].edit.kind).toBe('link');
        } finally {
          cleanupAuthUser();
        }
      });

      it('preserves the current kind when a kept attachment has no local metadata row', async () => {
        setupAuthUser(testData.authorPubky);
        vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(
          createPostDetails({ kind: 'video', attachments: [keptUri] }),
        );
        const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);
        vi.spyOn(FileApplication, 'getMetadata').mockResolvedValue([] as never);

        try {
          const { PostController } = await import('./post');
          await PostController.commitEdit({
            compositePostId: testData.fullPostId,
            content: 'Updated content',
            attachments: { original: [keptUri], kept: [keptUri], added: [] },
          });

          expect(commitEditSpy.mock.calls[0][0].edit.kind).toBe('video');
        } finally {
          cleanupAuthUser();
        }
      });

      it('fails closed on a kind this client cannot write back', async () => {
        setupAuthUser(testData.authorPubky);
        vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createPostDetails({ kind: 'unknown' }));
        const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit');
        vi.spyOn(FileApplication, 'getMetadata').mockResolvedValue([] as never);

        try {
          const { PostController } = await import('./post');
          await expect(
            PostController.commitEdit({
              compositePostId: testData.fullPostId,
              content: 'Updated content',
              attachments: { original: [keptUri], kept: [keptUri], added: [] },
            }),
          ).rejects.toThrow('Unsupported post kind');
          expect(commitEditSpy).not.toHaveBeenCalled();
        } finally {
          cleanupAuthUser();
        }
      });
    });

    describe('article cover (ADR-0023 as amended by ADR-0027)', () => {
      const coverUri = mediaUrl('cover', 'image/png');
      const newCoverUri = mediaUrl('new-cover', 'image/png');
      const article = (attachments: string[] | null, coverImage: string | null = null) =>
        createPostDetails({
          kind: 'long',
          content: JSON.stringify({ title: 'T', body: 'body', cover_image: coverImage }),
          attachments,
        });

      it('passes a cover change through a content-only edit, never deleting the replaced cover', async () => {
        setupAuthUser(testData.authorPubky);
        vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(article([], coverUri));
        const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

        try {
          const { PostController } = await import('./post');
          await PostController.commitEdit({
            compositePostId: testData.fullPostId,
            content: JSON.stringify({ title: 'T', body: 'new body' }),
            coverImage: newCoverUri,
          });

          expect(commitEditSpy).toHaveBeenCalledWith({
            compositePostId: testData.fullPostId,
            edit: { content: JSON.stringify({ title: 'T', body: 'new body' }), coverImage: newCoverUri },
          });
          expect(FileApplication.commitDelete).not.toHaveBeenCalled();
        } finally {
          cleanupAuthUser();
        }
      });

      it('replaces the cover on the kept/added attachments path too, deleting nothing', async () => {
        setupAuthUser(testData.authorPubky);
        const inline = mediaUrl('inline', 'image/png');
        vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(article([inline], coverUri));
        const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

        try {
          const { PostController } = await import('./post');
          await PostController.commitEdit({
            compositePostId: testData.fullPostId,
            content: JSON.stringify({ title: 'T', body: 'body' }),
            attachments: { original: [inline], kept: [], added: [] },
            coverImage: newCoverUri,
          });

          expect(commitEditSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              edit: expect.objectContaining({ attachmentUris: [], coverImage: newCoverUri }),
              fileAttachments: undefined,
            }),
          );
          expect(FileApplication.commitDelete).not.toHaveBeenCalled();
        } finally {
          cleanupAuthUser();
        }
      });

      it('clears the cover with null and keeps it with undefined', async () => {
        setupAuthUser(testData.authorPubky);
        vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(article([], coverUri));
        const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

        try {
          const { PostController } = await import('./post');
          await PostController.commitEdit({ compositePostId: testData.fullPostId, content: 'c', coverImage: null });
          await PostController.commitEdit({ compositePostId: testData.fullPostId, content: 'c' });

          expect(commitEditSpy.mock.calls[0][0]).toEqual({
            compositePostId: testData.fullPostId,
            edit: { content: 'c', coverImage: null },
          });
          expect(commitEditSpy.mock.calls[1][0]).toEqual({
            compositePostId: testData.fullPostId,
            edit: { content: 'c' },
          });
        } finally {
          cleanupAuthUser();
        }
      });

      it("moves a 0.x article's slot-0 cover into the envelope without deleting it when kept", async () => {
        setupAuthUser(testData.authorPubky);
        const inline = mediaUrl('inline', 'image/png');
        // 0.x shape: the cover is attachments[0], the body references slot 1
        vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(
          createPostDetails({
            kind: 'long',
            content: JSON.stringify({ title: 'T', body: '![a](attachment:1)' }),
            attachments: [coverUri, inline],
          }),
        );
        const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

        try {
          const { PostController } = await import('./post');
          await PostController.commitEdit({
            compositePostId: testData.fullPostId,
            content: JSON.stringify({ title: 'T', body: '![a](attachment:0)' }),
            coverImage: coverUri,
            attachments: { original: [coverUri, inline], kept: [inline], added: [], nextOrder: [inline] },
          });

          expect(commitEditSpy).toHaveBeenCalledWith({
            compositePostId: testData.fullPostId,
            edit: {
              content: JSON.stringify({ title: 'T', body: '![a](attachment:0)' }),
              attachmentUris: [inline],
              kind: 'article',
              coverImage: coverUri,
            },
          });
        } finally {
          cleanupAuthUser();
        }
      });

      it('refuses a cover on a post that is not an article, and one the author does not own', async () => {
        setupAuthUser(testData.authorPubky);
        vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createPostDetails());
        const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit');

        try {
          const { PostController } = await import('./post');
          await expect(
            PostController.commitEdit({ compositePostId: testData.fullPostId, content: 'c', coverImage: coverUri }),
          ).rejects.toThrow('Only an article has a cover image');

          vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(article([]));
          await expect(
            PostController.commitEdit({
              compositePostId: testData.fullPostId,
              content: 'c',
              coverImage: 'https://example.com/cover.png',
            }),
          ).rejects.toThrow('The cover must be a homeserver file owned by the author');
          expect(commitEditSpy).not.toHaveBeenCalled();
        } finally {
          cleanupAuthUser();
        }
      });
    });
  });

  describe('commitUpdateCollectionItem', () => {
    const collectionPostId = buildCompositeId({ pubky: testData.authorPubky, id: '0035QZPT4QG10' });
    const targetAuthor = fakeOwner(3);
    const targetPostId = buildCompositeId({ pubky: targetAuthor, id: '0035QZPT4QG1G' });
    const [targetPostUri, legacyTargetPostUri] = postReferenceSpellings(targetAuthor, '0035QZPT4QG1G');

    const createCollectionDetails = (items: string[] = [], overrides: Partial<PostDetailsModelSchema> = {}) =>
      ({
        id: collectionPostId,
        content: JSON.stringify({ name: 'Saved posts', description: '', items }),
        indexed_at: Date.now(),
        kind: 'collection',
        uri: `pubky://${testData.authorPubky}/pub/social/v1/posts/0035QZPT4QG10`,
        attachments: null,
        is_moderated: false,
        is_blurred: false,
        ...overrides,
      }) as Awaited<ReturnType<typeof PostApplication.getDetails>>;

    /** The change the controller passes: the post under both spellings, so the head matches a 0.x item too. */
    const expectedChange = (op: 'add' | 'remove'): TCollectionEdit => ({
      op,
      spellings: [targetPostUri, legacyTargetPostUri],
    });

    it('adds a post by its v1 reference to a collection', async () => {
      setupAuthUser(testData.authorPubky);
      const details = createCollectionDetails();
      const getDetailsSpy = vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(details);
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await PostController.commitUpdateCollectionItem({
          collectionId: collectionPostId,
          postId: targetPostId,
          shouldAdd: true,
        });

        expect(getDetailsSpy).toHaveBeenCalledWith({ compositeId: collectionPostId });
        expect(passedCollectionEdit(commitEditSpy, details)).toEqual({
          compositePostId: collectionPostId,
          change: expectedChange('add'),
          applied: appliedItems([targetPostUri]),
        });
      } finally {
        cleanupAuthUser();
      }
    });

    it('prepends a new post URI before existing collection items', async () => {
      setupAuthUser(testData.authorPubky);
      const existingItemUri = 'https://example.com/existing';
      const details = createCollectionDetails([existingItemUri]);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(details);
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await PostController.commitUpdateCollectionItem({
          collectionId: collectionPostId,
          postId: targetPostId,
          shouldAdd: true,
        });

        expect(passedCollectionEdit(commitEditSpy, details)).toMatchObject({
          change: expectedChange('add'),
          applied: appliedItems([targetPostUri, existingItemUri]),
        });
      } finally {
        cleanupAuthUser();
      }
    });

    it('removes a post whichever way the collection spells it (a 0.x item of an author who had not migrated)', async () => {
      setupAuthUser(testData.authorPubky);
      const details = createCollectionDetails([legacyTargetPostUri]);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(details);
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await PostController.commitUpdateCollectionItem({
          collectionId: collectionPostId,
          postId: targetPostId,
          shouldAdd: false,
        });

        expect(passedCollectionEdit(commitEditSpy, details)).toMatchObject({
          change: expectedChange('remove'),
          applied: appliedItems([]),
        });
      } finally {
        cleanupAuthUser();
      }
    });

    it('does not edit when adding an item present under either spelling, or removing a missing one', async () => {
      setupAuthUser(testData.authorPubky);
      const getDetailsSpy = vi.spyOn(PostApplication, 'getDetails');
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit');
      const { PostController } = await import('./post');

      try {
        getDetailsSpy.mockResolvedValueOnce(createCollectionDetails([legacyTargetPostUri]));
        await PostController.commitUpdateCollectionItem({
          collectionId: collectionPostId,
          postId: targetPostId,
          shouldAdd: true,
        });

        getDetailsSpy.mockResolvedValueOnce(createCollectionDetails());
        await PostController.commitUpdateCollectionItem({
          collectionId: collectionPostId,
          postId: targetPostId,
          shouldAdd: false,
        });

        expect(commitEditSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects missing collections', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(null);

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitUpdateCollectionItem({
            collectionId: collectionPostId,
            postId: targetPostId,
            shouldAdd: true,
          }),
        ).rejects.toThrow('Collection not found');
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects collections with invalid content', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createCollectionDetails([], { content: 'not-json' }));

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitUpdateCollectionItem({
            collectionId: collectionPostId,
            postId: targetPostId,
            shouldAdd: true,
          }),
        ).rejects.toThrow('Collection content is invalid');
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects tombstoned collections (content === [DELETED]) as not-found', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createCollectionDetails([], { content: '[DELETED]' }));

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitUpdateCollectionItem({
            collectionId: collectionPostId,
            postId: targetPostId,
            shouldAdd: true,
          }),
        ).rejects.toThrow('Collection not found');
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects edits when the current user is not the collection author', async () => {
      setupAuthUser('different_user_pubky' as Pubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createCollectionDetails());
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit');

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitUpdateCollectionItem({
            collectionId: collectionPostId,
            postId: targetPostId,
            shouldAdd: true,
          }),
        ).rejects.toThrow('Current user is not the author of this post');
        expect(commitEditSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('adds an external resource by its link to a collection, and removes it again', async () => {
      setupAuthUser(testData.authorPubky);
      const link = 'https://www.openstreetmap.org/node/240109189';
      const getDetailsSpy = vi
        .spyOn(PostApplication, 'getDetails')
        .mockResolvedValueOnce(createCollectionDetails([targetPostUri]))
        .mockResolvedValueOnce(createCollectionDetails([link, targetPostUri]));
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await PostController.commitUpdateCollectionResource({
          collectionId: collectionPostId,
          uri: link,
          shouldAdd: true,
        });
        await PostController.commitUpdateCollectionResource({
          collectionId: collectionPostId,
          uri: link,
          shouldAdd: false,
        });

        expect(getDetailsSpy).toHaveBeenCalledWith({ compositeId: collectionPostId });
        const changes = commitEditSpy.mock.calls.map(([{ compositePostId, edit }]) => ({
          compositePostId,
          change: edit.collection,
        }));
        expect(changes).toEqual([
          { compositePostId: collectionPostId, change: { op: 'add', spellings: [link] } },
          { compositePostId: collectionPostId, change: { op: 'remove', spellings: [link] } },
        ]);
        // Applied to the collection read, the add puts the link first and the remove takes it out again.
        const read = (items: string[]) => CollectionPostContent.parse(createCollectionDetails(items)!.content)!;
        expect(CollectionPostContent.apply(read([targetPostUri]), changes[0].change!)).toEqual(
          appliedItems([link, targetPostUri]),
        );
        expect(CollectionPostContent.apply(read([link, targetPostUri]), changes[1].change!)).toEqual(
          appliedItems([targetPostUri]),
        );
      } finally {
        cleanupAuthUser();
      }
    });

    it('adds a link spelling when the canonical link is no web link (isbn:), and removes every spelling', async () => {
      setupAuthUser(testData.authorPubky);
      const isbn = 'isbn:9780141439518';
      const written = 'https://www.goodreads.com/book/show/1885';
      const share = `${written}?ref=share`;
      vi.spyOn(PostApplication, 'getDetails')
        .mockResolvedValueOnce(createCollectionDetails([targetPostUri]))
        .mockResolvedValueOnce(createCollectionDetails([written, share, targetPostUri]));
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        const params = { collectionId: collectionPostId, uri: isbn, spellings: [written, share] };
        await PostController.commitUpdateCollectionResource({ ...params, shouldAdd: true });
        await PostController.commitUpdateCollectionResource({ ...params, shouldAdd: false });

        // The item is the first spelling a collection may hold; the remove takes every spelling.
        const spellings = [written, isbn, share];
        const changes = commitEditSpy.mock.calls.map(([{ compositePostId, edit }]) => ({
          compositePostId,
          change: edit.collection,
        }));
        expect(changes).toEqual([
          { compositePostId: collectionPostId, change: { op: 'add', spellings } },
          { compositePostId: collectionPostId, change: { op: 'remove', spellings } },
        ]);
        const read = (items: string[]) => CollectionPostContent.parse(createCollectionDetails(items)!.content)!;
        expect(CollectionPostContent.apply(read([targetPostUri]), changes[0].change!)).toEqual(
          appliedItems([written, targetPostUri]),
        );
        expect(CollectionPostContent.apply(read([written, share, targetPostUri]), changes[1].change!)).toEqual(
          appliedItems([targetPostUri]),
        );
      } finally {
        cleanupAuthUser();
      }
    });

    it('writes nothing when the collection already holds the link', async () => {
      setupAuthUser(testData.authorPubky);
      const link = 'https://www.openstreetmap.org/node/240109189';
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createCollectionDetails([link]));
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await PostController.commitUpdateCollectionResource({
          collectionId: collectionPostId,
          uri: link,
          shouldAdd: true,
        });

        expect(commitEditSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });
  });

  describe('commitReorderCollectionItems', () => {
    const collectionPostId = buildCompositeId({ pubky: testData.authorPubky, id: '0035QZPT4QG20' });
    const uriA = 'https://example.com/aaa';
    const uriB = 'https://example.com/bbb';
    const uriC = 'https://example.com/ccc';

    const createCollectionDetails = (items: string[] = [], overrides: Partial<PostDetailsModelSchema> = {}) =>
      ({
        id: collectionPostId,
        content: JSON.stringify({ name: 'Saved posts', description: '', items }),
        indexed_at: Date.now(),
        kind: 'collection',
        uri: `pubky://${testData.authorPubky}/pub/social/v1/posts/0035QZPT4QG20`,
        attachments: null,
        is_moderated: false,
        is_blurred: false,
        ...overrides,
      }) as Awaited<ReturnType<typeof PostApplication.getDetails>>;

    it('commits the drafted order as a reorder change', async () => {
      setupAuthUser(testData.authorPubky);
      const details = createCollectionDetails([uriA, uriB, uriC]);
      const getDetailsSpy = vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(details);
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await PostController.commitReorderCollectionItems({
          collectionId: collectionPostId,
          items: [uriC, uriA, uriB],
        });

        expect(getDetailsSpy).toHaveBeenCalledWith({ compositeId: collectionPostId });
        expect(passedCollectionEdit(commitEditSpy, details)).toEqual({
          compositePostId: collectionPostId,
          change: { op: 'reorder', order: [uriC, uriA, uriB] },
          applied: appliedItems([uriC, uriA, uriB]),
        });
      } finally {
        cleanupAuthUser();
      }
    });

    it('passes a stale draft as drafted: merged against the envelope, since-added items lead, since-removed items are dropped', async () => {
      setupAuthUser(testData.authorPubky);
      // Draft was taken from [uriB, uriA]; since then uriC was added (prepended)
      // and the draft also still references a URI that was removed (uriD).
      const removedUri = 'https://example.com/ddd';
      const details = createCollectionDetails([uriC, uriA, uriB]);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(details);
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await PostController.commitReorderCollectionItems({
          collectionId: collectionPostId,
          items: [uriB, removedUri, uriA],
        });

        expect(passedCollectionEdit(commitEditSpy, details)).toMatchObject({
          change: { op: 'reorder', order: [uriB, removedUri, uriA] },
          applied: appliedItems([uriC, uriB, uriA]),
        });
      } finally {
        cleanupAuthUser();
      }
    });

    it('does not edit when the drafted order matches the current order', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createCollectionDetails([uriA, uriB]));
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit');

      try {
        const { PostController } = await import('./post');
        await PostController.commitReorderCollectionItems({
          collectionId: collectionPostId,
          items: [uriA, uriB],
        });

        expect(commitEditSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects missing collections', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(null);

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitReorderCollectionItems({ collectionId: collectionPostId, items: [uriA] }),
        ).rejects.toThrow('Collection not found');
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects tombstoned collections (content === [DELETED]) as not-found', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createCollectionDetails([], { content: '[DELETED]' }));

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitReorderCollectionItems({ collectionId: collectionPostId, items: [uriA] }),
        ).rejects.toThrow('Collection not found');
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects collections with invalid content', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createCollectionDetails([], { content: 'not-json' }));

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitReorderCollectionItems({ collectionId: collectionPostId, items: [uriA] }),
        ).rejects.toThrow('Collection content is invalid');
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects edits when the current user is not the collection author', async () => {
      setupAuthUser('different_user_pubky' as Pubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createCollectionDetails([uriA, uriB]));

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitReorderCollectionItems({ collectionId: collectionPostId, items: [uriB, uriA] }),
        ).rejects.toThrow('Current user is not the author of this post');
      } finally {
        cleanupAuthUser();
      }
    });
  });

  describe('commitCreateCollection cover upload', () => {
    const coverFile = () => new File(['x'], 'cover.png', { type: 'image/png' });
    const createParams = () => ({
      authorId: testData.authorPubky,
      name: 'Reading list',
      description: '',
      coverImage: coverFile(),
    });

    it('keeps an expired-session cover failure classified instead of wrapping it as validation', async () => {
      const authError = Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session expired', {
        service: ErrorService.Homeserver,
        operation: 'commitCreate',
      });
      vi.spyOn(FileApplication, 'toFileAttachment').mockRejectedValue(authError);

      const { PostController } = await import('./post');
      await expect(PostController.commitCreateCollection(createParams())).rejects.toBe(authError);
    });

    it('still wraps non-auth cover failures as validation', async () => {
      vi.spyOn(FileApplication, 'toFileAttachment').mockRejectedValue(new Error('boom'));

      const { PostController } = await import('./post');
      await expect(PostController.commitCreateCollection(createParams())).rejects.toThrow(
        'Failed to upload collection cover image',
      );
    });

    it('writes the uploaded cover into the envelope and the first version where buildPost puts it', async () => {
      vi.spyOn(FileApplication, 'toFileAttachment').mockImplementation(mockUpload);
      const commitCreateSpy = vi.spyOn(PostApplication, 'commitCreate').mockResolvedValue(undefined);

      const { PostController } = await import('./post');
      const compositeId = await PostController.commitCreateCollection(createParams());

      const [{ post }] = commitCreateSpy.mock.calls[0];
      expect(compositeId).toBe(buildCompositeId({ pubky: testData.authorPubky, id: post.id }));
      expect(post.object.kind).toBe('collection');
      expect(JSON.parse(post.object.content).cover_image).toBe(mediaUrl('x', 'image/png'));
    });

    it('keeps the uploaded cover when the collection create fails', async () => {
      vi.spyOn(FileApplication, 'toFileAttachment').mockImplementation(mockUpload);
      vi.spyOn(FileApplication, 'commitCreate').mockResolvedValue(undefined);
      const createError = Err.server(ServerErrorCode.UNKNOWN_ERROR, 'homeserver put failed', {
        service: ErrorService.Homeserver,
        operation: 'commitCreate',
      });
      vi.spyOn(PostApplication, 'commitCreate').mockRejectedValue(createError);

      const { PostController } = await import('./post');
      await expect(PostController.commitCreateCollection(createParams())).rejects.toBe(createError);

      expect(FileApplication.commitCreate).toHaveBeenCalledOnce();
      expect(FileApplication.commitDelete).not.toHaveBeenCalled();
    });

    it('keeps the uploaded cover when the envelope is refused after the upload, before any post is named', async () => {
      vi.spyOn(FileApplication, 'toFileAttachment').mockImplementation(mockUpload);
      vi.spyOn(FileApplication, 'commitCreate').mockResolvedValue(undefined);
      const commitCreateSpy = vi.spyOn(PostApplication, 'commitCreate');

      const { PostController } = await import('./post');
      await expect(PostController.commitCreateCollection({ ...createParams(), name: '   ' })).rejects.toThrow(
        'Collection name is required',
      );

      expect(commitCreateSpy).not.toHaveBeenCalled();
      expect(FileApplication.commitDelete).not.toHaveBeenCalled();
    });
  });

  // The real `PostApplication.commitEdit` on the memory homeserver: the v1 head is what the
  // migrator wrote (items respelled `/pub/social/v1/posts/{id}`, notes kept), the Dexie row is what
  // Nexus serves for a migrated collection (the 0.x `content` shape, items `/pub/pubky.app/posts/{id}`).
  // An edit must keep every stored item's v1 spelling and note (SF-4).
  describe('edits of a migrated collection', () => {
    // `buildPost` and `editPost` take their ids and `created_at` from the package clock.
    withFrozenSpecClock();

    const curatedAuthor = fakeOwner(3);
    const [keptUri, legacyKeptUri] = postReferenceSpellings(curatedAuthor, '0035QZPT4QG1G');
    const [otherUri, legacyOtherUri] = postReferenceSpellings(curatedAuthor, '0035QZPT4QG20');
    const [addedUri] = postReferenceSpellings(curatedAuthor, '0035QZPT4QG30');

    let collectionPostId: string;

    /** The items of the version the last PUT wrote. */
    const lastPutItems = () => {
      const envelope = decodeContent(lastPutPost());
      if (envelope?.kind !== 'collection') throw new Error('not a collection');
      return envelope.content.items;
    };

    beforeEach(async () => {
      setupAuthUser(testData.authorPubky);
      const homeserver = stubMemoryHomeserver(testData.authorPubky);
      const head = buildPost(testData.authorPubky, {
        kind: 'collection',
        name: 'Saved posts',
        items: [
          { uri: keptUri, note: 'start here' },
          { uri: otherUri, note: null },
        ],
      });
      await homeserver.session.storage.putBytes(toPath(head.url), head.body);

      collectionPostId = buildCompositeId({ pubky: testData.authorPubky, id: head.id });
      await PostDetailsModel.table.add({
        id: collectionPostId,
        content: JSON.stringify({ name: 'Saved posts', description: '', items: [legacyKeptUri, legacyOtherUri] }),
        indexed_at: Date.now(),
        kind: 'collection',
        uri: buildUri(testData.authorPubky, 'post', head.id),
        attachments: null,
      });
    });

    afterEach(() => {
      cleanupAuthUser();
    });

    it('adds a post and keeps every stored item as the head spells it, note included', async () => {
      const { PostController } = await import('./post');
      await PostController.commitUpdateCollectionItem({
        collectionId: collectionPostId,
        postId: buildCompositeId({ pubky: curatedAuthor, id: '0035QZPT4QG30' }),
        shouldAdd: true,
      });

      expect(lastPutItems()).toEqual([
        { uri: addedUri, note: null },
        { uri: keptUri, note: 'start here' },
        { uri: otherUri, note: null },
      ]);
      // The row converges to the version that was PUT
      const row = await PostDetailsModel.findById(collectionPostId);
      expect(row?.content).toBe(lastPutPost().content);
    });

    it('reorders the items the row spells the 0.x way and keeps the head spelling and notes', async () => {
      const { PostController } = await import('./post');
      await PostController.commitReorderCollectionItems({
        collectionId: collectionPostId,
        items: [legacyOtherUri, legacyKeptUri],
      });

      expect(lastPutItems()).toEqual([
        { uri: otherUri, note: null },
        { uri: keptUri, note: 'start here' },
      ]);
    });
  });

  describe('commitEditCollection', () => {
    const collectionPostId = buildCompositeId({ pubky: testData.authorPubky, id: '0035QZPT4QG30' });
    const existingItemUri = 'https://example.com/keep-me';
    const oldCover = mediaUrl('old-cover', 'image/png');
    const newCover = mediaUrl('new-cover-bytes', 'image/png');

    const createCollectionDetails = (
      content: { name: string; description?: string; items?: string[]; cover_image?: string | null } = {
        name: 'Original name',
        description: 'Original description',
        items: [existingItemUri],
        cover_image: oldCover,
      },
      overrides: Partial<PostDetailsModelSchema> = {},
    ) =>
      ({
        id: collectionPostId,
        content: JSON.stringify(content),
        indexed_at: Date.now(),
        kind: 'collection',
        uri: `pubky://${testData.authorPubky}/pub/social/v1/posts/0035QZPT4QG30`,
        attachments: null,
        is_moderated: false,
        is_blurred: false,
        ...overrides,
      }) as Awaited<ReturnType<typeof PostApplication.getDetails>>;

    /** The details change the controller passes: no items, so the head's own items survive the edit. */
    const expectedChange = (coverImage: string | null): TCollectionEdit => ({
      op: 'details',
      name: 'Renamed',
      description: 'Updated description',
      coverImage,
      layout: undefined,
    });
    /** What the change passed does to the collection read: the existing items, the new details. */
    const appliedDetails = (cover: string | undefined) => ({
      name: 'Renamed',
      description: 'Updated description',
      items: [existingItemUri],
      cover_image: cover,
      layout: COLLECTION_LAYOUT.CARDS,
    });

    it('passes the name and description with a string cover URL and no items, which the existing items survive', async () => {
      setupAuthUser(testData.authorPubky);
      const details = createCollectionDetails();
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(details);
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);
      const toFileAttachmentSpy = vi.spyOn(FileApplication, 'toFileAttachment');

      try {
        const { PostController } = await import('./post');
        await PostController.commitEditCollection({
          compositeCollectionId: collectionPostId,
          name: 'Renamed',
          description: 'Updated description',
          coverImage: oldCover,
        });

        expect(toFileAttachmentSpy).not.toHaveBeenCalled();
        expect(passedCollectionEdit(commitEditSpy, details)).toEqual({
          compositePostId: collectionPostId,
          change: expectedChange(oldCover),
          applied: appliedDetails(oldCover),
        });
      } finally {
        cleanupAuthUser();
      }
    });

    it('uploads a new cover File and replaces cover_image with the resulting URL, never deleting the old one', async () => {
      setupAuthUser(testData.authorPubky);
      const details = createCollectionDetails();
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(details);
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

      const file = new File(['new-cover-bytes'], 'cover.png', { type: 'image/png' });
      const toFileAttachmentSpy = vi.spyOn(FileApplication, 'toFileAttachment').mockImplementation(mockUpload);
      const commitFileCreateSpy = vi.spyOn(FileApplication, 'commitCreate').mockResolvedValue(undefined);
      const commitFileDeleteSpy = vi.spyOn(FileApplication, 'commitDelete').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await PostController.commitEditCollection({
          compositeCollectionId: collectionPostId,
          name: 'Renamed',
          description: 'Updated description',
          coverImage: file,
        });

        expect(toFileAttachmentSpy).toHaveBeenCalledWith({ file, pubky: testData.authorPubky });
        expect(commitFileCreateSpy).toHaveBeenCalled();
        expect(passedCollectionEdit(commitEditSpy, details)).toMatchObject({
          change: expectedChange(newCover),
          applied: appliedDetails(newCover),
        });
        expect(commitFileDeleteSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('clears the cover when coverImage is null, leaving the file: earlier versions and other objects may use it', async () => {
      setupAuthUser(testData.authorPubky);
      const details = createCollectionDetails();
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(details);
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);
      const commitFileDeleteSpy = vi.spyOn(FileApplication, 'commitDelete').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await PostController.commitEditCollection({
          compositeCollectionId: collectionPostId,
          name: 'Renamed',
          description: 'Updated description',
          coverImage: null,
        });

        expect(passedCollectionEdit(commitEditSpy, details)).toMatchObject({
          change: expectedChange(null),
          applied: appliedDetails(undefined),
        });
        expect(commitFileDeleteSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('does not delete the cover when the cover URL is unchanged', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createCollectionDetails());
      vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);
      const commitFileDeleteSpy = vi.spyOn(FileApplication, 'commitDelete').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await PostController.commitEditCollection({
          compositeCollectionId: collectionPostId,
          name: 'Renamed',
          description: 'Updated description',
          coverImage: oldCover,
        });

        expect(commitFileDeleteSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('does not delete an external https cover when clearing', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(
        createCollectionDetails({
          name: 'Original name',
          description: 'Original description',
          items: [existingItemUri],
          cover_image: 'https://example.com/cover.png',
        }),
      );
      vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);
      const commitFileDeleteSpy = vi.spyOn(FileApplication, 'commitDelete').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await PostController.commitEditCollection({
          compositeCollectionId: collectionPostId,
          name: 'Renamed',
          description: 'Updated description',
          coverImage: null,
        });

        expect(commitFileDeleteSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('keeps a newly uploaded cover when commitEdit fails', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createCollectionDetails());
      const editError = Err.server(ServerErrorCode.UNKNOWN_ERROR, 'homeserver put failed', {
        service: ErrorService.Homeserver,
        operation: 'commitEditCollection',
      });
      vi.spyOn(PostApplication, 'commitEdit').mockRejectedValue(editError);
      vi.spyOn(FileApplication, 'toFileAttachment').mockImplementation(mockUpload);
      const uploadSpy = vi.spyOn(FileApplication, 'commitCreate').mockResolvedValue(undefined);
      const commitFileDeleteSpy = vi.spyOn(FileApplication, 'commitDelete').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEditCollection({
            compositeCollectionId: collectionPostId,
            name: 'Renamed',
            description: 'Updated description',
            coverImage: new File(['new-cover-bytes'], 'cover.png', { type: 'image/png' }),
          }),
        ).rejects.toBe(editError);

        expect(uploadSpy).toHaveBeenCalledWith({
          fileAttachments: [expect.objectContaining({ media: expect.objectContaining({ url: newCover }) })],
        });
        expect(commitFileDeleteSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('keeps a newly uploaded cover when the envelope is refused after the upload', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createCollectionDetails());
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit');
      vi.spyOn(FileApplication, 'toFileAttachment').mockImplementation(mockUpload);
      vi.spyOn(FileApplication, 'commitCreate').mockResolvedValue(undefined);
      const commitFileDeleteSpy = vi.spyOn(FileApplication, 'commitDelete').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEditCollection({
            compositeCollectionId: collectionPostId,
            name: '   ',
            description: 'Updated description',
            coverImage: new File(['new-cover-bytes'], 'cover.png', { type: 'image/png' }),
          }),
        ).rejects.toThrow('Collection name is required');

        expect(commitEditSpy).not.toHaveBeenCalled();
        expect(commitFileDeleteSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects when the collection cannot be loaded', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(null);

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEditCollection({
            compositeCollectionId: collectionPostId,
            name: 'Renamed',
            description: '',
            coverImage: null,
          }),
        ).rejects.toThrow('Collection not found');
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects when the existing collection content is unparseable', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(
        createCollectionDetails(undefined, { content: 'not-json' }),
      );

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEditCollection({
            compositeCollectionId: collectionPostId,
            name: 'Renamed',
            description: '',
            coverImage: null,
          }),
        ).rejects.toThrow('Collection content is invalid');
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects tombstoned collections (content === [DELETED]) as not-found', async () => {
      // Regression: pre-tombstone refactor `!collection` caught hard-deleted
      // rows. Tombstones now stick around, and without the content check this
      // path would surface the misleading "Collection content is invalid".
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(
        createCollectionDetails(undefined, { content: '[DELETED]' }),
      );

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEditCollection({
            compositeCollectionId: collectionPostId,
            name: 'Renamed',
            description: '',
            coverImage: null,
          }),
        ).rejects.toThrow('Collection not found');
      } finally {
        cleanupAuthUser();
      }
    });

    it('wraps cover-upload failures with a specific validation error', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createCollectionDetails());
      vi.spyOn(FileApplication, 'toFileAttachment').mockRejectedValue(new Error('boom'));

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEditCollection({
            compositeCollectionId: collectionPostId,
            name: 'Renamed',
            description: '',
            coverImage: new File(['x'], 'cover.png', { type: 'image/png' }),
          }),
        ).rejects.toThrow('Failed to upload collection cover image');
      } finally {
        cleanupAuthUser();
      }
    });

    it('keeps an expired-session cover failure classified instead of wrapping it as validation', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createCollectionDetails());
      const authError = Err.auth(AuthErrorCode.UNAUTHORIZED, 'Unauthorized', {
        service: ErrorService.Homeserver,
        operation: 'commitCreate',
      });
      vi.spyOn(FileApplication, 'toFileAttachment').mockRejectedValue(authError);

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEditCollection({
            compositeCollectionId: collectionPostId,
            name: 'Renamed',
            description: '',
            coverImage: new File(['x'], 'cover.png', { type: 'image/png' }),
          }),
        ).rejects.toBe(authError);
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects when the current user is not the collection author', async () => {
      setupAuthUser('different_user_pubky' as Pubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createCollectionDetails());

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEditCollection({
            compositeCollectionId: collectionPostId,
            name: 'Renamed',
            description: '',
            coverImage: null,
          }),
        ).rejects.toThrow('Current user is not the author of this post');
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects a non-author before any side effects (no file upload, no DB read)', async () => {
      // Regression guard: a non-author passing a `File` cover must NOT trigger
      // the homeserver upload (which could orphan a file under their pubky).
      setupAuthUser('different_user_pubky' as Pubky);
      const getDetailsSpy = vi.spyOn(PostApplication, 'getDetails');
      const toFileAttachmentSpy = vi.spyOn(FileApplication, 'toFileAttachment');
      const commitFileCreateSpy = vi.spyOn(FileApplication, 'commitCreate');
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit');

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEditCollection({
            compositeCollectionId: collectionPostId,
            name: 'Renamed',
            description: '',
            coverImage: new File(['x'], 'cover.png', { type: 'image/png' }),
          }),
        ).rejects.toThrow('Current user is not the author of this post');

        expect(getDetailsSpy).not.toHaveBeenCalled();
        expect(toFileAttachmentSpy).not.toHaveBeenCalled();
        expect(commitFileCreateSpy).not.toHaveBeenCalled();
        expect(commitEditSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });
  });

  describe('getOrFetch', () => {
    const mockViewerId = 'test-viewer-id' as Pubky;

    it('should return post from local database if exists', async () => {
      await setupExistingPost();
      const { PostController } = await import('./post');

      const post = await PostController.getOrFetch({ compositeId: testData.fullPostId, viewerId: mockViewerId });

      expect(post).toBeTruthy();
      expect(post?.id).toBe(testData.fullPostId);
      expect(post?.content).toBe('Test post content');
    });

    it('should return null when PostApplication.getOrFetch returns null', async () => {
      const { PostController } = await import('./post');

      const getOrFetchSpy = vi.spyOn(PostApplication, 'getOrFetch').mockResolvedValue(null);

      try {
        const post = await PostController.getOrFetch({
          compositeId: 'nonexistent:post',
          viewerId: mockViewerId,
        });
        expect(post).toBeNull();
      } finally {
        getOrFetchSpy.mockRestore();
      }
    });

    it('should propagate error when PostApplication throws an error', async () => {
      const { PostController } = await import('./post');

      const getOrFetchSpy = vi.spyOn(PostApplication, 'getOrFetch').mockRejectedValueOnce(new Error('Nexus error'));

      try {
        await expect(PostController.getOrFetch({ compositeId: 'error:post', viewerId: mockViewerId })).rejects.toThrow(
          'Nexus error',
        );
      } finally {
        getOrFetchSpy.mockRestore();
      }
    });

    it('should inject the signed-in viewer when none is supplied (#1803)', async () => {
      const { PostController } = await import('./post');
      const authSpy = vi
        .spyOn(useAuthStore, 'getState')
        .mockReturnValue({ ...useAuthStore.getState(), currentUserPubky: testData.authorPubky });
      const getOrFetchSpy = vi.spyOn(PostApplication, 'getOrFetch').mockResolvedValue(null);

      try {
        await PostController.getOrFetch({ compositeId: 'author:post123' });
        expect(getOrFetchSpy).toHaveBeenCalledWith({
          compositeId: 'author:post123',
          viewerId: testData.authorPubky,
          isCurrent: expect.any(Function),
        });
      } finally {
        getOrFetchSpy.mockRestore();
        authSpy.mockRestore();
      }
    });

    it('should call PostApplication.getOrFetch with correct postId', async () => {
      const { PostController } = await import('./post');

      const getOrFetchSpy = vi.spyOn(PostApplication, 'getOrFetch').mockResolvedValue(null);

      try {
        await PostController.getOrFetch({ compositeId: 'author:post123', viewerId: mockViewerId });
        expect(getOrFetchSpy).toHaveBeenCalledWith({
          isCurrent: expect.any(Function),
          compositeId: 'author:post123',
          viewerId: mockViewerId,
        });
      } finally {
        getOrFetchSpy.mockRestore();
      }
    });
  });

  describe('fetch', () => {
    const mockViewerId = 'test-viewer-id' as Pubky;

    it('should delegate to PostApplication.fetch', async () => {
      const { PostController } = await import('./post');

      const fetchSpy = vi.spyOn(PostApplication, 'fetch').mockResolvedValue(null);

      try {
        await PostController.fetch({ compositeId: 'author:post123', viewerId: mockViewerId });
        expect(fetchSpy).toHaveBeenCalledWith({
          isCurrent: expect.any(Function),
          compositeId: 'author:post123',
          viewerId: mockViewerId,
        });
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('should inject the signed-in viewer when none is supplied (#1803)', async () => {
      const { PostController } = await import('./post');
      const authSpy = vi
        .spyOn(useAuthStore, 'getState')
        .mockReturnValue({ ...useAuthStore.getState(), currentUserPubky: testData.authorPubky });
      const fetchSpy = vi.spyOn(PostApplication, 'fetch').mockResolvedValue(null);

      try {
        await PostController.fetch({ compositeId: 'author:post123' });
        expect(fetchSpy).toHaveBeenCalledWith({
          compositeId: 'author:post123',
          viewerId: testData.authorPubky,
          isCurrent: expect.any(Function),
        });
      } finally {
        fetchSpy.mockRestore();
        authSpy.mockRestore();
      }
    });

    it('should pass a null viewer for guests', async () => {
      const { PostController } = await import('./post');
      const authSpy = vi
        .spyOn(useAuthStore, 'getState')
        .mockReturnValue({ ...useAuthStore.getState(), currentUserPubky: null });
      const fetchSpy = vi.spyOn(PostApplication, 'fetch').mockResolvedValue(null);

      try {
        await PostController.fetch({ compositeId: 'author:post123' });
        expect(fetchSpy).toHaveBeenCalledWith({
          compositeId: 'author:post123',
          viewerId: null,
          isCurrent: expect.any(Function),
        });
      } finally {
        fetchSpy.mockRestore();
        authSpy.mockRestore();
      }
    });

    it('should return null when PostApplication.fetch returns null', async () => {
      const { PostController } = await import('./post');

      const fetchSpy = vi.spyOn(PostApplication, 'fetch').mockResolvedValue(null);

      try {
        const post = await PostController.fetch({
          compositeId: 'nonexistent:post',
          viewerId: mockViewerId,
        });
        expect(post).toBeNull();
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('should propagate error when PostApplication.fetch throws', async () => {
      const { PostController } = await import('./post');

      const fetchSpy = vi.spyOn(PostApplication, 'fetch').mockRejectedValueOnce(new Error('Nexus error'));

      try {
        await expect(PostController.fetch({ compositeId: 'error:post', viewerId: mockViewerId })).rejects.toThrow(
          'Nexus error',
        );
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe('fetchTaggers', () => {
    it('should call PostApplication.fetchTaggers and return result', async () => {
      const { PostController } = await import('./post');
      const params: TFetchPostTaggersParams = {
        compositeId: testData.fullPostId,
        label: 'bitcoin',
        skip: 0,
        limit: 20,
      };
      const mockTaggers: NexusTaggers = { relationship: false, users: ['user1' as Pubky] };

      const fetchTaggersSpy = vi.spyOn(PostApplication, 'fetchTaggers').mockResolvedValue(mockTaggers);

      try {
        const result = await PostController.fetchTaggers(params);

        expect(fetchTaggersSpy).toHaveBeenCalledWith(params);
        expect(result).toEqual(mockTaggers);
      } finally {
        fetchTaggersSpy.mockRestore();
      }
    });

    it('should propagate errors from PostApplication.fetchTaggers', async () => {
      const { PostController } = await import('./post');
      const params: TFetchPostTaggersParams = {
        compositeId: testData.fullPostId,
        label: 'bitcoin',
      };

      const fetchTaggersSpy = vi.spyOn(PostApplication, 'fetchTaggers').mockRejectedValue(new Error('Nexus failed'));

      try {
        await expect(PostController.fetchTaggers(params)).rejects.toThrow('Nexus failed');
        expect(fetchTaggersSpy).toHaveBeenCalledWith(params);
      } finally {
        fetchTaggersSpy.mockRestore();
      }
    });
  });

  describe('getRelationships', () => {
    it('should return post relationships when they exist', async () => {
      await setupExistingPost();
      const { PostController } = await import('./post');

      const relationships = await PostController.getRelationships({ compositeId: testData.fullPostId });

      expect(relationships).not.toBeNull();
      expect(relationships?.id).toBe(testData.fullPostId);
      expect(relationships?.replied).toBeNull();
      expect(relationships?.reposted).toBeNull();
      expect(relationships?.mentioned).toEqual([]);
    });

    it('should return null when post relationships do not exist', async () => {
      const { PostController } = await import('./post');

      const relationships = await PostController.getRelationships({ compositeId: 'nonexistent:post' });

      expect(relationships).toBeNull();
    });

    it('should return relationships with parent URI when post is a reply', async () => {
      const parentUri = 'pubky://parent/pub/pubky.app/posts/parent123';
      const postDetails: PostDetailsModelSchema = {
        id: testData.fullPostId,
        content: 'Reply post content',
        indexed_at: Date.now(),
        kind: 'short',
        uri: `pubky://${testData.authorPubky}/pub/pubky.app/posts/${testData.postId}`,
        attachments: null,
      };

      await PostDetailsModel.table.add(postDetails);
      await PostRelationshipsModel.table.add({
        id: testData.fullPostId,
        replied: parentUri,
        reposted: null,
        mentioned: [],
      });

      const { PostController } = await import('./post');
      const relationships = await PostController.getRelationships({ compositeId: testData.fullPostId });

      expect(relationships).not.toBeNull();
      expect(relationships?.replied).toBe(parentUri);
    });

    it('should call PostApplication.getRelationships with correct postId', async () => {
      const { PostController } = await import('./post');

      const getRelationshipsSpy = vi.spyOn(PostApplication, 'getRelationships').mockResolvedValue(null);

      try {
        await PostController.getRelationships({ compositeId: 'author:post123' });
        expect(getRelationshipsSpy).toHaveBeenCalledWith({ compositeId: 'author:post123' });
      } finally {
        getRelationshipsSpy.mockRestore();
      }
    });
  });
  describe('commitEdit with nextOrder (article inline media)', () => {
    const inlineA = mediaUrl('inlineA', 'image/png');
    const inlineB = mediaUrl('inlineB', 'image/png');
    const inlineNew = mediaUrl('inlineNew', 'image/png');
    const coverUri = mediaUrl('cover', 'image/png');

    const createArticleDetails = (attachments: string[], coverImage: string | null = coverUri) =>
      ({
        id: testData.fullPostId,
        content: JSON.stringify({ title: 'T', body: 'body', cover_image: coverImage }),
        indexed_at: Date.now(),
        kind: 'long',
        uri: postUrl,
        attachments,
        is_moderated: false,
        is_blurred: false,
      }) as Awaited<ReturnType<typeof PostApplication.getDetails>>;

    it('persists nextOrder verbatim, deletes nothing it drops, and keeps the article kind', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createArticleDetails([inlineA, inlineB]));
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);
      const getMetadataSpy = vi.spyOn(FileApplication, 'getMetadata');

      try {
        const { PostController } = await import('./post');
        await PostController.commitEdit({
          compositePostId: testData.fullPostId,
          content: JSON.stringify({ title: 'T', body: 'new body' }),
          attachments: {
            original: [inlineA, inlineB],
            kept: [inlineA],
            added: [],
            addedUris: [inlineNew],
            nextOrder: [inlineA, inlineNew],
          },
        });

        expect(commitEditSpy).toHaveBeenCalledWith({
          compositePostId: testData.fullPostId,
          edit: {
            content: JSON.stringify({ title: 'T', body: 'new body' }),
            attachmentUris: [inlineA, inlineNew],
            kind: 'article',
          },
        });
        const commitEditArg = commitEditSpy.mock.calls[0][0];
        expect('fileAttachments' in commitEditArg).toBe(false);
        expect(FileApplication.commitDelete).not.toHaveBeenCalled();
        // Articles keep their kind without resolving attachment metadata
        expect(getMetadataSpy).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('clears the envelope cover while the same file stays an inline slot', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createArticleDetails([coverUri]));
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await PostController.commitEdit({
          compositePostId: testData.fullPostId,
          content: JSON.stringify({ title: 'T', body: 'body' }),
          coverImage: null,
          attachments: { original: [coverUri], kept: [coverUri], added: [], nextOrder: [coverUri] },
        });

        // The envelope cover is cleared, but the file stays referenced by the inline slot
        expect(commitEditSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            edit: expect.objectContaining({ attachmentUris: [coverUri], coverImage: null }),
          }),
        );
      } finally {
        cleanupAuthUser();
      }
    });

    it('clears attachments when nextOrder is empty, deleting none of them', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createArticleDetails([inlineA, inlineB], null));
      const commitEditSpy = vi.spyOn(PostApplication, 'commitEdit').mockResolvedValue(undefined);

      try {
        const { PostController } = await import('./post');
        await PostController.commitEdit({
          compositePostId: testData.fullPostId,
          content: JSON.stringify({ title: 'T', body: 'body' }),
          attachments: { original: [inlineA, inlineB], kept: [], added: [], nextOrder: [] },
        });

        expect(commitEditSpy).toHaveBeenCalledWith(
          expect.objectContaining({ edit: expect.objectContaining({ attachmentUris: [] }) }),
        );
        expect(FileApplication.commitDelete).not.toHaveBeenCalled();
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects File uploads combined with nextOrder', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createArticleDetails([inlineA]));

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEdit({
            compositePostId: testData.fullPostId,
            content: 'c',
            attachments: {
              original: [inlineA],
              kept: [inlineA],
              added: [new File(['x'], 'x.png', { type: 'image/png' })],
              nextOrder: [inlineA],
            },
          }),
        ).rejects.toThrow('nextOrder edits must not include File uploads');
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects nextOrder entries that are neither kept nor addedUris', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createArticleDetails([inlineA]));

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEdit({
            compositePostId: testData.fullPostId,
            content: 'c',
            attachments: {
              original: [inlineA],
              kept: [inlineA],
              added: [],
              nextOrder: [inlineA, inlineNew],
            },
          }),
        ).rejects.toThrow('nextOrder entries must come from kept or addedUris');
      } finally {
        cleanupAuthUser();
      }
    });

    it('rejects addedUris not owned by the author', async () => {
      setupAuthUser(testData.authorPubky);
      vi.spyOn(PostApplication, 'getDetails').mockResolvedValue(createArticleDetails([inlineA]));

      try {
        const { PostController } = await import('./post');
        await expect(
          PostController.commitEdit({
            compositePostId: testData.fullPostId,
            content: 'c',
            attachments: {
              original: [inlineA],
              kept: [inlineA],
              added: [],
              addedUris: [buildFile(fakeOwner(9), { bytes: new Uint8Array([1]), type: 'image/png' }).url],
              nextOrder: [inlineA],
            },
          }),
        ).rejects.toThrow('Added attachment URIs must be homeserver files owned by the author');
      } finally {
        cleanupAuthUser();
      }
    });
  });
});
