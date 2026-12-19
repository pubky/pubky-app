import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SEARCH_RESOURCES_PREVIEW_COUNT } from '@/config/search';
import type { UseResourceSearchResult } from '@/hooks/useResourceSearch/useResourceSearch';
import { ResourceTimelineFeed } from '@/organisms/Timeline/Feed/ResourceTimelineFeed/ResourceTimelineFeed';
import type { TResourceQuery } from '@/pipes/resource/resource.search';
import articleFixture from '@/services/pinakes/fixtures/by-uri.article.json';
import eventFixture from '@/services/pinakes/fixtures/by-uri.event.json';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import type { TPinakesCard } from '@/services/pinakes/pinakes.types';
import { LAYOUT } from '@/stores/home/home.types';
import { SearchResources } from './SearchResources';

const mocks = vi.hoisted(() => ({
  search: vi.fn(),
  query: vi.fn(),
  fetchCardByUri: vi.fn(),
  resolveCard: vi.fn(),
  subscribeResolveOnView: vi.fn(),
}));

vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('@/hooks/useResourceModeration/useResourceLinkModeration', () => ({
  useResourceLinkModeration: () => ({ status: 'clear', reveal: () => {} }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/search' }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => true,
}));
vi.mock('@/controllers/pinakes/pinakes', () => ({
  PinakesController: {
    fetchCardByUri: mocks.fetchCardByUri,
    resolveCard: mocks.resolveCard,
    subscribeResolveOnView: mocks.subscribeResolveOnView,
    fetchGroup: vi.fn(async () => null),
    getNamedCalendarLinks: () => [],
    subscribeCalendarLinks: () => () => {},
  },
}));
vi.mock('@/hooks/useViewportObserver/useViewportObserver', () => ({
  useViewportObserver: () => ({ ref: () => {}, isVisible: true }),
}));
vi.mock('@/hooks/useInfiniteScroll/useInfiniteScroll', () => ({
  useInfiniteScroll: () => ({ sentinelRef: vi.fn(), isStalled: false, resumeAutoLoad: vi.fn() }),
}));
vi.mock('@/hooks/useResourceSearch/useResourceSearch', () => ({ useResourceSearch: mocks.search }));
vi.mock('@/hooks/useSearchResourceQuery/useSearchResourceQuery', () => ({ useSearchResourceQuery: mocks.query }));
vi.mock('@/hooks/useFeedLayoutResolution/useFeedLayoutResolution', () => ({
  useFeedLayoutResolution: () => ({ isVisualActive: false }),
}));
vi.mock('@/organisms/ResourceActions/ResourceActions', () => ({
  ResourceActions: ({ uri, title }: { uri: string; title?: string | null }) => (
    <div data-testid="resource-actions" data-uri={uri} data-title={title ?? ''} />
  ),
}));

const QUERY: TResourceQuery = {
  input: { kind: 'text', text: 'london' },
  sort: 'relevance',
  reach: 'all',
  viewer: null,
  collapse: true,
};

function toSearchCard(detail: TPinakesCard & Record<string, unknown>, overrides: Partial<TPinakesCard>): TPinakesCard {
  return {
    id: detail.id,
    uri: detail.uri,
    status: detail.status,
    type: detail.type ?? null,
    type_path: detail.type_path,
    name: detail.name ?? null,
    description: detail.description ?? null,
    image: detail.image ?? null,
    site: detail.site ?? null,
    point: detail.point ?? null,
    start: detail.start ?? null,
    end: detail.end ?? null,
    attribution: detail.attribution ?? null,
    group: detail.group ?? null,
    also_on: detail.also_on,
    embed: detail.embed ?? null,
    post: detail.post ?? null,
    open_in: detail.open_in,
    because: detail.because ?? null,
    labels: detail.labels ?? null,
    refs: detail.refs,
    collections: detail.collections,
    credits: detail.credits ?? null,
    ...overrides,
  };
}

const ARTICLE_CARD: TPinakesCard = toSearchCard(articleFixture, { name: 'London Guide', site: 'Example' });
const BOOK_CARD: TPinakesCard = toSearchCard(articleFixture, {
  id: 'book-1',
  uri: 'isbn:9780140328721',
  type: 'Book',
  type_path: ['Thing', 'CreativeWork', 'Book'],
  name: 'London Fields',
  site: 'Open Library',
  refs: [],
  also_on: [],
  open_in: [{ client: 'Open Library', url: 'https://openlibrary.org/isbn/9780140328721' }],
});
const EVENT_CARD: TPinakesCard = toSearchCard(eventFixture, {
  name: 'Principled Business Summit 2026',
  site: 'luma.com',
});
const YOUTUBE_CARD: TPinakesCard = toSearchCard(videoFixture, {
  id: 'yt-1',
  uri: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  name: 'London Walk',
  site: 'YouTube',
  refs: ['https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
});

const searchResult = (): UseResourceSearchResult => ({
  uris: [ARTICLE_CARD.uri, BOOK_CARD.uri, YOUTUBE_CARD.uri],
  cards: [ARTICLE_CARD, BOOK_CARD, YOUTUBE_CARD],
  cardsByUri: {
    [ARTICLE_CARD.uri]: ARTICLE_CARD,
    [BOOK_CARD.uri]: BOOK_CARD,
    [YOUTUBE_CARD.uri]: YOUTUBE_CARD,
  },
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
  hasMore: false,
  loadMore: vi.fn(async () => {}),
  retry: vi.fn(),
});

describe('Search result rows reuse /v1/search cards without by-uri fetches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.query.mockReturnValue({ query: QUERY, isPending: false, url: null });
    mocks.search.mockReturnValue(searchResult());
  });

  it('renders SearchResources items directly from search cards with zero by-uri calls', () => {
    render(<SearchResources />);

    expect(mocks.search).toHaveBeenCalledWith(QUERY, { limit: SEARCH_RESOURCES_PREVIEW_COUNT, latestOnFailure: true });
    expect(screen.getByText('London Guide')).toBeInTheDocument();
    expect(screen.getByText('London Fields')).toBeInTheDocument();
    expect(screen.getByText('London Walk')).toBeInTheDocument();
    expect(mocks.fetchCardByUri).not.toHaveBeenCalled();
    expect(mocks.resolveCard).not.toHaveBeenCalled();
    expect(mocks.subscribeResolveOnView).not.toHaveBeenCalled();
  });

  it('renders ResourceTimelineFeed items directly from search cards with zero by-uri calls', () => {
    render(<ResourceTimelineFeed search={searchResult()} layout={LAYOUT.CARDS} />);

    expect(screen.getByText('London Guide')).toBeInTheDocument();
    expect(screen.getByText('London Fields')).toBeInTheDocument();
    expect(screen.getByText('London Walk')).toBeInTheDocument();
    expect(mocks.fetchCardByUri).not.toHaveBeenCalled();
    expect(mocks.resolveCard).not.toHaveBeenCalled();
    expect(mocks.subscribeResolveOnView).not.toHaveBeenCalled();
  });

  it('enriches on-screen Event search rows via by-uri while keeping non-event rows at zero by-uri calls', async () => {
    mocks.fetchCardByUri.mockResolvedValue(eventFixture);
    const withEvent: UseResourceSearchResult = {
      ...searchResult(),
      uris: [ARTICLE_CARD.uri, BOOK_CARD.uri, EVENT_CARD.uri],
      cardsByUri: {
        [ARTICLE_CARD.uri]: ARTICLE_CARD,
        [BOOK_CARD.uri]: BOOK_CARD,
        [EVENT_CARD.uri]: EVENT_CARD,
      },
    };

    render(<ResourceTimelineFeed search={withEvent} layout={LAYOUT.CARDS} />);

    expect(screen.getByText('London Guide')).toBeInTheDocument();
    expect(screen.getByText('London Fields')).toBeInTheDocument();
    expect(screen.getByText('Principled Business Summit 2026')).toBeInTheDocument();
    expect(await screen.findByText(/CDT/)).toBeInTheDocument();
    expect(mocks.fetchCardByUri).toHaveBeenCalledTimes(1);
    expect(mocks.fetchCardByUri).toHaveBeenCalledWith({ uri: EVENT_CARD.uri });
  });

  it('renders an all-day event row without UTC times once enriched via by-uri', async () => {
    const allDaySearchCard: TPinakesCard = {
      ...EVENT_CARD,
      uri: 'https://luma.com/holiday-2026',
      name: 'Winter Holiday',
      start: '2026-12-24T00:00:00Z',
      end: '2026-12-25T00:00:00Z',
    };
    mocks.fetchCardByUri.mockResolvedValue({
      ...eventFixture,
      uri: allDaySearchCard.uri,
      name: 'Winter Holiday',
      start: '2026-12-24T00:00:00Z',
      end: '2026-12-25T00:00:00Z',
      tz: 'Europe/Zurich',
      all_day: true,
    });
    const withAllDay: UseResourceSearchResult = {
      ...searchResult(),
      uris: [allDaySearchCard.uri],
      cardsByUri: { [allDaySearchCard.uri]: allDaySearchCard },
    };

    render(<ResourceTimelineFeed search={withAllDay} layout={LAYOUT.CARDS} />);

    expect(await screen.findByText('Dec 24, 2026')).toBeInTheDocument();
    expect(screen.queryByText(/UTC/)).not.toBeInTheDocument();
  });
});
