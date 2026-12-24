'use client';

import { type CSSProperties, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import type {
  TResourceModerationStatus,
  UseResourceModerationResult,
} from '@/hooks/useResourceModeration/useResourceModeration.types';
import { cn } from '@/libs/utils/utils';
import { ModerationBlurOverlay } from '@/molecules/ModerationBlurOverlay/ModerationBlurOverlay';

interface ResourceMediaBlurredProps {
  /** `blurred`: the overlay, a tap reveals; `pending`: a quiet placeholder while the tags are read. */
  status: Exclude<TResourceModerationStatus, 'clear'>;
  /** Shows the media (`useResourceModeration`'s `reveal`). */
  onReveal: () => void;
  /** A small footprint (a card's thumbnail): the icon alone, the label for screen readers only. */
  compact?: boolean;
  /** The footprint of the media it stands for: its size, aspect and rounding. */
  className?: string;
  /** The media's own shape where it is known (an `aspectRatio` from its dimensions). */
  style?: CSSProperties;
  'data-testid'?: string;
}

/**
 * A moderated resource's media (`useResourceModeration`) in the media's own place and size: a blurred
 * neutral fill, never the media blurred (nothing of it is asked for), with the shared "Content moderated."
 * overlay (`ModerationBlurOverlay`), named for what it does ("Show moderated content"). A tap reveals it; the
 * press is the media's own, so it never opens the
 * resource's page or the post around it (`data-resource-controls`, no propagation). While the resource's
 * tags are read (`pending`) the same place holds a plain fill, no overlay.
 */
export function ResourceMediaBlurred({
  status,
  onReveal,
  compact = false,
  className,
  style,
  'data-testid': testId = 'resource-media-blurred',
}: ResourceMediaBlurredProps) {
  const ui = useTranslations('ResourceMediaBlurred');
  if (status === 'pending') {
    return (
      <Container
        overrideDefaults
        aria-hidden="true"
        data-testid="resource-media-pending"
        style={style}
        className={cn('rounded-md bg-muted', className)}
      />
    );
  }
  return (
    <Button
      overrideDefaults
      type="button"
      data-resource-controls
      data-testid={testId}
      style={style}
      // What the blurred place does, its name for assistive technology.
      aria-label={ui('showModeratedContent')}
      onClick={(event) => {
        event.stopPropagation();
        event.preventDefault();
        onReveal();
      }}
      className={cn(
        'group relative block cursor-pointer overflow-hidden rounded-md bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      {/* A blurred neutral fill in place of the media: shapes only, nothing of the media itself. */}
      <Container overrideDefaults aria-hidden="true" className="absolute inset-0 blur-2xl">
        <Container overrideDefaults className="absolute top-1/4 left-1/4 size-1/2 rounded-full bg-foreground/10" />
        <Container overrideDefaults className="absolute right-0 bottom-0 size-1/3 rounded-full bg-foreground/5" />
      </Container>
      <ModerationBlurOverlay
        // What a moderated resource's media says, as a moderated post says "Post content moderated.".
        label={ui('contentModerated')}
        className={compact ? 'gap-0 [&_p]:sr-only [&_svg]:size-5' : 'p-2 text-center'}
      />
    </Button>
  );
}

/**
 * Forgets a press that opened a media once that is `blurred`: the blur unloads what plays, and the reveal shows the media
 * as before any press, its Play again, never playing by a press from before. `pending` forgets nothing, as it unloads
 * nothing. A press made on the blurred place itself (`ResourceMediaGate`'s `onReveal`) comes after that, and counts.
 *
 * @param status - The media's moderation
 * @param forget - Closes it; sets the caller's own state only, as it is called while rendering
 */
export function useForgetPressOnBlur(status: TResourceModerationStatus, forget: () => void): void {
  const [last, setLast] = useState(status);
  if (last === status) return;
  setLast(status);
  if (status === 'blurred') forget();
}

interface ResourceMediaReveal<T extends HTMLElement> extends UseResourceModerationResult {
  /**
   * For the revealed media's box: after a reveal from its blurred place the focus moves to it
   * (`tabIndex={-1}`), so the keyboard is not left on the page's body when the button goes.
   */
  mediaProps: { ref: RefObject<T | null>; tabIndex?: -1 };
  /** Not known clear: media kept in its place stays, and a press on it loads nothing until links that came later are read. */
  isHeld: boolean;
}

/**
 * A media's moderation (`useResourceModeration`, `useResourceMediaModeration`) with the focus kept: its
 * `reveal`, pressed on `ResourceMediaBlurred`, moves the focus to the media drawn in its place
 * (`mediaProps` on that media's box, or `focusTarget`, a control of the media's own such as its Play).
 * A reveal from another card of the resource moves nothing.
 *
 * Media this place already shows stays (`clear`) while only links that arrived later are read (`keepsLoaded`):
 * the same `media`, so an image that comes with those links waits for their tags in its place.
 *
 * @param media - What the place shows (its image's address), where that may change while it is mounted; `null`
 *   while it has nothing to show
 */
export function useResourceMediaReveal<T extends HTMLElement = HTMLDivElement>(
  { status: given, keepsLoaded, reveal }: UseResourceModerationResult,
  focusTarget?: RefObject<T | null>,
  media: string | null = '',
): ResourceMediaReveal<T> {
  const [shown, setShown] = useState<string | null>(given === 'clear' ? media : null);
  const status = given === 'pending' && keepsLoaded && shown !== null && shown === media ? 'clear' : given;
  const nextShown = status === 'clear' ? media : null;
  if (shown !== nextShown) setShown(nextShown);
  const ownRef = useRef<T | null>(null);
  const ref = focusTarget ?? ownRef;
  const focusNext = useRef(false);
  const [revealedHere, setRevealedHere] = useState(false);
  useEffect(() => {
    if (status !== 'clear' || !focusNext.current) return;
    focusNext.current = false;
    ref.current?.focus({ preventScroll: true });
  }, [status, ref]);
  return {
    status,
    isHeld: given !== 'clear',
    reveal: () => {
      focusNext.current = true;
      setRevealedHere(true);
      reveal();
    },
    mediaProps: revealedHere ? { ref, tabIndex: -1 } : { ref },
  };
}
