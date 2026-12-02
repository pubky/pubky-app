'use client';

import { Container } from '@/atoms/Container/Container';
import { useViewportObserver } from '@/hooks/useViewportObserver/useViewportObserver';
import { ResourceCard } from '@/molecules/ResourceCard/ResourceCard';
import {
  getHttpUrl,
  getResourceLinks,
  getResourceTagsLabel,
  getResourceTarget,
} from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceSurfaceProvider } from '@/molecules/ResourceCard/ResourceSurfaceContext';
import { ResourceModerationScope } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { ResourceActions } from '@/organisms/ResourceActions/ResourceActions';
import type { TEventInstance } from '@/pipes/resource/resource.events';
import { getResourceSearchRowUri } from '@/pipes/resource/resource.search';

interface ResourceInstanceCardProps {
  /** A search row's own card, with the details read for it when there are any. */
  card: TEventInstance;
  'data-testid'?: string;
}

/**
 * One search row as the app's card of it, from the row's own card: for rows a link cannot stand
 * for. Every occurrence of a calendar carries the calendar's link, so a card read by that link
 * (`ResourceItem`) is the calendar's, the same for each of them; here each row shows what it is
 * (its own name, dates and lifecycle) and stays a row of its own.
 *
 * The card is the item itself, on the post card's surface, closed by a post's footer as every
 * resource card is (`ResourceActions`): its tags, actions and counts are on the card's link to act on
 * with the links people wrote for it read along (`getResourceTarget`), which for an occurrence is the
 * calendar people tagged. The tags on the row's other links join its own, as on a feed's card (`card`);
 * its title opens the resource's page. Its media waits for the same tags, blurred when the moderator
 * tagged it (`ResourceModerationScope`).
 */
export function ResourceInstanceCard({ card, 'data-testid': testId }: ResourceInstanceCardProps) {
  const { ref, isVisible } = useViewportObserver({ rootMargin: '0px' });
  // The first web link people wrote for it, as a search row's link is
  const written = getResourceSearchRowUri(card);
  // A search row is no link the viewer had: the card's own, a web link of it for an identifier.
  const target = getResourceTarget(card, card.uri);
  return (
    <Container overrideDefaults ref={ref} className="@container/grid min-w-0" data-testid={testId}>
      <ResourceSurfaceProvider surface="card">
        <ResourceModerationScope uri={target.uri} spellings={target.spellings} isOnScreen={isVisible}>
          <ResourceCard
            card={card}
            href={written}
            isOnScreen={isVisible}
            actions={
              <ResourceActions
                uri={target.uri}
                spellings={target.spellings}
                postUri={getHttpUrl(written)}
                collectionsCount={card.collections}
                tagsLabel={getResourceTagsLabel(card)}
                linkUrl={getResourceLinks(card, written).linkUrl}
                title={card.name}
                // The row's other links' tags join its own, read with them, as on a feed's card
                card={card}
                isOnScreen={isVisible}
              />
            }
          />
        </ResourceModerationScope>
      </ResourceSurfaceProvider>
    </Container>
  );
}
