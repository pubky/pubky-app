'use client';

import dynamic from 'next/dynamic';
import { Globe } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Container } from '@/atoms/Container/Container';
import { Image } from '@/atoms/Image/Image';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { useOgMetadata } from '@/hooks/useOgMetadata/useOgMetadata';
import { getLinkImageUrl } from '@/libs/image/resourceImage';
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
 */
export function GenericPreview({ url, actions }: GenericPreviewProps) {
  const ui = useTranslations('GenericPreview');
  const { metadata, isLoading, error } = useOgMetadata(url);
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
  return (
    <Link data-testid="generic-website-preview" href={url}>
      <Container className="justify-between gap-6 rounded-md bg-embed p-6 lg:flex-row @max-xl/grid:flex-col!">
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

        {image && (
          <Image
            // From the app's image route: the preview's image only, never asked from its host.
            src={getLinkImageUrl(url, image) ?? ''}
            alt={ui('websiteSocialImage')}
            width={180}
            height={100}
            onError={(e: React.SyntheticEvent<HTMLImageElement, Event>) => {
              e.currentTarget.style.display = 'none';
            }}
            className="h-25 w-45 shrink-0 rounded-md object-cover object-center"
          />
        )}
      </Container>
    </Link>
  );
}
