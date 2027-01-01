import type { DraftContent } from '@/pipes/draft/draft.types';

export interface UseDraftAutosaveOptions {
  enabled: boolean;
  /** Read at each change, after render: true skips the write. */
  isPaused?: () => boolean;
  /** The composer as its state holds it; a change schedules a write. */
  draft: DraftContent;
  /**
   * Read when the write starts at once: the composer as typed when its state has not caught up yet
   * (an article's title and body reach it after a debounce), otherwise null.
   */
  unsent?: () => DraftContent | null;
}

export interface UseDraftAutosaveReturn {
  /**
   * Takes the autosave as this composer's, for a restore or a load from the drafts list: a clear then deletes
   * it. False while another mounted composer shows it.
   */
  claim: () => boolean;
  /**
   * Drops the write still waiting and, if this composer holds the autosave, deletes it: for a composer
   * published, saved or discarded. The delete is skipped if another account signed in before its turn.
   */
  clear: () => Promise<void>;
}
