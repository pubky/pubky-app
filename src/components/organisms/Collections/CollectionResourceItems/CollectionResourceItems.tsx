'use client';

import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { COLLECTION_LAYOUT, type CollectionLayout } from '@/config/collections';
import { cn } from '@/libs/utils/utils';
import { ResourceItem } from '@/molecules/ResourceCard/ResourceItem';
import { CollectionHiddenItemsNotice } from '@/organisms/Collections/CollectionHiddenItemsNotice/CollectionHiddenItemsNotice';

interface CollectionResourceItemsProps {
  /** The external resources (items that are no post), in their saved order. */
  uris: string[];
  /** The layout the viewer sees the collection in: one column for List, two from `lg` otherwise. */
  layout: CollectionLayout;
}

/**
 * A block of external resources above a feed of posts, each as an item of its own (`ResourceItem`):
 * the bookmarked links, above the bookmarked posts. A collection's List and Cards layouts draw its
 * links among its posts instead (`CollectionItems`); its Visual layout shows media posts only, so
 * there this block is the notice that some items are hidden.
 */
export function CollectionResourceItems({ uris, layout }: CollectionResourceItemsProps) {
  const ui = useTranslations('CollectionResourceItems');
  if (uris.length === 0) return null;
  if (layout === COLLECTION_LAYOUT.VISUAL) return <CollectionHiddenItemsNotice />;
  return (
    <Container
      overrideDefaults
      as="section"
      aria-label={ui('externalResourcesInThisCollection')}
      data-testid="collection-resource-items"
      className={cn('grid gap-4', layout === COLLECTION_LAYOUT.LIST ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2')}
    >
      {uris.map((uri) => (
        <ResourceItem key={uri} uri={uri} data-testid="collection-resource-item" />
      ))}
    </Container>
  );
}
