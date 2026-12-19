import { isOneOf, postKinds } from 'pubky-social-specs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/database/franky/franky';
import { FeedModel } from '@/models/feed/feed';
import { FEED_ROW_RESOURCES_CONTENT, type FeedModelSchema } from '@/models/feed/feed.schema';
import { toStoredPostKind } from '@/pipes/post/post.kind';

describe('FeedModel', () => {
  const createFeedSchema = (overrides: Partial<FeedModelSchema> = {}): FeedModelSchema => ({
    id: 'feed-abc123',
    name: 'Bitcoin News',
    icon: 'activity',
    tags: ['bitcoin', 'lightning'],
    domain_tags: [],
    reach: 'all',
    sort: 'recent',
    content: null,
    layout: 'columns',
    created_at: Date.now(),
    updated_at: Date.now(),
    ...overrides,
  });

  beforeEach(async () => {
    await db.initialize();
    await FeedModel.table.clear();
  });

  describe('CRUD operations', () => {
    it('should create a feed', async () => {
      const feed = createFeedSchema();

      await FeedModel.upsert(feed);

      const saved = await FeedModel.table.get(feed.id);
      expect(saved).toBeTruthy();
      expect(saved!.id).toBe(feed.id);
      expect(saved!.name).toBe(feed.name);
      expect(saved!.tags).toEqual(feed.tags);
    });

    it('should update an existing feed', async () => {
      const feed = createFeedSchema();
      await FeedModel.upsert(feed);

      const updated = { ...feed, tags: ['bitcoin', 'mining'] };
      await FeedModel.upsert(updated);

      const saved = await FeedModel.table.get(feed.id);
      expect(saved!.tags).toEqual(['bitcoin', 'mining']);
    });

    it('should delete a feed by ID', async () => {
      const feed = createFeedSchema();
      await FeedModel.upsert(feed);

      await FeedModel.deleteById(feed.id);

      const saved = await FeedModel.table.get(feed.id);
      expect(saved).toBeUndefined();
    });

    it('should find feed by ID', async () => {
      const feed = createFeedSchema();
      await FeedModel.upsert(feed);

      const found = await FeedModel.findById(feed.id);

      expect(found).toBeTruthy();
      expect(found!.id).toBe(feed.id);
    });

    it('should return null when feed not found', async () => {
      const found = await FeedModel.findById('nonexistent');

      expect(found).toBeNull();
    });
  });

  describe('findByIdOrThrow', () => {
    it('should return feed when found', async () => {
      const feed = createFeedSchema();
      await FeedModel.upsert(feed);

      const found = await FeedModel.findByIdOrThrow(feed.id);

      expect(found).toBeTruthy();
      expect(found.id).toBe(feed.id);
      expect(found.name).toBe(feed.name);
    });

    it('should throw RECORD_NOT_FOUND when feed does not exist', async () => {
      await expect(FeedModel.findByIdOrThrow('nonexistent')).rejects.toMatchObject({
        name: 'AppError',
        code: 'RECORD_NOT_FOUND',
        category: 'database',
      });
    });
  });

  describe('findAllSorted', () => {
    it('should return feeds sorted by created_at descending (most recent first)', async () => {
      const now = Date.now();
      const feed1 = createFeedSchema({ id: 'feed-1', name: 'Oldest', created_at: now - 2000 });
      const feed2 = createFeedSchema({ id: 'feed-2', name: 'Middle', created_at: now - 1000 });
      const feed3 = createFeedSchema({ id: 'feed-3', name: 'Newest', created_at: now });

      // Insert in random order
      await FeedModel.upsert(feed2);
      await FeedModel.upsert(feed1);
      await FeedModel.upsert(feed3);

      const feeds = await FeedModel.findAllSorted();

      expect(feeds).toHaveLength(3);
      expect(feeds[0].name).toBe('Newest');
      expect(feeds[1].name).toBe('Middle');
      expect(feeds[2].name).toBe('Oldest');
    });

    it('should throw QUERY_FAILED on database error', async () => {
      const spy = vi.spyOn(FeedModel.table, 'toArray').mockRejectedValueOnce(new Error('db-fail'));

      await expect(FeedModel.findAllSorted()).rejects.toMatchObject({
        name: 'AppError',
        code: 'QUERY_FAILED',
        category: 'database',
      });

      spy.mockRestore();
    });
  });

  describe('a feed of external resources in a database an older build shares', () => {
    const resources = (overrides: Partial<FeedModelSchema> = {}) =>
      createFeedSchema({
        id: 'feed-resources',
        target: 'resources',
        resource_types: ['Event'],
        resource_filters: { when: 'week' },
        ...overrides,
      });

    it('stores a content no post kind is and no created_at, which a build from before such feeds lists not', async () => {
      const posts = createFeedSchema({ id: 'feed-posts' });
      await FeedModel.upsert(resources());
      await FeedModel.bulkSave([resources({ id: 'feed-listed' }), posts]);

      // The row itself, as any build reads it from the table
      expect((await FeedModel.table.get('feed-resources'))?.content).toBe(FEED_ROW_RESOURCES_CONTENT);
      expect((await FeedModel.table.get('feed-listed'))?.content).toBe(FEED_ROW_RESOURCES_CONTENT);
      // A post feed's row is the one it always was
      expect(await FeedModel.table.get('feed-posts')).toEqual(posts);
      expect(await FeedModel.table.get('feed-posts')).not.toHaveProperty('target');
    });

    it("marks it with a content no post kind is, which an older build's normalizer refuses", () => {
      expect(isOneOf(postKinds, FEED_ROW_RESOURCES_CONTENT)).toBe(false);
      expect(toStoredPostKind(FEED_ROW_RESOURCES_CONTENT)).toBeNull();
    });

    it('keeps it out of the created_at index, the only list an older build offers Edit and Delete from', async () => {
      // That build's feed strip lists `orderBy('created_at').reverse()` (its `findAllSorted`), and its
      // form turns a Visual feed's unknown content into All on mount: a rename there would store a post
      // feed under another id and delete this feed's file, so it must never list the row
      const posts = createFeedSchema({ id: 'feed-posts', created_at: 1000 });
      const feed = resources({ created_at: 2000 });
      await FeedModel.bulkSave([posts]);
      await FeedModel.upsert(feed);
      await FeedModel.bulkSave([resources({ id: 'feed-listed', created_at: 3000 })]);

      expect(await FeedModel.table.orderBy('created_at').reverse().toArray()).toEqual([posts]);
      expect(await FeedModel.table.get(feed.id)).not.toHaveProperty('created_at');
      expect((await FeedModel.table.get(feed.id))?.resource_created_at).toBe(2000);
      // This build lists every feed, newest first, each as the feed it is
      expect((await FeedModel.findAllSorted()).map(({ id, created_at }) => ({ id, created_at }))).toEqual([
        { id: 'feed-listed', created_at: 3000 },
        { id: feed.id, created_at: 2000 },
        { id: posts.id, created_at: 1000 },
      ]);
    });

    it('lists feeds created at the same time by id, descending, as the reversed index did', async () => {
      await FeedModel.bulkSave([
        createFeedSchema({ id: 'feed-a', created_at: 1000 }),
        resources({ id: 'feed-b', created_at: 1000 }),
        createFeedSchema({ id: 'feed-c', created_at: 1000 }),
      ]);

      expect((await FeedModel.findAllSorted()).map((feed) => feed.id)).toEqual(['feed-c', 'feed-b', 'feed-a']);
    });

    it('reads it back as the feed it is: no post kind, its types and filters as saved', async () => {
      const feed = resources();
      await FeedModel.upsert(feed);

      expect({ ...(await FeedModel.findById(feed.id)) }).toStrictEqual(feed);
      expect({ ...(await FeedModel.findByIdOrThrow(feed.id)) }).toStrictEqual(feed);
      expect(await FeedModel.findAllSorted()).toStrictEqual([feed]);
    });

    it('reads a row written before the marker, with no content, the same', async () => {
      const feed = resources();
      await FeedModel.table.put(feed);

      expect({ ...(await FeedModel.findById(feed.id)) }).toEqual(feed);
      expect(await FeedModel.findAllSorted()).toEqual([feed]);
    });
  });

  describe('schema fields', () => {
    it('should store all feed configuration fields', async () => {
      const feed = createFeedSchema({
        id: 'feed-complete',
        name: 'Complete Feed',
        tags: ['tag1', 'tag2', 'tag3'],
        domain_tags: ['bitcoiner', '🔥'],
        reach: 'following',
        sort: 'popularity',
        content: 'image',
        layout: 'visual',
      });

      await FeedModel.upsert(feed);
      const saved = await FeedModel.table.get(feed.id);

      expect(saved!.name).toBe('Complete Feed');
      expect(saved!.icon).toBe('activity');
      expect(saved!.tags).toEqual(['tag1', 'tag2', 'tag3']);
      expect(saved!.domain_tags).toEqual(['bitcoiner', '🔥']);
      expect(saved!.reach).toBe('following');
      expect(saved!.sort).toBe('popularity');
      expect(saved!.content).toBe('image');
      expect(saved!.layout).toBe('visual');
    });

    it('should handle null content (All content types)', async () => {
      const feed = createFeedSchema({ content: null });

      await FeedModel.upsert(feed);
      const saved = await FeedModel.table.get(feed.id);

      expect(saved!.content).toBeNull();
    });

    it('should support legacy feeds without an icon', async () => {
      const feed = createFeedSchema({ icon: undefined });

      await FeedModel.upsert(feed);
      const saved = await FeedModel.table.get(feed.id);

      expect(saved!.icon).toBeUndefined();
    });

    it('should store timestamps correctly', async () => {
      const now = Date.now();
      const feed = createFeedSchema({
        created_at: now - 1000,
        updated_at: now,
      });

      await FeedModel.upsert(feed);
      const saved = await FeedModel.table.get(feed.id);

      expect(saved!.created_at).toBe(now - 1000);
      expect(saved!.updated_at).toBe(now);
    });
  });
});
