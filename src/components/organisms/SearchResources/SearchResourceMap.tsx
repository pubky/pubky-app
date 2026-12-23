'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
import { Typography } from '@/atoms/Typography/Typography';
import { CONTENT_AREA_STACK_CLASS } from '@/config/layoutClasses';
import { LAYOUT_DIMENSIONS } from '@/config/layoutDimensions';
import { MAP_FIT_MAX_ZOOM, MAP_RESULTS_MAX } from '@/config/maps';
import { useEventInstances } from '@/hooks/useEventInstances/useEventInstances';
import type { UseResourceSearchResult } from '@/hooks/useResourceSearch/useResourceSearch';
import { getDisplayLink } from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceItem } from '@/molecules/ResourceCard/ResourceItem';
import { ResourceLocationProvider } from '@/molecules/ResourceMap/ResourceLocationContext';
import { ResourceMap, type TResourceMapMarker } from '@/molecules/ResourceMap/ResourceMap';
import { SearchResultsEmpty } from '@/molecules/SearchResultsEmpty/SearchResultsEmpty';
import { TimelineErrorState } from '@/molecules/Timeline/TimelineErrorState';
import { ResourceInstanceCard } from '@/organisms/ResourceInstanceCard/ResourceInstanceCard';
import { clusterMapPoints } from '@/pipes/resource/resource.cluster';
import { getResourceInstanceKey, type TEventInstance } from '@/pipes/resource/resource.events';
import { getMapPoint } from '@/pipes/resource/resource.places';
import { getResourceSearchRowUri } from '@/pipes/resource/resource.search';
import type { TPinakesCard } from '@/services/pinakes/pinakes.types';
import type { SearchResourceMap as Messages } from '../../../../messages/en-US.json';

/** How close the map is taken to be before it says: the whole world, so near results start as one pin. */
const INITIAL_ZOOM = 0;

/** Room kept between the page's header and a pressed pin when its cards are brought into view. */
const PIN_ROOM_PX = 16;

/**
 * What the map says of each kind's results, as messages of the `SearchResourceMap` catalog namespace: each
 * sentence that counts them (`3 places here`, `Map of 12 events`), and the quiet line under the map.
 */
const KINDS = {
  place: {
    here: 'placesHere',
    noneLocated: 'noneOfThePlacesHasALocation',
    mapOf: 'mapOfPlaces',
    first: 'showingTheFirstPlaces',
    all: 'showingAllPlaces',
    soFar: 'showingThePlacesLoadedSoFar',
    selected: 'placesSelected',
    hint: 'pubkyMapsIsComing',
  },
  event: {
    here: 'eventsHere',
    noneLocated: 'noneOfTheEventsHasALocation',
    mapOf: 'mapOfEvents',
    first: 'showingTheFirstEvents',
    all: 'showingAllEvents',
    soFar: 'showingTheEventsLoadedSoFar',
    selected: 'eventsSelected',
    hint: 'eventsOnPubkyAreComing',
  },
} as const satisfies Record<string, Record<string, keyof typeof Messages>>;

interface SearchResourceMapProps {
  /** The kind searched: places, or events. */
  kind: keyof typeof KINDS;
  /** The search being shown, read with its rows' cards (`useResourceSearch` with `cards`). */
  search: UseResourceSearchResult;
  /** Which search it is (its query, spelled): another one starts with no pin selected. */
  searchKey: string;
  /** The search's controls, above the map. */
  children?: ReactNode;
}

/**
 * The map of a search of places or events: one pin for each result that has a point, the results
 * read so far only (the first page, then each page "Load more results" adds). Pins too close to
 * tell apart at the map's zoom share one that counts them (`clusterMapPoints`, in the browser: the
 * map asks Pinakes for nothing as it moves, and searches no area). A press on a group zooms into
 * it; on a pin, or on a group of results at one spot, it opens their real cards under the map, each
 * with its tag bar and saying where it is on a line with "Open in Maps" (the map above already
 * shows it). Each such press scrolls the page as far as the first card needs, but never so far that
 * the pressed pin goes under the page's header (`revealSelection`). A selection is of its search: another
 * search (`searchKey`) starts with none. Under the
 * map: how much it shows (at most `MAP_RESULTS_MAX` results, said too when none of them has a location),
 * and how many results have no location and so no pin. Every event is its own result, a calendar's
 * occurrences too (`useEventInstances`).
 * A search nothing matches shows search's own empty state (`SearchResultsEmpty`), as its list does.
 */
export function SearchResourceMap({ kind, search, searchKey, children }: SearchResourceMapProps) {
  const ui = useTranslations('SearchResourceMap');
  const { cards, calendars, loading, loadingMore, error, hasMore, loadMore, retry, unavailable } = search;
  const isEvents = kind === 'event';
  // The map shows so many results at most: past that it loads no more and says so. Counted as they come in,
  // an event still waiting for its details too, so no details are read for one the map leaves out
  const shown = cards.slice(0, MAP_RESULTS_MAX);
  const isCapped = cards.length >= MAP_RESULTS_MAX && (hasMore || cards.length > MAP_RESULTS_MAX);
  // An event's card shows its details (time zone, venue): read for the rows as the agenda reads them
  const events = useEventInstances(isEvents ? shown : [], calendars);
  const rows: readonly (TPinakesCard | TEventInstance)[] = isEvents ? events.instances : shown;
  const [zoom, setZoom] = useState(INITIAL_ZOOM);
  const [selected, setSelected] = useState<string[]>([]);
  // The pin last pressed, a new object on every press (the same pin's too): each reveals its cards once they render
  const [pressed, setPressed] = useState<{ pin: HTMLElement } | null>(null);
  // A selection is of the search it was made in: another search (a filter changed above the map) starts
  // with none, also when one of its results was selected before
  const [selectedFor, setSelectedFor] = useState(searchKey);
  if (selectedFor !== searchKey) {
    setSelectedFor(searchKey);
    setSelected([]);
    setPressed(null);
  }
  const selectionRef = useRef<HTMLDivElement>(null);
  const words = KINDS[kind];

  useEffect(() => {
    if (pressed) revealSelection(selectionRef.current?.firstElementChild, pressed.pin);
  }, [pressed]);

  const located = rows.flatMap((card) => {
    const point = getMapPoint(card.point);
    return point ? [{ id: getResourceInstanceKey(card), point, card }] : [];
  });
  const clusters = clusterMapPoints(located, zoom);
  const nameOf = (id: string) => {
    const card = located.find((item) => item.id === id)?.card;
    return card?.name?.trim() || (card ? getDisplayLink(card.uri) : '');
  };
  const markers: TResourceMapMarker[] = clusters.map((cluster) => ({
    id: cluster.id,
    point: cluster.point,
    label: cluster.ids.length > 1 ? ui(words.here, { count: cluster.ids.length }) : nameOf(cluster.ids[0]),
    ...(cluster.ids.length > 1 ? { count: cluster.ids.length } : {}),
    // A group that the closest zoom still shows as one opens its cards instead of zooming
    ...(cluster.bounds && zoom < MAP_FIT_MAX_ZOOM ? { bounds: cluster.bounds } : {}),
  }));
  const selectedPin = clusters.find((cluster) => cluster.ids.some((id) => selected.includes(id)));
  const selectedRows = located.filter((item) => selected.includes(item.id));
  const unplaced = rows.length - located.length;
  const isFirstRead = loading || (isEvents && cards.length > 0 && rows.length === 0 && events.isLoading);

  const loadMoreButton = hasMore && !isCapped && (
    <Button
      type="button"
      variant={ButtonVariant.SECONDARY}
      size="sm"
      disabled={loadingMore}
      onClick={() => void loadMore()}
      className="w-fit"
    >
      {loadingMore ? ui('loadingMoreResults') : ui('loadMoreResults')}
    </Button>
  );

  // No retry helps a search no source can answer
  const retryButton = !unavailable && (
    <Button variant={ButtonVariant.SECONDARY} type="button" onClick={retry}>
      {ui('tryAgain')}
    </Button>
  );
  // A next page that failed leaves the rows read and nothing more to ask for, and the last page's events
  // show once their details are read: neither is "all" yet
  const isComplete = !hasMore && !error && !events.isLoading;
  // The map shows no more though there are more: said with a map and without one
  const limitText = isCapped && !events.isLoading ? ui(words.first, { count: rows.length }) : null;

  // More results could not be read: the ones read stay, with a way to try again
  const moreError = error && rows.length > 0 && (
    <Container overrideDefaults className="flex flex-col items-start gap-2" data-testid="search-map-more-error">
      {/* Places and events are no posts: the failure says just what it is, as on a failed first page */}
      <TimelineErrorState message={error} />
      {retryButton}
    </Container>
  );

  let body: ReactNode;
  if (isFirstRead) {
    body = <Skeleton className="h-80 w-full sm:h-96" data-testid="search-map-loading" />;
  } else if (error && rows.length === 0) {
    body = (
      <Container overrideDefaults className="flex flex-col items-center gap-2" data-testid="search-map-error">
        <TimelineErrorState message={error} />
        {retryButton}
      </Container>
    );
  } else if (rows.length === 0) {
    // Nothing matches: search's one empty state, as the list of the same search shows it
    body = (
      <Container overrideDefaults className="flex flex-col items-center gap-3" data-testid="search-map-empty">
        <SearchResultsEmpty isCollections={false} isResources />
        {loadMoreButton}
      </Container>
    );
  } else if (located.length === 0) {
    body = (
      <Container overrideDefaults className="flex flex-col items-center gap-3 py-8" data-testid="search-map-empty">
        <Typography size="md" className="text-center text-muted-foreground">
          {ui(words.noneLocated, { count: rows.length })}
        </Typography>
        {limitText && (
          <Typography size="sm" className="text-center font-normal text-muted-foreground">
            {limitText}
          </Typography>
        )}
        {loadMoreButton}
        {moreError}
      </Container>
    );
  } else {
    body = (
      <>
        <ResourceMap
          markers={markers}
          label={ui(words.mapOf, { count: located.length })}
          mode="explore"
          size="wide"
          fit={located.map((item) => item.point)}
          selectedId={selectedPin?.id ?? null}
          onSelect={(id, pin) => {
            setSelected(clusters.find((cluster) => cluster.id === id)?.ids ?? []);
            setPressed({ pin });
          }}
          onZoom={setZoom}
        />
        <Container overrideDefaults className="flex flex-col gap-2">
          <Typography size="sm" data-testid="search-map-scope" className="font-normal text-muted-foreground">
            {limitText ?? ui(isComplete ? words.all : words.soFar, { count: rows.length })}
            {unplaced > 0 && ` ${ui('countHaveNoLocation', { count: unplaced })}`}
          </Typography>
          {loadMoreButton}
          {moreError}
        </Container>
        {/* Said once per press: the cards themselves are read when the viewer goes to them */}
        <Typography
          as="span"
          overrideDefaults
          role="status"
          data-testid="search-map-selection-status"
          className="sr-only"
        >
          {selectedRows.length > 0 ? ui(words.selected, { count: selectedRows.length }) : ''}
        </Typography>
        <Container
          as="section"
          ref={selectionRef}
          overrideDefaults
          aria-label={ui('selectedOnTheMap')}
          data-testid="search-map-selection"
          className="flex min-w-0 flex-col gap-4"
        >
          {selectedRows.length === 0 ? (
            <Typography size="sm" className="font-normal text-muted-foreground">
              {ui('selectAPinToSeeItsCard')}
            </Typography>
          ) : (
            // The map above shows where each is: its card says it on one line, with Open in Maps
            <ResourceLocationProvider variant="row">
              {selectedRows.map(({ id, card }) =>
                isEvents ? (
                  <ResourceInstanceCard key={id} card={card} data-testid="search-map-card" />
                ) : (
                  <ResourceItem key={id} uri={getResourceSearchRowUri(card)} data-testid="search-map-card" />
                ),
              )}
            </ResourceLocationProvider>
          )}
        </Container>
      </>
    );
  }

  return (
    <Container className={CONTENT_AREA_STACK_CLASS}>
      {children}
      {body}
      <Typography size="xs" data-testid="search-map-hint" className="font-normal text-muted-foreground">
        {ui(words.hint)}
      </Typography>
    </Container>
  );
}

/**
 * Brings the first card of a pressed pin into view: the cards open under the map, often below the
 * fold, and a press that changed nothing on screen reads as one that did nothing. The page moves
 * no further than the card's end (measured once: a place's card may still be loading), and stops
 * before the pin goes under the page's header. A card already in view moves nothing; with reduced
 * motion the page jumps.
 */
function revealSelection(card: Element | null | undefined, pin: HTMLElement) {
  if (!card) return;
  const { top, bottom } = card.getBoundingClientRect();
  if (top >= 0 && bottom <= window.innerHeight) return;
  const pinRoom = pin.getBoundingClientRect().top - LAYOUT_DIMENSIONS.HEADER_OFFSET_MAIN - PIN_ROOM_PX;
  const distance = Math.min(bottom - window.innerHeight, pinRoom);
  if (distance <= 0) return;
  const isReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollBy({ top: distance, behavior: isReduced ? 'instant' : 'smooth' });
}
