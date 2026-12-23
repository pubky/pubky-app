'use client';

import { createContext, type ReactNode, useContext } from 'react';
import { mergeCollectionItems } from '@/libs/post/collectionItemOrder';

/**
 * A collection's items for the feed that lists its posts: with them, the List and Cards renderers
 * (`TimelinePosts`, `TimelineCardsPosts`) draw the items that are no posts among the posts, each at
 * its saved place (`mergeCollectionItems`). The page provides how such an item is drawn, so the
 * feed's renderers carry no code of their own for it.
 */
export interface TimelineInterleavedItems {
  /** Every item of the collection in its saved order (the envelope's `items`): posts and others. */
  itemUris: readonly string[];
  /** Draws an item that is no post, as one cell of the list. */
  renderItem: (uri: string) => ReactNode;
}

const TimelineInterleavedItemsContext = createContext<TimelineInterleavedItems | null>(null);

/** Has the feed below draw `value`'s items that are no posts among its posts; `null` for posts only. */
export function TimelineInterleavedItemsProvider({
  value,
  children,
}: {
  value: TimelineInterleavedItems | null;
  children: ReactNode;
}) {
  return <TimelineInterleavedItemsContext.Provider value={value}>{children}</TimelineInterleavedItemsContext.Provider>;
}

/** A cell of a feed's list: a post (`index`: its place among the posts) or another item, already drawn. */
export type TimelineEntry =
  { id: string; postId: string; index: number; node?: undefined } | { id: string; node: ReactNode; postId?: undefined };

/**
 * The cells of a feed's list in order: its posts, and, under a `TimelineInterleavedItemsProvider`,
 * the other items among them. `id` is the cell's key (a post's id, another item's URI).
 */
export function useTimelineEntries(postIds: readonly string[]): TimelineEntry[] {
  const interleaved = useContext(TimelineInterleavedItemsContext);
  if (!interleaved) return postIds.map((postId, index) => ({ id: postId, postId, index }));
  return mergeCollectionItems(postIds, interleaved.itemUris).map((item) =>
    item.postId === undefined
      ? { id: item.uri, node: interleaved.renderItem(item.uri) }
      : { id: item.postId, postId: item.postId, index: item.index },
  );
}
