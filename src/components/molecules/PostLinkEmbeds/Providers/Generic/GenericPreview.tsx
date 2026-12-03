'use client';

import { useState } from 'react';
import { Globe } from 'lucide-react';
import { Audio } from '@/atoms/Audio/Audio';
import { Container } from '@/atoms/Container/Container';
import { Image } from '@/atoms/Image/Image';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { Video } from '@/atoms/Video/Video';
import { isPinakesConfigured, PINAKES_SLOW_READ_MS } from '@/config/pinakes';
import { useOgMetadata } from '@/hooks/useOgMetadata/useOgMetadata';
import { usePinakesCard } from '@/hooks/usePinakesCard/usePinakesCard';
import { useViewportObserver } from '@/hooks/useViewportObserver/useViewportObserver';
import { fileNameFromUrl } from '@/libs/file/inlineMediaKind';
import { getImageRetryUrl, getLinkImageUrl, getResourceImageUrl } from '@/libs/image/resourceImage';
import { cn } from '@/libs/utils/utils';
import {
  getDisplayLink,
  getHttpUrl,
  getLinkHost,
  getResourceStatus,
  getResourceTarget,
} from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceLinkCard } from '@/molecules/ResourceCard/ResourceLinkCard';
import { ResourceMediaBlurred, useResourceMediaReveal } from '@/molecules/ResourceMediaBlurred/ResourceMediaBlurred';
import {
  ResourceModerationScope,
  useHasResourceModerationScope,
  useResourceMediaModeration,
} from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { PlayOnPill, PlayOnPillPlaceholder } from '@/molecules/ResourcePlayer/ResourcePlayerControls';
import { PinakesStatus } from '@/services/pinakes/pinakes.types';
import { GenericPreviewSkeleton } from './GenericPreview.skeleton';
import { useSlowRead } from './useSlowRead';

interface GenericPreviewProps {
  url: string;
}

/**
 * Generic website preview component using SWR for caching
 * Fetches OpenGraph metadata via /api/og-metadata
 *
 * Its image, an image file's and a media file's player wait for a tap when the link is moderated: by the
 * resource around it (`ResourceModerationProvider`, e.g. `GenericResourcePreview`), else by the link's own
 * tags, read once the preview is on screen (`ResourceModerationScope` on `getResourceTarget`'s link). A
 * moderated post hides its link previews itself (`PostContentBlurred`).
 */
export function GenericPreview({ url }: GenericPreviewProps) {
  const hasScope = useHasResourceModerationScope();
  const { ref, isVisible } = useViewportObserver({ rootMargin: '0px' });
  // The preview's own read (shared): a link with no preview renders nothing, no box around it either.
  const { metadata, isLoading, error } = useOgMetadata(url);
  if (hasScope || (!isLoading && (error || !metadata))) return <GenericPreviewContent url={url} />;
  const target = getResourceTarget(null, url);
  return (
    <Container overrideDefaults ref={ref} className="min-w-0">
      <ResourceModerationScope uri={target.uri} spellings={target.spellings} isOnScreen={isVisible}>
        <GenericPreviewContent url={url} />
      </ResourceModerationScope>
    </Container>
  );
}

function GenericPreviewContent({ url }: GenericPreviewProps) {
  const { metadata, isLoading, error } = useOgMetadata(url);
  if (isLoading) {
    return <GenericPreviewSkeleton />;
  }
  if (error || !metadata) {
    return null;
  }
  const { url: displayUrl, title, image, type } = metadata;
  if (type === 'image') return <ImageFilePreview url={url} />;
  if (type === 'video' || type === 'audio') return <MediaPreview url={url} type={type} />;
  return <WebsitePreview url={url} displayUrl={displayUrl} title={title} image={image} />;
}

interface WebsitePreviewProps {
  url: string;
  displayUrl: string;
  title?: string | null;
  image?: string | null;
}

const WEBSITE_PANEL_CLASS = 'justify-between gap-6 rounded-md bg-embed p-6 lg:flex-row @max-xl/grid:flex-col!';
const WEBSITE_IMAGE_CLASS = 'h-25 w-45 shrink-0';

/**
 * A website's preview, the whole panel its link. A moderated link's image waits for a tap in its place
 * (`useResourceMediaModeration`); that place is a button of its own, so meanwhile only the text is the
 * link, never a button inside it. Revealed from there, the focus moves to the image.
 */
function WebsitePreview({ url, displayUrl, title, image }: WebsitePreviewProps) {
  const moderation = useResourceMediaReveal<HTMLImageElement>(useResourceMediaModeration());
  const text = (
    <Container className="gap-y-2">
      {title && (
        <Typography size="lg" className="wrap-break-word">
          {title}
        </Typography>
      )}

      <Container className="flex-row items-center gap-x-1">
        <Globe size={13} className="shrink-0 text-muted-foreground" />

        <Typography
          size="sm"
          className="max-w-50 overflow-hidden font-medium text-ellipsis whitespace-nowrap text-muted-foreground sm:max-w-none sm:whitespace-normal"
        >
          {displayUrl}
        </Typography>
      </Container>
    </Container>
  );
  if (image && moderation.status !== 'clear') {
    return (
      <Container data-testid="generic-website-preview" className={WEBSITE_PANEL_CLASS}>
        <Link href={url} className="min-w-0">
          {text}
        </Link>
        <ResourceMediaBlurred
          status={moderation.status}
          onReveal={moderation.reveal}
          compact
          className={WEBSITE_IMAGE_CLASS}
        />
      </Container>
    );
  }
  return (
    <Link data-testid="generic-website-preview" href={url}>
      <Container className={WEBSITE_PANEL_CLASS}>
        {text}

        {image && (
          <Image
            {...moderation.mediaProps}
            // From the app's image route: the preview's image only, never asked from its host.
            src={getLinkImageUrl(url, image) ?? ''}
            alt="Website social image"
            width={180}
            height={100}
            onError={(e: React.SyntheticEvent<HTMLImageElement, Event>) => {
              e.currentTarget.style.display = 'none';
            }}
            className={cn(WEBSITE_IMAGE_CLASS, 'rounded-md object-cover object-center outline-none')}
          />
        )}
      </Container>
    </Link>
  );
}

/**
 * A link straight to an image file, with nothing asked from its host: Pinakes is asked to read the
 * link once it is on screen (`usePinakesCard`'s `resolveOnView`), which makes an image's card whose
 * image is the file, and the image shows from the app's image route as any card's
 * (`?uri=<link>&src=<image>`), asked once more after a failed answer. With no card (Pinakes unset
 * or not reading it), or an image the route cannot serve, the link shows as a finished card
 * (`ResourceLinkCard`: the file's name and site), never as bare text.
 */
function ImageFilePreview({ url }: { url: string }) {
  const { ref, isVisible } = useViewportObserver({ rootMargin: '0px' });
  return (
    <Container overrideDefaults ref={ref} className="min-w-0" data-testid="image-file">
      <ImageFileCard url={url} isOnScreen={isVisible} />
    </Container>
  );
}

function ImageFileCard({ url, isOnScreen }: { url: string; isOnScreen: boolean }) {
  const { data, isLoading, isResolving } = usePinakesCard(isPinakesConfigured() ? url : null, {
    recheck: isOnScreen,
    resolveOnView: isOnScreen,
  });
  const isReading = isLoading || Boolean(isResolving);
  const isSlow = useSlowRead(url, isReading, PINAKES_SLOW_READ_MS);
  const [failures, setFailures] = useState(0);
  const moderation = useResourceMediaReveal<HTMLImageElement>(useResourceMediaModeration());
  // A settled card's image: the route serves no image of a card Pinakes is still reading.
  const image = data && getResourceStatus(data.status) !== PinakesStatus.PENDING ? getHttpUrl(data.image) : null;
  const routeImage = data && image ? getResourceImageUrl(data.uri, image) : null;
  if (isReading && !isSlow) return <GenericPreviewSkeleton />;
  // The link card holds its own image back (`ResourceMediaGate`).
  if (!routeImage || failures > 1) {
    return <ResourceLinkCard url={url} title={getFileName(url)} typeLabel="Image" keepFrame />;
  }
  // A moderated image waits for a tap at the preview's width, with nothing asked from the image route; while
  // its tags are read nothing holds its place (its height is the image's own, not known before it loads).
  if (moderation.status === 'pending') return null;
  if (moderation.status === 'blurred') {
    return (
      <ResourceMediaBlurred
        status={moderation.status}
        onReveal={moderation.reveal}
        className="aspect-video w-full"
        data-testid="image-file-blurred"
      />
    );
  }
  return (
    <Link overrideDefaults href={url}>
      <Image
        src={failures > 0 ? getImageRetryUrl(routeImage) : routeImage}
        alt="Image preview"
        data-testid="image-file-preview"
        {...moderation.mediaProps}
        onError={() => setFailures((count) => count + 1)}
        className="w-full rounded-md object-contain outline-none"
      />
    </Link>
  );
}

/** A file link's name (the media helpers read `https:` links only: an `http:` link's from its `https:` form). */
function getFileName(url: string): string {
  return fileNameFromUrl(url.replace(/^http:/i, 'https:')) ?? getDisplayLink(url);
}

/**
 * A video or audio file the link is: the link as a finished card from the app's origin
 * (`ResourceLinkCard`: the file's kind, site and name) with Play in its header; nothing is asked
 * from the file's site until that press, which loads the player inside the card, started by it. The
 * same pill closes it, back to the card. While the file's tags are read, Play's place is held (the header
 * does not move). A moderated file has no Play: its player's place shows blurred (`ResourceLinkCard`'s
 * gate), and a tap there is the press, the player loading in that place once it is revealed, the focus
 * moving to it. Playing, it is the browser's media session (the file's name and site); a video offers the
 * app's picture-in-picture control once it has played.
 */
function MediaPreview({ url, type }: { url: string; type: 'video' | 'audio' }) {
  const [isOpen, setIsOpen] = useState(false);
  const { status } = useResourceMediaModeration();
  const site = getLinkHost(url) ?? url;
  const name = getFileName(url);
  // The lock screen and the media notification name it as the card does: the file's name and site.
  const mediaSession = { title: name, artist: site };
  const player =
    type === 'video' ? (
      <Video
        src={url}
        autoPlay
        mediaSession={mediaSession}
        pictureInPicture
        boxClassName="w-full"
        className="w-full cursor-auto object-contain"
      />
    ) : (
      <Audio src={url} autoPlay mediaSession={mediaSession} className="cursor-auto" />
    );
  return (
    <Container overrideDefaults className="min-w-0" data-testid="media-preview" data-type={type}>
      <ResourceLinkCard
        url={url}
        title={name}
        typeLabel={type === 'video' ? 'Video' : 'Audio'}
        keepFrame
        headerControl={
          status === 'pending' ? (
            <PlayOnPillPlaceholder uri={url} />
          ) : status === 'clear' ? (
            <PlayOnPill
              uri={url}
              isOpen={isOpen}
              label={isOpen ? `Close ${name}` : `Play ${name} on ${site}`}
              text="Play"
              aria-expanded={isOpen}
              onClick={() => setIsOpen(!isOpen)}
              data-testid="show-embed"
            />
          ) : undefined
        }
        isAudioPlayer={type === 'audio'}
        // The reveal from the blurred place opens the player there, as Play would.
        onRevealPlayer={() => setIsOpen(true)}
        player={
          isOpen || status === 'blurred' ? (
            <Container overrideDefaults data-testid="media-preview-player" className="min-w-0">
              {isOpen && player}
            </Container>
          ) : undefined
        }
      />
    </Container>
  );
}
