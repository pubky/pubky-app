import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COLLECTION_LAYOUT } from '@/config/collections';
import { BookmarkController } from '@/controllers/bookmark/bookmark';
import { PinakesController } from '@/controllers/pinakes/pinakes';
import { ResourceController } from '@/controllers/resource/resource';
import { usePinakesCard } from '@/hooks/usePinakesCard/usePinakesCard';
import { useResourceBookmark } from '@/hooks/useResourceBookmark/useResourceBookmark';
import { invalidateResourceBookmarks } from '@/hooks/useResourceBookmarks/useResourceBookmarks';
import { useResourceSearch } from '@/hooks/useResourceSearch/useResourceSearch';
import { clearAllQueryClients } from '@/libs/query-client/query-client.factory';
import { getResourceTarget } from '@/molecules/ResourceCard/ResourceCard.utils';
import { CollectionResourceItems } from '@/organisms/Collections/CollectionResourceItems/CollectionResourceItems';
import { ResourceDetails } from '@/organisms/ResourceDetails/ResourceDetails';
import { ResourceTimelineFeed } from '@/organisms/Timeline/Feed/ResourceTimelineFeed/ResourceTimelineFeed';
import type { TResourceQuery } from '@/pipes/resource/resource.search';
import meetupDateFixture from '@/services/pinakes/fixtures/by-uri.meetup-date.json';
import meetupSearchFixture from '@/services/pinakes/fixtures/search.meetup.json';
import { PinakesService } from '@/services/pinakes/pinakes';
import { pinakesQueryClient } from '@/services/pinakes/pinakes.query-client';
import type { TPinakesCard } from '@/services/pinakes/pinakes.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { LAYOUT } from '@/stores/home/home.types';
import { ResourcePage } from '@/templates/Resource/ResourcePage';
import { SearchEventAgenda } from './SearchEventAgenda';

/**
 * The bookmark of a calendar's date in the agenda, through the real search, details and bookmark hooks: the
 * date is a page of its own, and what is done on it never reaches the calendar, whichever rows are read with it.
 * The footer is the real one but for its tags and menus: it finds the calendar in the date's group.
 */
const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/search' }));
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
  unsureSpellings,
  collectionsCount,
}: {
  uri: string;
  spellings?: readonly string[];
  unsureSpellings?: readonly string[];
  collectionsCount?: number | null;
}) {
  const bookmark = useResourceBookmark(uri, { spellings, unsureSpellings });
  return (
    <button
      type="button"
      data-testid="resource-bookmark"
      data-uri={uri}
      data-count={String(collectionsCount)}
      data-spellings={(spellings ?? []).join(' ')}
      data-unsure={bookmark.unsure.join(' ')}
      data-loading={String(bookmark.isLoading)}
      data-bookmarked={String(bookmark.isBookmarked)}
      onClick={() => void bookmark.toggle()}
    />
  );
}
vi.mock('@/organisms/ResourceActions/ResourceSavePicker', () => ({ ResourceSavePicker: BookmarkProbe }));
// The rest of the footer has its own tests
vi.mock('@/organisms/ResourceActions/ResourceTagBar', () => ({
  // The link a tag is written on, and the choice between this date and all dates
  ResourceTagBar: ({ uri, control }: { uri: string; control?: ReactNode }) => (
    <div data-testid="tag-bar" data-uri={uri} data-has-scope={String(Boolean(control))} />
  ),
}));
vi.mock('@/organisms/ResourceActions/ResourceMoreMenu', () => ({ ResourceMoreMenu: () => null }));
vi.mock('@/organisms/ResourceActions/ResourcePostButton', () => ({ ResourcePostButton: () => null }));
vi.mock('@/hooks/useOtherLinkTags/useOtherLinkTags', () => ({
  useOtherLinkTags: () => ({ reads: [], isLoading: false }),
}));
vi.mock('@/hooks/useResourceTags/useResourceTags', () => ({
  useResourceTags: () => ({ tags: [], isLoading: false, isError: false, isAtReadLimit: false }),
}));

vi.mock('@/organisms/ResourceDetails/ResourceReplies', () => ({ ResourceReplies: () => null }));
// The page around the card has its own tests
vi.mock('@/organisms/PostPageShell/PostPageLayout', () => ({
  PostPageLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/organisms/ResourceDetails/ResourceSidebar', () => ({ ResourceSidebar: () => null }));
vi.mock('@/hooks/useResourceReplies/useResourceReplies', () => ({ useResourceReplies: () => REPLIES }));
// A pending card is read again at once
vi.mock('@/pipes/pinakes/pinakes.recheck', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/pipes/pinakes/pinakes.recheck')>()),
  getRecheckDelay: () => 20,
}));

const REPLIES = {
  replyIds: [],
  totalCount: 0,
  replyCount: 0,
  hasMore: false,
  showAll: false,
  isExpandingAll: false,
  expandAll: async () => {},
  addReply: () => {},
};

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
 * group, where the feed's date names the calendar; `groups` are the members of each group where there are more, by id.
 */
const serve = (
  pages: TPinakesCard[][],
  aliases: string[],
  group: TGroupAnswer,
  {
    members = [DATE, PAGE],
    page = {},
    groups,
  }: { members?: TPinakesCard[]; page?: Partial<TPinakesCard>; groups?: Record<string, TPinakesCard[]> } = {},
) =>
  mocks.fetch.mockImplementation(async (request: string) => {
    const url = new URL(String(request));
    if (url.pathname.startsWith('/v1/groups/')) {
      const id = url.pathname.split('/').at(-1)!;
      if (group === 'is still read') return new Promise(() => {});
      if (typeof group === 'object') await group;
      if (group === 'fails') return new Response('', { status: 400 });
      if (groups && !groups[id]) return new Response('', { status: 404 });
      return json({ id, curated: false, keys: [], members: groups?.[id] ?? members });
    }
    if (url.pathname !== '/v1/search')
      return json({ ...meetupDateFixture, ...page, aliases: [...aliases, NUMBER_LINK] });
    const index = Number(url.searchParams.get('cursor') ?? 0);
    const cursor = index + 1 < pages.length ? String(index + 1) : null;
    return json({ items: pages[index], cursor, reach_truncated: false, facets: { type: [], tags: [] } });
  });

/** The same rows as a list of links (External resources in a feed, All in search). */
function List() {
  const search = useResourceSearch(QUERY);
  return (
    <>
      <ResourceTimelineFeed search={search} layout={LAYOUT.LIST} />
      {search.hasMore && !search.loading && <button onClick={() => void search.loadMore()}>More</button>}
    </>
  );
}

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
    PinakesService.forgetCalendarLinks();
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

  // What was saved of the calendar is the writer's spelling, however its dates or the date's page write it
  describe.each([
    ['a tracking parameter', `${REF}?utm_source=event`],
    ['a fragment', `${REF}#top`],
    ['both, and its host in capitals', `${REF.replace('https://cal', 'HTTPS://CAL')}?fbclid=1#top`],
  ])('whose calendar is written with %s', (_name, written) => {
    it.each<[string, TPinakesCard[][], string, string]>([
      ['by the date in its group', [[PAGE]], written, REF],
      ['by its page', [[PAGE]], REF, written],
      ['by another date in the list', [[OTHER_DATE], [PAGE]], written, REF],
    ])('is removed alone, written so %s', async (_by, pages, ref, alias) => {
      const named = (card: TPinakesCard) => (card.occurrence ? { ...card, refs: [ref] } : card);
      const calendar = getResourceTarget(null, written).uri;
      saved = [calendar, NUMBER_LINK];
      const rows = pages.map((page) => page.map(named));
      serve(rows, [alias], 'answers', { members: [named(DATE), PAGE] });
      render(<Agenda />);
      if (rows.length > 1) {
        const more = await screen.findByRole('button', { name: 'More' });
        await act(async () => more.click());
      }
      await waitFor(() => expect(date()).toHaveAttribute('data-bookmarked', 'true'));
      await waitFor(() => expect(date()).toHaveAttribute('data-spellings', NUMBER_LINK));
      await act(async () => date().click());

      expect(vi.mocked(BookmarkController.commitDeleteResource).mock.calls).toMatchObject([[{ uri: NUMBER_LINK }]]);
      expect(saved).toEqual([REF]);
    });
  });

  it('keeps a link that differs from its calendar’s by a parameter that says something', async () => {
    const edition = `${REF}?edition=3`;
    saved = [REF, edition];
    serve([[PAGE]], [edition], 'answers');
    render(<Agenda />);
    await waitFor(() => expect(date()).toHaveAttribute('data-spellings', `${NUMBER_LINK} ${edition}`));
    await waitFor(() => expect(date()).toHaveAttribute('data-bookmarked', 'true'));
    await act(async () => date().click());
    expect(saved).toEqual([REF]);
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

  // A second calendar that has the date too, on a link that says nothing of a calendar, as `/events/?ical=1`
  const OTHER_CALENDAR = 'https://other.example/events/?ical=1';
  const OTHER_REF = 'https://other.example/whats-on';
  const DATE_ELSEWHERE: TPinakesCard = {
    ...DATE,
    id: 'b'.repeat(32),
    refs: [OTHER_REF],
    occurrence: { ...DATE.occurrence!, feed_id: 'b'.repeat(32), feed_uri: OTHER_CALENDAR },
  };
  const FIRST = [CALENDAR, WRITTEN, REF];
  const SECOND = [OTHER_CALENDAR, OTHER_REF];

  /** Which calendars the date's group has, in the order it lists them, and their links. */
  const FEEDS: [string, TPinakesCard[], string[]][] = [
    ['one calendar', [DATE], FIRST],
    ['two calendars', [DATE, DATE_ELSEWHERE], [...FIRST, ...SECOND]],
    ['two calendars, the other first', [DATE_ELSEWHERE, DATE], [...FIRST, ...SECOND]],
  ];
  /** Which answers name the group: the search's rows and the page's own read are cached apart. */
  const NAMED: [string, (size: number) => { rows: TPinakesCard[]; page: Partial<TPinakesCard> }][] = [
    ['the row and the page', (size) => ({ rows: [row(size)], page: { group: group(size) } })],
    ['the row alone', (size) => ({ rows: [row(size)], page: { group: null } })],
    ['the page alone', (size) => ({ rows: [row(0)], page: { group: group(size) } })],
    ['the row, before the last calendar joined', (size) => ({ rows: [row(size - 1)], page: { group: group(size) } })],
    ['the calendar’s row alone', (size) => ({ rows: [row(0), dateRow(size)], page: { group: null } })],
    ['the calendar’s row alone, listed first', (size) => ({ rows: [dateRow(size), row(0)], page: { group: null } })],
  ];
  const group = (size: number) => (size > 1 ? { id: PAGE.group!.id, size } : null);
  const row = (size: number): TPinakesCard => ({ ...PAGE, group: group(size) });
  const dateRow = (size: number): TPinakesCard => ({ ...DATE, group: group(size) });
  /** Where the date is shown, the link its actions are on there, and its other link. */
  const SURFACES: [string, () => ReactNode, string, string][] = [
    ['the agenda', () => <Agenda />, PAGE_LINK, NUMBER_LINK],
    ['a list of links', () => <List />, NUMBER_LINK, PAGE_LINK],
  ];

  describe.each(SURFACES)('in %s', (_surface, show, own, other) => {
    const date = () => screen.getAllByTestId('resource-bookmark').find((button) => button.dataset.uri === own)!;

    describe.each(FEEDS)('with %s in its group', (_feeds, dates, calendarLinks) => {
      describe.each(NAMED)('which %s name', (_named, answers) => {
        const openDate = async (answer: TGroupAnswer) => {
          const { rows, page } = answers(dates.length + 1);
          serve([rows], calendarLinks, answer, { members: [...dates, PAGE], page });
          render(show());
          await waitFor(() => expect(date()).toHaveAttribute('data-loading', 'false'));
        };

        it('is not saved, and deletes nothing when pressed, with only the calendars saved', async () => {
          saved = [...calendarLinks];
          await openDate('answers');
          await waitFor(() => expect(date()).toHaveAttribute('data-spellings', other));
          await waitFor(() => expect(date()).toHaveAttribute('data-loading', 'false'));
          expect(date()).toHaveAttribute('data-count', '1');
          expect(date()).toHaveAttribute('data-bookmarked', 'false');

          await act(async () => date().click());
          expect(saved).toEqual(calendarLinks);
        });

        it('is removed alone with all saved', async () => {
          saved = [...calendarLinks, other];
          await openDate('answers');
          await waitFor(() => expect(date()).toHaveAttribute('data-bookmarked', 'true'));

          await act(async () => date().click());
          expect(saved).toEqual(calendarLinks);
        });

        it.each(['is still read', 'fails'] as const)('takes no other link while the group %s', async (answer) => {
          saved = [...calendarLinks, other];
          await openDate(answer);
          await waitFor(() =>
            expect(mocks.fetch.mock.calls.some(([url]) => String(url).includes('/v1/groups/'))).toBe(true),
          );
          await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 20));
          });
          expect(date()).toHaveAttribute('data-spellings', '');

          await act(async () => date().click());
          expect(saved).toEqual([...calendarLinks, other]);
        });
      });
    });

    /** The date's own footer: its card is the one with its link's picker. */
    const tagBar = () =>
      date().closest('[data-testid="resource-actions"]')!.querySelector<HTMLElement>('[data-testid="tag-bar"]')!;
    const groupReads = () =>
      mocks.fetch.mock.calls.map(([url]) => String(url)).filter((url) => url.includes('/v1/groups/'));
    const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    const OLD = { id: 'a'.repeat(32), size: 3 };
    const NEW = { id: 'e'.repeat(32), size: 2 };
    const ANOTHER_PAGE: TPinakesCard = {
      ...PAGE,
      id: 'c'.repeat(32),
      uri: 'https://another.example/party',
      refs: [],
      start: '2027-03-01T18:00:00Z',
    };
    const OTHER_EVENTS = ['c', 'd', 'f'].map((id) => ({ ...ANOTHER_PAGE, id: id.repeat(32) }));

    /** The search still names the date's older group, its page's own read the one it is in now. */
    describe('whose answers name two groups', () => {
      const open = async (groups: Record<string, TPinakesCard[]>, warm: string[] = []) => {
        serve([[{ ...PAGE, group: OLD }]], [...FIRST, ...SECOND], 'answers', { page: { group: NEW }, groups });
        // Read by another card before, and still cached
        for (const id of warm) await PinakesController.fetchGroup({ id });
        render(show());
        await waitFor(() => expect(date()).toHaveAttribute('data-loading', 'false'));
        await settle();
      };
      const MEMBERS = { [OLD.id]: [PAGE, DATE, ANOTHER_PAGE], [NEW.id]: [PAGE, DATE_ELSEWHERE] };

      it.each([
        ['neither read before', []],
        ['the older one cached', [OLD.id]],
        ['both cached', [OLD.id, NEW.id]],
      ])('removes the date alone, never a calendar either names, with %s', async (_cached, warm) => {
        saved = [...FIRST, ...SECOND, other];
        await open(MEMBERS, warm);
        expect(date()).toHaveAttribute('data-spellings', other);
        expect(date()).toHaveAttribute('data-count', '1');
        expect(date()).toHaveAttribute('data-bookmarked', 'true');

        await act(async () => date().click());
        expect(saved).toEqual([...FIRST, ...SECOND]);
      });

      it.each<[string, Record<string, TPinakesCard[]>]>([
        ['is gone', { [OLD.id]: MEMBERS[OLD.id] }],
        ['is gone, the larger', { [NEW.id]: MEMBERS[NEW.id] }],
        ['has only other events', { ...MEMBERS, [NEW.id]: OTHER_EVENTS }],
        ['is short of what the search says', { ...MEMBERS, [OLD.id]: [PAGE, DATE] }],
        ['has a calendar and not the date', { ...MEMBERS, [OLD.id]: [DATE, ANOTHER_PAGE, OTHER_DATE] }],
        ['both are gone', {}],
      ])('takes no other link while one %s', async (_name, groups) => {
        saved = [...FIRST, ...SECOND, other];
        await open(groups);
        expect(date()).toHaveAttribute('data-spellings', '');
        await act(async () => date().click());
        expect(saved).toEqual([...FIRST, ...SECOND, other]);
      });

      /** Both groups answered; a later page of results then says the smaller one has grown, so it is read again. */
      describe.each<[string, TPinakesCard[] | null | 'fails', boolean]>([
        ['is gone', null, false],
        ['cannot be read', 'fails', false],
        ['has only other events', OTHER_EVENTS, false],
        // Pinakes says all there is to say again: only the calendar it named before is left out
        ['has the date without its calendar', [PAGE, ANOTHER_PAGE, OTHER_EVENTS[1]], true],
      ])('and one, read again, %s', (_name, members, isWhole) => {
        const THIRD_CALENDAR = 'https://third.example/events/?ical=1';
        const DATE_THIRD: TPinakesCard = {
          ...DATE,
          id: '7'.repeat(32),
          refs: [],
          group: { ...NEW, size: 3 },
          occurrence: { ...DATE.occurrence!, feed_id: '7'.repeat(32), feed_uri: THIRD_CALENDAR },
        };

        it.each([
          ['its calendar', SECOND],
          ['its calendar and the date', [...SECOND, other]],
          ['every calendar and the date', [...FIRST, ...SECOND, THIRD_CALENDAR, other]],
        ])('keeps the calendar it named, with %s saved', async (_saved, before) => {
          saved = [...before];
          serve([[{ ...PAGE, group: OLD }], [DATE_THIRD]], [...FIRST, ...SECOND, THIRD_CALENDAR], 'answers', {
            page: { group: NEW },
            groups: MEMBERS,
          });
          const answer = mocks.fetch.getMockImplementation()!;
          let isReadAgain = false;
          mocks.fetch.mockImplementation(async (request: string) => {
            if (!isReadAgain || !String(request).endsWith(NEW.id)) return answer(request);
            if (!members || members === 'fails') return new Response('', { status: members ? 400 : 404 });
            return json({ id: NEW.id, curated: false, keys: [], members });
          });
          const shown = render(show());
          await waitFor(() => expect(groupReads()).toHaveLength(2));

          isReadAgain = true;
          const more = await screen.findByRole('button', { name: 'More' });
          await act(async () => more.click());
          await waitFor(() => expect(groupReads().length).toBeGreaterThan(2));
          await settle();
          expect(date()).toHaveAttribute('data-spellings', isWhole ? other : '');

          // The date's own link, saved and not told apart now, is shown to be opened; a calendar's never is
          await waitFor(() =>
            expect(date()).toHaveAttribute('data-unsure', !isWhole && before.includes(other) ? other : ''),
          );

          // Another view of the same results (Map, then back): the card is mounted again on the same kept answers
          const reads = groupReads().length;
          shown.unmount();
          const again = render(show());
          await waitFor(() => expect(date()).toHaveAttribute('data-loading', 'false'));
          await settle();
          if (isWhole) {
            expect(groupReads()).toHaveLength(reads);
            expect(date()).toHaveAttribute('data-spellings', other);
          }
          for (const link of SECOND) expect(date().dataset.spellings).not.toContain(link);
          again.unmount();
          // And in the other list
          render(show === SURFACES[0][1] ? SURFACES[1][1]() : SURFACES[0][1]());
          await screen.findAllByTestId('resource-bookmark');
          await settle();
          for (const row of screen.getAllByTestId('resource-bookmark')) {
            for (const link of SECOND) expect(row.dataset.spellings).not.toContain(link);
          }
          cleanup();
          render(show());
          await waitFor(() => expect(date()).toHaveAttribute('data-loading', 'false'));
          await settle();

          await act(async () => date().click());
          const isOther = (link: string) => link === other;
          expect(saved.filter((link) => !isOther(link))).toEqual(before.filter((link) => !isOther(link)));
          if (isWhole) expect(saved.some(isOther)).toBe(false);
        });
      });
    });

    it('reads the group again when a later page of results says it has grown, and keeps its calendar meanwhile', async () => {
      saved = [CALENDAR, other];
      let members = [DATE, PAGE];
      serve([[row(2)], [dateRow(3)]], [...FIRST, ...SECOND], 'answers', { page: { group: group(2) } });
      const answer = mocks.fetch.getMockImplementation()!;
      let answerGroup: (() => void) | null = null;
      mocks.fetch.mockImplementation(async (request: string) => {
        if (!String(request).includes('/v1/groups/')) return answer(request);
        if (members.length > 2) await new Promise<void>((resolve) => (answerGroup = resolve));
        return json({ id: PAGE.group!.id, curated: false, keys: [], members });
      });
      render(show());
      await waitFor(() => expect(date()).toHaveAttribute('data-bookmarked', 'true'));
      expect(groupReads()).toHaveLength(1);

      members = [DATE, DATE_ELSEWHERE, PAGE];
      const more = await screen.findByRole('button', { name: 'More' });
      await act(async () => more.click());
      await waitFor(() => expect(groupReads()).toHaveLength(2));
      await settle();
      expect(date()).toHaveAttribute('data-spellings', '');
      expect(tagBar()).toHaveAttribute('data-has-scope', 'true');

      await act(async () => answerGroup!());
      await waitFor(() => expect(date()).toHaveAttribute('data-spellings', other));
      await waitFor(() => expect(date()).toHaveAttribute('data-bookmarked', 'true'));
      expect(date()).toHaveAttribute('data-count', '1');
      expect(groupReads()).toHaveLength(2);
      await act(async () => date().click());
      expect(saved).toEqual([CALENDAR]);
    });

    it('asks once past the cache for a group cached before the last member joined, also where Pinakes disagrees', async () => {
      saved = [CALENDAR, other];
      serve([[row(3)]], [...FIRST, ...SECOND], 'answers', { page: { group: group(3) } });
      await PinakesController.fetchGroup({ id: PAGE.group!.id });
      const first = render(show());
      await waitFor(() => expect(groupReads()).toHaveLength(2));
      await settle();
      expect(date()).toHaveAttribute('data-spellings', '');
      first.unmount();

      render(show());
      await waitFor(() => expect(date()).toHaveAttribute('data-loading', 'false'));
      await settle();
      expect(date()).toHaveAttribute('data-spellings', '');
      expect(groupReads()).toHaveLength(2);
    });

    it.each([
      ['lists the date', [DATE, PAGE], 'true'],
      ['lists another event and not the date', [DATE, ANOTHER_PAGE], 'false'],
    ])('offers a tag on all dates only where its group %s', async (_name, members, hasScope) => {
      saved = [];
      serve([[row(2)]], FIRST, 'answers', { page: { group: group(2) }, members });
      render(show());
      await waitFor(() => expect(groupReads().length).toBeGreaterThan(0));
      await waitFor(() => expect(date()).toHaveAttribute('data-loading', 'false'));
      await settle();
      expect(tagBar()).toHaveAttribute('data-has-scope', hasScope);
      expect(tagBar()).toHaveAttribute('data-uri', own);
    });

    it('knows the calendar by any row of it where no answer names a group', async () => {
      saved = [CALENDAR, WRITTEN, REF];
      serve([[row(0)], [{ ...OTHER_DATE, group: null }]], FIRST, 'fails', { page: { group: null } });
      render(show());
      const more = await screen.findByRole('button', { name: 'More' });
      await act(async () => more.click());
      await waitFor(() => expect(date()).toHaveAttribute('data-spellings', other));
      await waitFor(() => expect(date()).toHaveAttribute('data-loading', 'false'));

      await act(async () => date().click());
      expect(saved).toEqual([CALENDAR, WRITTEN, REF]);
    });
  });

  describe('named by one answer alone, not by the date’s own group', () => {
    const WARM = { id: 'a'.repeat(32), size: 2 };
    const LATE = { id: 'e'.repeat(32), size: 2 };
    const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    const pickers = () => screen.getAllByTestId('resource-bookmark');

    function Page() {
      const read = usePinakesCard(PAGE_LINK);
      return <ResourceDetails uri={PAGE_LINK} read={read} onRetry={() => {}} replies={REPLIES} />;
    }

    it.each([
      ['listed before the page', [DATE_ELSEWHERE, PAGE]],
      ['listed after the page', [PAGE, DATE_ELSEWHERE]],
    ])('leaves out on the date’s page a calendar only the search named, its row %s', async (_name, rows) => {
      saved = [...SECOND, NUMBER_LINK];
      const inGroup = rows.map((card) => ({ ...card, group: WARM }));
      serve([inGroup], [NUMBER_LINK, CALENDAR, REF, ...SECOND], 'answers', {
        page: { group: WARM },
        members: [DATE, PAGE],
      });
      const agenda = render(<Agenda />);
      await waitFor(() => expect(date()).toHaveAttribute('data-spellings', NUMBER_LINK));
      agenda.unmount();

      render(<Page />);
      await waitFor(() => expect(date()).toHaveAttribute('data-spellings', NUMBER_LINK));
      await waitFor(() => expect(date()).toHaveAttribute('data-bookmarked', 'true'));
      await act(async () => date().click());
      expect(saved).toEqual(SECOND);
    });

    it.each([
      ['alone', SECOND],
      ['with the date', [...SECOND, NUMBER_LINK]],
    ])(
      'leaves it out on a page that stays open while another tab signs in, that calendar saved %s',
      async (_name, theirs) => {
        saved = [];
        vi.mocked(BookmarkController.commitCreateResource).mockImplementation(async ({ uri }) => {
          saved = [...saved, uri];
          return true;
        });
        useAuthStore.setState({ currentUserPubky: null });
        serve([[{ ...DATE_ELSEWHERE, group: WARM }]], [NUMBER_LINK, CALENDAR, REF, ...SECOND], 'answers', {
          page: { group: WARM },
          members: [DATE, PAGE],
        });
        const agenda = render(<Agenda />);
        await settle();
        agenda.unmount();
        render(<Page />);
        await waitFor(() => expect(date()).toHaveAttribute('data-spellings', NUMBER_LINK));

        // As `AuthController.syncSessionFromStorage`: every cached answer is dropped, the page and its answers stay
        saved = [...theirs];
        await act(async () => {
          clearAllQueryClients();
          useAuthStore.setState({ currentUserPubky: 'returning' });
          invalidateResourceBookmarks();
        });
        await settle();
        expect(date()).toHaveAttribute('data-spellings', NUMBER_LINK);
        expect(date()).toHaveAttribute('data-count', '1');
        expect(date()).toHaveAttribute('data-bookmarked', String(theirs.includes(NUMBER_LINK)));

        // Pressed until the date is saved and removed again
        for (let press = 0; press < 2; press += 1) await act(async () => date().click());
        expect(BookmarkController.commitDeleteResource).toHaveBeenCalled();
        expect(saved).toEqual(expect.arrayContaining(SECOND));
      },
    );

    /** How the date's other links come only after the viewer signed in, and what shows it meanwhile. */
    const LATE_READS: [
      string,
      (link: string) => ReactNode,
      'pending' | 'unknown' | 'cut off' | 'read' | 'not asked for',
    ][] = [
      ['a page whose card is pending', (link) => <ResourcePage uri={link} />, 'pending'],
      ['a page Pinakes reads on request', (link) => <ResourcePage uri={link} />, 'unknown'],
      ['a page whose read was cut off, tried again', (link) => <ResourcePage uri={link} />, 'cut off'],
      ['a page opened only after that', (link) => <ResourcePage uri={link} />, 'not asked for'],
      [
        'a card whose link is pending',
        (link) => <CollectionResourceItems uris={[link]} layout={COLLECTION_LAYOUT.CARDS} />,
        'pending',
      ],
      // Its details are read, and not shown before the ones of the event listed above it
      ['the agenda of another search', () => <Agenda />, 'read'],
    ];
    const ABOVE: TPinakesCard = {
      ...PAGE,
      id: 'c'.repeat(32),
      uri: 'https://another.example/party',
      refs: [],
      group: null,
    };
    let visits = 0;

    describe.each(LATE_READS)('on %s when another tab signs in', (_name, show, first) => {
      it.each([
        ['alone', []],
        ['with the date', [NUMBER_LINK]],
      ])('leaves out the calendar an earlier search named, saved %s', async (_saved, own) => {
        // What was read on request is kept for the page load: a link of its own each time
        const link = first === 'read' ? PAGE_LINK : `${PAGE_LINK}?visit=${(visits += 1)}`;
        saved = [];
        vi.mocked(BookmarkController.commitCreateResource).mockImplementation(async ({ uri }) => {
          saved = [...saved, uri];
          return true;
        });
        useAuthStore.setState({ currentUserPubky: null });
        let answerLate = () => {};
        const late = new Promise<void>((resolve) => (answerLate = resolve));
        let isSignedIn = false;
        const card = { ...meetupDateFixture, group: WARM, aliases: [NUMBER_LINK, CALENDAR, REF, ...SECOND] };
        let rows: TPinakesCard[] = [{ ...DATE_ELSEWHERE, group: WARM }];
        mocks.fetch.mockImplementation(async (request: string) => {
          const url = new URL(String(request));
          if (url.pathname.startsWith('/v1/groups/')) {
            return json({ id: WARM.id, curated: false, keys: [], members: [DATE, PAGE] });
          }
          if (url.pathname === '/v1/search') {
            return json({ items: rows, cursor: null, reach_truncated: false, facets: { type: [], tags: [] } });
          }
          if (url.pathname === '/v1/resolve') {
            await late;
            return json(card);
          }
          if (first === 'unknown') return new Response('', { status: 404 });
          if (first === 'cut off' && !isSignedIn) return new Promise(() => {});
          if (url.searchParams.get('uri') === ABOVE.uri) return new Promise(() => {});
          if (first === 'pending' && !isSignedIn) return json({ ...card, status: 'pending', aliases: [], group: null });
          return json(card);
        });
        // A search names the calendar; its view is gone before the date is opened
        const { rerender } = render(<Agenda />);
        await settle();
        rerender(null);
        rows = [ABOVE, { ...PAGE, group: WARM }];
        if (first === 'read') pinakesQueryClient.removeQueries({ queryKey: ['pinakes', 'search'] });
        const open = () => rerender(show(link));
        if (first !== 'not asked for') open();
        await settle();
        if (first === 'unknown') await act(async () => new Promise((resolve) => setTimeout(resolve, 900)));

        saved = [...SECOND, ...own];
        await act(async () => {
          clearAllQueryClients();
          useAuthStore.setState({ currentUserPubky: 'returning' });
          invalidateResourceBookmarks();
        });
        isSignedIn = true;
        if (first === 'not asked for') open();
        await act(async () => answerLate());
        if (first === 'cut off') {
          const retry = await screen.findByTestId('resource-retry');
          await act(async () => retry.click());
        }
        const picker = () => pickers().find((button) => button.dataset.uri === link)!;
        await waitFor(() => expect(picker().dataset.spellings).toContain(NUMBER_LINK));
        await settle();
        for (const calendar of SECOND) expect(picker().dataset.spellings).not.toContain(calendar);
        expect(picker()).toHaveAttribute('data-bookmarked', String(own.length > 0));

        // Pressed until the date is saved and removed again
        for (let press = 0; press < 2; press += 1) await act(async () => picker().click());
        expect(BookmarkController.commitDeleteResource).toHaveBeenCalled();
        expect(saved).toEqual(expect.arrayContaining(SECOND));
      });
    });

    it.each([
      ['first', false],
      ['second', true],
    ])(
      'leaves it out on both cards of a collection, the group that names it read late, pressed on the %s',
      async (_name, isSecond) => {
        saved = [...SECOND, PAGE_LINK, NUMBER_LINK];
        let answerLate = () => {};
        const late = new Promise<void>((resolve) => (answerLate = resolve));
        mocks.fetch.mockImplementation(async (request: string) => {
          const url = new URL(String(request));
          if (url.pathname.startsWith('/v1/groups/')) {
            const isLate = url.pathname.endsWith(LATE.id);
            if (isLate) await late;
            return json({ id: 'any', curated: false, keys: [], members: [isLate ? DATE_ELSEWHERE : DATE, PAGE] });
          }
          const group = url.searchParams.get('uri') === NUMBER_LINK ? LATE : WARM;
          return json({ ...meetupDateFixture, group, aliases: [NUMBER_LINK, CALENDAR, REF, ...SECOND] });
        });
        render(<CollectionResourceItems uris={[PAGE_LINK, NUMBER_LINK]} layout={COLLECTION_LAYOUT.CARDS} />);
        await waitFor(() => expect(pickers()).toHaveLength(2));
        await settle();
        // The first is settled by its own group, which does not have that calendar
        expect(pickers()[0].dataset.spellings).toContain(OTHER_CALENDAR);
        expect(pickers()[1]).toHaveAttribute('data-spellings', '');

        await act(async () => answerLate());
        await settle();
        expect(pickers()[0]).toHaveAttribute('data-spellings', NUMBER_LINK);
        expect(pickers()[1]).toHaveAttribute('data-spellings', PAGE_LINK);
        // A tag on this date stays on each card's own link
        const bars = screen.getAllByTestId('tag-bar').map((bar) => bar.dataset.uri);
        expect(bars).toEqual([PAGE_LINK, NUMBER_LINK]);

        await act(async () => pickers()[isSecond ? 1 : 0].click());
        expect(saved).toEqual(SECOND);
      },
    );
  });
});

describe('an event of the agenda with a value Pinakes sent malformed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pinakesQueryClient.clear();
    PinakesService.forgetCalendarLinks();
    invalidateResourceBookmarks();
    vi.stubGlobal('fetch', mocks.fetch);
    vi.spyOn(ResourceController, 'subscribeCounts').mockReturnValue(() => {});
    vi.spyOn(ResourceController, 'getCachedCounts').mockReturnValue(null);
    vi.mocked(BookmarkController.fetchResourceBookmarks).mockResolvedValue([]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const MALFORMED: [string, object][] = [
    ['stream', { stream: { type: 1 } }],
    ['episodes', { episodes: {} }],
    ['venue', { venue: { name: {} } }],
    ['attendance', { attendance: 5 }],
    ['event_status', { event_status: 42 }],
    ['organizer', { organizer: { name: 5 } }],
    ['facts', { facts: { performer: 5 } }],
    ['address', { address: { street: 5, city: {} } }],
    ['category', { category: 5 }],
    ['tz', { tz: 5 }],
    ['related', { related: {} }],
    ['aliases', { aliases: {} }],
  ];
  const links = () => screen.getAllByTestId('resource-bookmark').map((button) => button.dataset.uri);

  it.each(MALFORMED)('shows a calendar’s date whose row has a malformed %s, on the date’s own link', async (_, bad) => {
    serve([[{ ...OTHER_DATE, ...bad }]], [], 'answers');
    render(<Agenda />);

    await waitFor(() => expect(links()).toEqual([OTHER_DATE.uri]));
  });

  it.each(MALFORMED)('shows an event whose row has a malformed %s and whose details cannot be read', async (_, bad) => {
    const answer = mocks.fetch;
    serve([[{ ...PAGE, group: null, ...bad }]], [], 'answers');
    const search = answer.getMockImplementation()!;
    answer.mockImplementation(async (request: string) =>
      new URL(String(request)).pathname === '/v1/search' ? search(request) : new Response('', { status: 404 }),
    );
    render(<Agenda />);

    await waitFor(() => expect(links()).toEqual([PAGE_LINK]));
  });

  it.each(MALFORMED)('shows an event whose own read has a malformed %s', async (_, bad) => {
    serve([[PAGE]], [], 'answers', { page: bad });
    render(<Agenda />);

    await waitFor(() => expect(links()).toEqual([PAGE_LINK]));
  });

  it.each(MALFORMED)('shows a calendar’s date whose page in its group has a malformed %s', async (_, bad) => {
    serve([[DATE]], [], 'answers', { members: [DATE, { ...PAGE, ...bad }] });
    render(<Agenda />);

    await waitFor(() => expect(links()).toEqual([PAGE_LINK]));
  });
});
