import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookmarkController } from '@/controllers/bookmark/bookmark';
import { useResourceBookmark } from '@/hooks/useResourceBookmark/useResourceBookmark';
import { invalidateResourceBookmarks } from '@/hooks/useResourceBookmarks/useResourceBookmarks';
import { useResourceSearch } from '@/hooks/useResourceSearch/useResourceSearch';
import type { TResourceQuery } from '@/pipes/resource/resource.search';
import meetupDateFixture from '@/services/pinakes/fixtures/by-uri.meetup-date.json';
import meetupSearchFixture from '@/services/pinakes/fixtures/search.meetup.json';
import { pinakesQueryClient } from '@/services/pinakes/pinakes.query-client';
import type { TPinakesCard } from '@/services/pinakes/pinakes.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { SearchEventAgenda } from './SearchEventAgenda';

/**
 * The bookmark of a calendar's date in the agenda, through the real search, details and bookmark hooks: the
 * date is a page of its own, and what is done on it never reaches the calendar, whichever rows are read with it.
 */
const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  getPinakesUrl: () => 'https://pinakes.example.test',
  isPinakesConfigured: () => true,
  PINAKES_SEARCH_DEBOUNCE_MS: 0,
}));
vi.mock('@/hooks/useInfiniteScroll/useInfiniteScroll', () => ({
  useInfiniteScroll: () => ({ sentinelRef: vi.fn(), isStalled: false, resumeAutoLoad: vi.fn() }),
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
      data-loading={String(bookmark.isLoading)}
      data-bookmarked={String(bookmark.isBookmarked)}
      onClick={() => void bookmark.toggle()}
    />
  );
}
// The footer (tags, actions) has its own tests: here, which links a row's bookmark and counts are on
vi.mock('@/organisms/ResourceActions/ResourceActions', () => ({
  ResourceActions: ({ uri, spellings }: { uri: string; spellings?: readonly string[] }) => (
    <BookmarkProbe uri={uri} spellings={spellings} />
  ),
}));

const QUERY: TResourceQuery = {
  input: { kind: 'tags', tags: ['meetup'] },
  sort: 'activity',
  reach: 'all',
  viewer: null,
  collapse: false,
};
/** Nothing in the calendar's link says it is a calendar: only its dates do. People wrote it in two other ways. */
const CALENDAR = 'https://cal.example/switzerland@group';
const WRITTEN = 'https://cal.example/switzerland%40group';
const REF = 'https://cal.example/meetups-in-zurich';
const PAGE_LINK = meetupDateFixture.uri;
const NUMBER_LINK = 'https://www.meetup.com/bitcoin-meetup-switzerland/events/316908442/';
const [OTHER_DATE, DATE, PAGE] = (meetupSearchFixture.items as TPinakesCard[]).map((card) =>
  card.occurrence ? { ...card, refs: [REF], occurrence: { ...card.occurrence, feed_uri: CALENDAR } } : card,
);

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
/** Pinakes: a search in `pages`, and the date's page, whose other links have the calendar's among them. */
const serve = (pages: TPinakesCard[][], aliases: string[]) =>
  mocks.fetch.mockImplementation(async (request: string) => {
    const url = new URL(String(request));
    if (url.pathname !== '/v1/search') return json({ ...meetupDateFixture, aliases: [...aliases, NUMBER_LINK] });
    const index = Number(url.searchParams.get('cursor') ?? 0);
    const cursor = index + 1 < pages.length ? String(index + 1) : null;
    return json({ items: pages[index], cursor, reach_truncated: false, facets: { type: [], tags: [] } });
  });

function Agenda() {
  const search = useResourceSearch(QUERY, { cards: true });
  return (
    <>
      <SearchEventAgenda search={search} byDay={false} />
      {search.hasMore && !search.loading && <button onClick={() => void search.loadMore()}>More</button>}
    </>
  );
}

const SPLITS: [string, TPinakesCard[][], string[]][] = [
  ['its two rows are all there is', [[DATE, PAGE]], [CALENDAR, WRITTEN, REF]],
  ['another date came on an earlier page', [[OTHER_DATE], [PAGE]], [CALENDAR, WRITTEN, REF]],
  ['another date comes on a later page', [[PAGE], [OTHER_DATE]], [CALENDAR, WRITTEN, REF]],
  ['its feed’s row comes on a later page', [[PAGE], [DATE]], [CALENDAR, WRITTEN, REF]],
  [
    'no date of the calendar is listed, whose link says what it is',
    [[PAGE]],
    ['webcal://cal.example/zurich', 'https://cal.example/zurich.ics', 'https://cal.example/events/ical/'],
  ],
];

describe('the bookmark of a calendar’s date in the agenda', () => {
  let saved: string[];

  beforeEach(() => {
    vi.clearAllMocks();
    pinakesQueryClient.clear();
    invalidateResourceBookmarks();
    useAuthStore.setState({ currentUserPubky: 'viewer' });
    vi.stubGlobal('fetch', mocks.fetch);
    vi.mocked(BookmarkController.fetchResourceBookmarks).mockImplementation(async () => [...saved]);
    vi.mocked(BookmarkController.commitDeleteResource).mockImplementation(async ({ uri }) => {
      saved = saved.filter((link) => link !== uri);
      return true;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe.each(SPLITS)('when %s', (_name, pages, calendarLinks) => {
    const date = () => screen.getAllByTestId('resource-bookmark').find((button) => button.dataset.uri === PAGE_LINK)!;
    const openDate = async () => {
      serve(pages, calendarLinks);
      render(<Agenda />);
      if (pages.length > 1) {
        const more = await screen.findByRole('button', { name: 'More' });
        await act(async () => more.click());
      }
      await waitFor(() => expect(date()).toHaveAttribute('data-spellings', NUMBER_LINK));
      await waitFor(() => expect(date()).toHaveAttribute('data-loading', 'false'));
    };

    it.each(calendarLinks)('is not saved, and deletes nothing when pressed, with only %s saved', async (link) => {
      saved = [link];
      await openDate();
      expect(date()).toHaveAttribute('data-bookmarked', 'false');

      await act(async () => date().click());

      expect(BookmarkController.commitDeleteResource).not.toHaveBeenCalled();
      expect(saved).toEqual([link]);
    });

    it('is removed alone with both saved', async () => {
      saved = [...calendarLinks, NUMBER_LINK];
      await openDate();
      expect(date()).toHaveAttribute('data-bookmarked', 'true');

      await act(async () => date().click());

      expect(vi.mocked(BookmarkController.commitDeleteResource).mock.calls).toMatchObject([[{ uri: NUMBER_LINK }]]);
      expect(saved).toEqual(calendarLinks);
    });
  });
});
