'use client';

import React, { useEffect } from 'react';
import { CirclePlay } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { TagKind } from '@/application/tag/tag.types';
import { Card } from '@/atoms/Card/Card';
import { Container } from '@/atoms/Container/Container';
import { Image } from '@/atoms/Image/Image';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
import { Typography } from '@/atoms/Typography/Typography';
import { Video } from '@/atoms/Video/Video';
import { TIMELINE_MAX_UNPRODUCTIVE_AUTO_LOADS } from '@/config/feed';
import { useAvatarUrl } from '@/hooks/useAvatarUrl/useAvatarUrl';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll/useInfiniteScroll';
import { useIsTouchDevice } from '@/hooks/useIsTouchDevice/useIsTouchDevice';
import { useOgMetadata } from '@/hooks/useOgMetadata/useOgMetadata';
import { usePostNavigation } from '@/hooks/usePostNavigation/usePostNavigation';
import { usePostReplyRepostDialogs } from '@/hooks/usePostReplyRepostDialogs/usePostReplyRepostDialogs';
import { useRelativeTime } from '@/hooks/useRelativeTime/useRelativeTime';
import { useRemoveDeletedPost } from '@/hooks/useRemoveDeletedPost/useRemoveDeletedPost';
import { useTtlSubscription } from '@/hooks/useTtlSubscription/useTtlSubscription';
import { useUserDetails } from '@/hooks/useUserDetails/useUserDetails';
import { useViewportObserver } from '@/hooks/useViewportObserver/useViewportObserver';
import { cn, resolveUserDisplayName } from '@/libs/utils/utils';
import { parseCompositeId } from '@/models/models.utils';
import { PostHeaderTimestamp } from '@/molecules/PostHeaderTimestamp/PostHeaderTimestamp';
import { PostHeaderUserInfo } from '@/molecules/PostHeaderUserInfo/PostHeaderUserInfo';
import { PostText } from '@/molecules/PostText/PostText';
import { truncateAtWordBoundary } from '@/molecules/PostText/PostText.utils';
import { PostUnavailable } from '@/molecules/PostUnavailable/PostUnavailable';
import { ResourceMediaBlurred, useResourceMediaReveal } from '@/molecules/ResourceMediaBlurred/ResourceMediaBlurred';
import { TimelineEndMessage } from '@/molecules/Timeline/TimelineEndMessage';
import { TimelineError } from '@/molecules/Timeline/TimelineError';
import { TimelineErrorState } from '@/molecules/Timeline/TimelineErrorState';
import { TimelineLoadMore } from '@/molecules/Timeline/TimelineLoadMore';
import { TimelineStateWrapper } from '@/molecules/Timeline/TimelineStateWrapper/TimelineStateWrapper';
import { ClickableTagsList } from '../../../ClickableTagsList/ClickableTagsList';
import { PostActionsBar } from '../../../PostActionsBar/PostActionsBar';
import { PostContentBlurred } from '../../../PostContentBlurred/PostContentBlurred';
import {
  appendVisualTrailingCell,
  isVisualYouTubePlaceholderThumbnail,
  VISUAL_GRID_MAX_WIDTH_PX,
  VISUAL_TILE_ASPECT_RATIOS,
  VISUAL_TILE_COLUMN_SPANS,
} from './TimelineFeedVisual.helpers';
import { useVisualFeedTiles } from './useVisualFeedTiles';
import { useVisualLinkModeration } from './useVisualLinkModeration';
import { VisualTimelinePostsSkeleton } from './VisualTimelinePosts.skeleton';
import type {
  VisualTileImageProps,
  VisualTileLinkVideoFallbackProps,
  VisualTileLinkVideoFileProps,
  VisualTileLinkVideoProps,
  VisualTileVideoProps,
  VisualTileYouTubeThumbnailProps,
  VisualTimelinePlaceholderTileProps,
  VisualTimelinePostsProps,
  VisualTimelineRowProps,
  VisualTimelineTileOverlayProps,
  VisualTimelineTileProps,
} from './VisualTimelinePosts.types';

function stopPropagation(event: React.SyntheticEvent) {
  event.stopPropagation();
}

function VisualTileVideo({ tile, onMediaError }: VisualTileVideoProps) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const { ref, isVisible } = useViewportObserver({
    rootMargin: '300px 0px 300px 0px',
  });

  useEffect(() => {
    const videoElement = videoRef.current;
    if (!videoElement) return;

    if (!isVisible) {
      videoElement.pause();
      return;
    }

    void videoElement.play().catch(() => {
      // Autoplay can be blocked in some environments. The preview still works with user interaction.
    });
  }, [isVisible]);

  const handleTimeUpdate = () => {
    const videoElement = videoRef.current;
    if (!videoElement) return;

    if (videoElement.currentTime >= 5) {
      videoElement.currentTime = 0;
      void videoElement.play().catch(() => {
        // Ignore autoplay restarts that are blocked by the browser.
      });
    }
  };

  return (
    <Container ref={ref} overrideDefaults className="absolute inset-0">
      <Video
        ref={videoRef}
        src={tile.mainSrc}
        controls={false}
        muted
        autoPlay
        playsInline
        pauseVideo={!isVisible}
        preload="metadata"
        onTimeUpdate={handleTimeUpdate}
        onError={onMediaError}
        className={cn('h-full w-full rounded-none object-cover', onMediaError && 'bg-transparent')}
      />
    </Container>
  );
}

function VisualTileImage({ tile }: VisualTileImageProps) {
  const [currentSrc, setCurrentSrc] = React.useState(tile.previewSrc);
  const hasFallenBackToMainRef = React.useRef(tile.previewSrc === tile.mainSrc);

  useEffect(() => {
    setCurrentSrc(tile.previewSrc);
    hasFallenBackToMainRef.current = tile.previewSrc === tile.mainSrc;
  }, [tile.mainSrc, tile.previewSrc]);

  const handleError = () => {
    if (hasFallenBackToMainRef.current || tile.previewSrc === tile.mainSrc) {
      return;
    }

    hasFallenBackToMainRef.current = true;
    setCurrentSrc(tile.mainSrc);
  };

  return <Image src={currentSrc} alt={tile.attachmentName} fill className="object-cover" onError={handleError} />;
}

/** Card a link video tile shows under its media, and instead of it when the media is missing or fails. */
function VisualTileLinkVideoFallback({ hostLabel }: VisualTileLinkVideoFallbackProps) {
  return (
    <Container
      overrideDefaults
      data-testid="visual-tile-link-video-fallback"
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-muted p-4"
    >
      <CirclePlay aria-hidden="true" className="size-10 text-muted-foreground" />
      {hostLabel ? (
        <Typography as="span" size="sm" className="max-w-full truncate text-muted-foreground">
          {hostLabel}
        </Typography>
      ) : null}
    </Container>
  );
}

/**
 * Tries the sharp `hq720` thumbnail, then `mqdefault`, from the app's image route. A missing one is a
 * 404 there (i.ytimg's own answer), reported as an error; i.ytimg's 120x90 placeholder, should one come
 * through as a load, counts as missing too, so both move on. The image stays transparent until a real
 * thumbnail has loaded, leaving the fallback card visible until then.
 */
function VisualTileYouTubeThumbnail({ tile, onUnavailable }: VisualTileYouTubeThumbnailProps) {
  const [currentSrc, setCurrentSrc] = React.useState(tile.previewSrc);
  const [isLoaded, setIsLoaded] = React.useState(false);

  const handleMissing = () => {
    if (currentSrc === tile.mainSrc) {
      onUnavailable();
      return;
    }

    setCurrentSrc(tile.mainSrc);
  };

  const handleLoad = (event: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth, naturalHeight } = event.currentTarget;
    if (!naturalWidth || !naturalHeight || isVisualYouTubePlaceholderThumbnail(naturalWidth, naturalHeight)) {
      handleMissing();
      return;
    }

    setIsLoaded(true);
  };

  return (
    <>
      <Image
        // A fresh element per candidate, so a late load event from the previous one is dropped.
        key={currentSrc}
        src={currentSrc}
        alt=""
        fill
        referrerPolicy="no-referrer"
        className={cn('object-cover transition-opacity duration-200', !isLoaded && 'opacity-0')}
        onLoad={handleLoad}
        onError={handleMissing}
      />
      {isLoaded ? (
        <CirclePlay
          aria-hidden="true"
          data-testid="visual-tile-play-badge"
          className="pointer-events-none absolute inset-0 m-auto size-12 text-white drop-shadow-md"
        />
      ) : null}
    </>
  );
}

/**
 * A direct video file plays only once the server's guarded preview reports a video, the gate
 * GenericPreview applies in List: the og-metadata route resolves the host on every redirect hop
 * and answers a private address with a non-video fallback, so a link that names or resolves to
 * the viewer's own network keeps the card. Until then, and for anything else, the card stays.
 */
function VisualTileLinkVideoFile({ tile, onMediaError }: VisualTileLinkVideoFileProps) {
  const { metadata } = useOgMetadata(tile.mainSrc);

  if (metadata?.type !== 'video') {
    return null;
  }

  return <VisualTileVideo tile={tile} onMediaError={onMediaError} />;
}

/**
 * Media for a post whose video is a link: the fallback card first, then the
 * YouTube thumbnail or the video file on top of it. Vimeo has no thumbnail
 * without an API request, so it keeps the card.
 *
 * The thumbnail or file is the link's media, so it waits for the link's moderation, read as the List and
 * Cards layouts read it (`useVisualLinkModeration`): while the tags are read the card stays and nothing is
 * asked for (no thumbnail from the image route, no preview of the file, no file); a link the moderator
 * tagged shows blurred as a moderated post's tile does, the whole tile and no hover overlay, and a tap
 * reveals it (never opening the post), on its cards too. Revealed from there, the focus moves to the tile
 * (`focusTarget`), the control the media is part of: Enter opens the post, and after a keyboard reveal
 * (not a pointer or touch tap) its ring shows.
 */
function VisualTileLinkVideo({ tile, linkVideo, isOnScreen, overlay, focusTarget }: VisualTileLinkVideoProps) {
  const [hasMediaFailed, setHasMediaFailed] = React.useState(false);
  const { status, reveal } = useResourceMediaReveal(
    useVisualLinkModeration(tile.mainSrc ? linkVideo : null, isOnScreen),
    focusTarget,
  );

  const handleMediaFailed = () => {
    setHasMediaFailed(true);
  };

  if (status === 'blurred') {
    return (
      <ResourceMediaBlurred status={status} onReveal={reveal} className="absolute inset-0 size-full rounded-none" />
    );
  }

  return (
    <>
      <VisualTileLinkVideoFallback hostLabel={linkVideo.hostLabel} />
      {status !== 'clear' || hasMediaFailed || !tile.mainSrc ? null : linkVideo.provider === 'youtube' ? (
        <VisualTileYouTubeThumbnail tile={tile} onUnavailable={handleMediaFailed} />
      ) : (
        <VisualTileLinkVideoFile tile={tile} onMediaError={handleMediaFailed} />
      )}
      {overlay}
    </>
  );
}

function VisualTimelineTileOverlay({ tile, size, onReplyClick, onRepostClick }: VisualTimelineTileOverlayProps) {
  const userId = parseCompositeId(tile.postId).pubky;
  const { userDetails } = useUserDetails(userId);
  const avatarUrl = useAvatarUrl(userDetails);
  const { formatRelativeTime } = useRelativeTime();
  const indexedAt = new Date(tile.indexedAt);
  const [tagsExpanded, setTagsExpanded] = React.useState(false);
  const isCompact = size === 'square';
  const trimmedContent = tile.content.trim();
  const limit = isCompact ? 120 : size === 'wide' ? 260 : 180;
  const truncatedContent = trimmedContent ? truncateAtWordBoundary(trimmedContent, limit) : trimmedContent;

  return (
    <Container
      overrideDefaults
      className={cn(
        'pointer-events-none absolute inset-0 flex flex-col justify-between bg-[linear-gradient(180deg,rgba(5,5,10,0.58)_0%,rgba(5,5,10,0.72)_100%)] opacity-0 backdrop-blur-[3px] transition-opacity duration-200 group-focus-within:opacity-100 group-hover:opacity-100',
        isCompact ? 'p-4' : 'p-5',
      )}
    >
      <Container
        overrideDefaults
        className="pointer-events-none group-focus-within:pointer-events-auto group-hover:pointer-events-auto"
      >
        <Container
          overrideDefaults
          data-testid="visual-overlay-content-stack"
          className={cn('flex flex-col gap-4', isCompact ? 'max-h-44' : 'max-h-56')}
        >
          <Container overrideDefaults className="flex items-start justify-between gap-4">
            <Container overrideDefaults className="min-w-0 flex-1">
              {userDetails ? (
                <PostHeaderUserInfo
                  userId={userId}
                  userName={resolveUserDisplayName(userDetails)}
                  status={userDetails.status}
                  avatarUrl={avatarUrl}
                />
              ) : (
                <Container overrideDefaults className="flex items-center gap-2">
                  <Skeleton className="size-6 rounded-full bg-white/20" />
                  <Skeleton className="h-3 w-20 rounded-md bg-white/20" />
                </Container>
              )}
            </Container>

            <Container overrideDefaults className="shrink-0 pt-0.5 [&_span]:text-white/70 [&_svg]:text-white/70">
              <PostHeaderTimestamp timeAgo={formatRelativeTime(indexedAt)} indexedAt={indexedAt} />
            </Container>
          </Container>

          {truncatedContent ? (
            <Container overrideDefaults className={cn('overflow-hidden', isCompact ? 'max-h-[84px]' : 'max-h-[96px]')}>
              <PostText
                content={truncatedContent}
                className={cn(
                  'text-white [&_*]:text-white [&_blockquote]:border-white/30 [&_button]:text-white [&_button]:hover:text-white/80',
                  isCompact ? 'text-sm leading-5' : 'text-base leading-6',
                )}
              />
            </Container>
          ) : null}
        </Container>
      </Container>

      <Container
        overrideDefaults
        onClick={stopPropagation}
        onPointerDown={stopPropagation}
        className={cn(
          'pointer-events-none w-full group-focus-within:pointer-events-auto group-hover:pointer-events-auto',
          isCompact ? 'mt-4 flex flex-col gap-4' : 'mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-4',
        )}
      >
        <ClickableTagsList
          taggedId={tile.postId}
          taggedKind={TagKind.POST}
          showCount={true}
          showInput={tagsExpanded}
          showAddButton={!tagsExpanded}
          addMode={true}
          maxTags={isCompact ? 3 : 4}
          className={cn('text-white', isCompact ? 'max-w-full' : 'min-w-0 flex-1')}
        />

        <PostActionsBar
          postId={tile.postId}
          variant="visual"
          onTagClick={() => setTagsExpanded((previousValue) => !previousValue)}
          onReplyClick={onReplyClick}
          onRepostClick={onRepostClick}
          className={cn(isCompact ? 'justify-start' : 'shrink-0 justify-end')}
        />
      </Container>
    </Container>
  );
}

function VisualTimelineTile({ tile, size, onNavigate }: VisualTimelineTileProps) {
  const ui = useTranslations('VisualTimelinePosts');
  const { ref, isVisible } = useTtlSubscription({ type: 'post', id: tile.postId });
  // The tile itself: where the focus goes after a reveal from its link's blurred place.
  const tileRef = React.useRef<HTMLElement | null>(null);
  const isTouchDevice = useIsTouchDevice();
  const { openReplyDialog, openRepostDialog, dialogs } = usePostReplyRepostDialogs(tile.postId);
  // The post's text and actions on hover; a link video tile leaves it out while its link is blurred.
  const overlay = isTouchDevice ? null : (
    <VisualTimelineTileOverlay
      tile={tile}
      size={size}
      onReplyClick={openReplyDialog}
      onRepostClick={openRepostDialog}
    />
  );

  const handleNavigate = () => {
    onNavigate(tile.postId);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    // A key still held from the reveal that moved the focus here opens nothing.
    if (event.repeat) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleNavigate();
    }
  };

  return (
    <>
      <Container
        ref={(node) => {
          ref(node);
          tileRef.current = node;
        }}
        overrideDefaults
        role="button"
        tabIndex={0}
        data-cy="visual-feed-tile"
        aria-label={ui('openPostPostid', { postId: String(tile.postId) })}
        onClick={handleNavigate}
        onKeyDown={handleKeyDown}
        className="group relative size-full cursor-pointer overflow-hidden rounded-md border border-white/10 bg-black focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
        style={{ aspectRatio: VISUAL_TILE_ASPECT_RATIOS[size] }}
      >
        {tile.isBlurred ? (
          <PostContentBlurred postId={tile.postId} className="h-full rounded-none" />
        ) : tile.linkVideo ? (
          <VisualTileLinkVideo
            tile={tile}
            linkVideo={tile.linkVideo}
            isOnScreen={isVisible}
            overlay={overlay}
            focusTarget={tileRef}
          />
        ) : (
          <>
            {tile.mediaKind === 'video' ? <VisualTileVideo tile={tile} /> : <VisualTileImage tile={tile} />}
            {overlay}
          </>
        )}
      </Container>

      {dialogs}
    </>
  );
}

/**
 * Deleted / not-found collection items keep their mosaic slot as a card-surface
 * placeholder — the same PostUnavailable copy Grid and List show — so item
 * counts stay consistent across layouts. Clickable like the Grid/List cards
 * (navigates to the post page); no hover overlay or post actions. Owners get
 * the same Remove CTA as Grid/List (`useRemoveDeletedPost` gates it); like the
 * media tiles' hover overlay, the button lives inside the clickable tile and
 * stops propagation itself.
 */
function VisualTimelinePlaceholderTile({ tile, size, onNavigate }: VisualTimelinePlaceholderTileProps) {
  const postUnavailableText = useTranslations('PostUnavailable');
  const removal = useRemoveDeletedPost(tile.postId);

  const handleNavigate = () => {
    onNavigate(tile.postId);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleNavigate();
    }
  };

  return (
    <Card
      role="button"
      tabIndex={0}
      data-cy="visual-feed-placeholder-tile"
      onClick={handleNavigate}
      onKeyDown={handleKeyDown}
      className="flex size-full cursor-pointer items-center justify-center rounded-md py-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      style={{ aspectRatio: VISUAL_TILE_ASPECT_RATIOS[size] }}
    >
      <PostUnavailable
        message={tile.placeholderKind === 'deleted' ? postUnavailableText('deleted') : postUnavailableText('notFound')}
        removeDataCy={tile.placeholderKind === 'deleted' ? 'post-deleted-remove-btn' : 'post-missing-remove-btn'}
        onRemove={removal.canRemove ? () => void removal.remove() : undefined}
        isRemoving={removal.isRemoving}
      />
    </Card>
  );
}

function VisualTimelineRow({ cell, onNavigate, trailingSlot }: VisualTimelineRowProps) {
  return (
    <Container
      overrideDefaults
      // Anchor for focusAdjacentGridItem: mosaic tiles are `role="button"`, not
      // `[role="article"]` cards, so the Remove CTA's focus hand-off climbs to
      // this cell instead.
      data-grid-item
      className="min-w-0"
      style={{
        gridColumn: `span ${VISUAL_TILE_COLUMN_SPANS[cell.size]} / span ${VISUAL_TILE_COLUMN_SPANS[cell.size]}`,
      }}
    >
      {cell.isTrailingSlot ? (
        <Container overrideDefaults style={{ aspectRatio: VISUAL_TILE_ASPECT_RATIOS[cell.size] }}>
          {trailingSlot}
        </Container>
      ) : cell.isSpacer || !cell.tile ? (
        <Container
          overrideDefaults
          aria-hidden="true"
          className="rounded-md border border-dashed border-white/10 bg-white/[0.03]"
          style={{ aspectRatio: VISUAL_TILE_ASPECT_RATIOS[cell.size] }}
        />
      ) : cell.tile.placeholderKind ? (
        <VisualTimelinePlaceholderTile tile={cell.tile} size={cell.size} onNavigate={onNavigate} />
      ) : (
        <VisualTimelineTile tile={cell.tile} size={cell.size} onNavigate={onNavigate} />
      )}
    </Container>
  );
}

export function VisualTimelinePosts({
  postIds,
  loading,
  loadingMore,
  error,
  hasMore,
  loadMore,
  emptyState,
  trailingSlot,
  hiddenItemsNotice,
  showEndMessage = true,
  showUnavailablePosts = false,
}: VisualTimelinePostsProps) {
  const { navigateToPost } = usePostNavigation();
  const { rows, tiles, hiddenPostCount, hasPendingSnapshot, hasPendingTiles, hasPendingFiles, hasPendingPostDetails } =
    useVisualFeedTiles({
      postIds,
      hasMore,
      showUnavailablePosts,
    });
  const hasRows = rows.length > 0;
  // Loaded ids whose rows are still unresolved. Before the tile snapshot's first emission
  // empty rows say nothing about those ids, so the skeleton holds and nothing loads (a
  // Grid→Visual switch of a partially-paged collection with cached tiles would otherwise
  // fetch a page it may not need). Once it has emitted and more pages exist, the wrapper's
  // empty-but-`hasMore` state owns the case: it keeps the skeleton beside the children, so
  // the sentinel below the empty mosaic requests the next page under the unproductive-load
  // budget and the manual Load more replaces the skeleton once it is spent (#2538). Only an
  // exhausted stream waits here for the pending probes to settle, so the filtered empty
  // state never shows before the pipeline has had its say.
  const isResolvingInitialRows =
    !error &&
    postIds.length > 0 &&
    !hasRows &&
    (hasPendingSnapshot || (!hasMore && (loadingMore || hasPendingTiles || hasPendingFiles || hasPendingPostDetails)));
  const isInitialLoading = loading || isResolvingInitialRows;

  // The sentinel owns every automatic load, including the backfill of a stream whose loaded
  // ids yield no tile yet (a text-only profile, a text-heavy custom feed, a content filter
  // that drops every post's media): a separate effect used to chain `loadMore` there outside
  // the budget, page after page, until the stream ended or a tile appeared (#2538). A
  // fully-filtered stream region leaves postIds itself empty — the sentinel stays armed
  // there too, so load rounds keep chaining toward the first visible posts, within the
  // budget of rounds that grow nothing; past it the manual Load more below takes over (#2523).
  // The budget measures mosaic progress, not ids: with content set to All a page of
  // text-only posts grows `postIds` while the tile pipeline drops every one of them, and a
  // budget keyed on ids would keep resetting (#2523). It counts every tile the pipeline
  // tracks — packed into a row, buffered for the next row, or still probing — so a page
  // whose tiles are unsettled already counts as progress. The pending flags must not gate
  // the observer: `hasPendingFiles` stays set for good once an attachment Nexus no longer
  // returns (no not-found marker is written), which would freeze the feed with neither
  // auto-loading nor the manual Load more; tiles and post details settle, and gating on
  // them would hold every load behind a slow probe, which dev never did.
  const { sentinelRef, isStalled, resumeAutoLoad } = useInfiniteScroll({
    onLoadMore: loadMore,
    hasMore,
    isLoading: loadingMore || isInitialLoading,
    threshold: 3000,
    debounceMs: 20,
    itemCount: tiles.length,
    maxUnproductiveLoads: TIMELINE_MAX_UNPRODUCTIVE_AUTO_LOADS,
  });

  const showFilteredEmptyState =
    !loading &&
    !error &&
    postIds.length > 0 &&
    !hasRows &&
    !hasMore &&
    !loadingMore &&
    !hasPendingSnapshot &&
    !hasPendingTiles &&
    !hasPendingFiles &&
    !hasPendingPostDetails;

  // The CTA lives outside the raw tile rows so it never satisfies or suppresses
  // the backfill/empty logic above — it is appended for display only.
  const displayRows = trailingSlot != null ? appendVisualTrailingCell(rows) : rows;
  const showHiddenNotice = hiddenItemsNotice != null && hiddenPostCount > 0;
  const hasExtras = trailingSlot != null || showHiddenNotice;
  // Beside a trailing slot an empty mosaic still renders, so a failed load is
  // reported there instead of the empty state.
  const trailingSlotError = postIds.length === 0 && trailingSlot != null ? error : null;
  const showEmptyStateWithTrailingSlot =
    postIds.length === 0 && trailingSlot != null && emptyState != null && !trailingSlotError;

  return (
    <TimelineStateWrapper
      loading={isInitialLoading}
      error={error}
      hasItems={(hasRows && !showFilteredEmptyState) || hasExtras}
      hasMore={hasMore}
      stalled={isStalled}
      loadingComponent={<VisualTimelinePostsSkeleton />}
      emptyComponent={emptyState}
    >
      {!showFilteredEmptyState || hasExtras ? (
        <Container data-cy="visual-feed-container">
          <Container
            overrideDefaults
            className="mx-auto flex w-full flex-col gap-6"
            style={{ maxWidth: `${VISUAL_GRID_MAX_WIDTH_PX}px` }}
          >
            {trailingSlotError ? <TimelineErrorState message={trailingSlotError} /> : null}
            {showEmptyStateWithTrailingSlot ? emptyState : null}

            {showHiddenNotice ? hiddenItemsNotice : null}

            {displayRows.map((row) => (
              <Container key={row.key} overrideDefaults className="grid grid-cols-12 gap-6">
                {row.cells.map((cell) => (
                  <VisualTimelineRow
                    key={cell.key}
                    cell={cell}
                    onNavigate={navigateToPost}
                    trailingSlot={trailingSlot}
                  />
                ))}
              </Container>
            ))}

            {error && postIds.length > 0 && <TimelineError message={error} />}

            {showEndMessage && !hasMore && !loadingMore && rows.length > 0 && <TimelineEndMessage />}

            {hasMore && isStalled && !loadingMore && <TimelineLoadMore onLoadMore={resumeAutoLoad} />}

            {/* Infinite-scroll sentinel — only mounted (and given height) while there are
                more posts to observe for and auto-loading is not stalled, mirroring
                TimelineCardsPosts. Once the feed is fully loaded the observer detaches, so
                rendering it would just leave dead space below the mosaic. */}
            {hasMore && !isStalled && <Container overrideDefaults className="h-5" ref={sentinelRef} />}
          </Container>
        </Container>
      ) : null}
    </TimelineStateWrapper>
  );
}
