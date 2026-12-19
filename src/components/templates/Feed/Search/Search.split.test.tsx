import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SearchCriteria } from '@/hooks/useSearchCriteria/useSearchCriteria';
import { CONTENT, LAYOUT } from '@/stores/home/home.types';
import { Search } from './Search';

// The real `next/dynamic`: this file pins the code split itself (what is imported, and when).
const loads = vi.hoisted(() => ({ section: 0, list: 0 }));
vi.mock('@/organisms/SearchResources/SearchResources', () => {
  loads.section += 1;
  return { SearchResources: () => <div data-testid="resource-section-code" /> };
});
vi.mock('@/organisms/SearchResources/SearchResourceResults', () => {
  loads.list += 1;
  return {
    SearchResourceResults: ({ layout }: { layout: string }) => (
      <div data-testid="resource-list-code" data-layout={layout} />
    ),
  };
});

const { mockUseSearchCriteria, mockHomeState, mockLayoutResolution, mockResourceFilters } = vi.hoisted(() => ({
  mockUseSearchCriteria: vi.fn((): SearchCriteria => ({ mode: 'none' })),
  mockHomeState: { content: 'all', setContent: vi.fn() },
  mockLayoutResolution: { isVisualActive: false, effectiveLayout: 'columns' },
  mockResourceFilters: { hasFilters: false, isFiltersSearch: false, clearFilters: vi.fn() },
}));
vi.mock('@/hooks/useResourceSearchFilters/useResourceSearchFilters', () => ({
  useResourceSearchFilters: () => mockResourceFilters,
}));
// A Pinakes is configured unless a case turns it off: filters alone are a search with one only
const pinakes = vi.hoisted(() => ({ configured: true }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => pinakes.configured,
}));
vi.mock('@/hooks/useIsMobile/useIsMobile', () => ({ useIsMobile: () => false }));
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
  SearchCollections: () => <div data-testid="search-collections" />,
}));
vi.mock('@/organisms/SearchPeople/SearchPeople', () => ({
  SearchPeople: () => <div data-testid="search-people" />,
}));
vi.mock('@/organisms/SearchContentTags/SearchContentTags', () => ({
  SearchContentTags: () => <div data-testid="search-content-tags" />,
}));
vi.mock('@/organisms/SearchInput/SearchInput', () => ({
  SearchInput: () => <div data-testid="search-input" />,
}));
vi.mock('@/organisms/Timeline/Feed/TimelineFeed/TimelineFeed', () => ({
  TimelineFeed: () => <div data-testid="timeline-feed" />,
}));
vi.mock('@/molecules/SearchEmptyState/SearchEmptyState', () => ({
  SearchEmptyState: () => <div data-testid="search-empty-state" />,
}));
vi.mock('@/molecules/Timeline/TimelineLoading', () => ({
  TimelineLoading: () => <div data-testid="timeline-loading" />,
}));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Search code split', () => {
  beforeEach(() => {
    mockUseSearchCriteria.mockReturnValue({ mode: 'none' });
    mockHomeState.content = CONTENT.ALL;
    mockLayoutResolution.isVisualActive = false;
    mockResourceFilters.isFiltersSearch = false;
    pinakes.configured = true;
  });

  // In this order: each case asserts that the code of the later ones has not been imported yet.
  it('loads no resource code for the page without a search', async () => {
    render(<Search />);

    expect(screen.getByTestId('search-empty-state')).toBeInTheDocument();
    await settle();
    expect(loads).toEqual({ section: 0, list: 0 });
  });

  it('loads no resource code for a search of another Content, which shows the bare feed', async () => {
    mockUseSearchCriteria.mockReturnValue({ mode: 'tags', tags: ['pubky'] });
    mockHomeState.content = CONTENT.IMAGES;

    render(<Search />);

    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
    await settle();
    expect(loads).toEqual({ section: 0, list: 0 });
  });

  it('loads no resource code for filters alone without Pinakes, the page without a search', async () => {
    pinakes.configured = false;
    mockResourceFilters.isFiltersSearch = true;
    mockLayoutResolution.isVisualActive = true;

    render(<Search />);

    expect(screen.getByTestId('search-empty-state')).toBeInTheDocument();
    await settle();
    expect(loads).toEqual({ section: 0, list: 0 });
  });

  it('loads the External resources section on demand for a search of All, with nothing in its place meanwhile', async () => {
    mockUseSearchCriteria.mockReturnValue({ mode: 'tags', tags: ['pubky'] });

    render(<Search />);

    // The rest of the page is there at once; the section takes its place between Collections and Posts
    expect(screen.getByTestId('search-collections')).toBeInTheDocument();
    expect(screen.getByTestId('timeline-feed')).toBeInTheDocument();
    expect(screen.queryByTestId('resource-section-code')).not.toBeInTheDocument();
    const section = await screen.findByTestId('resource-section-code');
    expect(
      screen.getByTestId('search-collections').compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      section.compareDocumentPosition(screen.getByTestId('timeline-feed')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(loads).toEqual({ section: 1, list: 0 });
  });

  it('loads the list of a search of filters alone under Visual on demand, behind the timeline’s loading rows', async () => {
    mockResourceFilters.isFiltersSearch = true;
    mockLayoutResolution.isVisualActive = true;

    render(<Search />);

    expect(screen.getByTestId('timeline-loading')).toBeInTheDocument();
    expect(await screen.findByTestId('resource-list-code')).toHaveAttribute('data-layout', LAYOUT.COLUMNS);
    expect(screen.queryByTestId('timeline-loading')).not.toBeInTheDocument();
    expect(loads).toEqual({ section: 1, list: 1 });
  });

  it('draws a link or identifier search with the list’s code, never the section’s', async () => {
    mockUseSearchCriteria.mockReturnValue({
      mode: 'resource',
      query: 'doi:10.1038/nature14539-and-a-long-suffix',
      input: { kind: 'key', key: 'doi:10.1038/nature14539-and-a-long-suffix' },
    });

    render(<Search />);

    expect(await screen.findByTestId('resource-list-code')).toHaveAttribute('data-layout', LAYOUT.COLUMNS);
    // Both are loaded by now: the section would be drawn at once
    expect(screen.queryByTestId('resource-section-code')).not.toBeInTheDocument();
    expect(loads).toEqual({ section: 1, list: 1 });
  });
});
