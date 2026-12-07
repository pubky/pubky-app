import type { Session } from '@synonymdev/pubky';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { postStreamQueue } from '@/application/stream/posts/muting/post-stream-queue';
import { PostStreamApplication } from '@/application/stream/posts/post';
import { NEXUS_POSTS_PER_PAGE } from '@/config/nexus';
import { NetworkErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import type { Pubky } from '@/models/models.types';
import {
  buildCollectionItemsStreamId,
  buildContentSearchStreamId,
  PostStreamTypes,
} from '@/models/stream/post/postStream.types';
import { StreamOrder } from '@/services/nexus/stream/posts/postStream.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { asOpaque } from '@/test-utils/type-assertions';
import { StreamPostsController } from './posts';

describe('StreamPostsController', () => {
  const streamId = PostStreamTypes.TIMELINE_ALL_ALL;
  const viewerId = 'user-viewer' as Pubky;

  beforeEach(() => {
    vi.clearAllMocks();
    // Mock useAuthStore.getState() to return currentUserPubky directly
    // (implementation accesses state.currentUserPubky instead of selectCurrentUserPubky())
    vi.spyOn(useAuthStore, 'getState').mockReturnValue({
      ...useAuthStore.getState(),
      currentUserPubky: viewerId,
    });
  });

  describe('getOrFetchStreamSlice', () => {
    it('should return posts when no cache misses', async () => {
      const nextPageIds = ['user-1:post-1', 'user-1:post-2'];
      const nextCursor = 1000000;
      const lastRawPostId = 'user-1:post-2';
      const rawScannedCount = 20;

      const getOrFetchStreamSliceSpy = vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds: [],
        nextCursor,
        lastRawPostId,
        rawScannedCount,
      });

      const fetchMissingPostsSpy = vi.spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus');

      const result = await StreamPostsController.getOrFetchStreamSlice({
        streamId,
        streamTail: 0,
      });

      expect(getOrFetchStreamSliceSpy).toHaveBeenCalledWith({
        isCurrent: expect.any(Function),
        streamId,
        limit: NEXUS_POSTS_PER_PAGE,
        streamHead: 0,
        streamTail: 0,
        lastPostId: undefined,
        viewerId,
      });
      expect(fetchMissingPostsSpy).not.toHaveBeenCalled();
      expect(result).toEqual({
        nextPageIds,
        nextCursor,
        lastRawPostId,
        rawScannedCount,
      });
    });

    describe('a page answered after the auth state moved', () => {
      type AuthState = ReturnType<typeof useAuthStore.getState>;
      const signedIn: AuthState = {
        ...useAuthStore.getState(),
        currentUserPubky: viewerId,
        generation: 'sign-in-1',
        session: null,
      };
      let auth = signedIn;
      const page = {
        nextPageIds: ['user-1:post-1'],
        cacheMissPostIds: [],
        nextCursor: 5,
        lastRawPostId: 'user-1:post-1',
      };
      const answerAfter = (next: AuthState) =>
        vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockImplementation(async () => {
          auth = next;
          return page;
        });

      beforeEach(() => {
        auth = signedIn;
        vi.mocked(useAuthStore.getState).mockImplementation(() => auth);
      });

      it('keeps it when the same sign-in restored its session meanwhile, as a page load does', async () => {
        answerAfter({ ...signedIn, session: asOpaque<Session>({}) });
        const result = await StreamPostsController.getOrFetchStreamSlice({ streamId, streamTail: 0 });
        expect(result.nextPageIds).toEqual(['user-1:post-1']);
      });

      const changes: Array<[string, AuthState]> = [
        ['the viewer signed out', { ...signedIn, currentUserPubky: null }],
        [
          'another account signed in',
          { ...signedIn, currentUserPubky: 'user-other' as Pubky, generation: 'sign-in-2' },
        ],
        ['the same account signed in again', { ...signedIn, generation: 'sign-in-2', session: asOpaque<Session>({}) }],
      ];
      it.each(changes)('drops it when %s', async (_, next) => {
        answerAfter(next);
        const result = await StreamPostsController.getOrFetchStreamSlice({ streamId, streamTail: 0 });
        expect(result).toEqual({ nextPageIds: [], nextCursor: undefined, reachedEnd: false });
      });
    });

    it('passes the rendered ids through so the application can re-anchor a removed anchor', async () => {
      const getOrFetchStreamSliceSpy = vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds: [],
        cacheMissPostIds: [],
        nextCursor: undefined,
      });

      await StreamPostsController.getOrFetchStreamSlice({
        streamId,
        streamTail: 0,
        lastPostId: 'user-1:post-9',
        visiblePostIds: ['user-1:post-1', 'user-1:post-2'],
      });

      expect(getOrFetchStreamSliceSpy).toHaveBeenCalledWith(
        expect.objectContaining({ lastPostId: 'user-1:post-9', visiblePostIds: ['user-1:post-1', 'user-1:post-2'] }),
      );
    });

    it('should fetch missing posts and re-filter stream posts when cacheMissPostIds exist', async () => {
      const nextPageIds = ['user-1:post-1', 'user-1:post-2'];
      const cacheMissPostIds = ['user-1:post-3', 'user-1:post-4'];
      const nextCursor = 1000000;
      const lastRawPostId = 'user-1:post-4';

      const getOrFetchStreamSliceSpy = vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds,
        nextCursor,
        lastRawPostId,
      });

      const fetchMissingPostsSpy = vi
        .spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus')
        .mockResolvedValue(true);

      const filterStreamPostsSpy = vi.spyOn(PostStreamApplication, 'filterStreamPosts').mockResolvedValue(nextPageIds);

      const result = await StreamPostsController.getOrFetchStreamSlice({
        streamId,
        streamTail: 0,
      });

      expect(getOrFetchStreamSliceSpy).toHaveBeenCalledWith({
        isCurrent: expect.any(Function),
        streamId,
        limit: NEXUS_POSTS_PER_PAGE,
        streamHead: 0,
        streamTail: 0,
        lastPostId: undefined,
        viewerId,
      });
      expect(fetchMissingPostsSpy).toHaveBeenCalledWith({
        isCurrent: expect.any(Function),
        cacheMissPostIds,
        viewerId,
        throwOnFailure: false,
      });
      // The post-hydration second pass classifies strictly: ids still lacking a
      // relationships row on author-scoped content search are dropped, not risked.
      expect(filterStreamPostsSpy).toHaveBeenCalledWith({
        streamId,
        postIds: nextPageIds,
        strictReplyClassification: true,
      });
      expect(result).toEqual({
        nextPageIds,
        nextCursor,
        lastRawPostId,
      });
    });

    describe('author-scoped content search (profile "Filter posts")', () => {
      const scopedStreamId = buildContentSearchStreamId('bitcoin', 'all', {
        type: 'author',
        author: 'user-1' as Pubky,
      });

      it('rejects when hydration fails, instead of strict-dropping into a false "no results"', async () => {
        // Cold cache: every result is a miss. If by_ids fails, no relationships rows
        // exist and the strict pass would empty the page — masking a fetch failure
        // as a successful zero-hit search.
        const nextPageIds = ['user-1:post-1', 'user-1:post-2'];
        vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
          nextPageIds,
          cacheMissPostIds: nextPageIds,
          nextCursor: 2,
        });
        const failure = Err.network(NetworkErrorCode.CONNECTION_FAILED, 'Failed to fetch posts', {
          service: ErrorService.Nexus,
          operation: 'fetchByIds',
        });
        const fetchMissingPostsSpy = vi
          .spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus')
          .mockRejectedValue(failure);
        const filterStreamPostsSpy = vi.spyOn(PostStreamApplication, 'filterStreamPosts');

        // The captured AppError is rethrown unchanged, so error sinks receive it once.
        await expect(
          StreamPostsController.getOrFetchStreamSlice({ streamId: scopedStreamId, streamTail: 0 }),
        ).rejects.toBe(failure);
        expect(fetchMissingPostsSpy).toHaveBeenCalledWith(expect.objectContaining({ throwOnFailure: true }));
        expect(filterStreamPostsSpy).not.toHaveBeenCalled();
      });

      it('keeps fail-open behavior on hydration failure for ordinary streams', async () => {
        const nextPageIds = ['user-1:post-1', 'user-1:post-2'];
        vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
          nextPageIds,
          cacheMissPostIds: ['user-1:post-2'],
          nextCursor: 1000000,
        });
        vi.spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus').mockResolvedValue(false);
        vi.spyOn(PostStreamApplication, 'filterStreamPosts').mockResolvedValue(nextPageIds);
        const removeQueueSpy = vi.spyOn(postStreamQueue, 'remove');

        const result = await StreamPostsController.getOrFetchStreamSlice({ streamId, streamTail: 0 });

        expect(result.nextPageIds).toEqual(nextPageIds);
        expect(removeQueueSpy).not.toHaveBeenCalled();
      });

      it('runs the strict pass even when the page reports no cache misses (buffered pages)', async () => {
        // Pages served from the overflow buffer report no misses, but can hold ids
        // that were kept fail-open before their relationships rows were hydrated.
        const nextPageIds = ['user-1:post-1', 'user-1:reply-1'];
        vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
          nextPageIds,
          cacheMissPostIds: [],
          nextCursor: 2,
        });
        const fetchMissingPostsSpy = vi.spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus');
        const filterStreamPostsSpy = vi
          .spyOn(PostStreamApplication, 'filterStreamPosts')
          .mockResolvedValue(['user-1:post-1']);

        const result = await StreamPostsController.getOrFetchStreamSlice({
          streamId: scopedStreamId,
          streamTail: 0,
        });

        expect(fetchMissingPostsSpy).not.toHaveBeenCalled();
        expect(filterStreamPostsSpy).toHaveBeenCalledWith({
          streamId: scopedStreamId,
          postIds: nextPageIds,
          strictReplyClassification: true,
        });
        expect(result.nextPageIds).toEqual(['user-1:post-1']);
      });
    });

    it('rejects a collection page when hydration fails, instead of releasing members it could not load', async () => {
      // A cold collection's feed reveals members once pagination settles without an error.
      // Reporting this page as loaded would mount cards that fetch one by one against the
      // same outage and settle as missing posts.
      const collectionStreamId = buildCollectionItemsStreamId('user-1' as Pubky, 'collection-1');
      const nextPageIds = ['user-1:post-1', 'user-1:post-2'];
      vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds: nextPageIds,
        nextCursor: undefined,
      });
      const failure = Err.network(NetworkErrorCode.CONNECTION_FAILED, 'Failed to fetch posts', {
        service: ErrorService.Nexus,
        operation: 'fetchByIds',
      });
      vi.spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus').mockRejectedValue(failure);
      const filterStreamPostsSpy = vi.spyOn(PostStreamApplication, 'filterStreamPosts');
      const removeQueueSpy = vi.spyOn(postStreamQueue, 'remove');

      await expect(
        StreamPostsController.getOrFetchStreamSlice({ streamId: collectionStreamId, streamTail: 0 }),
      ).rejects.toBe(failure);
      expect(filterStreamPostsSpy).not.toHaveBeenCalled();
      // Overflow buffered while collecting the failed page must not be served past it.
      expect(removeQueueSpy).toHaveBeenCalledWith(collectionStreamId);
    });

    it.each([
      ['a collection', buildCollectionItemsStreamId('user-1' as Pubky, 'collection-1')],
      [
        'an author-scoped search',
        buildContentSearchStreamId('bitcoin', 'all', { type: 'author', author: 'user-1' as Pubky }),
      ],
    ])(
      'discards %s page whose hydration a viewer session change cut short, with its overflow',
      async (_label, pageStreamId) => {
        // Without a failure, an unhydrated page means a changed session (e.g. a restored
        // one). It is no outage: reporting one would leave the feed on an error until reload.
        const nextPageIds = ['user-1:post-1'];
        vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
          nextPageIds,
          cacheMissPostIds: nextPageIds,
          nextCursor: undefined,
        });
        vi.spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus').mockResolvedValue(false);
        const removeQueueSpy = vi.spyOn(postStreamQueue, 'remove');

        const result = await StreamPostsController.getOrFetchStreamSlice({ streamId: pageStreamId, streamTail: 0 });

        expect(result).toEqual({ nextPageIds: [], nextCursor: undefined, reachedEnd: false });
        expect(removeQueueSpy).toHaveBeenCalledWith(pageStreamId);
      },
    );

    it('preserves lastRawPostId when the second-pass filter empties the page', async () => {
      // A page whose ids were fail-open on missing details, then all dropped after
      // hydration (e.g. a freshly-fetched run of collection posts in the home feed).
      const nextPageIds = ['user-1:coll-1', 'user-1:coll-2'];
      const cacheMissPostIds = ['user-1:coll-1', 'user-1:coll-2'];

      vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds,
        nextCursor: 2000000,
        lastRawPostId: 'user-1:coll-2',
      });
      vi.spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus').mockResolvedValue(true);
      vi.spyOn(PostStreamApplication, 'filterStreamPosts').mockResolvedValue([]);

      const result = await StreamPostsController.getOrFetchStreamSlice({
        streamId,
        streamTail: 0,
      });

      // The visible page shrinks to nothing, but the raw anchor survives so the
      // caller can resume the cache walk past the filtered run.
      expect(result.nextPageIds).toEqual([]);
      expect(result.lastRawPostId).toBe('user-1:coll-2');
      expect(result.nextCursor).toBe(2000000);
    });

    it('should remove posts hidden by stream filters after cache-miss fetch', async () => {
      const nextPageIds = ['user-1:post-1', 'user-1:post-2', 'user-1:post-3'];
      const cacheMissPostIds = ['user-1:post-2'];
      const nextCursor = 1000000;

      vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds,
        nextCursor,
      });

      vi.spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus').mockResolvedValue(true);

      vi.spyOn(PostStreamApplication, 'filterStreamPosts').mockResolvedValue(['user-1:post-1', 'user-1:post-3']);

      const result = await StreamPostsController.getOrFetchStreamSlice({
        streamId,
        streamTail: 0,
      });

      expect(result.nextPageIds).toEqual(['user-1:post-1', 'user-1:post-3']);
      expect(result.nextCursor).toBe(nextCursor);
    });

    it('should pass lastPostId and streamTail to getOrFetchStreamSlice', async () => {
      const nextPageIds = ['user-1:post-5', 'user-1:post-6'];
      const lastPostId = 'user-1:post-4';
      const streamTail = 1000004;

      const getOrFetchStreamSliceSpy = vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds: [],
        nextCursor: 1000005,
      });

      const result = await StreamPostsController.getOrFetchStreamSlice({
        streamId,
        lastPostId,
        streamTail,
      });

      expect(getOrFetchStreamSliceSpy).toHaveBeenCalledWith({
        isCurrent: expect.any(Function),
        streamId,
        limit: NEXUS_POSTS_PER_PAGE,
        streamHead: 0,
        lastPostId,
        streamTail,
        viewerId,
      });
      expect(result.nextPageIds).toEqual(nextPageIds);
      expect(result.nextCursor).toBe(1000005);
    });

    it('should use default limit when not provided', async () => {
      const nextPageIds = ['user-1:post-1'];
      const getOrFetchStreamSliceSpy = vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds: [],
        nextCursor: undefined,
      });

      await StreamPostsController.getOrFetchStreamSlice({
        streamId,
        streamTail: 0,
      });

      expect(getOrFetchStreamSliceSpy).toHaveBeenCalledWith({
        isCurrent: expect.any(Function),
        streamId,
        limit: NEXUS_POSTS_PER_PAGE,
        streamHead: 0,
        streamTail: 0,
        lastPostId: undefined,
        viewerId,
      });
    });

    it('should not fetch missing posts when cacheMissPostIds is empty array', async () => {
      const nextPageIds = ['user-1:post-1', 'user-1:post-2'];
      const nextCursor = 1000000;

      vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds: [],
        nextCursor,
      });

      const fetchMissingPostsSpy = vi.spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus');

      await StreamPostsController.getOrFetchStreamSlice({
        streamId,
        streamTail: 0,
      });

      expect(fetchMissingPostsSpy).not.toHaveBeenCalled();
    });

    it('should handle undefined nextCursor in response', async () => {
      const nextPageIds = ['user-1:post-1'];

      vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds: [],
        nextCursor: undefined,
      });

      const result = await StreamPostsController.getOrFetchStreamSlice({
        streamId,
        streamTail: 0,
      });

      expect(result.nextCursor).toBeUndefined();
      expect(result.nextPageIds).toEqual(nextPageIds);
    });

    it('should handle unauthenticated users (null viewerId)', async () => {
      // Mock currentUserPubky as null (user not authenticated)
      vi.spyOn(useAuthStore, 'getState').mockReturnValue({
        ...useAuthStore.getState(),
        currentUserPubky: null,
      });

      const nextPageIds = ['user-1:post-1', 'user-1:post-2'];
      const nextCursor = 1000000;

      const getOrFetchStreamSliceSpy = vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds: [],
        nextCursor,
      });

      const result = await StreamPostsController.getOrFetchStreamSlice({
        streamId,
        streamTail: 0,
      });

      // Should call with null viewerId (unauthenticated users can still view posts)
      expect(getOrFetchStreamSliceSpy).toHaveBeenCalledWith({
        isCurrent: expect.any(Function),
        streamId,
        limit: NEXUS_POSTS_PER_PAGE,
        streamHead: 0,
        streamTail: 0,
        lastPostId: undefined,
        viewerId: null,
      });
      expect(result).toEqual({
        nextPageIds,
        nextCursor,
      });
    });

    it('should propagate error when PostStreamApplication.getOrFetchStreamSlice throws', async () => {
      // Mock getOrFetchStreamSlice to throw error
      const applicationError = new Error('Network error');
      const getOrFetchStreamSliceSpy = vi
        .spyOn(PostStreamApplication, 'getOrFetchStreamSlice')
        .mockRejectedValue(applicationError);

      // Set up spy to verify it's not called
      const fetchMissingPostsSpy = vi.spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus');

      // Should propagate the error
      await expect(
        StreamPostsController.getOrFetchStreamSlice({
          streamId,
          streamTail: 0,
        }),
      ).rejects.toThrow('Network error');

      // Verify getOrFetchStreamSlice was called (error happened during execution)
      expect(getOrFetchStreamSliceSpy).toHaveBeenCalledWith({
        isCurrent: expect.any(Function),
        streamId,
        limit: NEXUS_POSTS_PER_PAGE,
        streamHead: 0,
        streamTail: 0,
        lastPostId: undefined,
        viewerId,
      });

      // Should not call fetchMissingPostsFromNexus when getOrFetchStreamSlice fails
      expect(fetchMissingPostsSpy).not.toHaveBeenCalled();
    });

    it('should fetch missing posts and propagate errors if fetch fails', async () => {
      const nextPageIds = ['user-1:post-1', 'user-1:post-2'];
      const cacheMissPostIds = ['user-1:post-3', 'user-1:post-4'];
      const nextCursor = 1000000;

      // Mock getOrFetchStreamSlice to return cache misses
      vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds,
        nextCursor,
      });

      // Mock fetchMissingPostsFromNexus to throw error
      const fetchError = new Error('Failed to fetch missing posts');
      const fetchMissingPostsSpy = vi
        .spyOn(PostStreamApplication, 'fetchMissingPostsFromNexus')
        .mockRejectedValue(fetchError);

      // Should propagate the error since fetchMissingPostsFromNexus is awaited
      await expect(
        StreamPostsController.getOrFetchStreamSlice({
          streamId,
          streamTail: 0,
        }),
      ).rejects.toThrow('Failed to fetch missing posts');

      // Verify fetchMissingPostsFromNexus was called
      expect(fetchMissingPostsSpy).toHaveBeenCalledWith({
        isCurrent: expect.any(Function),
        cacheMissPostIds,
        viewerId,
        throwOnFailure: false,
      });
    });

    it('should handle when lastPostId is provided and streamTail is 0', async () => {
      const nextPageIds = ['user-1:post-5', 'user-1:post-6'];
      const lastPostId = 'user-1:post-4';
      const streamTail = 0;

      const getOrFetchStreamSliceSpy = vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds: [],
        nextCursor: 1000005,
      });

      const result = await StreamPostsController.getOrFetchStreamSlice({
        streamId,
        lastPostId,
        streamTail,
      });

      expect(getOrFetchStreamSliceSpy).toHaveBeenCalledWith({
        isCurrent: expect.any(Function),
        streamId,
        limit: NEXUS_POSTS_PER_PAGE,
        streamHead: 0,
        lastPostId,
        streamTail,
        viewerId,
      });
      expect(result.nextPageIds).toEqual(nextPageIds);
    });

    it('WIP: should handle tags parameter when provided', async () => {
      const nextPageIds = ['user-1:post-1'];
      const tags = ['tag1', 'tag2'];

      const getOrFetchStreamSliceSpy = vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds: [],
        nextCursor: undefined,
      });

      await StreamPostsController.getOrFetchStreamSlice({
        streamId,
        streamTail: 0,
        tags,
      });

      // Note: tags parameter is not currently used in the implementation
      // This test verifies the method accepts it without error
      expect(getOrFetchStreamSliceSpy).toHaveBeenCalledWith({
        isCurrent: expect.any(Function),
        streamId,
        limit: NEXUS_POSTS_PER_PAGE,
        streamHead: 0,
        streamTail: 0,
        lastPostId: undefined,
        viewerId,
      });
    });

    it('should handle engagement:all:images streamId', async () => {
      const engagementStreamId = 'engagement:all:images' as PostStreamTypes;
      const nextPageIds = ['user-1:post-1', 'user-1:post-2'];
      const nextCursor = 1000000;

      const getOrFetchStreamSliceSpy = vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds: [],
        nextCursor,
      });

      const result = await StreamPostsController.getOrFetchStreamSlice({
        streamId: engagementStreamId,
        streamTail: 0,
      });

      expect(getOrFetchStreamSliceSpy).toHaveBeenCalledWith({
        isCurrent: expect.any(Function),
        streamId: engagementStreamId,
        limit: NEXUS_POSTS_PER_PAGE,
        streamHead: 0,
        streamTail: 0,
        lastPostId: undefined,
        viewerId,
      });
      expect(result).toEqual({
        nextPageIds,
        nextCursor,
      });
    });
  });

  describe('fetchMissingPostsByUris', () => {
    it('delegates to PostStreamApplication.fetchOriginalPostsByUris with the viewer id', async () => {
      const fetchOriginalPostsSpy = vi
        .spyOn(PostStreamApplication, 'fetchOriginalPostsByUris')
        .mockResolvedValue(undefined);
      const uris = ['pubky://author_a/pub/pubky.app/posts/aaa', 'pubky://author_b/pub/pubky.app/posts/bbb'];

      await StreamPostsController.fetchMissingPostsByUris({ uris });

      expect(fetchOriginalPostsSpy).toHaveBeenCalledWith({
        isCurrent: expect.any(Function),
        repostedUris: uris,
        viewerId,
      });
    });

    it('short-circuits without calling the application layer when no URIs are given', async () => {
      const fetchOriginalPostsSpy = vi.spyOn(PostStreamApplication, 'fetchOriginalPostsByUris');

      await StreamPostsController.fetchMissingPostsByUris({ uris: [] });

      expect(fetchOriginalPostsSpy).not.toHaveBeenCalled();
    });
  });

  describe('filterStreamPosts', () => {
    it('should delegate stream-aware filtering to PostStreamApplication', async () => {
      const postIds = ['user-1:post-1', 'user-1:post-2'];
      const filteredPostIds = ['user-1:post-1'];
      const filterSpy = vi.spyOn(PostStreamApplication, 'filterStreamPosts').mockResolvedValue(filteredPostIds);

      const result = await StreamPostsController.filterStreamPosts({ streamId, postIds });

      expect(filterSpy).toHaveBeenCalledWith({ streamId, postIds });
      expect(result).toEqual(filteredPostIds);
    });
  });

  describe('getCachedLastPostTimestamp', () => {
    it('should delegate to PostStreamApplication.getCachedLastPostTimestamp with correct params', async () => {
      const expectedTimestamp = 1000000;
      const getCachedLastPostTimestampSpy = vi
        .spyOn(PostStreamApplication, 'getCachedLastPostTimestamp')
        .mockResolvedValue(expectedTimestamp);

      const result = await StreamPostsController.getCachedLastPostTimestamp({ streamId });

      expect(getCachedLastPostTimestampSpy).toHaveBeenCalledWith({ streamId });
      expect(result).toBe(expectedTimestamp);
    });

    it('should propagate errors from application layer', async () => {
      const applicationError = new Error('Database error');
      vi.spyOn(PostStreamApplication, 'getCachedLastPostTimestamp').mockRejectedValue(applicationError);

      await expect(StreamPostsController.getCachedLastPostTimestamp({ streamId })).rejects.toThrow('Database error');
    });
  });

  describe('getStreamHead', () => {
    it('should delegate to PostStreamApplication.getStreamHead with correct params', async () => {
      const expectedStreamHead = 1000000;
      const getStreamHeadSpy = vi.spyOn(PostStreamApplication, 'getStreamHead').mockResolvedValue(expectedStreamHead);

      const result = await StreamPostsController.getStreamHead({ streamId });

      expect(getStreamHeadSpy).toHaveBeenCalledWith({ streamId });
      expect(result).toBe(expectedStreamHead);
    });

    it('should propagate errors from application layer', async () => {
      const applicationError = new Error('Database error');
      vi.spyOn(PostStreamApplication, 'getStreamHead').mockRejectedValue(applicationError);

      await expect(StreamPostsController.getStreamHead({ streamId })).rejects.toThrow('Database error');
    });
  });

  describe('mergeUnreadStreamWithPostStream', () => {
    it('should delegate to PostStreamApplication.mergeUnreadStreamWithPostStream with correct params', async () => {
      const mergeUnreadStreamWithPostStreamSpy = vi
        .spyOn(PostStreamApplication, 'mergeUnreadStreamWithPostStream')
        .mockResolvedValue();

      await StreamPostsController.mergeUnreadStreamWithPostStream({ streamId });

      expect(mergeUnreadStreamWithPostStreamSpy).toHaveBeenCalledWith({ streamId });
    });

    it('should propagate errors from application layer', async () => {
      const applicationError = new Error('Database error');
      vi.spyOn(PostStreamApplication, 'mergeUnreadStreamWithPostStream').mockRejectedValue(applicationError);

      await expect(StreamPostsController.mergeUnreadStreamWithPostStream({ streamId })).rejects.toThrow(
        'Database error',
      );
    });
  });

  describe('getLocalStream', () => {
    it('should delegate to PostStreamApplication.getLocalStream with correct params', async () => {
      const mockStream = { stream: ['post-1', 'post-2'] };
      const getLocalStreamSpy = vi.spyOn(PostStreamApplication, 'getLocalStream').mockResolvedValue(mockStream);

      const result = await StreamPostsController.getLocalStream({ streamId });

      expect(getLocalStreamSpy).toHaveBeenCalledWith({ streamId });
      expect(result).toEqual(mockStream);
    });

    it('should return null when stream does not exist', async () => {
      vi.spyOn(PostStreamApplication, 'getLocalStream').mockResolvedValue(null);

      const result = await StreamPostsController.getLocalStream({ streamId });

      expect(result).toBeNull();
    });

    it('should propagate errors from application layer', async () => {
      const applicationError = new Error('Database error');
      vi.spyOn(PostStreamApplication, 'getLocalStream').mockRejectedValue(applicationError);

      await expect(StreamPostsController.getLocalStream({ streamId })).rejects.toThrow('Database error');
    });
  });

  describe('clearUnreadStream', () => {
    it('should delegate to PostStreamApplication.clearUnreadStream with correct params', async () => {
      const mockPostIds = ['post-1', 'post-2', 'post-3'];
      const clearUnreadStreamSpy = vi.spyOn(PostStreamApplication, 'clearUnreadStream').mockResolvedValue(mockPostIds);

      const result = await StreamPostsController.clearUnreadStream({ streamId });

      expect(clearUnreadStreamSpy).toHaveBeenCalledWith({ streamId });
      expect(result).toEqual(mockPostIds);
    });

    it('should return empty array when unread stream does not exist', async () => {
      vi.spyOn(PostStreamApplication, 'clearUnreadStream').mockResolvedValue([]);

      const result = await StreamPostsController.clearUnreadStream({ streamId });

      expect(result).toEqual([]);
    });

    it('should propagate errors from application layer', async () => {
      const applicationError = new Error('Database error');
      vi.spyOn(PostStreamApplication, 'clearUnreadStream').mockRejectedValue(applicationError);

      await expect(StreamPostsController.clearUnreadStream({ streamId })).rejects.toThrow('Database error');
    });
  });

  describe('getUnreadStream', () => {
    it('should delegate to PostStreamApplication.getUnreadStream with correct params', async () => {
      const mockUnreadStream = { stream: ['post-1', 'post-2'] };
      const getUnreadStreamSpy = vi.spyOn(PostStreamApplication, 'getUnreadStream').mockResolvedValue(mockUnreadStream);

      const result = await StreamPostsController.getUnreadStream({ streamId });

      expect(getUnreadStreamSpy).toHaveBeenCalledWith({ streamId });
      expect(result).toEqual(mockUnreadStream);
    });

    it('should return null when unread stream does not exist', async () => {
      vi.spyOn(PostStreamApplication, 'getUnreadStream').mockResolvedValue(null);

      const result = await StreamPostsController.getUnreadStream({ streamId });

      expect(result).toBeNull();
    });

    it('should propagate errors from application layer', async () => {
      const applicationError = new Error('Database error');
      vi.spyOn(PostStreamApplication, 'getUnreadStream').mockRejectedValue(applicationError);

      await expect(StreamPostsController.getUnreadStream({ streamId })).rejects.toThrow('Database error');
    });
  });

  describe('getOrFetchStreamSlice with order parameter', () => {
    it('should pass order parameter to application layer', async () => {
      const nextPageIds = ['user-1:post-1', 'user-1:post-2'];
      const getOrFetchStreamSliceSpy = vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds: [],
        nextCursor: undefined,
      });

      await StreamPostsController.getOrFetchStreamSlice({
        streamId,
        streamTail: 0,
        order: StreamOrder.ASCENDING,
      });

      expect(getOrFetchStreamSliceSpy).toHaveBeenCalledWith({
        isCurrent: expect.any(Function),
        streamId,
        limit: NEXUS_POSTS_PER_PAGE,
        streamHead: 0,
        streamTail: 0,
        lastPostId: undefined,
        viewerId,
        order: StreamOrder.ASCENDING,
      });
    });

    it('should handle DESCENDING order', async () => {
      const nextPageIds = ['user-1:post-1'];
      const getOrFetchStreamSliceSpy = vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
        nextPageIds,
        cacheMissPostIds: [],
        nextCursor: undefined,
      });

      await StreamPostsController.getOrFetchStreamSlice({
        streamId,
        streamTail: 0,
        order: StreamOrder.DESCENDING,
      });

      expect(getOrFetchStreamSliceSpy).toHaveBeenCalledWith({
        isCurrent: expect.any(Function),
        streamId,
        limit: NEXUS_POSTS_PER_PAGE,
        streamHead: 0,
        streamTail: 0,
        lastPostId: undefined,
        viewerId,
        order: StreamOrder.DESCENDING,
      });
    });
  });
});
