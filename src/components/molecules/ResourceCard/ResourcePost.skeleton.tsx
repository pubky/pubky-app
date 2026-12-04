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
 * the post already tells: the looks' frame at their width (`.post-look` holds it), the author's row (the
 * picture at the network's size and two lines), the text's lines when the post has text, the media's box in
 * the shape the look gives it (`getShownPostMedia`, `getSingleAspect`: one by its dimensions; several, a
 * photo of unknown size and sensitive media behind its press in 16:9), a quoted post's box, and the rows
 * under them. Instagram's media stands above its caption, as in its look. Behind a content warning the look
 * shows neither media nor quoted post, so neither has a box. Nothing of the post is asked for.
 */
export function ResourcePostSkeleton({ post }: { post: TResourcePost }) {
  const isHeld = post.contentWarning !== null;
  const shown = isHeld ? [] : getShownPostMedia(post.network, post.media);
  const single = shown.length === 1 && !post.sensitive ? getSingleAspect(shown[0], post.network) : null;
  const media = shown.length > 0 && (
    <Piece
      data-testid="resource-card-post-loading-media"
      className={cn('w-full rounded-lg', !single && 'aspect-video')}
      style={single ? { aspectRatio: String(single) } : undefined}
    />
  );
  // The text's lines, or the content warning's in their place.
  const text = (post.text || isHeld) && (
    <>
      <Piece data-testid="resource-card-post-loading-text" className="h-5 w-full" />
      <Piece data-testid="resource-card-post-loading-text" className="h-5 w-2/3" />
    </>
  );
  const isMediaFirst = post.network === 'instagram';
  return (
    <Container
      overrideDefaults
      aria-busy="true"
      data-testid="resource-card-post-loading"
      className="post-look flex w-full max-w-(--post-max-width) min-w-0 flex-col gap-3 rounded-lg border border-input p-4"
    >
      <Container overrideDefaults className="flex min-w-0 items-center gap-2">
        <Piece
          data-testid="resource-card-post-loading-avatar"
          className={cn('shrink-0 rounded-full', post.network === 'x' ? 'size-12' : 'size-10')}
        />
        <Container overrideDefaults className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Piece className="h-4 w-32 max-w-full" />
          <Piece className="h-4 w-24 max-w-full" />
        </Container>
      </Container>
      {isMediaFirst && media}
      {text}
      {!isMediaFirst && media}
      {post.quoted && !isHeld && (
        <Piece data-testid="resource-card-post-loading-quoted" className="h-20 w-full rounded-lg" />
      )}
      {/* The date and the row of actions under every look. */}
      <Piece className="h-4 w-40 max-w-full" />
      <Piece className="h-8 w-full rounded-full" />
    </Container>
  );
}
