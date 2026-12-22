import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookmarkController } from '@/controllers/bookmark/bookmark';
import { ResourceController } from '@/controllers/resource/resource';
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
 * The footer is the real one but for its tags and menus: it finds the calendar in the date's group.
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
// On screen (jsdom has no layout)
vi.mock('@/hooks/useViewportObserver/useViewportObserver', () => ({
  useViewportObserver: () => ({ ref: () => {}, isVisible: true }),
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

/** The save picker's bookmark, read with the real hook on the link and spellings the footer gives it. */
function BookmarkProbe({
  uri,
  spellings,
  collectionsCount,
}: {
  uri: string;
  spellings?: readonly string[];
  collectionsCount?: number | null;
}) {
  const bookmark = useResourceBookmark(uri, { spellings });
  return (
    <button
      type="button"
      data-testid="resource-bookmark"
      data-uri={uri}
      data-count={String(collectionsCount)}
      data-spellings={(spellings ?? []).join(' ')}
      data-loading={String(bookmark.isLoading)}
      data-bookmarked={String(bookmark.isBookmarked)}
      onClick={() => void bookmark.toggle()}
    />
  );
}
vi.mock('@/organisms/ResourceActions/ResourceSavePicker', () => ({ ResourceSavePicker: BookmarkProbe }));
// The rest of the footer has its own tests
vi.mock('@/organisms/ResourceActions/ResourceTagBar', () => ({ ResourceTagBar: () => null }));
vi.mock('@/organisms/ResourceActions/ResourceMoreMenu', () => ({ ResourceMoreMenu: () => null }));
vi.mock('@/organisms/ResourceActions/ResourcePostButton', () => ({ ResourcePostButton: () => null }));
vi.mock('@/hooks/useOtherLinkTags/useOtherLinkTags', () => ({
  useOtherLinkTags: () => ({ reads: [], isLoading: false }),
}));
vi.mock('@/hooks/useResourceTags/useResourceTags', () => ({
  useResourceTags: () => ({ tags: [], isLoading: false, isError: false, isAtReadLimit: false }),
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
type TGroupAnswer = 'answers' | 'fails' | 'is still read' | Promise<void>;
/**
 * Pinakes: a search in `pages`, the date's page, whose other links have the calendar's among them, and its
 * group, where the feed's date names the calendar.
 */
const serve = (pages: TPinakesCard[][], aliases: string[], group: TGroupAnswer) =>
  mocks.fetch.mockImplementation(async (request: string) => {
    const url = new URL(String(request));
    if (url.pathname.startsWith('/v1/groups/')) {
      if (group === 'is still read') return new Promise(() => {});
      if (typeof group === 'object') await group;
      if (group === 'fails') return new Response('', { status: 400 });
      return json({ id: PAGE.group!.id, curated: false, keys: [], members: [DATE, PAGE] });
    }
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
  ['no date of the calendar is listed', [[PAGE]], [CALENDAR, WRITTEN, REF]],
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
    // Three collections hold the calendar under each of its links, one the date
    vi.spyOn(ResourceController, 'subscribeCounts').mockReturnValue(() => {});
    vi.spyOn(ResourceController, 'getCachedCounts').mockImplementation((link) => ({
      resourceId: link,
      replies: 0,
      embeds: 0,
      collections: link === NUMBER_LINK ? 1 : link === PAGE_LINK ? 0 : 3,
    }));
    vi.mocked(BookmarkController.fetchResourceBookmarks).mockImplementation(async () => [...saved]);
    vi.mocked(BookmarkController.commitDeleteResource).mockImplementation(async ({ uri }) => {
      saved = saved.filter((link) => link !== uri);
      return true;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const date = () => screen.getAllByTestId('resource-bookmark').find((button) => button.dataset.uri === PAGE_LINK)!;

  describe.each([
    ...SPLITS.map((split) => [...split, true] as const),
    // Pressed before the viewer asks for the next page
    ...SPLITS.filter(([, pages]) => pages.length > 1 && pages[0][0] === PAGE).map(
      ([name, ...split]) => [`${name}, not read yet`, ...split, false] as const,
    ),
  ])('when %s', (_name, pages, calendarLinks, readsOn) => {
    const openDate = async () => {
      serve(pages, calendarLinks, 'answers');
      render(<Agenda />);
      if (pages.length > 1 && readsOn) {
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
      expect(date()).toHaveAttribute('data-count', '1');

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

  it('finds its bookmark on its other link once the group answers, and removes that alone', async () => {
    let answerGroup = () => {};
    saved = [CALENDAR, NUMBER_LINK];
    serve([[PAGE]], [CALENDAR, WRITTEN, REF], new Promise((resolve) => (answerGroup = resolve)));
    render(<Agenda />);
    await waitFor(() => expect(date()).toHaveAttribute('data-loading', 'false'));
    expect(date()).toHaveAttribute('data-bookmarked', 'false');

    await act(async () => answerGroup());
    await waitFor(() => expect(date()).toHaveAttribute('data-bookmarked', 'true'));
    await act(async () => date().click());
    expect(vi.mocked(BookmarkController.commitDeleteResource).mock.calls).toMatchObject([[{ uri: NUMBER_LINK }]]);
    expect(saved).toEqual([CALENDAR]);
  });

  it.each(['is still read', 'fails'] as const)(
    'takes no link for the date’s that may be its calendar’s while the group that tells %s',
    async (group) => {
      saved = [CALENDAR, WRITTEN, REF];
      serve([[PAGE]], [CALENDAR, WRITTEN, REF], group);
      render(<Agenda />);
      await waitFor(() => expect(date()).toHaveAttribute('data-loading', 'false'));
      await waitFor(() =>
        expect(mocks.fetch.mock.calls.some(([url]) => String(url).includes('/v1/groups/'))).toBe(true),
      );
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      expect(date()).toHaveAttribute('data-spellings', '');
      expect(date()).toHaveAttribute('data-bookmarked', 'false');
      expect(date()).toHaveAttribute('data-count', '0');

      await act(async () => date().click());
      expect(BookmarkController.commitDeleteResource).not.toHaveBeenCalled();
      expect(vi.mocked(BookmarkController.commitCreateResource).mock.calls).toMatchObject([[{ uri: PAGE_LINK }]]);
    },
  );
});
