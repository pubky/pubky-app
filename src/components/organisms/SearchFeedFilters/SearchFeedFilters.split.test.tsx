import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchFeedFilters } from './SearchFeedFilters';

// The real `next/dynamic`: this file pins the code split itself (what is imported, and when).
const loads = vi.hoisted(() => ({ filters: 0 }));
vi.mock('@/organisms/SearchResources/SearchResourceFilters', () => {
  loads.filters += 1;
  return { SearchResourceFilters: () => <div data-testid="resource-filters-code" /> };
});
// Whether a Pinakes is configured
const pinakes = vi.hoisted(() => ({ configured: true }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => pinakes.configured,
}));

const mocks = vi.hoisted(() => ({
  homeState: {
    layout: 'columns',
    setLayout: vi.fn(),
    reach: 'all',
    setReach: vi.fn(),
    taggedAsActive: false,
    setTaggedAsActive: vi.fn(),
    sort: 'timeline',
    setSort: vi.fn(),
    content: 'all',
    setContent: vi.fn(),
    profileTags: [],
    addProfileTag: vi.fn(),
    removeProfileTag: vi.fn(),
  },
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams({ tags: 'bitcoin' }),
}));
vi.mock('@/stores/home/home.store', () => ({
  useHomeStore: (selector?: (state: typeof mocks.homeState) => unknown) =>
    selector ? selector(mocks.homeState) : mocks.homeState,
}));
vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: (selector: (state: { currentUserPubky: string | null }) => unknown) =>
    selector({ currentUserPubky: 'viewer-pubky' }),
}));
vi.mock('@/hooks/useFeedLayoutResolution/useFeedLayoutResolution', () => ({
  useFeedLayoutResolution: () => ({ isVisualActive: false, isPhoneViewport: false }),
}));
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({ requireAuth: (action: () => unknown) => action(), isAuthenticated: true }),
}));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('SearchFeedFilters code split', () => {
  beforeEach(() => {
    pinakes.configured = true;
    mocks.homeState.content = 'all';
  });

  // In this order: each case asserts that the filters' code has not been imported by an earlier one.
  it('loads no External resources filter code for a search of posts', async () => {
    render(<SearchFeedFilters variant="sidebar" />);

    expect(screen.getByRole('radiogroup', { name: 'Reach' })).toBeInTheDocument();
    await settle();
    expect(loads.filters).toBe(0);
  });

  it('loads none for the External resources tab without Pinakes, whose stream takes no filter', async () => {
    pinakes.configured = false;
    mocks.homeState.content = 'resources';

    render(<SearchFeedFilters variant="sidebar" />);

    expect(screen.getByRole('radiogroup', { name: 'Reach' })).toBeInTheDocument();
    await settle();
    expect(loads.filters).toBe(0);
    expect(screen.queryByTestId('resource-filters-code')).not.toBeInTheDocument();
  });

  it('loads the filters on demand for the External resources tab with Pinakes', async () => {
    mocks.homeState.content = 'resources';

    render(<SearchFeedFilters variant="sidebar" />);

    expect(screen.getByRole('radiogroup', { name: 'Reach' })).toBeInTheDocument();
    expect(screen.queryByTestId('resource-filters-code')).not.toBeInTheDocument();
    expect(await screen.findByTestId('resource-filters-code')).toBeInTheDocument();
    expect(loads.filters).toBe(1);
  });
});
