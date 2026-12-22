import type { NexusTag } from '@/services/nexus/nexus.types';

export interface UseResourceTagsOptions {
  /** `false` defers the read, e.g. until the card is first on screen; defaults to `true`. */
  enabled?: boolean;
  /** Other spellings of the link read along (`getResourceTarget`). */
  spellings?: readonly string[];
  /** Read the spellings on a Nexus without `by_ids` too (the resource page). */
  spellingsByUri?: boolean;
}

/** What `TagInput` expects back: `{ success: false }` keeps the typed label in the input. */
export type TResourceTagWriteResult = { success: boolean };

/**
 * Some of the links a read covers have no answer: `reading`, they are still being read; `settled`, the read is
 * over without them (their read failed, or a Nexus without `by_ids` was not asked for the spellings).
 */
export type TResourceTagsPartial = 'reading' | 'settled';

export interface UseResourceTagsResult {
  /** The link's tags as Nexus reports them, with the viewer's writes applied; `[]` while loading. */
  tags: NexusTag[];
  isLoading: boolean;
  /**
   * Nexus is asked for at most `RESOURCE_TAGS_LIMIT` labels and answered with that many: the link may
   * have more, so a count of `tags` is a lower bound ("20+"), also after the viewer removed one.
   */
  isAtReadLimit: boolean;
  /**
   * Set while `tags` are only those of the links that answered, not of every spelling read along: a label in
   * them is set, one missing from them may be on a link without an answer. Unset once all have answered.
   */
  partial?: TResourceTagsPartial;
  /** The read failed (already reported); `tags` is empty. */
  isError: boolean;
  /** Add the viewer's tag; a label they already hold is a no-op. */
  addTag: (label: string) => Promise<TResourceTagWriteResult>;
  /** Remove the viewer's tag with this label, or add it when they do not hold it. */
  toggleTag: (tag: Pick<NexusTag, 'label' | 'relationship' | 'tag_uri'>) => Promise<TResourceTagWriteResult>;
}
