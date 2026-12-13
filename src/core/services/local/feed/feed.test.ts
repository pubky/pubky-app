import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/database/franky/franky';
import { AppError } from '@/libs/error/error';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { FeedModel } from '@/models/feed/feed';
import { FEED_ROW_RESOURCES_CONTENT, type FeedModelSchema } from '@/models/feed/feed.schema';
import { LocalFeedService } from '@/services/local/feed/feed';

describe('LocalFeedService', () => {
  const createFeedSchema = (overrides: Partial<FeedModelSchema> = {}): FeedModelSchema => ({
    id: 'feed-default',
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

  describe('persist', () => {
    it('should create a new feed', async () => {
      const feed = createFeedSchema({ id: 'feed-new' });

      const { persisted: persistedFeed, prior } = await LocalFeedService.createOrUpdate(feed);

      expect(persistedFeed).toBeTruthy();
      expect(persistedFeed.id).toBe('feed-new');
      expect(persistedFeed.name).toBe(feed.name);
      expect(prior).toBeNull();

      const saved = await FeedModel.table.get(persistedFeed.id);
      expect(saved).toBeTruthy();
      expect(saved!.id).toBe(persistedFeed.id);
    });

    it('should update an existing feed', async () => {
      const feed = createFeedSchema({ id: 'feed-update' });
      const { persisted: createdFeed } = await LocalFeedService.createOrUpdate(feed);

      const updated = { ...createdFeed, name: 'Updated Name', tags: ['newTag'] };
      const { persisted: updatedFeed, prior } = await LocalFeedService.createOrUpdate(updated);

      expect(updatedFeed.id).toBe('feed-update');
      expect(updatedFeed.name).toBe('Updated Name');
      expect(updatedFeed.tags).toEqual(['newTag']);
      expect(prior).toEqual(createdFeed);
    });

    it('should preserve created_at on update', async () => {
      const originalCreatedAt = Date.now() - 10000;
      const feed = createFeedSchema({ id: 'feed-timestamps', created_at: originalCreatedAt });
      const { persisted: createdFeed } = await LocalFeedService.createOrUpdate(feed);

      const updated = { ...createdFeed, name: 'Updated', updated_at: Date.now() };
      const { persisted: updatedFeed } = await LocalFeedService.createOrUpdate(updated);

      expect(updatedFeed.created_at).toBe(originalCreatedAt);
      expect(updatedFeed.updated_at).toBeGreaterThan(originalCreatedAt);
    });

    it('should handle multiple feeds with unique IDs', async () => {
      const feed1 = createFeedSchema({ id: 'feed-1', name: 'Feed 1' });
      const feed2 = createFeedSchema({ id: 'feed-2', name: 'Feed 2' });
      const feed3 = createFeedSchema({ id: 'feed-3', name: 'Feed 3' });

      const { persisted: persisted1 } = await LocalFeedService.createOrUpdate(feed1);
      const { persisted: persisted2 } = await LocalFeedService.createOrUpdate(feed2);
      const { persisted: persisted3 } = await LocalFeedService.createOrUpdate(feed3);

      expect(persisted1.id).toBe('feed-1');
      expect(persisted2.id).toBe('feed-2');
      expect(persisted3.id).toBe('feed-3');
    });
  });

  describe('delete', () => {
    it('should delete a feed by ID', async () => {
      const feed = createFeedSchema({ id: 'feed-delete' });
      await LocalFeedService.createOrUpdate(feed);

      await LocalFeedService.delete({ feedId: 'feed-delete' });

      const saved = await FeedModel.table.get('feed-delete');
      expect(saved).toBeUndefined();
    });

    it('should not throw when deleting non-existent feed', async () => {
      await expect(LocalFeedService.delete({ feedId: 'nonexistent' })).resolves.not.toThrow();
    });
  });

  describe('rollback', () => {
    it('restores the prior row while it still carries the failed write', async () => {
      const prior = createFeedSchema({ id: 'feed-rollback', name: 'Original', updated_at: 1000 });
      await LocalFeedService.createOrUpdate(prior);
      await LocalFeedService.createOrUpdate({ ...prior, name: 'Renamed', updated_at: 2000 });

      const changed = await LocalFeedService.rollback({
        feedId: 'feed-rollback',
        expectedUpdatedAt: 2000,
        priorFeed: prior,
      });

      expect(changed).toBe(true);
      const saved = await FeedModel.table.get('feed-rollback');
      expect(saved!.name).toBe('Original');
      expect(saved!.updated_at).toBe(1000);
    });

    it('deletes the row when the failed write created it', async () => {
      await LocalFeedService.createOrUpdate(createFeedSchema({ id: 'feed-created', updated_at: 2000 }));

      const changed = await LocalFeedService.rollback({
        feedId: 'feed-created',
        expectedUpdatedAt: 2000,
        priorFeed: null,
      });

      expect(changed).toBe(true);
      expect(await FeedModel.table.get('feed-created')).toBeUndefined();
    });

    it('leaves a newer write to the same row alone', async () => {
      const prior = createFeedSchema({ id: 'feed-newer', name: 'Original', updated_at: 1000 });
      await LocalFeedService.createOrUpdate(prior);
      await LocalFeedService.createOrUpdate({ ...prior, name: 'Renamed', updated_at: 2000 });
      await LocalFeedService.createOrUpdate({ ...prior, name: 'Renamed again', updated_at: 3000 });

      const changed = await LocalFeedService.rollback({
        feedId: 'feed-newer',
        expectedUpdatedAt: 2000,
        priorFeed: prior,
      });

      expect(changed).toBe(false);
      const saved = await FeedModel.table.get('feed-newer');
      expect(saved!.name).toBe('Renamed again');
      expect(saved!.updated_at).toBe(3000);
    });

    it('does nothing when the row is already gone', async () => {
      const changed = await LocalFeedService.rollback({
        feedId: 'feed-missing',
        expectedUpdatedAt: 2000,
        priorFeed: createFeedSchema({ id: 'feed-missing' }),
      });

      expect(changed).toBe(false);
      expect(await FeedModel.table.get('feed-missing')).toBeUndefined();
    });
  });

  describe('read', () => {
    it('should find feed by ID', async () => {
      const feed = createFeedSchema({ id: 'feed-read' });
      await LocalFeedService.createOrUpdate(feed);

      const found = await LocalFeedService.read({ feedId: 'feed-read' });

      expect(found).toBeTruthy();
      expect(found!.id).toBe('feed-read');
      expect(found!.name).toBe(feed.name);
    });

    it('normalizes legacy rows without domain_tags to an empty list', async () => {
      const { domain_tags: _domainTags, ...legacyFeed } = createFeedSchema({ id: 'legacy-feed' });
      await FeedModel.table.put(legacyFeed as FeedModelSchema);

      const found = await LocalFeedService.read({ feedId: 'legacy-feed' });

      expect(found!.domain_tags).toEqual([]);
    });

    it('returns null when the feed does not exist (stale-id lookups stay non-throwing)', async () => {
      const missing = await LocalFeedService.read({ feedId: 'nonexistent' });

      expect(missing).toBeNull();
    });
  });

  describe('findAll', () => {
    it('should return all feeds sorted by created_at', async () => {
      const now = Date.now();
      const feed1 = createFeedSchema({ id: 'feed-oldest', name: 'Oldest', created_at: now - 2000 });
      const feed2 = createFeedSchema({ id: 'feed-middle', name: 'Middle', created_at: now - 1000 });
      const feed3 = createFeedSchema({ id: 'feed-newest', name: 'Newest', created_at: now });

      await LocalFeedService.createOrUpdate(feed2);
      await LocalFeedService.createOrUpdate(feed1);
      await LocalFeedService.createOrUpdate(feed3);

      const feeds = await LocalFeedService.readAll();

      expect(feeds).toHaveLength(3);
      expect(feeds[0].name).toBe('Newest');
      expect(feeds[1].name).toBe('Middle');
      expect(feeds[2].name).toBe('Oldest');
    });

    it('should return empty array when no feeds exist', async () => {
      const feeds = await LocalFeedService.readAll();

      expect(feeds).toEqual([]);
    });

    it('normalizes legacy rows when reading the full list', async () => {
      const { domain_tags: _domainTags, ...legacyFeed } = createFeedSchema({ id: 'legacy-feed' });
      await FeedModel.table.put(legacyFeed as FeedModelSchema);

      const feeds = await LocalFeedService.readAll();

      expect(feeds[0].domain_tags).toEqual([]);
    });
  });

  describe('a feed of external resources', () => {
    const resources = (overrides: Partial<FeedModelSchema> = {}) =>
      createFeedSchema({ id: 'feed-resources', target: 'resources', resource_types: ['Event'], ...overrides });
    const storedContent = async (id: string) => (await FeedModel.table.get(id))?.content;

    it('is stored marked for older builds by every write, and read back with no post kind', async () => {
      const feed = resources();

      const { persisted } = await LocalFeedService.createOrUpdate(feed);
      expect(await storedContent(feed.id)).toBe(FEED_ROW_RESOURCES_CONTENT);
      expect(persisted).toEqual(feed);
      expect(await LocalFeedService.read({ feedId: feed.id })).toEqual(feed);
      expect(await LocalFeedService.readAll()).toEqual([feed]);

      // A failed sync puts the prior row back, marked too
      const edited = { ...feed, name: 'Edited', updated_at: feed.updated_at + 1 };
      await LocalFeedService.createOrUpdate(edited);
      await LocalFeedService.rollback({ feedId: feed.id, expectedUpdatedAt: edited.updated_at, priorFeed: feed });
      expect(await storedContent(feed.id)).toBe(FEED_ROW_RESOURCES_CONTENT);
      expect(await LocalFeedService.read({ feedId: feed.id })).toEqual(feed);
    });

    it('is stored marked by the listing’s reconcile, which returns the removed one as the feed it was', async () => {
      const gone = resources({ id: 'feed-gone' });
      await LocalFeedService.createOrUpdate(gone);
      const listed = resources({ id: 'feed-listed' });

      const result = await LocalFeedService.reconcile({ feeds: [listed], keepIds: new Set(['feed-listed']) });

      expect(await storedContent('feed-listed')).toBe(FEED_ROW_RESOURCES_CONTENT);
      expect(result).toEqual({ applied: true, persisted: [listed], removed: [gone] });
      expect(result.removed[0].content).toBeNull();
    });
  });

  describe('transaction safety', () => {
    it('should handle multiple concurrent persists', async () => {
      const feeds = Array.from({ length: 5 }, (_, i) =>
        createFeedSchema({ id: `feed-concurrent-${i}`, name: `Feed ${i}` }),
      );

      const persistedFeeds = await Promise.all(feeds.map((feed) => LocalFeedService.createOrUpdate(feed)));

      const ids = persistedFeeds.map(({ persisted }) => persisted.id);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(5);

      const saved = await LocalFeedService.readAll();
      expect(saved).toHaveLength(5);
    });
  });
});

describe('LocalFeedService.reconcile', () => {
  const createFeedSchema = (id: string, overrides: Partial<FeedModelSchema> = {}): FeedModelSchema => ({
    id,
    name: id,
    icon: 'activity',
    tags: ['bitcoin'],
    domain_tags: [],
    reach: 'all',
    sort: 'recent',
    content: null,
    layout: 'columns',
    created_at: 1,
    updated_at: 1,
    ...overrides,
  });

  beforeEach(async () => {
    await db.initialize();
    await FeedModel.table.clear();
  });

  it('upserts the listed feeds, deletes every row outside the kept ids and returns both', async () => {
    await FeedModel.bulkSave([createFeedSchema('keep-1'), createFeedSchema('drop-1'), createFeedSchema('keep-2')]);
    const renamed = createFeedSchema('keep-1', { name: 'Renamed' });
    const added = createFeedSchema('new-1');

    const result = await LocalFeedService.reconcile({
      feeds: [renamed, added],
      keepIds: new Set(['keep-1', 'keep-2', 'new-1', 'never-stored']),
    });

    expect(result).toEqual({ applied: true, persisted: [renamed, added], removed: [createFeedSchema('drop-1')] });
    expect((await FeedModel.table.toArray()).map((feed) => feed.id).sort()).toEqual(['keep-1', 'keep-2', 'new-1']);
    expect((await FeedModel.table.get('keep-1'))!.name).toBe('Renamed');
  });

  it('removes nothing when every row is kept, and everything for an empty listing', async () => {
    await FeedModel.bulkSave([createFeedSchema('a'), createFeedSchema('b')]);

    await expect(LocalFeedService.reconcile({ feeds: [], keepIds: new Set(['a', 'b']) })).resolves.toEqual({
      applied: true,
      persisted: [],
      removed: [],
    });
    expect(await FeedModel.table.count()).toBe(2);

    const { removed } = await LocalFeedService.reconcile({ feeds: [], keepIds: new Set() });
    expect(removed.map((feed) => feed.id).sort()).toEqual(['a', 'b']);
    expect(await FeedModel.table.count()).toBe(0);
  });

  it('writes nothing once the account is no longer current', async () => {
    await FeedModel.bulkSave([createFeedSchema('next-account')]);

    const result = await LocalFeedService.reconcile({
      feeds: [createFeedSchema('previous-account')],
      keepIds: new Set(['previous-account']),
      isCurrent: () => false,
    });

    expect(result).toEqual({ applied: false, persisted: [], removed: [] });
    expect((await FeedModel.table.toArray()).map((feed) => feed.id)).toEqual(['next-account']);
  });

  it('reports a failed transaction as a database AppError', async () => {
    vi.spyOn(FeedModel.table, 'toArray').mockRejectedValue(new Error('IndexedDB unavailable'));

    const thrown = await LocalFeedService.reconcile({ feeds: [], keepIds: new Set() }).catch((e: unknown) => e);

    expect(thrown).toBeInstanceOf(AppError);
    expect(thrown).toMatchObject({ code: DatabaseErrorCode.TRANSACTION_FAILED, operation: 'reconcile' });
    expect((thrown as AppError).cause).toBeInstanceOf(Error);
  });
});
