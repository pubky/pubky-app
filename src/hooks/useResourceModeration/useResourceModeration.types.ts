import type { UseResourceTagsResult } from '@/hooks/useResourceTags/useResourceTags.types';

/**
 * Whether a resource's media may load:
 * - `pending`: its tags are not read yet (moderation on), so nothing of its media is asked for
 * - `clear`: not moderated, revealed by the viewer, blur switched off, or no moderation configured
 * - `blurred`: the moderator tagged it; its media waits for a tap
 */
export type TResourceModerationStatus = 'pending' | 'clear' | 'blurred';

/**
 * The resource's tags as the footer reads them (`useResourceTags`), or as a stream row carries them;
 * `isAtReadLimit`: the answer was cut at Nexus' label limit, so a label missing from it may still be set.
 */
export type TResourceModerationTags = Pick<UseResourceTagsResult, 'tags' | 'isLoading' | 'isError' | 'isAtReadLimit'>;

export interface UseResourceModerationResult {
  status: TResourceModerationStatus;
  /** Show the media: the record keeps `is_blurred: false` (`ModerationController.revealResource`). */
  reveal: () => void;
}
