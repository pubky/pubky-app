import type { DraftContent } from '@/pipes/draft/draft.types';

export interface UseDraftAutosaveOptions {
  enabled: boolean;
  /** Read at each change, after render: true skips the write. */
  isPaused?: () => boolean;
  /** The composer as its state holds it; a change schedules a write. */
  draft: DraftContent;
}

export interface UseDraftAutosaveReturn {
  /** Takes the autosave for this composer to restore; false while another mounted composer shows it. */
  claimRestore: () => boolean;
  /**
   * Drops the write still waiting and, if this composer wrote the autosave, deletes it: for a composer
   * published, saved or discarded.
   */
  clear: () => Promise<void>;
}
