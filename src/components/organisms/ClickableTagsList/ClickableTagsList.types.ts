import type { MouseEvent, ReactNode } from 'react';
import type { TagKind } from '@/application/tag/tag.types';
import type { PostTagProps } from '@/molecules/PostTag/PostTag.types';
import type { TagWithAvatars } from '@/molecules/TaggedItem/TaggedItem.types';
import type { NexusTag } from '@/services/nexus/nexus.types';

export interface ClickableTagsListProps {
  /**
   * The ID of the tagged entity (userId or postId). `null` when what is tagged is no entity of the
   * app (an external resource): nothing is read, `tags`, `onTagClick` and `onTagAdd` are the list.
   */
  taggedId: string | null;
  /** The kind of the tagged entity */
  taggedKind: TagKind;
  /** Optional second entity whose tags merge into the list (read-only; writes go to `taggedId`) */
  mergeTaggedId?: string;
  /** Optional: pre-loaded tags (if not provided, will fetch from IndexedDB) */
  tags?: NexusTag[];
  /** Maximum tag count shared by the display list and add-tag input. */
  maxTags?: number;
  /** Optional display-only cap that does not constrain the add-tag input. */
  maxVisibleTags?: number;
  /** Maximum character length per tag */
  maxTagLength?: number;
  /** Maximum total characters across all tags */
  maxTotalChars?: number;
  /** Whether to show the tag count badge */
  showCount?: boolean;
  /**
   * Show the add tag input directly.
   * Note: showInput and showAddButton are mutually exclusive - use one or the other.
   */
  showInput?: boolean;
  /**
   * Show add button instead of input.
   * Note: showInput and showAddButton are mutually exclusive - use one or the other.
   */
  showAddButton?: boolean;
  /** Start in add button mode and open input on click (used with showAddButton) */
  addMode?: boolean;
  /** When true, tags render without toggle/add interactions (display only). */
  readOnly?: boolean;
  /** Show close button on tags */
  showTagClose?: boolean;
  /** Custom className */
  className?: string;
  /** Callback when a tag is clicked (optional, defaults to toggle) */
  onTagClick?: (tag: TagWithAvatars, index: number, event: MouseEvent) => void;
  /** Callback when a tag close button is clicked */
  onTagClose?: (tag: TagWithAvatars, index: number, event: MouseEvent) => void;
  /**
   * Callback when a new tag is added. If not provided, uses internal handleTagAdd. A result of
   * `{ success: false }` keeps the typed label in the input; anything else clears it.
   */
  onTagAdd?: (label: string) => void | Promise<unknown>;
  /** Callback when add button is clicked */
  onAddButtonClick?: () => void;
  /** Props for one tag's chip, over the list's own (e.g. a count across services and its name) */
  getTagProps?: (tag: TagWithAvatars) => Partial<PostTagProps>;
  /** One tag's hover popover in place of the tagger avatars; `undefined` keeps the avatars */
  renderTagPopover?: (tag: TagWithAvatars) => ReactNode;
  /** Shown in the row before the tags (e.g. a switch of what is tagged) */
  leadingContent?: ReactNode;
  /** Shown in the row after the tags, before the add control (e.g. tags offered to add) */
  trailingContent?: ReactNode;
}
