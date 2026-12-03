import { HotApplication } from '@/application/hot/hot';
import { captureViewerSession } from '@/controllers/tag/tag-cache.utils';
import type { NexusHotTag } from '@/services/nexus/nexus.types';
import type { TTagHotParams } from '@/services/nexus/tag/tag.types';
import { useAuthStore } from '@/stores/auth/auth.store';

export class HotController {
  private constructor() {} // Prevent instantiation

  /**
   * Get or fetch hot/trending tags based on reach and timeframe
   * @param params - Parameters object
   * @param params.reach - Reach filter (followers, following, friends, wot)
   * @param params.timeframe - Time period (today, this_week, this_month, all_time)
   * @param params.limit - Maximum number of tags to return
   * @param params.skip - Number of tags to skip
   * @param params.user_id - Optional user ID for personalized results
   * @param params.taggers_limit - Limit for taggers array in response
   * @returns Array of hot tags with metadata
   */
  static async getOrFetch(params: TTagHotParams): Promise<NexusHotTag[]> {
    return await HotApplication.getOrFetch(withViewer(params), captureViewerSession());
  }

  /** Hot tags fetched past the cache, as `getOrFetch` takes them; `null` when the fetch failed. */
  static async refresh(params: TTagHotParams): Promise<NexusHotTag[] | null> {
    return await HotApplication.refresh(withViewer(params), captureViewerSession());
  }
}

/**
 * The params with the viewer: the API requires `user_id` and `reach` together, and the viewer is always forwarded
 * separately so tagger profiles are persisted with viewer-relative follow state.
 */
function withViewer(params: TTagHotParams) {
  const viewerId = useAuthStore.getState().currentUserPubky;
  return params.reach && !params.user_id && viewerId
    ? { ...params, user_id: viewerId, viewerId }
    : { ...params, viewerId };
}
