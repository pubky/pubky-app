'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useResourceBookmark } from '@/hooks/useResourceBookmark/useResourceBookmark';
import { useResourceSaveTargets } from '@/hooks/useResourceSaveTargets/useResourceSaveTargets';
import type { PostActionSurface } from '@/organisms/PostActionsBar/PostActionButton';
import {
  postActionsButtonVariants,
  postActionsCountVariants,
} from '@/organisms/PostActionsBar/PostActionsBar.variants';
import { SavePickerShell, type SaveTriggerIconState } from '@/organisms/PostSavePicker/PostSavePicker';

interface ResourceSavePickerProps {
  /** The external resource's link exactly as written: the collection item's `uri`. */
  uri: string;
  /**
   * How many public collections hold the link (Pinakes `card.collections`); no number shows when it
   * is absent or 0.
   */
  collectionsCount?: number | null;
  /** What the row sits on: `muted` on a card in a post, `default` on the page's large card. */
  surface?: PostActionSurface;
  /** Other spellings of the link (`getResourceTarget`): a bookmark or collection of one is the link's. */
  spellings?: readonly string[];
  /**
   * Other links that may be this one's or a calendar's (`getEventUnsureLinks`): neither shown as saved nor written, but
   * one the viewer saved is listed first, to open, so the event is not saved a second time unseen.
   */
  unsureSpellings?: readonly string[];
  /**
   * Whether they may be told apart in a moment: until then none is listed, and what holds one waits, Bookmarks and each
   * collection, as adding `uri` to it may save the same thing twice.
   */
  isReadingUnsure?: boolean;
  /** Whether it is open, when the footer's owner holds that (`ResourceActions` `openMenu`); else its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * Saves an external resource the way a post's save picker saves a post: the viewer's private
 * bookmark, their own collections and "New collection", behind the same trigger. The trigger is
 * `saved` (brand) when the viewer holds the link in a collection of their own (or, while open, has
 * bookmarked it), `collected` when only public collections hold it, and shows how many public
 * collections hold it. The bookmark has no local row, so it is read only while the picker is open.
 * Signed out, it asks to sign in.
 */
export function ResourceSavePicker({
  uri,
  collectionsCount,
  surface = 'muted',
  spellings,
  unsureSpellings,
  isReadingUnsure = false,
  open: heldOpen,
  onOpenChange,
}: ResourceSavePickerProps) {
  const ui = useTranslations('ResourceSavePicker');
  const [ownOpen, setOwnOpen] = useState(false);
  const open = heldOpen ?? ownOpen;
  const targets = useResourceSaveTargets(uri, { isPickerOpen: open, spellings, unsureSpellings });
  const bookmark = useResourceBookmark(uri, { active: open, spellings, unsureSpellings });
  const count = collectionsCount && collectionsCount > 0 ? collectionsCount : null;
  const isSaved = bookmark.isBookmarked || targets.collections.some((collection) => collection.isSaved);
  const triggerIconState: SaveTriggerIconState = isSaved ? 'saved' : count ? 'collected' : 'default';

  return (
    <SavePickerShell
      open={open}
      onOpenChange={onOpenChange ?? setOwnOpen}
      title={ui('saveLink')}
      triggerIconState={triggerIconState}
      count={count ?? 0}
      triggerProps={{
        className: postActionsButtonVariants({ variant: 'default', surface }),
        'aria-label': count ? ui('saveLinkInCountPublicCollections', { count }) : ui('saveLink'),
        'data-testid': 'resource-collections-button',
      }}
      countProps={{
        className: postActionsCountVariants({ variant: 'default' }),
        'data-testid': 'resource-collections-count',
      }}
      content={{
        isBookmarked: bookmark.isBookmarked,
        isBookmarkBusy:
          bookmark.isLoading ||
          bookmark.isToggling ||
          (isReadingUnsure && !bookmark.isBookmarked && bookmark.unsure.length > 0),
        unsureLinks: isReadingUnsure
          ? []
          : unsureSpellings?.filter((link) => bookmark.unsure.includes(link) || targets.unsure.includes(link)),
        toggleBookmark: bookmark.toggle,
        collections: isReadingUnsure
          ? targets.collections.map((collection) =>
              collection.holdsUnsure && !collection.isSaved ? { ...collection, isUpdating: true } : collection,
            )
          : targets.collections,
        isCollectionsLoading: targets.isCollectionsLoading,
        isCreatingCollection: targets.isCreatingCollection,
        hasMoreCollections: targets.hasMoreCollections,
        isCollectionsLoadingMore: targets.isCollectionsLoadingMore,
        loadMoreCollections: targets.loadMoreCollections,
        otherCollectionIds: [],
        isOtherCollectionsLoading: false,
        toggleCollection: targets.toggleCollection,
        createCollectionWithPost: targets.createCollectionWithItem,
      }}
    />
  );
}
