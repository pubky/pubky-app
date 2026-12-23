'use client';

import { type ReactNode, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Typography } from '@/atoms/Typography/Typography';
import { cn } from '@/libs/utils/utils';

/**
 * A content warning (Mastodon's): the warning and Show more, the post's text and media it hides
 * (`children`) only after the viewer's press, as on Mastodon. The one gate of every look, a network's and
 * the app's own, and of every quoted post's box: each passes its text and media through it, so a warning on
 * any network's post holds them; a post without one (`warning` is `null`) shows them as they are. On the resource
 * page's card (`heading`) the warning is the page's heading until the press, so the page has one all along and
 * nothing the warning holds is read out before it; after the press the text it held is the heading, or the
 * warning still when the post has no text.
 */
export function PostContentWarning({
  warning,
  className,
  textClassName,
  heading,
  whileClosed,
  children,
}: {
  warning: string | null;
  /** The warning's box. */
  className?: string;
  /** The warning's text, as the look's text reads. */
  textClassName: string;
  /**
   * The warning is the page's heading (the resource page's card): `whileClosed` when the text in `children` is
   * the heading once it shows, `always` when `children` hold none (a post with no text).
   */
  heading?: 'whileClosed' | 'always';
  /**
   * What a look draws between its media and its text (Instagram's link out, actions and likes): not the
   * warned content, so it shows in `children`'s place while they wait, and among them once they show.
   */
  whileClosed?: ReactNode;
  children: ReactNode;
}) {
  const ui = useTranslations('PostContentWarning');
  const [open, setOpen] = useState(false);
  if (!warning) return <>{children}</>;
  return (
    <>
      <Container
        overrideDefaults
        data-resource-controls
        className={cn('flex min-w-0 flex-col items-start gap-2', className)}
      >
        <Typography
          as={heading === 'always' || (heading === 'whileClosed' && !open) ? 'h2' : 'p'}
          overrideDefaults
          dir="auto"
          data-testid="resource-card-post-warning"
          className={cn('wrap-anywhere', textClassName)}
        >
          {warning}
        </Typography>
        <Button
          overrideDefaults
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="cursor-pointer rounded-full bg-muted px-3 py-1 text-sm leading-5 font-bold text-foreground"
        >
          {open ? ui('showLess') : ui('showMore')}
        </Button>
      </Container>
      {open ? children : whileClosed}
    </>
  );
}
