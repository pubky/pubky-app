import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MENU_VARIANT } from '@/config/ui';
import { PostController } from '@/controllers/post/post';
import { PostPreviewNavigableProvider } from '@/molecules/PostPreviewCard/PostPreviewNestingContext';
import { ResourceAlsoOn } from '@/molecules/ResourceCard/ResourceAlsoOn';
import { dedupeAlsoOn } from '@/molecules/ResourceCard/ResourceAlsoOn.utils';
import { getResourceTarget } from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceSurfaceProvider } from '@/molecules/ResourceCard/ResourceSurfaceContext';
import { getEventFeed } from '@/pipes/resource/resource.events';
import { getResourceSearchRowUri } from '@/pipes/resource/resource.search';
import type { NexusTag } from '@/services/nexus/nexus.types';
import meetupDateFixture from '@/services/pinakes/fixtures/by-uri.meetup-date.json';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import holidaysFixture from '@/services/pinakes/fixtures/occurrences.holidays.json';
import meetupCollapsedFixture from '@/services/pinakes/fixtures/search.meetup-collapsed.json';
import type { TPinakesCard, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { ResourceActions } from './ResourceActions';

const URI = 'https://open.spotify.com/track/5Z01UMMf7V1o0MzF86s6WJ';
const PUBKY_URI =
  'pubky://3jubjyq4fkh4dq38exrpuo8we6xta8a6rhxnjjzyoo7j4r3f4rjo/pub/loopky/decks/icvetu0ujilj/manifest.json';

const mocks = vi.hoisted(() => ({
  isSignedIn: true,
  signInRequests: 0,
  isMobile: false,
  bookmark: { unsure: [] as string[], isBookmarked: false, isLoading: false, isToggling: false, toggle: vi.fn() },
  collectionTargets: {
    unsure: [] as string[],
    collections: [{ id: 'me:c1', name: 'Workout', description: '', isSaved: false, isUpdating: false }],
    isCollectionsLoading: false,
    isCreatingCollection: false,
    hasMoreCollections: false,
    isCollectionsLoadingMore: false,
    loadMoreCollections: vi.fn(),
    toggleCollection: vi.fn(),
    createCollectionWithItem: vi.fn(),
  },
  collectionParams: null as null | { itemUris: readonly string[]; commitToggle: (id: string, add: boolean) => unknown },
  dialog: vi.fn(),
  replyDialog: vi.fn(),
  tags: {
    tags: [] as NexusTag[],
    isLoading: false,
    isError: false,
    isAtReadLimit: false,
    addTag: vi.fn(),
    toggleTag: vi.fn(),
  },
  tagsUri: null as string | null,
  tagsEnabled: [] as (boolean | undefined)[],
  tagsOptions: [] as ({ enabled?: boolean; spellings?: readonly string[] } | undefined)[],
  // The other links read (`useOtherLinkTags`), what they answered, and the group already read.
  otherLinkReads: [] as { links: { uri: string; name: string }[]; options?: { byIdsOnly?: boolean } }[],
  otherReads: [] as { link: { uri: string; name: string }; tags: NexusTag[] }[],
  otherLoading: false,
  groupArgs: [] as unknown[][],
  group: { data: null as unknown, isLoading: false },
  bookmarkActive: [] as (boolean | undefined)[],
  shareUrl: vi.fn(),
  copyToClipboard: vi.fn(),
  copyTitles: [] as (string | undefined)[],
  counts: undefined as
    undefined | null | { resourceId: string; replies?: number; embeds?: number; collections?: number },
  countsUri: null as string | null,
  countsSpellings: undefined as readonly string[] | undefined,
  // A series date's feed (`useEventFeed`), and what it was asked with
  feed: { feed: null, isLoading: false } as {
    feed: null | { id: string; uri: string; refs?: string[] };
    isLoading: boolean;
    isUnknown?: boolean;
    calendarLinks?: string[];
  },
  feedArgs: [] as unknown[][],
  // The link each tag write went to (the one `useResourceTags` was last given)
  writes: [] as (string | null)[],
}));

vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({
    isAuthenticated: mocks.isSignedIn,
    requireAuth: (action: () => unknown) => {
      if (mocks.isSignedIn) return action();
      mocks.signInRequests += 1;
      return undefined;
    },
    waitForAuth: async () => mocks.isSignedIn,
  }),
}));
vi.mock('@/hooks/useIsMobile/useIsMobile', () => ({ useIsMobile: () => mocks.isMobile }));
vi.mock('@/hooks/useResourceTags/useResourceTags', () => ({
  useResourceTags: (uri: string, options?: { enabled?: boolean; spellings?: readonly string[] }) => {
    mocks.tagsUri = uri;
    mocks.tagsEnabled.push(options?.enabled);
    mocks.tagsOptions.push(options);
    return mocks.tags;
  },
}));
vi.mock('@/hooks/useOtherLinkTags/useOtherLinkTags', () => ({
  useOtherLinkTags: (links: { uri: string; name: string }[], options?: { byIdsOnly?: boolean }) => {
    mocks.otherLinkReads.push({ links, options });
    return { reads: links.length > 0 ? mocks.otherReads : [], isLoading: links.length > 0 && mocks.otherLoading };
  },
}));
vi.mock('@/hooks/useEventFeed/useEventFeed', () => ({
  useEventFeed: (...args: unknown[]) => {
    mocks.feedArgs.push(args);
    return { calendarLinks: [], ...mocks.feed };
  },
}));
vi.mock('@/hooks/usePinakesGroup/usePinakesGroup', () => ({
  usePinakesGroup: (...args: unknown[]) => {
    mocks.groupArgs.push(args);
    return mocks.group;
  },
}));
vi.mock('@/hooks/useResourceCounts/useResourceCounts', () => ({
  useResourceCounts: (uri: string, options?: { fetch?: boolean; spellings?: readonly string[] }) => {
    mocks.countsUri = uri;
    mocks.countsSpellings = options?.spellings;
    // A card reads no counts of its own: they come with its tags.
    if (options?.fetch) throw new Error('ResourceActions must not fetch the counts itself');
    return mocks.counts;
  },
}));
vi.mock('@/hooks/useShareUrl/useShareUrl', () => ({ useShareUrl: () => ({ shareUrl: mocks.shareUrl }) }));
vi.mock('@/hooks/useCopyToClipboard/useCopyToClipboard', () => ({
  useCopyToClipboard: (options: { successTitle?: string }) => {
    mocks.copyTitles.push(options.successTitle);
    return { copyToClipboard: mocks.copyToClipboard };
  },
}));
vi.mock('@/hooks/useResourceBookmark/useResourceBookmark', () => ({
  useResourceBookmark: (_uri: string, options?: { active?: boolean }) => {
    mocks.bookmarkActive.push(options?.active);
    return mocks.bookmark;
  },
}));
vi.mock('@/hooks/useCollectionSaveTargets/useCollectionSaveTargets', () => ({
  useCollectionSaveTargets: (params: typeof mocks.collectionParams) => {
    mocks.collectionParams = params;
    return mocks.collectionTargets;
  },
}));
vi.mock('@/hooks/useInfiniteScroll/useInfiniteScroll', () => ({
  useInfiniteScroll: () => ({ sentinelRef: { current: null }, isStalled: false, resumeAutoLoad: vi.fn() }),
}));
vi.mock('@/controllers/post/post', () => ({ PostController: { commitUpdateCollectionResource: vi.fn() } }));
vi.mock('@/organisms/DialogNewPost/DialogNewPost', () => ({
  DialogNewPost: (props: { open: boolean; initialContent?: string }) => {
    mocks.dialog(props);
    return props.open ? <div data-testid="new-post-dialog">{props.initialContent}</div> : null;
  },
}));
vi.mock('@/organisms/DialogReply/DialogReply', () => ({
  DialogReply: (props: {
    open: boolean;
    resourceUri?: string;
    onOpenChangeAction: (open: boolean) => void;
    onReplySubmitted?: (replyId: string) => void;
  }) => {
    mocks.replyDialog(props);
    return props.open ? (
      <div data-testid="reply-dialog" data-resource-uri={props.resourceUri}>
        <button type="button" onClick={() => props.onOpenChangeAction(false)}>
          Close reply
        </button>
        <button type="button" onClick={() => props.onReplySubmitted?.('me:reply1')}>
          Send reply
        </button>
      </div>
    ) : null;
  },
}));
// The tag bar has its own test: here only what it is given matters.
vi.mock('./ResourceTagBar', () => ({
  ResourceTagBar: ({
    resourceTags,
    label,
    id,
    isExpanded,
    otherTags,
    uri,
    scope,
    control,
    suggestedLabels,
  }: {
    resourceTags: { tags: NexusTag[]; addTag: (label: string) => unknown };
    label: string;
    id?: string;
    isExpanded: boolean;
    otherTags?: readonly { label: string }[];
    uri?: string;
    scope?: { kind: 'date' | 'all'; uris: readonly string[] };
    control?: React.ReactNode;
    suggestedLabels?: readonly string[] | null;
  }) => (
    <div
      id={id}
      role="group"
      aria-label={label}
      data-testid="resource-tag-bar-stub"
      data-tags={resourceTags.tags.length}
      data-expanded={isExpanded}
      data-other-tags={otherTags?.map((other) => other.label).join(',') ?? ''}
      data-uri={uri}
      data-scope={scope ? `${scope.kind === 'all' ? 'all dates' : 'this date'}: ${scope.uris.join(' ')}` : 'none'}
      data-suggested={suggestedLabels?.join(',') ?? 'none'}
    >
      {control}
      <button type="button" data-testid="tag-bar-write" onClick={() => void resourceTags.addTag('zurich')} />
    </div>
  ),
}));

const LINK = 'https://open.spotify.com/track/5Z01UMMf7V1o0MzF86s6WJ?si=1';

const tag = (label: string): NexusTag => ({
  label,
  taggers: ['a'],
  taggers_count: 1,
  relationship: false,
  tag_uri: null,
});

const renderActions = (collectionsCount?: number | null) =>
  render(
    <ResourceActions
      uri={URI}
      collectionsCount={collectionsCount}
      tagsLabel="Tags on this song"
      linkUrl={LINK}
      title="Bohemian Rhapsody"
    />,
  );

const openMenu = (name: RegExp | string) => {
  const trigger = screen.getByRole('button', { name });
  fireEvent.pointerDown(trigger);
  fireEvent.click(trigger);
};

describe('ResourceActions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isSignedIn = true;
    mocks.signInRequests = 0;
    mocks.isMobile = false;
    mocks.bookmark.isBookmarked = false;
    mocks.bookmark.isLoading = false;
    mocks.collectionTargets.collections[0].isSaved = false;
    mocks.tags.tags = [tag('queen'), tag('rock'), tag('70s')];
    mocks.tags.isLoading = false;
    mocks.tags.isError = false;
    mocks.tags.isAtReadLimit = false;
    mocks.shareUrl.mockResolvedValue(true);
    mocks.copyToClipboard.mockResolvedValue(true);
    mocks.copyTitles = [];
    mocks.tagsEnabled = [];
    mocks.tagsOptions = [];
    mocks.otherLinkReads = [];
    mocks.otherLoading = false;
    mocks.otherReads = [];
    mocks.groupArgs = [];
    mocks.group = { data: null, isLoading: false };
    mocks.bookmarkActive = [];
    mocks.counts = undefined;
    mocks.countsUri = null;
    mocks.feed = { feed: null, isLoading: false };
    mocks.feedArgs = [];
    mocks.writes = [];
    mocks.tags.addTag.mockImplementation(() => mocks.writes.push(mocks.tagsUri));
  });

  it.each([
    [undefined, 'default'],
    ['large', 'large'],
  ] as const)('takes the %s size of the card it closes', (size, expected) => {
    render(<ResourceActions uri={URI} tagsLabel="Tags on this song" size={size} />);

    const zone = screen.getByTestId('resource-actions');
    expect(zone).toHaveAttribute('data-size', expected);
  });

  it('lays out the post’s footer: the tags, then the post’s buttons in the post’s order', () => {
    renderActions(8);

    const zone = screen.getByTestId('resource-actions');
    expect(zone).toHaveAttribute('data-resource-controls');
    const footer = screen.getByTestId('resource-footer');
    expect(zone.children).toHaveLength(1);
    expect(zone.firstElementChild).toBe(footer);
    expect(footer).toHaveClass('flex-col', 'items-start', 'md:flex-row', 'md:justify-between');
    // Stacked in a narrow grid cell, as the post footer is.
    expect(footer).toHaveClass('@max-xl/grid:flex-col!', '@max-xl/grid:items-start!', '@max-xl/grid:gap-3!');
    expect(footer.children).toHaveLength(2);
    const tags = screen.getByTestId('resource-tag-bar-stub');
    expect(footer.firstElementChild).toBe(tags);
    expect(mocks.tagsUri).toBe(URI);
    expect(tags).toHaveAttribute('data-tags', '3');
    const row = screen.getByTestId('resource-action-row');
    expect(footer.lastElementChild).toBe(row);
    expect(row).toHaveClass('flex', 'flex-wrap', 'gap-2');
    expect(Array.from(row.children).map((child) => child.getAttribute('aria-label'))).toEqual([
      'Tags on this song (3)',
      'Reply to this external resource',
      'Post about this',
      'Save link (in 8 public collections)',
      'More options',
    ]);
  });

  it('reads the tags from the first time the card is on screen, and keeps them after', () => {
    const props = { uri: URI, tagsLabel: 'Tags on this song' };
    const { rerender } = render(<ResourceActions {...props} isOnScreen={false} />);
    expect(mocks.tagsEnabled.at(-1)).toBe(false);

    rerender(<ResourceActions {...props} isOnScreen />);
    expect(mocks.tagsEnabled.at(-1)).toBe(true);

    rerender(<ResourceActions {...props} isOnScreen={false} />);
    expect(mocks.tagsEnabled.at(-1)).toBe(true);
  });

  it('puts Play on on its own line above the footer, leaving the post’s tags and buttons as they are', () => {
    render(
      <ResourceActions
        uri={URI}
        tagsLabel="Tags on this song"
        linkUrl={LINK}
        playOn={<button type="button">Play on Spotify</button>}
      />,
    );

    const playerRow = screen.getByTestId('resource-player-row');
    expect(playerRow).toHaveTextContent('Play on Spotify');
    expect(playerRow.nextElementSibling).toBe(screen.getByTestId('resource-footer'));
    expect(screen.getByTestId('resource-action-row').firstElementChild).toBe(
      screen.getByTestId('resource-tags-button'),
    );
  });

  it('keeps the buttons on one row at their width beside the tags from md, like the post’s', () => {
    renderActions(8);

    const row = screen.getByTestId('resource-action-row');
    // The tags wrap instead: from md the row neither wraps nor shrinks; in a narrow grid cell it is stacked and may wrap.
    expect(row).toHaveClass('md:flex-nowrap', 'md:shrink-0', '@max-xl/grid:flex-wrap!');
    expect(row).not.toHaveClass('md:flex-wrap');
    expect(row).not.toHaveClass('md:shrink');
    expect(screen.getByTestId('resource-tag-bar-stub').nextElementSibling).toBe(row);
  });

  it('closes up the buttons on a narrow card, so ⋯ stays on their row', () => {
    renderActions(8);

    // Container queries on the footer's own width: a phone's card, a card in a quoted post.
    expect(screen.getByTestId('resource-actions')).toHaveClass('@container/resource-actions');
    expect(screen.getByTestId('resource-action-row')).toHaveClass(
      '@max-sm/resource-actions:gap-1.5',
      '@max-sm/resource-actions:[&>*]:px-2.5!',
      '@max-2xs/resource-actions:gap-1',
      '@max-2xs/resource-actions:[&>*]:gap-1!',
      '@max-2xs/resource-actions:[&>*]:px-2!',
      '@max-action-row-tight/resource-actions:[&>*]:px-1.5!',
      '@max-action-row-tiny/resource-actions:gap-0.5',
      '@max-action-row-min/resource-actions:[&>*]:gap-0.5!',
      '@max-action-row-min/resource-actions:[&>*]:px-1!',
    );
  });

  it('gives the tag bar the link and the tags on the same thing’s other links, and adds no row', () => {
    const otherTagList = [{ label: 'rock', taggers: ['b'], count: 1, isComplete: true, sources: [] }];
    render(<ResourceActions uri={URI} tagsLabel="Tags on this song" otherTagList={otherTagList} size="large" />);

    // The bar merges them into its one list: an own chip counts across services, the rest are secondary.
    const bar = screen.getByTestId('resource-tag-bar-stub');
    expect(bar).toHaveAttribute('data-other-tags', 'rock');
    expect(bar).toHaveAttribute('data-uri', URI);
    const zone = screen.getByTestId('resource-actions');
    expect(zone.children).toHaveLength(1);
    expect(zone.firstElementChild).toBe(screen.getByTestId('resource-footer'));
  });

  it('gives the tag bar a catalogue card’s labels as suggestions, the card’s unless given', () => {
    // A Wikidata card nobody shared, as Pinakes' search lists it and by-uri opens it: no refs, its labels
    const catalogueCard: TPinakesResourceDetail = {
      ...videoFixture,
      uri: 'https://en.wikipedia.org/wiki/Douglas_Adams',
      refs: [],
      also_on: [],
      group: null,
      collections: 0,
      labels: ['science-fiction', 'humourist'],
    };
    const { unmount } = render(<ResourceActions uri={catalogueCard.uri} tagsLabel="Tags" card={catalogueCard} />);
    expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute('data-suggested', 'science-fiction,humourist');
    unmount();

    // The resource page passes them without its card
    const { rerender } = render(
      <ResourceActions uri={catalogueCard.uri} tagsLabel="Tags" labels={['writer']} size="large" />,
    );
    expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute('data-suggested', 'writer');

    // None while the page still reads the other links' tags: they would take the suggestions' places
    rerender(
      <ResourceActions
        uri={catalogueCard.uri}
        tagsLabel="Tags"
        labels={['writer']}
        size="large"
        isOtherTagListLoading
      />,
    );
    expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute('data-suggested', 'none');
  });

  it('offers a card’s labels only once its other links’ tags are read, as on a card in a feed', () => {
    const linked: TPinakesResourceDetail = {
      ...videoFixture,
      also_on: [{ id: 'deezer-id', uri: 'https://www.deezer.com/artist/27', site: 'Deezer' }],
      labels: ['writer'],
    };
    mocks.otherReads = [{ link: { uri: 'https://www.deezer.com/artist/27', name: 'Deezer' }, tags: [tag('rock')] }];
    mocks.otherLoading = true;
    const { rerender } = render(<ResourceActions uri={linked.uri} tagsLabel="Tags" card={linked} />);
    expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute('data-suggested', 'none');

    mocks.otherLoading = false;
    rerender(<ResourceActions uri={linked.uri} tagsLabel="Tags" card={linked} />);
    expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute('data-suggested', 'writer');
  });

  describe('a card in a feed: the tags on its other links, as on the resource page', () => {
    // OK Computer's MusicBrainz release group (Pinakes, 2026-11-13), as a post writes it: its Also on has
    // the group's tagged members by canonical link, and derived links nobody tagged.
    const MB = 'https://musicbrainz.org/release-group/b1392450-e666-3926-a536-22c65f834433';
    const WRITTEN = `${MB}?tab=overview`;
    const SPOTIFY = 'https://open.spotify.com/album/6dVIqQ8qmQ5GBnJ9shOYGE';
    const APPLE = 'https://music.apple.com/album/1097861387';
    const APPLE_REF = 'https://music.apple.com/us/album/ok-computer/1097861387';
    const DEEZER = 'https://www.deezer.com/album/14879699';
    const OK_COMPUTER: TPinakesResourceDetail = {
      ...videoFixture,
      id: 'e5cb1c655abb4b858e143a38c30ae2ab',
      uri: MB,
      site: 'MusicBrainz',
      refs: [MB],
      aliases: [],
      group: { id: '5a0742e3af4674075c34cafa6bc846c1', size: 4 },
      also_on: [
        { id: 'deezer-id', uri: DEEZER, site: 'Deezer' },
        { id: 'apple-id', uri: APPLE, site: 'Apple Music' },
        { id: 'spotify-id', uri: SPOTIFY, site: 'Spotify' },
        // Listed twice (a second entry for the same service), and the card's own link: read once, never as another's.
        { id: 'spotify-id', uri: SPOTIFY, site: 'Spotify' },
        { id: 'self', uri: MB, site: 'MusicBrainz' },
        // Derived links nobody tagged, an exact one and a match by metadata ("maybe"): never read.
        {
          uri: 'https://radiohead.bandcamp.com/album/ok-computer',
          site: 'Bandcamp',
          derived: true,
          via: 'musicbrainz',
        },
        { uri: 'https://tidal.com/album/58990510', site: 'TIDAL', derived: true, kind: 'maybe', via: 'musicbrainz' },
      ],
    };
    const target = { uri: MB, spellings: [WRITTEN] };
    const renderCard = (props: Partial<React.ComponentProps<typeof ResourceActions>> = {}) =>
      render(
        <ResourceActions
          uri={target.uri}
          spellings={target.spellings}
          tagsLabel="Tags on this album"
          card={OK_COMPUTER}
          {...props}
        />,
      );
    // The links the last render read (none when it read none).
    const lastOtherRead = () => mocks.otherLinkReads.at(-1) ?? { links: [], options: undefined };
    const userTag = (label: string, taggers: string[], relationship = false): NexusTag => ({
      label,
      taggers,
      taggers_count: taggers.length,
      relationship,
      tag_uri: null,
    });

    it('reads its tagged Also on links with its own tags, only in their `by_ids` batch window, and merges them in', () => {
      mocks.tags.tags = [userTag('radiohead', ['a'])];
      mocks.otherReads = [
        { link: { uri: SPOTIFY, name: 'Spotify' }, tags: [userTag('album', ['b', 'c']), userTag('rock', ['b'])] },
        { link: { uri: DEEZER, name: 'Deezer' }, tags: [userTag('rock', ['d'])] },
      ];
      renderCard();

      expect(lastOtherRead().links).toEqual([
        { uri: DEEZER, name: 'Deezer' },
        { uri: APPLE, name: 'Apple Music' },
        { uri: SPOTIFY, name: 'Spotify' },
      ]);
      expect(lastOtherRead().options).toEqual({ byIdsOnly: true });
      // The resource page's one list (`mergeOtherLinkTags`): rock 2 (b and d) on two links before album 2 on one.
      expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute('data-other-tags', 'rock,album');
      // The group is never asked for: only a group another reader already read is used.
      expect(mocks.groupArgs.at(-1)).toEqual([OK_COMPUTER.group!.id, { cachedOnly: true }]);
    });

    it('reads the refs Pinakes gives with each Also on member on a cold card: no group read, no request of its own', () => {
      const DISCOGS = 'https://www.discogs.com/master/21491';
      const DISCOGS_REF = 'https://www.discogs.com/master/21491-Radiohead-OK-Computer';
      const cold: TPinakesResourceDetail = {
        ...OK_COMPUTER,
        also_on: [
          ...OK_COMPUTER.also_on.map((entry) => (entry.uri === APPLE ? { ...entry, refs: [APPLE_REF] } : entry)),
          { id: 'discogs-id', uri: DISCOGS, site: 'Discogs', refs: [DISCOGS_REF] },
        ],
      };
      mocks.group = { data: null, isLoading: false };
      renderCard({ card: cold });

      // In the first render its own read is enabled in, with the `by_ids`-only read: one batch window.
      expect(mocks.otherLinkReads[0].links.map((link) => link.uri)).toEqual([
        DEEZER,
        APPLE_REF,
        APPLE,
        SPOTIFY,
        DISCOGS_REF,
        DISCOGS,
      ]);
      expect(lastOtherRead().options).toEqual({ byIdsOnly: true });
      // Its own tags are still read and written on its own link and spellings alone.
      expect(mocks.tagsUri).toBe(MB);
      expect(mocks.tagsOptions.at(-1)).toMatchObject({ spellings: [WRITTEN] });
    });

    it('reads the members’ own refs too when the group was already read (the resource page’s), in the page’s order', () => {
      mocks.group = {
        data: {
          id: OK_COMPUTER.group!.id,
          curated: false,
          keys: [],
          members: [
            { ...OK_COMPUTER, also_on: [] },
            { ...videoFixture, id: 'apple-id', uri: APPLE, refs: [APPLE_REF], site: 'Apple Music' },
            { ...videoFixture, id: 'spotify-id', uri: SPOTIFY, refs: [SPOTIFY], site: 'Spotify' },
          ],
        },
        isLoading: false,
      };
      renderCard();

      expect(lastOtherRead().links.map((link) => link.uri)).toEqual([APPLE_REF, APPLE, SPOTIFY, DEEZER]);
    });

    it('reads nothing before it is first on screen, then its other links in the same render as its own tags', () => {
      const { rerender } = renderCard({ isOnScreen: false });
      expect(lastOtherRead().links).toEqual([]);
      expect(mocks.tagsEnabled.at(-1)).toBe(false);

      // Its own read starts and is under way, the group already read is still looked up: the other
      // links go in the same batch window, not one more batch after the own answer.
      mocks.tags.isLoading = true;
      mocks.group = { data: undefined, isLoading: true };
      rerender(<ResourceActions {...target} tagsLabel="Tags on this album" card={OK_COMPUTER} isOnScreen />);
      expect(mocks.tagsEnabled.at(-1)).toBe(true);
      expect(lastOtherRead().links.map((link) => link.uri)).toEqual([DEEZER, APPLE, SPOTIFY]);
      expect(lastOtherRead().options).toEqual({ byIdsOnly: true });
    });

    it('keeps reading and writing the tags on its own link and spellings, never on the other links', () => {
      renderCard();

      expect(mocks.tagsUri).toBe(MB);
      expect(mocks.tagsOptions.at(-1)).toMatchObject({ spellings: [WRITTEN] });
      expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute('data-uri', MB);
    });

    it('reads no other links without a card, and the page’s own list wins', () => {
      const otherTagList = [{ label: 'jazz', taggers: ['b'], count: 1, isComplete: true, sources: [] }];
      render(<ResourceActions uri={URI} tagsLabel="Tags on this song" otherTagList={otherTagList} size="large" />);

      expect(mocks.otherLinkReads.every(({ links }) => links.length === 0)).toBe(true);
      expect(mocks.groupArgs.at(-1)?.[0]).toBeUndefined();
      expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute('data-other-tags', 'jazz');
    });
  });

  it('shows the tags label only as the tag list’s name and the Tags button’s tooltip', () => {
    renderActions();

    expect(screen.getByRole('group', { name: 'Tags on this song' })).toBeInTheDocument();
    expect(screen.queryByText('Tags on this song')).not.toBeInTheDocument();
    expect(screen.getByTestId('resource-tags-button')).toHaveAttribute('title', 'Tags on this song (3)');
  });

  it('gives every button the post’s action style and has no bookmark button of its own', () => {
    renderActions();

    for (const button of within(screen.getByTestId('resource-action-row')).getAllByRole('button')) {
      expect(button).toHaveAttribute('data-variant', 'secondary');
      expect(button).toHaveClass('shadow-xs');
    }
    expect(screen.queryByRole('button', { name: /bookmark/i })).not.toBeInTheDocument();
  });

  it('fills every pill with the card colour, so it shows on the card’s muted surface like the post’s does', () => {
    renderActions(8);

    const row = screen.getByTestId('resource-action-row');
    expect(row.children).toHaveLength(5);
    for (const pill of Array.from(row.children)) {
      expect(pill).toHaveClass('bg-card', 'hover:bg-card/70');
      expect(pill).not.toHaveClass('bg-secondary', 'hover:bg-accent');
    }
  });

  it('keeps the post’s own pills on the page’s large card, which has the post card’s surface', () => {
    render(<ResourceActions uri={URI} collectionsCount={8} tagsLabel="Tags on this song" size="large" />);

    for (const button of within(screen.getByTestId('resource-action-row')).getAllByRole('button')) {
      expect(button).toHaveAttribute('data-variant', 'secondary');
      expect(button).toHaveClass('shadow-xs');
      expect(button).not.toHaveClass('bg-card');
    }
  });

  it('keeps the post’s own pills on a card that is the item itself, on the post card’s surface', () => {
    render(
      <ResourceSurfaceProvider surface="card">
        <ResourceActions uri={URI} collectionsCount={8} tagsLabel="Tags on this song" />
      </ResourceSurfaceProvider>,
    );

    const row = screen.getByTestId('resource-action-row');
    expect(row.children).toHaveLength(5);
    for (const pill of Array.from(row.children)) {
      expect(pill).toHaveClass('bg-action-pill', 'shadow-xs');
      expect(pill).not.toHaveClass('bg-card');
    }
  });

  describe('tags', () => {
    it.each([
      ['the labels Nexus returned', { tags: [tag('a'), tag('b')] }, '2'],
      ['none', { tags: [] }, '0'],
      [
        '20+ at the read limit',
        { tags: Array.from({ length: 20 }, (_, index) => tag(`t${index}`)), isAtReadLimit: true },
        '20+',
      ],
    ])('counts %s', (_name, state, shown) => {
      Object.assign(mocks.tags, state);
      renderActions();

      const button = screen.getByTestId('resource-tags-button');
      expect(button).toHaveTextContent(shown);
      expect(button).toHaveAccessibleName(`Tags on this song (${shown})`);
    });

    it.each([
      ['loading', { isLoading: true, tags: [] }],
      ['failed', { isError: true, tags: [] }],
    ])('shows no number while %s', (_name, state) => {
      Object.assign(mocks.tags, state);
      renderActions();

      const button = screen.getByTestId('resource-tags-button');
      expect(button).toHaveTextContent('');
      expect(button).toHaveAccessibleName('Tags on this song');
    });

    it('shows every tag and the tag input, and a few again on a second click', () => {
      renderActions();
      const tags = screen.getByTestId('resource-tag-bar-stub');
      const button = screen.getByTestId('resource-tags-button');
      expect(tags).toHaveAttribute('data-expanded', 'false');
      expect(button).toHaveAttribute('aria-expanded', 'false');

      fireEvent.click(button);

      expect(tags).toHaveAttribute('data-expanded', 'true');
      expect(button).toHaveAttribute('aria-expanded', 'true');

      fireEvent.click(button);

      expect(tags).toHaveAttribute('data-expanded', 'false');
      expect(button).toHaveAttribute('aria-expanded', 'false');

      fireEvent.click(button);

      expect(tags).toHaveAttribute('data-expanded', 'true');
      expect(button).toHaveAttribute('aria-expanded', 'true');
    });

    it('points the Tags button at the tag list it expands', () => {
      renderActions();

      const tags = screen.getByTestId('resource-tag-bar-stub');
      expect(tags.id).not.toBe('');
      expect(screen.getByTestId('resource-tags-button')).toHaveAttribute('aria-controls', tags.id);
    });

    it('moves the buttons down beside the expanded tags from md, like the post’s', () => {
      renderActions();
      const footer = screen.getByTestId('resource-footer');
      expect(footer).toHaveClass('md:items-start');
      expect(footer).not.toHaveClass('md:items-end');

      fireEvent.click(screen.getByTestId('resource-tags-button'));

      expect(footer).toHaveClass('md:items-end');
      expect(footer).not.toHaveClass('md:items-start');
    });

    it('shows the tags signed out too, like the post’s (the input asks to sign in itself)', () => {
      mocks.isSignedIn = false;
      renderActions();

      fireEvent.click(screen.getByTestId('resource-tags-button'));

      expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute('data-expanded', 'true');
      expect(mocks.signInRequests).toBe(0);
    });
  });

  describe('reply', () => {
    it('opens the post’s reply dialog on the external resource, without a number', () => {
      renderActions();

      const button = screen.getByRole('button', { name: 'Reply to this external resource' });
      expect(button).toHaveTextContent('');
      expect(screen.queryByTestId('reply-dialog')).not.toBeInTheDocument();

      fireEvent.click(button);

      expect(screen.getByTestId('reply-dialog')).toHaveAttribute('data-resource-uri', URI);
      fireEvent.click(screen.getByRole('button', { name: 'Close reply' }));
      expect(screen.queryByTestId('reply-dialog')).not.toBeInTheDocument();
    });

    it('shows how many posts reply to the link, as Nexus counts them with its tags', () => {
      mocks.counts = { resourceId: 'r1', replies: 4, embeds: 2, collections: 1 };
      renderActions();

      expect(mocks.countsUri).toBe(URI);
      const button = screen.getByRole('button', { name: 'Reply to this external resource (4 replies)' });
      expect(button).toHaveTextContent('4');
    });

    it.each([
      ['Nexus has no record of the link', null],
      ['Nexus counts none', { resourceId: 'r1', replies: 0, embeds: 0 }],
    ])('shows 0 replies and 0 posts about it when %s, as a post shows its 0s', (_name, counts) => {
      mocks.counts = counts;
      renderActions();

      expect(screen.getByRole('button', { name: 'Reply to this external resource (0 replies)' })).toHaveTextContent(
        '0',
      );
      expect(screen.getByRole('button', { name: /^Post about this \(0 posts embed it\)/ })).toHaveTextContent('0');
    });

    it('shows no number on Reply and Post about this when Nexus does not serve their counts', () => {
      // A `by-uri` answer without the `*_count` fields: the record exists, its counts are unknown.
      mocks.counts = { resourceId: 'r1' };
      renderActions();

      expect(screen.getByRole('button', { name: 'Reply to this external resource' })).toHaveTextContent('');
      expect(screen.getByTestId('resource-post-button')).toHaveTextContent('');
    });

    it('takes the page thread’s count over Nexus’ and tells it the reply the dialog wrote', () => {
      mocks.counts = { resourceId: 'r1', replies: 4 };
      const onReplySubmitted = vi.fn();
      render(
        <ResourceActions
          uri={URI}
          tagsLabel="Tags on this song"
          size="large"
          replyCount={5}
          onReplySubmitted={onReplySubmitted}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Reply to this external resource (5 replies)' }));
      fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));

      expect(onReplySubmitted).toHaveBeenCalledWith('me:reply1');
    });

    it('is disabled for a URI a reply cannot name as its parent (a pubky:// resource)', () => {
      render(<ResourceActions uri={PUBKY_URI} tagsLabel="Tags on this deck" />);

      expect(screen.queryByRole('button', { name: 'Reply to this external resource' })).not.toBeInTheDocument();
      const button = screen.getByRole('button', { name: 'Replies to this external resource are not supported' });
      expect(button).toBeDisabled();
      fireEvent.click(button);
      expect(screen.queryByTestId('reply-dialog')).not.toBeInTheDocument();
    });

    it('asks to sign in instead when signed out', () => {
      mocks.isSignedIn = false;
      renderActions();

      fireEvent.click(screen.getByRole('button', { name: 'Reply to this external resource' }));

      expect(screen.queryByTestId('reply-dialog')).not.toBeInTheDocument();
      expect(mocks.signInRequests).toBe(1);
    });

    it('hands the reply to its owner’s dialog when it has one, opening none of its own', () => {
      const onReply = vi.fn();
      render(<ResourceActions uri={URI} postUri={LINK} tagsLabel="Tags on this song" onReply={onReply} />);

      fireEvent.click(screen.getByRole('button', { name: 'Reply to this external resource' }));

      expect(onReply).toHaveBeenCalledWith(URI);
      expect(screen.queryByTestId('reply-dialog')).not.toBeInTheDocument();
    });

    it('asks to sign in instead of handing the reply to its owner when signed out', () => {
      mocks.isSignedIn = false;
      const onReply = vi.fn();
      render(<ResourceActions uri={URI} postUri={LINK} tagsLabel="Tags on this song" onReply={onReply} />);

      fireEvent.click(screen.getByRole('button', { name: 'Reply to this external resource' }));

      expect(onReply).not.toHaveBeenCalled();
      expect(mocks.signInRequests).toBe(1);
    });

    it('hands Post about this to its owner’s composer when it has one, opening none of its own', () => {
      const onPost = vi.fn();
      render(<ResourceActions uri={URI} postUri={LINK} tagsLabel="Tags on this song" onPost={onPost} />);

      fireEvent.click(screen.getByRole('button', { name: 'Post about this' }));

      expect(onPost).toHaveBeenCalledWith(LINK);
      expect(screen.queryByTestId('new-post-dialog')).not.toBeInTheDocument();
    });

    it('replies on the resource page too, the resource being the parent', () => {
      render(<ResourceActions uri={URI} postUri={LINK} tagsLabel="Tags on this song" linkUrl={LINK} size="large" />);

      fireEvent.click(screen.getByRole('button', { name: 'Reply to this external resource' }));

      expect(screen.getByTestId('reply-dialog')).toHaveAttribute('data-resource-uri', URI);
    });
  });

  describe('collections', () => {
    it.each([
      [8, '8'],
      [0, null],
      [null, null],
      [undefined, null],
    ])('shows the public count %s as %s', (count, shown) => {
      renderActions(count);

      const button = screen.getByRole('button', { name: /^Save link/ });
      if (shown) expect(screen.getByTestId('resource-collections-count')).toHaveTextContent(shown);
      else {
        expect(screen.queryByTestId('resource-collections-count')).not.toBeInTheDocument();
        expect(button).toHaveAccessibleName('Save link');
        expect(button).toHaveClass('w-10');
      }
    });

    it('names one public collection in the singular', () => {
      renderActions(1);
      expect(screen.getByRole('button', { name: 'Save link (in 1 public collection)' })).toBeInTheDocument();

      renderActions(2);
      expect(screen.getByRole('button', { name: 'Save link (in 2 public collections)' })).toBeInTheDocument();
    });

    it('shows Nexus’ count of the collections holding the link over Pinakes’', () => {
      mocks.counts = { resourceId: 'r1', collections: 2 };
      renderActions(8);

      expect(screen.getByTestId('resource-collections-count')).toHaveTextContent('2');
    });

    it.each([
      ['in an own collection', { inOwnCollection: true, count: 0 }, 'saved'],
      ['only in public collections', { inOwnCollection: false, count: 3 }, 'collected'],
      ['nowhere', { inOwnCollection: false, count: 0 }, 'default'],
    ])('reads as the post’s save state when %s', (_name, state, iconState) => {
      mocks.collectionTargets.collections[0].isSaved = state.inOwnCollection;
      renderActions(state.count);

      const trigger = screen.getByRole('button', { name: /^Save link/ });
      expect(trigger.querySelector('[data-cy="post-save-trigger-icon"]')).toHaveAttribute('data-state', iconState);
    });

    it('reads the bookmark only while the picker is open, and shows it as saved there', async () => {
      mocks.bookmark.isBookmarked = true;
      renderActions();

      expect(mocks.bookmarkActive).not.toContain(true);

      openMenu(/^Save link/);

      await screen.findByText('Bookmarks');
      expect(mocks.bookmarkActive.at(-1)).toBe(true);
      const trigger = screen.getByTestId('resource-collections-button');
      expect(trigger.querySelector('[data-cy="post-save-trigger-icon"]')).toHaveAttribute('data-state', 'saved');
    });

    it('targets the link as the collection item and edits it as a resource', async () => {
      renderActions();

      expect(mocks.collectionParams?.itemUris).toEqual([URI]);
      await mocks.collectionParams?.commitToggle('me:c1', true);
      expect(PostController.commitUpdateCollectionResource).toHaveBeenCalledWith({
        collectionId: 'me:c1',
        uri: URI,
        shouldAdd: true,
      });
    });

    it('counts a collection holding another spelling of the link, and takes every spelling out', async () => {
      const share = `${URI}?si=share`;
      render(<ResourceActions uri={URI} spellings={[share]} tagsLabel="Tags on this song" linkUrl={LINK} />);

      expect(mocks.collectionParams?.itemUris).toEqual([URI, share]);
      await mocks.collectionParams?.commitToggle('me:c1', false);
      expect(PostController.commitUpdateCollectionResource).toHaveBeenCalledWith({
        collectionId: 'me:c1',
        uri: URI,
        shouldAdd: false,
        spellings: [share],
      });
    });

    it('hands a canonical link that is no web link (isbn:) to the collection write with its spellings', async () => {
      const isbn = 'isbn:9780141439518';
      render(<ResourceActions uri={isbn} spellings={[LINK]} tagsLabel="Tags on this book" linkUrl={LINK} />);

      await mocks.collectionParams?.commitToggle('me:c1', true);
      // `commitUpdateCollectionResource` writes the first spelling a collection can hold.
      expect(PostController.commitUpdateCollectionResource).toHaveBeenCalledWith({
        collectionId: 'me:c1',
        uri: isbn,
        shouldAdd: true,
        spellings: [LINK],
      });
    });

    it('opens the viewer’s bookmark and collections', async () => {
      renderActions(8);

      openMenu(/^Save link/);

      await waitFor(() => expect(screen.getByText('Workout')).toBeInTheDocument());
      fireEvent.click(screen.getByText('Workout'));
      expect(mocks.collectionTargets.toggleCollection).toHaveBeenCalledWith('me:c1');
      fireEvent.click(screen.getByText('Bookmarks'));
      expect(mocks.bookmark.toggle).toHaveBeenCalledTimes(1);
    });

    it('marks the bookmark row when bookmarked and holds it while the bookmark loads', async () => {
      mocks.bookmark.isBookmarked = true;
      mocks.bookmark.isLoading = true;
      renderActions();

      openMenu(/^Save link/);

      const row = (await screen.findByText('Bookmarks')).closest('[data-cy="post-save-bookmarks-option"]');
      expect(row).toHaveAttribute('data-disabled');
    });

    it('asks to sign in instead of opening when signed out', () => {
      mocks.isSignedIn = false;
      renderActions();

      openMenu(/^Save link/);

      expect(screen.queryByText('Workout')).not.toBeInTheDocument();
      expect(mocks.signInRequests).toBeGreaterThan(0);
    });
  });

  describe('post about this', () => {
    it('opens the new-post composer with the link, without a number', () => {
      renderActions();
      expect(screen.queryByTestId('new-post-dialog')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Post about this' })).toHaveTextContent('');

      fireEvent.click(screen.getByRole('button', { name: 'Post about this' }));

      expect(screen.getByTestId('new-post-dialog')).toHaveTextContent(URI);
      expect(mocks.dialog).toHaveBeenLastCalledWith(expect.objectContaining({ open: true, initialContent: URI }));
    });

    it('posts about the web link it is given when the tagged link is not one', () => {
      render(<ResourceActions uri="isbn:9780140328721" postUri={URI} tagsLabel="Tags on this book" />);

      fireEvent.click(screen.getByRole('button', { name: 'Post about this' }));

      expect(mocks.dialog).toHaveBeenLastCalledWith(expect.objectContaining({ open: true, initialContent: URI }));
    });

    it('shows how many posts embed the link when Nexus counts them', () => {
      mocks.counts = { resourceId: 'r1', embeds: 3 };
      renderActions();

      expect(screen.getByRole('button', { name: 'Post about this (3 posts embed it)' })).toHaveTextContent('3');
    });

    it('is disabled for a resource with no web link', () => {
      render(<ResourceActions uri="isbn:9780140328721" postUri={null} tagsLabel="Tags on this book" />);

      const button = screen.getByRole('button', { name: 'Post about this' });
      expect(button).toBeDisabled();
      fireEvent.click(button);
      expect(screen.queryByTestId('new-post-dialog')).not.toBeInTheDocument();
    });

    it('asks to sign in when signed out', () => {
      mocks.isSignedIn = false;
      renderActions();

      fireEvent.click(screen.getByRole('button', { name: 'Post about this' }));

      expect(screen.queryByTestId('new-post-dialog')).not.toBeInTheDocument();
      expect(mocks.signInRequests).toBe(1);
    });
  });

  describe('inside a post being written (a composer’s preview, a dialog’s quoted post)', () => {
    const renderWriting = () =>
      render(
        <PostPreviewNavigableProvider navigable={false}>
          <ResourceActions uri={URI} tagsLabel="Tags on this song" />
        </PostPreviewNavigableProvider>,
      );

    it.each([true, false])(
      'shows Reply and Post about this disabled with their counts, opening no other composer (signed in: %s)',
      (isSignedIn) => {
        mocks.isSignedIn = isSignedIn;
        mocks.counts = { resourceId: 'r1', replies: 2, embeds: 3 };
        renderWriting();

        const reply = screen.getByRole('button', {
          name: 'Reply to this external resource: not available while writing a post (2 replies)',
        });
        const postAbout = screen.getByRole('button', {
          name: 'Post about this: not available while writing a post (3 posts embed it)',
        });
        expect(reply).toBeDisabled();
        expect(reply).toHaveTextContent('2');
        expect(postAbout).toBeDisabled();
        expect(postAbout).toHaveTextContent('3');

        fireEvent.click(reply);
        fireEvent.click(postAbout);
        expect(screen.queryByTestId('reply-dialog')).not.toBeInTheDocument();
        expect(screen.queryByTestId('new-post-dialog')).not.toBeInTheDocument();
        expect(mocks.signInRequests).toBe(0);
      },
    );

    it('keeps Tags, Save and ⋯ usable', () => {
      renderWriting();

      expect(screen.getByTestId('resource-tags-button')).toBeEnabled();
      expect(screen.getByRole('button', { name: /^Save link/ })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'More options' })).toBeEnabled();
    });
  });

  describe('more', () => {
    const menuLabels = () => screen.getAllByRole('menuitem').map((item) => item.textContent);

    it('copies its link and copies its title, signed out too', async () => {
      mocks.isSignedIn = false;
      renderActions();

      openMenu('More options');

      await waitFor(() => expect(menuLabels()).toEqual(['Copy link', 'Copy link to page', 'Copy title']));
      expect(mocks.signInRequests).toBe(0);
    });

    it('copies the web link and the title', async () => {
      renderActions();

      openMenu('More options');
      fireEvent.click(await screen.findByText('Copy link'));
      await waitFor(() => expect(mocks.shareUrl).toHaveBeenCalledWith(LINK));

      openMenu('More options');
      fireEvent.click(await screen.findByText('Copy title'));
      await waitFor(() => expect(mocks.copyToClipboard).toHaveBeenCalledWith('Bohemian Rhapsody'));
      expect(mocks.copyTitles).toContain('Title copied');
    });

    it('copies the link to the resource’s page on Pubky, as a post’s menu copies the post’s', async () => {
      renderActions();

      openMenu('More options');
      fireEvent.click(await screen.findByText('Copy link to page'));

      await waitFor(() =>
        expect(mocks.shareUrl).toHaveBeenCalledWith(
          `${window.location.origin}/resource?${new URLSearchParams({ uri: URI }).toString()}`,
        ),
      );
    });

    it('copies the URI without a web link, and has no title item without a title', async () => {
      render(<ResourceActions uri="isbn:9780140328721" tagsLabel="Tags on this book" linkUrl={null} />);

      openMenu('More options');

      await waitFor(() => expect(menuLabels()).toEqual(['Copy link', 'Copy link to page']));
      fireEvent.click(screen.getByText('Copy link'));
      await waitFor(() => expect(mocks.shareUrl).toHaveBeenCalledWith('isbn:9780140328721'));
    });

    it('adds the extra entries after its own, in the menu’s variant', async () => {
      const extra = vi.fn(({ variant }: { variant: string }) => <div role="menuitem">{`Also on (${variant})`}</div>);
      render(<ResourceActions uri={URI} tagsLabel="Tags on this song" linkUrl={LINK} extraMenuContent={extra} />);

      openMenu('More options');

      await waitFor(() =>
        expect(menuLabels()).toEqual(['Copy link', 'Copy link to page', `Also on (${MENU_VARIANT.DROPDOWN})`]),
      );
    });

    it('lists the other services last, one row per service under "Also on", in a menu that scrolls', async () => {
      render(
        <ResourceActions
          uri={URI}
          tagsLabel="Tags on this song"
          linkUrl={LINK}
          title="Bohemian Rhapsody"
          extraMenuContent={({ variant, closeMenu }) => (
            <ResourceAlsoOn alsoOn={dedupeAlsoOn(videoFixture.also_on)} variant={variant} closeMenu={closeMenu} />
          )}
        />,
      );

      openMenu('More options');

      const menu = await screen.findByRole('menu');
      expect(menuLabels()).toEqual([
        'Copy link',
        'Copy link to page',
        'Copy title',
        'TIDAL',
        'Apple Music',
        'YouTube',
        'MusicBrainz',
        'Deezer',
        'Spotify',
      ]);
      expect(within(menu).getByRole('group', { name: 'Also on' })).toBeInTheDocument();
      expect(menu).toHaveClass('overflow-y-auto');
    });

    it('opens as a bottom sheet on a phone', async () => {
      mocks.isMobile = true;
      renderActions();

      fireEvent.click(screen.getByRole('button', { name: 'More options' }));

      const sheet = await screen.findByRole('dialog');
      expect(within(sheet).getByRole('button', { name: 'Copy title' })).toBeInTheDocument();
      expect(within(sheet).getByText('External resource actions')).toHaveClass('sr-only');
    });

    it('gives the extra entries the sheet variant and a way to close the sheet', async () => {
      mocks.isMobile = true;
      const extra = vi.fn(({ variant, closeMenu }: { variant: string; closeMenu: () => void }) => (
        <button type="button" onClick={closeMenu}>{`Also on (${variant})`}</button>
      ));
      render(<ResourceActions uri={URI} tagsLabel="Tags on this song" linkUrl={LINK} extraMenuContent={extra} />);

      fireEvent.click(screen.getByRole('button', { name: 'More options' }));
      const sheet = await screen.findByRole('dialog');
      fireEvent.click(within(sheet).getByRole('button', { name: `Also on (${MENU_VARIANT.SHEET})` }));

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('lists the other services in the sheet as links, which close it once followed', async () => {
      mocks.isMobile = true;
      render(
        <ResourceActions
          uri={URI}
          tagsLabel="Tags on this song"
          linkUrl={LINK}
          extraMenuContent={({ variant, closeMenu }) => (
            <ResourceAlsoOn alsoOn={dedupeAlsoOn(videoFixture.also_on)} variant={variant} closeMenu={closeMenu} />
          )}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: 'More options' }));
      const sheet = await screen.findByRole('dialog');
      expect(sheet).toHaveClass('overflow-y-auto');
      const group = within(sheet).getByRole('group', { name: 'Also on' });
      fireEvent.click(within(group).getByRole('link', { name: 'TIDAL' }));

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });
  });

  describe('a series date’s tags: this date or all dates', () => {
    const DATE: TPinakesResourceDetail = meetupDateFixture;
    const FEED = {
      id: '51ee469240e25fe6a378dc8d317e3f89',
      uri: 'https://www.meetup.com/bitcoin-meetup-switzerland/events/ical/',
    };
    const SCOPE_LABEL = /^Tags for this date or for all dates/;
    const renderDate = (props: Partial<React.ComponentProps<typeof ResourceActions>> = {}) =>
      render(
        <ResourceActions
          uri={DATE.uri}
          spellings={DATE.aliases}
          tagsLabel="Tags on this event"
          card={DATE}
          {...props}
        />,
      );
    const lastOtherLinks = () => mocks.otherLinkReads.at(-1)!;
    const pickScope = (name: string) => {
      openMenu(SCOPE_LABEL);
      fireEvent.click(screen.getByRole('menuitemradio', { name: new RegExp(name, 'i') }));
    };

    beforeEach(() => {
      mocks.feed = { feed: FEED, isLoading: false };
    });

    it('offers no suggested tags on a series date, whose tag bar may write on its feed', () => {
      renderDate({ card: { ...DATE, labels: ['meetup'] } });
      expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute('data-suggested', 'none');
    });

    it('shows no switch for an event with no feed, nor for a card that is no event', () => {
      mocks.feed = { feed: null, isLoading: false };
      const { unmount } = renderDate();
      expect(screen.queryByRole('button', { name: SCOPE_LABEL })).toBeNull();
      expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute('data-scope', 'none');
      unmount();

      mocks.feed = { feed: FEED, isLoading: false };
      const video: TPinakesResourceDetail = videoFixture;
      render(<ResourceActions uri={video.uri} tagsLabel="Tags on this video" card={video} />);
      expect(mocks.feedArgs.at(-1)?.[0]).toBeNull();
    });

    it('starts on this date: the tags on the date’s link, the feed’s tags read with its other links as “all dates”', () => {
      renderDate();

      const trigger = screen.getByRole('button', { name: SCOPE_LABEL });
      expect(trigger).toHaveTextContent('This date');
      expect(trigger).toHaveAccessibleName('Tags for this date or for all dates: This date');
      expect(mocks.feedArgs.at(-1)).toEqual([DATE, { enabled: true, links: [DATE.uri, ...DATE.aliases] }]);
      expect(mocks.tagsUri).toBe(DATE.uri);
      expect(mocks.tagsOptions.at(-1)).toMatchObject({ spellings: DATE.aliases });
      expect(lastOtherLinks()).toEqual({ links: [{ uri: FEED.uri, name: 'All dates' }], options: { byIdsOnly: true } });
      expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute('data-scope', `all dates: ${FEED.uri}`);

      fireEvent.click(screen.getByTestId('tag-bar-write'));
      expect(mocks.writes).toEqual([DATE.uri]);
    });

    it('reads, writes and removes tags on the date’s link alone until its group tells which links are the calendar’s', () => {
      mocks.feed = { feed: null, isLoading: true, isUnknown: true };
      renderDate({ spellings: [FEED.uri, ...DATE.aliases] });
      expect(mocks.tagsUri).toBe(DATE.uri);
      expect(mocks.tagsOptions.at(-1)?.spellings).toEqual([]);
    });

    it('keeps the tags on the other links people wrote for the calendar with those for all dates', () => {
      const REF = 'https://cal.example/zurich-meetups';
      mocks.feed = { feed: { ...FEED, refs: [REF] }, isLoading: false };
      renderDate({ spellings: [REF, ...DATE.aliases] });
      expect(mocks.tagsOptions.at(-1)?.spellings).toEqual(DATE.aliases);
      expect(lastOtherLinks().links).toEqual([
        { uri: FEED.uri, name: 'All dates' },
        { uri: REF, name: 'All dates' },
      ]);

      pickScope('All dates');
      expect(mocks.tagsUri).toBe(FEED.uri);
      expect(mocks.tagsOptions.at(-1)?.spellings).toEqual([REF]);
    });

    describe('its Save and counts, with the calendar’s links among its spellings', () => {
      const REF = 'https://cal.example/zurich-meetups';
      const ESCAPED = FEED.uri.replace('bitcoin-meetup', 'bitcoin%2Dmeetup');
      const SPELLINGS = [FEED.uri, ...DATE.aliases, REF, ESCAPED];
      const savedLinks = () => [...mocks.collectionParams!.itemUris];

      it('are on the date’s own links, on a card', () => {
        mocks.feed = { feed: { ...FEED, refs: [REF] }, isLoading: false };
        renderDate({ spellings: SPELLINGS });
        expect(savedLinks()).toEqual([DATE.uri, ...DATE.aliases]);
        expect(mocks.countsSpellings).toEqual(DATE.aliases);
      });

      it('are on the date’s link alone until its group tells which links are the calendar’s, on a card', () => {
        mocks.feed = { feed: null, isLoading: true, isUnknown: true };
        renderDate({ spellings: SPELLINGS });
        expect(savedLinks()).toEqual([DATE.uri]);
        expect(mocks.countsSpellings).toEqual([]);
      });

      it('are the same on its page', () => {
        const page = { spellings: SPELLINGS, card: undefined };
        mocks.feed = { feed: null, isLoading: false };
        const { unmount } = renderDate({ ...page, eventFeed: { ...FEED, refs: [REF] } });
        expect(savedLinks()).toEqual([DATE.uri, ...DATE.aliases]);
        unmount();

        renderDate({ ...page, eventFeed: null, isEventFeedUnknown: true });
        expect(savedLinks()).toEqual([DATE.uri]);
      });

      describe('and those of a second calendar the date is in', () => {
        const OTHER = 'https://other.example/events/?ical=1';
        const OTHER_REF = 'https://other.example/whats-on';
        const LINKS = [...SPELLINGS, OTHER, OTHER_REF];
        const BOTH = { ...FEED, refs: [REF], others: [[OTHER, OTHER_REF]] };

        it.each([
          ['a card', () => ({ spellings: LINKS })],
          ['its page', () => ({ spellings: LINKS, card: undefined, eventFeed: BOTH })],
        ])('are on the date’s own links, with its tags, on %s', (_name, props) => {
          mocks.feed = { feed: BOTH, isLoading: false };
          renderDate(props());
          expect(savedLinks()).toEqual([DATE.uri, ...DATE.aliases]);
          expect(mocks.countsSpellings).toEqual(DATE.aliases);
          expect(mocks.tagsUri).toBe(DATE.uri);
          expect(mocks.tagsOptions.at(-1)?.spellings).toEqual(DATE.aliases);

          // All dates is one calendar's: its tags are never written on the other
          pickScope('All dates');
          expect(mocks.tagsUri).toBe(FEED.uri);
          expect(mocks.tagsOptions.at(-1)?.spellings).toEqual([REF]);
        });

        it('are on one calendar’s links where the link acted on is that calendar’s', () => {
          mocks.feed = { feed: BOTH, isLoading: false };
          renderDate({ uri: OTHER, spellings: [DATE.uri, FEED.uri, OTHER_REF, REF] });
          expect(savedLinks()).toEqual([OTHER, OTHER_REF]);
        });

        it.each([
          ['no feed', null],
          ['the first calendar as its feed', FEED],
        ])('leave out a calendar only the rows of its list name, with %s, for the tags too', (_name, feed) => {
          mocks.feed = { feed, isLoading: false };
          renderDate({ spellings: [OTHER, ...DATE.aliases], card: { ...DATE, calendar_links: [OTHER] } });
          expect(savedLinks()).toEqual([DATE.uri, ...DATE.aliases]);
          expect(mocks.tagsUri).toBe(DATE.uri);
          expect(mocks.tagsOptions.at(-1)?.spellings).toEqual(DATE.aliases);
        });

        it.each([
          ['no feed, on a card', null, { calendarLinks: [OTHER] }, {}],
          ['the first calendar as its feed, on a card', FEED, { calendarLinks: [OTHER] }, {}],
          ['no feed, on its page', null, {}, { card: undefined, eventFeed: null, eventCalendarLinks: [OTHER] }],
          [
            'the first calendar as its feed, on its page',
            FEED,
            {},
            { card: undefined, eventFeed: FEED, eventCalendarLinks: [OTHER] },
          ],
        ])('leave out a calendar its group named before, with %s, for the tags too', (_name, feed, read, props) => {
          mocks.feed = { feed, isLoading: false, ...read };
          renderDate({ spellings: [OTHER, ...DATE.aliases], ...props });
          expect(savedLinks()).toEqual([DATE.uri, ...DATE.aliases]);
          expect(mocks.countsSpellings).toEqual(DATE.aliases);
          expect(mocks.tagsUri).toBe(DATE.uri);
          expect(mocks.tagsOptions.at(-1)?.spellings).toEqual(DATE.aliases);
        });

        it.each([
          ['a card', () => ({ card: { ...DATE, group: null } })],
          ['its page', () => ({ card: undefined, eventFeed: null, isEventDate: true })],
          [
            'its page, in another calendar',
            () => ({ card: undefined, eventFeed: { ...FEED, uri: OTHER }, isEventDate: true }),
          ],
        ])('leave out a link of a calendar’s form that no answer names, on %s', (_name, props) => {
          mocks.feed = { feed: null, isLoading: false };
          renderDate({ spellings: [FEED.uri, ...DATE.aliases], ...props() });
          expect(savedLinks()).toEqual([DATE.uri, ...DATE.aliases]);
          expect(mocks.countsSpellings).toEqual(DATE.aliases);
          expect(mocks.tagsOptions.at(-1)?.spellings).toEqual(DATE.aliases);
        });
      });

      it('are on the calendar’s links alone where the link acted on is the calendar’s', () => {
        renderDate({ uri: FEED.uri, spellings: [DATE.uri, ...DATE.aliases, ESCAPED] });
        expect(savedLinks()).toEqual([FEED.uri, ESCAPED]);
      });
    });

    it('offers both in the post menu’s one-of-N style, the current one checked', () => {
      renderDate();
      openMenu(SCOPE_LABEL);

      const items = screen.getAllByRole('menuitemradio');
      expect(items.map((item) => item.textContent)).toEqual(['This date', 'All dates']);
      expect(items.map((item) => item.getAttribute('aria-checked'))).toEqual(['true', 'false']);
      // The choice shown is named so, as the composer's embedded link switch names it
      expect(items.map((item) => item.getAttribute('aria-label'))).toEqual([
        'This date (shown)',
        'Show tags for all dates',
      ]);
      expect(items[0].querySelector('.lucide-check')).not.toBeNull();
      expect(items[1].querySelector('.lucide-check')).toBeNull();
    });

    it('on all dates, reads and writes the feed’s tags, the date’s own as “this date”; the rest stays on the date', () => {
      renderDate({ collectionsCount: 2 });
      pickScope('All dates');

      expect(screen.getByRole('button', { name: SCOPE_LABEL })).toHaveTextContent('All dates');
      // The trigger's name says which one applies now
      expect(screen.getByRole('button', { name: SCOPE_LABEL })).toHaveAccessibleName(
        'Tags for this date or for all dates: All dates',
      );
      expect(mocks.tagsUri).toBe(FEED.uri);
      expect(mocks.tagsOptions.at(-1)?.spellings ?? []).toEqual([]);
      expect(lastOtherLinks().links).toEqual([
        { uri: DATE.uri, name: 'This date' },
        ...DATE.aliases.map((uri) => ({ uri, name: 'This date' })),
      ]);
      expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute('data-uri', FEED.uri);
      expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute(
        'data-scope',
        `this date: ${[DATE.uri, ...DATE.aliases].join(' ')}`,
      );
      // Counts, saves and replies stay the date's
      expect(mocks.countsUri).toBe(DATE.uri);

      fireEvent.click(screen.getByTestId('tag-bar-write'));
      pickScope('This date');
      fireEvent.click(screen.getByTestId('tag-bar-write'));
      expect(mocks.writes).toEqual([FEED.uri, DATE.uri]);
    });

    it('on the page, takes the feed it is given and joins the feed’s tags to the page’s other links’ ones', () => {
      mocks.otherReads = [{ link: { uri: FEED.uri, name: 'All dates' }, tags: [tag('weekly')] }];
      const otherTagList = [{ label: 'rock', taggers: ['b'], count: 1, isComplete: true, sources: [] }];
      render(
        <ResourceActions
          uri={DATE.uri}
          tagsLabel="Tags on this event"
          otherTagList={otherTagList}
          eventFeed={FEED}
          size="large"
        />,
      );

      expect(screen.getByRole('button', { name: SCOPE_LABEL })).toBeInTheDocument();
      expect(mocks.feedArgs.at(-1)?.[0]).toBeNull();
      expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute('data-other-tags', 'weekly,rock');
    });
  });

  describe('a feed’s date in the agenda (its footer as `ResourceInstanceCard` closes it)', () => {
    const SCOPE_LABEL = /^Tags for this date or for all dates/;
    /** The footer of a search row, with the links `ResourceInstanceCard` gives it. */
    const renderRow = (row: TPinakesCard) => {
      const target = getResourceTarget(row, getResourceSearchRowUri(row));
      mocks.feed = { feed: getEventFeed(row, null), isLoading: false };
      return render(
        <ResourceActions uri={target.uri} spellings={target.spellings} tagsLabel="Tags on this event" card={row} />,
      );
    };
    const pickScope = (name: string) => {
      openMenu(SCOPE_LABEL);
      fireEvent.click(screen.getByRole('menuitemradio', { name: new RegExp(name, 'i') }));
    };
    const readLinks = () => mocks.otherLinkReads.at(-1)!.links.map((link) => `${link.name}: ${link.uri}`);

    it('tags a Meetup date with no page card of its own on its date page, the feed on all dates, never both', () => {
      const [nov25]: TPinakesCard[] = meetupCollapsedFixture.items;
      const feed = nov25.occurrence!.feed_uri;
      renderRow(nov25);

      // This date: the date page's link alone, read, written and removed there
      expect(mocks.tagsUri).toBe(nov25.uri);
      expect(mocks.tagsOptions.at(-1)?.spellings ?? []).toEqual([]);
      // The feed's tags once, as all dates'
      expect(readLinks()).toEqual([`All dates: ${feed}`]);
      fireEvent.click(screen.getByTestId('tag-bar-write'));

      pickScope('All dates');
      expect(mocks.tagsUri).toBe(feed);
      expect(mocks.tagsOptions.at(-1)?.spellings ?? []).toEqual([]);
      expect(readLinks()).toEqual([`This date: ${nov25.uri}`]);
      fireEvent.click(screen.getByTestId('tag-bar-write'));

      expect(mocks.writes).toEqual([nov25.uri, feed]);
    });

    it('never writes or removes on a feed link from this date, also when the two differ by a reserved escape', () => {
      const [nov25]: TPinakesCard[] = meetupCollapsedFixture.items;
      const feed = 'https://cal.example/events%2Fical';
      const row: TPinakesCard = {
        ...nov25,
        uri: 'https://cal.example/events/ical',
        refs: [feed],
        occurrence: { ...nov25.occurrence!, feed_uri: feed },
      };
      renderRow(row);

      expect(screen.getByRole('button', { name: SCOPE_LABEL })).toBeInTheDocument();
      expect(mocks.tagsUri).toBe(row.uri);
      // The set the bar writes and removes on: the date's links only
      expect([mocks.tagsUri, ...(mocks.tagsOptions.at(-1)?.spellings ?? [])]).not.toContain(feed);
      expect(readLinks()).toEqual([`All dates: ${feed}`]);
    });

    it('shows no switch for a calendar’s date whose link is the calendar, and tags the calendar as before', () => {
      const [holiday]: TPinakesCard[] = holidaysFixture.items;
      const target = getResourceTarget(holiday, getResourceSearchRowUri(holiday));
      renderRow(holiday);

      expect(screen.queryByRole('button', { name: SCOPE_LABEL })).toBeNull();
      expect(screen.getByTestId('resource-tag-bar-stub')).toHaveAttribute('data-scope', 'none');
      expect(mocks.tagsUri).toBe(target.uri);
      expect(mocks.tagsOptions.at(-1)?.spellings).toEqual(target.spellings);
      expect(mocks.otherLinkReads.at(-1)?.links ?? []).toEqual([]);
    });
  });
});
