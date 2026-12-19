import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import { CustomFeedFilters } from './CustomFeedFilters';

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
const current = vi.hoisted(() => ({ feed: undefined as FeedModelSchema | undefined }));
vi.mock('@/hooks/useCustomFeed/useCustomFeed', () => ({ useCustomFeed: () => current.feed }));
// The feed's saved filters are in its page's URL (`useSeedCustomResourceFeed`'s own test)
vi.mock('@/hooks/useCustomResourceFeed/useCustomResourceFeed', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useCustomResourceFeed/useCustomResourceFeed')>();
  return {
    ...actual,
    useCustomResourceFeed: (feed: FeedModelSchema | undefined) => ({
      feed: feed?.target === 'resources' ? actual.toCustomResourceFeedSearch(feed) : null,
      isReady: true,
    }),
  };
});
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
// The post filters have their own tests: here only that the panel is there
vi.mock('@/molecules/Filters/FilterContent/FilterContent', () => ({
  FilterContent: () => <div data-testid="filter-content" />,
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

const FEED: FeedModelSchema = {
  id: 'feed-1',
  name: 'Concerts',
  tags: ['concert'],
  domain_tags: [],
  reach: 'all',
  sort: 'recent',
  content: null,
  layout: 'columns',
  created_at: 0,
  updated_at: 0,
};
const RESOURCES: FeedModelSchema = { ...FEED, target: 'resources', resource_types: ['Event'] };

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('CustomFeedFilters code split', () => {
  beforeEach(() => {
    pinakes.configured = true;
    current.feed = FEED;
  });

  // In this order: each case asserts that the filters' code has not been imported by an earlier one.
  it('loads no External resources filter code for a feed of posts', async () => {
    render(<CustomFeedFilters variant="sidebar" />);

    expect(screen.getByTestId('filter-sort')).toBeInTheDocument();
    await settle();
    expect(loads.filters).toBe(0);
  });

  it('loads none for a feed of external resources without Pinakes, whose stream takes no filter', async () => {
    pinakes.configured = false;
    current.feed = RESOURCES;

    render(<CustomFeedFilters variant="sidebar" />);

    expect(screen.getByTestId('filter-reach')).toBeInTheDocument();
    await settle();
    expect(loads.filters).toBe(0);
    expect(screen.queryByTestId('resource-filters-code')).not.toBeInTheDocument();
  });

  it('loads the filters on demand for a feed of external resources, the panel’s own sections in place meanwhile', async () => {
    current.feed = RESOURCES;

    render(<CustomFeedFilters variant="sidebar" />);

    expect(screen.getByTestId('filter-reach')).toBeInTheDocument();
    expect(screen.getAllByTestId('filter-content').length).toBeGreaterThan(0);
    expect(screen.queryByTestId('resource-filters-code')).not.toBeInTheDocument();
    const filters = await screen.findByTestId('resource-filters-code');
    // On the feed's own search
    expect(JSON.parse(filters.dataset.feed ?? 'null')).toMatchObject({ tags: ['concert'], reach: 'all' });
    expect(loads.filters).toBe(1);
  });
});
