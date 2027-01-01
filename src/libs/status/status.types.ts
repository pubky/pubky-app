import type { STATUS_EMOJIS } from './status.constants';

/**
 * Valid predefined status keys
 */
export type StatusKey = keyof typeof STATUS_EMOJIS;

/**
 * Parsed status result
 */
export interface ParsedStatus {
  /** The emoji representing the status */
  emoji: string;
  /** User-authored text, empty for a preset or an emoji-only status */
  text: string;
  /** Whether this is a custom user-defined status or a predefined one */
  isCustom: boolean;
  /** The predefined status key (null if custom status) */
  key: StatusKey | null;
}
