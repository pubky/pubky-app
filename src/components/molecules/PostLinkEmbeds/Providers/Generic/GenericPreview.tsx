'use client';

import dynamic from 'next/dynamic';
import { Globe } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Container } from '@/atoms/Container/Container';
import { Image } from '@/atoms/Image/Image';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { isPinakesConfigured } from '@/config/pinakes';
import { type OgMetadata, useOgMetadata } from '@/hooks/useOgMetadata/useOgMetadata';
import { useViewportObserver } from '@/hooks/useViewportObserver/useViewportObserver';
import { getLinkImageUrl } from '@/libs/image/resourceImage';
import { cn } from '@/libs/utils/utils';
import { getResourceTarget } from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceMediaBlurred, useResourceMediaReveal } from '@/molecules/ResourceMediaBlurred/ResourceMediaBlurred';
import {
  ResourceModerationScope,
  useHasResourceModerationScope,
  useResourceMediaModeration,
} from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { GenericPreviewSkeleton } from './GenericPreview.skeleton';

/**
 * A link straight to a file shows as its file's card (`GenericFilePreview`), with or without Pinakes. Only such
 * a link needs the card's code, so it loads on demand: a website's preview never fetches it. The preview's
 * skeleton holds the place, as it does while the link's metadata is read.
 */
const ImageFilePreview = dynamic(() => import('./GenericFilePreview').then((module) => module.ImageFilePreview), {
  loading: GenericPreviewSkeleton,
});
const MediaPreview = dynamic(() => import('./GenericFilePreview').then((module) => module.MediaPreview), {
  loading: GenericPreviewSkeleton,
});

interface GenericPreviewProps {
  url: string;
  /** A file's card's footer (a list's item, `ResourceLinkCard`'s `keepActions`); a website's preview has none. */
  actions?: ReactNode;
}

/**
 * Generic website preview component using SWR for caching
 * Fetches OpenGraph metadata via /api/og-metadata
 *
 * Its image, an image file's and a media file's player wait for a tap when the link is moderated: by the
 * resource around it (`ResourceModerationProvider`, e.g. `ResourcePreview`), else by the link's own
 * tags, read once the preview is read and on screen (`ResourceModerationScope` on `getResourceTarget`'s
 * link). A moderated post hides its link previews itself (`PostContentBlurred`). Without Pinakes the preview
 * is as it was: no resource is around it, its tags are not read and it shows at once; nor are they read for
 * a website preview with no image, which has nothing to hold.
 */
export function GenericPreview({ url, actions }: GenericPreviewProps) {
  const read = useOgMetadata(url);
  return <GenericPreviewContent url={url} actions={actions} {...read} />;
}

interface GenericPreviewContentProps extends GenericPreviewProps {
  metadata: OgMetadata | null;
  isLoading: boolean;
  error: Error | null;
}

/**
 * The preview of a link's metadata (`useOgMetadata`) its caller has read: a caller that reads it for
 * its own choice (`GenericLinkPreview`) hands it over, so the link is read once. Moderated by
 * `ResourceModerationScope` unless a scope is already around it.
 */
export function GenericPreviewContent({ url, actions, metadata, isLoading, error }: GenericPreviewContentProps) {
  const hasScope = useHasResourceModerationScope();
  const { ref, isVisible } = useViewportObserver({ rootMargin: '0px' });
  const content = (
    <GenericPreviewBody url={url} actions={actions} metadata={metadata} isLoading={isLoading} error={error} />
  );
  // A website preview with no image has nothing to hold: its tags are not read, nor are any while the
  // preview is still read (its skeleton shows; the page may turn out to have no image).
  const hasNoMedia = metadata?.type === 'website' && !metadata.image;
  if (hasScope || !isPinakesConfigured() || isLoading || hasNoMedia || error || !metadata) return content;
  const target = getResourceTarget(null, url);
  return (
    <Container overrideDefaults ref={ref} className="min-w-0">
      <ResourceModerationScope uri={target.uri} spellings={target.spellings} isOnScreen={isVisible}>
        {content}
      </ResourceModerationScope>
    </Container>
  );
}

function GenericPreviewBody({ url, actions, metadata, isLoading, error }: GenericPreviewContentProps) {
  if (isLoading) {
    return <GenericPreviewSkeleton />;
  }
  if (error || !metadata) {
    return null;
  }
  const { url: displayUrl, title, image, type } = metadata;
  // Keyed by the link: another file (the composer's Switch) starts closed and waits for its own press.
  if (type === 'image') return <ImageFilePreview key={url} url={url} actions={actions} />;
  if (type === 'video' || type === 'audio') return <MediaPreview key={url} url={url} type={type} actions={actions} />;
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
  const ui = useTranslations('GenericPreview');
  const moderation = useResourceMediaReveal<HTMLImageElement>(useResourceMediaModeration(), undefined, image ?? null);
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
            alt={ui('websiteSocialImage')}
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
