'use client';

import { StickyNote } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Typography } from '@/atoms/Typography/Typography';
import { cn } from '@/libs/utils/utils';

interface CollectionCountBadgeProps {
  count: number;
  /** Keep the text label visible below the `sm` breakpoint. */
  showLabelOnMobile?: boolean;
  /**
   * Pill contrast against the parent surface. Always rendered as a pill.
   *
   * - `on-card` (default): `bg-background` on plain `bg-card` parents.
   * - `on-cover`: `bg-card` over cover images, matching Dark buttons.
   * - `on-muted`: `bg-card` on `bg-muted` embed chrome (`presentation="embed"`
   *   without a cover — see `embeddedOnMuted` in `CollectionCard`).
   */
  tone?: 'on-card' | 'on-muted' | 'on-cover';
}

/**
 * CollectionCountBadge
 *
 * Compact item-count badge (sticky-note icon + count; "N POSTS" label from `sm`
 * upward by default) shared across the collections surfaces — the bookmarks hero,
 * the pinned collection grid card, and the single-collection hero — so they all
 * stay visually in sync. Collection cards opt into showing the label on mobile.
 *
 * Renders as a pill so the count stays legible against the parent surface.
 * Default tone is `on-card` (`bg-background`). `CollectionCard` passes `on-muted`
 * (`bg-card`) for embeds without a cover. Surfaces with a cover use `on-cover`
 * (also `bg-card`), matching the dark action pills over cover images.
 *
 * Compact notation (e.g. 1.2K, 3M) keeps long counts from blowing out the
 * header row.
 */
export function CollectionCountBadge({
  count,
  showLabelOnMobile = false,
  tone = 'on-card',
}: CollectionCountBadgeProps) {
  const format = useFormatter();
  const t = useTranslations('CollectionCountBadge');
  const compactCount = format.number(count, { notation: 'compact' });
  const countLabel = t('label', { count });

  return (
    <Container
      overrideDefaults
      data-cy="collection-count-badge"
      aria-label={`${compactCount} ${countLabel}`}
      className={cn(
        'flex h-6 shrink-0 items-center justify-center gap-1 rounded-full px-2 py-1 text-muted-foreground',
        tone === 'on-card' ? 'bg-background' : 'bg-card',
      )}
    >
      <StickyNote className="size-3 shrink-0" aria-hidden />
      <Typography as="span" overrideDefaults className="text-xs leading-4 font-medium tracking-widest uppercase">
        {compactCount}
        <Typography as="span" overrideDefaults className={cn(showLabelOnMobile ? 'inline' : 'hidden sm:inline')}>
          {` ${countLabel}`}
        </Typography>
      </Typography>
    </Container>
  );
}
