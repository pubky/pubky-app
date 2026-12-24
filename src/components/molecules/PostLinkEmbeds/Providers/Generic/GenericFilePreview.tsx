'use client';

import { type ReactNode, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Audio } from '@/atoms/Audio/Audio';
import { Container } from '@/atoms/Container/Container';
import { Image } from '@/atoms/Image/Image';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { isPinakesConfigured, PINAKES_SLOW_READ_MS } from '@/config/pinakes';
import { usePinakesCard } from '@/hooks/usePinakesCard/usePinakesCard';
import { useViewportObserver } from '@/hooks/useViewportObserver/useViewportObserver';
import { fileNameFromUrl } from '@/libs/file/inlineMediaKind';
import { getImageRetryUrl, getResourceImageUrl } from '@/libs/image/resourceImage';
import { foldWebLink } from '@/libs/post/externalParent';
import { useIsRecentPost } from '@/molecules/PostLinkEmbeds/RecentPostContext';
import { PlayOnPill } from '@/molecules/ResourceCard/PlayOnPill';
import {
  getDisplayLink,
  getHttpUrl,
  getLinkHost,
  getResourceStatus,
} from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceLinkCard } from '@/molecules/ResourceCard/ResourceLinkCard';
import { ResourceCardSkeleton } from '@/molecules/ResourceCardSkeleton/ResourceCardSkeleton';
import {
  ResourceMediaBlurred,
  useForgetPressOnBlur,
  useResourceMediaReveal,
} from '@/molecules/ResourceMediaBlurred/ResourceMediaBlurred';
import { useResourceMediaModeration } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { PlayOnPillPlaceholder } from '@/molecules/ResourcePlayer/ResourcePlayerControls';
import { VideoWithPictureInPicture } from '@/molecules/VideoWithPictureInPicture/VideoWithPictureInPicture';
import { PinakesStatus } from '@/services/pinakes/pinakes.types';
import { GenericPreviewSkeleton } from './GenericPreview.skeleton';
import { useSlowRead } from './useSlowRead';

/**
 * A link straight to an image file, with nothing asked from its host: Pinakes is asked to read the
 * link once it is on screen (`usePinakesCard`'s `resolveOnView`; its card read again while on
 * screen, `recheck`, a link it does not know only in a recent post, while Pinakes reads it on
 * request, or once it answered that ask with a card), which makes an image's card whose image is
 * the file, and the image shows from the app's image route as any card's
 * (`?uri=<link>&src=<image>`), asked once more after a failed answer. With no card (Pinakes unset
 * or not reading it), a card whose image is another one (`isFileImage`: a page's preview image is not
 * the file), or an image the route cannot serve, the link shows as a finished card with
 * Show in its header (`ImageFileLinkCard`), never as bare text. With `actions` (a list's item) the image
 * from the route shows in that card too, under its title, and the card is closed by them; while the card
 * is read, the skeleton shows the link and them.
 */
export function ImageFilePreview({ url, actions }: { url: string; actions?: ReactNode }) {
  const { ref, isVisible } = useViewportObserver({ rootMargin: '0px' });
  return (
    <Container overrideDefaults ref={ref} className="min-w-0" data-testid="image-file">
      <ImageFileCard url={url} isOnScreen={isVisible} actions={actions} />
    </Container>
  );
}

function ImageFileCard({ url, isOnScreen, actions }: { url: string; isOnScreen: boolean; actions?: ReactNode }) {
  const previewText = useTranslations('GenericPreview');
  const fileText = useTranslations('GenericFilePreview');
  const isRecent = useIsRecentPost();
  const { data, isLoading, isResolving } = usePinakesCard(isPinakesConfigured() ? url : null, {
    recheck: isOnScreen,
    recent: isRecent,
    resolveOnView: isOnScreen,
  });
  const isReading = isLoading || Boolean(isResolving);
  const isSlow = useSlowRead(url, isReading, PINAKES_SLOW_READ_MS);
  const [failures, setFailures] = useState(0);
  // A settled card's image: the route serves no image of a card Pinakes is still reading.
  const image = data && getResourceStatus(data.status) !== PinakesStatus.PENDING ? getHttpUrl(data.image) : null;
  const routeImage = data && image && isFileImage(image, url, data.uri) ? getResourceImageUrl(data.uri, image) : null;
  const moderation = useResourceMediaReveal<HTMLImageElement>(useResourceMediaModeration(), undefined, routeImage);
  // A list's item keeps its footer while the card is read, as while the link's preview was.
  if (isReading && !isSlow)
    return actions ? <ResourceCardSkeleton link={url} actions={actions} /> : <GenericPreviewSkeleton />;
  // The link card holds its own image back (`ResourceMediaGate`), and the image its press shows.
  if (!routeImage || failures > 1) return <ImageFileLinkCard url={url} actions={actions} />;
  // A moderated image waits for a tap at the preview's width, with nothing asked from the image route; while
  // its tags are read the skeleton stays, as while its card was read, so its place does not close and open.
  if (moderation.status === 'pending') {
    return actions ? <ResourceCardSkeleton link={url} actions={actions} /> : <GenericPreviewSkeleton />;
  }
  const shown =
    moderation.status === 'blurred' ? (
      <ResourceMediaBlurred
        status={moderation.status}
        onReveal={moderation.reveal}
        className="aspect-video w-full"
        data-testid="image-file-blurred"
      />
    ) : (
      <Link overrideDefaults href={url}>
        <Image
          src={failures > 0 ? getImageRetryUrl(routeImage) : routeImage}
          alt={previewText('imagePreview')}
          data-testid="image-file-preview"
          {...moderation.mediaProps}
          onError={() => setFailures((count) => count + 1)}
          className="w-full rounded-md object-contain outline-none"
        />
      </Link>
    );
  if (!actions) return shown;
  return (
    <ResourceLinkCard
      url={url}
      title={getFileName(url)}
      typeLabel={fileText('image')}
      keepFrame
      player={shown}
      actions={actions}
    />
  );
}

/**
 * Whether a card's `image` is the file the link is: the link as written, or the card's own link (what
 * Pinakes read for it: the `https:` form of an `http:` link, where it redirects), as every writer folds
 * them (`foldWebLink`). Any other image (a page's `og:image`) is not the file's preview.
 */
function isFileImage(image: string, url: string, cardUri: string): boolean {
  const folded = foldWebLink(image);
  return folded !== null && (folded === foldWebLink(url) || folded === foldWebLink(cardUri));
}

/**
 * An image file's link the app's image route has no image for: the link as a finished card from the
 * app's origin (`ResourceLinkCard`: its kind, site and name) with Show in its header; nothing is asked
 * from the file's site until that press, which loads the image inside the card, from its own address
 * and with no referrer. The same pill closes it, back to the card, as it does when the image fails to
 * load, which a screen reader is told ("Image could not be loaded").
 */
function ImageFileLinkCard({ url, actions }: { url: string; actions?: ReactNode }) {
  const ui = useTranslations('GenericFilePreview');
  const [isOpen, setIsOpen] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const { status } = useResourceMediaReveal(useResourceMediaModeration());
  useForgetPressOnBlur(status, () => setIsOpen(false));
  const site = getLinkHost(url) ?? url;
  const name = getFileName(url);
  const card = (
    <ResourceLinkCard
      url={url}
      title={name}
      typeLabel={ui('image')}
      keepFrame
      actions={actions}
      headerControl={
        status === 'pending' ? (
          <PlayOnPillPlaceholder uri={url} />
        ) : status === 'clear' ? (
          <PlayOnPill
            uri={url}
            isOpen={isOpen}
            label={isOpen ? ui('closeName', { name }) : ui('showNameFromSite', { name, site })}
            text={ui('show')}
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
            data-testid="show-image"
          />
        ) : undefined
      }
      // The reveal from the blurred place shows the image there, as Show would.
      onRevealPlayer={() => setIsOpen(true)}
      player={
        isOpen ? (
          <Image
            src={url}
            alt={name}
            referrerPolicy="no-referrer"
            data-testid="image-file-pressed"
            onError={() => {
              setIsOpen(false);
              setHasFailed(true);
            }}
            className="w-full rounded-md object-contain"
          />
        ) : status === 'blurred' ? (
          // Moderated: its blurred place stands where the image will show (the card's `ResourceMediaGate`).
          <Container overrideDefaults className="min-w-0" />
        ) : undefined
      }
    />
  );
  return (
    <>
      {card}
      {/* Said once the pressed image failed and the card is back; silent again while it is open. */}
      <Typography as="span" overrideDefaults role="status" className="sr-only">
        {hasFailed && !isOpen ? ui('imageCouldNotBeLoaded') : ''}
      </Typography>
    </>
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
 * same pill closes it, back to the card. With `actions` (a list's item) they close the card. While the
 * file's tags are read, Play's place is held (the header does not move). A moderated file has no Play: its
 * player's place shows blurred (`ResourceLinkCard`'s gate), and a tap there is the press, the player loading
 * in that place once it is revealed, the focus moving to it. Playing, it is the browser's media session
 * (the file's name and site); a video offers the app's picture-in-picture control once it has played.
 */
export function MediaPreview({ url, type, actions }: { url: string; type: 'video' | 'audio'; actions?: ReactNode }) {
  const ui = useTranslations('GenericFilePreview');
  const [isOpen, setIsOpen] = useState(false);
  const { status } = useResourceMediaReveal(useResourceMediaModeration());
  // That tap is the press of this card alone: any made before the blur, here or on another card of the file, is forgotten.
  useForgetPressOnBlur(status, () => setIsOpen(false));
  const site = getLinkHost(url) ?? url;
  const name = getFileName(url);
  // The lock screen and the media notification name it as the card does: the file's name and site.
  const mediaSession = { title: name, artist: site };
  const player =
    type === 'video' ? (
      <VideoWithPictureInPicture
        src={url}
        autoPlay
        mediaSession={mediaSession}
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
        typeLabel={type === 'video' ? ui('video') : ui('audio')}
        keepFrame
        actions={actions}
        headerControl={
          status === 'pending' ? (
            <PlayOnPillPlaceholder uri={url} />
          ) : status === 'clear' ? (
            <PlayOnPill
              uri={url}
              isOpen={isOpen}
              label={isOpen ? ui('closeName', { name }) : ui('playNameOnSite', { name, site })}
              text={ui('play')}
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
