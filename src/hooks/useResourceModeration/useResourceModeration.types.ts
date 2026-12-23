import type { UseResourceTagsResult } from '@/hooks/useResourceTags/useResourceTags.types';

/**
 * Whether a resource's media may load:
 * - `pending`: its tags or its stored records are not read yet (moderation on), so nothing of its media
 *   is asked for
 * - `clear`: not moderated, revealed by the viewer, blur switched off, or no moderation configured
 * - `blurred`: the moderator tagged it and the viewer has not revealed it (both read); its media waits
 *   for a tap
 */
export type TResourceModerationStatus = 'pending' | 'clear' | 'blurred';

/**
 * The resource's tags as the footer reads them (`useResourceTags`);
 * `isAtReadLimit`: the answer was cut at Nexus' label limit, so a label missing from it may still be set;
 * `partial`: not every link of the read has answered, so a label missing from it may be on one that has not;
 * `kept`: while it loads, the tags of answers read before, in which a label is known already.
 */
export type TResourceModerationTags = Pick<
  UseResourceTagsResult,
  'tags' | 'isLoading' | 'isError' | 'isAtReadLimit' | 'partial' | 'kept'
>;

/** What the tags' read covers besides the link itself, as `useResourceTags` was asked. */
export interface TResourceModerationRead {
  /** The other spellings read along (`getResourceTarget`'s `spellings`). */
  spellings?: readonly string[];
  /** The spellings are read by link on a Nexus without `by_ids` too (the resource page). */
  spellingsByUri?: boolean;
  /**
   * The resource's own link, the one its page reads its tags on (`getResourceOwnLink`), where the card
   * reads another (the link as a post wrote it): what is stored is kept and read there too.
   */
  own?: string | null;
}

export interface UseResourceModerationResult {
  status: TResourceModerationStatus;
  /**
   * `pending` only for links learnt after this one was `clear` (the card's other links, the resource's own link):
   * media the link had loaded by then may stay where it is shown, and only what is new waits
   * (`useResourceMediaReveal`).
   */
  keepsLoaded?: boolean;
  /** Show the media: what it is blurred by is stored revealed, under the resource's own link too (`ModerationController.revealResource`). */
  reveal: () => void;
}
