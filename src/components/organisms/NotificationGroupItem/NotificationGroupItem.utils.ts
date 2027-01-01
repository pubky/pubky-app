import { truncateByGraphemes } from '@/libs/utils/truncate';

/**
 * Grouped post titles get more room than the single-row preview (20 chars) because they
 * sit on their own line rather than sharing one with the action text.
 */
export const GROUP_POST_TITLE_MAX_LENGTH = 40;

/**
 * Formats an edited post's title for the grouped list.
 * Double quotes and a longer limit set it apart from the single-row preview.
 * Grapheme-based truncation keeps emoji and combined characters whole at the cut.
 */
export function formatGroupedPostTitle(title: string): string {
  return `"${truncateByGraphemes(title, GROUP_POST_TITLE_MAX_LENGTH)}"`;
}
