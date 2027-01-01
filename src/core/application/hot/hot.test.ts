import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserStreamApplication } from '@/application/stream/users/users';
import { NetworkErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { Logger } from '@/libs/logger/logger';
import type { HotTagsModel } from '@/models/hot/hot';
import type { Pubky } from '@/models/models.types';
import { LocalHotService } from '@/services/local/hot/hot';
import { NexusHotService } from '@/services/nexus/hot/hot';
import { type NexusHotTag, UserStreamReach, UserStreamTimeframe } from '@/services/nexus/nexus.types';
import type { TTagHotParams } from '@/services/nexus/tag/tag.types';
import { PUBKY_52_STAGING_FIXTURE } from '@/test-utils/pubky';
import { HotApplication } from './hot';

describe('HotApplication', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Mock user fetching to prevent actual network calls
    vi.spyOn(UserStreamApplication, 'getOrFetchUsers').mockResolvedValue(undefined);
  });

  describe('getOrFetch', () => {
    const tags: NexusHotTag[] = [
      { label: 'music', taggers_id: [PUBKY_52_STAGING_FIXTURE], taggers_count: 1, tagged_count: 2 },
      { label: 'books', taggers_id: [], taggers_count: 0, tagged_count: 1 },
    ];

    it('uses Nexus when the cache read fails and returns limited results even if the cache write fails', async () => {
      vi.spyOn(LocalHotService, 'findById').mockRejectedValueOnce(new Error('read failed'));
      const fetch = vi.spyOn(NexusHotService, 'fetch').mockResolvedValueOnce(tags);
      const write = vi.spyOn(LocalHotService, 'upsert').mockRejectedValueOnce(new Error('write failed'));

      await expect(HotApplication.getOrFetch({ limit: 1, timeframe: UserStreamTimeframe.TODAY })).resolves.toEqual([
        tags[0],
      ]);
      expect(fetch).toHaveBeenCalledExactlyOnceWith({ timeframe: UserStreamTimeframe.TODAY });
      expect(write).toHaveBeenCalledExactlyOnceWith('today:all', tags);
    });

    it('returns usable tags without caching an incomplete set when tagger profiles cannot be loaded', async () => {
      vi.spyOn(LocalHotService, 'findById').mockResolvedValueOnce(null);
      vi.spyOn(NexusHotService, 'fetch').mockResolvedValueOnce(tags);
      vi.mocked(UserStreamApplication.getOrFetchUsers).mockRejectedValueOnce(new Error('tagger cache unavailable'));
      const write = vi.spyOn(LocalHotService, 'upsert');

      await expect(HotApplication.getOrFetch({})).resolves.toEqual(tags);
      expect(write).not.toHaveBeenCalled();
    });

    it('discards the response if the viewer changes while the cache write is pending', async () => {
      let current = true;
      vi.spyOn(LocalHotService, 'findById').mockResolvedValueOnce(null);
      vi.spyOn(NexusHotService, 'fetch').mockResolvedValueOnce(tags);
      vi.spyOn(LocalHotService, 'upsert').mockImplementationOnce(async () => {
        current = false;
        throw new Error('database closed at logout');
      });

      await expect(HotApplication.getOrFetch({}, () => current)).resolves.toEqual([]);
    });

    it('should fetch hot tags and return them', async () => {
      const mockHotTags = [
        {
          label: 'bitcoin',
          tagged_count: 100,
          taggers_count: 2,
          taggers_id: ['user1', 'user2'],
        },
        {
          label: 'pubky',
          tagged_count: 50,
          taggers_count: 1,
          taggers_id: ['user3'],
        },
      ] as NexusHotTag[];

      const params: TTagHotParams = {
        timeframe: UserStreamTimeframe.TODAY,
        limit: 10,
      };

      // Mock cache miss
      vi.spyOn(LocalHotService, 'findById').mockResolvedValue(null);
      vi.spyOn(LocalHotService, 'upsert').mockResolvedValue(undefined);
      const fetchSpy = vi.spyOn(NexusHotService, 'fetch').mockResolvedValue(mockHotTags);

      const result = await HotApplication.getOrFetch(params);

      expect(result).toEqual(mockHotTags);
      // On cache miss, limit is stripped from fetch params to cache the full set
      expect(fetchSpy).toHaveBeenCalledWith({ timeframe: UserStreamTimeframe.TODAY });
      expect(fetchSpy).toHaveBeenCalledOnce();
    });

    it('should pass pagination params to service', async () => {
      const mockHotTags = [
        {
          label: 'music',
          tagged_count: 75,
          taggers_count: 1,
          taggers_id: ['user4'],
        },
      ] as NexusHotTag[];

      const params: TTagHotParams = {
        reach: UserStreamReach.FRIENDS,
        timeframe: UserStreamTimeframe.THIS_MONTH,
        skip: 10,
        limit: 20,
      };

      // When skip > 0, bypasses cache
      const fetchSpy = vi.spyOn(NexusHotService, 'fetch').mockResolvedValue(mockHotTags);

      const result = await HotApplication.getOrFetch(params);

      expect(result).toEqual(mockHotTags);
      expect(fetchSpy).toHaveBeenCalledWith(params);
    });

    it('should return empty array when service fails', async () => {
      const params: TTagHotParams = {
        reach: UserStreamReach.FOLLOWING,
        timeframe: UserStreamTimeframe.TODAY,
      };

      vi.spyOn(LocalHotService, 'findById').mockResolvedValue(null);
      vi.spyOn(NexusHotService, 'fetch').mockRejectedValue(new Error('service-fail'));

      const result = await HotApplication.getOrFetch(params);

      expect(result).toEqual([]);
    });

    it('should return empty array when service returns empty array', async () => {
      const params: TTagHotParams = {
        timeframe: UserStreamTimeframe.TODAY,
      };

      vi.spyOn(NexusHotService, 'fetch').mockResolvedValue([]);

      const result = await HotApplication.getOrFetch(params);

      expect(result).toEqual([]);
    });

    it('should handle AppError and return empty array', async () => {
      const params: TTagHotParams = {
        timeframe: UserStreamTimeframe.TODAY,
      };

      const appError = Err.network(NetworkErrorCode.CONNECTION_FAILED, 'Network error', {
        service: ErrorService.Nexus,
        operation: 'fetch',
        context: { statusCode: 500 },
      });
      vi.spyOn(NexusHotService, 'fetch').mockRejectedValue(appError);

      const result = await HotApplication.getOrFetch(params);

      expect(result).toEqual([]);
    });

    it('should log error when service fails', async () => {
      const params: TTagHotParams = {
        timeframe: UserStreamTimeframe.TODAY,
      };

      const error = new Error('service-fail');
      const loggerSpy = vi.spyOn(Logger, 'error');
      vi.spyOn(NexusHotService, 'fetch').mockRejectedValue(error);

      await HotApplication.getOrFetch(params);

      expect(loggerSpy).toHaveBeenCalledWith('Error in HotApplication.getOrFetch:', error);
    });

    it('should forward viewerId to the tagger fetch but not to the hot-tags endpoint (#1803)', async () => {
      const viewerId = 'viewer-123' as Pubky;
      const mockHotTags = [
        { label: 'bitcoin', tagged_count: 100, taggers_count: 2, taggers_id: ['user1', 'user2'] },
      ] as NexusHotTag[];
      const params: TTagHotParams = { timeframe: UserStreamTimeframe.TODAY };

      vi.spyOn(LocalHotService, 'findById').mockResolvedValue(null);
      vi.spyOn(LocalHotService, 'upsert').mockResolvedValue(undefined);
      const fetchSpy = vi.spyOn(NexusHotService, 'fetch').mockResolvedValue(mockHotTags);
      const fetchUsersSpy = vi.spyOn(UserStreamApplication, 'getOrFetchUsers').mockResolvedValue(undefined);

      await HotApplication.getOrFetch({ ...params, viewerId });

      expect(fetchSpy).toHaveBeenCalledWith(params);
      expect(fetchUsersSpy).toHaveBeenCalledWith({ userIds: ['user1', 'user2'], viewerId, isCurrent: undefined });
    });

    it('should handle user_id parameter', async () => {
      const mockHotTags = [
        {
          label: 'personalised',
          tagged_count: 10,
          taggers_count: 1,
          taggers_id: ['user1'],
        },
      ] as NexusHotTag[];

      const params: TTagHotParams = {
        timeframe: UserStreamTimeframe.TODAY,
        user_id: 'user-123',
      };

      const fetchSpy = vi.spyOn(NexusHotService, 'fetch').mockResolvedValue(mockHotTags);

      const result = await HotApplication.getOrFetch(params);

      expect(result).toEqual(mockHotTags);
      expect(fetchSpy).toHaveBeenCalledWith(params);
    });

    it('should handle taggers_limit parameter', async () => {
      const mockHotTags = [
        {
          label: 'limited',
          tagged_count: 50,
          taggers_count: 5,
          taggers_id: ['user1', 'user2'],
        },
      ] as NexusHotTag[];

      const params: TTagHotParams = {
        timeframe: UserStreamTimeframe.TODAY,
        taggers_limit: 2,
      };

      const fetchSpy = vi.spyOn(NexusHotService, 'fetch').mockResolvedValue(mockHotTags);

      const result = await HotApplication.getOrFetch(params);

      expect(result).toEqual(mockHotTags);
      expect(fetchSpy).toHaveBeenCalledWith(params);
    });

    it('should handle limit: 0', async () => {
      const mockHotTags = [] as NexusHotTag[];

      const params: TTagHotParams = {
        timeframe: UserStreamTimeframe.TODAY,
        limit: 0,
      };

      // Mock cache miss
      vi.spyOn(LocalHotService, 'findById').mockResolvedValue(null);
      const fetchSpy = vi.spyOn(NexusHotService, 'fetch').mockResolvedValue(mockHotTags);

      const result = await HotApplication.getOrFetch(params);

      expect(result).toEqual(mockHotTags);
      // limit is stripped from fetch params on cache miss
      expect(fetchSpy).toHaveBeenCalledWith({ timeframe: UserStreamTimeframe.TODAY });
    });

    it('should handle skip: 0', async () => {
      const mockHotTags = [] as NexusHotTag[];

      const params: TTagHotParams = {
        timeframe: UserStreamTimeframe.TODAY,
        skip: 0,
      };

      const fetchSpy = vi.spyOn(NexusHotService, 'fetch').mockResolvedValue(mockHotTags);

      const result = await HotApplication.getOrFetch(params);

      expect(result).toEqual(mockHotTags);
      expect(fetchSpy).toHaveBeenCalledWith(params);
    });

    it('should handle large limit values', async () => {
      const mockHotTags = [] as NexusHotTag[];

      const params: TTagHotParams = {
        timeframe: UserStreamTimeframe.TODAY,
        limit: 9999,
      };

      // Mock cache miss
      vi.spyOn(LocalHotService, 'findById').mockResolvedValue(null);
      const fetchSpy = vi.spyOn(NexusHotService, 'fetch').mockResolvedValue(mockHotTags);

      const result = await HotApplication.getOrFetch(params);

      expect(result).toEqual(mockHotTags);
      // limit is stripped from fetch params on cache miss
      expect(fetchSpy).toHaveBeenCalledWith({ timeframe: UserStreamTimeframe.TODAY });
    });

    it('should handle all optional parameters together', async () => {
      const mockHotTags = [
        {
          label: 'comprehensive',
          tagged_count: 200,
          taggers_count: 10,
          taggers_id: ['user1', 'user2', 'user3'],
        },
      ] as NexusHotTag[];

      const params: TTagHotParams = {
        reach: UserStreamReach.FRIENDS,
        timeframe: UserStreamTimeframe.THIS_MONTH,
        skip: 5,
        limit: 25,
        user_id: 'user-456',
        taggers_limit: 3,
      };

      const fetchSpy = vi.spyOn(NexusHotService, 'fetch').mockResolvedValue(mockHotTags);

      const result = await HotApplication.getOrFetch(params);

      expect(result).toEqual(mockHotTags);
      expect(fetchSpy).toHaveBeenCalledWith(params);
    });

    it('should handle different reach values', async () => {
      const mockHotTags = [] as NexusHotTag[];

      vi.spyOn(LocalHotService, 'findById').mockResolvedValue(null);
      vi.spyOn(LocalHotService, 'upsert').mockResolvedValue(undefined);
      const fetchSpy = vi.spyOn(NexusHotService, 'fetch').mockResolvedValue(mockHotTags);

      await HotApplication.getOrFetch({
        reach: UserStreamReach.FOLLOWING,
        timeframe: UserStreamTimeframe.TODAY,
      });
      await HotApplication.getOrFetch({
        reach: UserStreamReach.FRIENDS,
        timeframe: UserStreamTimeframe.TODAY,
      });
      await HotApplication.getOrFetch({ timeframe: UserStreamTimeframe.TODAY });

      expect(fetchSpy).toHaveBeenCalledTimes(3);
    });

    it('should handle different timeframe values', async () => {
      const mockHotTags = [] as NexusHotTag[];

      vi.spyOn(LocalHotService, 'findById').mockResolvedValue(null);
      vi.spyOn(LocalHotService, 'upsert').mockResolvedValue(undefined);
      const fetchSpy = vi.spyOn(NexusHotService, 'fetch').mockResolvedValue(mockHotTags);

      await HotApplication.getOrFetch({ timeframe: UserStreamTimeframe.TODAY });
      await HotApplication.getOrFetch({ timeframe: UserStreamTimeframe.THIS_WEEK });
      await HotApplication.getOrFetch({ timeframe: UserStreamTimeframe.THIS_MONTH });
      await HotApplication.getOrFetch({ timeframe: UserStreamTimeframe.ALL_TIME });

      expect(fetchSpy).toHaveBeenCalledTimes(4);
    });

    it('should strip limit from Nexus fetch on cache miss and apply it on return', async () => {
      const mockHotTags = [
        { label: 'tag1', tagged_count: 100, taggers_count: 1, taggers_id: ['u1'] },
        { label: 'tag2', tagged_count: 90, taggers_count: 1, taggers_id: ['u2'] },
        { label: 'tag3', tagged_count: 80, taggers_count: 1, taggers_id: ['u3'] },
        { label: 'tag4', tagged_count: 70, taggers_count: 1, taggers_id: ['u4'] },
        { label: 'tag5', tagged_count: 60, taggers_count: 1, taggers_id: ['u5'] },
      ] as NexusHotTag[];

      vi.spyOn(LocalHotService, 'findById').mockResolvedValue(null);
      const upsertSpy = vi.spyOn(LocalHotService, 'upsert').mockResolvedValue(undefined);
      const fetchSpy = vi.spyOn(NexusHotService, 'fetch').mockResolvedValue(mockHotTags);

      const result = await HotApplication.getOrFetch({
        timeframe: UserStreamTimeframe.TODAY,
        limit: 3,
      });

      // Nexus should be called without limit to get the full tag set
      expect(fetchSpy).toHaveBeenCalledWith({ timeframe: UserStreamTimeframe.TODAY });

      // Cache should store the full set (all 5 tags)
      expect(upsertSpy).toHaveBeenCalledWith(expect.any(String), mockHotTags);

      // Return value should be sliced to the caller's limit
      expect(result).toHaveLength(3);
      expect(result).toEqual(mockHotTags.slice(0, 3));
    });

    it('should cache full tag set so different consumers with different limits get correct data', async () => {
      const allTags = [
        { label: 'tag1', tagged_count: 100, taggers_count: 1, taggers_id: ['u1'] },
        { label: 'tag2', tagged_count: 90, taggers_count: 1, taggers_id: ['u2'] },
        { label: 'tag3', tagged_count: 80, taggers_count: 1, taggers_id: ['u3'] },
        { label: 'tag4', tagged_count: 70, taggers_count: 1, taggers_id: ['u4'] },
        { label: 'tag5', tagged_count: 60, taggers_count: 1, taggers_id: ['u5'] },
        { label: 'tag6', tagged_count: 50, taggers_count: 1, taggers_id: ['u6'] },
        { label: 'tag7', tagged_count: 40, taggers_count: 1, taggers_id: ['u7'] },
        { label: 'tag8', tagged_count: 30, taggers_count: 1, taggers_id: ['u8'] },
        { label: 'tag9', tagged_count: 20, taggers_count: 1, taggers_id: ['u9'] },
        { label: 'tag10', tagged_count: 10, taggers_count: 1, taggers_id: ['u10'] },
      ] as NexusHotTag[];

      // First call: consumer with small limit (e.g., sidebar with limit=5)
      vi.spyOn(LocalHotService, 'findById').mockResolvedValueOnce(null);
      vi.spyOn(LocalHotService, 'upsert').mockResolvedValue(undefined);
      vi.spyOn(NexusHotService, 'fetch').mockResolvedValue(allTags);

      const smallLimitResult = await HotApplication.getOrFetch({
        timeframe: UserStreamTimeframe.TODAY,
        limit: 5,
      });
      expect(smallLimitResult).toHaveLength(5);

      // Second call: consumer with large limit (e.g., HotTagsOverview with limit=50)
      // Cache now has the full set of 10 tags (not just 5)
      vi.spyOn(LocalHotService, 'findById').mockResolvedValueOnce({
        id: 'today:all',
        tags: allTags,
      } as HotTagsModel);

      const largeLimitResult = await HotApplication.getOrFetch({
        timeframe: UserStreamTimeframe.TODAY,
        limit: 50,
      });

      // Should get all 10 tags from cache (not just 5 from the first consumer's limit)
      expect(largeLimitResult).toHaveLength(10);
      expect(largeLimitResult).toEqual(allTags);
    });

    it('should return all tags from cache when no limit is specified', async () => {
      const allTags = [
        { label: 'tag1', tagged_count: 100, taggers_count: 1, taggers_id: ['u1'] },
        { label: 'tag2', tagged_count: 90, taggers_count: 1, taggers_id: ['u2'] },
        { label: 'tag3', tagged_count: 80, taggers_count: 1, taggers_id: ['u3'] },
      ] as NexusHotTag[];

      vi.spyOn(LocalHotService, 'findById').mockResolvedValue({
        id: 'today:all',
        tags: allTags,
      } as HotTagsModel);

      const result = await HotApplication.getOrFetch({
        timeframe: UserStreamTimeframe.TODAY,
      });

      expect(result).toEqual(allTags);
    });
  });
});
