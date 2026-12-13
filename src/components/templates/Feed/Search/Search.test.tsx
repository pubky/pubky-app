import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SearchCriteria } from '@/hooks/useSearchCriteria/useSearchCriteria';
import { CONTENT, LAYOUT } from '@/stores/home/home.types';
import { useSearchStore } from '@/stores/search/search.store';
import { Search } from './Search';

const {
  mockUseIsMobile,
  mockUseSearchCriteria,
  mockHomeState,
  mockLayoutResolution,
  mockResourceFilters,
  mockResourceListMounted,
} = vi.hoisted(() => ({
  mockUseIsMobile: vi.fn(() => false),
  mockUseSearchCriteria: vi.fn((): SearchCriteria => ({ mode: 'tags', tags: ['pubky'] })),
  mockHomeState: { content: 'all', setContent: vi.fn() },
  mockLayoutResolution: { isVisualActive: false, effectiveLayout: 'columns' },
  mockResourceFilters: { hasFilters: false, isFiltersSearch: false, clearFilters: vi.fn() },
  mockResourceListMounted: vi.fn(),
}));

// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('@/hooks/useResourceSearchFilters/useResourceSearchFilters', () => ({
  useResourceSearchFilters: () => mockResourceFilters,
}));

// A Pinakes is configured unless a case turns it off: the External resources filters of a URL apply
// (`useResourceFiltersTab`)
const pinakes = vi.hoisted(() => ({ configured: true }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => pinakes.configured,
}));

vi.mock('@/hooks/useIsMobile/useIsMobile', () => ({
  useIsMobile: () => mockUseIsMobile(),
}));

vi.mock('@/hooks/useSearchCriteria/useSearchCriteria', () => ({
  useSearchCriteria: () => mockUseSearchCriteria(),
}));

vi.mock('@/hooks/useFeedLayoutResolution/useFeedLayoutResolution', () => ({
  useFeedLayoutResolution: () => mockLayoutResolution,
}));

vi.mock('@/stores/home/home.store', () => ({
  useHomeStore: (selector: (state: typeof mockHomeState) => unknown) => selector(mockHomeState),
}));

vi.mock('@/organisms/Collections/SearchCollections/SearchCollections', () => ({
  SearchCollections: () => <div data-testid="search-collections">SearchCollections</div>,
}));

vi.mock('@/organisms/SearchPeople/SearchPeople', () => ({
  SearchPeople: () => <div data-testid="search-people">SearchPeople</div>,
}));

vi.mock('@/organisms/SearchResources/SearchResourceResults', async () => {
  const { useEffect } = await import('react');
  return {
    SearchResourceResults: ({ layout }: { layout: string }) => {
      // Once per mount: a list that starts over is mounted again
      useEffect(() => {
        mockResourceListMounted();
      }, []);
      return <div data-testid="search-resource-results" data-layout={layout} />;
    },
  };
});
vi.mock('@/organisms/SearchResources/SearchResources', () => ({
  SearchResources: () => <div data-testid="search-resources">SearchResources</div>,
}));

vi.mock('@/organisms/SearchContentTags/SearchContentTags', () => ({
  SearchContentTags: () => <div data-testid="search-content-tags">SearchContentTags</div>,
}));

vi.mock('@/organisms/SearchInput/SearchInput', () => ({
  SearchInput: ({ autoFocus }: { autoFocus?: boolean }) => (
    <div data-auto-focus={String(Boolean(autoFocus))} data-testid="search-input">
      SearchInput
    </div>
  ),
}));

vi.mock('@/organisms/Timeline/Feed/TimelineFeed/TimelineFeed', () => ({
  TimelineFeed: ({ variant }: { variant: string }) => (
    <div data-testid="timeline-feed" data-variant={variant}>
      TimelineFeed
    </div>
  ),
}));

vi.mock('@/molecules/SearchEmptyState/SearchEmptyState', () => ({
  SearchEmptyState: () => <div data-testid="search-empty-state">SearchEmptyState</div>,
}));

vi.mock('@/atoms/Container/Container', () => ({
  Container: ({
    children,
    overrideDefaults: _overrideDefaults,
    ...props
  }: {
    children: React.ReactNode;
    overrideDefaults?: boolean;
    [key: string]: unknown;
  }) => (
    <div data-testid="container" {...props}>
      {children}
    </div>
  ),
}));

// Too long for a post search, so external resources only (`useSearchCriteria`'s `resource` mode)
const LINK_SEARCH: SearchCriteria = {
  mode: 'resource',
  query: 'https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq',
  input: { kind: 'url', url: 'https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq' },
};
const IDENTIFIER_SEARCH: SearchCriteria = {
  mode: 'resource',
  query: 'doi:10.1038/nature14539-and-a-long-suffix',
  input: { kind: 'key', key: 'doi:10.1038/nature14539-and-a-long-suffix' },
};

describe('Search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseIsMobile.mockReturnValue(false);
    mockUseSearchCriteria.mockReturnValue({ mode: 'tags', tags: ['pubky'] });
    mockHomeState.content = CONTENT.ALL;
    mockLayoutResolution.isVisualActive = false;
    mockLayoutResolution.effectiveLayout = LAYOUT.COLUMNS;
    mockResourceFilters.hasFilters = false;
    mockResourceFilters.isFiltersSearch = false;
    pinakes.configured = true;
    // (the search a Visual list was kept for is the session's)
    useSearchStore.getState().reset();
  });

  it('opens the External resources tab for a search shared with its filters', () => {
    mockResourceFilters.hasFilters = true;
    render(<Search />);
    expect(mockHomeState.setContent).toHaveBeenCalledWith(CONTENT.RESOURCES);
  });

  it('leaves the Content alone for a plain search', () => {
    render(<Search />);
    expect(mockHomeState.setContent).not.toHaveBeenCalled();
  });

  it('drops the External resources filters when another Content is picked', () => {
    mockResourceFilters.hasFilters = true;
    mockHomeState.content = CONTENT.RESOURCES;
    const { rerender } = render(<Search />);
    expect(mockResourceFilters.clearFilters).not.toHaveBeenCalled();

    mockHomeState.content = CONTENT.LINKS;
    rerender(<Search />);
    expect(mockResourceFilters.clearFilters).toHaveBeenCalledTimes(1);
  });

  it('renders TimelineFeed with SEARCH variant when tags are present', () => {
    render(<Search />);

    const timelineFeed = screen.getByTestId('timeline-feed');
    expect(timelineFeed).toBeInTheDocument();
    expect(timelineFeed).toHaveAttribute('data-variant', 'search');
  });

  it('renders the People and Collections sections and Posts heading in the default view', () => {
    render(<Search />);

    expect(screen.getByTestId('search-people')).toBeInTheDocument();
    expect(screen.getByTestId('search-collections')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Posts' })).toBeInTheDocument();
    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
  });

  it('renders the People section above the Collections section', () => {
    render(<Search />);

    const people = screen.getByTestId('search-people');
    const collections = screen.getByTestId('search-collections');
    expect(people.compareDocumentPosition(collections) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders the External resources section between Collections and Posts in the default view', () => {
    render(<Search />);

    const collections = screen.getByTestId('search-collections');
    const resources = screen.getByTestId('search-resources');
    const postsHeading = screen.getByRole('heading', { name: 'Posts' });
    expect(collections.compareDocumentPosition(resources) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(resources.compareDocumentPosition(postsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders only the resources feed under its heading for the External resources filter', () => {
    mockHomeState.content = CONTENT.RESOURCES;

    render(<Search />);

    expect(screen.getByRole('heading', { name: 'External resources', level: 2 })).toBeInTheDocument();
    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-variant', 'search');
    expect(screen.queryByTestId('search-people')).not.toBeInTheDocument();
    expect(screen.queryByTestId('search-collections')).not.toBeInTheDocument();
    expect(screen.queryByTestId('search-resources')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Posts' })).not.toBeInTheDocument();
  });

  it('shows the External resources tab for a full-text search too, under the Tags pivot', () => {
    mockHomeState.content = CONTENT.RESOURCES;
    mockUseSearchCriteria.mockReturnValue({ mode: 'content', query: 'daft punk' });

    render(<Search />);

    expect(screen.getByRole('heading', { name: 'External resources', level: 2 })).toBeInTheDocument();
    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-variant', 'search');
    expect(screen.getByTestId('search-content-tags')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Posts' })).not.toBeInTheDocument();
  });

  it('shows the External resources section in a full-text search of All, above Posts', () => {
    mockUseSearchCriteria.mockReturnValue({ mode: 'content', query: 'daft punk' });

    render(<Search />);

    const resources = screen.getByTestId('search-resources');
    const postsHeading = screen.getByRole('heading', { name: 'Posts' });
    expect(resources.compareDocumentPosition(postsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
  });

  it('shows external resources only for a link no post search takes', () => {
    mockUseSearchCriteria.mockReturnValue(LINK_SEARCH);

    const { rerender } = render(<Search />);
    expect(screen.getByRole('heading', { name: 'External resources', level: 2 })).toBeInTheDocument();
    expect(screen.getByTestId('search-resource-results')).toBeInTheDocument();
    expect(screen.queryByTestId('timeline-feed')).not.toBeInTheDocument();
    expect(screen.queryByTestId('search-invalid-query')).not.toBeInTheDocument();

    mockHomeState.content = CONTENT.RESOURCES;
    rerender(<Search />);
    expect(screen.getByRole('heading', { name: 'External resources', level: 2 })).toBeInTheDocument();
    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-variant', 'search');
    expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();
  });

  // Nothing else is on the page for such a search: the All tab's section, which is not there with nothing
  // to list, would leave it blank for no match, a failed read, or no Pinakes to ask
  describe.each([
    ['a link', LINK_SEARCH],
    ['an identifier', IDENTIFIER_SEARCH],
  ])('%s no post search takes, under a Content other than External resources', (_name, criteria) => {
    it.each([
      ['All', CONTENT.ALL, LAYOUT.COLUMNS, false, LAYOUT.COLUMNS],
      ['All, in cards', CONTENT.ALL, LAYOUT.CARDS, false, LAYOUT.CARDS],
      ['Posts', CONTENT.SHORT, LAYOUT.COLUMNS, false, LAYOUT.COLUMNS],
      ['Images', CONTENT.IMAGES, LAYOUT.WIDE, false, LAYOUT.WIDE],
      ['All under Visual, which has no resource tiles', CONTENT.ALL, LAYOUT.VISUAL, true, LAYOUT.COLUMNS],
      ['Images under Visual', CONTENT.IMAGES, LAYOUT.VISUAL, true, LAYOUT.COLUMNS],
      // Visual resolves the tab back to All
      ['External resources under Visual', CONTENT.RESOURCES, LAYOUT.VISUAL, true, LAYOUT.COLUMNS],
    ])(
      'lists the results under their heading, as the tab does, never the section (%s)',
      (_content, content, effectiveLayout, isVisualActive, layout) => {
        mockUseSearchCriteria.mockReturnValue(criteria);
        mockHomeState.content = content;
        mockLayoutResolution.effectiveLayout = effectiveLayout;
        mockLayoutResolution.isVisualActive = isVisualActive;

        render(<Search />);

        expect(screen.getByRole('heading', { name: 'External resources', level: 2 })).toBeInTheDocument();
        expect(screen.getByTestId('search-resource-results')).toHaveAttribute('data-layout', layout);
        expect(screen.queryByTestId('search-resources')).not.toBeInTheDocument();
        expect(screen.queryByTestId('timeline-feed')).not.toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: 'Posts' })).not.toBeInTheDocument();
        expect(screen.queryByTestId('search-empty-state')).not.toBeInTheDocument();
        expect(screen.getByTestId('search-input')).toHaveAttribute('data-auto-focus', 'false');
      },
    );

    it.each([
      ['All', false],
      ['the Visual layout', true],
    ])('lists them without Pinakes too, where the list says search is not available (%s)', (_name, isVisualActive) => {
      pinakes.configured = false;
      mockUseSearchCriteria.mockReturnValue(criteria);
      mockLayoutResolution.isVisualActive = isVisualActive;

      render(<Search />);

      expect(screen.getByRole('heading', { name: 'External resources', level: 2 })).toBeInTheDocument();
      expect(screen.getByTestId('search-resource-results')).toHaveAttribute('data-layout', LAYOUT.COLUMNS);
      expect(screen.queryByTestId('search-resources')).not.toBeInTheDocument();
      expect(screen.queryByTestId('search-empty-state')).not.toBeInTheDocument();
      // No tab opens for it
      expect(mockHomeState.setContent).not.toHaveBeenCalled();
    });
  });

  it('starts the list of a link or identifier search over for another search, as the tab does', () => {
    mockUseSearchCriteria.mockReturnValue(IDENTIFIER_SEARCH);
    const { rerender } = render(<Search />);
    rerender(<Search />);
    expect(mockResourceListMounted).toHaveBeenCalledTimes(1);

    mockUseSearchCriteria.mockReturnValue(LINK_SEARCH);
    rerender(<Search />);
    expect(mockResourceListMounted).toHaveBeenCalledTimes(2);
  });

  it('renders the bare feed when the content filter is not All', () => {
    mockHomeState.content = CONTENT.COLLECTIONS;

    render(<Search />);

    expect(screen.queryByTestId('search-people')).not.toBeInTheDocument();
    expect(screen.queryByTestId('search-collections')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Posts' })).not.toBeInTheDocument();
    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
  });

  it('renders the bare feed when visual layout is active', () => {
    mockLayoutResolution.isVisualActive = true;

    render(<Search />);

    expect(screen.queryByTestId('search-people')).not.toBeInTheDocument();
    expect(screen.queryByTestId('search-collections')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Posts' })).not.toBeInTheDocument();
    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
  });

  it('renders full-text results and keeps the mobile input collapsed when q is present', () => {
    mockUseSearchCriteria.mockReturnValue({ mode: 'content', query: 'bitcoin wallet' });

    render(<Search />);

    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
    expect(screen.getByTestId('search-input')).toHaveAttribute('data-auto-focus', 'false');
    // A full-text query shows the Tags pivot row above its feed — People and
    // Collections stay tag-driven
    expect(screen.getByTestId('search-content-tags')).toBeInTheDocument();
    expect(screen.queryByTestId('search-people')).not.toBeInTheDocument();
    expect(screen.queryByTestId('search-collections')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Posts', level: 2 })).toBeInTheDocument();
  });

  it('renders the Tags pivot row above the Posts heading and full-text feed', () => {
    mockUseSearchCriteria.mockReturnValue({ mode: 'content', query: 'bitcoin wallet' });

    render(<Search />);

    const tagsRow = screen.getByTestId('search-content-tags');
    const postsHeading = screen.getByRole('heading', { name: 'Posts', level: 2 });
    const feed = screen.getByTestId('timeline-feed');
    expect(tagsRow.compareDocumentPosition(postsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(postsHeading.compareDocumentPosition(feed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('mounts the Tags pivot row only for full-text results', () => {
    render(<Search />);
    expect(screen.queryByTestId('search-content-tags')).not.toBeInTheDocument();

    mockUseSearchCriteria.mockReturnValue({ mode: 'none' });
    render(<Search />);
    expect(screen.queryByTestId('search-content-tags')).not.toBeInTheDocument();
  });

  it('lists external resources for filters alone (the links a user shared), with no text or tags', () => {
    mockUseSearchCriteria.mockReturnValue({ mode: 'none' });
    mockResourceFilters.hasFilters = true;
    mockResourceFilters.isFiltersSearch = true;
    mockHomeState.content = CONTENT.RESOURCES;

    render(<Search />);

    expect(screen.getByRole('heading', { name: 'External resources', level: 2 })).toBeInTheDocument();
    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-variant', 'search');
    expect(screen.queryByTestId('search-empty-state')).not.toBeInTheDocument();
  });

  it('lists filters alone in columns while the Visual layout is picked, with no note', () => {
    mockUseSearchCriteria.mockReturnValue({ mode: 'none' });
    mockResourceFilters.hasFilters = true;
    mockResourceFilters.isFiltersSearch = true;
    mockLayoutResolution.isVisualActive = true;

    render(<Search />);

    expect(screen.getByRole('heading', { name: 'External resources', level: 2 })).toBeInTheDocument();
    expect(screen.getByTestId('search-resource-results')).toHaveAttribute('data-layout', 'columns');
    expect(screen.queryByText(/Visual layout/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('timeline-feed')).not.toBeInTheDocument();
  });

  it.each<[string, SearchCriteria]>([
    ['a tag search', { mode: 'tags', tags: ['bitcoin'] }],
    ['a full-text search', { mode: 'content', query: 'bitcoin wallet' }],
  ])('keeps the External resources filters of %s under the Visual layout, listed in columns', (_name, criteria) => {
    mockUseSearchCriteria.mockReturnValue(criteria);
    mockResourceFilters.hasFilters = true;
    mockLayoutResolution.isVisualActive = true;
    mockHomeState.content = CONTENT.RESOURCES;

    const { rerender } = render(<Search />);

    expect(screen.getByRole('heading', { name: 'External resources', level: 2 })).toBeInTheDocument();
    expect(screen.getByTestId('search-resource-results')).toHaveAttribute('data-layout', 'columns');
    // Not the feed, which shows posts under Visual and turns the tab into All
    expect(screen.queryByTestId('timeline-feed')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Posts' })).not.toBeInTheDocument();

    // Visual reads the tab as All: that is not the viewer leaving it
    mockHomeState.content = CONTENT.ALL;
    rerender(<Search />);
    expect(mockResourceFilters.clearFilters).not.toHaveBeenCalled();
    expect(screen.getByTestId('search-resource-results')).toBeInTheDocument();

    // A post type picked there is
    mockHomeState.content = CONTENT.IMAGES;
    rerender(<Search />);
    expect(mockResourceFilters.clearFilters).toHaveBeenCalledTimes(1);
  });

  it.each<[string, SearchCriteria]>([
    ['a tag search', { mode: 'tags', tags: ['bitcoin'] }],
    ['a full-text search', { mode: 'content', query: 'bitcoin wallet' }],
  ])(
    'keeps the list of %s under Visual when its last External resources filter is reset, as the tab stays',
    (_name, criteria) => {
      mockUseSearchCriteria.mockReturnValue(criteria);
      mockResourceFilters.hasFilters = true;
      mockLayoutResolution.isVisualActive = true;
      // The filters opened the tab, and no feed is mounted under the list to turn it into All
      mockHomeState.content = CONTENT.RESOURCES;
      const { rerender } = render(<Search />);
      expect(screen.getByTestId('search-resource-results')).toHaveAttribute('data-layout', 'columns');

      // All kinds: the URL has no filter left
      mockResourceFilters.hasFilters = false;
      rerender(<Search />);
      expect(screen.getByRole('heading', { name: 'External resources', level: 2 })).toBeInTheDocument();
      expect(screen.getByTestId('search-resource-results')).toHaveAttribute('data-layout', 'columns');
      expect(screen.queryByTestId('timeline-feed')).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Posts' })).not.toBeInTheDocument();
      // The same list: resetting a filter does not start it over
      expect(mockResourceListMounted).toHaveBeenCalledTimes(1);

      // A post type picked there leaves it for the posts
      mockHomeState.content = CONTENT.IMAGES;
      rerender(<Search />);
      expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
      expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'External resources' })).not.toBeInTheDocument();

      // So does All
      mockHomeState.content = CONTENT.ALL;
      rerender(<Search />);
      expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
      expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();
    },
  );

  it.each<[string, SearchCriteria]>([
    ['a tag search', { mode: 'tags', tags: ['nostr'] }],
    ['a full-text search (`?q=nostr`)', { mode: 'content', query: 'nostr' }],
  ])(
    'shows the posts of %s under Visual with no filter, whatever External resources Content is stored',
    (_name, criteria) => {
      mockUseSearchCriteria.mockReturnValue(criteria);
      mockLayoutResolution.isVisualActive = true;
      // Stored by an earlier search, or picked in a layout that has the tab: not this search's
      mockHomeState.content = CONTENT.RESOURCES;

      render(<Search />);

      // The feed, which turns the Content into All
      expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
      expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'External resources' })).not.toBeInTheDocument();
    },
  );

  it('shows the posts of the next search under Visual after a list was kept, and of the first one come back to', () => {
    const first: SearchCriteria = { mode: 'tags', tags: ['bitcoin'] };
    mockUseSearchCriteria.mockReturnValue(first);
    mockResourceFilters.hasFilters = true;
    mockLayoutResolution.isVisualActive = true;
    mockHomeState.content = CONTENT.RESOURCES;
    const { rerender } = render(<Search />);
    // All kinds: the list stays
    mockResourceFilters.hasFilters = false;
    rerender(<Search />);
    expect(screen.getByTestId('search-resource-results')).toBeInTheDocument();

    // A search from the header (`/search?q=nostr`), the Content still as the filters left it
    mockUseSearchCriteria.mockReturnValue({ mode: 'content', query: 'nostr' });
    rerender(<Search />);
    expect(screen.getByRole('heading', { name: 'Posts', level: 2 })).toBeInTheDocument();
    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
    expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'External resources' })).not.toBeInTheDocument();

    // The first search again, with no filter: a search of its own, so its posts too
    mockUseSearchCriteria.mockReturnValue(first);
    rerender(<Search />);
    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
    expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();
  });

  it('shows the posts under Visual when External resources was picked in a layout that has the tab', () => {
    mockUseSearchCriteria.mockReturnValue({ mode: 'tags', tags: ['bitcoin'] });
    // At phone width Visual is not active: the tab is the feed's own
    mockHomeState.content = CONTENT.RESOURCES;
    const { rerender } = render(<Search />);
    expect(screen.getByRole('heading', { name: 'External resources', level: 2 })).toBeInTheDocument();
    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();

    // Widened: the feed shows posts and turns the Content into All
    mockLayoutResolution.isVisualActive = true;
    rerender(<Search />);
    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
    expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'External resources' })).not.toBeInTheDocument();
  });

  it('forgets a kept list when the page is left: the same search opened again shows its posts', () => {
    mockUseSearchCriteria.mockReturnValue({ mode: 'tags', tags: ['bitcoin'] });
    mockResourceFilters.hasFilters = true;
    mockLayoutResolution.isVisualActive = true;
    mockHomeState.content = CONTENT.RESOURCES;
    const page = render(<Search />);
    mockResourceFilters.hasFilters = false;
    page.rerender(<Search />);
    expect(screen.getByTestId('search-resource-results')).toBeInTheDocument();

    // A post is opened (no feed there turns the Content into All), then its `bitcoin` tag is pressed
    page.unmount();
    expect(useSearchStore.getState().visualResourceSearch).toBeNull();
    render(<Search />);
    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
    expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'External resources' })).not.toBeInTheDocument();
  });

  it('forgets a kept list when the Visual layout is left: back under it, the posts', () => {
    mockUseSearchCriteria.mockReturnValue({ mode: 'tags', tags: ['bitcoin'] });
    mockResourceFilters.hasFilters = true;
    mockLayoutResolution.isVisualActive = true;
    mockHomeState.content = CONTENT.RESOURCES;
    const { rerender } = render(<Search />);
    mockResourceFilters.hasFilters = false;
    rerender(<Search />);
    expect(screen.getByTestId('search-resource-results')).toBeInTheDocument();

    // Narrowed to a phone: the tab itself, in the feed
    mockLayoutResolution.isVisualActive = false;
    rerender(<Search />);
    expect(screen.getByRole('heading', { name: 'External resources', level: 2 })).toBeInTheDocument();
    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
    expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();

    mockLayoutResolution.isVisualActive = true;
    rerender(<Search />);
    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
    expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'External resources' })).not.toBeInTheDocument();
  });

  it.each<[string, SearchCriteria]>([
    ['a tag search', { mode: 'tags', tags: ['bitcoin'] }],
    ['a full-text search', { mode: 'content', query: 'bitcoin wallet' }],
  ])('shows the posts of %s opened under Visual with no External resources filter', (_name, criteria) => {
    mockUseSearchCriteria.mockReturnValue(criteria);
    mockLayoutResolution.isVisualActive = true;

    render(<Search />);

    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
    expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'External resources' })).not.toBeInTheDocument();
    expect(mockHomeState.setContent).not.toHaveBeenCalled();
  });

  it.each([
    ['whatever filters its URL carries', true, CONTENT.ALL],
    ['whatever Content is stored', false, CONTENT.RESOURCES],
  ])('shows the posts of a tag search under Visual without Pinakes, %s', (_name, hasFilters, content) => {
    pinakes.configured = false;
    mockResourceFilters.hasFilters = hasFilters;
    mockHomeState.content = content;
    mockLayoutResolution.isVisualActive = true;

    render(<Search />);

    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
    expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();
  });

  it.each([
    ['All', CONTENT.ALL, false],
    ['External resources', CONTENT.RESOURCES, false],
    ['the Visual layout', CONTENT.ALL, true],
  ])(
    'shows the page without a search for filters alone without Pinakes, which searches nothing by them (%s)',
    (_name, content, isVisualActive) => {
      pinakes.configured = false;
      mockUseSearchCriteria.mockReturnValue({ mode: 'none' });
      mockResourceFilters.hasFilters = true;
      mockResourceFilters.isFiltersSearch = true;
      mockHomeState.content = content;
      mockLayoutResolution.isVisualActive = isVisualActive;

      render(<Search />);

      expect(screen.getByTestId('search-empty-state')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'External resources' })).not.toBeInTheDocument();
      expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();
      expect(screen.queryByTestId('timeline-feed')).not.toBeInTheDocument();
      // No tab opens for them either, and the input is the empty page's
      expect(mockHomeState.setContent).not.toHaveBeenCalled();
      expect(screen.getByTestId('search-input')).toHaveAttribute('data-auto-focus', 'true');
    },
  );

  it('keeps the empty state for filters that narrow nothing on their own', () => {
    mockUseSearchCriteria.mockReturnValue({ mode: 'none' });
    mockResourceFilters.hasFilters = true;
    mockHomeState.content = CONTENT.RESOURCES;

    render(<Search />);

    expect(screen.getByTestId('search-empty-state')).toBeInTheDocument();
  });

  it('renders the empty state when no search criteria are present', () => {
    mockUseSearchCriteria.mockReturnValue({ mode: 'none' });

    render(<Search />);

    expect(screen.getByTestId('search-empty-state')).toBeInTheDocument();
    expect(screen.queryByTestId('timeline-feed')).not.toBeInTheDocument();
    expect(screen.queryByTestId('search-people')).not.toBeInTheDocument();
    expect(screen.queryByTestId('search-collections')).not.toBeInTheDocument();
  });

  it('explains an invalid query alongside the empty state instead of showing results', () => {
    mockUseSearchCriteria.mockReturnValue({
      mode: 'invalid',
      message: 'Search can contain up to 4 terms',
      query: 'one two three four five',
    });

    render(<Search />);

    const invalidQuery = screen.getByTestId('search-invalid-query');
    expect(invalidQuery).toHaveTextContent('Search can contain up to 4 terms');
    expect(screen.getByRole('alert')).toBe(invalidQuery);
    expect(screen.getByTestId('search-empty-state')).toBeInTheDocument();
    expect(screen.queryByTestId('timeline-feed')).not.toBeInTheDocument();
    // Never autofocus here: focusing opens the suggestions dropdown (z-50)
    // over the alert that explains why there are no results.
    expect(screen.getByTestId('search-input')).toHaveAttribute('data-auto-focus', 'false');
  });

  it('autofocuses the input only when there is nothing in the bar to cover', () => {
    mockUseSearchCriteria.mockReturnValue({ mode: 'none' });
    const { unmount } = render(<Search />);
    expect(screen.getByTestId('search-input')).toHaveAttribute('data-auto-focus', 'true');
    unmount();

    // Mobile tag search keeps the refine-focus behavior.
    mockUseIsMobile.mockReturnValue(true);
    mockUseSearchCriteria.mockReturnValue({ mode: 'tags', tags: ['pubky'] });
    render(<Search />);
    expect(screen.getByTestId('search-input')).toHaveAttribute('data-auto-focus', 'true');
  });

  it('renders the mobile SearchInput', () => {
    render(<Search />);

    expect(screen.getByTestId('search-input')).toBeInTheDocument();
  });

  it('does not render a ContentLayout shell (hoisted into (feeds)/layout.tsx)', () => {
    render(<Search />);
    expect(screen.queryByTestId('content-layout')).not.toBeInTheDocument();
  });

  it('does not render DialogWelcome (removed as stray import)', () => {
    render(<Search />);
    expect(screen.queryByTestId('dialog-welcome')).not.toBeInTheDocument();
  });
});
