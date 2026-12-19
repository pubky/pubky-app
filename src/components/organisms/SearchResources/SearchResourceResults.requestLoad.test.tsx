import { render, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pinakesQueryClient } from '@/services/pinakes/pinakes.query-client';
import { useAuthStore } from '@/stores/auth/auth.store';
import { LAYOUT } from '@/stores/home/home.types';
import english from '../../../../messages/en-US.json';
import { SearchResourceFilters } from './SearchResourceFilters';
import { SearchResourceResults } from './SearchResourceResults';

const mocks = vi.hoisted(() => ({
  searchParams: new URLSearchParams(),
  fetchSpy: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/home',
  useSearchParams: () => mocks.searchParams,
}));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  getPinakesUrl: () => 'https://pinakes.example.test',
  isPinakesConfigured: () => true,
  isPinakesReachSetServed: () => true,
  PINAKES_SEARCH_DEBOUNCE_MS: 0,
}));
vi.mock('@/hooks/useViewportObserver/useViewportObserver', () => ({
  useViewportObserver: () => ({ ref: () => {}, isVisible: false }),
}));
vi.mock('@/hooks/useInfiniteScroll/useInfiniteScroll', () => ({
  useInfiniteScroll: () => ({ sentinelRef: vi.fn(), isStalled: false, resumeAutoLoad: vi.fn() }),
}));
vi.mock('@/hooks/useUserDetails/useUserDetails', () => ({
  useUserDetails: () => ({ userDetails: undefined, isLoading: false }),
}));

describe('Pinakes search request load (/home External resources + SearchResourceFilters)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pinakesQueryClient.clear();
    mocks.searchParams = new URLSearchParams();
    useAuthStore.setState({ currentUserPubky: 'viewer-pubky' as never });
    mocks.fetchSpy.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            items: [],
            cursor: 'next-page-cursor',
            reach_truncated: false,
            facets: {
              type: [{ type: 'Book', type_path: ['Thing', 'CreativeWork', 'Book'], count: 5 }],
              tags: [{ label: 'rust', count: 3 }],
              host: [{ host: 'openlibrary.org', site: 'Open Library', count: 5 }],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );
    vi.stubGlobal('fetch', mocks.fetchSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fires exactly 1 /v1/search request when mounting unfiltered External resources on Home', async () => {
    const feed = { tags: [], reach: 'all', sort: 'total_engagement' } as const;
    render(
      <NextIntlClientProvider locale="en-US" messages={english}>
        <SearchResourceFilters feed={feed} />
        <SearchResourceResults layout={LAYOUT.COLUMNS} feed={feed} />
      </NextIntlClientProvider>,
    );

    await waitFor(() => expect(mocks.fetchSpy).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 30));
    expect(mocks.fetchSpy).toHaveBeenCalledTimes(1);
    const url = new URL(String(mocks.fetchSpy.mock.calls[0][0]));
    expect(url.pathname).toBe('/v1/search');
    expect(url.searchParams.get('sort')).toBe('activity');
    expect(url.searchParams.get('limit')).toBe('10');
    expect(url.searchParams.get('facet')).toBe('type,tags');
  });

  it('sends 1 filtered query plus 1 light limit=1 facet=type kindsQuery with no boost when a Kind is picked', async () => {
    mocks.searchParams = new URLSearchParams('kind=book');
    const feed = { tags: [], reach: 'all', sort: 'total_engagement' } as const;
    render(
      <NextIntlClientProvider locale="en-US" messages={english}>
        <SearchResourceFilters feed={feed} />
        <SearchResourceResults layout={LAYOUT.COLUMNS} feed={feed} />
      </NextIntlClientProvider>,
    );

    await waitFor(() => expect(mocks.fetchSpy).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 30));
    expect(mocks.fetchSpy).toHaveBeenCalledTimes(2);
    const urls = mocks.fetchSpy.mock.calls.map(([req]) => new URL(String(req)));
    const kindsReq = urls.find((u) => u.searchParams.get('limit') === '1');
    const mainReq = urls.find((u) => u.searchParams.get('limit') === '10');
    expect(kindsReq).toBeDefined();
    expect(kindsReq?.searchParams.get('facet')).toBe('type');
    expect(kindsReq?.searchParams.get('boost')).toBeNull();
    expect(kindsReq?.searchParams.get('viewer')).toBeNull();
    expect(mainReq?.searchParams.get('type')).toBe('Book');
    expect(mainReq?.searchParams.get('boost')).toBe('wot_2');
  });
});
