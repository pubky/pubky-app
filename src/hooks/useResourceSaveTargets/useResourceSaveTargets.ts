'use client';

import { useTranslations } from 'next-intl';
import { PostController } from '@/controllers/post/post';
import { useCollectionSaveTargets } from '@/hooks/useCollectionSaveTargets/useCollectionSaveTargets';
import type { UseCollectionSaveTargetsResult } from '@/hooks/useCollectionSaveTargets/useCollectionSaveTargets.types';
import { CollectionPostContent } from '@/pipes/post/post.collection';

type UseResourceSaveTargetsOptions = {
  /** Whether the picker is open: it loads more collections only while open. */
  isPickerOpen: boolean;
  /** Other spellings of the link (`getResourceTarget`): a collection holding one holds the link. */
  spellings?: readonly string[];
  /** Links that may be another resource's: only told when a collection holds one (`unsure`). */
  unsureSpellings?: readonly string[];
};

/**
 * The viewer's own collections as save targets for an external resource (a link of any scheme):
 * which of them hold the link, adding it to one or taking it out, and "New collection" with the link
 * in it.
 * The resource counterpart of `usePostSaveTargets`, without a bookmark (the card has its own).
 *
 * @param uri - The link `getResourceTarget` picks (the link as written, folded), or a link exactly as written: the collection item's `uri`
 */
export function useResourceSaveTargets(
  uri: string,
  { isPickerOpen, spellings = [], unsureSpellings }: UseResourceSaveTargetsOptions,
): UseCollectionSaveTargetsResult {
  const ui = useTranslations('useResourceSaveTargets');
  const links = [uri, ...spellings];
  // The spelling a collection stores, as the toggle writes it (`commitUpdateCollectionResource`): `uri`,
  // or its first spelling a collection can hold when `uri` is no web link (an `isbn:` card).
  const item = CollectionPostContent.pickItemUri(links);
  return useCollectionSaveTargets({
    // A new item is `item` ("New collection" writes the first); taking it out removes every spelling.
    itemUris: [item, ...links.filter((link) => link !== item)],
    ...(unsureSpellings && { unsureUris: unsureSpellings }),
    isPickerOpen,
    commitToggle: (collectionId, shouldAdd) =>
      PostController.commitUpdateCollectionResource({
        collectionId,
        uri,
        shouldAdd,
        ...(spellings.length > 0 ? { spellings } : {}),
      }),
    messages: {
      added: ui('linkAddedToCollection'),
      removed: ui('linkRemovedFromCollection'),
      created: ui('collectionCreatedAndLinkSaved'),
    },
    logContext: { source: 'useResourceSaveTargets', ids: {} },
  });
}
