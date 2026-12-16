'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { HotController } from '@/controllers/hot/hot';
import { useAfterLocalIndexChanges } from '@/hooks/useLocalIndexFacts/useLocalIndexFacts';
import { useReadsLocalIndex } from '@/hooks/useReadSources/useReadSources';
import { isAppError } from '@/libs/error/error.utils';
import { Logger } from '@/libs/logger/logger';
import { type NexusHotTag, UserStreamTimeframe } from '@/services/nexus/nexus.types';
import { DEFAULT_LIMIT } from './useHotTags.constants';
import type { HotTag, UseHotTagsParams, UseHotTagsResult } from './useHotTags.types';

/**
 * useHotTags
 *
 * Hook for fetching hot/trending tags.
 * Uses the HotController to fetch tags with cache-first strategy.
 *
 * @param params - Hook parameters
 * @param params.limit - Maximum number of tags to fetch (default: 5)
 * @param params.reach - Reach filter (e.g., 'followers', 'following')
 * @param params.timeframe - Timeframe filter (default: THIS_MONTH)
 * @returns Hot tags array, loading state, error state, and refetch function
 *
 * @example
 * ```tsx
 * // Simple usage with defaults
 * const { tags, isLoading } = useHotTags({ limit: 5 });
 *
 * // With reach and timeframe filters
 * const { rawTags } = useHotTags({
 *   limit: 3,
 *   reach: UserStreamReach.FOLLOWERS,
 *   timeframe: UserStreamTimeframe.WEEK,
 * });
 * ```
 */
export function useHotTags({
  limit = DEFAULT_LIMIT,
  reach,
  timeframe = UserStreamTimeframe.THIS_MONTH,
}: UseHotTagsParams = {}): UseHotTagsResult {
  const ui = useTranslations('useHotTags');
  const [tags, setTags] = useState<HotTag[]>([]);
  const [rawTags, setRawTags] = useState<NexusHotTag[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [failure, setFailure] = useState<{ message?: string } | null>(null);
  // Only the latest read of the tags lands, so a slow first read never covers a fresher one
  const readRef = useRef(0);

  const apply = useCallback(
    (hotTags: NexusHotTag[]) => {
      setRawTags(hotTags);
      // Transform NexusHotTag to HotTag format
      const transformedTags: HotTag[] = hotTags.map((tag) => ({
        name: tag.label,
        count: tag.tagged_count,
      }));
      setTags(transformedTags);
      Logger.debug('[useHotTags] Fetched hot tags', { count: transformedTags.length, reach, timeframe });
    },
    [reach, timeframe],
  );

  const fetchTags = useCallback(async () => {
    const read = ++readRef.current;
    setIsLoading(true);
    setFailure(null);

    try {
      const hotTags = await HotController.getOrFetch({
        reach,
        timeframe,
        limit,
      });
      if (read === readRef.current) apply(hotTags);
    } catch (err) {
      setFailure(isAppError(err) ? { message: err.message } : {});
      setRawTags([]);
      Logger.error('[useHotTags] Failed to fetch hot tags:', err);
    } finally {
      setIsLoading(false);
    }
  }, [apply, limit, reach, timeframe]);

  useEffect(() => {
    void fetchTags();
  }, [fetchTags]);

  // The local index ranks the tags it holds, so tags it reads later change the answer the cache kept
  const refreshTags = useCallback(async () => {
    const read = ++readRef.current;
    const hotTags = await HotController.refresh({ reach, timeframe, limit });
    if (hotTags !== null && read === readRef.current) apply(hotTags);
  }, [apply, limit, reach, timeframe]);
  const readsLocal = useReadsLocalIndex();
  useAfterLocalIndexChanges(readsLocal, refreshTags);

  return {
    tags,
    rawTags,
    isLoading,
    error: failure ? (failure.message ?? ui('failedToFetchHotTags')) : null,
    refetch: fetchTags,
  };
}
