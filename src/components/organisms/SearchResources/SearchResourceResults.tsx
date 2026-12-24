'use client';

import { CalendarDays, List, type LucideIcon, Map as MapIcon, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Typography } from '@/atoms/Typography/Typography';
import { isPinakesConfigured } from '@/config/pinakes';
import {
  type TResourceResultsView,
  useResourceResultsView,
} from '@/hooks/useResourceResultsView/useResourceResultsView';
import { useResourceSearch } from '@/hooks/useResourceSearch/useResourceSearch';
import { useResourceSearchFilters } from '@/hooks/useResourceSearchFilters/useResourceSearchFilters';
import { useSearchCriteria } from '@/hooks/useSearchCriteria/useSearchCriteria';
import {
  canNarrowTags,
  type TResourceFeedSearch,
  useSearchResourceQuery,
} from '@/hooks/useSearchResourceQuery/useSearchResourceQuery';
import { useTagSearch } from '@/hooks/useTagSearch/useTagSearch';
import { useUserDetails } from '@/hooks/useUserDetails/useUserDetails';
import { loadMapLibrary } from '@/libs/maps/maplibre';
import { formatPublicKey } from '@/libs/utils/utils';
import { PostTag } from '@/molecules/PostTag/PostTag';
import { ResourceItem } from '@/molecules/ResourceCard/ResourceItem';
import { SearchResultsEmpty } from '@/molecules/SearchResultsEmpty/SearchResultsEmpty';
import { ResourceTimelineFeed } from '@/organisms/Timeline/Feed/ResourceTimelineFeed/ResourceTimelineFeed';
import type { LayoutType } from '@/stores/home/home.types';
import type { SearchResourceResults as Messages } from '../../../../messages/en-US.json';
import { SearchEventAgenda } from './SearchEventAgenda';
import { SearchResourceMap } from './SearchResourceMap';

/** Related tags offered at once. */
const RELATED_TAGS_SHOWN = 8;

/** The app's secondary pill (`variant="outline"` on the page): a filter that is on, pressed to remove it. */
const ACTIVE_FILTER_CLASS =
  'max-w-full min-w-0 border-foreground/30 bg-background text-foreground hover:border-foreground/50 hover:bg-background/60';

/** A list of results as its view button names it. `listKey`: the `SearchResourceResults` message. */
type TListView = { listKey: keyof typeof Messages; icon: LucideIcon };
/** A plain list: places, and events in any order but soonest first. */
const LIST_VIEW: TListView = { listKey: 'list', icon: List };

/**
 * The kinds whose results have a place: their search can be seen on a map; events list as an agenda
 * (by day) while they come soonest first.
 */
const MAPPED_KINDS: Readonly<Record<string, TListView & { kind: 'event' | 'place' }>> = {
  event: { kind: 'event', listKey: 'agenda', icon: CalendarDays },
  place: { kind: 'place', ...LIST_VIEW },
};

/**
 * SearchResourceResults
 *
 * The External resources tab of `/search`: the resource search of the box with the URL's filters
 * (`useSearchResourceQuery`; kind, type, order, tags and rows are picked in the filter panel,
 * `SearchResourceFilters`). Above the results: the person and the collection the search is narrowed
 * to (each removable), and the related tags, which narrow a tag search (every tag must match) or, on
 * a text search, start a tag search. A searched link's card goes on top.
 *
 * A search of Events lists as an agenda (`SearchEventAgenda`: by day, each calendar occurrence an
 * event of its own) while its order is Upcoming, soonest first, which is the order of days. In any
 * other order (past events have no Upcoming) the same cards list as the search ranks them, with no
 * days, and the view is named List: grouping by day would undo the order picked. Not the list of
 * links every other kind has: that shows a link once, and the dates of a calendar whose dates have no
 * page of their own (a holiday calendar's) share one. A search of
 * Events or Places can be seen on a map instead
 * (`SearchResourceMap`), picked above the results and kept in the URL (`useResourceResultsView`).
 * The map's library starts loading as the pointer or the keyboard reaches Map, so the map is drawn
 * sooner once it is pressed; nothing of a map (no tile) is asked for before then.
 * Every other search, a searched link and a feed keep the list.
 *
 * With `feed`, the same list for a feed's External resources (Home): the panel's filters on the
 * feed's search, with no related tags. What the feed puts above its list (the composer) stays with
 * the feed (`TimelineFeed`), mounted once: this list loads on demand under it.
 *
 * With `agenda`, a feed's Events list as the agenda too (a saved feed): the list of links holds a
 * calendar once, so the dates that share its link would be one row; the agenda keeps each as an event with its own date.
 * As on Search, by day only while the order (the feed's saved one or the panel's, `sort`) is Upcoming.
 * The map and the search's controls stay Search's.
 */
export function SearchResourceResults({
  layout,
  feed,
  agenda = false,
}: {
  layout: LayoutType;
  feed?: TResourceFeedSearch;
  agenda?: boolean;
}) {
  const ui = useTranslations('SearchResourceResults');
  const searchText = useTranslations('useResourceSearch');
  const criteria = useSearchCriteria();
  const { addTagToSearch } = useTagSearch();
  const { setFilters } = useResourceSearchFilters();
  const {
    query,
    isPending,
    kindsFailed,
    retryKinds,
    kindsUnavailable,
    url,
    filters,
    sort,
    searchedTags,
    narrowTags,
    card,
  } = useSearchResourceQuery({ withKinds: true, feed });
  const { view, setView } = useResourceResultsView();
  // Events and Places of Search have an agenda and a map, which read the rows' own cards; only Pinakes
  // lists them, so without it there is neither
  // Own keys only: a kind such as `constructor` must not read a built-in property of the object
  const kind = filters.kind ?? '';
  const mapped =
    (!feed || (agenda && kind === 'event')) && !url && isPinakesConfigured() && Object.hasOwn(MAPPED_KINDS, kind)
      ? MAPPED_KINDS[kind]
      : null;
  // Days run from the earliest on: an agenda is the events soonest first, and no other order of them
  const isByDay = mapped?.kind === 'event' && sort === 'upcoming';
  const listView = mapped?.kind === 'event' && !isByDay ? LIST_VIEW : mapped;
  const read = useResourceSearch(query, { facets: true, ...(mapped ? { cards: true } : {}) });
  // Picked sub-kinds wait for the index's types: the list is loading, not empty; when those cannot be
  // read, they have nothing to search: the read's failure, with its retry
  const search = isPending
    ? { ...read, loading: true }
    : kindsFailed
      ? {
          ...read,
          error: searchText('searchingExternalResourcesIsNotAvailable'),
          retry: retryKinds,
          unavailable: kindsUnavailable,
        }
      : // What is related to a searched link waits for its card: while that is read the list is loading, and
        // when it cannot be, the list says so under the link, with a retry of the card's read (none where
        // no source reads one)
        card.pending
        ? { ...read, loading: true }
        : card.failed
          ? {
              ...read,
              error: searchText('searchingExternalResourcesIsNotAvailable'),
              retry: card.retry,
              unavailable: card.unavailable,
            }
          : read;
  const { userDetails: author } = useUserDetails(filters.author);

  const pickRelatedTag = (tag: string) => {
    if (criteria.mode !== 'tags') {
      addTagToSearch(tag, { addToRecent: true });
      return;
    }
    if (canNarrowTags(searchedTags.length, narrowTags.length)) setFilters({ narrowTags: [...narrowTags, tag] });
  };

  // What is related to a searched link takes no author or collection: those filters are not shown
  const authorName =
    filters.author && !url ? author?.name || formatPublicKey({ key: filters.author, length: 8 }) : null;
  const inCollection = url ? null : filters.inCollection;

  // A failed load is tried again by the map itself (`loadMapLibrary`)
  const warmMap = () => void loadMapLibrary().catch(() => {});

  const viewButton = (value: TResourceResultsView, label: string, Icon: LucideIcon, onApproach?: () => void) => (
    <Button
      type="button"
      variant={view === value ? 'secondary' : 'ghost'}
      size="sm"
      aria-pressed={view === value}
      onClick={() => setView(value)}
      onPointerEnter={onApproach}
      onFocus={onApproach}
      data-testid={`search-resource-view-${value}`}
    >
      <Icon aria-hidden="true" />
      {label}
    </Button>
  );

  const controls = (
    <Container overrideDefaults className="flex flex-col gap-3" data-testid="search-resource-controls">
      {listView && (
        <Container
          overrideDefaults
          role="group"
          aria-label={ui('view')}
          className="flex items-center gap-1"
          data-testid="search-resource-view"
        >
          {viewButton('list', ui(listView.listKey), listView.icon)}
          {viewButton('map', ui('map'), MapIcon, warmMap)}
        </Container>
      )}
      {(authorName || inCollection) && (
        <Container
          overrideDefaults
          className="flex flex-wrap items-center gap-2"
          data-testid="search-resource-active-filters"
        >
          {authorName && (
            <Button
              variant="outline"
              size="sm"
              aria-label={ui('removeSharedByName', { name: authorName })}
              onClick={() => setFilters({ author: null })}
              className={ACTIVE_FILTER_CLASS}
              data-testid="search-resource-author"
            >
              <span className="truncate" title={ui('sharedByName', { name: authorName })}>
                {ui('sharedByName', { name: authorName })}
              </span>
              <X />
            </Button>
          )}
          {inCollection && (
            <Button
              variant="outline"
              size="sm"
              aria-label={ui('removeInACollection')}
              onClick={() => setFilters({ inCollection: null })}
              className={ACTIVE_FILTER_CLASS}
              data-testid="search-resource-collection"
            >
              {ui('inACollection')}
              <X />
            </Button>
          )}
        </Container>
      )}
      {!feed && (narrowTags.length > 0 || search.relatedTags.length > 0) && (
        <Container overrideDefaults className="flex flex-wrap gap-2" data-testid="search-resource-related-tags">
          {narrowTags.map((tag) => (
            <PostTag
              key={tag}
              label={tag}
              selected
              showClose
              aria-label={ui('removeTag', { tag })}
              onClick={() => setFilters({ narrowTags: narrowTags.filter((picked) => picked !== tag) })}
              onClose={() => setFilters({ narrowTags: narrowTags.filter((picked) => picked !== tag) })}
            />
          ))}
          {search.relatedTags
            .filter((tag) => !narrowTags.includes(tag))
            .slice(0, RELATED_TAGS_SHOWN)
            .map((tag) => (
              <PostTag
                key={tag}
                label={tag}
                disabled={criteria.mode === 'tags' && !canNarrowTags(searchedTags.length, narrowTags.length)}
                onClick={() => pickRelatedTag(tag)}
              />
            ))}
        </Container>
      )}
      {search.reachTruncated && (
        <Typography size="sm" className="text-muted-foreground" data-testid="search-resource-reach-truncated">
          {ui('yourNetworkIsLarge')}
        </Typography>
      )}
      {/* Pinakes failed and the stream stood in; without Pinakes the stream is the search, nothing to say */}
      {search.source === 'nexus' && isPinakesConfigured() && (
        <Typography size="sm" className="text-muted-foreground" data-testid="search-resource-fallback-note">
          {ui('searchIsUnavailableRightNow')}
        </Typography>
      )}
    </Container>
  );

  if (mapped && view === 'map' && !feed) {
    return (
      <SearchResourceMap kind={mapped.kind} search={search} searchKey={JSON.stringify(query)}>
        {controls}
      </SearchResourceMap>
    );
  }
  if (mapped?.kind === 'event') {
    return (
      <SearchEventAgenda search={search} byDay={isByDay}>
        {!feed && controls}
      </SearchEventAgenda>
    );
  }

  return (
    <ResourceTimelineFeed
      // The searched link's card is on top: it is not listed again among what is related to it
      search={url ? { ...search, uris: search.uris.filter((uri) => uri !== url) } : search}
      layout={layout}
      // (read again with each retry of its card's read)
      leadingItem={url ? <ResourceItem key={card.retries} uri={url} data-testid="search-resource-top" /> : undefined}
      emptyState={feed ? undefined : <SearchResultsEmpty isCollections={false} isResources />}
    >
      {!feed && controls}
    </ResourceTimelineFeed>
  );
}
