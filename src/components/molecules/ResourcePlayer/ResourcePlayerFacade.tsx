'use client';

import { type CSSProperties, useRef, useState } from 'react';
import { type LucideIcon, Play } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Image } from '@/atoms/Image/Image';
import { Typography } from '@/atoms/Typography/Typography';
import { useViewportObserver } from '@/hooks/useViewportObserver/useViewportObserver';
import { cn } from '@/libs/utils/utils';
import { ResourceArrowText } from '@/molecules/ResourceCard/ResourceArrowText';
import { getResourceSummary } from '@/molecules/ResourceCard/ResourceFacts.utils';
import { ResourceSourceIcon } from '@/molecules/ResourceCard/ResourceSourceIcon';
import { getResourceTypeIcon } from '@/molecules/ResourceCard/ResourceTypeIcon';
import { useCardImage } from '@/molecules/ResourceCard/useCardImage';
import { ResourceMediaBlurred, useResourceMediaReveal } from '@/molecules/ResourceMediaBlurred/ResourceMediaBlurred';
import { useResourceMediaModeration } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import type { TPinakesCardView } from '@/services/pinakes/pinakes.types';
import { getMinFrameWidth, type PlayerTarget } from './resourcePlayer.utils';
import { useFitScale } from './ResourcePlayerFrame';

/** An audio player shorter than this shows its title only, beside a small cover. */
const COMPACT_HEIGHT = 100;
/** An audio player shorter than this leaves out the card's summary line. */
const SUMMARY_HEIGHT = 140;

export interface ResourcePlayerFacadeProps {
  card: TPinakesCardView;
  /** The chosen service, whose player this stands for: its place, size and mark. */
  target: PlayerTarget;
  /** What it plays: the card's title. */
  title: string;
  /** A preview (the composer): a press shows the player paused. */
  preview?: boolean;
  /** The press: loads the service's player in this place. */
  onPlay: () => void;
}

/**
 * A service's player as the app draws it before the viewer's press (`useCardPlayer`'s `embed`): in
 * the player's place, in the player's box (`ResourcePlayerFrame`: a video's 16:9 at most 80% of the
 * screen tall, an audio player's own height, scaled with it where the service lays out at a minimum
 * width, `useFitScale`), from the card's data only, its image the card's own (`useCardImage`, on
 * the app's image route). Nothing loads from the service. A video shows its still with the title
 * and the service's mark over it; audio its cover, title, the card's summary line (artist, length,
 * album) and the service's mark. The whole drawing is one button ("Play <title> on <service>"; a
 * preview "Show the <service> player"): a press, Enter or Space loads the real player in its place,
 * started where the service allows. A moderated resource (`useResourceMediaModeration`) is drawn blurred in the
 * same box, with no image and no Play: its tap reveals the drawing, whose press then loads the player as before.
 */
export function ResourcePlayerFacade({ card, target, title, preview = false, onPlay }: ResourcePlayerFacadeProps) {
  const ui = useTranslations('ResourcePlayerFacade');
  const factText = useTranslations('ResourceFacts');
  const locale = useLocale();
  const boxRef = useRef<HTMLDivElement>(null);
  // As the card does: an image it lacks is read from its group or its link's preview once it has been near the screen.
  const { ref: viewportRef, isVisible } = useViewportObserver();
  const [wasNear, setWasNear] = useState(isVisible);
  if (isVisible && !wasNear) setWasNear(true);
  const { shownImageSrc, onShownImageError } = useCardImage(card, { canFillIn: wasNear, fillDescription: false });
  const fit = useFitScale(boxRef, target.element === 'iframe' ? getMinFrameWidth(target) : undefined);
  const label = preview
    ? ui('showTheServicePlayer', { service: target.name })
    : ui('playTitleOnService', { title, service: target.name });
  const { layout } = target;
  const isVideo = layout.kind === 'video';
  const height = layout.kind === 'audio' ? layout.height * fit : 0;
  const compact = !isVideo && height < COMPACT_HEIGHT;
  const summary = isVideo || height < SUMMARY_HEIGHT ? null : getResourceSummary(card, locale, factText);
  const style: CSSProperties = isVideo ? { aspectRatio: String(layout.aspect ?? 16 / 9) } : { height };

  // Revealed from its blurred place, the focus moves to the drawing's press.
  const pressRef = useRef<HTMLButtonElement>(null);
  const moderation = useResourceMediaReveal(useResourceMediaModeration(), pressRef, shownImageSrc ?? '');
  const mark = <FacadeMark link={target.link} name={target.name} />;

  if (moderation.status !== 'clear') {
    return (
      <div
        ref={(node) => {
          boxRef.current = node;
          viewportRef(node);
        }}
        className="min-w-0"
      >
        <div style={style} className={cn('w-full', isVideo && 'max-h-[80vh]')}>
          <ResourceMediaBlurred
            status={moderation.status}
            onReveal={moderation.reveal}
            compact={!isVideo && compact}
            className="size-full rounded-lg"
          />
        </div>
      </div>
    );
  }

  return (
    <div
      ref={(node) => {
        boxRef.current = node;
        viewportRef(node);
      }}
      className="min-w-0"
    >
      <button
        ref={pressRef}
        type="button"
        aria-label={label}
        // Drawn before a link that came later is read: it stays, and loads nothing until then.
        aria-disabled={moderation.isHeld || undefined}
        onClick={moderation.isHeld ? undefined : onPlay}
        data-testid="player-facade"
        data-provider={target.provider}
        style={style}
        className={cn(FACADE_BUTTON_CLASS, isVideo ? 'max-h-[80vh] bg-black text-white' : FACADE_ROW_CLASS)}
      >
        {isVideo ? (
          <>
            {shownImageSrc && (
              <Image
                src={shownImageSrc}
                alt=""
                fill
                sizes="(max-width: 640px) 100vw, 640px"
                onError={onShownImageError}
                data-testid="player-facade-image"
                className="object-cover object-center"
              />
            )}
            <span
              aria-hidden="true"
              className="absolute inset-x-0 top-0 flex min-w-0 flex-col gap-1.5 bg-gradient-to-b from-black/80 to-transparent p-3 pb-8"
            >
              <Typography
                as="span"
                overrideDefaults
                dir="auto"
                className="line-clamp-2 text-sm font-bold wrap-anywhere"
              >
                {title}
              </Typography>
              {/* The service's mark on a chip in the theme's colours, which its favicon already follows. */}
              <span className="w-fit max-w-full rounded-full bg-background/90 px-2 py-0.5 text-foreground">{mark}</span>
            </span>
            <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
              {/* Over a video's still in either theme: white on translucent black, as the app's video overlays. */}
              <span
                data-testid="player-facade-glyph"
                className="flex size-16 items-center justify-center rounded-full bg-black/60 text-white shadow-md transition-transform group-hover:scale-105"
              >
                <Play aria-hidden="true" className="size-7 fill-current" />
              </span>
            </span>
          </>
        ) : (
          <>
            <span
              aria-hidden="true"
              className="relative flex aspect-square h-full max-h-40 shrink-0 items-center justify-center overflow-hidden rounded-md bg-foreground/10 max-sm:max-h-24"
            >
              {shownImageSrc ? (
                <Image
                  src={shownImageSrc}
                  alt=""
                  fill
                  sizes="160px"
                  onError={onShownImageError}
                  data-testid="player-facade-image"
                  className="object-cover object-center"
                />
              ) : (
                <FacadeTypeIcon icon={getResourceTypeIcon(card)} />
              )}
            </span>
            <span aria-hidden="true" className="flex min-w-0 flex-1 flex-col gap-1">
              <Typography
                as="span"
                overrideDefaults
                dir="auto"
                className={cn('font-bold wrap-anywhere', compact ? 'truncate text-sm' : 'line-clamp-2 text-base')}
              >
                {title}
              </Typography>
              {summary && (
                <Typography
                  as="span"
                  overrideDefaults
                  dir="auto"
                  className="line-clamp-2 text-sm font-medium wrap-anywhere text-muted-foreground"
                >
                  <ResourceArrowText text={summary} />
                </Typography>
              )}
              {!compact && <span className="text-muted-foreground">{mark}</span>}
            </span>
            <FacadeGlyph compact={compact} testId="player-facade-glyph" />
          </>
        )}
      </button>
    </div>
  );
}

/** The drawing's button: the whole drawing is one press, with the app's focus ring. */
export const FACADE_BUTTON_CLASS = cn(
  'group relative flex w-full min-w-0 cursor-pointer overflow-hidden rounded-lg text-start outline-none',
  'focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-background',
  // Its press waits for the tags of a link that came later
  'aria-disabled:cursor-default aria-disabled:opacity-50',
);

/** An audio player's drawing: a row on a light fill, darker on hover. */
export const FACADE_ROW_CLASS = 'items-center gap-3 bg-foreground/5 p-3 text-foreground hover:bg-foreground/10';

/** The service's mark on a drawing: its icon (the app's favicon route) and its name. */
export function FacadeMark({ link, name }: { link: string; name: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <ResourceSourceIcon uri={link} />
      <Typography as="span" overrideDefaults className="truncate text-xs font-medium">
        {name}
      </Typography>
    </span>
  );
}

/** The Play glyph at the end of a drawn row, smaller on a compact one. */
export function FacadeGlyph({ compact = false, testId }: { compact?: boolean; testId?: string }) {
  return (
    <span
      aria-hidden="true"
      data-testid={testId}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-foreground text-background shadow-md transition-transform group-hover:scale-105',
        compact ? 'size-9' : 'size-12',
      )}
    >
      <Play aria-hidden="true" className="size-5 fill-current" />
    </span>
  );
}

/** The card's type icon where it has no image, as the card's own tile shows it. */
function FacadeTypeIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon className="size-1/2 max-h-8 max-w-8 text-muted-foreground" />;
}
