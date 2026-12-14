import type { Draft } from '@/pipes/draft/draft.types';

export interface DraftsMenuProps {
  /** Loads the draft; false when the composer refused it, which keeps the list open. */
  onSelect: (draft: Draft) => boolean;
  /** Deletes a saved draft, with no confirmation. */
  onDelete: (id: string) => void;
  disabled?: boolean;
  /** Opens the dialog as wide as the article dialog (`w-4xl`) instead of the post one (`w-3xl`). */
  isArticle?: boolean;
}
