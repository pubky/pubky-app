import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UseResourceSearchResult } from '@/hooks/useResourceSearch/useResourceSearch';
import { parseResourceSearchFilters } from '@/hooks/useResourceSearchFilters/useResourceSearchFilters';
import type { UseSearchResourceQueryResult } from '@/hooks/useSearchResourceQuery/useSearchResourceQuery';
import type { TEventInstance } from '@/pipes/resource/resource.events';
import eventsFixture from '@/services/pinakes/fixtures/search.events.json';
import type { TPinakesCard } from '@/services/pinakes/pinakes.types';
import { LAYOUT } from '@/stores/home/home.types';
import { SearchResourceResults } from './SearchResourceResults';

// A saved feed of Events through the real agenda: the rows Pinakes answers, to the rows drawn
const ROWS: TPinakesCard[] = eventsFixture.items;
const FEED = { tags: ['holiday'], reach: 'all', sort: 'recent', needsIndex: true };

const mocks = vi.hoisted(() => ({ search: vi.fn(), query: vi.fn(), list: vi.fn() }));

vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => true,
}));
vi.mock('@/hooks/useResourceSearch/useResourceSearch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useResourceSearch/useResourceSearch')>()),
  useResourceSearch: mocks.search,
}));
vi.mock('@/hooks/useSearchResourceQuery/useSearchResourceQuery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useSearchResourceQuery/useSearchResourceQuery')>()),
  useSearchResourceQuery: mocks.query,
}));
vi.mock('@/hooks/useResourceSearchFilters/useResourceSearchFilters', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useResourceSearchFilters/useResourceSearchFilters')>()),
  useResourceSearchFilters: () => ({ setFilters: vi.fn() }),
}));
vi.mock('@/hooks/useUserDetails/useUserDetails', () => ({
  useUserDetails: () => ({ userDetails: undefined, isLoading: false }),
}));
vi.mock('@/hooks/useSearchCriteria/useSearchCriteria', () => ({ useSearchCriteria: () => ({ mode: 'none' }) }));
vi.mock('@/hooks/useTagSearch/useTagSearch', () => ({ useTagSearch: () => ({ addTagToSearch: vi.fn() }) }));
vi.mock('@/hooks/useResourceResultsView/useResourceResultsView', () => ({
  useResourceResultsView: () => ({ view: 'list', setView: vi.fn() }),
}));
// The rows' details are read by the hook (its own test): here each row is its own event at once
vi.mock('@/hooks/useEventInstances/useEventInstances', () => ({
  useEventInstances: (cards: TPinakesCard[]) => ({ instances: cards, isLoading: false }),
}));
vi.mock('@/hooks/useInfiniteScroll/useInfiniteScroll', () => ({
  useInfiniteScroll: () => ({ sentinelRef: vi.fn(), isStalled: false, resumeAutoLoad: vi.fn() }),
}));
vi.mock('@/organisms/ResourceInstanceCard/ResourceInstanceCard', () => ({
  ResourceInstanceCard: ({ card }: { card: TEventInstance }) => (
    <div data-testid="event-card" data-uri={card.uri} data-start={card.start ?? ''}>
      {card.name}
    </div>
  ),
}));
// The list a feed otherwise shows: one row per link
vi.mock('@/organisms/Timeline/Feed/ResourceTimelineFeed/ResourceTimelineFeed', () => ({
  ResourceTimelineFeed: ({ search }: { search: UseResourceSearchResult }) => {
    mocks.list(search.uris);
    return <div data-testid="resource-feed" />;
  },
}));

const read = (cards: TPinakesCard[] = ROWS, hasMore = false): UseResourceSearchResult => ({
  // The links read so far, each once: the calendar's three dates share one
  uris: [...new Set(cards.map((row) => row.uri))],
  cards,
  typeFacets: null,
  relatedTags: [],
  hostFacets: null,
  categoryFacets: null,
  source: 'pinakes',
  unavailable: false,
  reachTruncated: false,
  loading: false,
  loadingMore: false,
  error: null,
  hasMore,
  loadMore: vi.fn(async () => {}),
  retry: vi.fn(),
});
// `sort`: the order the query lists in, the feed's own or one it kept (`useSearchResourceQuery`)
const query = (
  search: string,
  sort: UseSearchResourceQueryResult['sort'] = 'upcoming',
): UseSearchResourceQueryResult => ({
  query: null,
  isPending: false,
  kindsFailed: false,
  retryKinds: vi.fn(),
  kindsUnavailable: false,
  url: null,
  filters: parseResourceSearchFilters(new URLSearchParams(search)),
  sort,
  defaultSort: 'upcoming',
  sorts: ['activity', 'trending', 'recent', 'upcoming'],
  searchedTags: ['holiday'],
  canMatchAll: false,
  narrowTags: [],
  typeFacets: null,
  sections: ['when', 'where'],
  isFiltersOnly: false,
  card: { pending: false, failed: false, unavailable: false, retry: vi.fn(), retries: 0 },
});

describe('SearchResourceResults for a saved feed of events', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.search.mockReturnValue(read());
    mocks.query.mockReturnValue(query('kind=event'));
  });

  it('draws each date of a calendar as a row of its own, with its date, though they share one link', () => {
    render(<SearchResourceResults layout={LAYOUT.COLUMNS} feed={FEED} agenda />);

    const rows = screen.getAllByTestId('event-card');
    expect(rows).toHaveLength(ROWS.length);
    const holidays = rows.filter((row) => row.getAttribute('data-uri')?.startsWith('https://calendar.google.com/'));
    expect(holidays.map((row) => [row.textContent, row.getAttribute('data-start')])).toEqual([
      ['National Day of Mourning', '2026-11-15T00:00:00Z'],
      ['Repentance Day (Saxony)', '2026-11-18T00:00:00Z'],
      ['Sunday of the Dead', '2026-11-22T00:00:00Z'],
    ]);
    expect(new Set(holidays.map((row) => row.getAttribute('data-uri'))).size).toBe(1);
    // Read with every row's own card; not the list of links, which holds the calendar once
    expect(mocks.search).toHaveBeenLastCalledWith(null, { facets: true, cards: true });
    expect(mocks.list).not.toHaveBeenCalled();
    // The feed's own page: no view to choose and none of Search's controls above the rows
    expect(screen.queryByRole('group', { name: 'View' })).toBeNull();
    expect(screen.queryByTestId('search-resource-controls')).toBeNull();
  });

  it('keeps the list for every other kind of a saved feed, and for a feed that is not a saved one', () => {
    mocks.query.mockReturnValue(query('kind=place'));
    const places = render(<SearchResourceResults layout={LAYOUT.COLUMNS} feed={FEED} agenda />);
    expect(screen.getByTestId('resource-feed')).toBeInTheDocument();
    expect(mocks.search).toHaveBeenLastCalledWith(null, { facets: true });
    places.unmount();

    mocks.query.mockReturnValue(query('kind=event'));
    render(<SearchResourceResults layout={LAYOUT.COLUMNS} feed={FEED} />);
    expect(screen.getByTestId('resource-feed')).toBeInTheDocument();
    expect(screen.queryByTestId('event-card')).toBeNull();
  });

  it.each([
    ['Recent', 'recent'],
    ['Popular', 'activity'],
  ] as const)(
    'lists a feed in %s as the search ranks it: no days, each date its own row, a next page under the first',
    (_, sort) => {
      mocks.query.mockReturnValue(query('kind=event', sort));
      const names = () => screen.getAllByTestId('event-card').map((row) => row.textContent);
      // The search's order, not the dates': a calendar's later date first, its earlier ones on the next page
      const firstPage = [ROWS[5], ROWS[4], ROWS[1]];
      mocks.search.mockReturnValue(read(firstPage, true));
      const { rerender } = render(<SearchResourceResults layout={LAYOUT.COLUMNS} feed={FEED} agenda />);
      expect(names()).toEqual(firstPage.map((row) => row.name));

      const both = [...firstPage, ROWS[0], ROWS[3], ROWS[2]];
      mocks.search.mockReturnValue(read(both));
      rerender(<SearchResourceResults layout={LAYOUT.COLUMNS} feed={FEED} agenda />);

      expect(names()).toEqual(both.map((row) => row.name));
      expect(screen.queryAllByTestId('agenda-day')).toHaveLength(0);
      expect(screen.queryAllByTestId('agenda-date-block')).toHaveLength(0);
      // The calendar's three dates are three rows in the one feed, each with its own date
      const rows = within(screen.getByRole('feed', { name: 'Events' })).getAllByTestId('event-card');
      expect(rows).toHaveLength(ROWS.length);
      expect(
        rows.filter((row) => row.getAttribute('data-uri') === ROWS[0].uri).map((row) => row.getAttribute('data-start')),
      ).toEqual([ROWS[4].start, ROWS[0].start, ROWS[2].start]);
      expect(mocks.list).not.toHaveBeenCalled();
    },
  );

  it('lists a feed in Upcoming by day, as Search does', () => {
    mocks.search.mockReturnValue(read([ROWS[2], ROWS[0], ROWS[4], ROWS[1]]));
    render(<SearchResourceResults layout={LAYOUT.COLUMNS} feed={FEED} agenda />);

    // One day each, from the earliest on, whatever order the rows came in
    const days = screen.getAllByTestId('agenda-day');
    expect(
      days.map((day) =>
        within(day)
          .getAllByTestId('event-card')
          .map((row) => row.textContent),
      ),
    ).toEqual([[ROWS[0].name], [ROWS[1].name], [ROWS[2].name], [ROWS[4].name]]);
    expect(screen.getAllByTestId('agenda-date-block')).toHaveLength(4);
  });
});
