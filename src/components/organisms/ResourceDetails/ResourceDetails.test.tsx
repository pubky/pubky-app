import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { useOgMetadata } from '@/hooks/useOgMetadata/useOgMetadata';
import { usePinakesGroup } from '@/hooks/usePinakesGroup/usePinakesGroup';
import type { UsePinakesQueryResult } from '@/hooks/usePinakesQuery/usePinakesQuery.types';
import { usePinakesRelated } from '@/hooks/usePinakesRelated/usePinakesRelated';
import { getResourceImageUrl } from '@/libs/image/resourceImage';
import bookFixture from '@/services/pinakes/fixtures/by-uri.book.json';
import instagramBlockedFixture from '@/services/pinakes/fixtures/by-uri.instagram-blocked.json';
import mbGroupEnrichedFixture from '@/services/pinakes/fixtures/by-uri.mb-group.enriched.json';
import mbRecordingEnrichedFixture from '@/services/pinakes/fixtures/by-uri.mb-recording.enriched.json';
import meetupDateFixture from '@/services/pinakes/fixtures/by-uri.meetup-date.json';
import missingFixture from '@/services/pinakes/fixtures/by-uri.missing.json';
import placeFixture from '@/services/pinakes/fixtures/by-uri.place.json';
import podcastFixture from '@/services/pinakes/fixtures/by-uri.podcast.json';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import groupFixture from '@/services/pinakes/fixtures/group.video.json';
import relatedFixture from '@/services/pinakes/fixtures/search.related.json';
import type { TPinakesCard, TPinakesGroupDetail, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { defaultMediaPreferences } from '@/stores/settings/settings.types';
import { expectNoThirdPartyLoads } from '@/test-utils/third-party';
import { ResourceDetails } from './ResourceDetails';

beforeEach(() => useSettingsStore.setState({ media: defaultMediaPreferences }));

const mocks = vi.hoisted(() => ({
  configured: true,
  replyCount: 2 as number | undefined,
  otherLinks: null as { uri: string; name: string }[] | null,
  // Whether the other links' tags (`useOtherLinkTags`) are still read
  otherLoading: false,
  // A series date's feed (`useEventFeed`), and the card it was asked for
  feed: null as null | { id: string; uri: string },
  feedAsked: [] as unknown[],
}));

// Moderation has its own tests (`useResourceModeration`, `*.moderation.test.tsx`): here every resource is clear,
// unless a test says it is moderated; the link it was asked for is kept.
const moderation = vi.hoisted(() => ({
  status: 'clear' as 'clear' | 'blurred',
  asked: [] as (string | null)[],
  reveal: vi.fn(),
}));
// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('@/hooks/useResourceModeration/useResourceLinkModeration', () => ({
  useResourceLinkModeration: (uri: string | null) => {
    moderation.asked.push(uri);
    return { status: moderation.status, reveal: moderation.reveal };
  },
}));
vi.mock('@/hooks/useEventFeed/useEventFeed', () => ({
  useEventFeed: (card: unknown) => {
    mocks.feedAsked.push(card);
    return {
      feed: card ? mocks.feed : null,
      isLoading: false,
      isReading: Boolean(card && mocks.feed),
      calendarLinks: card && mocks.feed ? ['calendar'] : [],
    };
  },
}));

// The second tag group's links are read once by the page; here only which links matters.
vi.mock('@/hooks/useOtherLinkTags/useOtherLinkTags', () => ({
  useOtherLinkTags: (links: { uri: string; name: string }[]) => {
    mocks.otherLinks = links;
    return { reads: [], isLoading: mocks.otherLoading };
  },
}));

// X's embed (react-tweet) loads nothing here: `tweet.state` is what X answers.
const tweet = vi.hoisted(() => ({ state: { data: null as unknown, error: null as unknown, isLoading: false } }));
vi.mock('react-tweet', () => ({
  useTweet: () => tweet.state,
  EmbeddedTweet: () => <div data-testid="twitter-tweet" />,
  TweetSkeleton: () => <div data-testid="twitter-tweet-skeleton" />,
  TweetNotFound: () => <div data-testid="twitter-tweet-not-found" />,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/config/pinakes', () => ({ isPinakesConfigured: () => mocks.configured, PINAKES_RELATED_LIMIT: 5 }));
vi.mock('@/hooks/usePinakesGroup/usePinakesGroup', () => ({ usePinakesGroup: vi.fn() }));
vi.mock('@/hooks/usePinakesRelated/usePinakesRelated', () => ({ usePinakesRelated: vi.fn() }));
// A link Pinakes has no card for shows its own preview: here it has none (the link is its title).
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({
  useOgMetadata: vi.fn(() => ({ metadata: null, isLoading: false, error: null })),
}));
// The action row and tag bar have their own tests; here only what they are given matters.
vi.mock('@/organisms/ResourceActions/ResourceActions', () => ({
  ResourceActions: ({
    uri,
    spellings,
    spellingsByUri,
    postUri,
    collectionsCount,
    tagsLabel,
    linkUrl,
    title,
    extraMenuContent,
    otherTagList,
    labels,
    isOtherTagListLoading,
    eventFeed,
    eventCalendarLinks,
    isEventFeedReading,
    isEventDate,
    playOn,
    size,
    replyCount,
    onReply,
    onPost,
  }: {
    uri: string;
    spellings?: readonly string[];
    spellingsByUri?: boolean;
    postUri?: string | null;
    collectionsCount?: number | null;
    tagsLabel: string;
    linkUrl?: string | null;
    title?: string | null;
    extraMenuContent?: unknown;
    otherTagList?: readonly { label: string }[];
    labels?: readonly string[] | null;
    isOtherTagListLoading?: boolean;
    eventFeed?: { uri: string } | null;
    eventCalendarLinks?: readonly string[];
    isEventFeedReading?: boolean;
    isEventDate?: boolean;
    playOn?: React.ReactNode;
    size?: string;
    replyCount?: number;
    onReply?: (uri: string) => void;
    onPost?: (uri: string) => void;
  }) => (
    <div
      data-testid="resource-actions"
      data-reply-count={replyCount ?? 'none'}
      data-uri={uri}
      data-spellings={(spellings ?? []).join(' ')}
      data-spellings-by-uri={String(Boolean(spellingsByUri))}
      data-post-uri={postUri === undefined ? 'default' : (postUri ?? 'none')}
      data-collections={collectionsCount ?? 'none'}
      data-tags-label={tagsLabel}
      data-link-url={linkUrl === undefined ? 'default' : (linkUrl ?? 'none')}
      data-title={title ?? 'none'}
      data-extra-menu={extraMenuContent ? 'yes' : 'no'}
      data-size={size}
      data-event-date={String(isEventDate)}
      data-event-feed={eventFeed === undefined ? 'none' : (eventFeed?.uri ?? 'null')}
      data-calendar-links={eventCalendarLinks?.join(' ')}
      data-feed-reading={String(isEventFeedReading)}
      data-labels={labels?.join(',') ?? 'none'}
      data-other-tags-loading={String(Boolean(isOtherTagListLoading))}
    >
      {playOn}
      <div data-testid="resource-other-tag-list" data-labels={otherTagList?.map((tag) => tag.label).join(',')} />
      <button type="button" data-testid="reply-button-stub" onClick={() => onReply?.(uri)}>
        Reply
      </button>
      <button type="button" data-testid="post-button-stub" onClick={() => postUri && onPost?.(postUri)}>
        Post about this
      </button>
    </div>
  ),
}));
// A pubky.app file's card has its own tests (`ResourceItem.pubkyApp`); here only what it is given matters.
const fileRead = vi.hoisted(() => ({ value: { file: null as { name: string } | null, isLoading: false } }));
vi.mock('@/hooks/usePubkyAppFile/usePubkyAppFile', () => ({ usePubkyAppFile: () => fileRead.value }));
vi.mock('@/molecules/ResourceCard/ResourceFileCard', () => ({
  ResourceFileCard: ({
    uri,
    ownerId,
    file,
    size,
    actions,
  }: {
    uri: string;
    ownerId: string;
    file: { name: string } | null;
    size?: string;
    actions?: React.ReactNode;
  }) => (
    <div
      data-testid="resource-file-card-stub"
      data-uri={uri}
      data-owner={ownerId}
      data-name={file?.name ?? 'none'}
      data-size={size}
    >
      {actions}
    </div>
  ),
}));
// The page's Reply dialog: only which link it answers and whether it keeps its draft matter.
vi.mock('@/organisms/DialogReply/DialogReply', () => ({
  DialogReply: ({
    resourceUri,
    onOpenChangeAction,
  }: {
    resourceUri: string;
    onOpenChangeAction: (o: boolean) => void;
  }) => (
    <div data-testid="reply-dialog-stub" data-uri={resourceUri}>
      <textarea aria-label="Reply" data-testid="reply-dialog-text" />
      <button type="button" onClick={() => onOpenChangeAction(false)}>
        Close reply
      </button>
    </div>
  ),
}));
// The page's Post about this composer: only its text and whether it keeps its draft matter.
vi.mock('@/organisms/DialogNewPost/DialogNewPost', () => ({
  DialogNewPost: ({ initialContent }: { initialContent?: string }) => (
    <div data-testid="new-post-dialog-stub" data-content={initialContent}>
      <textarea aria-label="New post" data-testid="new-post-dialog-text" />
    </div>
  ),
}));
// The thread's quick reply is a plain field here: only whether it keeps its draft matters.
vi.mock('./ResourceReplies', () => ({
  ResourceReplies: ({ uri, replies }: { uri: string; replies: { uri: string | null } }) => (
    <div data-testid="resource-replies-stub" data-uri={uri} data-replies-uri={replies.uri}>
      <textarea aria-label="Quick reply" data-testid="quick-reply-stub" />
    </div>
  ),
}));

// Nearby reads the places around a place (its own test covers it): here, that the page asks for it
vi.mock('./ResourceNearby', () => ({
  ResourceNearby: ({ card }: { card: { id: string } }) => <div data-testid="resource-nearby-stub" data-id={card.id} />,
}));

const VIDEO: TPinakesResourceDetail = videoFixture;
/** The same video without its tracks on Spotify, Deezer and TIDAL. */
const ORDINARY_VIDEO: TPinakesResourceDetail = {
  ...VIDEO,
  also_on: VIDEO.also_on.filter((entry) => !['Spotify', 'Deezer', 'TIDAL'].includes(entry.site ?? '')),
};
const GROUP: TPinakesGroupDetail = groupFixture;
const RELATED: TPinakesCard[] = relatedFixture.items;
const NOT_KNOWN = 'https://example.com/pinakes-does-not-know-this-link-1104';
const X_URL = 'https://x.com/aliceexample/status/2119000000000000000';
/** An X post the card cannot tell as a post (Pinakes types it a video): its embed comes from Show on. */
const xVideoPost = (card: TPinakesResourceDetail): TPinakesResourceDetail => ({
  ...card,
  type: 'VideoObject',
  type_path: ['Thing', 'CreativeWork', 'MediaObject', 'VideoObject'],
});

const X_POST: TPinakesResourceDetail = {
  ...VIDEO,
  uri: X_URL,
  refs: [X_URL],
  aliases: [],
  name: 'a short example post',
  description: 'a short example post pic.twitter.com/Example',
  site: 'x.com',
  type: 'SocialMediaPosting',
  type_path: ['Thing', 'CreativeWork', 'Article', 'SocialMediaPosting'],
  image: null,
  facts: { author: 'aliceexample', author_name: 'Alice Example', published: '2026-11-09' },
  group: null,
  also_on: [],
};
const X_POST_WITH_ALSO_ON: TPinakesResourceDetail = {
  ...X_POST,
  also_on: [{ ...VIDEO.also_on[0], uri: 'https://bsky.app/profile/someone/post/3abc', site: 'Bluesky' }],
};

const settled = <T,>(data: T) => ({ data, isLoading: false, isError: false });
const otherLinks = (): { uri: string; name: string }[] => mocks.otherLinks ?? [];
const LOADING = { data: undefined, isLoading: true, isError: false };
const FAILED = { data: null, isLoading: false, isError: true };

let read: UsePinakesQueryResult<TPinakesResourceDetail>;
const onRetry = vi.fn();
/** The page's read of the thread (`ResourcePage` reads it and hands it down); its own test covers it. */
const pageReplies = () => ({
  uri: 'page-thread',
  replyIds: [],
  totalCount: 2,
  replyCount: mocks.replyCount,
  hasMore: false,
  showAll: false,
  isExpandingAll: false,
  expandAll: vi.fn(),
  addReply: vi.fn(),
});
const renderDetails = (uri: string | null) =>
  render(<ResourceDetails uri={uri} read={read} onRetry={onRetry} replies={pageReplies()} />);

// The app's server read of an X post (`useXPost`): none unless a test gives one.
const xPostRead = vi.hoisted(() => ({
  prefetched: [] as string[],
  post: null as import('@/pipes/x-post/x-post').TXPost | null,
  pending: false,
  ids: [] as (string | null)[],
}));
vi.mock('@/hooks/useXPost/useXPost', () => ({
  prefetchXPost: (link: string) => xPostRead.prefetched.push(link),
  useXPost: (id: string | null) => {
    xPostRead.ids.push(id);
    return id ? { post: xPostRead.post, pending: xPostRead.pending } : { post: null, pending: false };
  },
}));
beforeEach(() => {
  xPostRead.post = null;
  xPostRead.pending = false;
  xPostRead.ids = [];
});

describe('ResourceDetails', () => {
  const mockGroup = vi.mocked(usePinakesGroup);
  const mockRelated = vi.mocked(usePinakesRelated);

  beforeEach(() => {
    mocks.otherLinks = null;
    mocks.otherLoading = false;
    mocks.feed = null;
    mocks.feedAsked = [];
    vi.clearAllMocks();
    mocks.configured = true;
    mocks.replyCount = 2;
    read = settled(VIDEO);
    mockGroup.mockReturnValue(settled(GROUP));
    mockRelated.mockReturnValue(settled(RELATED));
    tweet.state = { data: { id_str: '2119000000000000000' }, error: null, isLoading: false };
  });

  describe('when the link is known', () => {
    it('hands the footer a series date’s feed, for its tags on this date or all dates', () => {
      const date: TPinakesResourceDetail = meetupDateFixture;
      const feed = { id: '51ee469240e25fe6a378dc8d317e3f89', uri: 'https://www.meetup.com/x/events/ical/' };
      mocks.feed = feed;
      read = settled(date);
      renderDetails(date.aliases[0]);

      expect(mocks.feedAsked).toContain(date);
      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-event-feed', feed.uri);
      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-calendar-links', 'calendar');
      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-feed-reading', 'true');
      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-event-date', 'true');
    });

    it('opens a catalogue card nobody shared like any card, its labels handed to the footer as suggested tags', () => {
      // by-uri's answer for a catalogue card's link: no refs, no group, no Also on, its catalogue's labels
      const catalogueCard: TPinakesResourceDetail = {
        ...VIDEO,
        uri: 'https://en.wikipedia.org/wiki/Douglas_Adams',
        refs: [],
        also_on: [],
        group: null,
        collections: 0,
        labels: ['science-fiction', 'humourist'],
      };
      read = settled(catalogueCard);
      renderDetails(catalogueCard.uri);

      const actions = within(screen.getByTestId('resource-card')).getByTestId('resource-actions');
      expect(actions).toHaveAttribute('data-uri', catalogueCard.uri);
      expect(actions).toHaveAttribute('data-post-uri', catalogueCard.uri);
      expect(actions).toHaveAttribute('data-collections', '0');
      expect(actions).toHaveAttribute('data-labels', 'science-fiction,humourist');
      expect(actions).toHaveAttribute('data-other-tags-loading', 'false');
    });

    it('tells the footer while the group’s links, then their tags, are still read', () => {
      expect(VIDEO.group).not.toBeNull();
      mockGroup.mockReturnValue(LOADING);
      const { unmount } = renderDetails(VIDEO.uri);
      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-other-tags-loading', 'true');
      unmount();

      // The group read: its links' tags are read next
      mockGroup.mockReturnValue(settled(GROUP));
      mocks.otherLoading = true;
      const second = renderDetails(VIDEO.uri);
      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-other-tags-loading', 'true');
      second.unmount();

      mocks.otherLoading = false;
      renderDetails(VIDEO.uri);
      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-other-tags-loading', 'false');
    });

    it('looks for no feed for a card that is no event', () => {
      mocks.feed = { id: 'f', uri: 'https://example.com/feed.ics' };
      renderDetails(VIDEO.uri);

      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-event-feed', 'null');
      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-event-date', 'false');
    });

    it('reads the card for the page’s link and shows it large, under the page’s heading, opened by its header alone', () => {
      read = settled(placeFixture);
      renderDetails(placeFixture.uri);

      expect(screen.getByTestId('resource-card')).toHaveAttribute('data-size', 'large');
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(placeFixture.name!);
      // One way to open the source: "Open in <site>", no second link on the title.
      expect(screen.getByTestId('resource-card-title')).not.toHaveAttribute('href');
      expect(screen.getByTestId('resource-card-source')).toHaveAttribute('href', placeFixture.uri);
      expect(screen.getByTestId('resource-card-source').textContent).toBe('OpenStreetMap');
      expect(screen.getByTestId('resource-card-source')).toHaveAccessibleName('Open in OpenStreetMap');
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('External resource');
      // The lists are the page's sidebar cards (`ResourceSidebar`), not part of the body.
      expect(screen.queryByTestId('resource-also-on-list')).not.toBeInTheDocument();
      expect(mockRelated).not.toHaveBeenCalled();
    });

    it('puts the thread of the posts replying to the acted-on link under the card, as a post page does', () => {
      renderDetails(VIDEO.uri);

      const thread = screen.getByTestId('resource-replies-stub');
      expect(thread).toHaveAttribute('data-uri', VIDEO.uri);
      expect(thread).toHaveAttribute('data-replies-uri', 'page-thread');
      // After the card, not inside it.
      expect(within(screen.getByTestId('resource-details')).queryByTestId('resource-replies-stub')).toBeNull();
      // The Reply button counts what the thread counts.
      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-reply-count', '2');
    });

    it('gives the Reply button no number when Nexus does not count the replies', () => {
      mocks.replyCount = undefined;
      renderDetails(VIDEO.uri);

      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-reply-count', 'none');
    });

    it('closes the large card with its action row and tags, on the card’s link', () => {
      read = settled({ ...VIDEO, collections: 8 });
      renderDetails(VIDEO.uri);

      const actions = within(screen.getByTestId('resource-card')).getByTestId('resource-actions');
      expect(VIDEO.refs).toContain(VIDEO.uri);
      expect(actions).toHaveAttribute('data-uri', VIDEO.uri);
      expect(actions).toHaveAttribute('data-post-uri', VIDEO.uri);
      expect(actions).toHaveAttribute('data-collections', '8');
      expect(actions).toHaveAttribute('data-tags-label', 'Tags on this video');
      expect(actions).toHaveAttribute('data-size', 'large');
      // The full lists are the page's sidebar cards: the large card's ⋯ has no Also on section.
      expect(actions).toHaveAttribute('data-extra-menu', 'no');
    });

    it('gives the ⋯ menu the acted-on web link and the title to copy', () => {
      read = settled({ ...missingFixture, name: 'Africa' });
      renderDetails(missingFixture.uri);

      const actions = screen.getByTestId('resource-actions');
      expect(actions).toHaveAttribute('data-link-url', 'https://music.apple.com/gb/song/1440717826');
      expect(actions).toHaveAttribute('data-title', 'Africa');
    });

    it('has no title to copy for a card without a name', () => {
      read = settled(missingFixture);
      renderDetails(missingFixture.uri);

      expect(missingFixture.name).toBeNull();
      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-title', 'none');
    });

    it('has no web link to copy for a resource known by another scheme only', () => {
      read = settled({ ...bookFixture, open_in: [] });
      renderDetails(bookFixture.uri);

      const actions = screen.getByTestId('resource-actions');
      // Written to the ISBN's page as Pinakes publishes it.
      expect(actions).toHaveAttribute('data-uri', 'https://openlibrary.org/isbn/9780140328721');
      expect(actions).toHaveAttribute('data-link-url', 'none');
      expect(actions).toHaveAttribute('data-title', 'Fantastic Mr. Fox');
    });

    it('acts on the canonical link, reading the links people wrote along when it is not one of them', () => {
      read = settled(missingFixture);
      renderDetails(missingFixture.uri);

      // Nexus has the tags on the `gb` link people wrote: read along and shown as the card's.
      expect(missingFixture.refs).not.toContain(missingFixture.uri);
      const actions = screen.getByTestId('resource-actions');
      expect(actions).toHaveAttribute('data-uri', missingFixture.uri);
      expect(actions).toHaveAttribute('data-spellings', 'https://music.apple.com/gb/song/1440717826');
      // The page reads them on a Nexus without `by_ids` too.
      expect(actions).toHaveAttribute('data-spellings-by-uri', 'true');
      // "Post about this" gives the link people wrote, as a post's card does.
      expect(actions).toHaveAttribute('data-post-uri', 'https://music.apple.com/gb/song/1440717826');
    });

    it('acts on the page’s link on any spelling’s page, the canonical link and the others read along', () => {
      const alias = 'https://youtu.be/dQw4w9WgXcQ';
      read = settled({ ...VIDEO, refs: [VIDEO.uri, alias], aliases: ['https://m.youtube.com/watch?v=dQw4w9WgXcQ'] });
      renderDetails(alias);

      const actions = screen.getByTestId('resource-actions');
      expect(actions).toHaveAttribute('data-uri', alias);
      expect(actions).toHaveAttribute('data-spellings', `${VIDEO.uri} https://m.youtube.com/watch?v=dQw4w9WgXcQ`);
    });

    it('posts about the first web link of a resource whose own link is not one', () => {
      read = settled(bookFixture);
      renderDetails(bookFixture.uri);

      const actions = screen.getByTestId('resource-actions');
      expect(actions).toHaveAttribute('data-uri', 'https://openlibrary.org/isbn/9780140328721');
      expect(actions).toHaveAttribute('data-post-uri', bookFixture.also_on[0].uri);
    });

    it('has no link to post about for a resource without any web link', () => {
      read = settled({ ...bookFixture, also_on: [] });
      renderDetails(bookFixture.uri);

      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-post-uri', 'none');
    });

    it('shows an enriched card’s whole text and image with their sources', () => {
      read = settled(mbGroupEnrichedFixture);
      renderDetails(mbGroupEnrichedFixture.uri);

      const card = screen.getByTestId('resource-card');
      expect(within(card).getByTestId('resource-card-description')).toHaveTextContent(
        mbGroupEnrichedFixture.description!.slice(0, 40),
      );
      expect(within(within(card).getByTestId('resource-card-image')).getByRole('img')).toHaveAttribute(
        'src',
        getResourceImageUrl(mbGroupEnrichedFixture.uri, mbGroupEnrichedFixture.image),
      );
      const sources = within(card).getByRole('region', { name: 'Sources' });
      const lines = within(sources)
        .getAllByRole('listitem')
        .map((line) => line.textContent);
      expect(lines).toHaveLength(2);
      expect(lines[0]).toMatch(/^Text: Wikipedia/);
      expect(lines[1]).toMatch(/^Image: /);
    });

    it('shows a song’s generic link as its card first; a service picked in the header switch plays in place of its image and text, with its details, sources and footer', () => {
      read = settled(mbRecordingEnrichedFixture);
      renderDetails(mbRecordingEnrichedFixture.uri);

      const card = screen.getByTestId('resource-card');
      expect(document.querySelector('iframe')).toBeNull();
      expect(within(card).getByTestId('resource-card-title')).toBeInTheDocument();
      expect(within(card).queryByRole('button', { name: /^Play on/ })).not.toBeInTheDocument();
      const header = within(card).getByTestId('resource-card-source').parentElement!;
      const switchButton = within(header).getByRole('button', { name: 'Card: choose another service' });
      fireEvent.pointerDown(switchButton, { button: 0, ctrlKey: false });
      fireEvent.click(screen.getByRole('menuitem', { name: 'Spotify' }));

      const player = within(card).getByTestId('resource-player-frame');
      expect(player).toHaveAttribute('src', 'https://open.spotify.com/embed/track/2OBofMJx94NryV2SK8p8Zf');
      expect(within(card).queryByRole('button', { name: /^Play on/ })).not.toBeInTheDocument();
      // No second card beside the player: no image, title link or description.
      expect(within(card).queryByTestId('resource-card-image')).not.toBeInTheDocument();
      expect(within(card).queryByTestId('resource-card-title')).not.toBeInTheDocument();
      expect(within(card).queryByTestId('resource-card-description')).not.toBeInTheDocument();
      // The page keeps its heading for screen readers, and everything outside the body.
      expect(within(card).getByRole('heading', { level: 2, name: mbRecordingEnrichedFixture.name })).toHaveClass(
        'sr-only',
      );
      expect(within(card).getByRole('region', { name: 'Sources' })).toBeInTheDocument();
      expect(within(card).getByRole('region', { name: 'Details' })).toBeInTheDocument();
      expect(within(card).getByTestId('resource-actions')).toBeInTheDocument();
    });

    it('draws a video’s player in place of its image and text, its other services in the switch in the header', () => {
      read = settled(ORDINARY_VIDEO);
      renderDetails(VIDEO.uri);

      const card = screen.getByTestId('resource-card');
      expect(within(card).getByTestId('player-facade')).toHaveAccessibleName(`Play ${VIDEO.name} on YouTube`);
      expect(document.querySelector('iframe')).toBeNull();
      expect(within(card).queryByTestId('resource-card-title')).not.toBeInTheDocument();
      expect(within(card).queryByRole('button', { name: /^Play on/ })).not.toBeInTheDocument();
      expect(within(card).getByRole('heading', { level: 2, name: VIDEO.name! })).toHaveClass('sr-only');
      // The switch sits in the card's header, beside "Open in YouTube".
      const header = within(card).getByTestId('resource-card-source').parentElement!;
      expect(within(header).getByRole('button', { name: 'YouTube: choose another service' })).toBeInTheDocument();
    });

    it('offers no Play for a YouTube link typed as a song once YouTube is removed from Music, kept in Video', () => {
      useSettingsStore.setState({
        media: { ...defaultMediaPreferences, players: { music: { order: [], hidden: ['youtube'] } } },
      });
      read = settled({
        ...VIDEO,
        type: 'MusicRecording',
        type_path: ['Thing', 'CreativeWork', 'MusicRecording'],
        also_on: [],
      });
      renderDetails(VIDEO.uri);

      const card = screen.getByTestId('resource-card');
      expect(within(card).queryByTestId('player-facade')).not.toBeInTheDocument();
      expect(within(card).queryByRole('button', { name: /^Play / })).not.toBeInTheDocument();
      expect(document.querySelector('iframe')).toBeNull();
    });

    it('shows a song as its card, with the switch in its header, with Card (no player) first in Players', () => {
      useSettingsStore.setState({ media: { ...defaultMediaPreferences, playerOrder: ['card'] } });
      read = settled(mbRecordingEnrichedFixture);
      renderDetails(mbRecordingEnrichedFixture.uri);

      const card = screen.getByTestId('resource-card');
      expect(document.querySelector('iframe')).toBeNull();
      expect(within(card).getByRole('heading', { level: 2, name: mbRecordingEnrichedFixture.name })).not.toHaveClass(
        'sr-only',
      );
      expect(within(card).getByRole('button', { name: 'Card: choose another service' })).toBeInTheDocument();
      expect(within(card).queryByRole('button', { name: /^Play on/ })).not.toBeInTheDocument();
    });

    describe('a podcast show with its latest episodes', () => {
      const episodes = [1, 2].map((n) => ({
        uri: `https://example.org/episode/${n}`,
        name: `Episode ${n}`,
        guid: `guid-${n}`,
        stream: { url: `https://example.org/ep${n}.mp3`, type: 'audio/mpeg', preview: false },
      }));
      const pick = (card: HTMLElement, from: string, name: string) => {
        fireEvent.pointerDown(within(card).getByRole('button', { name: `${from}: choose another service` }), {
          button: 0,
          ctrlKey: false,
        });
        fireEvent.click(screen.getByRole('menuitem', { name }));
      };

      it('shows them in its card; a service’s player picked in the switch replaces them, Card brings them back', () => {
        read = settled({ ...podcastFixture, episodes });
        renderDetails(podcastFixture.uri);

        const card = screen.getByTestId('resource-card');
        expect(document.querySelector('iframe')).toBeNull();
        expect(within(card).getAllByTestId('resource-card-episode-audio')).toHaveLength(2);
        pick(card, 'Card', 'Apple Podcasts');

        expect(within(card).getByTestId('resource-player-frame')).toHaveAttribute(
          'src',
          'https://embed.podcasts.apple.com/us/podcast/173001861',
        );
        expect(within(card).queryByTestId('resource-card-episodes')).not.toBeInTheDocument();

        fireEvent.pointerDown(within(card).getByRole('button', { name: 'Apple Podcasts: choose another service' }), {
          button: 0,
          ctrlKey: false,
        });
        fireEvent.click(screen.getByTestId('play-on-card'));
        expect(document.querySelector('iframe')).toBeNull();
        expect(within(card).getAllByTestId('resource-card-episode-audio')).toHaveLength(2);
      });

      it('loads a service picked in the switch at once, Card brings them back', () => {
        read = settled({ ...podcastFixture, episodes });
        renderDetails(podcastFixture.uri);

        const card = screen.getByTestId('resource-card');
        expect(document.querySelector('iframe')).toBeNull();
        expect(within(card).getAllByTestId('resource-card-episode-audio')).toHaveLength(2);
        expectNoThirdPartyLoads();
        // The pick is the press: the player loads in place of the episodes, started, with no dialog.
        pick(card, 'Card', 'Apple Podcasts');

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(within(card).getByTestId('resource-player-frame').getAttribute('src')).toMatch(
          /^https:\/\/embed\.podcasts\.apple\.com\/us\/podcast\/173001861/,
        );
        expect(within(card).queryByTestId('resource-card-episodes')).not.toBeInTheDocument();

        pick(card, 'Apple Podcasts', 'Show the link card instead of a player');
        expect(document.querySelector('iframe')).toBeNull();
        expect(within(card).getAllByTestId('resource-card-episode-audio')).toHaveLength(2);
      });
    });

    it('plays a song on the service of the link the page was opened with', () => {
      read = settled(mbRecordingEnrichedFixture);
      renderDetails('https://tidal.com/track/534050211');

      fireEvent.click(screen.getByRole('button', { name: `Play ${mbRecordingEnrichedFixture.name} on TIDAL` }));
      expect(screen.getByTestId('resource-player-frame')).toHaveAttribute(
        'src',
        expect.stringContaining('https://embed.tidal.com/tracks/534050211?hideOverlays=true'),
      );
    });

    it('draws the page’s player in the large card’s body, loading nothing, and loads it there on a press', () => {
      read = settled(mbRecordingEnrichedFixture);
      renderDetails('https://tidal.com/track/534050211');

      const card = screen.getByTestId('resource-card');
      // The page keeps the title as its heading; the body is the player's drawing, one button.
      expect(
        within(card).getByRole('heading', { level: 2, name: mbRecordingEnrichedFixture.name }),
      ).toBeInTheDocument();
      const facade = within(card).getByTestId('player-facade');
      expect(facade).toHaveAccessibleName(`Play ${mbRecordingEnrichedFixture.name} on TIDAL`);
      expect(document.querySelector('iframe')).toBeNull();
      expectNoThirdPartyLoads();
      fireEvent.click(facade);

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(document.querySelectorAll('iframe')).toHaveLength(1);
      expect(within(card).getByTestId('resource-player-frame')).toHaveAttribute(
        'src',
        expect.stringMatching(/^https:\/\/embed\.tidal\.com\/tracks\/534050211\?/),
      );
    });

    it('names OpenStreetMap once under Sources on a place’s page, not on its card', () => {
      read = settled(placeFixture);
      renderDetails(placeFixture.uri);

      const card = within(screen.getByTestId('resource-card'));
      expect(card.queryByTestId('resource-card-attribution')).not.toBeInTheDocument();
      const sources = within(card.getByRole('region', { name: 'Sources' }));
      expect(sources.getAllByRole('listitem').map((line) => line.textContent)).toEqual(['Map data: OpenStreetMap']);
      expect(sources.getByTestId('resource-credit-source')).toHaveAttribute(
        'href',
        'https://www.openstreetmap.org/copyright',
      );
    });

    it('puts Nearby for the page’s card between the card and the thread', () => {
      read = settled(placeFixture);
      renderDetails(placeFixture.uri);

      const nearby = screen.getByTestId('resource-nearby-stub');
      expect(nearby).toHaveAttribute('data-id', placeFixture.id);
      const order = (a: Element, b: Element) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
      expect(order(screen.getByTestId('resource-card'), nearby)).toBeTruthy();
      expect(order(nearby, screen.getByTestId('resource-replies-stub'))).toBeTruthy();
    });

    it('lists no map data on the page of a resource OpenStreetMap does not credit', () => {
      renderDetails(VIDEO.uri);

      expect(screen.getByTestId('resource-card')).not.toHaveTextContent('Map data');
    });

    it('merges into the card’s tag list the tags of its other links: group members, then Also on, by URI', () => {
      renderDetails(VIDEO.uri);

      const card = within(screen.getByTestId('resource-card'));
      expect(card.getByTestId('resource-actions')).toContainElement(card.getByTestId('resource-other-tag-list'));
      const links = otherLinks();
      // A member's written link is read, as is its canonical one; then the Also on entries not seen yet.
      expect(links.slice(0, 3)).toEqual([
        { uri: 'https://tidal.com/track/490851477', name: 'TIDAL' },
        { uri: 'https://music.apple.com/gb/song/1624945512', name: 'Apple Music' },
        { uri: 'https://music.apple.com/song/1624945512', name: 'Apple Music' },
      ]);
      const uris = links.map((link) => link.uri);
      expect(uris).not.toContain(VIDEO.uri);
      expect(new Set(uris).size).toBe(uris.length);
      // A derived Also on link nobody tagged is not read.
      expect(VIDEO.also_on.find((entry) => entry.derived)?.uri).toBe(
        'https://open.spotify.com/track/6JEK0CvvjDjjMUBFoXShNZ',
      );
      expect(uris).not.toContain('https://open.spotify.com/track/6JEK0CvvjDjjMUBFoXShNZ');
    });

    it('reads the Also on links when the group read failed, never the card’s own spellings', () => {
      const alias = 'https://youtu.be/dQw4w9WgXcQ';
      read = settled({
        ...VIDEO,
        refs: [VIDEO.uri, alias],
        aliases: ['https://m.youtube.com/watch?v=dQw4w9WgXcQ'],
        also_on: [
          { uri: 'https://m.youtube.com/watch?v=dQw4w9WgXcQ', site: 'YouTube' },
          { uri: 'https://tidal.com/track/490851477', id: 'tidal', site: 'TIDAL' },
        ],
      });
      mockGroup.mockReturnValue(FAILED);
      renderDetails(alias);

      // The canonical link and its spellings (the mobile alias too) are the tag bar's, merged there.
      expect(otherLinks()).toEqual([{ uri: 'https://tidal.com/track/490851477', name: 'TIDAL' }]);
    });

    it('reads no other link while the group is read, so the chips do not reorder when it arrives', () => {
      mockGroup.mockReturnValue(LOADING);
      renderDetails(VIDEO.uri);

      expect(otherLinks()).toEqual([]);
    });

    it('reads the Also on links of a card outside a group', () => {
      read = settled({ ...VIDEO, group: null });
      mockGroup.mockReturnValue(settled(null));
      renderDetails(VIDEO.uri);

      expect(otherLinks()[0]).toEqual({ uri: 'https://tidal.com/track/490851477', name: 'TIDAL' });
    });
  });

  it.each<[string, () => void, string | null]>([
    ['is read', () => (read = LOADING), VIDEO.uri],
    ['is not known', () => (read = settled(null)), NOT_KNOWN],
    ['could not be read', () => (read = FAILED), VIDEO.uri],
    ['is not configured', () => (mocks.configured = false), VIDEO.uri],
    ['has no link', () => undefined, null],
  ])('has one page heading while the link %s', (_, arrange, uri) => {
    arrange();
    renderDetails(uri);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('External resource');
  });

  describe('a moderated resource', () => {
    afterEach(() => {
      moderation.status = 'clear';
      moderation.asked = [];
      moderation.reveal.mockClear();
    });

    it('heads the page with its media blurred, title and footer staying, on the footer’s link', () => {
      moderation.status = 'blurred';
      read = settled(mbGroupEnrichedFixture);
      renderDetails(mbGroupEnrichedFixture.uri);

      const card = screen.getByTestId('resource-card');
      expect(within(card).queryByTestId('resource-card-image')).not.toBeInTheDocument();
      expect(card.querySelector('img:not([data-testid="resource-source-favicon"])')).toBeNull();
      expect(within(card).getByRole('button', { name: 'Show moderated content' })).toBeInTheDocument();
      expect(within(card).getByTestId('resource-card-title')).toHaveTextContent(mbGroupEnrichedFixture.name!);
      expect(moderation.asked).toContain(screen.getByTestId('resource-actions').getAttribute('data-uri'));
    });

    it('draws a video’s player blurred, no player before the tap', () => {
      moderation.status = 'blurred';
      renderDetails(VIDEO.uri);

      expect(screen.queryByTestId('player-facade')).not.toBeInTheDocument();
      expect(document.querySelectorAll('iframe, video')).toHaveLength(0);
      expect(screen.getByTestId('resource-media-blurred')).toBeInTheDocument();
    });

    it('holds an X video post’s Play on pill: it only reveals, nothing read from X and no embed opened', () => {
      moderation.status = 'blurred';
      xPostRead.prefetched = [];
      mockGroup.mockReturnValue(settled(null));
      read = settled(xVideoPost(X_POST_WITH_ALSO_ON));
      renderDetails(X_URL);

      const actions = within(screen.getByTestId('resource-actions'));
      expect(actions.queryByTestId('show-embed')).toBeNull();
      const pill = actions.getByRole('button', { name: 'Show moderated content' });
      fireEvent.pointerDown(pill);
      fireEvent.focus(pill);
      fireEvent.click(pill);

      expect(moderation.reveal).toHaveBeenCalledOnce();
      expect(xPostRead.prefetched).toEqual([]);
      expect(screen.queryByTestId('native-embed-body')).toBeNull();
      expect(screen.queryByTestId('twitter-tweet')).toBeNull();
    });
  });

  describe('an X post', () => {
    beforeEach(() => mockGroup.mockReturnValue(settled(null)));

    describe('one Pinakes cannot tell', () => {
      it('draws an X post neither Pinakes nor the app’s server could tell as the press inside its card, no pill', () => {
        // The card of the link's shape alone ("Post on x.com"): no text of the post, no author.
        read = settled({ ...X_POST, name: 'Post on x.com', description: null, facts: {} });
        renderDetails(X_URL);

        expect(screen.queryByTestId('resource-card-post')).toBeNull();
        expect(screen.queryByTestId('show-embed')).toBeNull();
        expect(screen.queryByTestId('twitter-tweet')).toBeNull();
        const press = within(screen.getByTestId('resource-card-player')).getByTestId('post-press');
        expect(press).toHaveAccessibleName('Show post from x.com');

        fireEvent.click(press);
        expect(within(screen.getByTestId('resource-card-player')).getByTestId('twitter-tweet')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('post-press-close'));
        expect(screen.queryByTestId('twitter-tweet')).toBeNull();
        expect(screen.getByTestId('post-press')).toBeInTheDocument();
      });

      it('shows an X link Pinakes has no card for as its own preview: the app’s server reads no post', () => {
        read = settled(null);
        renderDetails(X_URL);

        const unknown = screen.getByTestId('resource-unknown');
        expect(within(unknown).queryByTestId('resource-card-post')).toBeNull();
        expect(within(unknown).getByTestId('resource-link-card')).toBeInTheDocument();
        expect(xPostRead.ids.every((id) => id === null)).toBe(true);
      });
    });

    it('shows an X post from its card’s data at once, never X’s embed', () => {
      read = settled(X_POST_WITH_ALSO_ON);
      renderDetails(X_URL);

      const post = screen.getByTestId('resource-card-post');
      // A card without `post`: the app's post look, as before.
      expect(post).not.toHaveAttribute('data-network');
      expect(within(post).getByTestId('resource-card-post-author')).toHaveTextContent('Alice Example@aliceexample');
      // The page's heading, not a link to the page itself.
      expect(within(post).getByRole('heading', { level: 2 })).toHaveTextContent(X_POST.description!);
      expect(within(post).queryByRole('link')).toBeNull();
      expect(within(post).getByTestId('resource-card-post-date')).toHaveTextContent('Nov 9, 2026');
      // Who wrote it and when are not said again under Details.
      expect(screen.queryByTestId('resource-facts')?.textContent ?? '').not.toMatch(/aliceexample|Nov 9, 2026/);
      expect(screen.queryByTestId('show-embed')).toBeNull();
      expect(screen.queryByTestId('twitter-tweet')).toBeNull();
      // While its link preview, which may name a video, is read, the pill's place is held, invisible.
      expect(within(screen.getByTestId('resource-actions')).getByTestId('show-embed-placeholder')).toHaveClass(
        'invisible',
      );
      expectNoThirdPartyLoads();
    });

    it('shows an X post from Pinakes’ `post` in X’s look at once, its links leading to X only', () => {
      read = settled({
        ...X_POST_WITH_ALSO_ON,
        post: {
          network: 'x',
          url: X_URL,
          author: { name: 'Alice Example', handle: 'aliceexample' },
          text: X_POST.description,
          published: '2026-11-09T12:00:00.000Z',
        },
      });
      renderDetails(X_URL);

      const post = screen.getByTestId('resource-card-post');
      expect(post).toHaveAttribute('data-network', 'x');
      expect(within(post).getByTestId('resource-card-post-author')).toHaveTextContent('Alice Example@aliceexample');
      expect(within(post).getByRole('heading', { level: 2 })).toHaveTextContent(X_POST.description!);
      for (const link of within(post).getAllByRole('link'))
        expect(link.getAttribute('href')).toMatch(/^https:\/\/(help\.)?x\.com\//);
      expect(screen.queryByTestId('show-embed')).toBeNull();
      // A video in X's look plays from its still: no pill, and no place held for one.
      expect(screen.queryByTestId('show-embed-placeholder')).toBeNull();
      expect(screen.queryByTestId('twitter-tweet')).toBeNull();
      expectNoThirdPartyLoads();
    });

    it('falls back from a look’s video to X’s embed, and to the link out once X cannot show the post', () => {
      const videoPost = {
        ...X_POST_WITH_ALSO_ON,
        post: {
          network: 'x',
          url: X_URL,
          author: { name: 'Alice Example', handle: 'aliceexample' },
          text: X_POST.description,
          published: '2026-11-09T12:00:00.000Z',
          // A video Pinakes names no file for, and the app's X read finds none either
          media: [{ kind: 'video', url: 'https://pbs.twimg.com/media/v.jpg' }],
        },
      };
      read = settled(videoPost);
      const { unmount } = renderDetails(X_URL);

      fireEvent.click(screen.getByTestId('resource-card-post-play'));
      const video = screen.getByTestId('resource-card-post-video');
      expect(within(video).getByTestId('twitter-tweet')).toBeInTheDocument();
      expect(screen.queryByTestId('resource-card-post-watch')).toBeNull();
      unmount();

      // X cannot show the post: its embed is not kept in the video's place, the way out to X is.
      tweet.state = { data: null, error: new Error('gone'), isLoading: false };
      read = settled(videoPost);
      renderDetails(X_URL);
      fireEvent.click(screen.getByTestId('resource-card-post-play'));
      expect(screen.getByTestId('resource-card-post-watch')).toHaveAttribute('href', X_URL);
      expect(screen.queryByTestId('twitter-tweet')).toBeNull();
      expect(screen.queryByTestId('twitter-tweet-not-found')).toBeNull();
    });

    it('shows our card with Play on <site> for a video post, X’s embed only from there', () => {
      read = settled(xVideoPost(X_POST_WITH_ALSO_ON));
      renderDetails(X_URL);

      expect(screen.getByTestId('resource-card-title')).toHaveTextContent(X_POST.name!);
      expect(screen.getByTestId('resource-facts')).toBeInTheDocument();
      expect(screen.queryByTestId('twitter-tweet')).toBeNull();

      const show = within(screen.getByTestId('resource-actions')).getByTestId('show-embed');
      expect(show).toHaveAccessibleName('Play on x.com');
      fireEvent.click(show);
      // The post loads inside the card, under its text: the card, its title and Details stay.
      expect(
        within(within(screen.getByTestId('resource-card-player')).getByTestId('native-embed-body')).getByTestId(
          'twitter-tweet',
        ),
      ).toBeInTheDocument();
      expect(screen.getByTestId('resource-card-title')).toHaveTextContent(X_POST.name!);
      expect(screen.getByTestId('resource-facts')).toBeInTheDocument();
      expect(screen.getByTestId('show-embed')).toHaveAccessibleName('Close the x.com video');

      fireEvent.click(screen.getByTestId('show-embed'));
      expect(screen.getByTestId('resource-card-title')).toBeInTheDocument();
      expect(screen.queryByTestId('twitter-tweet')).toBeNull();
    });

    it('shows our card with Show on 𝕏', () => {
      read = settled(xVideoPost(X_POST));
      renderDetails(X_URL);

      expect(screen.getByTestId('resource-card-title')).toHaveTextContent(X_POST.name!);
      expect(screen.getByTestId('resource-facts')).toBeInTheDocument();
      expect(screen.queryByTestId('twitter-tweet')).toBeNull();
      fireEvent.click(within(screen.getByTestId('resource-actions')).getByTestId('show-embed'));
      expect(within(screen.getByTestId('native-embed-body')).getByTestId('twitter-tweet')).toBeInTheDocument();
    });

    it('waits for Show on before loading X’s embed for a card Pinakes is still reading', () => {
      read = settled({ ...X_POST, status: 'pending', name: null, description: null });
      renderDetails(X_URL);

      expect(screen.queryByTestId('native-embed-body')).toBeNull();
      expect(screen.queryByTestId('twitter-tweet')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Show on x.com' }));
      expect(within(screen.getByTestId('native-embed-body')).getByTestId('twitter-tweet')).toBeInTheDocument();
    });

    it('goes back to our card, without Show on, when X cannot show the post it was asked to, its other services in the switch', () => {
      tweet.state = { data: null, error: new Error('gone'), isLoading: false };
      read = settled(
        xVideoPost({
          ...X_POST,
          also_on: [{ id: 'yt', uri: 'https://www.youtube.com/watch?v=Om61naQC8is', site: 'YouTube' }],
        }),
      );
      renderDetails(X_URL);

      fireEvent.click(screen.getByTestId('show-embed'));
      expect(screen.getByTestId('resource-card-title')).toHaveTextContent(X_POST.name!);
      expect(screen.queryByTestId('native-embed-body')).toBeNull();
      expect(screen.queryByTestId('show-embed')).toBeNull();
      // The card's player takes over: its other service in the switch (Card first), loaded when picked.
      expect(screen.queryByRole('button', { name: /^Play on/ })).toBeNull();
      fireEvent.pointerDown(screen.getByRole('button', { name: 'Card: choose another service' }), {
        button: 0,
        ctrlKey: false,
      });
      fireEvent.click(screen.getByRole('menuitem', { name: 'YouTube' }));
      expect(screen.getByTestId('resource-player-frame')).toHaveAttribute(
        'src',
        expect.stringContaining('https://www.youtube-nocookie.com/embed/'),
      );
      expect(screen.queryByTestId('native-embed-body')).toBeNull();
    });

    it('draws a video’s player, with no X embed and no switch for a video on one service', () => {
      read = settled({ ...VIDEO, also_on: [] });
      renderDetails(VIDEO.uri);

      expect(screen.getByTestId('player-facade')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /choose another service$/ })).toBeNull();
      expect(screen.queryByTestId('native-embed-body')).toBeNull();
      expect(screen.queryByTestId('show-embed')).toBeNull();
    });
  });

  it('names the loading card for screen readers', () => {
    read = LOADING;
    renderDetails(VIDEO.uri);

    expect(screen.getByRole('region', { name: 'Loading external resource' })).toHaveAttribute('aria-busy', 'true');
  });

  it('shows the link, its site and its footer in the card skeleton while the link is read', () => {
    read = LOADING;
    renderDetails(NOT_KNOWN);

    const skeleton = screen.getByTestId('resource-card-skeleton');
    expect(skeleton).toHaveAttribute('data-size', 'large');
    // The link as its preview shows it, shortened, the full link in its tooltip.
    const title = screen.getByRole('heading', { level: 2 });
    expect(title).toHaveTextContent('example.com/pi...his-link-1104');
    expect(title).toHaveAttribute('title', NOT_KNOWN);
    expect(within(skeleton).getByRole('status')).toHaveTextContent('Loading details...');
    const source = within(skeleton).getByTestId('resource-card-source');
    expect(source).toHaveAttribute('href', NOT_KNOWN);
    expect(source).toHaveAccessibleName('Open in example.com');
    // The real footer, as the link's preview has it: tags and replies are Nexus', by link.
    expect(screen.queryByTestId('resource-card-skeleton-actions')).not.toBeInTheDocument();
    const actions = within(skeleton).getByTestId('resource-actions');
    expect(actions).toHaveAttribute('data-uri', NOT_KNOWN);
    expect(actions).toHaveAttribute('data-spellings', '');
    expect(actions).toHaveAttribute('data-post-uri', NOT_KNOWN);
    expect(actions).toHaveAttribute('data-link-url', NOT_KNOWN);
    expect(actions).toHaveAttribute('data-tags-label', 'Tags on the external resource');
    expect(actions).toHaveAttribute('data-size', 'large');
    expect(actions).toHaveAttribute('data-reply-count', '2');
    expect(mockRelated).not.toHaveBeenCalled();
  });

  it('keeps the header skeleton for a link that is not web, and its scheme in the title', () => {
    read = LOADING;
    renderDetails('isbn:0000000000');

    const skeleton = screen.getByTestId('resource-card-skeleton');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('isbn:0000000000');
    expect(within(skeleton).queryByTestId('resource-card-source')).not.toBeInTheDocument();
    expect(within(skeleton).queryByRole('link')).not.toBeInTheDocument();
    const actions = within(skeleton).getByTestId('resource-actions');
    // Written to the ISBN's page while the card loads, as once it is known.
    expect(actions).toHaveAttribute('data-uri', 'https://openlibrary.org/isbn/9780000000002');
    expect(actions).toHaveAttribute('data-post-uri', 'none');
    expect(actions).toHaveAttribute('data-link-url', 'none');
  });

  it('keeps the loading card’s footer from the first read through the resolve', () => {
    read = LOADING;
    const { rerender } = renderDetails(NOT_KNOWN);
    const actions = screen.getByTestId('resource-actions');
    // No thread until the card is first read.
    expect(screen.queryByTestId('resource-replies-stub')).not.toBeInTheDocument();

    read = { data: null, isLoading: false, isError: false, isResolving: true } as typeof read;
    rerender(<ResourceDetails uri={NOT_KNOWN} read={read} onRetry={onRetry} replies={pageReplies()} />);

    expect(screen.getByTestId('resource-actions')).toBe(actions);
    expect(screen.getByTestId('resource-replies-stub')).toHaveAttribute('data-uri', NOT_KNOWN);
  });

  it('opens the page’s Reply dialog on the acted-on link from the card’s footer, and closes it', () => {
    renderDetails(VIDEO.uri);

    fireEvent.click(screen.getByTestId('reply-button-stub'));
    expect(screen.getByTestId('reply-dialog-stub')).toHaveAttribute('data-uri', VIDEO.uri);
    fireEvent.click(screen.getByRole('button', { name: 'Close reply' }));
    expect(screen.queryByTestId('reply-dialog-stub')).not.toBeInTheDocument();
  });

  it('opens the Reply dialog pressed during the first read once the thread’s link is known', () => {
    read = LOADING;
    const { rerender } = renderDetails(NOT_KNOWN);
    fireEvent.click(screen.getByTestId('reply-button-stub'));
    expect(screen.queryByTestId('reply-dialog-stub')).not.toBeInTheDocument();

    read = { data: null, isLoading: false, isError: false, isResolving: true } as typeof read;
    rerender(<ResourceDetails uri={NOT_KNOWN} read={read} onRetry={onRetry} replies={pageReplies()} />);

    expect(screen.getByTestId('reply-dialog-stub')).toHaveAttribute('data-uri', NOT_KNOWN);
  });

  it('opens one composer at a time: Post about this pressed after a Reply waiting for the first read', () => {
    read = LOADING;
    const { rerender } = renderDetails(NOT_KNOWN);
    fireEvent.click(screen.getByTestId('reply-button-stub'));
    fireEvent.click(screen.getByTestId('post-button-stub'));
    expect(screen.getByTestId('new-post-dialog-stub')).toHaveAttribute('data-content', NOT_KNOWN);

    read = { data: null, isLoading: false, isError: false, isResolving: true } as typeof read;
    rerender(<ResourceDetails uri={NOT_KNOWN} read={read} onRetry={onRetry} replies={pageReplies()} />);

    expect(screen.getByTestId('new-post-dialog-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('reply-dialog-stub')).not.toBeInTheDocument();
  });

  it.each(['btc:block/850000', 'javascript:alert(1)'])(
    'holds the footer’s place with its skeleton for %s, which the app writes only once it has a card',
    (uri) => {
      read = LOADING;
      renderDetails(uri);

      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(uri);
      expect(screen.queryByTestId('resource-actions')).not.toBeInTheDocument();
      expect(screen.getByTestId('resource-card-skeleton-actions')).toBeInTheDocument();
    },
  );

  describe('while Pinakes reads a link it did not know', () => {
    const RESOLVING = { data: null, isLoading: false, isError: false, isResolving: true };

    it('shows the large card’s loading card, announced as loading, in place of the link’s preview', () => {
      read = RESOLVING;
      renderDetails(NOT_KNOWN);

      expect(screen.getByRole('region', { name: 'Loading external resource' })).toHaveAttribute('aria-busy', 'true');
      const skeleton = screen.getByTestId('resource-card-skeleton');
      expect(skeleton).toHaveAttribute('data-size', 'large');
      expect(within(skeleton).getByRole('status')).toHaveTextContent('Loading details...');
      expect(within(skeleton).getByTestId('resource-actions')).toHaveAttribute('data-uri', NOT_KNOWN);
      expect(screen.queryByTestId('resource-unknown')).not.toBeInTheDocument();
      expect(screen.queryByTestId('resource-link-card')).not.toBeInTheDocument();
    });

    it('keeps the thread and a half-typed quick reply through to the card it read', () => {
      read = RESOLVING;
      const { rerender } = renderDetails(NOT_KNOWN);
      expect(screen.getByTestId('resource-replies-stub')).toHaveAttribute('data-uri', NOT_KNOWN);
      const composer = screen.getByTestId('quick-reply-stub');
      fireEvent.change(composer, { target: { value: 'Half a reply' } });

      read = settled({ ...ORDINARY_VIDEO, uri: NOT_KNOWN, refs: [NOT_KNOWN], aliases: [], group: null });
      rerender(<ResourceDetails uri={NOT_KNOWN} read={read} onRetry={onRetry} replies={pageReplies()} />);

      expect(screen.queryByTestId('resource-loading')).not.toBeInTheDocument();
      expect(screen.getByTestId('resource-card')).toBeInTheDocument();
      expect(screen.getByTestId('quick-reply-stub')).toBe(composer);
      expect(composer).toHaveValue('Half a reply');
    });

    it.each([
      [
        'the card it read',
        () => settled({ ...ORDINARY_VIDEO, uri: NOT_KNOWN, refs: [NOT_KNOWN], aliases: [], group: null }),
        'resource-card',
      ],
      ['the link’s preview', () => settled(null), 'resource-link-card'],
    ])('keeps a reply being written in the Reply dialog through to %s', (_name, next, shown) => {
      read = RESOLVING;
      const { rerender } = renderDetails(NOT_KNOWN);
      fireEvent.click(screen.getByTestId('reply-button-stub'));
      const draft = screen.getByTestId('reply-dialog-text');
      fireEvent.change(draft, { target: { value: 'Half a reply' } });

      read = next();
      rerender(<ResourceDetails uri={NOT_KNOWN} read={read} onRetry={onRetry} replies={pageReplies()} />);

      expect(screen.getByTestId(shown)).toBeInTheDocument();
      expect(screen.getByTestId('reply-dialog-text')).toBe(draft);
      expect(draft).toHaveValue('Half a reply');
      expect(screen.getByTestId('reply-dialog-stub')).toHaveAttribute('data-uri', NOT_KNOWN);
    });

    it('keeps a post being written about the link through to the card it read', () => {
      read = RESOLVING;
      const { rerender } = renderDetails(NOT_KNOWN);
      fireEvent.click(screen.getByTestId('post-button-stub'));
      const draft = screen.getByTestId('new-post-dialog-text');
      fireEvent.change(draft, { target: { value: 'Half a post' } });

      read = settled({ ...ORDINARY_VIDEO, uri: NOT_KNOWN, refs: [NOT_KNOWN], aliases: [], group: null });
      rerender(<ResourceDetails uri={NOT_KNOWN} read={read} onRetry={onRetry} replies={pageReplies()} />);

      expect(screen.getByTestId('resource-card')).toBeInTheDocument();
      expect(screen.getByTestId('new-post-dialog-text')).toBe(draft);
      expect(draft).toHaveValue('Half a post');
      expect(screen.getByTestId('new-post-dialog-stub')).toHaveAttribute('data-content', NOT_KNOWN);
    });

    it('keeps the footer and the Reply dialog on the link pressed when the card read has another canonical link', () => {
      read = RESOLVING;
      const { rerender } = renderDetails(NOT_KNOWN);
      fireEvent.click(screen.getByTestId('reply-button-stub'));

      read = settled({ ...ORDINARY_VIDEO, refs: [NOT_KNOWN], aliases: [], group: null });
      rerender(<ResourceDetails uri={NOT_KNOWN} read={read} onRetry={onRetry} replies={pageReplies()} />);

      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-uri', NOT_KNOWN);
      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-spellings', ORDINARY_VIDEO.uri);
      expect(screen.getByTestId('reply-dialog-stub')).toHaveAttribute('data-uri', NOT_KNOWN);
    });

    it('shows the loading card, not a bare skeleton, while the link’s preview is read after a refusal', () => {
      read = RESOLVING;
      const { rerender } = renderDetails(NOT_KNOWN);
      vi.mocked(useOgMetadata).mockReturnValue({ metadata: null, isLoading: true, error: null });
      onTestFinished(() => {
        vi.mocked(useOgMetadata).mockReturnValue({ metadata: null, isLoading: false, error: null });
      });

      read = settled(null);
      rerender(<ResourceDetails uri={NOT_KNOWN} read={read} onRetry={onRetry} replies={pageReplies()} />);

      const skeleton = within(screen.getByTestId('resource-unknown')).getByTestId('resource-card-skeleton');
      expect(within(skeleton).getByRole('status')).toHaveTextContent('Loading details...');
      expect(within(skeleton).getByTestId('resource-actions')).toHaveAttribute('data-uri', NOT_KNOWN);
      expect(screen.queryByTestId('resource-card-skeleton-actions')).not.toBeInTheDocument();
    });

    it('shows the link’s preview once Pinakes refused or gave up, keeping the thread and a half-typed quick reply', () => {
      read = RESOLVING;
      const { rerender } = renderDetails(NOT_KNOWN);
      const composer = screen.getByTestId('quick-reply-stub');
      fireEvent.change(composer, { target: { value: 'Half a reply' } });

      read = settled(null);
      rerender(<ResourceDetails uri={NOT_KNOWN} read={read} onRetry={onRetry} replies={pageReplies()} />);

      expect(screen.queryByTestId('resource-loading')).not.toBeInTheDocument();
      expect(screen.getByTestId('resource-link-card')).toHaveAttribute('data-size', 'large');
      expect(screen.getByTestId('quick-reply-stub')).toBe(composer);
      expect(composer).toHaveValue('Half a reply');
    });
  });

  describe('when the link is not known', () => {
    it('shows the link in the large card’s frame with the card’s footer, acting on the link as written', () => {
      read = settled(null);
      renderDetails(NOT_KNOWN);

      expect(screen.queryByText("Pinakes doesn't know this link yet")).not.toBeInTheDocument();
      expect(screen.queryByTestId('resource-card')).not.toBeInTheDocument();
      const linkCard = screen.getByTestId('resource-link-card');
      expect(linkCard).toHaveAttribute('data-size', 'large');
      // The link is the card's heading; its source the one way out, as on a card's page.
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
        'example.com/pinakes-does-not-know-this-link-1104',
      );
      const source = within(linkCard).getByTestId('resource-card-source');
      expect(source).toHaveAttribute('href', NOT_KNOWN);
      expect(source).toHaveAttribute('target', '_blank');
      expect(source.textContent).toBe('example.com');
      expect(source).toHaveAccessibleName('Open in example.com');
      // Tags, Reply, Post about this, Save and ⋯ on the link as written.
      const actions = within(linkCard).getByTestId('resource-actions');
      expect(actions).toHaveAttribute('data-uri', NOT_KNOWN);
      expect(actions).toHaveAttribute('data-spellings', '');
      expect(actions).toHaveAttribute('data-post-uri', NOT_KNOWN);
      expect(actions).toHaveAttribute('data-link-url', NOT_KNOWN);
      expect(actions).toHaveAttribute('data-tags-label', 'Tags on the external resource');
      expect(actions).toHaveAttribute('data-size', 'large');
      expect(actions).toHaveAttribute('data-reply-count', '2');
    });

    it.each([
      ['Pinakes is not configured', () => (mocks.configured = false)],
      ['the card could not be read', () => (read = FAILED)],
    ])('shows the posts replying to the link when %s: they come from Nexus', (_name, arrange) => {
      arrange();
      renderDetails(NOT_KNOWN);

      expect(screen.getByTestId('resource-replies-stub')).toHaveAttribute('data-uri', NOT_KNOWN);
    });

    it('has no Nearby: nothing says where an unknown link is', () => {
      read = settled(null);
      renderDetails(NOT_KNOWN);

      expect(screen.queryByTestId('resource-nearby-stub')).toBeNull();
    });

    it('shows the posts replying to it under the link', () => {
      read = settled(null);
      renderDetails(NOT_KNOWN);

      const thread = screen.getByTestId('resource-replies-stub');
      expect(thread).toHaveAttribute('data-uri', NOT_KNOWN);
      expect(screen.getByTestId('resource-unknown').compareDocumentPosition(thread)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    });

    it('keeps the thread and a half-typed quick reply when the card arrives on the same link', () => {
      // Pinakes refused or gave up: the link's preview shows; a card read later (a re-read) takes its place.
      read = settled(null);
      const { rerender } = renderDetails(NOT_KNOWN);
      const composer = screen.getByTestId('quick-reply-stub');
      fireEvent.change(composer, { target: { value: 'Half a reply' } });

      read = settled({ ...ORDINARY_VIDEO, uri: NOT_KNOWN, refs: [NOT_KNOWN], aliases: [], group: null });
      rerender(<ResourceDetails uri={NOT_KNOWN} read={read} onRetry={onRetry} replies={pageReplies()} />);

      expect(screen.getByTestId('resource-card')).toBeInTheDocument();
      expect(screen.getByTestId('resource-replies-stub')).toHaveAttribute('data-uri', NOT_KNOWN);
      expect(screen.getByTestId('quick-reply-stub')).toBe(composer);
      expect(composer).toHaveValue('Half a reply');
      // Still under the card, as under the link before.
      expect(screen.getByTestId('resource-details').compareDocumentPosition(composer)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    });

    it.each([
      ['isbn:0000000000', 'https://openlibrary.org/isbn/9780000000002'],
      ['geo:47.3769,8.5417', 'geo:47.3769,8.5417'],
    ])('shows %s as written, as text, with the footer on it', (uri, target) => {
      read = settled(null);
      renderDetails(uri);

      expect(screen.getByTestId('resource-link-card-title')).toHaveTextContent(uri);
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
      const actions = screen.getByTestId('resource-actions');
      // An identifier with a page is written to it.
      expect(actions).toHaveAttribute('data-uri', target);
      // No web address to post about or copy.
      expect(actions).toHaveAttribute('data-post-uri', 'none');
      expect(actions).toHaveAttribute('data-link-url', 'none');
    });

    it('shows a URI the app does not write as text, with no footer to tag or save it', () => {
      read = settled(null);
      renderDetails('javascript:alert(1)');

      expect(screen.getByTestId('resource-link-card-title')).toHaveTextContent('javascript:alert(1)');
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
      expect(screen.queryByTestId('resource-actions')).not.toBeInTheDocument();
    });

    it('tags, saves and replies to a link with credentials without them, so they are never written', () => {
      read = settled(null);
      renderDetails('https://user:secret@example.com/private');

      expect(screen.getByTestId('resource-link-card')).toHaveAttribute('data-size', 'large');
      const actions = screen.getByTestId('resource-actions');
      expect(actions).toHaveAttribute('data-uri', 'https://example.com/private');
      expect(actions.getAttribute('data-spellings') ?? '').not.toContain('secret');
    });
  });

  it('says when the card could not be read and asks the page to read it again on Try again', () => {
    read = FAILED;
    renderDetails(VIDEO.uri);

    expect(screen.getByText('This external resource could not be loaded')).toBeInTheDocument();
    expect(screen.getByTestId('resource-plain-link')).toHaveAttribute('href', VIDEO.uri);

    fireEvent.click(screen.getByTestId('resource-retry'));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows the link with the card’s footer when Pinakes is not configured', () => {
    mocks.configured = false;
    read = settled(VIDEO);
    renderDetails(NOT_KNOWN);

    expect(screen.queryByTestId('resource-card')).not.toBeInTheDocument();
    expect(screen.getByTestId('resource-link-card')).toHaveAttribute('data-size', 'large');
    expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-uri', NOT_KNOWN);
    expect(screen.getByTestId('resource-replies-stub')).toHaveAttribute('data-uri', NOT_KNOWN);
  });

  it('says there is no link when the page has none', () => {
    renderDetails(null);

    expect(screen.getByText('No link to show')).toBeInTheDocument();
  });

  describe('a post whose site refused Pinakes’ read, with the embed Pinakes names for it', () => {
    const BLOCKED_POST: TPinakesResourceDetail = {
      ...instagramBlockedFixture,
      embed: {
        provider: 'instagram',
        kind: 'post',
        src: 'https://www.instagram.com/p/EXAMPLE0000/embed/captioned/',
        height: null,
        aspect: null,
        allow: [],
        autoplay_param: null,
      },
    };
    beforeEach(() => {
      mockGroup.mockReturnValue(settled(null));
    });

    it('heads the page with the card, its plain Details line and the press inside it; nothing loaded before it', () => {
      read = settled(BLOCKED_POST);
      renderDetails(BLOCKED_POST.uri);

      const card = screen.getByTestId('resource-card');
      expect(within(card).getByTestId('resource-card-title')).toHaveTextContent('Post on instagram.com');
      expect(within(card).getByTestId('resource-facts-note')).toHaveTextContent(
        "instagram.com didn't share this post's details.",
      );
      expect(within(card).queryAllByTestId('resource-fact')).toHaveLength(0);
      expect(screen.queryByTestId('show-embed')).toBeNull();
      expect(screen.queryByTestId('player-switch')).toBeNull();
      expect(vi.mocked(useOgMetadata)).not.toHaveBeenCalledWith(expect.any(String));
      expectNoThirdPartyLoads();

      fireEvent.click(within(within(card).getByTestId('resource-card-player')).getByTestId('post-press'));
      expect(within(card).getByTestId('resource-player-frame')).toHaveAttribute('src', BLOCKED_POST.embed?.src);
      // The card stays, its Details line too.
      expect(within(card).getByTestId('resource-facts-note')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Close the instagram.com post' }));
      expect(document.querySelector('iframe')).toBeNull();
    });
  });

  describe('a pubky.app file', () => {
    const KEY = 'apuij4kxbsj1wnh4douy7jptoscrttnkoz9zfo6k8dge1mfyadso';
    const FILE = `pubky://${KEY}/pub/pubky.app/files/00360YV6W3NZG`;

    beforeEach(() => {
      fileRead.value = { file: { name: 'note-1.txt' }, isLoading: false };
      // The page asks Pinakes nothing about it (`ResourcePage`): its read stays empty.
      read = settled(null);
    });

    it('shows the file large under the heading "File", closed by a footer on its URI, the thread under it', () => {
      renderDetails(FILE);

      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('File');
      const card = screen.getByTestId('resource-file-card-stub');
      expect(card).toHaveAttribute('data-uri', FILE);
      expect(card).toHaveAttribute('data-owner', KEY);
      expect(card).toHaveAttribute('data-name', 'note-1.txt');
      expect(card).toHaveAttribute('data-size', 'large');
      const actions = within(card).getByTestId('resource-actions');
      expect(actions).toHaveAttribute('data-uri', FILE);
      expect(actions).toHaveAttribute('data-tags-label', 'Tags on this file');
      expect(actions).toHaveAttribute('data-post-uri', 'none');
      expect(actions).toHaveAttribute('data-link-url', 'none');
      expect(actions).toHaveAttribute('data-title', 'note-1.txt');
      expect(actions).toHaveAttribute('data-size', 'large');
      expect(screen.getByTestId('resource-replies-stub')).toHaveAttribute('data-uri', FILE);
      // Never an external resource's card or the link's own preview.
      expect(screen.queryByTestId('resource-card')).not.toBeInTheDocument();
      expect(screen.queryByTestId('resource-link-card')).not.toBeInTheDocument();
    });

    it('shows the file whatever Pinakes would say, configured or not', () => {
      read = LOADING;
      const { unmount } = renderDetails(FILE);
      expect(screen.getByTestId('resource-file-card-stub')).toBeInTheDocument();
      unmount();

      mocks.configured = false;
      renderDetails(FILE);
      expect(screen.getByTestId('resource-file-card-stub')).toBeInTheDocument();
    });

    it('holds the card’s place with its footer while the file is read', () => {
      fileRead.value = { file: null, isLoading: true };
      renderDetails(FILE);

      const loading = screen.getByTestId('resource-loading');
      expect(loading).toHaveAttribute('aria-busy', 'true');
      expect(within(loading).getByTestId('resource-actions')).toHaveAttribute('data-uri', FILE);
      expect(screen.queryByTestId('resource-file-card-stub')).not.toBeInTheDocument();
    });

    it('shows a file Nexus does not know as a file with no details, its footer kept', () => {
      fileRead.value = { file: null, isLoading: false };
      renderDetails(FILE);

      expect(screen.getByTestId('resource-file-card-stub')).toHaveAttribute('data-name', 'none');
      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-title', 'none');
    });
  });
});
