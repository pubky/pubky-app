import { act, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookmarkController } from '@/controllers/bookmark/bookmark';
import { useResourceBookmark } from '@/hooks/useResourceBookmark/useResourceBookmark';
import { invalidateResourceBookmarks } from '@/hooks/useResourceBookmarks/useResourceBookmarks';
import { pinakesQueryClient } from '@/services/pinakes/pinakes.query-client';
import { useAuthStore } from '@/stores/auth/auth.store';
import { LAYOUT } from '@/stores/home/home.types';
import english from '../../../../messages/en-US.json';
import { SearchResourceResults } from './SearchResourceResults';

const mocks = vi.hoisted(() => ({ searchParams: new URLSearchParams(), fetch: vi.fn() }));

vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/home',
  useSearchParams: () => mocks.searchParams,
}));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  getPinakesUrl: () => 'https://pinakes.example.test',
  isPinakesConfigured: () => true,
  PINAKES_SEARCH_DEBOUNCE_MS: 0,
}));
vi.mock('@/hooks/useViewportObserver/useViewportObserver', () => ({
  useViewportObserver: () => ({ ref: () => {}, isVisible: true }),
}));
vi.mock('@/hooks/useInfiniteScroll/useInfiniteScroll', () => ({
  useInfiniteScroll: () => ({ sentinelRef: vi.fn(), isStalled: false, resumeAutoLoad: vi.fn() }),
}));
vi.mock('@/hooks/useUserDetails/useUserDetails', () => ({
  useUserDetails: () => ({ userDetails: undefined, isLoading: false }),
}));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({
  useOgMetadata: () => ({ metadata: null, isLoading: false, error: null }),
}));
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({ waitForAuth: async () => true, isAuthenticated: true }),
}));
vi.mock('@/controllers/bookmark/bookmark', () => ({
  BookmarkController: {
    fetchResourceBookmarks: vi.fn(),
    commitCreateResource: vi.fn(),
    commitDeleteResource: vi.fn(),
  },
}));
vi.mock('@/molecules/Toaster/toast');

/** The save picker's bookmark, read with the real hook on the link and spellings the footer is given. */
function BookmarkProbe({ uri, spellings }: { uri: string; spellings?: readonly string[] }) {
  const bookmark = useResourceBookmark(uri, { spellings });
  return (
    <button
      type="button"
      data-testid="resource-bookmark"
      data-uri={uri}
      data-spellings={(spellings ?? []).join(' ')}
      data-bookmarked={String(bookmark.isBookmarked)}
      onClick={() => void bookmark.toggle()}
    />
  );
}
// The footer (tags, actions) has its own tests: here, which link a row's bookmark is on
vi.mock('@/organisms/ResourceActions/ResourceActions', () => ({
  ResourceActions: ({ uri, spellings }: { uri: string; spellings?: readonly string[] }) => (
    <BookmarkProbe uri={uri} spellings={spellings} />
  ),
}));

/** Two dates of a Meetup calendar as Pinakes answers a search (`search.meetup-collapsed.json`, trimmed). */
const CALENDAR = 'https://www.meetup.com/bitcoin-meetup-switzerland/events/ical/';
const NOV_25 = 'https://www.meetup.com/bitcoin-meetup-switzerland/events/316908440/';
const DEC_23 = 'https://www.meetup.com/bitcoin-meetup-switzerland/events/316908444/';
const meetupDate = (uri: string, start: string, end: string) => ({
  id: '51ee469240e25fe6a378dc8d317e3f89',
  uri,
  status: 'ok',
  type: 'Event',
  type_path: ['Thing', 'Event'],
  name: 'Bitcoin Meetup Zürich',
  image: null,
  site: 'www.meetup.com',
  point: null,
  start,
  end,
  group: null,
  also_on: [],
  refs: [CALENDAR],
  collections: 0,
  open_in: [],
  credits: [],
  occurrence: {
    feed_id: '51ee469240e25fe6a378dc8d317e3f89',
    feed_uri: CALENDAR,
    uid: `event_${uri.split('/').at(-2)}@meetup.com`,
    recurrence_id: null,
    status: 'scheduled',
  },
});
const MEETUP_ROWS = [
  meetupDate(NOV_25, '2026-11-25T18:00:00Z', '2026-11-25T21:00:00Z'),
  meetupDate(DEC_23, '2026-12-23T18:00:00Z', '2026-12-23T21:00:00Z'),
];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const PINAKES = 'https://pinakes.example.test';
/** Pinakes: a search answers `items`, a link's own card read what `byUri` says; nothing else is known, in any order. */
const answer = (items: unknown[], byUri: (uri: string) => Promise<Response>) =>
  mocks.fetch.mockImplementation(async (request: string) => {
    const { origin, pathname, searchParams } = new URL(String(request));
    const path = origin === PINAKES ? pathname : null;
    if (path === '/v1/search')
      return json({ items, cursor: null, reach_truncated: false, facets: { type: [], tags: [] } });
    if (path === '/v1/resources/by-uri') return byUri(searchParams.get('uri') ?? '');
    return json({ error: 'not known' }, 404);
  });
/** What was asked of Pinakes: Nexus is asked too, whenever its reads are due (a row's tags). */
const pinakesRequests = () =>
  mocks.fetch.mock.calls.map(([url]) => new URL(String(url))).filter(({ origin }) => origin === PINAKES);
const renderHomeEvents = () =>
  render(
    <NextIntlClientProvider locale="en-US" messages={english}>
      <SearchResourceResults layout={LAYOUT.COLUMNS} feed={{ tags: [], reach: 'all', sort: 'total_engagement' }} />
    </NextIntlClientProvider>,
  );
const bookmarkOf = (uri: string) =>
  screen.getAllByTestId('resource-bookmark').find((button) => button.dataset.uri === uri)!;

describe('SearchResourceResults: the rows of a feed’s External resources', () => {
  /** The viewer's bookmarks on the homeserver, as the controller lists and deletes them. */
  let saved: string[];

  beforeEach(() => {
    vi.clearAllMocks();
    pinakesQueryClient.clear();
    invalidateResourceBookmarks();
    mocks.searchParams = new URLSearchParams();
    useAuthStore.setState({ currentUserPubky: 'viewer' });
    saved = [];
    vi.mocked(BookmarkController.fetchResourceBookmarks).mockImplementation(async () => [...saved]);
    vi.mocked(BookmarkController.commitDeleteResource).mockImplementation(async ({ uri }) => {
      saved = saved.filter((link) => link !== uri);
      return true;
    });
    vi.stubGlobal('fetch', mocks.fetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('Events: the dates of a calendar', () => {
    beforeEach(() => {
      mocks.searchParams = new URLSearchParams('kind=event');
    });

    it.each([
      ['has not answered yet', () => new Promise<Response>(() => {})],
      ['knows no page of the date', async () => json({ error: 'link not known' }, 404)],
      ['fails', async () => json({ error: 'busy' }, 503)],
      [
        'answers the date’s page',
        async () =>
          json({ ...MEETUP_ROWS[0], occurrence: null, id: 'page', refs: [], aliases: [], keys: [], tz: 'UTC' }),
      ],
    ])('keeps a saved calendar when a date’s bookmark is removed while the date’s own read %s', async (_, byUri) => {
      saved = [CALENDAR, NOV_25];
      answer(MEETUP_ROWS, byUri);
      renderHomeEvents();

      await waitFor(() =>
        expect(screen.getAllByTestId('resource-bookmark')[0]).toHaveAttribute('data-bookmarked', 'true'),
      );
      await act(async () => screen.getAllByTestId('resource-bookmark')[0].click());

      expect(saved).toEqual([CALENDAR]);
      expect(vi.mocked(BookmarkController.commitDeleteResource).mock.calls).toEqual([
        [{ uri: NOV_25, userId: 'viewer' }],
      ]);
      // Each date is a row of its own, on its own link, and none has the calendar's as a spelling
      const rows = screen.getAllByTestId('resource-bookmark');
      expect(rows.map((row) => row.dataset.uri)).toEqual([NOV_25, DEC_23]);
      for (const row of rows) {
        expect(row.dataset.spellings).not.toContain(CALENDAR);
        await waitFor(() => expect(row).toHaveAttribute('data-bookmarked', 'false'));
      }
    });

    it('says that a date is cancelled, also when Pinakes knows no page of it', async () => {
      const cancelled = {
        ...MEETUP_ROWS[0],
        occurrence: { ...MEETUP_ROWS[0].occurrence, status: 'cancelled' },
      };
      answer([cancelled, MEETUP_ROWS[1]], async () => json({ error: 'link not known' }, 404));
      renderHomeEvents();

      expect(await screen.findAllByText(/Cancelled/)).toHaveLength(1);
      expect(screen.getAllByTestId('resource-bookmark')).toHaveLength(2);
    });

    it.each([
      ['no status', { event_status: null }, 1],
      ['a status that says it goes ahead', { event_status: 'scheduled' }, 1],
      ['another start, as another date', { event_status: null, start: '2026-12-02T18:00:00Z' }, 0],
    ])('keeps that a date is cancelled once its page answers with %s', async (_, fields, notes) => {
      const cancelled = { ...MEETUP_ROWS[0], occurrence: { ...MEETUP_ROWS[0].occurrence, status: 'cancelled' } };
      let answerPage = (_page: Response) => {};
      answer([cancelled], () => new Promise<Response>((resolve) => (answerPage = resolve)));
      renderHomeEvents();
      expect(await screen.findAllByText(/Cancelled/)).toHaveLength(1);
      expect(screen.queryByText(/7:00/)).not.toBeInTheDocument();

      const page = { ...cancelled, occurrence: null, id: 'page', refs: [], aliases: [], keys: [], tz: 'Europe/Zurich' };
      // Not before it is asked for: there is nothing to answer until then
      await waitFor(() => expect(pinakesRequests().map(({ pathname }) => pathname)).toContain('/v1/resources/by-uri'));
      await act(async () => answerPage(json({ ...page, ...fields })));

      expect(await screen.findByText(/7:00/)).toBeInTheDocument();
      expect(screen.queryAllByText(/Cancelled/)).toHaveLength(notes);
    });

    it('takes the page’s own word for a date that changed in another way', async () => {
      const cancelled = { ...MEETUP_ROWS[0], occurrence: { ...MEETUP_ROWS[0].occurrence, status: 'cancelled' } };
      const page = { ...cancelled, occurrence: null, id: 'page', refs: [], aliases: [], keys: [], tz: 'Europe/Zurich' };
      answer([cancelled], async () => json({ ...page, event_status: 'postponed' }));
      renderHomeEvents();

      expect(await screen.findByText(/Postponed/)).toBeInTheDocument();
      expect(screen.queryByText(/Cancelled/)).not.toBeInTheDocument();
    });

    describe('whose card is not as specified', () => {
      const requested = () =>
        mocks.fetch.mock.calls
          .map(([url]) => new URL(String(url)))
          .filter((url) => url.pathname !== '/v1/search')
          .map((url) => url.searchParams.get('uri'));

      it.each([
        ['a type path that is null', { type_path: null }],
        ['a status that is no text', { occurrence: { ...MEETUP_ROWS[0].occurrence, status: 5 } }],
      ])('reads each date’s own page, never the calendar, for %s', async (_, fields) => {
        const pages = new Map(
          MEETUP_ROWS.map((row, index) => [
            row.uri,
            { ...row, occurrence: null, id: `page-${index}`, name: `Date ${index}`, refs: [], aliases: [], keys: [] },
          ]),
        );
        answer(
          MEETUP_ROWS.map((row) => ({ ...row, ...fields })),
          async (uri) => json(pages.get(uri) ?? { error: 'link not known' }, pages.has(uri) ? 200 : 404),
        );
        renderHomeEvents();

        expect(await screen.findByText('Date 0')).toBeInTheDocument();
        expect(await screen.findByText('Date 1')).toBeInTheDocument();
        expect(new Set(requested())).toEqual(new Set([NOV_25, DEC_23]));
        expect(screen.getAllByTestId('resource-bookmark').map((row) => row.dataset.uri)).toEqual([NOV_25, DEC_23]);
      });

      it.each([
        ['the calendar’s', CALENDAR],
        ['empty', ''],
      ])('reads the calendar once for dates with no link of their own: theirs is %s', async (_, uri) => {
        const calendar = {
          ...MEETUP_ROWS[0],
          uri: CALENDAR,
          name: 'The calendar',
          occurrence: null,
          aliases: [],
          keys: [],
        };
        answer(
          MEETUP_ROWS.map((row) => ({ ...row, uri, type_path: null })),
          async () => json(calendar),
        );
        renderHomeEvents();

        expect(await screen.findByText('The calendar')).toBeInTheDocument();
        expect(new Set(requested())).toEqual(new Set([CALENDAR]));
        expect(screen.getAllByTestId('resource-bookmark').map((row) => row.dataset.uri)).toEqual([CALENDAR]);
      });
    });

    it('shows a date with no link of its own as its calendar, never as the date with the calendar’s bookmark', async () => {
      // Google writes the calendar's `@` as `%40` in the feed's link, not in its dates'
      const feed =
        'https://calendar.google.com/calendar/ical/en.ch%23holiday%40group.v.calendar.google.com/public/basic.ics';
      const date = {
        ...MEETUP_ROWS[0],
        uri: feed.replace('%40', '@'),
        refs: [feed],
        name: 'New Year’s Day',
        occurrence: { ...MEETUP_ROWS[0].occurrence, feed_uri: feed },
      };
      const calendar = { ...date, uri: feed, type: 'DataFeed', type_path: ['Thing', 'DataFeed'], name: 'Holidays' };
      let answerCalendar = (_: Response) => {};
      answer([date], () => new Promise<Response>((resolve) => (answerCalendar = resolve)));
      renderHomeEvents();

      await waitFor(() => expect(pinakesRequests()).toHaveLength(3));
      expect(screen.queryByText('New Year’s Day')).not.toBeInTheDocument();

      await act(async () => answerCalendar(json({ ...calendar, occurrence: null, aliases: [], keys: [] })));
      expect(await screen.findByText('Holidays')).toBeInTheDocument();
      expect(bookmarkOf(feed)).toBeInTheDocument();
    });
  });

  describe('a row whose card is not as specified', () => {
    const ARTICLE = {
      id: 'a',
      uri: 'https://example.com/article',
      status: 'ok',
      type: 'Article',
      type_path: ['Thing', 'CreativeWork', 'Article'],
      name: 'A good article',
      also_on: [],
      open_in: [],
      refs: [],
      collections: 0,
    };
    const BROKEN = 'https://example.com/broken';

    it.each([
      ['a type path that is null', { type: null, type_path: null }],
      ['no also on', { also_on: undefined }],
      ['a name that is no text', { name: {} }],
    ])('reads the link’s own card instead of one with %s, the other rows as they are', async (_, fields) => {
      const good = { ...ARTICLE, uri: BROKEN, name: 'Read again', aliases: [], keys: [] };
      answer([{ ...ARTICLE, uri: BROKEN, ...fields }, ARTICLE], async () => json(good));
      renderHomeEvents();

      expect(await screen.findByText('A good article')).toBeInTheDocument();
      expect(await screen.findByText('Read again')).toBeInTheDocument();
      const read = pinakesRequests().filter(({ pathname }) => pathname !== '/v1/search');
      expect(read.map((url) => url.searchParams.get('uri'))).toEqual([BROKEN]);
    });

    it.each([
      ['aliases', { aliases: {} }],
      ['aliases with one that is no text', { aliases: ['https://example.com/b', 5] }],
      ['episodes', { episodes: {} }],
      ['related objects', { related: {} }],
    ])('shows a row that carries malformed %s without them, with no read of its own', async (_, fields) => {
      answer([{ ...ARTICLE, ...fields }], async () => json({ error: 'link not known' }, 404));
      renderHomeEvents();

      expect(await screen.findByText('A good article')).toBeInTheDocument();
      expect(bookmarkOf(ARTICLE.uri)).toHaveAttribute('data-spellings', '');
      expect(pinakesRequests()).toHaveLength(1);
    });
  });
});
