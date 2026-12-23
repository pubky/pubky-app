import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TIMELINE_FEED_VARIANT } from '@/config/feed';
import { useHomeStore } from '@/stores/home/home.store';
import { CONTENT, homeInitialState, REACH } from '@/stores/home/home.types';
import { HomeFeedSidebar } from './HomeFeedSidebar';

// The real `next/dynamic`: this file pins the code split itself (what is imported, and when).
const loads = vi.hoisted(() => ({ filters: 0 }));
vi.mock('@/organisms/SearchResources/SearchResourceFilters', () => {
  loads.filters += 1;
  return {
    SearchResourceFilters: ({ feed }: { feed?: unknown }) => (
      <div data-testid="resource-filters-code" data-feed={JSON.stringify(feed)} />
    ),
  };
});
// Whether a Pinakes is configured
const pinakes = vi.hoisted(() => ({ configured: true }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => pinakes.configured,
}));
vi.mock('@/hooks/useFeedLayoutResolution/useFeedLayoutResolution', () => ({
  useFeedLayoutResolution: () => ({ isPhoneViewport: false, isVisualActive: false }),
}));
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({ requireAuth: (action: () => unknown) => action(), isAuthenticated: true }),
}));
// The post filters have their own tests: here only that the panel is there
vi.mock('@/molecules/Filters/FilterContent/FilterContent', () => ({
  FilterContent: ({ selectedTab }: { selectedTab?: string }) => (
    <div data-testid="filter-content" data-selected-tab={selectedTab} />
  ),
}));
vi.mock('@/molecules/Filters/FilterLayout/FilterLayout', () => ({
  FilterLayout: () => <div data-testid="filter-layout" />,
}));
vi.mock('@/molecules/Filters/FilterReach/FilterReach', () => ({
  FilterReach: () => <div data-testid="filter-reach" />,
}));
vi.mock('@/molecules/Filters/FilterSort/FilterSort', () => ({
  FilterSort: () => <div data-testid="filter-sort" />,
}));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('HomeFeedSidebar code split', () => {
  beforeEach(() => {
    pinakes.configured = true;
    useHomeStore.setState({ ...homeInitialState, reach: REACH.ALL });
  });

  // In this order: each case asserts that the filters' code has not been imported by an earlier one.
  it('loads no External resources filter code for a feed of posts', async () => {
    render(<HomeFeedSidebar feedVariant={TIMELINE_FEED_VARIANT.HOME} />);

    expect(screen.getByTestId('filter-sort')).toBeInTheDocument();
    await settle();
    expect(loads.filters).toBe(0);
  });

  it('loads none for External resources without Pinakes, whose stream takes no filter', async () => {
    pinakes.configured = false;
    useHomeStore.setState({ content: CONTENT.RESOURCES });

    render(<HomeFeedSidebar feedVariant={TIMELINE_FEED_VARIANT.HOME} />);

    expect(screen.getByTestId('filter-content')).toHaveAttribute('data-selected-tab', CONTENT.RESOURCES);
    await settle();
    expect(loads.filters).toBe(0);
    expect(screen.queryByTestId('resource-filters-code')).not.toBeInTheDocument();
  });

  it('loads the filters on demand for External resources with Pinakes, the panel’s own sections in place meanwhile', async () => {
    useHomeStore.setState({ content: CONTENT.RESOURCES });

    render(<HomeFeedSidebar feedVariant={TIMELINE_FEED_VARIANT.HOME} />);

    expect(screen.getByTestId('filter-reach')).toBeInTheDocument();
    expect(screen.getByTestId('filter-content')).toBeInTheDocument();
    expect(screen.queryByTestId('resource-filters-code')).not.toBeInTheDocument();
    const filters = await screen.findByTestId('resource-filters-code');
    // On the Home feed's search
    expect(JSON.parse(filters.dataset.feed ?? 'null')).toEqual({ tags: [], reach: 'all', sort: 'total_engagement' });
    expect(loads.filters).toBe(1);
  });
});
