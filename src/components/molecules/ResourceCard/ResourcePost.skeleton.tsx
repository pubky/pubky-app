import type { ComponentProps } from 'react';
import { Container } from '@/atoms/Container/Container';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
import { cn } from '@/libs/utils/utils';
import type { TResourcePost } from './ResourcePost';
import { getShownPostMedia, getSingleAspect } from './ResourcePost.utils';

/** A skeleton piece that stands out on the card's frame, as the card's own skeleton draws its pieces. */
function Piece({ className, ...props }: ComponentProps<typeof Skeleton>) {
  return <Skeleton className={cn('bg-foreground/10 motion-reduce:animate-none', className)} {...props} />;
}

/**
 * Holds a network look's place while its code loads (`ResourcePost`), in the look's own footprint, from what
 * the post already tells: the look's frame under its network's class (`.post-look-instagram` holds Instagram's
 * narrower width, and the frame's colours are the look's), the author's row (the picture at the network's size
 * and two lines), the text's lines when the post has text, the media's box in the shape the look gives it
 * (`getShownPostMedia`, `getSingleAspect`: one by its dimensions; several, a photo of unknown size and sensitive
 * media behind its press in 16:9), a quoted post's box where the look draws one, and the rows under them.
 * Instagram's frame has no padding of its own, as its look's has none: its media stands edge to edge above its
 * caption, the author's row and the rows under the media in their own padding. Behind a content warning the look
 * shows neither media nor quoted post, so neither has a box. Nothing of the post is asked for.
 */
export function ResourcePostSkeleton({ post }: { post: TResourcePost }) {
  const isHeld = post.contentWarning !== null;
  const isInstagram = post.network === 'instagram';
  const shown = isHeld ? [] : getShownPostMedia(post.network, post.media);
  const single = shown.length === 1 && !post.sensitive ? getSingleAspect(shown[0], post.network) : null;
  const media = shown.length > 0 && (
    <Piece
      data-testid="resource-card-post-loading-media"
      className={cn('w-full', isInstagram ? 'rounded-none' : 'rounded-lg', !single && 'aspect-video')}
      style={single ? { aspectRatio: String(single) } : undefined}
    />
  );
  const rows = (
    <>
      {/* The text's lines, or the content warning's in their place. */}
      {(post.text || isHeld) && (
        <>
          <Piece data-testid="resource-card-post-loading-text" className="h-5 w-full" />
          <Piece data-testid="resource-card-post-loading-text" className="h-5 w-2/3" />
        </>
      )}
      {!isInstagram && media}
      {post.quoted && !isHeld && !isInstagram && (
        <Piece data-testid="resource-card-post-loading-quoted" className="h-20 w-full rounded-lg" />
      )}
      {/* The date and the row of actions under every look. */}
      <Piece className="h-4 w-40 max-w-full" />
      <Piece className="h-8 w-full rounded-full" />
    </>
  );
  return (
    <Container
      overrideDefaults
      aria-busy="true"
      data-testid="resource-card-post-loading"
      className={cn(
        'flex w-full max-w-(--post-max-width) min-w-0 flex-col border border-input bg-background',
        // The network's class as the look sets it: its width and the frame's colours.
        'post-look',
        `post-look-${post.network}`,
        isInstagram ? 'overflow-hidden rounded-(--post-frame-radius)' : 'gap-3 rounded-lg p-4',
      )}
    >
      <Container overrideDefaults className={cn('flex min-w-0 items-center', isInstagram ? 'gap-3 p-3' : 'gap-2')}>
        <Piece
          data-testid="resource-card-post-loading-avatar"
          className={cn('shrink-0 rounded-full', post.network === 'x' ? 'size-12' : 'size-10')}
        />
        <Container overrideDefaults className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Piece className="h-4 w-32 max-w-full" />
          <Piece className="h-4 w-24 max-w-full" />
        </Container>
      </Container>
      {isInstagram ? (
        <>
          {media}
          <Container overrideDefaults className="flex min-w-0 flex-col gap-3 p-3">
            {rows}
          </Container>
        </>
      ) : (
        rows
      )}
    </Container>
  );
}
