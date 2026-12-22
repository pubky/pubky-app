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
 * Not every link a read covers has answered it: `reading`, the read goes on; `settled`, it is over without one
 * (its read failed, another card reads it again, a Nexus without `by_ids` is not asked for the spellings), or with
 * an answer that was cut (its labels, or the taggers of a moderated one).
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
   * Set while not every link of the read has answered it: `tags` have the older answer of such a link, or none,
   * so a label missing from them may be on it. Unset once all have answered in full.
   */
  partial?: TResourceTagsPartial;
  /**
   * While `isLoading`: the tags of these links from answers read before, for another card or tag list. Not shown
   * as the link's tags, but a label in them is known (moderation). Empty once the read has settled.
   */
  kept?: NexusTag[];
  /** The read failed (already reported); `tags` is empty. */
  isError: boolean;
  /** Add the viewer's tag; a label they already hold is a no-op. */
  addTag: (label: string) => Promise<TResourceTagWriteResult>;
  /** Remove the viewer's tag with this label, or add it when they do not hold it. */
  toggleTag: (tag: Pick<NexusTag, 'label' | 'relationship' | 'tag_uri'>) => Promise<TResourceTagWriteResult>;
}
