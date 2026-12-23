import type { BuiltPost } from 'pubky-social-specs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { postStreamQueue } from '@/application/stream/posts/muting/post-stream-queue';
import { PostStreamApplication } from '@/application/stream/posts/post';
import type { Pubky } from '@/models/models.types';
import { PostDetailsModel } from '@/models/post/details/postDetails';
import { DELETED } from '@/models/post/details/postDetails.constants';
import { PostRelationshipsModel } from '@/models/post/relationships/postRelationships';
import { PostTagsModel } from '@/models/post/tags/postTags';
import {
  buildAuthorCollectionsStreamId,
  buildWotDomainStreamId,
  type PostStreamId,
  PostStreamTypes,
} from '@/models/stream/post/postStream.types';
import { PostStreamModel } from '@/models/stream/post/tables/postStream';
import { LocalPostService } from '@/services/local/post/post';
import { StreamSorting } from '@/services/nexus/nexus.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { asOpaque } from '@/test-utils/type-assertions';
import { StreamPostsController } from './posts';

/**
 * Reach feeds (Following, Friends, My network) come from Nexus without the viewer's own
 * posts. The app merges the viewer's posts held locally (any loaded post details) into each page
 * by timestamp, so a post the viewer published stays in the feed after a refresh (#2733).
 */

const VIEWER = 'viewer' as Pubky;
const OTHER = 'other';
const ownId = (n: number) => `${VIEWER}:own-${n}`;
const otherId = (n: number) => `${OTHER}:p-${n}`;

const seedDetails = async (
  id: string,
  indexedAt: number,
  overrides: Partial<{ kind: string; content: string; lock: string | null }> = {},
) => {
  await PostDetailsModel.upsert({
    id,
    content: overrides.content ?? `content ${id}`,
    kind: overrides.kind ?? 'short',
    indexed_at: indexedAt,
    uri: `pubky://${id.split(':')[0]}/pub/social/v1/posts/${id.split(':')[1]}`,
    attachments: null,
    lock: overrides.lock ?? null,
  });
};

const seedOwnRow = async (ids: string[]) => {
  await PostStreamModel.upsert(`author:${VIEWER}` as PostStreamId, ids);
};

const mockPage = (nextPageIds: string[], reachedEnd = false) =>
  vi.spyOn(PostStreamApplication, 'getOrFetchStreamSlice').mockResolvedValue({
    nextPageIds,
    cacheMissPostIds: [],
    nextCursor: 1,
    reachedEnd,
  });

describe('StreamPostsController own posts in reach feeds', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    postStreamQueue.clear();
    await PostDetailsModel.table.clear();
    await PostStreamModel.table.clear();
    await PostTagsModel.table.clear();
    vi.spyOn(useAuthStore, 'getState').mockReturnValue({ ...useAuthStore.getState(), currentUserPubky: VIEWER });
  });

  it.each([
    ['Following', PostStreamTypes.TIMELINE_FOLLOWING_ALL],
    ['Friends', PostStreamTypes.TIMELINE_FRIENDS_ALL],
    ['My network', 'timeline:wot:all'],
  ])('puts the viewer own post at its timestamp on the first page of %s', async (_name, streamId) => {
    await seedDetails(otherId(1), 300);
    await seedDetails(otherId(2), 100);
    await seedDetails(ownId(1), 200);
    await seedDetails(ownId(2), 400);
    await seedOwnRow([ownId(2), ownId(1)]);
    mockPage([otherId(1), otherId(2)]);

    const result = await StreamPostsController.getOrFetchStreamSlice({ streamId: streamId as PostStreamId });

    expect(result.nextPageIds).toEqual([ownId(2), otherId(1), ownId(1), otherId(2)]);
  });

  it('keeps an own post older than the page for the page that covers it', async () => {
    await seedDetails(otherId(1), 300);
    await seedDetails(otherId(2), 200);
    await seedDetails(ownId(1), 100);
    await seedOwnRow([ownId(1)]);
    mockPage([otherId(1), otherId(2)]);

    const first = await StreamPostsController.getOrFetchStreamSlice({
      streamId: PostStreamTypes.TIMELINE_FOLLOWING_ALL,
    });
    expect(first.nextPageIds).toEqual([otherId(1), otherId(2)]);

    await seedDetails(otherId(3), 50);
    mockPage([otherId(3)]);
    const second = await StreamPostsController.getOrFetchStreamSlice({
      streamId: PostStreamTypes.TIMELINE_FOLLOWING_ALL,
      lastPostId: otherId(2),
      visiblePostIds: [otherId(1), otherId(2)],
    });
    expect(second.nextPageIds).toEqual([ownId(1), otherId(3)]);
  });

  it('places own posts by the oldest page post, not an edited tail', async () => {
    await seedDetails(otherId(1), 300);
    await seedDetails(otherId(2), 500); // edited: kept at its stream position, re-indexed later
    await seedDetails(ownId(1), 400);
    await seedOwnRow([ownId(1)]);
    mockPage([otherId(1), otherId(2)]);

    const result = await StreamPostsController.getOrFetchStreamSlice({
      streamId: PostStreamTypes.TIMELINE_FOLLOWING_ALL,
    });

    expect(result.nextPageIds).toEqual([ownId(1), otherId(1), otherId(2)]);
  });

  it('merges own collections into a collections feed', async () => {
    await seedDetails(otherId(1), 100, { kind: 'collection' });
    await seedDetails(ownId(1), 200, { kind: 'collection' });
    await PostStreamModel.upsert(buildAuthorCollectionsStreamId(VIEWER) as PostStreamId, [ownId(1)]);
    mockPage([otherId(1)]);

    const result = await StreamPostsController.getOrFetchStreamSlice({
      streamId: 'timeline:wot:collection' as PostStreamId,
    });

    expect(result.nextPageIds).toEqual([ownId(1), otherId(1)]);
  });

  it('keeps own posts whose profile stream row was rebuilt with only its first page', async () => {
    await seedDetails(otherId(1), 100);
    await seedDetails(ownId(1), 300);
    await seedDetails(ownId(2), 200);
    await seedOwnRow([ownId(1)]); // stale profile cleared the row; own-2 still has its details
    mockPage([otherId(1)]);

    const result = await StreamPostsController.getOrFetchStreamSlice({ streamId: 'timeline:wot:all' as PostStreamId });

    expect(result.nextPageIds).toEqual([ownId(1), ownId(2), otherId(1)]);
  });

  it('merges at most a page of own posts and continues on the next load', async () => {
    for (let n = 1; n <= 25; n++) await seedDetails(ownId(n), 1000 - n);
    mockPage([], true);

    const first = await StreamPostsController.getOrFetchStreamSlice({
      streamId: PostStreamTypes.TIMELINE_FRIENDS_ALL,
      limit: 10,
    });
    expect(first.nextPageIds).toEqual(Array.from({ length: 10 }, (_, i) => ownId(i + 1)));
    expect(first.reachedEnd).toBe(false);

    const second = await StreamPostsController.getOrFetchStreamSlice({
      streamId: PostStreamTypes.TIMELINE_FRIENDS_ALL,
      limit: 10,
      visiblePostIds: first.nextPageIds,
    });
    expect(second.nextPageIds).toEqual(Array.from({ length: 10 }, (_, i) => ownId(i + 11)));
    expect(second.reachedEnd).toBe(false);

    const third = await StreamPostsController.getOrFetchStreamSlice({
      streamId: PostStreamTypes.TIMELINE_FRIENDS_ALL,
      limit: 10,
      visiblePostIds: [...first.nextPageIds, ...second.nextPageIds],
    });
    expect(third.nextPageIds).toEqual(Array.from({ length: 5 }, (_, i) => ownId(i + 21)));
    expect(third.reachedEnd).toBe(true);
  });

  it('continues past own posts tied at the page boundary without skipping or repeating any', async () => {
    const streamId = PostStreamTypes.TIMELINE_FRIENDS_ALL;
    for (const n of [1, 2, 3]) await seedDetails(ownId(n), 100);
    mockPage([], true);

    const first = await StreamPostsController.getOrFetchStreamSlice({ streamId, limit: 2 });
    const second = await StreamPostsController.getOrFetchStreamSlice({
      streamId,
      limit: 2,
      visiblePostIds: first.nextPageIds,
    });

    expect(first.nextPageIds).toHaveLength(2);
    expect(first.reachedEnd).toBe(false);
    expect(second.nextPageIds).toHaveLength(1);
    expect(second.reachedEnd).toBe(true);
    expect([...first.nextPageIds, ...second.nextPageIds].sort()).toEqual([ownId(1), ownId(2), ownId(3)]);
  });

  it.each(['account change', 'stream refresh'] as const)(
    'discards overflow from a merge interrupted by %s',
    async (reset) => {
      const streamId = PostStreamTypes.TIMELINE_FRIENDS_ALL;
      for (const n of [1, 2]) await seedDetails(ownId(n), 100 - n);
      await seedDetails(otherId(1), 50);
      mockPage([otherId(1)]);
      const started = Promise.withResolvers<void>();
      const resume = Promise.withResolvers<boolean>();
      vi.spyOn(PostStreamApplication, 'matchesStreamTags').mockImplementationOnce(() => {
        started.resolve();
        return resume.promise;
      });
      const oldPage = StreamPostsController.getOrFetchStreamSlice({ streamId, limit: 1 });
      await started.promise;

      if (reset === 'account change') {
        postStreamQueue.clear();
        vi.mocked(useAuthStore.getState).mockReturnValue({
          ...useAuthStore.getState(),
          currentUserPubky: OTHER as Pubky,
        });
      } else {
        await StreamPostsController.prepareStreamForInitialLoad({ streamId });
      }
      postStreamQueue.prepend(streamId, [otherId(2)], 42);
      resume.resolve(true);

      expect((await oldPage).nextPageIds).toEqual([]);
      expect(postStreamQueue.get(streamId)).toEqual({ posts: [otherId(2)], cursor: 42 });
    },
  );

  it('keeps capped own posts ahead of older page posts, which wait in the overflow buffer', async () => {
    for (let n = 1; n <= 11; n++) await seedDetails(ownId(n), 1000 - n);
    for (let n = 1; n <= 10; n++) await seedDetails(otherId(n), 500 - n);
    const page = Array.from({ length: 10 }, (_, i) => otherId(i + 1));
    const streamId = PostStreamTypes.TIMELINE_FRIENDS_ALL;
    mockPage(page);

    const first = await StreamPostsController.getOrFetchStreamSlice({ streamId, limit: 10 });
    expect(first.nextPageIds).toEqual(Array.from({ length: 10 }, (_, i) => ownId(i + 1)));
    expect(first.reachedEnd).toBe(false);
    expect(postStreamQueue.get(streamId)?.posts).toEqual(page);

    mockPage(page);
    const second = await StreamPostsController.getOrFetchStreamSlice({
      streamId,
      limit: 10,
      visiblePostIds: first.nextPageIds,
    });
    expect(second.nextPageIds).toEqual([ownId(11), ...page]);
  });

  it('shows own posts on an empty reach feed (the viewer follows nobody)', async () => {
    await seedDetails(ownId(1), 100);
    await seedOwnRow([ownId(1)]);
    mockPage([], true);

    const result = await StreamPostsController.getOrFetchStreamSlice({
      streamId: PostStreamTypes.TIMELINE_FRIENDS_ALL,
    });

    expect(result.nextPageIds).toEqual([ownId(1)]);
  });

  it('does not repeat an own post the page or the feed already holds', async () => {
    await seedDetails(ownId(1), 300);
    await seedDetails(otherId(1), 200);
    await seedOwnRow([ownId(1)]);
    mockPage([ownId(1), otherId(1)]);

    const result = await StreamPostsController.getOrFetchStreamSlice({
      streamId: PostStreamTypes.TIMELINE_FOLLOWING_ALL,
    });

    expect(result.nextPageIds).toEqual([ownId(1), otherId(1)]);
  });

  it('applies the feed kind, the post tags and drops deleted own posts', async () => {
    await seedDetails(otherId(1), 100);
    await seedDetails(ownId(1), 500, { kind: 'image' });
    await seedDetails(ownId(2), 400);
    await seedDetails(ownId(3), 300, { content: DELETED });
    await seedOwnRow([ownId(1), ownId(2), ownId(3)]);
    mockPage([otherId(1)]);

    const shortFeed = await StreamPostsController.getOrFetchStreamSlice({
      streamId: PostStreamTypes.TIMELINE_FOLLOWING_SHORT,
    });
    expect(shortFeed.nextPageIds).toEqual([ownId(2), otherId(1)]);

    await PostTagsModel.upsert({
      id: ownId(2),
      tags: [{ label: 'Bitcoin', taggers: [VIEWER], taggers_count: 1, relationship: true }],
    });
    mockPage([otherId(1)]);
    const tagFeed = await StreamPostsController.getOrFetchStreamSlice({
      streamId: 'timeline:following:all:bitcoin,rust' as PostStreamId,
    });
    expect(tagFeed.nextPageIds).toEqual([ownId(2), otherId(1)]);
  });

  it.each([
    ['Following', PostStreamTypes.TIMELINE_FOLLOWING_ALL],
    ['Friends', PostStreamTypes.TIMELINE_FRIENDS_ALL],
    ['My network', 'timeline:wot:all'],
  ])('leaves the viewer own replies, to a post or to an external resource, out of %s', async (_name, streamId) => {
    // Written by the app as a post is published, so the ids are the data model's.
    const viewer = 'pxnu33x7jtpx9ar1ytsi4yxbp6a5o36gwhffs8zoxmbuptici1jy' as Pubky;
    vi.spyOn(useAuthStore, 'getState').mockReturnValue({ ...useAuthStore.getState(), currentUserPubky: viewer });
    await PostRelationshipsModel.table.clear();
    const publish = async (id: string, parent: string | null) => {
      const post = asOpaque<BuiltPost>({
        id,
        editId: id,
        path: `/pub/social/v1/posts/${id}/${id}.json`,
        url: `pubky://${viewer}/pub/social/v1/posts/${id}/${id}.json`,
        object: { kind: 'note', content: `content ${id}`, parent, embed: null, attachments: [], lock: null },
        body: new Uint8Array(),
      });
      await LocalPostService.create({ compositePostId: `${viewer}:${id}`, post });
      return `${viewer}:${id}`;
    };
    await seedDetails(otherId(1), 100);
    const own = await publish('0035QZPT4QG00', null);
    await publish('0035QZPT4QH00', 'https://example.com/book');
    await publish('0035QZPT4QJ00', 'isbn:9780141036144');
    await publish('0035QZPT4QK00', `pubky://${OTHER}/pub/social/v1/posts/p-1`);
    mockPage([otherId(1)]);

    const result = await StreamPostsController.getOrFetchStreamSlice({ streamId: streamId as PostStreamId });

    expect(result.nextPageIds).toEqual([own, otherId(1)]);
  });

  it.each([
    ['All', PostStreamTypes.TIMELINE_ALL_ALL],
    ['Tagged as', buildWotDomainStreamId(StreamSorting.TIMELINE, 2, 'all', ['bitcoin'])],
    ['popularity', PostStreamTypes.POPULARITY_FOLLOWING_ALL],
  ])('leaves the %s feed as Nexus returned it', async (_name, streamId) => {
    await seedDetails(otherId(1), 100);
    await seedDetails(ownId(1), 200);
    await seedOwnRow([ownId(1)]);
    mockPage([otherId(1)]);

    const result = await StreamPostsController.getOrFetchStreamSlice({ streamId: streamId as PostStreamId });

    expect(result.nextPageIds).toEqual([otherId(1)]);
  });

  it('leaves head polls untouched', async () => {
    await seedDetails(otherId(1), 100);
    await seedDetails(ownId(1), 200);
    await seedOwnRow([ownId(1)]);
    mockPage([otherId(1)]);

    const result = await StreamPostsController.getOrFetchStreamSlice({
      streamId: PostStreamTypes.TIMELINE_FOLLOWING_ALL,
      streamHead: 150,
    });

    expect(result.nextPageIds).toEqual([otherId(1)]);
  });
});
