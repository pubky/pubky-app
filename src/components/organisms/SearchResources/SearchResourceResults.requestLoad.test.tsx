import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

  describe('Try again after a read Pinakes refused', () => {
    const feed = { tags: [], reach: 'all', sort: 'total_engagement' } as const;
    const refused = () =>
      new Response(JSON.stringify({ error: 'rate limited' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });
    const answered = () =>
      new Response(
        JSON.stringify({
          items: [
            {
              id: 'book',
              uri: 'https://openlibrary.org/books/OL1M',
              status: 'ok',
              type: 'Book',
              type_path: ['Thing', 'CreativeWork', 'Book'],
              name: 'A returned book',
              refs: [],
              also_on: [],
              open_in: [],
              collections: 0,
            },
          ],
          cursor: null,
          reach_truncated: false,
          facets: {
            type: [
              { type: 'Book', type_path: ['Thing', 'CreativeWork', 'Book'], count: 5 },
              { type: 'Audiobook', type_path: ['Thing', 'CreativeWork', 'Book', 'Audiobook'], count: 2 },
              { type: 'MusicRecording', type_path: ['Thing', 'CreativeWork', 'MusicRecording'], count: 3 },
            ],
            tags: [],
            host: [
              { host: 'open.spotify.com', site: 'Spotify', count: 2 },
              { host: 'music.apple.com', site: 'Apple Music', count: 1 },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    /** An answer comes after every reader of the search has asked: a failure is not kept for a later one. */
    const overNetwork = (response: () => Response) =>
      new Promise<Response>((resolve) => setTimeout(() => resolve(response()), 10));
    const renderHome = () =>
      render(
        <NextIntlClientProvider locale="en-US" messages={english}>
          <SearchResourceFilters feed={feed} />
          <SearchResourceResults layout={LAYOUT.COLUMNS} feed={feed} />
        </NextIntlClientProvider>,
      );
    const kinds = () =>
      within(screen.getByTestId('filter-resource-kind-radiogroup'))
        .getAllByRole('radio')
        .map((radio) => radio.textContent);
    const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 30)));

    it.each([
      ['no filter (the list and the panel share one read)', '', 1],
      ['a kind picked (the panel’s kinds are a read of their own)', 'kind=book', 2],
      ['a sub-kind picked (the list waits for the kinds)', 'kind=book&type=Audiobook', 1],
      ['a service picked (the panel’s services are a third read)', 'kind=music&service=open.spotify.com', 3],
    ])('fills the panel’s filters with the list, each read asked again once: %s', async (_, search, reads) => {
      mocks.searchParams = new URLSearchParams(search);
      mocks.fetchSpy.mockImplementation(() => overNetwork(refused));
      renderHome();
      expect(await screen.findByTestId('resource-feed-error')).toBeInTheDocument();
      await settle();
      expect(mocks.fetchSpy).toHaveBeenCalledTimes(reads);
      expect(kinds().join()).not.toContain('Music3');

      mocks.fetchSpy.mockClear();
      mocks.fetchSpy.mockImplementation(() => overNetwork(answered));
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

      expect(await screen.findByTestId('resource-feed-item')).toBeInTheDocument();
      await waitFor(() => expect(kinds()).toEqual(['All kinds', 'Music3', 'Books7']));
      if (search.includes('service=')) expect(screen.getByText('Apple Music')).toBeInTheDocument();
      await settle();
      const asked = mocks.fetchSpy.mock.calls.map(([url]) => String(url));
      expect(new Set(asked).size).toBe(asked.length);
    });

    it('fills the kinds also when their read fails only after Try again was pressed', async () => {
      mocks.searchParams = new URLSearchParams('kind=book');
      let refuseKinds = () => {};
      mocks.fetchSpy.mockImplementation((url: string) =>
        new URL(String(url)).searchParams.get('limit') === '1'
          ? new Promise((resolve) => (refuseKinds = () => resolve(refused())))
          : Promise.resolve(refused()),
      );
      renderHome();
      expect(await screen.findByTestId('resource-feed-error')).toBeInTheDocument();

      mocks.fetchSpy.mockImplementation(() => overNetwork(answered));
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByTestId('resource-feed-item')).toBeInTheDocument();
      expect(kinds()).toEqual(['All kinds', 'Books']);

      await act(async () => refuseKinds());
      await waitFor(() => expect(kinds()).toEqual(['All kinds', 'Music3', 'Books7']));
    });

    it('asks again only the reads that failed: the kinds already shown stay', async () => {
      mocks.searchParams = new URLSearchParams('kind=book');
      mocks.fetchSpy.mockImplementation(async (url: string) =>
        new URL(String(url)).searchParams.get('limit') === '1' ? answered() : refused(),
      );
      renderHome();
      expect(await screen.findByTestId('resource-feed-error')).toBeInTheDocument();
      await waitFor(() => expect(kinds()).toEqual(['All kinds', 'Music3', 'Books7']));

      mocks.fetchSpy.mockClear();
      mocks.fetchSpy.mockImplementation(() => overNetwork(answered));
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(kinds()).toEqual(['All kinds', 'Music3', 'Books7']);
      expect(await screen.findByTestId('resource-feed-item')).toBeInTheDocument();
      await settle();
      expect(mocks.fetchSpy).toHaveBeenCalledTimes(1);
    });
  });
});
