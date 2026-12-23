'use client';

import { type KeyboardEvent, type ReactNode, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bookmark, Check, Library, Link2, Loader2, Plus, SquareLibrary } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { getCollectionRoute, getResourceRoute } from '@/app/routes';
import { Button, buttonVariants } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/atoms/DropdownMenu/DropdownMenu';
import { Input } from '@/atoms/Input/Input';
import { Label } from '@/atoms/Label/Label';
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/atoms/Sheet/Sheet';
import { Typography } from '@/atoms/Typography/Typography';
import { TIMELINE_FEED_VARIANT } from '@/config/feed';
import { COLLECTION_NAME_MAX_CHARACTER_LENGTH } from '@/config/posts';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll/useInfiniteScroll';
import { useIsMobile } from '@/hooks/useIsMobile/useIsMobile';
import { usePostCounts } from '@/hooks/usePostCounts/usePostCounts';
import { usePostDetails } from '@/hooks/usePostDetails/usePostDetails';
import { type PostSaveCollectionTarget, usePostSaveTargets } from '@/hooks/usePostSaveTargets/usePostSaveTargets';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { useTtlSubscription } from '@/hooks/useTtlSubscription/useTtlSubscription';
import { useUserProfile } from '@/hooks/useUserProfile/useUserProfile';
import { parseCollectionContent } from '@/libs/post/collectionContent';
import { cn, formatPublicKey } from '@/libs/utils/utils';
import { parseCompositeId } from '@/models/models.utils';
import { AvatarWithFallback } from '@/organisms/AvatarWithFallback/AvatarWithFallback';
import { useTimelineFeedContext } from '@/organisms/Timeline/Feed/TimelineFeed/TimelineFeedContext';
import { postActionsCountVariants } from '../PostActionsBar/PostActionsBar.variants';

type PostSavePickerProps = {
  postId: string;
  /**
   * Class merged into the trigger Button. `PostActionsBar` passes its variant
   * styling (default vs. visual / overlay) so the save trigger stays visually
   * consistent with sibling action buttons.
   */
  buttonClassName: string;
  /**
   * Class for the collections count next to the trigger icon. `PostActionsBar`
   * passes its variant's count styling; standalone triggers get the default one.
   */
  countClassName?: string;
};

type SavePickerLayout = 'dropdown' | 'sheet';
/**
 * - `saved`: the viewer bookmarked the post or holds it in one of their own collections (brand icon).
 * - `collected`: only other users' collections curate it (foreground icon). Own membership is
 *   read from the viewer's cached authored collections, so an own collection beyond the pages
 *   loaded so far reads as `collected` until the picker pages it in.
 * - `default`: nothing curates it.
 */
export type SaveTriggerIconState = 'default' | 'saved' | 'collected';

type SaveTargetIconProps = {
  isSaved: boolean;
  isBusy: boolean;
};

type SavePickerContentProps = {
  layout: SavePickerLayout;
  isBookmarked: boolean;
  isBookmarkBusy: boolean;
  /**
   * Links the viewer saved (bookmarked, or in a collection of theirs) that may be the target's or another
   * resource's: shown before the save targets, each to be opened, so nothing is saved twice unseen.
   */
  unsureLinks?: readonly string[];
  collections: PostSaveCollectionTarget[];
  isCollectionsLoading: boolean;
  isCreatingCollection: boolean;
  hasMoreCollections: boolean;
  isCollectionsLoadingMore: boolean;
  loadMoreCollections: () => Promise<void>;
  otherCollectionIds: string[];
  isOtherCollectionsLoading: boolean;
  toggleBookmark: () => Promise<boolean>;
  toggleCollection: (collectionId: string) => Promise<boolean>;
  createCollectionWithPost: (name: string) => Promise<boolean>;
};

type SavePickerShellProps = {
  /** Whether the picker is open: its owner reads the save targets only while it is. */
  open: boolean;
  /** Opening has passed the sign-in check; closing is passed on as is. */
  onOpenChange: (open: boolean) => void;
  /** What is saved ("Save post"): the phone sheet's title. */
  title: string;
  triggerIconState: SaveTriggerIconState;
  /** How many collections hold the target: shown next to the trigger icon when above 0. */
  count: number;
  /** The trigger button's class, accessible name and test id. */
  triggerProps: { className: string; 'aria-label': string; 'data-cy'?: string; 'data-testid'?: string };
  /** The count's class and test id. */
  countProps: { className: string; 'data-cy'?: string; 'data-testid'?: string };
  content: Omit<SavePickerContentProps, 'layout'>;
};

function SaveTargetIcon({ isSaved, isBusy }: SaveTargetIconProps) {
  if (isBusy) {
    return <Loader2 className="size-4 animate-spin" />;
  }

  if (isSaved) {
    return <Check className="size-4 text-brand" />;
  }

  return null;
}

function SaveTriggerIcon({ state }: { state: SaveTriggerIconState }) {
  const iconClassName = (isVisible: boolean) =>
    cn(
      'absolute inset-0 transition-[opacity,transform] duration-150 ease-out',
      isVisible ? 'scale-100 opacity-100' : 'scale-75 opacity-0',
    );

  return (
    <Typography
      as="span"
      overrideDefaults
      data-cy="post-save-trigger-icon"
      data-state={state}
      className="relative size-4"
    >
      <Library aria-hidden="true" className={iconClassName(state === 'default')} />
      {/* One boxed icon for both curated states; only its colour tells "mine" from "others'". */}
      <SquareLibrary
        aria-hidden="true"
        className={cn(iconClassName(state !== 'default'), state === 'collected' ? 'text-foreground' : 'text-brand')}
      />
    </Typography>
  );
}

function SavePickerLabel({ children }: { children: ReactNode }) {
  return <Label className="text-xs tracking-widest text-muted-foreground uppercase">{children}</Label>;
}

function SavePickerLoadingRow() {
  const ui = useTranslations('PostSavePicker');
  return (
    <Container overrideDefaults className="flex items-center gap-2 text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
      <Typography overrideDefaults className="text-base font-medium">
        {ui('loadingCollections')}
      </Typography>
    </Container>
  );
}

// The design's pill fill (its `background-dark:input/30` token) is a faint lift over the popover
// that the app's `outline` variant does not reproduce, because `--input` is an opaque grey here;
// the muted surface token at low alpha lands on the same value and follows the theme.
const LINK_PILL_CLASS = cn(
  buttonVariants({ variant: 'outline', size: 'sm' }),
  'w-full justify-start bg-muted/25 hover:bg-muted/50',
);

/**
 * One of the other users' collections that curate the post: an outline pill that
 * opens the collection page. In the dropdown it is a menu item so arrow keys reach
 * it like every other row.
 */
function OtherCollectionRow({ layout, collectionId }: { layout: SavePickerLayout; collectionId: string }) {
  const { pubky: authorId, id } = parseCompositeId(collectionId);
  const { postDetails } = usePostDetails(collectionId);
  const { profile } = useUserProfile(authorId);
  // A cache hit is never refreshed by the local-first read: the row owns a viewport
  // TTL subscription for its collection, which also holds the author reference.
  const { ref: ttlRef } = useTtlSubscription({ type: 'post', id: collectionId });
  const name = parseCollectionContent(postDetails?.content)?.name;
  const authorName = profile?.name?.trim() || formatPublicKey({ key: authorId });

  // The stream layer hydrates a collection before handing out its id, so a missing
  // envelope means an unreadable one, not one still loading.
  if (!name) return null;

  const href = getCollectionRoute(authorId, id);
  const content = (
    <>
      <Library className="size-4" />
      <Typography
        as="span"
        overrideDefaults
        className="min-w-0 flex-1 truncate text-left text-xs font-bold text-foreground"
      >
        {name}
      </Typography>
      <AvatarWithFallback
        avatarUrl={profile?.avatarUrl}
        name={authorName}
        fallbackSeed={authorId}
        size="xs"
        alt={authorName}
        data-testid="post-save-other-collection-avatar"
      />
    </>
  );

  if (layout === 'dropdown') {
    // The className sits on the item so twMerge resolves it against the menu-item base classes.
    return (
      <DropdownMenuItem asChild className={LINK_PILL_CLASS} data-cy="post-save-other-collection">
        <Link ref={ttlRef} href={href}>
          {content}
        </Link>
      </DropdownMenuItem>
    );
  }

  // The sheet does not close on its own: a same-route tap (the row for the collection page the
  // viewer is already on) would otherwise leave it open over the page.
  return (
    <SheetClose asChild>
      <Link ref={ttlRef} href={href} className={LINK_PILL_CLASS} data-cy="post-save-other-collection">
        {content}
      </Link>
    </SheetClose>
  );
}

/** A link the viewer saved that may be the target's (`unsureLinks`): the pill opens its page, where Save is its own. */
function UnsureLinkRow({ layout, uri }: { layout: SavePickerLayout; uri: string }) {
  const href = getResourceRoute(uri);
  const content = (
    <>
      <Link2 className="size-4" />
      <Typography
        as="span"
        overrideDefaults
        className="min-w-0 flex-1 truncate text-left text-xs font-bold text-foreground"
      >
        {uri.replace(/^https?:\/\//, '')}
      </Typography>
    </>
  );
  if (layout === 'dropdown') {
    return (
      <DropdownMenuItem asChild className={LINK_PILL_CLASS} data-cy="post-save-unsure-link">
        <Link href={href} title={uri}>
          {content}
        </Link>
      </DropdownMenuItem>
    );
  }
  return (
    <SheetClose asChild>
      <Link href={href} title={uri} className={LINK_PILL_CLASS} data-cy="post-save-unsure-link">
        {content}
      </Link>
    </SheetClose>
  );
}

function SavePickerRow({
  layout,
  disabled,
  dataCy,
  onActivate,
  children,
}: {
  layout: SavePickerLayout;
  disabled?: boolean;
  dataCy?: string;
  onActivate: () => void;
  children: ReactNode;
}) {
  if (layout === 'dropdown') {
    return (
      <DropdownMenuItem
        disabled={disabled}
        onSelect={(event) => {
          event.preventDefault();
          onActivate();
        }}
        className="w-full gap-2 p-0 text-base font-medium text-muted-foreground"
        data-cy={dataCy}
      >
        {children}
      </DropdownMenuItem>
    );
  }

  return (
    <Button
      overrideDefaults
      disabled={disabled}
      onClick={onActivate}
      className="flex w-full cursor-pointer items-center gap-2 rounded-sm p-0 text-base font-medium text-muted-foreground disabled:opacity-50"
      data-cy={dataCy}
    >
      {children}
    </Button>
  );
}

function CollectionRow({
  layout,
  collection,
  onToggleCollection,
}: {
  layout: SavePickerLayout;
  collection: PostSaveCollectionTarget;
  onToggleCollection: (collectionId: string) => Promise<boolean>;
}) {
  return (
    <SavePickerRow
      layout={layout}
      disabled={collection.isUpdating}
      dataCy="post-save-collection-option"
      onActivate={() => void onToggleCollection(collection.id)}
    >
      <Library className="size-4" />
      <Typography
        as="span"
        overrideDefaults
        className={cn('min-w-0 flex-1 truncate', layout === 'sheet' && 'text-left')}
      >
        {collection.name}
      </Typography>
      <SaveTargetIcon isSaved={collection.isSaved} isBusy={collection.isUpdating} />
    </SavePickerRow>
  );
}

function SavePickerContent({
  layout,
  isBookmarked,
  isBookmarkBusy,
  unsureLinks = [],
  collections,
  isCollectionsLoading,
  isCreatingCollection,
  hasMoreCollections,
  isCollectionsLoadingMore,
  loadMoreCollections,
  otherCollectionIds,
  isOtherCollectionsLoading,
  toggleBookmark,
  toggleCollection,
  createCollectionWithPost,
}: SavePickerContentProps) {
  const ui = useTranslations('PostSavePicker');
  const [newCollectionName, setNewCollectionName] = useState('');
  const canCreate = newCollectionName.trim().length > 0 && !isCreatingCollection;
  // "Also in collections" is an informational sample: it shows while its page is on its way
  // or when it holds other users' collections, and stays hidden otherwise.
  const showOtherCollections = isOtherCollectionsLoading || otherCollectionIds.length > 0;
  const separator =
    layout === 'dropdown' ? <DropdownMenuSeparator /> : <Container overrideDefaults className="h-px bg-border" />;

  // The collection rows are their own scroll region, so the sentinel lives inside
  // it: scrolling the list to its end loads the next page of the author's
  // collections. `itemCount` budgets unproductive auto-loads — a page that only
  // re-serves already-revealed collections (the shared stream can hold more than
  // this picker fetched) stalls and hands over to the manual "Load more" row.
  const { sentinelRef, isStalled, resumeAutoLoad } = useInfiniteScroll({
    onLoadMore: loadMoreCollections,
    hasMore: hasMoreCollections,
    isLoading: isCollectionsLoadingMore,
    threshold: 200,
    debounceMs: 300,
    itemCount: collections.length,
    maxUnproductiveLoads: 1,
  });

  const handleCreate = async () => {
    if (!canCreate) return;
    if (await createCollectionWithPost(newCollectionName)) setNewCollectionName('');
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Stop the menu/sheet from intercepting typing (e.g. type-ahead in
    // DropdownMenu, copy/paste shortcuts) so the inline name field behaves
    // like a normal text input even when nested inside the menu.
    event.stopPropagation();
    if (event.key !== 'Enter') return;
    event.preventDefault();
    void handleCreate();
  };

  return (
    <Container overrideDefaults className={cn('flex w-full flex-col', layout === 'sheet' ? 'gap-4' : 'gap-3')}>
      {unsureLinks.length > 0 && (
        <>
          <Container overrideDefaults className="flex flex-col gap-2" data-cy="post-save-unsure-links">
            <SavePickerLabel>{ui('savedMaybeForThis')}</SavePickerLabel>
            <Container overrideDefaults className="flex max-h-48 flex-col gap-2 overflow-y-auto">
              {unsureLinks.map((uri) => (
                <UnsureLinkRow key={uri} layout={layout} uri={uri} />
              ))}
            </Container>
          </Container>
          {separator}
        </>
      )}
      <SavePickerLabel>{ui('addToCollection')}</SavePickerLabel>
      {/* Bookmark + collections scroll as one region so a long collection list
          can't push the "New collection" creator off-screen and out of reach.
          `max-h-[50dvh]` keeps the picker within the viewport on both the
          desktop dropdown and the mobile sheet. */}
      <Container
        overrideDefaults
        className={cn('flex max-h-[50dvh] flex-col overflow-y-auto', layout === 'sheet' ? 'gap-4' : 'gap-3')}
      >
        <SavePickerRow
          layout={layout}
          disabled={isBookmarkBusy}
          dataCy="post-save-bookmarks-option"
          onActivate={() => void toggleBookmark()}
        >
          <Bookmark className="size-4" />
          <Typography
            as="span"
            overrideDefaults
            className={cn('min-w-0 flex-1 truncate', layout === 'sheet' && 'text-left')}
          >
            {ui('bookmarks')}
          </Typography>
          <SaveTargetIcon isSaved={isBookmarked} isBusy={isBookmarkBusy} />
        </SavePickerRow>

        {isCollectionsLoading ? (
          <SavePickerLoadingRow />
        ) : (
          collections.map((collection) => (
            <CollectionRow
              key={collection.id}
              layout={layout}
              collection={collection}
              onToggleCollection={toggleCollection}
            />
          ))
        )}

        {hasMoreCollections && isStalled && (
          <SavePickerRow
            layout={layout}
            disabled={isCollectionsLoadingMore}
            dataCy="post-save-collections-load-more"
            onActivate={() => void resumeAutoLoad()}
          >
            {isCollectionsLoadingMore && <Loader2 className="size-4 animate-spin" />}
            <Typography as="span" overrideDefaults className={cn('min-w-0 flex-1', layout === 'sheet' && 'text-left')}>
              {ui('loadMore')}
            </Typography>
          </SavePickerRow>
        )}
        {hasMoreCollections && !isStalled && (
          <Container
            overrideDefaults
            ref={sentinelRef}
            data-cy="post-save-collections-sentinel"
            className="flex w-full items-center justify-center py-1"
          >
            {isCollectionsLoadingMore && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
          </Container>
        )}
      </Container>

      {separator}

      <Container overrideDefaults className={cn('flex flex-col gap-2', layout === 'dropdown' && 'pt-1')}>
        <SavePickerLabel>{ui('newCollection')}</SavePickerLabel>
        <Container
          overrideDefaults
          className="flex items-center gap-2 rounded-md border border-dashed border-input px-4 py-3"
        >
          <Input
            value={newCollectionName}
            onChange={(event) => setNewCollectionName(event.target.value)}
            onKeyDown={handleInputKeyDown}
            maxLength={COLLECTION_NAME_MAX_CHARACTER_LENGTH}
            placeholder={ui('collectionName')}
            className="h-auto border-none p-0 shadow-none"
            disabled={isCreatingCollection}
            data-cy="post-save-new-collection-input"
          />
          <Button
            type="button"
            size="icon"
            variant="secondary"
            className="size-6"
            disabled={!canCreate}
            onClick={() => void handleCreate()}
            aria-label={ui('createCollection')}
            data-cy="post-save-new-collection-create-btn"
          >
            {isCreatingCollection ? <Loader2 className="animate-spin" /> : <Plus />}
          </Button>
        </Container>
      </Container>

      {showOtherCollections && (
        <>
          {separator}
          <Container
            overrideDefaults
            className={cn('flex flex-col gap-2', layout === 'dropdown' && 'pt-1')}
            data-cy="post-save-other-collections"
          >
            <SavePickerLabel>{ui('alsoInCollections')}</SavePickerLabel>
            {/* Its own scroll region (about five rows): the top list already spends half the viewport. */}
            <Container overrideDefaults className="flex max-h-48 flex-col gap-2 overflow-y-auto">
              {isOtherCollectionsLoading ? (
                <SavePickerLoadingRow />
              ) : (
                otherCollectionIds.map((collectionId) => (
                  <OtherCollectionRow key={collectionId} layout={layout} collectionId={collectionId} />
                ))
              )}
            </Container>
          </Container>
        </>
      )}
    </Container>
  );
}

export function PostSavePicker({
  postId,
  buttonClassName,
  countClassName = postActionsCountVariants({ variant: 'default' }),
}: PostSavePickerProps) {
  const ui = useTranslations('PostSavePicker');
  const feed = useTimelineFeedContext();
  const feedVariant = feed?.variant;
  const feedCollectionId = feed?.collectionId;
  const removePosts = feed?.removePosts;
  const retainPost = feed?.retainPost;
  const [open, setOpen] = useState(false);
  const saveTargets = usePostSaveTargets(postId, { isPickerOpen: open });
  // How many collections curate the save target (Nexus `counts.collections`, bumped locally on
  // the viewer's own saves). The count and the icon state describe the same post as the picker's
  // membership: on a flattened repost that is the repost entry, not the displayed original whose
  // counts `PostActionsBar` shows, so this row can be a different one and can fetch on a miss.
  const { postCounts } = usePostCounts(postId);
  const collectionsCount = postCounts?.collections ?? 0;
  const hasCollections = collectionsCount > 0;
  const isBookmarkBusy = saveTargets.isBookmarkLoading || saveTargets.isBookmarkToggling;
  const isBookmarkResolved = !saveTargets.isBookmarkLoading && !saveTargets.isBookmarkToggling;
  const shouldRemoveFromBookmarksFeed =
    feedVariant === TIMELINE_FEED_VARIANT.BOOKMARKS && !open && isBookmarkResolved && !saveTargets.isBookmarked;
  const currentCollectionTarget =
    feedVariant === TIMELINE_FEED_VARIANT.COLLECTION && feedCollectionId
      ? saveTargets.collections.find((collection) => collection.id === feedCollectionId)
      : undefined;
  const isSavedToLibrary = saveTargets.isBookmarked || saveTargets.collections.some((collection) => collection.isSaved);
  const triggerIconState: SaveTriggerIconState = isSavedToLibrary ? 'saved' : hasCollections ? 'collected' : 'default';

  // A collection feed renders its live membership, so a card the current target no
  // longer lists leaves the grid once this retention ends. While the picker is open or
  // its save is pending, the user can toggle targets without the card shifting under them.
  const shouldRetainCollectionCard =
    currentCollectionTarget !== undefined &&
    (open ||
      currentCollectionTarget.isUpdating ||
      // The picker's and feed's live queries can observe a rollback in separate
      // renders. Release only after the feed has also observed the restored item.
      (currentCollectionTarget.isSaved && feed?.collectionMembershipPostIds?.includes(postId) === false));
  useEffect(() => {
    if (!shouldRetainCollectionCard || !retainPost) return;
    return retainPost(postId);
  }, [postId, retainPost, shouldRetainCollectionCard]);

  // Closing the picker commits the save session. On the bookmarks feed, a post that
  // is no longer bookmarked leaves the list so it matches the live bookmarks. While
  // the picker stays open, the user can freely toggle without the card shifting.
  useEffect(() => {
    if (!shouldRemoveFromBookmarksFeed || !removePosts) return;
    removePosts(postId);
  }, [postId, removePosts, shouldRemoveFromBookmarksFeed]);

  return (
    <SavePickerShell
      open={open}
      onOpenChange={setOpen}
      title={ui('savePost')}
      triggerIconState={triggerIconState}
      count={collectionsCount}
      triggerProps={{
        className: buttonClassName,
        'aria-label': hasCollections
          ? ui('savePostCollectionscount', { collectionsCount: String(collectionsCount) })
          : ui('savePost'),
        'data-cy': 'post-bookmark-btn',
      }}
      countProps={{ className: countClassName, 'data-cy': 'post-save-collections-count' }}
      content={{ ...saveTargets, isBookmarkBusy }}
    />
  );
}

/**
 * A save picker's trigger and what it opens: the library icon with the collections count, a
 * dropdown on desktop and a bottom sheet on a phone around `SavePickerContent`, behind the sign-in
 * check. A post's picker and an external resource card's (`ResourceSavePicker`) differ only in
 * their save targets.
 */
export function SavePickerShell({
  open,
  onOpenChange,
  title,
  triggerIconState,
  count,
  triggerProps,
  countProps,
  content,
}: SavePickerShellProps) {
  const isMobile = useIsMobile();
  const { requireAuth } = useRequireAuth();
  const hasCount = count > 0;

  const trigger = (
    <Button
      variant="secondary"
      size="sm"
      {...triggerProps}
      // With a count the trigger grows like its siblings in `PostActionsBar`; without one
      // `w-10` keeps the icon-only trigger the same width as those icon + count buttons.
      className={cn(triggerProps.className, !hasCount && 'w-10')}
    >
      <SaveTriggerIcon state={triggerIconState} />
      {hasCount && (
        <Typography as="span" overrideDefaults {...countProps}>
          {count}
        </Typography>
      )}
    </Button>
  );

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      onOpenChange(false);
      return;
    }

    requireAuth(() => onOpenChange(true));
  };

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          // Never taller than the viewport: the header (and its Close) stays put and the
          // body scrolls, so Bookmarks and the creator stay reachable however many
          // collections the two lists hold.
          className="flex max-h-dvh flex-col gap-0 rounded-t-xl border-border bg-popover"
        >
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
          </SheetHeader>
          <Container overrideDefaults className="min-h-0 flex-1 overflow-y-auto">
            <SavePickerContent layout="sheet" {...content} />
          </Container>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <DropdownMenu open={open} onOpenChange={handleOpenChange}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      {/* Capped at the space Radix reports below/above the trigger, scrolling past it. */}
      <DropdownMenuContent
        align="end"
        className="max-h-[var(--radix-dropdown-menu-content-available-height)] w-70 overflow-y-auto"
      >
        <SavePickerContent layout="dropdown" {...content} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
