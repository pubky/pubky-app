import { act, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEGAL_ROUTES } from '@/app/routes';
import { SOCIAL_MIGRATION_TRANSFORM_REV } from '@/config/social-migration';
import { AuthController } from '@/controllers/auth/auth';
import { BookmarkController } from '@/controllers/bookmark/bookmark';
import { useResourceBookmark } from '@/hooks/useResourceBookmark/useResourceBookmark';
import { invalidateResourceBookmarks } from '@/hooks/useResourceBookmarks/useResourceBookmarks';
import { markSocialMigrated } from '@/libs/social-migration/record';
import { AppShell } from '@/organisms/AppShell/AppShell';
import meetupDateFixture from '@/services/pinakes/fixtures/by-uri.meetup-date.json';
import meetupSearchFixture from '@/services/pinakes/fixtures/search.meetup.json';
import { PinakesService } from '@/services/pinakes/pinakes';
import { pinakesQueryClient } from '@/services/pinakes/pinakes.query-client';
import type { TPinakesCard } from '@/services/pinakes/pinakes.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { useHomeStore } from '@/stores/home/home.store';
import { CONTENT, LAYOUT } from '@/stores/home/home.types';
import { useMigrationStore } from '@/stores/migration/migration.store';
import { AUTH_PERSIST_KEY, AUTH_STORE_VERSION } from '@/stores/persistedKeys';
import { mockGrantReference, mockSession, POST_ID_STAGING_FIXTURE, PUBKY_52_STAGING_FIXTURE } from '@/test-utils/pubky';
import { Search } from './Search';

/**
 * The open search page while another tab signs in, through the real shell, route guard, session sync, search and
 * bookmark hooks: the guard takes the page away and mounts it again for the new viewer, at the same URL.
 */
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), pathname: '/search', search: '' }));

vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(mocks.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  getPinakesUrl: () => 'https://pinakes.example.test',
  isPinakesConfigured: () => true,
  PINAKES_SEARCH_DEBOUNCE_MS: 0,
}));
vi.mock('@/providers/DatabaseProvider/DatabaseProvider', () => ({
  DatabaseProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@/coordinators/auth/auth', () => ({
  AuthCoordinator: { getInstance: () => ({ start: vi.fn(), stop: vi.fn() }) },
}));
vi.mock('@/hooks/useRestoreLocksAuth/useRestoreLocksAuth', () => ({ useRestoreLocksAuth: () => {} }));
// The rest of the shell and of the page has its own tests
vi.mock('@/organisms/CoordinatorsManager/CoordinatorsManager', () => ({ CoordinatorsManager: () => null }));
vi.mock('@/organisms/Header/Header', () => ({ Header: () => null }));
vi.mock('@/organisms/Header/PublicHeader', () => ({ PublicHeader: () => null }));
vi.mock('@/molecules/Fab/Fab', () => ({ Fab: () => null }));
vi.mock('@/organisms/GuestContextualBanner/GuestContextualBanner', () => ({ GuestContextualBanner: () => null }));
vi.mock('@/organisms/DialogSignIn/DialogSignIn', () => ({ DialogSignIn: () => null }));
vi.mock('@/organisms/SearchInput/SearchInput', () => ({ SearchInput: () => null }));
vi.mock('@/organisms/SearchPeople/SearchPeople', () => ({ SearchPeople: () => null }));
vi.mock('@/organisms/Collections/SearchCollections/SearchCollections', () => ({ SearchCollections: () => null }));
vi.mock('@/organisms/Timeline/Feed/TimelineFeedContent/TimelineFeedContent', () => ({
  TimelineFeedContent: () => null,
  TimelineFeedWithStream: () => null,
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
vi.mock('@/organisms/ResourceActions/ResourceSavePicker', () => ({
  ResourceSavePicker: function BookmarkProbe({
    uri,
    spellings,
    unsureSpellings,
  }: {
    uri: string;
    spellings?: readonly string[];
    unsureSpellings?: readonly string[];
  }) {
    const bookmark = useResourceBookmark(uri, { spellings, unsureSpellings });
    return (
      <button
        type="button"
        data-testid="resource-bookmark"
        data-links={[uri, ...(spellings ?? [])].join(' ')}
        data-bookmarked={String(bookmark.isBookmarked)}
        onClick={() => void bookmark.toggle()}
      />
    );
  },
}));
vi.mock('@/organisms/ResourceActions/ResourceTagBar', () => ({ ResourceTagBar: () => null }));
vi.mock('@/organisms/ResourceActions/ResourceMoreMenu', () => ({ ResourceMoreMenu: () => null }));
vi.mock('@/organisms/ResourceActions/ResourcePostButton', () => ({ ResourcePostButton: () => null }));
vi.mock('@/hooks/useOtherLinkTags/useOtherLinkTags', () => ({
  useOtherLinkTags: () => ({ reads: [], isLoading: false }),
}));
vi.mock('@/hooks/useResourceTags/useResourceTags', () => ({
  useResourceTags: () => ({ tags: [], isLoading: false, isError: false, isAtReadLimit: false }),
}));

const VIEWER = 'returning-account';
const POST = `/post/${PUBKY_52_STAGING_FIXTURE}/${POST_ID_STAGING_FIXTURE}`;
const CALENDARS = ['https://cal.example/second', 'https://cal.example/second-written'];
const NUMBER_LINK = 'https://www.meetup.com/bitcoin-meetup-switzerland/events/316908442/';
const [, FEED_DATE, PAGE] = meetupSearchFixture.items as TPinakesCard[];
const GROUP = { id: 'date-group', size: 2 };
/** The same date in another calendar, which only an earlier search has listed. */
const DATE_ELSEWHERE: TPinakesCard = {
  ...FEED_DATE,
  id: 'e'.repeat(32),
  uri: 'https://cal.example/second/date',
  refs: [CALENDARS[1]],
  occurrence: { ...FEED_DATE.occurrence!, feed_id: 'second', feed_uri: CALENDARS[0] },
};
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 60)));
const picker = () => screen.getByTestId('resource-bookmark');

describe('the open search page when another tab signs in', () => {
  const realFetch = global.fetch;
  let saved: string[] = [];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-14T06:00:00Z'));
    pinakesQueryClient.clear();
    PinakesService.forgetCalendarLinks();
    localStorage.clear();
    markSocialMigrated(VIEWER, SOCIAL_MIGRATION_TRANSFORM_REV);
    useMigrationStore.getState().reset();
    useAuthStore.setState({ ...authInitialState, hasHydrated: true });
    useHomeStore.setState({ layout: LAYOUT.COLUMNS });
    mocks.pathname = '/search';
    global.fetch = mocks.fetch;
    saved = [];
    vi.mocked(BookmarkController.fetchResourceBookmarks).mockImplementation(async () => saved);
    vi.mocked(BookmarkController.commitCreateResource).mockImplementation(async ({ uri }) => {
      saved = [...saved, uri];
      return true;
    });
    vi.mocked(BookmarkController.commitDeleteResource)
      .mockReset()
      .mockImplementation(async ({ uri }) => {
        saved = saved.filter((link) => link !== uri);
        return true;
      });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    global.fetch = realFetch;
  });

  describe.each([
    ['the agenda', 'kind=event', CONTENT.RESOURCES],
    ['the All tab’s external resources', 'tags=meetup', CONTENT.ALL],
  ])('on %s', (_view, search, content) => {
    it.each([
      ['alone, the details read', [], false, null],
      ['with the date, the details read', [NUMBER_LINK], false, null],
      ['alone, the details still read', [], true, null],
      ['with the date, the details still read', [NUMBER_LINK], true, null],
      ['alone, a post opened over the search after that and closed', [], false, POST],
      ['with the date, a post open over the search meanwhile', [NUMBER_LINK], false, 'meanwhile'],
      ['alone, the terms opened after that, which have no app shell', [], false, LEGAL_ROUTES.TERMS_OF_USE],
      ['alone, the earlier search answered only after that', [], false, 'late'],
      ['with the date, the earlier search answered only after that', [NUMBER_LINK], false, 'late'],
    ] as const)('leaves out the calendar an earlier search named, saved %s', async (_saved, own, isStillRead, away) => {
      let rows = [{ ...DATE_ELSEWHERE, group: GROUP }];
      let isSignedIn = false;
      let answerEarlier = () => {};
      const earlier = new Promise<void>((resolve) => (answerEarlier = resolve));
      mocks.fetch.mockImplementation(async (request: string) => {
        const url = new URL(String(request));
        if (url.pathname.startsWith('/v1/groups/'))
          return json({ id: GROUP.id, curated: false, keys: [], members: [FEED_DATE, PAGE] });
        if (url.pathname === '/v1/search') {
          const items = rows;
          if (away === 'late' && url.search.includes('earlier')) await earlier;
          return json({ items, cursor: null, reach_truncated: false, facets: { type: [], tags: [] } });
        }
        if (!url.hostname.startsWith('pinakes')) return new Response('', { status: 404 });
        if (isStillRead && !isSignedIn) return new Promise(() => {});
        return json({ ...meetupDateFixture, group: GROUP, aliases: [NUMBER_LINK, ...CALENDARS] });
      });
      useHomeStore.setState({ content });
      const page = () => (
        <AppShell>
          <Search />
        </AppShell>
      );
      // The earlier search on this page, then the one that stays open
      mocks.search = 'kind=event&tags=earlier';
      const { rerender } = render(page());
      // The feeds' layout keeps the search mounted under it
      const goTo = async (pathname: string) => {
        mocks.pathname = pathname;
        rerender(page());
        await settle();
      };
      await settle();
      rows = [{ ...PAGE, group: GROUP }];
      mocks.search = search;
      rerender(page());
      await settle();
      if (!isStillRead) expect(picker()).toBeInTheDocument();

      if (away === 'meanwhile') await goTo(POST);
      saved = [...CALENDARS, ...own];
      vi.spyOn(AuthController, 'restorePersistedSession').mockImplementation(async () => {
        await settle();
        // The guard has taken the page away meanwhile (a public one stays, its lists read again)
        expect(screen.queryByTestId('resource-bookmark')).toBeNull();
        act(() => useAuthStore.setState({ session: mockSession(), restoreStatus: 'ready' }));
        return true;
      });
      localStorage.setItem(
        AUTH_PERSIST_KEY,
        JSON.stringify({
          version: AUTH_STORE_VERSION,
          state: {
            generation: 'other-tab',
            currentUserPubky: VIEWER,
            sessionReference: mockGrantReference(),
            hasProfile: true,
            retiringSession: null,
          },
        }),
      );
      isSignedIn = true;
      await act(async () => {
        await AuthController.syncSessionFromStorage();
        invalidateResourceBookmarks();
      });
      if (away === 'late') {
        answerEarlier();
      } else if (away) {
        if (away !== 'meanwhile') await goTo(away);
        await goTo('/search');
        // Another search on the page
        mocks.search = `${search}&when=month`;
        // (a sign-in resets the tab, which a page that stayed mounted does not open again by itself)
        act(() => useHomeStore.setState({ content }));
        await goTo('/search');
      }
      await waitFor(() => expect(picker().dataset.links).toContain(NUMBER_LINK));
      await settle();
      for (const calendar of CALENDARS) expect(picker().dataset.links).not.toContain(calendar);
      expect(picker()).toHaveAttribute('data-bookmarked', String(own.length > 0));

      // Pressed until the date is saved and removed again
      for (let press = 0; press < 2; press += 1) await act(async () => picker().click());
      expect(BookmarkController.commitDeleteResource).toHaveBeenCalled();
      expect(saved).toEqual(expect.arrayContaining(CALENDARS));
    });
  });
});
