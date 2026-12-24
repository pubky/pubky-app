import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getResourceRoute } from '@/app/routes';
import { BookmarkController } from '@/controllers/bookmark/bookmark';
import { useResourceBookmark } from '@/hooks/useResourceBookmark/useResourceBookmark';
import { invalidateResourceBookmarks } from '@/hooks/useResourceBookmarks/useResourceBookmarks';
import { toEventInstance } from '@/pipes/resource/resource.events';
import eventFixture from '@/services/pinakes/fixtures/by-uri.event.json';
import meetupDateFixture from '@/services/pinakes/fixtures/by-uri.meetup-date.json';
import meetupGroupFixture from '@/services/pinakes/fixtures/group.meetup-date.json';
import eventsFixture from '@/services/pinakes/fixtures/search.events.json';
import meetupSearchFixture from '@/services/pinakes/fixtures/search.meetup.json';
import meetupCollapsedFixture from '@/services/pinakes/fixtures/search.meetup-collapsed.json';
import type { TPinakesCard } from '@/services/pinakes/pinakes.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { ResourceInstanceCard } from './ResourceInstanceCard';

// Moderation has its own tests (`useResourceModeration`, `*.moderation.test.tsx`): here every resource is clear.
vi.mock('@/hooks/useResourceModeration/useResourceLinkModeration', () => ({
  useResourceLinkModeration: () => ({ status: 'clear', reveal: () => {} }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({
  useOgMetadata: () => ({ metadata: null, isLoading: false, error: null }),
}));
vi.mock('@/controllers/bookmark/bookmark', () => ({
  BookmarkController: {
    fetchResourceBookmarks: vi.fn(),
    commitCreateResource: vi.fn(),
    commitDeleteResource: vi.fn(),
  },
}));
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({ waitForAuth: async () => true, isAuthenticated: true }),
}));
vi.mock('@/molecules/Toaster/toast');

/** The save picker's bookmark, read with the real hook on the link and spellings the footer is given. */
function BookmarkProbe({ uri, spellings }: { uri: string; spellings?: readonly string[] }) {
  const bookmark = useResourceBookmark(uri, { spellings });
  return (
    <button
      type="button"
      data-testid="resource-bookmark"
      data-bookmarked={String(bookmark.isBookmarked)}
      data-loading={String(bookmark.isLoading)}
      onClick={() => void bookmark.toggle()}
    />
  );
}

// The footer (tags, actions) has its own tests: here, which link it acts on
vi.mock('@/organisms/ResourceActions/ResourceActions', () => ({
  ResourceActions: (props: {
    uri: string;
    spellings?: readonly string[];
    postUri?: string | null;
    collectionsCount?: number | null;
    tagsLabel: string;
    linkUrl?: string | null;
    title?: string | null;
    card?: TPinakesCard | null;
  }) => (
    <div
      data-testid="resource-actions"
      data-uri={props.uri}
      data-spellings={(props.spellings ?? []).join(' ')}
      data-post-uri={props.postUri ?? 'none'}
      data-collections={props.collectionsCount ?? 'none'}
      data-tags-label={props.tagsLabel}
      data-link-url={props.linkUrl ?? 'none'}
      data-title={props.title ?? 'none'}
      data-card={props.card?.id ?? 'none'}
    >
      <BookmarkProbe uri={props.uri} spellings={props.spellings} />
    </div>
  ),
}));

const ROWS: TPinakesCard[] = eventsFixture.items;
const [HOLIDAY, CONCERT] = ROWS;
const FEED_LINK =
  'https://calendar.google.com/calendar/ical/en.german%23holiday%40group.v.calendar.google.com/public/basic.ics';

describe('ResourceInstanceCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invalidateResourceBookmarks();
    useAuthStore.setState({ currentUserPubky: null });
  });

  it('shows a search row as the app’s card of it, with its tag bar and actions on the card’s own link', () => {
    render(<ResourceInstanceCard card={CONCERT} />);

    expect(screen.getByTestId('resource-card-title')).toHaveTextContent('Annett Louisan @ Volkshaus');
    expect(screen.getByTestId('resource-card-title')).toHaveAttribute('href', getResourceRoute(CONCERT.uri));
    const actions = screen.getByTestId('resource-actions');
    expect(actions).toHaveAttribute('data-uri', CONCERT.uri);
    expect(actions).toHaveAttribute('data-post-uri', CONCERT.uri);
    expect(actions).toHaveAttribute('data-link-url', CONCERT.uri);
    expect(actions).toHaveAttribute('data-title', 'Annett Louisan @ Volkshaus');
    expect(actions).toHaveAttribute('data-collections', '1');
    expect(actions).toHaveAttribute('data-tags-label', 'Tags on this concert');
  });

  it('closes a Meetup date with a page of its own on that page, the feed’s links left to the calendar', () => {
    // The footer leaves the feed's link out of this date's tags (ResourceActions' scope tests)
    const [nov25]: TPinakesCard[] = meetupCollapsedFixture.items;
    render(<ResourceInstanceCard card={toEventInstance({ ...nov25, collections: 3 }, null)} />);

    const actions = screen.getByTestId('resource-actions');
    expect(actions).toHaveAttribute('data-uri', nov25.uri);
    // How many collections hold the calendar
    expect(actions).toHaveAttribute('data-collections', '0');
    // The calendar's link is a resource of its own: never a spelling of one of its dates
    expect(actions).toHaveAttribute('data-spellings', '');
    // Post about this, Copy link and the source link share the date, not the whole calendar
    expect(actions).toHaveAttribute('data-post-uri', nov25.uri);
    expect(actions).toHaveAttribute('data-link-url', nov25.uri);
    expect(screen.getByTestId('resource-card-source')).toHaveAttribute('href', nov25.uri);
    expect(actions).toHaveAttribute('data-card', nov25.id);
  });

  it('opens a date that is a place on its calendar’s page there, and acts on the page', () => {
    const page = 'https://club.example/programm';
    const [nov25]: TPinakesCard[] = meetupCollapsedFixture.items;
    const occurrence = { ...nov25.occurrence!, feed_uri: page };
    render(
      <ResourceInstanceCard
        card={toEventInstance({ ...nov25, uri: `${page}#nov-25`, refs: [page], collections: 3, occurrence }, null)}
      />,
    );

    expect(screen.getByTestId('resource-card-source')).toHaveAttribute('href', `${page}#nov-25`);
    const actions = screen.getByTestId('resource-actions');
    expect(actions).toHaveAttribute('data-post-uri', `${page}#nov-25`);
    // What is saved of it is the page's link, which is the calendar's
    expect(actions).toHaveAttribute('data-uri', page);
    expect(actions).toHaveAttribute('data-collections', '3');
  });

  it('keeps a saved calendar apart from its date: the date reads unsaved, and saving it leaves the calendar', async () => {
    const [nov25]: TPinakesCard[] = meetupCollapsedFixture.items;
    const calendar = nov25.occurrence!.feed_uri;
    vi.mocked(BookmarkController.fetchResourceBookmarks).mockResolvedValue([calendar]);
    vi.mocked(BookmarkController.commitCreateResource).mockResolvedValue(true);
    vi.mocked(BookmarkController.commitDeleteResource).mockResolvedValue(true);
    useAuthStore.setState({ currentUserPubky: 'viewer' });
    render(<ResourceInstanceCard card={toEventInstance(nov25, null)} />);

    const bookmark = screen.getByTestId('resource-bookmark');
    await waitFor(() => expect(bookmark).toHaveAttribute('data-loading', 'false'));
    expect(bookmark).toHaveAttribute('data-bookmarked', 'false');

    await act(async () => bookmark.click());
    expect(BookmarkController.commitCreateResource).toHaveBeenCalledWith({ uri: nov25.uri, userId: 'viewer' });
    expect(BookmarkController.commitDeleteResource).not.toHaveBeenCalled();
  });

  it.each([
    // One row per group: the page is the group's member, with no links people wrote for it
    ['grouped', meetupGroupFixture.members as TPinakesCard[], meetupCollapsedFixture.items as TPinakesCard[]],
    ['ungrouped', meetupSearchFixture.items as TPinakesCard[], meetupSearchFixture.items as TPinakesCard[]],
  ])(
    'reads a date saved by its number link as saved, and removes that bookmark alone, not the calendar’s (%s search)',
    async (_mode, cards, rows) => {
      const numberLink = 'https://www.meetup.com/bitcoin-meetup-switzerland/events/316908442/';
      const calendar = rows[0].occurrence!.feed_uri;
      const page = cards.find((card) => card.id === meetupDateFixture.id)!;
      const details = { ...meetupDateFixture, aliases: [calendar, ...meetupDateFixture.aliases] };
      vi.mocked(BookmarkController.fetchResourceBookmarks).mockResolvedValue([calendar, numberLink]);
      vi.mocked(BookmarkController.commitDeleteResource).mockResolvedValue(true);
      useAuthStore.setState({ currentUserPubky: 'viewer' });
      render(<ResourceInstanceCard card={toEventInstance(page, details, rows)} />);

      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-uri', meetupDateFixture.uri);
      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-spellings', numberLink);
      const bookmark = screen.getByTestId('resource-bookmark');
      await waitFor(() => expect(bookmark).toHaveAttribute('data-loading', 'false'));
      expect(bookmark).toHaveAttribute('data-bookmarked', 'true');

      await act(async () => bookmark.click());
      expect(vi.mocked(BookmarkController.commitDeleteResource).mock.calls).toEqual([
        [{ uri: numberLink, userId: 'viewer' }],
      ]);
      expect(BookmarkController.commitCreateResource).not.toHaveBeenCalled();
    },
  );

  it('hands the footer the row’s card, so its other links’ tags show as on a feed’s card', () => {
    render(<ResourceInstanceCard card={CONCERT} />);

    expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-card', CONCERT.id);
  });

  it('shows a calendar occurrence as itself (its own name and times), its tags and actions those of the calendar people tagged', () => {
    render(<ResourceInstanceCard card={toEventInstance(HOLIDAY, null)} />);

    expect(screen.getByTestId('resource-card-title')).toHaveTextContent('National Day of Mourning');
    // Its own start and end, in UTC and saying so: an occurrence names no time zone, and nothing
    // says it lasts all day
    expect(screen.getByTestId('resource-card-dates').textContent).toMatch(/15, 2026.*UTC.*16, 2026.*UTC/);
    const actions = screen.getByTestId('resource-actions');
    // The card's link, and the spelling people wrote for it read along
    expect(actions).toHaveAttribute('data-uri', HOLIDAY.uri);
    expect(actions).toHaveAttribute('data-spellings', FEED_LINK);
    expect(actions).toHaveAttribute('data-post-uri', FEED_LINK);
    expect(actions).toHaveAttribute('data-link-url', FEED_LINK);
  });

  it('shows the details read for an event: its time in its own zone, its venue and its map', () => {
    const instance = toEventInstance({ ...CONCERT, id: eventFixture.id }, { ...eventFixture, uri: CONCERT.uri });
    render(<ResourceInstanceCard card={{ ...instance, start: '2026-11-16T19:00:00Z', end: null }} />);

    expect(screen.getByTestId('resource-card-dates').textContent).toMatch(/2026.*CST/);
    expect(screen.getByTestId('resource-card-venue')).toHaveTextContent('Hilton Austin');
    expect(screen.getByRole('group', { name: 'Map of Hilton Austin' })).toBeInTheDocument();
  });
});
