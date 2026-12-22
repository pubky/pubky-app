'use client';

import { Repeat } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { getResourceRoute } from '@/app/routes';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { TIMELINE_MAX_UNPRODUCTIVE_AUTO_LOADS } from '@/config/feed';
import { CONTENT_AREA_STACK_CLASS } from '@/config/layoutClasses';
import { useEventInstances } from '@/hooks/useEventInstances/useEventInstances';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll/useInfiniteScroll';
import type { UseResourceSearchResult } from '@/hooks/useResourceSearch/useResourceSearch';
import { cn } from '@/libs/utils/utils';
import { ResourceSurfaceProvider } from '@/molecules/ResourceCard/ResourceSurfaceContext';
import { ResourceCardSkeleton } from '@/molecules/ResourceCardSkeleton/ResourceCardSkeleton';
import { SearchResultsEmpty } from '@/molecules/SearchResultsEmpty/SearchResultsEmpty';
import { TimelineEndMessage } from '@/molecules/Timeline/TimelineEndMessage';
import { TimelineErrorState } from '@/molecules/Timeline/TimelineErrorState';
import { TimelineLoadingMore } from '@/molecules/Timeline/TimelineLoadingMore';
import { TimelineLoadMore } from '@/molecules/Timeline/TimelineLoadMore';
import { TimelineStateWrapper } from '@/molecules/Timeline/TimelineStateWrapper/TimelineStateWrapper';
import { ResourceInstanceCard } from '@/organisms/ResourceInstanceCard/ResourceInstanceCard';
import {
  getEventDayKey,
  getResourceInstanceKey,
  groupEventsByDay,
  type TEventInstance,
} from '@/pipes/resource/resource.events';
import { formatEventDay } from './SearchEventAgenda.utils';

const SKELETON_COUNT = 3;

interface SearchEventAgendaProps {
  /** The event search being shown, read with its rows' cards (`useResourceSearch` with `cards`). */
  search: UseResourceSearchResult;
  /**
   * The search lists its events soonest first (the Upcoming order): they show by day. In any other
   * order (Popular, Trending, Recent, Relevance, Nearest; past events have no Upcoming) they show as
   * the search ranks them, with no days.
   */
  byDay: boolean;
  /** The search's controls, above the list. */
  children?: ReactNode;
}

/**
 * The agenda of an event search: its events by the day each starts on (in the event's own time
 * zone, else UTC: `groupEventsByDay`), each day under its date block, each event as the app's card
 * of it with its tag bar (`ResourceInstanceCard`: when, in which zone, where on the map). Every
 * search row is an event of its own: a calendar's occurrences share one link and are not merged
 * into their calendar (`useEventInstances`).
 *
 * By day only for a search that lists soonest first (`byDay`): days run from the earliest on, which
 * is that order. A search in any other order keeps it: the same cards as the search ranks them, with
 * no date blocks (each card says when), so the best result stays on top and a next page goes under
 * the events already shown. An event without a date, which by day has its own heading, says "Date
 * not known" on its row there.
 *
 * Each card says what the source says of an event not going ahead as planned (an occurrence's
 * lifecycle, else the event's status). Above a calendar occurrence's card: a way to its calendar,
 * whose page lists its dates (they are the calendar's, not other dates of this event, so they are
 * not called that). "Repeats" shows only for an occurrence Pinakes marks as one date of a repeating
 * event; how often it repeats is never guessed. The list has the feeds' loading, error and
 * infinite-scroll states and search's own empty state (`SearchResultsEmpty`, as every other kind's
 * results), and one quiet line that events on Pubky are coming: nothing to press.
 */
export function SearchEventAgenda({ search, byDay, children }: SearchEventAgendaProps) {
  const ui = useTranslations('SearchEventAgenda');
  const { cards, calendars, loading, loadingMore, error, hasMore, loadMore, retry, unavailable } = search;
  const { instances, isLoading: isReadingDetails } = useEventInstances(cards, calendars);
  const { sentinelRef, isStalled, resumeAutoLoad } = useInfiniteScroll({
    onLoadMore: loadMore,
    hasMore,
    // Also while the events' details are read: the list does not grow meanwhile, and asking again
    // would pile page upon page
    isLoading: loadingMore || isReadingDetails,
    threshold: 3000,
    debounceMs: 20,
    itemCount: instances.length,
    maxUnproductiveLoads: TIMELINE_MAX_UNPRODUCTIVE_AUTO_LOADS,
  });
  // Days sort the events by their start: only a search that asked for that order is listed by day
  const days = byDay ? groupEventsByDay(instances) : null;
  const hasItems = instances.length > 0;
  // The first events wait for their details, so no event changes its day after it is shown
  const isFirstRead = loading || (cards.length > 0 && !hasItems && isReadingDetails);
  // No retry helps a search no source can answer
  const retryButton = unavailable ? null : (
    <Button variant={ButtonVariant.SECONDARY} type="button" onClick={retry}>
      {ui('tryAgain')}
    </Button>
  );

  return (
    <Container className={CONTENT_AREA_STACK_CLASS}>
      {children}
      <TimelineStateWrapper
        loading={isFirstRead}
        error={error}
        hasItems={hasItems}
        hasMore={hasMore}
        stalled={isStalled}
        loadingComponent={
          <ResourceSurfaceProvider surface="card">
            <Container overrideDefaults className="flex flex-col gap-4" data-testid="agenda-loading">
              {Array.from({ length: SKELETON_COUNT }).map((_, index) => (
                <ResourceCardSkeleton key={`agenda-skeleton-${index}`} withActions />
              ))}
            </Container>
          </ResourceSurfaceProvider>
        }
        errorComponent={
          <Container overrideDefaults className="flex flex-col items-center gap-2" data-testid="agenda-error">
            <TimelineErrorState message={error ?? ''} />
            {retryButton}
          </Container>
        }
        emptyComponent={<SearchResultsEmpty isCollections={false} isResources />}
      >
        <Container overrideDefaults className="flex flex-col gap-4">
          <Container
            overrideDefaults
            role="feed"
            aria-label={ui('events')}
            aria-busy={loading || isReadingDetails}
            data-testid="event-agenda"
            className={cn('flex flex-col', days ? 'gap-6' : 'gap-4')}
          >
            {days
              ? days.map(({ day, items }) => <AgendaDay key={day ?? 'undated'} day={day} events={items} />)
              : instances.map((event) => (
                  <AgendaEvent
                    key={getResourceInstanceKey(event)}
                    event={event}
                    isUndated={getEventDayKey(event) === null}
                  />
                ))}
          </Container>

          {hasItems && (loadingMore || isReadingDetails) && (
            <Container overrideDefaults data-testid="agenda-loading-more">
              <TimelineLoadingMore />
            </Container>
          )}

          {error && hasItems && (
            <Container overrideDefaults className="flex flex-col items-center gap-2">
              {/* Events are no posts: the failure says just what it is, as on a failed first page */}
              <TimelineErrorState message={error} />
              {retryButton}
            </Container>
          )}

          {/* A failed page stops paging (`hasMore` false), and the last page's events show once their details are
              read: until then the list has not ended */}
          {!loading && !hasMore && !loadingMore && !isReadingDetails && !error && hasItems && <TimelineEndMessage />}

          {hasMore && isStalled && !loadingMore && <TimelineLoadMore onLoadMore={resumeAutoLoad} />}

          {hasMore && !isStalled && !loading && (
            <Container overrideDefaults className="h-5" ref={sentinelRef} data-cy="timeline-sentinel" />
          )}
        </Container>
      </TimelineStateWrapper>
      <Typography size="xs" data-testid="agenda-hint" className="font-normal text-muted-foreground">
        {ui('eventsOnPubkyAreComing')}
      </Typography>
    </Container>
  );
}

/** One day of the agenda: its date block (the day's heading) beside its events. */
function AgendaDay({ day, events }: { day: string | null; events: TEventInstance[] }) {
  const ui = useTranslations('SearchEventAgenda');
  const locale = useLocale();
  const parts = day ? formatEventDay(day, locale) : null;
  return (
    <Container
      as="section"
      overrideDefaults
      data-testid="agenda-day"
      className="flex min-w-0 flex-col gap-3 sm:flex-row sm:gap-4"
    >
      {parts ? (
        <>
          <Typography as="h3" overrideDefaults className="sr-only">
            {parts.label}
          </Typography>
          <Container
            overrideDefaults
            aria-hidden="true"
            data-testid="agenda-date-block"
            className="flex h-fit w-fit shrink-0 items-baseline gap-2 rounded-md bg-card px-3 py-2 text-card-foreground sm:w-16 sm:flex-col sm:items-center sm:gap-0"
          >
            <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{parts.month}</span>
            <span className="text-2xl leading-8 font-bold">{parts.day}</span>
            <span className="text-xs font-medium text-muted-foreground">{parts.weekday}</span>
          </Container>
        </>
      ) : (
        <Typography as="h3" overrideDefaults className="shrink-0 text-sm font-medium text-muted-foreground sm:w-16">
          {ui('dateNotKnown')}
        </Typography>
      )}
      <Container overrideDefaults className="flex min-w-0 flex-1 flex-col gap-4">
        {events.map((event) => (
          <AgendaEvent key={getResourceInstanceKey(event)} event={event} />
        ))}
      </Container>
    </Container>
  );
}

/**
 * One event of the list: for a calendar occurrence a way to its calendar, then its card. `isUndated`:
 * the event has no date and no day's heading says so (a list not by day), so its row does.
 */
function AgendaEvent({ event, isUndated = false }: { event: TEventInstance; isUndated?: boolean }) {
  const ui = useTranslations('SearchEventAgenda');
  const { occurrence } = event;
  return (
    <Container as="article" overrideDefaults className="flex min-w-0 flex-col gap-2">
      {(occurrence || isUndated) && (
        <Container overrideDefaults className="flex min-w-0 flex-wrap items-center gap-2">
          {isUndated && (
            <Typography as="span" size="xs" data-testid="agenda-undated" className="font-medium text-muted-foreground">
              {ui('dateNotKnown')}
            </Typography>
          )}
          {occurrence?.recurrence_id && (
            <Typography
              as="span"
              size="xs"
              data-testid="agenda-repeats"
              className="flex items-center gap-1 font-medium text-muted-foreground"
            >
              <Repeat aria-hidden="true" className="size-3" />
              {ui('repeats')}
            </Typography>
          )}
          {occurrence && (
            <Link
              href={getResourceRoute(occurrence.feed_uri)}
              overrideDefaults
              className="text-xs font-medium text-muted-foreground hover:text-brand hover:underline"
            >
              {ui('moreFromThisFeed')}
            </Link>
          )}
        </Container>
      )}
      <ResourceInstanceCard card={event} data-testid="agenda-event" />
    </Container>
  );
}
