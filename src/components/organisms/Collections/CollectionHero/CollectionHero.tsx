'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Link, Loader2, Minus, Move, Pencil, Plus, StickyNote, TextSearch, Trash2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { APP_ROUTES, getCollectionRoute, getUserProfileUrl } from '@/app/routes';
import { Button } from '@/atoms/Button/Button';
import { Card, CardContent } from '@/atoms/Card/Card';
import { Container } from '@/atoms/Container/Container';
import { Tooltip, TooltipContent, TooltipPortal, TooltipTrigger } from '@/atoms/Tooltip/Tooltip';
import { Typography } from '@/atoms/Typography/Typography';
import { getDefaultUrl } from '@/config/metadata';
import { isPinakesConfigured } from '@/config/pinakes';
import { useBookmark } from '@/hooks/useBookmark/useBookmark';
import { useDeletePost } from '@/hooks/useDeletePost/useDeletePost';
import { usePostReplyRepostDialogs } from '@/hooks/usePostReplyRepostDialogs/usePostReplyRepostDialogs';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { getResourceSearchUrl } from '@/hooks/useResourceSearchFilters/useResourceSearchFilters';
import { useShareUrl } from '@/hooks/useShareUrl/useShareUrl';
import { useTtlSubscription } from '@/hooks/useTtlSubscription/useTtlSubscription';
import { useUserProfile } from '@/hooks/useUserProfile/useUserProfile';
import { parseCollectionContent } from '@/libs/post/collectionContent';
import { resolveCollectionCoverImage } from '@/libs/post/collectionCoverImage';
import { cn } from '@/libs/utils/utils';
import { buildCompositeId } from '@/models/models.utils';
import { CollectionCountBadge } from '@/molecules/CollectionCountBadge/CollectionCountBadge';
import { DialogConfirmDelete } from '@/molecules/DialogConfirmDelete/DialogConfirmDelete';
import { CollectionHeroSkeleton } from '@/organisms/Collections/CollectionHero/CollectionHero.skeleton';
import { CollectionHeroBlurred } from '@/organisms/Collections/CollectionHero/CollectionHeroBlurred';
import { DialogAddContent } from '@/organisms/Collections/DialogAddContent/DialogAddContent';
import { DialogEditCollection } from '@/organisms/Collections/DialogEditCollection/DialogEditCollection';
import { HeroOwner } from '@/organisms/HeroOwner/HeroOwner';
import { PostTagsExpandableRow } from '@/organisms/PostTagsExpandableRow/PostTagsExpandableRow';
import { PostTagToggleButton } from '@/organisms/PostTagsExpandableRow/PostTagToggleButton';
import { buildPostUriOrNull } from '@/pipes/post/post.reference';
import { FileVariant } from '@/services/nexus/file/file.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useLocalFilesStore } from '@/stores/localFiles/localFiles.store';
import { CollectionLayoutPicker } from '../CollectionLayoutPicker/CollectionLayoutPicker';
import type { CollectionHeroContentProps, CollectionHeroProps } from './CollectionHero.types';

/**
 * CollectionHero
 *
 * Top region of the single-collection view (`/collections/[userId]/[postId]`).
 * While the shared `postDetails` envelope is still resolving (`undefined`) we
 * render `CollectionHeroSkeleton`; once the envelope lands we delegate to
 * `CollectionHeroContent` (which owns the hooks that read the parsed envelope
 * — `useBookmark` toast copy, etc.).
 *
 * The Hero → feed → Sections structure is identical for both owner and
 * other-user views; only the action buttons differ:
 *   - owner   → Content / Share / Copy link / Edit / Delete.
 *   - other   → real Follow / Unfollow (via `useBookmark`) + Share placeholder
 *     + Copy link.
 *
 * `Share` reposts the collection and stays what it always was; `Copy link` is
 * the one that hands the collection URL over, so the URL is reachable without
 * an address bar. It copies to the clipboard by default, because that is what
 * its label promises and the Web Share API is not mobile-only; the native sheet
 * is used only on touch devices (see `useShareUrl`).
 *
 * Freshness: the hero subscribes the envelope to the viewport TTL coordinator.
 * `usePostDetails` (in the `Collection` template) never re-fetches a cached
 * row, so without this the title / description / cover / item count would stay
 * frozen at whatever was cached until sign-out. The subscription refreshes the
 * row (same path as `PostMain`) and the template's live query re-renders every
 * consumer. See docs/data-patterns.md — "Viewport TTL subscriptions".
 */
export function CollectionHero({
  authorPubky,
  postId,
  postDetails,
  layout,
  onLayoutChange,
  reorder,
  className,
}: CollectionHeroProps) {
  const compositeId = buildCompositeId({ pubky: authorPubky, id: postId });
  const { ref: ttlRef } = useTtlSubscription({ type: 'post', id: compositeId });

  if (!postDetails) {
    return <CollectionHeroSkeleton className={className} />;
  }

  // Moderated collections render a blurred, same-footprint placeholder instead
  // of their content. Mirrors `PostContentBase`'s blur intercept; the single
  // collection page renders the hero directly so it needs its own check.
  if (postDetails.is_blurred) {
    return <CollectionHeroBlurred compositeId={compositeId} className={className} />;
  }

  return (
    <CollectionHeroContent
      authorPubky={authorPubky}
      postId={postId}
      compositeId={compositeId}
      postDetails={postDetails}
      layout={layout}
      onLayoutChange={onLayoutChange}
      reorder={reorder}
      className={className}
      ttlRef={ttlRef}
    />
  );
}

function CollectionHeroContent({
  authorPubky,
  postId,
  compositeId,
  postDetails,
  layout,
  onLayoutChange,
  reorder,
  className,
  ttlRef,
}: CollectionHeroContentProps) {
  const ui = useTranslations('CollectionHero');
  const { profile: ownerProfile } = useUserProfile(authorPubky);
  // Gate the owner name on the resolved profile so the hero doesn't flash the
  // raw pubky (the `|| authorPubky` fallback) before the name loads on refresh.
  const isOwnerResolved = ownerProfile != null;

  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);
  const isOwn = currentUserPubky === authorPubky;
  const { requireAuth } = useRequireAuth();

  const collection = parseCollectionContent(postDetails.content);

  const title = collection?.name ?? '';
  const description = collection?.description?.trim() ?? '';
  const itemCount = collection?.items?.length ?? 0;
  // A collection holding external resources can be searched: its links, with every resource filter.
  // Only Pinakes can search within a collection (Nexus' resource stream cannot): not offered without it.
  const collectionUri = buildPostUriOrNull(authorPubky, postId);
  const linksSearchUrl =
    isPinakesConfigured() && collectionUri && (collection?.items ?? []).some((uri) => !uri.startsWith('pubky:'))
      ? getResourceSearchUrl({ inCollection: collectionUri })
      : null;

  // Prefer a recently-uploaded blob URL stashed in the local-files store —
  // covers the window between commit and CDN availability so the cover renders
  // instantly after create/edit. The hero requests the higher-fidelity MAIN
  // variant (the card uses FEED).
  const localCoverUrl = useLocalFilesStore((s) => s.collections[compositeId]);
  const coverImage = localCoverUrl ?? resolveCollectionCoverImage(collection?.cover_image, FileVariant.MAIN);

  const ownerName = ownerProfile?.name || authorPubky;
  const ownerAvatarUrl = ownerProfile?.avatarUrl;
  const ownerProfileHref = getUserProfileUrl(authorPubky, currentUserPubky);

  // Override the generic bookmark toast copy so Follow / Unfollow reads as a
  // collection-specific action.
  const {
    isBookmarked,
    isLoading: isBookmarkLoading,
    isToggling,
    toggle,
  } = useBookmark(compositeId, {
    toastMessages: {
      added: ui('followed'),
      removed: ui('unfollowed'),
    },
  });

  const handleFollowToggle = () => {
    if (isBookmarkLoading || isToggling) return;
    void toggle();
  };

  // Sharing a collection = reposting the underlying post; reuse the standard
  // dialog but override its copy/icon so it reads as a collection share (title,
  // submit button matching the hero's Share button, success toast).
  const { openRepostDialog, dialogs } = usePostReplyRepostDialogs(compositeId, {
    title: ui('shareCollection'),
    submitLabel: ui('share'),
    submitIcon: StickyNote,
    successToastTitle: ui('shared'),
    isCollectionShare: true,
  });
  const handleShare = () => {
    requireAuth(openRepostDialog);
  };

  // Collection URL, built from the runtime default URL rather than
  // `window.location.origin` so the copied link is the canonical one for the
  // deployment (same source the profile links use) and stays SSR-safe.
  const collectionUrl = `${getDefaultUrl()}${getCollectionRoute(authorPubky, postId)}`;
  const { shareUrl } = useShareUrl({ title: title || ui('collection') });
  const handleCopyLink = () => {
    void shareUrl(collectionUrl);
  };

  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const handleEdit = () => requireAuth(() => setIsEditDialogOpen(true));

  // Delete flow: open confirmation → on confirm, await the commit before
  // redirecting to `/collections`. Awaiting matters: the local-first delete
  // write is async, and racing the redirect causes (a) stream queries on the
  // landing page to read stale state, and (b) for the soft-delete branch
  // (linked collections), the `[DELETED]` content marker only lands after
  // navigation, leaving the user able to navigate back to the still-rendered
  // hero and re-fire `commitDelete` (which then errors on the homeserver as
  // already-gone). `replace` so the back button doesn't return to the now-
  // deleted page. Collection-specific toast copy so the success / failure
  // toast reads as "Collection deleted" not "Post deleted".
  const router = useRouter();
  const deleteCollectionDescription = ui('areYouSureYouWantToDeleteValue1', { value1: String(title || authorPubky) });
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const { deletePost, isDeleting } = useDeletePost({
    active: deleteConfirmOpen,
    toastMessages: {
      deleted: ui('deleted'),
      deleteFailed: ui('deleteFailed'),
    },
  });
  const handleDelete = () => requireAuth(() => setDeleteConfirmOpen(true));
  const handleDeleteConfirm = async () => {
    if (!(await deletePost(compositeId))) return false;
    router.replace(APP_ROUTES.COLLECTIONS);
    return true;
  };
  // While reorder mode is active, every other owner action is disabled so the
  // hero reads as "you are reordering" — only Save order / Cancel stay live.
  const isReorderActive = reorder?.isActive ?? false;
  const [tagsExpanded, setTagsExpanded] = useState(false);
  const tagToggle = (
    <PostTagToggleButton
      postId={compositeId}
      showCount={false}
      expanded={tagsExpanded}
      onToggle={() => setTagsExpanded((prev) => !prev)}
      disabled={isOwn && (isDeleting || isReorderActive)}
    />
  );

  return (
    <Card
      ref={ttlRef}
      data-cy="collection-hero"
      className={cn(
        // `isolate` keeps the -z-10 cover inside this card's stacking context
        // (same pattern as CollectionCard). Without it the cover joins the page
        // root stacking context, where engines disagree on whether it paints
        // above or below the page background once desktop ancestors add
        // `lg:overflow-hidden` — leaving the hero blank in some browsers.
        'relative isolate gap-0 overflow-hidden rounded-md py-0',
        coverImage && 'border-transparent bg-card/40',
        className,
      )}
    >
      {coverImage && (
        <Container
          overrideDefaults
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-cover bg-center bg-no-repeat"
          style={{
            backgroundImage: `linear-gradient(to right, var(--collection-hero-cover-from) 0%, var(--collection-hero-cover-mid) 45%, var(--collection-hero-cover-to) 100%), url(${coverImage})`,
          }}
        />
      )}

      <CardContent className="flex flex-col justify-center gap-4 p-8 lg:p-12">
        {/* Title */}
        <Typography
          as="h1"
          overrideDefaults
          className="text-5xl leading-tight font-bold wrap-anywhere text-foreground lg:text-6xl"
        >
          {title}
        </Typography>

        {/* Owner + item count — mobile: count on the right; lg+: inline next to owner */}
        <Container overrideDefaults className="flex w-full items-center gap-3">
          <HeroOwner
            name={ownerName}
            fallbackSeed={authorPubky}
            avatarUrl={ownerAvatarUrl}
            isResolved={isOwnerResolved}
            size="sm"
            className="min-w-0 flex-1 gap-3 lg:flex-none"
            profileHref={ownerProfileHref}
          />
          <CollectionCountBadge count={itemCount} tone={coverImage ? 'on-cover' : 'on-card'} />
        </Container>

        {/* Description */}
        {description && (
          <Typography
            overrideDefaults
            className="max-w-3xl text-xl leading-8 font-light wrap-anywhere text-secondary-foreground lg:text-2xl"
          >
            {description}
          </Typography>
        )}

        {/* Tags */}
        <PostTagsExpandableRow
          postId={compositeId}
          expanded={tagsExpanded}
          onExpandedChange={setTagsExpanded}
          showTagToggle={false}
        />

        {/* Actions */}
        <Container overrideDefaults className="flex flex-wrap items-center gap-2">
          {isOwn ? (
            <>
              <DialogAddContent
                target={{ type: 'collection', collectionId: compositeId }}
                dataCy="collection-add-content"
                disabled={isDeleting || isReorderActive}
              />
              {/* While a delete is in flight, disable owner actions so the
                  user knows something is happening and those actions cannot race
                  an imminent route replace. */}
              <Button
                variant="secondary"
                size="icon"
                onClick={handleShare}
                disabled={isDeleting || isReorderActive}
                aria-label={ui('share')}
                data-cy="collection-hero-share-btn"
                className="lg:h-8 lg:w-auto lg:gap-1.5 lg:px-3.5 lg:text-xs"
              >
                <StickyNote className="size-4" />
                <Typography as="span" overrideDefaults className="hidden lg:inline">
                  {ui('share')}
                </Typography>
              </Button>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">
                    <Button
                      variant="secondary"
                      size="icon"
                      onClick={handleCopyLink}
                      disabled={isDeleting || isReorderActive}
                      aria-label={ui('copyLink')}
                      data-cy="collection-hero-copy-link-btn"
                    >
                      <Link className="size-4" />
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipPortal>
                  <TooltipContent variant="accent">{ui('copyLink')}</TooltipContent>
                </TooltipPortal>
              </Tooltip>
              {reorder &&
                (isReorderActive ? (
                  <>
                    <Button
                      variant="default"
                      size="icon"
                      onClick={reorder.onSave}
                      disabled={reorder.isSaving}
                      aria-label={ui('saveOrder')}
                      data-cy="collection-hero-save-order-btn"
                      className="lg:h-8 lg:w-auto lg:gap-1.5 lg:px-3.5 lg:text-xs"
                    >
                      {reorder.isSaving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                      <Typography as="span" overrideDefaults className="hidden lg:inline">
                        {ui('saveOrder')}
                      </Typography>
                    </Button>
                    <Button
                      variant="destructive-soft"
                      size="icon"
                      onClick={reorder.onCancel}
                      disabled={reorder.isSaving}
                      aria-label={ui('cancel')}
                      data-cy="collection-hero-cancel-reorder-btn"
                      className="lg:h-8 lg:w-auto lg:gap-1.5 lg:px-3.5 lg:text-xs"
                    >
                      <X className="size-4" />
                      <Typography as="span" overrideDefaults className="hidden lg:inline">
                        {ui('cancel')}
                      </Typography>
                    </Button>
                  </>
                ) : (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex">
                        <Button
                          variant="secondary"
                          size="icon"
                          onClick={() => requireAuth(reorder.onEnter)}
                          disabled={isDeleting || itemCount < 2}
                          aria-label={ui('reorder')}
                          data-cy="collection-hero-reorder-btn"
                        >
                          <Move className="size-4" />
                        </Button>
                      </span>
                    </TooltipTrigger>
                    <TooltipPortal>
                      <TooltipContent variant="accent">{ui('reorder')}</TooltipContent>
                    </TooltipPortal>
                  </Tooltip>
                ))}
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">
                    <Button
                      variant="secondary"
                      size="icon"
                      onClick={handleEdit}
                      disabled={isDeleting || isReorderActive}
                      aria-label={ui('edit')}
                      data-cy="collection-hero-edit-btn"
                    >
                      <Pencil className="size-4" />
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipPortal>
                  <TooltipContent variant="accent">{ui('edit')}</TooltipContent>
                </TooltipPortal>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">
                    <Button
                      variant="secondary"
                      size="icon"
                      onClick={handleDelete}
                      disabled={isDeleting || isReorderActive}
                      aria-label={ui('delete')}
                      data-cy="collection-hero-delete-btn"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipPortal>
                  <TooltipContent variant="accent">{ui('delete')}</TooltipContent>
                </TooltipPortal>
              </Tooltip>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleFollowToggle}
                disabled={isBookmarkLoading || isToggling}
                aria-busy={isBookmarkLoading || undefined}
                aria-label={isBookmarked ? ui('unfollow') : ui('follow')}
                data-cy="collection-hero-follow-btn"
                className="gap-2 text-xs"
              >
                {isBookmarked ? <Minus className="size-4" /> : <Plus className="size-4" />}
                {isBookmarked ? ui('unfollow') : ui('follow')}
              </Button>
              <Button
                variant="secondary"
                size="icon"
                onClick={handleShare}
                aria-label={ui('share')}
                className="lg:h-8 lg:w-auto lg:gap-1.5 lg:px-3.5 lg:text-xs"
              >
                <StickyNote className="size-4" />
                <Typography as="span" overrideDefaults className="hidden lg:inline">
                  {ui('share')}
                </Typography>
              </Button>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">
                    <Button
                      variant="secondary"
                      size="icon"
                      onClick={handleCopyLink}
                      aria-label={ui('copyLink')}
                      data-cy="collection-hero-copy-link-btn"
                    >
                      <Link className="size-4" />
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipPortal>
                  <TooltipContent variant="accent">{ui('copyLink')}</TooltipContent>
                </TooltipPortal>
              </Tooltip>
            </>
          )}
          {linksSearchUrl && !isReorderActive && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Button
                    variant="secondary"
                    size="icon"
                    onClick={() => router.push(linksSearchUrl)}
                    disabled={isDeleting}
                    aria-label={ui('searchTheLinksInThisCollection')}
                    data-cy="collection-hero-search-links-btn"
                  >
                    <TextSearch className="size-4" />
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipPortal>
                <TooltipContent variant="accent">{ui('searchItsLinks')}</TooltipContent>
              </TooltipPortal>
            </Tooltip>
          )}
          {!isReorderActive && <CollectionLayoutPicker layout={layout} onLayoutChange={onLayoutChange} />}
          {tagToggle}
        </Container>
      </CardContent>
      {dialogs}
      {isOwn && (
        <>
          <DialogEditCollection
            open={isEditDialogOpen}
            onOpenChange={setIsEditDialogOpen}
            compositeCollectionId={compositeId}
          />
          <DialogConfirmDelete
            open={deleteConfirmOpen}
            onOpenChange={setDeleteConfirmOpen}
            onConfirm={handleDeleteConfirm}
            title={ui('deleteCollection')}
            description={deleteCollectionDescription}
          />
        </>
      )}
    </Card>
  );
}
