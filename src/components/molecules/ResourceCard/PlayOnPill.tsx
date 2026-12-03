'use client';

import { EyeOff, Play, X } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Button } from '@/atoms/Button/Button';
import { Typography } from '@/atoms/Typography/Typography';
import { cn } from '@/libs/utils/utils';
import type { PostActionSurface } from '@/organisms/PostActionsBar/PostActionButton';
import { postActionsButtonVariants } from '@/organisms/PostActionsBar/PostActionsBar.variants';
import { ResourceSourceIcon } from './ResourceSourceIcon';

/**
 * The player pill in the action row's own buttons: ▶ and the service's logo, while open the logo and
 * ✕; the label (the service's name) is its accessible name and tooltip: a file link's Show or Play in
 * its card's header (`GenericPreview`), an X post's "Show on" on its card (`usePostPress`), a text link's or
 * a link card's (`NativeEmbedLinkCard`). `text` is a short word after
 * the logo while closed, from `sm` on (a phone shows the icons only). With `revealsMedia` (a moderated
 * resource's pill, whose press only shows the media) the moderation's eye stands in ▶'s place.
 */
export function PlayOnPill({
  uri,
  isOpen,
  label,
  text,
  surface = 'muted',
  revealsMedia = false,
  className,
  ...props
}: {
  /** The link whose service's logo the pill shows. */
  uri: string;
  isOpen: boolean;
  label: string;
  text?: string;
  surface?: PostActionSurface;
  /** The press reveals moderated media and plays nothing: the eye glyph, not ▶. */
  revealsMedia?: boolean;
} & Omit<ComponentProps<typeof Button>, 'variant' | 'size' | 'children' | 'aria-label' | 'title'>) {
  return (
    <Button
      variant="secondary"
      size="sm"
      aria-label={label}
      title={label}
      className={cn(postActionsButtonVariants({ surface }), className)}
      {...props}
    >
      {!isOpen && (revealsMedia ? <EyeOff aria-hidden="true" /> : <Play aria-hidden="true" className="fill-current" />)}
      <ResourceSourceIcon uri={uri} />
      {!isOpen && text && (
        <Typography as="span" overrideDefaults aria-hidden="true" className="max-sm:hidden">
          {text}
        </Typography>
      )}
      {isOpen && <X aria-hidden="true" />}
    </Button>
  );
}
