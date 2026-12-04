// Intentional import order — vi.hoisted + vi.mock factories rely on stable
// Vitest `__vi_import_N__` aliases; reordering causes a TDZ crash in
// @vitest/browser. Do not let `eslint --fix` reorder these imports.
/* eslint-disable simple-import-sort/imports */
import type { UseEntityTaggersResult } from '@/hooks/useEntityTaggers/useEntityTaggers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { matchVrtFrameScreenshot, preloadImages, renderForVRT } from '@/test-utils/vrt';
import { formatStableRelative } from '@/test-utils/vrt.clock';
import { VRT_VIEWPORT_DESKTOP, VRT_VIEWPORT_MOBILE } from '@/test-utils/vrt.viewports';
import { createZustandLikeHook } from '@/test-utils/stores';
import { Header } from '@/organisms/Header/Header';
import { ContentLayout } from '@/organisms/ContentLayout/ContentLayout';
import { tryResolveFeedsShellConfig } from '@/app/(feeds)/_shell/configs';
import { Search } from '@/templates/Feed/Search/Search';
import { page } from 'vitest/browser';
import { useSearchStore } from '@/stores/search/search.store';

// Browser-mode vi.mock factories run before top-level imports resolve and have
// no synchronous require(), so each factory loads its fixture via async import
// the first time the mocked module is consumed.
const fixtures = vi.hoisted(async () => {
  const [postsModule, profilesModule, whoToFollowModule, navModule, collectionsModule, mockApp] = await Promise.all([
    import('@/test/fixtures/feed/posts'),
    import('@/test/fixtures/feed/profiles'),
    import('@/test/fixtures/feed/whoToFollow'),
    import('@/test/fixtures/feed/feedNavigation'),
    import('@/test/fixtures/feed/collections'),
    import('@/test/mocks/feedApplication'),
  ]);
  // Tagged-results case renders the SearchCollections section: 5 fixtures give
  // a deterministic preview-of-4 plus a visible "See all" pill.
  const searchCollections = [
    ...collectionsModule.VRT_MY_COLLECTIONS,
    ...collectionsModule.VRT_DISCOVER_COLLECTIONS.slice(0, 3),
  ];
  const searchCollectionIds = searchCollections.map((collection) => collection.compositeId);
  type SearchVrtEntry = (typeof postsModule.VRT_FEED_POSTS)[number] | (typeof searchCollections)[number];
  const postsByCompositeId = new Map<string, SearchVrtEntry>([
    ...postsModule.VRT_FEED_POSTS.map((post) => [post.compositeId, post] as const),
    ...searchCollections.map((collection) => [collection.compositeId, collection] as const),
  ]);
  // Tagged-results case searches `pubky` + `design` — only return posts that carry those labels.
  const taggedSearchCompositeIds = postsModule.VRT_FEED_POSTS.filter((post) =>
    post.tags.some((tag) => tag.label === 'pubky' || tag.label === 'design'),
  ).map((post) => post.compositeId);
  // People section fixtures: 5 users give a deterministic preview-of-4 plus a
  // visible "See all" pill. Stats/tags are static so baselines stay stable.
  const searchPeopleKeys = ['bran', 'cleo', 'dion', 'eira', 'fynn'] as const;
  const searchPeople = searchPeopleKeys.map((key, index) => {
    const id = profilesModule.VRT_AUTHOR_PUBKYS[key];
    return {
      id,
      name: profilesModule.VRT_AUTHOR_PROFILES[id]?.name ?? key,
      avatarUrl: null,
      stats: { tags: 34 - index * 3, posts: 120 - index * 7 },
      isFollowing: index === 1,
    };
  });
  // Profile tag chips served through the useEntityTags mock, keyed by pubky.
  const userTagsByPubky = Object.fromEntries(
    searchPeople.map((person, index) => [
      person.id,
      [
        {
          label: index % 2 === 0 ? 'pubky' : 'design',
          taggers: [],
          taggers_count: 3 + index,
          relationship: false,
        },
      ],
    ]),
  );
  const viewerPubky = profilesModule.VRT_AUTHOR_PUBKYS.alice;
  // Profile autocomplete results (same shape as useSearchAutocomplete → SearchUsersSection).
  // Pubky ids are the shared VRT author keys (`VRT_AUTHOR_PUBKYS`).
  // Display names are Ali*-prefixed fixtures for the typed query in the profile-results case.
  const autocompleteUsers = (
    [
      { key: 'alice' as const, name: 'Alice Mercado' },
      { key: 'bran' as const, name: 'Alicia Ortega' },
      { key: 'cleo' as const, name: 'Alina Croft' },
      { key: 'dion' as const, name: 'Ali Reza' },
      { key: 'eira' as const, name: 'Alison Hale' },
    ] as const
  ).map(({ key, name }) => ({
    id: profilesModule.VRT_AUTHOR_PUBKYS[key],
    name,
    avatarUrl: undefined as string | undefined,
  }));
  return {
    postsByCompositeId,
    taggedSearchCompositeIds,
    searchCollectionIds,
    searchPeople,
    userTagsByPubky,
    collectionCoverUrls: collectionsModule.VRT_COLLECTION_COVER_URLS,
    profiles: profilesModule.VRT_AUTHOR_PROFILES,
    viewerPubky,
    whoToFollow: whoToFollowModule.VRT_WHO_TO_FOLLOW,
    homeFilters: navModule.VRT_HOME_FILTERS,
    mockFeedApplication: mockApp.mockFeedApplication,
    autocompleteUsers,
  };
});

// Mutable so empty / tagged / profile cases share one mock graph.
const navigation = vi.hoisted(() => ({
  searchParams: new URLSearchParams(),
}));

// The resource search's answer: `null` keeps it settled with no matches (every case but the
// External resources one, whose baselines need its rows, kinds and services).
const resourceSearch = vi.hoisted(() => ({
  result: null as Record<string, unknown> | null,
}));

// The External resources case: MusicBrainz picked under Music, its cards read from these fixtures.
// MusicBrainz has no player, so no row loads a service's frame.
const externalResources = vi.hoisted(() => {
  const card = (id: string, path: string, type: string, name: string, description: string) => ({
    id,
    uri: `https://musicbrainz.org/${path}`,
    status: 'ok',
    type,
    type_path: ['Thing', 'CreativeWork', type],
    name,
    description,
    image: null,
    site: 'MusicBrainz',
    also_on: [],
    open_in: [],
    refs: [],
    collections: 0,
    aliases: [],
    keys: [],
  });
  const cards = [
    card(
      '0000000000000000000000000000000a',
      'recording/7d1c4e2a-3b5f-4a6e-9c8d-1e2f3a4b5c6d',
      'MusicRecording',
      'Signals From the Field',
      'A recording on the open music encyclopedia.',
    ),
    card(
      '0000000000000000000000000000000b',
      'release-group/2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6e',
      'MusicAlbum',
      'Golden Hour Sessions',
      'An album of field recordings and slow synths.',
    ),
    card(
      '0000000000000000000000000000000c',
      'artist/3b4c5d6e-7f8a-4b9c-8d0e-1f2a3b4c5d6f',
      'MusicGroup',
      'The Visual Desk',
      'A group from the local scene.',
    ),
  ];
  const typeFacet = (type: string, path: string[], count: number) => ({
    type,
    type_path: ['Thing', ...path, type],
    count,
  });
  return {
    cards,
    tags: [
      { label: 'music', taggers: [], taggers_count: 4, relationship: false },
      { label: 'ambient', taggers: [], taggers_count: 2, relationship: false },
    ],
    search: {
      uris: cards.map(({ uri }) => uri),
      // Kind counts (Music, Videos & film, Events, Books) and Music's sub-kinds
      typeFacets: [
        typeFacet('MusicRecording', ['CreativeWork'], 48),
        typeFacet('MusicAlbum', ['CreativeWork', 'MusicPlaylist'], 21),
        typeFacet('MusicGroup', ['Organization', 'PerformingGroup'], 9),
        typeFacet('VideoObject', ['CreativeWork', 'MediaObject'], 14),
        typeFacet('MusicEvent', ['Event'], 7),
        typeFacet('Book', ['CreativeWork'], 3),
      ],
      relatedTags: [],
      hostFacets: [
        { host: 'musicbrainz.org', site: 'MusicBrainz', count: 32 },
        { host: 'open.spotify.com', site: 'Spotify', count: 12 },
        { host: 'www.deezer.com', site: 'Deezer', count: 10 },
        { host: 'tycho.bandcamp.com', site: 'Bandcamp', count: 6 },
      ],
      categoryFacets: null,
      source: 'pinakes',
      unavailable: false,
      reachTruncated: false,
      loading: false,
      loadingMore: false,
      error: null,
      hasMore: false,
    },
  };
});

// The Events agenda case: made-up events under the VRT clock (2026-01-01), each row its own card. None has
// a point, so no card draws a map (WebGL is not captured); the Jan 9 row is a date of a made-up calendar.
const eventsAgenda = vi.hoisted(() => {
  const FEED_ID = '000000000000000000000000000000f0';
  const FEED_LINK = 'https://calendar.example/field-notes.ics';
  const event = (id: string, uri: string, name: string, description: string, start: string, end: string) => ({
    id,
    uri,
    status: 'ok',
    type: 'Event',
    type_path: ['Thing', 'Event'],
    name,
    description,
    image: null,
    site: 'events.example',
    point: null,
    start,
    end,
    group: null,
    also_on: [],
    open_in: [],
    refs: [],
    collections: 0,
    tz: 'Europe/Zurich',
  });
  const cards = [
    {
      ...event(
        '000000000000000000000000000000e1',
        'https://events.example/golden-hour-listening',
        'Golden Hour Listening Session',
        'An evening of slow synths and field recordings, played start to finish.',
        '2026-01-03T18:00:00Z',
        '2026-01-03T21:00:00Z',
      ),
      venue: { name: 'The Visual Desk Studio' },
      organizer: { name: 'Signals Collective', url: null },
    },
    {
      ...event(
        '000000000000000000000000000000e2',
        'https://events.example/open-synth-night',
        'Open Synth Night',
        'Bring a synth, share a patch.',
        '2026-01-03T20:00:00Z',
        '2026-01-03T22:30:00Z',
      ),
      venue: { name: 'Example Hall' },
      event_status: 'cancelled',
    },
    {
      ...event(
        FEED_ID,
        FEED_LINK,
        'Field Recording Walk',
        'A weekly walk with microphones along the river.',
        '2026-01-09T09:00:00Z',
        '2026-01-09T11:00:00Z',
      ),
      site: 'calendar.example',
      tz: null,
      event_status: 'scheduled',
      occurrence: {
        feed_id: FEED_ID,
        feed_uri: FEED_LINK,
        uid: 'field-walk@calendar.example',
        recurrence_id: '20260109T090000Z',
        status: 'scheduled',
      },
    },
    {
      ...event(
        '000000000000000000000000000000e3',
        'https://events.example/patch-notes-workshop',
        'Patch Notes Workshop',
        'An introduction to modular patching, streamed for everyone who cannot come.',
        '2026-01-10T14:00:00Z',
        '2026-01-10T16:00:00Z',
      ),
      venue: { name: 'Example Hall' },
      attendance: 'mixed',
    },
  ];
  return {
    cards,
    search: {
      uris: [],
      cards,
      // The Kind counts of the panel: Events alone
      typeFacets: [{ type: 'Event', type_path: ['Thing', 'Event'], count: cards.length }],
      relatedTags: [],
      hostFacets: null,
      categoryFacets: null,
      source: 'pinakes',
      unavailable: false,
      reachTruncated: false,
      loading: false,
      loadingMore: false,
      error: null,
      hasMore: false,
    },
  };
});

// Forces the search suggestions panel open with a typed query for profile results.
// Empty/tagged leave these defaults so the dropdown stays closed.
const searchInputUi = vi.hoisted(() => ({
  inputValue: '',
  isFocused: false,
}));

vi.mock('next/navigation', () => {
  const router = {
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  };
  const params = {};
  return {
    useRouter: () => router,
    usePathname: () => '/search',
    useSearchParams: () => navigation.searchParams,
    useParams: () => params,
  };
});

vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: <T,>(fn: () => T | Promise<T>, _deps?: unknown[], initial?: T): T => {
    const result = fn();
    if (result instanceof Promise) return initial as T;
    return result;
  },
}));

vi.mock('@/stores/home/home.store', async () => {
  const f = await fixtures;
  return {
    useHomeStore: createZustandLikeHook({
      ...f.homeFilters,
      setLayout: vi.fn(),
      setSort: vi.fn(),
      setReach: vi.fn(),
      setContent: vi.fn(),
      reset: vi.fn(),
    }),
  };
});

vi.mock('@/stores/auth/auth.store', async () => {
  const f = await fixtures;
  return {
    useAuthStore: createZustandLikeHook({
      currentUserPubky: f.viewerPubky,
      sessionExport: null,
      hasProfile: true,
      hasHydrated: true,
      isRestoringSession: false,
      setShowSignInDialog: vi.fn(),
      selectCurrentUserPubky: () => f.viewerPubky,
    }),
  };
});

vi.mock('@/stores/onboarding/onboarding.store', () => ({
  useOnboardingStore: createZustandLikeHook({
    secretKey: null as string | null,
    showWelcomeDialog: false,
    setShowWelcomeDialog: () => {},
    hasHydrated: true,
  }),
}));

vi.mock('@/stores/migration/migration.store', () => ({
  useMigrationStore: createZustandLikeHook({
    wasDbReset: false,
    setWasDbReset: () => {},
  }),
}));

vi.mock('@/stores/notification/notification.store', () => ({
  useNotificationStore: createZustandLikeHook({
    selectUnread: () => 0,
  }),
}));

vi.mock('@/stores/localFiles/localFiles.store', () => ({
  useLocalFilesStore: createZustandLikeHook({
    profile: null,
    posts: {} as Record<string, never>,
    articleCovers: {} as Record<string, never>,
    collections: {} as Record<string, never>,
  }),
}));

vi.mock('@/hooks/useKeyboardVisible/useKeyboardVisible', () => ({
  useKeyboardVisible: () => false,
}));

vi.mock('@/hooks/usePublicRoute/usePublicRoute', () => ({
  usePublicRoute: () => ({ isPublicRoute: false }),
}));

// SearchCollections queries the tagged collection stream; the posts feed
// queries everything else. Route by stream shape so each surface gets its own
// stable fixture slice.
vi.mock('@/hooks/useStreamPagination/useStreamPagination', async () => {
  const f = await fixtures;
  const cache = new Map<string | undefined, unknown>();
  return {
    useStreamPagination: ({ streamId }: { streamId: string | undefined }) => {
      const cached = cache.get(streamId);
      if (cached) return cached;
      const result = {
        postIds:
          !streamId || streamId.includes('q~unmatched')
            ? []
            : streamId.includes(':collection:')
              ? f.searchCollectionIds
              : f.taggedSearchCompositeIds,
        loading: false,
        loadingMore: false,
        error: null,
        hasMore: false,
        loadMore: async () => {},
        refresh: async () => {},
        prependPosts: async () => {},
        removePosts: () => {},
      };
      cache.set(streamId, result);
      return result;
    },
  };
});

vi.mock('@/hooks/useUserStream/useUserStream', async () => {
  const f = await fixtures;
  const usersSnapshot = [...f.whoToFollow];
  const userIdsSnapshot = f.whoToFollow.map((user) => user.id);
  const result = {
    users: usersSnapshot,
    userIds: userIdsSnapshot,
    isLoading: false,
    isLoadingMore: false,
    hasMore: false,
    error: null,
    loadMore: async () => {},
    refetch: async () => {},
  };
  return { useUserStream: () => result };
});

vi.mock('@/hooks/useMutedUsers/useMutedUsers', () => {
  const result = {
    mutedUserIds: [] as string[],
    mutedUserIdSet: new Set<string>(),
    isMuted: () => false,
    isLoading: false,
  };
  return { useMutedUsers: () => result };
});

vi.mock('@/hooks/useFollowUser/useFollowUser', () => {
  const result = {
    toggleFollow: async () => {},
    isLoading: false,
    loadingAction: null as null,
    loadingUserId: null as null,
    isUserLoading: () => false,
    error: null as string | null,
  };
  return { useFollowUser: () => result };
});

vi.mock('@/hooks/useUnreadPosts/useUnreadPosts', () => {
  const result = { unreadPostIds: [] as string[], unreadCount: 0 };
  return { useUnreadPosts: () => result };
});

vi.mock('@/hooks/usePullToRefresh/usePullToRefresh', () => {
  const result = { state: 'idle' as const, pullDistance: 0 };
  return { usePullToRefresh: () => result };
});

vi.mock('@/hooks/useIsScrolledFromTop/useIsScrolledFromTop', () => ({
  useIsScrolledFromTop: () => false,
}));

vi.mock('@/hooks/usePostDetails/usePostDetails', async () => {
  const f = await fixtures;
  const EMPTY = { postDetails: null, isLoading: false } as const;
  const cache = new Map<string, { postDetails: unknown; isLoading: false }>();
  return {
    usePostDetails: (compositeId: string | null) => {
      if (!compositeId) return EMPTY;
      const cached = cache.get(compositeId);
      if (cached) return cached;
      const fixture = f.postsByCompositeId.get(compositeId);
      if (!fixture) {
        cache.set(compositeId, EMPTY);
        return EMPTY;
      }
      const result = {
        postDetails: { ...fixture.details, is_moderated: false, is_blurred: false },
        isLoading: false as const,
      };
      cache.set(compositeId, result);
      return result;
    },
  };
});

vi.mock('@/hooks/usePostCounts/usePostCounts', async () => {
  const f = await fixtures;
  const ZERO_COUNTS = { tags: 0, unique_tags: 0, replies: 0, reposts: 0 };
  const cache = new Map<string, { postCounts: typeof ZERO_COUNTS; isLoading: false }>();
  return {
    usePostCounts: (compositeId: string) => {
      const cached = cache.get(compositeId);
      if (cached) return cached;
      const fixture = f.postsByCompositeId.get(compositeId);
      const result = { postCounts: fixture?.counts ?? ZERO_COUNTS, isLoading: false as const };
      cache.set(compositeId, result);
      return result;
    },
  };
});

vi.mock('@/hooks/useBookmark/useBookmark', () => {
  const noopToggle = async () => {};
  const result = { isBookmarked: false, isLoading: false, isToggling: false, toggle: noopToggle };
  return { useBookmark: () => result };
});

vi.mock('@/hooks/useUserDetails/useUserDetails', async () => {
  const f = await fixtures;
  const EMPTY = { userDetails: null, isLoading: false } as const;
  const cache = new Map<string, { userDetails: unknown; isLoading: false }>();
  return {
    useUserDetails: (pubky: string | null | undefined) => {
      if (!pubky) return EMPTY;
      const cached = cache.get(pubky);
      if (cached) return cached;
      const profile = f.profiles[pubky] ?? null;
      const result = {
        userDetails: profile ? { ...profile, is_moderated: false, is_blurred: false } : null,
        isLoading: false as const,
      };
      cache.set(pubky, result);
      return result;
    },
  };
});

vi.mock('@/hooks/useAvatarUrl/useAvatarUrl', () => ({
  useAvatarUrl: (userDetails: { image: string | null } | null | undefined) => userDetails?.image ?? null,
}));

// CollectionCard resolves its author through useUserProfile.
vi.mock('@/hooks/useUserProfile/useUserProfile', async () => {
  const f = await fixtures;
  const cache = new Map<string, { profile: unknown; isLoading: false }>();
  return {
    useUserProfile: (userId: string) => {
      const cached = cache.get(userId);
      if (cached) return cached;
      const details = f.profiles[userId];
      const result = {
        profile: details
          ? {
              name: details.name ?? '',
              bio: details.bio ?? '',
              publicKey: `pk:${userId}`,
              emoji: '🌴',
              status: details.status ?? '',
              avatarUrl: undefined,
              link: `/profile/${userId}`,
              links: details.links,
            }
          : null,
        isLoading: false as const,
      };
      cache.set(userId, result);
      return result;
    },
  };
});

vi.mock('@/hooks/useDeletePost/useDeletePost', () => ({
  useDeletePost: () => ({ deletePost: async () => {}, isDeleting: false }),
}));

vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({
    requireAuth: (action: () => void) => action(),
    isAuthenticated: true,
    waitForAuth: async () => true,
  }),
}));

vi.mock('@/hooks/useRelativeTime/useRelativeTime', () => {
  const result = { formatRelativeTime: formatStableRelative };
  return { useRelativeTime: () => result };
});

vi.mock('@/hooks/useTtlSubscription/useTtlSubscription', () => {
  const noopRef = () => {};
  const result = { ref: noopRef };
  return { useTtlSubscription: () => result };
});

vi.mock('@/hooks/usePostHeaderVisibility/usePostHeaderVisibility', async () => {
  const f = await fixtures;
  const cache = new Map<
    string,
    { showRepostHeader: boolean; shouldShowPostHeader: boolean; originalPostId: string | null }
  >();
  return {
    usePostHeaderVisibility: (compositeId: string) => {
      const cached = cache.get(compositeId);
      if (cached) return cached;
      // Collection fixtures carry no relationships — only feed posts can repost.
      const entry = f.postsByCompositeId.get(compositeId);
      const result = {
        showRepostHeader: !!(entry && 'relationships' in entry && entry.relationships.reposted),
        shouldShowPostHeader: true,
        originalPostId: null,
      };
      cache.set(compositeId, result);
      return result;
    },
  };
});

vi.mock('@/hooks/useEntityTags/useEntityTags', async () => {
  const f = await fixtures;
  const noopToggle = async () => {};
  const noopAdd = async () => ({ success: true });
  const isViewerTagger = () => false;
  const cache = new Map<string, unknown>();
  return {
    useEntityTags: (taggedId: string, taggedKind?: string) => {
      const cacheKey = `${taggedKind ?? 'post'}:${taggedId}`;
      const cached = cache.get(cacheKey);
      if (cached) return cached;
      // Dispatch on the kind production passes: user profile chips (People
      // section) resolve by pubky, everything else by post composite id.
      const rawTags =
        taggedKind === 'user' ? (f.userTagsByPubky[taggedId] ?? []) : (f.postsByCompositeId.get(taggedId)?.tags ?? []);
      const tags = rawTags.map((tag) => ({ ...tag, taggers_avatars: [] }));
      const result = {
        tags,
        count: tags.length,
        isLoading: false as const,
        isViewerTagger,
        handleTagToggle: noopToggle,
        handleTagAdd: noopAdd,
      };
      cache.set(cacheKey, result);
      return result;
    },
  };
});

// People section data — served fully hydrated so the section renders without
// touching the search/user controllers.
vi.mock('@/hooks/useSearchPeople/useSearchPeople', async () => {
  const f = await fixtures;
  const result = {
    users: f.searchPeople,
    loading: false,
    loadingMore: false,
    hasMore: false,
    loadMore: async () => {},
  };
  return { useSearchPeople: () => result };
});

vi.mock('@/hooks/useEnrichedTags/useEnrichedTags', () => ({
  useEnrichedTags: <T,>(tags: T[]) => ({ enrichedTags: tags, isLoading: false }),
}));

vi.mock('@/hooks/useEntityTaggers/useEntityTaggers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useEntityTaggers/useEntityTaggers')>();
  const result: UseEntityTaggersResult = {
    taggerStates: new Map(),
    loadTaggers: async () => {},
    loadMoreTaggers: async () => {},
  };
  return { ...actual, useEntityTaggers: () => result };
});

vi.mock('@/hooks/useThreadReplies/useThreadReplies', () => {
  const result = { replyIds: [] as string[], isLoading: false, hasMore: false, loadMore: async () => {} };
  return { useThreadReplies: () => result };
});

vi.mock('@/hooks/useAuthStatus/useAuthStatus', async () => {
  const types =
    (await import('@/hooks/useAuthStatus/useAuthStatus.types')) as typeof import('@/hooks/useAuthStatus/useAuthStatus.types');
  const result = {
    status: types.AuthStatus.AUTHENTICATED,
    isLoading: false,
    hasKeypair: true,
    hasProfile: true,
    isFullyAuthenticated: true,
  };
  return { useAuthStatus: () => result };
});

vi.mock('@/hooks/useCurrentUserProfile/useCurrentUserProfile', async () => {
  const f = await fixtures;
  const result = {
    userDetails: f.profiles[f.viewerPubky],
    currentUserPubky: f.viewerPubky,
    isLoading: false,
  };
  return { useCurrentUserProfile: () => result };
});

vi.mock('@/hooks/useCustomFeed/useCustomFeed', () => {
  const result = { feed: null, isLoading: false };
  return { useCustomFeed: () => result };
});

vi.mock('@/hooks/useHotTags/useHotTags', () => {
  const result = { tags: [], rawTags: [], isLoading: false, error: null, refetch: async () => {} };
  return { useHotTags: () => result };
});

// Deterministic open/closed search field for profile-results snapshots. Empty and
// tagged cases leave `searchInputUi` cleared so suggestions stay closed.
vi.mock('@/hooks/useSearchInput/useSearchInput', async () => {
  const React = await import('react');
  // Stable function identities, matching the real hook's contract: `setInputValue`
  // is a useState setter, and SearchInput's URL-sync effect lists it as a dep — a
  // per-render vi.fn() here refires that effect every render and loops the store sync.
  const handleInputChange = vi.fn();
  const handleKeyDown = vi.fn();
  const handleFocus = () => {
    searchInputUi.isFocused = true;
  };
  const setFocus = (focused: boolean) => {
    searchInputUi.isFocused = focused;
  };
  return {
    useSearchInput: () => {
      // Real state seeded from the per-case preset: `setInputValue` must be
      // LIVE (not inert) so the full-text case exercises SearchInput's URL
      // seeding for real — if `?q=` ever stops reaching the input, the
      // content baselines show an empty bar and the diff fails.
      const [inputValue, setInputValue] = React.useState(searchInputUi.inputValue);
      const containerRef = React.useRef<HTMLDivElement>(null);
      const inputRef = React.useRef<HTMLInputElement>(null);
      return {
        inputValue,
        isFocused: searchInputUi.isFocused,
        containerRef,
        inputRef,
        handleInputChange,
        handleKeyDown,
        handleFocus,
        clearInputValue: () => setInputValue(''),
        setInputValue,
        setFocus,
      };
    },
  };
});

// Tags pivot row on the full-text results page — deterministic prefix matches
// for the `bitcoin design` query (exact terms first, then extensions).
vi.mock('@/hooks/useContentSearchTags/useContentSearchTags', () => ({
  useContentSearchTags: (query: string | null) => ({
    tags: query === null ? [] : ['bitcoin', 'design', 'bitcoiners', 'design-systems'],
    isLoading: false,
  }),
}));

// External resources section: the resource search is settled with no matches, so the section
// renders nothing and these baselines keep People, Collections and Posts only. Left to the real
// search it shows skeletons for its debounce and request, a race with the capture.
vi.mock('@/hooks/useResourceSearch/useResourceSearch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useResourceSearch/useResourceSearch')>();
  const settled: ReturnType<typeof actual.useResourceSearch> = {
    uris: [],
    cards: [],
    typeFacets: null,
    relatedTags: [],
    hostFacets: null,
    categoryFacets: null,
    source: 'pinakes',
    unavailable: false,
    reachTruncated: false,
    loading: false,
    loadingMore: false,
    error: null,
    hasMore: false,
    loadMore: async () => {},
    retry: () => {},
  };
  return { ...actual, useResourceSearch: () => resourceSearch.result ?? settled };
});

// The rows read their cards only where Pinakes is configured; every other case keeps the
// deployment's value, so its baselines are unchanged.
vi.mock('@/config/pinakes', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/config/pinakes')>();
  return { ...actual, isPinakesConfigured: () => resourceSearch.result !== null || actual.isPinakesConfigured() };
});

// External resources rows: each card from the fixtures, never from Pinakes or Nexus.
vi.mock('@/hooks/usePinakesCard/usePinakesCard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/usePinakesCard/usePinakesCard')>();
  const cache = new Map<string, unknown>();
  return {
    ...actual,
    usePinakesCard: (uri: string | null | undefined) => {
      const key = uri ?? '';
      if (!cache.has(key)) {
        const data = externalResources.cards.find((card) => card.uri === uri) ?? null;
        cache.set(key, { data, isLoading: false, isFetching: false, isError: false, error: null });
      }
      return cache.get(key);
    },
  };
});

vi.mock('@/hooks/useResourceTags/useResourceTags', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useResourceTags/useResourceTags')>();
  const result = {
    tags: externalResources.tags,
    isLoading: false,
    isAtReadLimit: false,
    isError: false,
    addTag: async () => ({ success: true }),
    toggleTag: async () => ({ success: true }),
  };
  return { ...actual, useResourceTags: () => result };
});

vi.mock('@/hooks/useResourceCounts/useResourceCounts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useResourceCounts/useResourceCounts')>();
  const counts = { resourceId: 'vrt-resource', replies: 0, embeds: 0, collections: 0 };
  return { ...actual, useResourceCounts: () => counts };
});

// The agenda's rows are events as they are: their details are in the fixtures, never read from Pinakes.
vi.mock('@/hooks/useEventInstances/useEventInstances', () => ({
  useEventInstances: (cards: readonly unknown[]) => ({ instances: cards, isLoading: false }),
}));

// No event card reads its series' other dates: the made-up calendar has no Pinakes to answer.
vi.mock('@/hooks/useEventDates/useEventDates', () => {
  const result = {
    feed: null,
    sameName: [],
    others: [],
    isLoading: false,
    isError: false,
    hasMore: false,
    isLoadingMore: false,
    isMoreError: false,
    loadMore: async () => {},
    retry: () => {},
  };
  return { useEventDates: () => result };
});

// The cards lack images: no link preview is read for them. Every other case keeps the real hook.
vi.mock('@/hooks/useOgMetadata/useOgMetadata', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useOgMetadata/useOgMetadata')>();
  const result = { metadata: null, isLoading: false, error: null };
  return {
    ...actual,
    useOgMetadata: (url: string | null) => (resourceSearch.result ? result : actual.useOgMetadata(url)),
  };
});

// Service icons from local images, never the services' own favicons (the External resources case;
// every other one keeps the real lookup).
vi.mock('@/molecules/ResourceCard/ResourceSourceIcon.utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/molecules/ResourceCard/ResourceSourceIcon.utils')>();
  const [note, signals, desk, goldenHour] = await Promise.all([
    import('@/test/vrt/images/vrt-visual-note.webp?url'),
    import('@/test/vrt/images/vrt-visual-signals.webp?url'),
    import('@/test/vrt/images/vrt-visual-desk.webp?url'),
    import('@/test/vrt/images/vrt-visual-golden-hour.webp?url'),
  ]);
  const icons: Record<string, string> = {
    'musicbrainz.org': note.default,
    'open.spotify.com': signals.default,
    'deezer.com': desk.default,
    'tycho.bandcamp.com': goldenHour.default,
  };
  return {
    ...actual,
    getFaviconOverride: (host: string | null) =>
      resourceSearch.result ? (host ? (icons[host] ?? null) : null) : actual.getFaviconOverride(host),
    getFaviconUrls: (value: string | null | undefined) => (resourceSearch.result ? [] : actual.getFaviconUrls(value)),
  };
});

// When the field is focused with a query, return fixture users (by_name / by_id path).
vi.mock('@/hooks/useSearchAutocomplete/useSearchAutocomplete', async () => {
  const f = await fixtures;
  const empty = { tags: [] as { name: string }[], users: [] as typeof f.autocompleteUsers, isLoading: false };
  return {
    useSearchAutocomplete: ({ query, enabled = true }: { query: string; enabled?: boolean }) => {
      if (!enabled || !query.trim()) return empty;
      return {
        tags: [{ name: 'alice' }, { name: 'alias' }],
        users: f.autocompleteUsers.filter((user) => user.name.toLowerCase().startsWith(query.trim().toLowerCase())),
        isLoading: false,
      };
    },
  };
});

vi.mock('@/application/feed/feed', async () => {
  const f = await fixtures;
  return { FeedApplication: f.mockFeedApplication };
});

vi.mock('@/controllers/file/file', async () => {
  const f = await fixtures;
  return {
    FileController: {
      getAvatarUrl: (userDetails: { image: string | null } | null | undefined) => userDetails?.image ?? null,
      // Collection card covers resolve through getFileUrl.
      getFileUrl: ({ fileId }: { fileId: string }) => f.collectionCoverUrls[fileId] ?? null,
      getMetadata: async () => [],
      fetchFiles: async () => [],
    },
  };
});

const searchShellConfig = tryResolveFeedsShellConfig('/search')!;

function SearchWithLayout() {
  return (
    <>
      <Header />
      <ContentLayout {...searchShellConfig}>
        <Search />
      </ContentLayout>
    </>
  );
}

function setSearchTags(tags: string[]) {
  navigation.searchParams = tags.length ? new URLSearchParams({ tags: tags.join(',') }) : new URLSearchParams();
}

function setContentSearchQuery(query: string) {
  navigation.searchParams = new URLSearchParams({ q: query });
}

function resetSearchInputUi() {
  searchInputUi.inputValue = '';
  searchInputUi.isFocused = false;
}

beforeEach(() => {
  useSearchStore.getState().reset();
  setSearchTags([]);
  resetSearchInputUi();
  resourceSearch.result = null;
});

describe('Search reach — visual regression', () => {
  it.each([
    ['desktop', VRT_VIEWPORT_DESKTOP],
    ['mobile', VRT_VIEWPORT_MOBILE],
  ] as const)('renders empty scoped results on %s', async (name, viewport) => {
    setContentSearchQuery('unmatched query');
    useSearchStore.getState().setReach('friends');
    const screen = await renderForVRT(<SearchWithLayout />, { viewport });
    await expect.element(screen.getByRole('button', { name: 'Search in All' })).toBeVisible();
    await matchVrtFrameScreenshot(`search-reach-empty-${name}`);
  });

  it.each([
    ['mobile', VRT_VIEWPORT_MOBILE],
    ['tablet', { width: 768, height: 1024 }],
  ] as const)('renders the reach control in the %s drawer', async (name, viewport) => {
    setContentSearchQuery('bitcoin design');
    useSearchStore.getState().setReach('network');
    await renderForVRT(<SearchWithLayout />, { viewport });
    await page
      .elementLocator(document.querySelector<HTMLButtonElement>('button:has(.lucide-sliders-horizontal)')!)
      .click();
    await expect.element(page.getByRole('radio', { name: 'My network' })).toHaveAttribute('aria-checked', 'true');
    await matchVrtFrameScreenshot(`search-reach-drawer-${name}`);
  });
});

describe('Search (empty state) — visual regression', () => {
  it('renders the search empty state at desktop viewport', async () => {
    await renderForVRT(<SearchWithLayout />, { viewport: VRT_VIEWPORT_DESKTOP });
    await matchVrtFrameScreenshot('search-empty-desktop');
  });

  it('renders the search empty state at mobile viewport', async () => {
    await renderForVRT(<SearchWithLayout />, { viewport: VRT_VIEWPORT_MOBILE });
    await matchVrtFrameScreenshot('search-empty-mobile');
  });
});

// Tagged results = Collections section (preview + "See all") above the posts
// feed. Card covers are CSS backgrounds `renderForVRT` cannot await, so they
// are preloaded; explicit waits keep the screenshot off the skeleton first-paint.
async function renderTaggedSearch(viewport: { width: number; height: number }) {
  const f = await fixtures;
  await preloadImages(Object.values(f.collectionCoverUrls));

  const screen = await renderForVRT(<SearchWithLayout />, { viewport });
  await expect.element(screen.getByRole('heading', { name: 'People' })).toBeVisible();
  // The same author can also appear in the posts feed — assert the card copy.
  await expect.element(screen.getByText('Bran Ó Conaill').first()).toBeVisible();
  await expect.element(screen.getByRole('heading', { name: 'Collections' })).toBeVisible();
  await expect.element(screen.getByText('Local-first notes')).toBeVisible();
  await expect.element(screen.getByRole('heading', { name: 'Posts' })).toBeVisible();
  return screen;
}

describe('Search (tagged results) — visual regression', () => {
  // Tags mirror labels on VRT feed fixtures (`pubky`, `design`) so the section
  // content reads as a realistic `/search?tags=…` query.
  beforeEach(() => {
    setSearchTags(['pubky', 'design']);
  });

  it('renders tagged search results at desktop viewport', async () => {
    await renderTaggedSearch(VRT_VIEWPORT_DESKTOP);
    await matchVrtFrameScreenshot('search-tagged-desktop');
  });

  it('renders tagged search results at mobile viewport', async () => {
    await renderTaggedSearch(VRT_VIEWPORT_MOBILE);
    await matchVrtFrameScreenshot('search-tagged-mobile');
  });
});

describe('Search (full-text results) — visual regression', () => {
  // No input preset here on purpose: SearchInput's URL-sync effect must seed
  // `?q=` into the bar itself (the mocked `setInputValue` is live), so these
  // baselines show — and guard — the query text in the input.
  beforeEach(() => {
    setContentSearchQuery('bitcoin design');
  });

  it('renders relevance-ranked content results at desktop viewport', async () => {
    const screen = await renderForVRT(<SearchWithLayout />, { viewport: VRT_VIEWPORT_DESKTOP });
    await expect.element(screen.getByPlaceholder('Search').first()).toHaveValue('bitcoin design');
    // exact: the accessible-name match is a substring match, so plain 'Tags'
    // also resolves the right sidebar's 'Hot tags' heading (strict-mode error).
    await expect.element(screen.getByRole('heading', { name: 'Tags', exact: true })).toBeVisible();
    await matchVrtFrameScreenshot('search-content-desktop');
  });

  it('renders relevance-ranked content results at mobile viewport', async () => {
    const screen = await renderForVRT(<SearchWithLayout />, { viewport: VRT_VIEWPORT_MOBILE });
    await expect.element(screen.getByPlaceholder('Search').first()).toHaveValue('bitcoin design');
    await expect.element(screen.getByRole('heading', { name: 'Tags', exact: true })).toBeVisible();
    await matchVrtFrameScreenshot('search-content-mobile');
  });
});

describe('Search (profile results) — visual regression', () => {
  // Autocomplete users panel — UI for Nexus `search/users/by_name` / `by_id`.
  // Empty URL (no ?tags=); focused input with a name prefix opens suggestions.
  beforeEach(() => {
    searchInputUi.inputValue = 'Ali';
    searchInputUi.isFocused = true;
  });

  it('renders profile search suggestions at desktop viewport', async () => {
    const screen = await renderForVRT(<SearchWithLayout />, { viewport: VRT_VIEWPORT_DESKTOP });
    await expect.element(screen.getByRole('button', { name: 'Clear and close search' })).toBeVisible();
    await expect.element(screen.getByRole('button', { name: 'Show all results' })).toBeVisible();
    await matchVrtFrameScreenshot('search-profiles-desktop');
  });

  it('renders profile search suggestions at mobile viewport', async () => {
    const screen = await renderForVRT(<SearchWithLayout />, { viewport: VRT_VIEWPORT_MOBILE });
    await expect.element(screen.getByRole('button', { name: 'Clear and close search' })).toBeVisible();
    await expect.element(screen.getByRole('button', { name: 'Show all results' })).toBeVisible();
    await matchVrtFrameScreenshot('search-profiles-mobile');
  });
});

describe('Cards layout — search', () => {
  it.each([
    ['desktop', VRT_VIEWPORT_DESKTOP],
    ['mobile', VRT_VIEWPORT_MOBILE],
  ] as const)('renders Cards on %s', async (name, viewport) => {
    const { useHomeStore } = await import('@/stores/home/home.store');
    const state = useHomeStore.getState();
    const previousLayout = state.layout;
    state.layout = 'cards';
    setContentSearchQuery('bitcoin design');
    try {
      await renderForVRT(<SearchWithLayout />, { viewport });
      await expect.poll(() => document.querySelector('[data-cy="timeline-posts-cards"]')).not.toBeNull();
      await expect
        .poll(() => {
          const feed = document.querySelector<HTMLElement>('[data-cy="timeline-posts-cards"]')!;
          const cards = Array.from(feed.children).map((card) => card.getBoundingClientRect());
          expect(cards.length).toBeGreaterThan(1);
          expect(feed.getBoundingClientRect().bottom).toBeGreaterThanOrEqual(
            Math.max(...cards.map((card) => card.bottom)) - 1,
          );
          for (const [index, card] of cards.entries()) {
            expect(card.right).toBeLessThanOrEqual(feed.getBoundingClientRect().right + 1);
            for (const other of cards.slice(index + 1)) {
              expect(
                card.left < other.right - 1 &&
                  card.right > other.left + 1 &&
                  card.top < other.bottom - 1 &&
                  card.bottom > other.top + 1,
              ).toBe(false);
            }
          }
          return true;
        })
        .toBe(true);
      await matchVrtFrameScreenshot(`search-cards-${name}`);
    } finally {
      state.layout = previousLayout;
    }
  });
});

// The External resources tab, as `/search?tags=music&kind=music&service=musicbrainz.org` opens it:
// the panel's Kind (counts), Type (Music's sub-kinds), Service (icons, MusicBrainz picked) and Sort,
// and the tab's rows from the card fixtures.
describe('Search (External resources) — visual regression', () => {
  let restoreContent = () => {};

  beforeEach(async () => {
    const { useHomeStore } = await import('@/stores/home/home.store');
    const { CONTENT } = await import('@/stores/home/home.types');
    const state = useHomeStore.getState();
    const previousContent = state.content;
    // The URL's resource filters open the tab (`useResourceFiltersTab`); the store is a fixed mock here
    state.content = CONTENT.RESOURCES;
    restoreContent = () => {
      state.content = previousContent;
    };
    navigation.searchParams = new URLSearchParams('tags=music&kind=music&service=musicbrainz.org');
    resourceSearch.result = { ...externalResources.search, loadMore: async () => {}, retry: () => {} };
  });
  afterEach(() => restoreContent());

  /**
   * Scrolls the filter panel on screen (the sidebar, or the drawer over the hidden one) so Kind, with
   * its title, is at its top: the panel is taller than the screen.
   */
  function scrollPanelToKind() {
    const kind = [...document.querySelectorAll<HTMLElement>('[data-testid="filter-resource-kind-radiogroup"]')]
      .find((group) => group.offsetParent !== null)!
      .closest<HTMLElement>('[data-slot="filter-root"]')!;
    const panel = kind.closest<HTMLElement>('.overflow-y-auto')!;
    panel.scrollTop += kind.getBoundingClientRect().top - panel.getBoundingClientRect().top;
  }

  it('renders the filters and rows at desktop viewport', async () => {
    const screen = await renderForVRT(<SearchWithLayout />, { viewport: VRT_VIEWPORT_DESKTOP });
    await expect.element(screen.getByText('Signals From the Field')).toBeVisible();
    await expect
      .element(screen.getByRole('button', { name: 'MusicBrainz, 32 links' }))
      .toHaveAttribute('aria-pressed', 'true');
    scrollPanelToKind();
    await expect.element(screen.getByTestId('filter-resource-sort-radiogroup')).toBeVisible();
    await matchVrtFrameScreenshot('search-resources-desktop');
  });

  it('renders the filters in the mobile drawer', async () => {
    const screen = await renderForVRT(<SearchWithLayout />, { viewport: VRT_VIEWPORT_MOBILE });
    await expect.element(screen.getByText('Signals From the Field')).toBeVisible();
    await page
      .elementLocator(document.querySelector<HTMLButtonElement>('button:has(.lucide-sliders-horizontal)')!)
      .click();
    // The drawer's panel: the sidebar's is in the page too, hidden on a phone
    await expect
      .element(page.getByRole('button', { name: 'MusicBrainz, 32 links' }).last())
      .toHaveAttribute('aria-pressed', 'true');
    scrollPanelToKind();
    await expect.element(page.getByTestId('filter-resource-sort-radiogroup').last()).toBeVisible();
    await matchVrtFrameScreenshot('search-resources-drawer-mobile');
  });
});

// The Events agenda, as `/search?kind=event` opens it: Agenda picked over Map, the events by day under
// their date blocks, a cancelled one, and a calendar's repeating date with the way to its calendar.
describe('Search (Events agenda) — visual regression', () => {
  let restoreContent = () => {};

  beforeEach(async () => {
    const { useHomeStore } = await import('@/stores/home/home.store');
    const { CONTENT } = await import('@/stores/home/home.types');
    const state = useHomeStore.getState();
    const previousContent = state.content;
    state.content = CONTENT.RESOURCES;
    restoreContent = () => {
      state.content = previousContent;
    };
    navigation.searchParams = new URLSearchParams('kind=event');
    resourceSearch.result = { ...eventsAgenda.search, loadMore: async () => {}, retry: () => {} };
  });
  afterEach(() => restoreContent());

  it('renders the agenda by day at desktop viewport', async () => {
    const screen = await renderForVRT(<SearchWithLayout />, { viewport: VRT_VIEWPORT_DESKTOP });
    await expect.element(screen.getByText('Golden Hour Listening Session')).toBeVisible();
    await expect.element(screen.getByRole('button', { name: 'Agenda' })).toHaveAttribute('aria-pressed', 'true');
    await expect.element(screen.getByRole('heading', { name: 'Saturday, January 3, 2026' })).toBeInTheDocument();
    await matchVrtFrameScreenshot('search-events-agenda-desktop');
  });

  it('renders the agenda by day at mobile viewport', async () => {
    const screen = await renderForVRT(<SearchWithLayout />, { viewport: VRT_VIEWPORT_MOBILE });
    await expect.element(screen.getByText('Golden Hour Listening Session')).toBeVisible();
    await expect.element(screen.getByRole('button', { name: 'Agenda' })).toHaveAttribute('aria-pressed', 'true');
    await matchVrtFrameScreenshot('search-events-agenda-mobile');
  });
});
