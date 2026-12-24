'use client';

import { useTranslations } from 'next-intl';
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
import { getEventDateLinks, getEventFeed, type TEventInstance } from '@/pipes/resource/resource.events';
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
 * calendar people tagged, unless the occurrence has a link of its own (a Meetup date's page): then the
 * card, its composer, copy and save act on that link alone, the calendar's links left out
 * (`getEventDateLinks`). The tags on the row's other links join its own, as on a feed's card (`card`);
 * its title opens the resource's page. Its media waits for the same tags, blurred when the moderator
 * tagged it (`ResourceModerationScope`).
 */
export function ResourceInstanceCard({ card, 'data-testid': testId }: ResourceInstanceCardProps) {
  const cardText = useTranslations('ResourceCard');
  const typeWords = useTranslations('ResourceTypeWords');
  const { ref, isVisible } = useViewportObserver({ rootMargin: '0px' });
  // A calendar's date with a link of its own (a Meetup date's page) is that link's: its `refs` are the
  // calendar's, a resource of its own, so the date is never shared, saved or removed as the calendar.
  const feed = getEventFeed(card, null);
  const isOwnDate = feed !== null && getEventDateLinks([card.uri], feed, card).length > 0;
  // Else the first web link people wrote for it, as a search row's link is (a calendar's date with no
  // link of its own: the calendar's). A date that is a place on its calendar's page (`#dec-24`) opens there
  const written = isOwnDate || card.uri.includes('#') ? card.uri : getResourceSearchRowUri(card);
  // A search row is no link the viewer had: the card's own, a web link of it for an identifier.
  const cardTarget = getResourceTarget(card, card.uri);
  const target =
    feed && isOwnDate
      ? { uri: cardTarget.uri, spellings: getEventDateLinks(cardTarget.spellings, feed, card) }
      : cardTarget;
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
                // A date's row carries the calendar's count
                collectionsCount={isOwnDate ? 0 : card.collections}
                tagsLabel={getResourceTagsLabel(card, typeWords, cardText)}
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
