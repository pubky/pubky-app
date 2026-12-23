'use client';

import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useTranslations } from 'next-intl';
import { Card } from '@/atoms/Card/Card';
import { Container } from '@/atoms/Container/Container';
import { isResourceItemUri } from '@/libs/pubkyApp/pubkyAppTarget';
import { cn } from '@/libs/utils/utils';
import { PostUnavailable } from '@/molecules/PostUnavailable/PostUnavailable';
import { PostMain } from '@/organisms/PostMain/PostMain';
import type { CollectionReorderCardProps } from './CollectionReorderGrid.types';
import { CollectionReorderResource } from './CollectionReorderResource';

/**
 * CollectionReorderCard
 *
 * One sortable cell of the reorder grid. The OUTER container is the entire
 * drag surface (dnd-kit's `attributes` make it a focusable button with
 * screen-reader drag instructions); the INNER wrapper is `inert` +
 * `pointer-events-none` so nothing inside the post card — reply, repost, tags,
 * remove-from-collection — is reachable while reordering.
 *
 * Cell markup mirrors `TimelineCardsPosts` (`@container/grid`,
 * `[&>*:first-child]:flex-1`) plus the design's white dashed border. Deleted /
 * missing posts render through `PostMain`'s own `PostDeleted` / `PostMissing`
 * branches and stay draggable; an item that is no post (a web link, a file, a
 * profile: `isResourceItemUri`) is a row naming it (`CollectionReorderResource`),
 * dragged like a post; any other entry whose URI cannot be converted to a
 * composite post id falls back to a bare `PostMissing` card so it keeps its
 * slot in the draft.
 */
export function CollectionReorderCard({ entry, disabled = false }: CollectionReorderCardProps) {
  const postUnavailableText = useTranslations('PostUnavailable');
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: entry.uri,
    disabled,
  });

  return (
    <Container
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      data-cy="collection-reorder-card"
      // Translate (not Transform): the full transform includes scaleX/scaleY
      // that stretch the dragged card to the hovered slot's dimensions, which
      // distorts the preview when rows have different heights.
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        '@container/grid rounded-md border border-dashed border-foreground/60',
        'cursor-grab touch-manipulation outline-none select-none focus-visible:ring-2 focus-visible:ring-ring',
        '[&>*:first-child]:flex-1',
        isDragging && 'relative z-10 cursor-grabbing opacity-80',
        disabled && 'cursor-default opacity-60',
      )}
    >
      <Container inert overrideDefaults className="pointer-events-none flex min-w-0 flex-col [&>*:first-child]:flex-1">
        {entry.postId ? (
          <PostMain postId={entry.postId} isReply={false} isNavigable={false} />
        ) : isResourceItemUri(entry.uri) ? (
          <CollectionReorderResource uri={entry.uri} />
        ) : (
          <Card className="min-w-0 flex-1 justify-center gap-0 rounded-md py-2">
            <PostUnavailable message={postUnavailableText('notFound')} />
          </Card>
        )}
      </Container>
    </Container>
  );
}
