import { getModeratedTags, getModerationId } from '@/config/moderation';

/** A moderation id and moderated labels are configured: without them nothing is moderated by its tags. */
export const isModerationConfigured = (): boolean => Boolean(getModerationId()) && getModeratedTags().length > 0;

/**
 * Detects if a post is moderated based on its tags.
 * Used during post sync to determine if a post should be stored in the moderation table.
 */
export const detectModerationFromTags = (tags: { label: string; taggers: string[] }[] | null | undefined): boolean => {
  if (!tags) return false;
  const moderatedTags = getModeratedTags();
  const moderationId = getModerationId();
  if (!moderationId) return false;
  return tags.some((tag) => moderatedTags.includes(tag.label) && tag.taggers.includes(moderationId));
};

/**
 * Whether the moderator may have set a moderated label without being listed: Nexus lists only some of a label's
 * taggers (5 unless asked for more). Such an answer is no proof that the moderator's label is gone.
 */
export const isModerationUnlisted = (tags: { label: string; taggers: string[]; taggers_count: number }[]): boolean => {
  const moderatedTags = getModeratedTags();
  return tags.some((tag) => moderatedTags.includes(tag.label) && tag.taggers.length < tag.taggers_count);
};

/**
 * Determines if content should be blurred based on moderation state and user preferences.
 * Only called when a moderation record exists (item is moderated).
 */
export const shouldBlur = (isBlurred: boolean, isBlurDisabledGlobally: boolean): boolean => {
  if (isBlurDisabledGlobally) return false;
  return isBlurred;
};
