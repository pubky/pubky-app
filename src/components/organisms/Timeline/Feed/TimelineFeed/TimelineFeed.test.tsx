import { useEffect, useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TIMELINE_FEED_VARIANT } from '@/config/feed';
import { NEXUS_STREAM_MAX_LIMIT } from '@/config/nexus';
import { useCustomFeed } from '@/hooks/useCustomFeed/useCustomFeed';
import { useCustomStreamId } from '@/hooks/useCustomStreamId/useCustomStreamId';
import { useFeedLayoutResolution } from '@/hooks/useFeedLayoutResolution/useFeedLayoutResolution';
import { PROFILE_POSTS_FILTER_DEBOUNCE_MS } from '@/hooks/useProfilePostsFilter/useProfilePostsFilter.constants';
import type { UsePullToRefreshResult } from '@/hooks/usePullToRefresh/usePullToRefresh.types';
import { useStreamIdFromFilters } from '@/hooks/useStreamIdFromFilters/useStreamIdFromFilters';
import { useStreamPagination } from '@/hooks/useStreamPagination/useStreamPagination';
import type { Pubky } from '@/models/models.types';
import {
  buildAuthorCollectionsStreamId,
  buildCollectionItemsStreamId,
  buildContentSearchStreamId,
  type PostStreamId,
  PostStreamTypes,
} from '@/models/stream/post/postStream.types';
import { ProfileProvider } from '@/providers/ProfileProvider/ProfileProvider';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useHomeStore } from '@/stores/home/home.store';
import { CONTENT, type ContentType, LAYOUT, REACH, SORT } from '@/stores/home/home.types';
import { useSearchStore } from '@/stores/search/search.store';
import { mockSession } from '@/test-utils/pubky';
import { asInvalid } from '@/test-utils/type-assertions';
import { TimelineFeed, useTimelineFeedContext } from './TimelineFeed';

const mockUsePullToRefresh = vi.hoisted(() =>
  vi.fn((): UsePullToRefreshResult => ({
    state: 'idle',
    pullDistance: 0,
  })),
);

// Route params default to empty; the Collection variant tests override this to
// simulate the `/collections/[userId]/[postId]` route.
const mockUseParams = vi.hoisted(() => vi.fn((): Record<string, string> => ({ id: '' })));

// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
// Mock next/navigation for useSearchParams used by useSearchStreamId
vi.mock('next/navigation', () => ({
  useSearchParams: () => ({
    get: () => null,
  }),
  usePathname: () => '/',
  useParams: mockUseParams,
  useRouter: () => ({
    push: vi.fn(),
  }),
}));

// Controllable envelope for the Collection variant's envelope-order sort;
// `{ postDetails: undefined }` keeps every other variant unaffected.
const mockUsePostDetails = vi.hoisted(() =>
  vi.fn((): { postDetails: { content: string } | null | undefined; isLoading: boolean } => ({
    postDetails: undefined,
    isLoading: false,
  })),
);
vi.mock('@/hooks/usePostDetails/usePostDetails', () => ({
  usePostDetails: mockUsePostDetails,
}));

// A custom resources feed waits for its saved filters to be in the URL (`useSeedCustomResourceFeed`)
const mockSeedCustomResourceFeed = vi.hoisted(() => vi.fn());
const customResourceFeed = vi.hoisted(() => ({ isReady: true }));
const mockCustomResourceFeedRow = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/useCustomResourceFeed/useCustomResourceFeed', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useCustomResourceFeed/useCustomResourceFeed')>();
  return {
    ...actual,
    useSeedCustomResourceFeed: mockSeedCustomResourceFeed,
    // The search of the row the feed passes on (it reads none itself)
    useCustomResourceFeed: (feed: Parameters<typeof actual.toCustomResourceFeedSearch>[0]) => {
      mockCustomResourceFeedRow(feed);
      return { feed: actual.toCustomResourceFeedSearch(feed), isReady: customResourceFeed.isReady };
    },
  };
});
// Whether the configured Pinakes serves My network (`wot_2`)
const reachSet = vi.hoisted(() => ({ served: false }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesReachSetServed: () => reachSet.served,
}));
beforeEach(() => {
  reachSet.served = false;
});
vi.mock('@/organisms/SearchResources/SearchResourceResults', () => ({
  SearchResourceResults: ({ layout, feed, agenda }: { layout: string; feed?: unknown; agenda?: boolean }) => (
    <div
      data-testid="search-resource-results"
      data-layout={layout}
      data-feed={feed ? JSON.stringify(feed) : undefined}
      data-agenda={agenda ? 'true' : 'false'}
    />
  ),
}));

// Mock dependencies
vi.mock('@/hooks/useStreamIdFromFilters/useStreamIdFromFilters', () => ({
  useStreamIdFromFilters: vi.fn(),
}));

vi.mock('@/hooks/useHotStreamId/useHotStreamId', () => ({
  useHotStreamId: vi.fn(() => 'total_engagement:all:all' as PostStreamId),
}));

vi.mock('@/hooks/useCustomFeed/useCustomFeed', () => ({
  useCustomFeed: vi.fn(),
}));

vi.mock('@/hooks/useCustomStreamId/useCustomStreamId', () => ({
  useCustomStreamId: vi.fn(),
}));

vi.mock('@/hooks/useStreamPagination/useStreamPagination', () => ({
  useStreamPagination: vi.fn(),
}));

vi.mock('@/hooks/useFeedLayoutResolution/useFeedLayoutResolution', () => ({
  useFeedLayoutResolution: vi.fn(() => ({
    requestedLayout: 'columns',
    effectiveLayout: 'columns',
    isCardsActive: false,
    isVisualRequested: false,
    isVisualActive: false,
    isPhoneViewport: false,
  })),
}));

vi.mock('@/hooks/useMutedUsers/useMutedUsers', () => ({
  useMutedUsers: vi.fn(() => ({
    mutedUserIds: [],
    mutedUserIdSet: new Set(),
    isMuted: vi.fn(() => false),
    isLoading: false,
  })),
}));

// Mock useSearchStreamId hook
vi.mock('@/hooks/useSearchStreamId/useSearchStreamId', () => ({
  useSearchStreamId: vi.fn(() => 'tags:test' as PostStreamId),
}));

// Mock the new hooks used in TimelineFeed
vi.mock('@/hooks/useUnreadPosts/useUnreadPosts', () => ({
  useUnreadPosts: vi.fn(() => ({ unreadPostIds: [], unreadCount: 0 })),
}));

vi.mock('@/hooks/useIsScrolledFromTop/useIsScrolledFromTop', () => ({
  useIsScrolledFromTop: vi.fn(() => false),
}));

vi.mock('@/hooks/usePullToRefresh/usePullToRefresh', () => ({
  usePullToRefresh: mockUsePullToRefresh,
}));

// Mock components
vi.mock('@/molecules/NewPostsButton/NewPostsButton', () => {
  return {
    NewPostsButton: ({
      count,
      visible,
    }: {
      count: number;
      onClick: () => void;
      visible: boolean;
      isScrolled?: boolean;
    }) => (visible && count > 0 ? <div data-testid="new-posts-button">{count} new posts</div> : null),
  };
});

vi.mock('@/molecules/PullToRefreshIndicator/PullToRefreshIndicator', () => {
  return {
    PullToRefreshIndicator: ({ state }: { state: string; pullDistance: number }) =>
      state !== 'idle' ? <div data-testid="pull-to-refresh-indicator">{state}</div> : null,
  };
});

vi.mock('@/molecules/Timeline/TimelineLoading', () => {
  return {
    TimelineLoading: () => <div data-testid="timeline-loading">Loading...</div>,
  };
});

// Both profile empty states pull in heavy trees (dialogs, auth); stubs keep the
// Profile variant's conditional empty-state assertions focused on the switch.
vi.mock('@/molecules/PostsEmpty/PostsEmpty', () => ({
  PostsEmpty: () => <div data-testid="posts-empty" />,
}));

vi.mock('@/molecules/FilterPostsEmpty/FilterPostsEmpty', () => ({
  FilterPostsEmpty: () => <div data-testid="filter-posts-empty" />,
}));

vi.mock('@/molecules/CollectionsEmpty/CollectionsEmpty', () => ({
  CollectionsEmpty: () => <div data-testid="collections-empty" />,
}));

vi.mock('@/organisms/Timeline/Posts/Posts', () => {
  return {
    TimelinePosts: ({
      postIds,
      loading,
      loadingMore,
      error,
      hasMore,
      emptyState,
    }: {
      postIds: string[];
      loading: boolean;
      loadingMore: boolean;
      error: string | null;
      hasMore: boolean;
      emptyState?: React.ReactNode;
    }) => (
      <div data-feed-renderer="columns" data-testid="timeline-posts" data-post-ids={postIds.join(',')}>
        <span data-testid="post-count">{postIds.length}</span>
        <span data-testid="loading">{loading.toString()}</span>
        <span data-testid="loading-more">{loadingMore.toString()}</span>
        <span data-testid="error">{error || 'none'}</span>
        <span data-testid="has-more">{hasMore.toString()}</span>
        {postIds.length === 0 && !loading && !hasMore ? emptyState : null}
      </div>
    ),
  };
});

vi.mock('./VisualTimelinePosts', () => ({
  VisualTimelinePosts: ({
    postIds,
    loading,
    loadingMore,
    error,
    hasMore,
  }: {
    postIds: string[];
    loading: boolean;
    loadingMore: boolean;
    error: string | null;
    hasMore: boolean;
  }) => (
    <div data-feed-renderer="visual" data-testid="visual-timeline-posts">
      <span data-testid="visual-post-count">{postIds.length}</span>
      <span data-testid="visual-loading">{loading.toString()}</span>
      <span data-testid="visual-loading-more">{loadingMore.toString()}</span>
      <span data-testid="visual-error">{error || 'none'}</span>
      <span data-testid="visual-has-more">{hasMore.toString()}</span>
    </div>
  ),
}));

const mockUseStreamIdFromFilters = vi.mocked(useStreamIdFromFilters);
const mockUseCustomFeed = vi.mocked(useCustomFeed);
const mockUseCustomStreamId = vi.mocked(useCustomStreamId);
const mockUseStreamPagination = vi.mocked(useStreamPagination);
const mockUseFeedLayoutResolution = vi.mocked(useFeedLayoutResolution);

const mockPrependPosts = vi.fn();
const mockPrependOptimisticPosts = vi.fn();
const mockLoadMore = vi.fn();
const mockRefresh = vi.fn();
const defaultPaginationResult = {
  postIds: ['post1', 'post2', 'post3'],
  loading: false,
  loadingMore: false,
  error: null,
  hasMore: true,
  loadMore: mockLoadMore,
  refresh: mockRefresh,
  prependPosts: mockPrependPosts,
  prependOptimisticPosts: mockPrependOptimisticPosts,
  removePosts: vi.fn(),
  removePostsOptimistically: vi.fn(() => ({ commit: vi.fn(), rollback: vi.fn() })),
};

describe('TimelineFeed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useHomeStore.setState({
      layout: LAYOUT.COLUMNS,
      sort: SORT.TIMELINE,
      reach: REACH.ALL,
      content: CONTENT.ALL,
    });

    // Default mock implementations
    mockUseStreamIdFromFilters.mockReturnValue(PostStreamTypes.TIMELINE_ALL_ALL);
    mockUseCustomFeed.mockReturnValue({
      id: 'test-feed',
      name: 'Test Feed',
      tags: ['all'],
      domain_tags: [],
      reach: 'all',
      sort: 'recent',
      content: null,
      layout: 'columns',
      created_at: 0,
      updated_at: 0,
    });
    mockUseCustomStreamId.mockReturnValue('timeline:all:all:all' as PostStreamId);
    mockUseStreamPagination.mockReturnValue(defaultPaginationResult);
    mockUseFeedLayoutResolution.mockReturnValue({
      requestedLayout: 'columns',
      effectiveLayout: 'columns',
      isCardsActive: false,
      isVisualRequested: false,
      isVisualActive: false,
      isPhoneViewport: false,
    });
    // Reset pull-to-refresh mock to idle state
    mockUsePullToRefresh.mockReturnValue({
      state: 'idle' as const,
      pullDistance: 0,
    });
  });

  describe('Home Variant', () => {
    it('should render timeline with home stream', () => {
      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(screen.getByTestId('timeline-posts')).toBeInTheDocument();
      expect(mockUseStreamPagination).toHaveBeenCalledWith({
        streamId: PostStreamTypes.TIMELINE_ALL_ALL,
      });
    });

    it('should render timeline with other steam type', () => {
      mockUseStreamIdFromFilters.mockReturnValue(PostStreamTypes.TIMELINE_FRIENDS_VIDEO);
      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(screen.getByTestId('timeline-posts')).toBeInTheDocument();
      expect(mockUseStreamPagination).toHaveBeenCalledWith({
        streamId: PostStreamTypes.TIMELINE_FRIENDS_VIDEO,
      });
    });

    it('should render children above timeline', () => {
      render(
        <TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME}>
          <div data-testid="child-component">Child Content</div>
        </TimelineFeed>,
      );

      expect(screen.getByTestId('child-component')).toBeInTheDocument();
      expect(screen.getByTestId('timeline-posts')).toBeInTheDocument();
    });

    it('should render the visual renderer when visual layout is active', () => {
      mockUseFeedLayoutResolution.mockReturnValue({
        requestedLayout: 'visual',
        effectiveLayout: 'visual',
        isCardsActive: false,
        isVisualRequested: true,
        isVisualActive: true,
        isPhoneViewport: false,
      });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(screen.getByTestId('visual-timeline-posts')).toBeInTheDocument();
      expect(screen.queryByTestId('timeline-posts')).not.toBeInTheDocument();
    });

    it('should render column layout when visual layout is inactive on phone viewport', () => {
      mockUseFeedLayoutResolution.mockReturnValue({
        requestedLayout: 'visual',
        effectiveLayout: 'columns',
        isCardsActive: false,
        isVisualRequested: true,
        isVisualActive: false,
        isPhoneViewport: true,
      });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(screen.getByTestId('timeline-posts')).toBeInTheDocument();
      expect(screen.queryByTestId('visual-timeline-posts')).not.toBeInTheDocument();
    });

    it('should resolve the home stream against all content before persisting visual content coercion', () => {
      useHomeStore.setState({ content: CONTENT.SHORT });
      mockUseStreamIdFromFilters.mockImplementation((contentOverride?: ContentType) => {
        return contentOverride === CONTENT.ALL ? PostStreamTypes.TIMELINE_ALL_ALL : PostStreamTypes.TIMELINE_ALL_SHORT;
      });
      mockUseFeedLayoutResolution.mockReturnValue({
        requestedLayout: 'visual',
        effectiveLayout: 'visual',
        isCardsActive: false,
        isVisualRequested: true,
        isVisualActive: true,
        isPhoneViewport: false,
      });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(mockUseStreamIdFromFilters).toHaveBeenCalledWith(CONTENT.ALL);
      expect(mockUseStreamPagination).toHaveBeenCalledWith({
        streamId: PostStreamTypes.TIMELINE_ALL_ALL,
      });
    });

    it('should persist visual content coercion from the timeline controller', async () => {
      useHomeStore.setState({ content: CONTENT.SHORT });
      mockUseFeedLayoutResolution.mockReturnValue({
        requestedLayout: 'visual',
        effectiveLayout: 'visual',
        isCardsActive: false,
        isVisualRequested: true,
        isVisualActive: true,
        isPhoneViewport: false,
      });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      await waitFor(() => {
        expect(useHomeStore.getState().content).toBe(CONTENT.ALL);
      });
    });

    it('should hide children while visual layout is active', () => {
      mockUseFeedLayoutResolution.mockReturnValue({
        requestedLayout: 'visual',
        effectiveLayout: 'visual',
        isCardsActive: false,
        isVisualRequested: true,
        isVisualActive: true,
        isPhoneViewport: false,
      });

      render(
        <TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME}>
          <div data-testid="child-component">Child Content</div>
        </TimelineFeed>,
      );

      expect(screen.queryByTestId('child-component')).not.toBeInTheDocument();
    });

    it('should enable pull-to-refresh for home variant', () => {
      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(mockUsePullToRefresh).toHaveBeenCalledWith(
        expect.objectContaining({
          disabled: false,
        }),
      );
    });

    it('should pass correct props to TimelinePosts', () => {
      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(screen.getByTestId('post-count')).toHaveTextContent('3');
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
      expect(screen.getByTestId('loading-more')).toHaveTextContent('false');
      expect(screen.getByTestId('error')).toHaveTextContent('none');
      expect(screen.getByTestId('has-more')).toHaveTextContent('true');
    });
  });

  describe('External resources', () => {
    afterEach(() => {
      useAuthStore.setState({ currentUserPubky: null, session: null, restoreStatus: 'idle' });
      useHomeStore.setState({ taggedAsActive: false, profileTags: [] });
    });

    it('keeps what is typed in Home’s composer across All → External resources → All', () => {
      const composer = { mounts: 0 };
      /** Stands in for `PostInput`: its draft is local state, lost on a remount, and it posts into the feed. */
      function Composer() {
        const [draft, setDraft] = useState('');
        const feed = useTimelineFeedContext();
        useEffect(() => {
          composer.mounts += 1;
        }, []);
        return (
          <input
            aria-label="New post"
            data-stream={feed?.streamId}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        );
      }
      render(
        <TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME}>
          <Composer />
        </TimelineFeed>,
      );
      fireEvent.change(screen.getByLabelText('New post'), { target: { value: 'A draft' } });

      act(() => useHomeStore.setState({ content: CONTENT.RESOURCES }));
      expect(screen.getByTestId('search-resource-results')).toBeInTheDocument();
      expect(screen.queryByTestId('timeline-posts')).not.toBeInTheDocument();
      expect(mockUseStreamPagination).toHaveBeenLastCalledWith({ streamId: undefined });
      expect(screen.getByLabelText('New post')).toHaveValue('A draft');

      // On the way back the post stream is read again
      act(() => useHomeStore.setState({ content: CONTENT.ALL }));
      expect(mockUseStreamPagination).toHaveBeenLastCalledWith({ streamId: PostStreamTypes.TIMELINE_ALL_ALL });
      expect(screen.getByTestId('timeline-posts')).toBeInTheDocument();
      expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();
      expect(screen.getByLabelText('New post')).toHaveValue('A draft');
      expect(screen.getByLabelText('New post')).toHaveAttribute('data-stream', PostStreamTypes.TIMELINE_ALL_ALL);
      expect(composer.mounts).toBe(1);
    });

    it('renders the resource feed for Home with the filter panel’s filters, every resource and the composer, and no post stream', () => {
      useHomeStore.setState({ content: CONTENT.RESOURCES });

      render(
        <TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME}>
          <div data-testid="composer" />
        </TimelineFeed>,
      );

      // The same list as Search's External resources tab, on the Home feed's search
      const feed = screen.getByTestId('search-resource-results');
      expect(feed).toHaveAttribute('data-layout', 'columns');
      expect(JSON.parse(feed.dataset.feed ?? 'null')).toEqual({ tags: [], reach: 'all', sort: 'total_engagement' });
      // The composer is the feed's own, above the list: the list (loaded on demand) never holds it
      const composer = screen.getByTestId('composer');
      expect(feed).not.toContainElement(composer);
      expect(composer.compareDocumentPosition(feed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // The feed keeps its frame for the composer over the All stream's id, and reads no stream
      expect(mockUseStreamIdFromFilters).toHaveBeenCalledWith(CONTENT.ALL);
      expect(screen.queryByTestId('timeline-posts')).not.toBeInTheDocument();
      expect(screen.queryByTestId('new-posts-button')).not.toBeInTheDocument();
      expect(mockUseStreamPagination).toHaveBeenCalledWith({ streamId: undefined });
      expect(mockUseStreamPagination).not.toHaveBeenCalledWith({ streamId: PostStreamTypes.TIMELINE_ALL_ALL });
      expect(mockUsePullToRefresh).toHaveBeenLastCalledWith(expect.objectContaining({ disabled: true }));
    });

    it('shows no Tagged as headline over Home’s external resources', () => {
      useHomeStore.setState({ content: CONTENT.RESOURCES });

      const { rerender } = render(
        <TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} persistentHeader={<div data-testid="headline" />} />,
      );
      expect(screen.queryByTestId('headline')).not.toBeInTheDocument();

      act(() => useHomeStore.setState({ content: CONTENT.ALL }));
      rerender(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} persistentHeader={<div data-testid="headline" />} />);
      expect(screen.getByTestId('headline')).toBeInTheDocument();
    });

    it('keeps Links a feed of link posts', () => {
      useHomeStore.setState({ content: CONTENT.LINKS });
      mockUseStreamIdFromFilters.mockReturnValue(PostStreamTypes.TIMELINE_ALL_LINK);

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(mockUseStreamIdFromFilters).toHaveBeenCalledWith(CONTENT.LINKS);
      expect(screen.getByTestId('timeline-posts')).toBeInTheDocument();
      expect(mockUseStreamPagination).toHaveBeenCalledWith({ streamId: PostStreamTypes.TIMELINE_ALL_LINK });
    });

    it('runs a custom feed of external resources as Search’s list with the panel’s filters, once its saved ones are in the URL', () => {
      const feed = {
        id: 'resource-feed',
        name: 'Music',
        tags: ['music', 'video'],
        domain_tags: [],
        reach: 'following',
        sort: 'popularity',
        content: null,
        target: 'resources',
        resource_types: ['MusicRecording'],
        resource_filters: { host: 'open.spotify.com' },
        layout: 'cards',
        created_at: 0,
        updated_at: 0,
      } as const;
      mockUseCustomFeed.mockReturnValue({
        ...feed,
        tags: [...feed.tags],
        domain_tags: [],
        resource_types: ['MusicRecording'],
      });
      mockUseCustomStreamId.mockReturnValue(undefined);
      mockUseFeedLayoutResolution.mockReturnValue({
        requestedLayout: 'cards',
        effectiveLayout: 'cards',
        isCardsActive: true,
        isVisualRequested: false,
        isVisualActive: false,
        isPhoneViewport: false,
      });
      customResourceFeed.isReady = false;

      const page = () => (
        <TimelineFeed variant={TIMELINE_FEED_VARIANT.CUSTOM}>
          <div data-testid="composer" />
        </TimelineFeed>
      );
      const { rerender } = render(page());

      // Nothing is searched until the saved filters are in the URL: the loading rows, under the composer
      expect(mockSeedCustomResourceFeed).toHaveBeenCalledWith(expect.objectContaining({ id: 'resource-feed' }));
      // Its readiness is read for the row it already holds
      expect(mockCustomResourceFeedRow).toHaveBeenCalledWith(expect.objectContaining({ id: 'resource-feed' }));
      const composer = screen.getByTestId('composer');
      expect(composer.compareDocumentPosition(screen.getByTestId('timeline-loading'))).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();

      customResourceFeed.isReady = true;
      rerender(page());
      const list = screen.getByTestId('search-resource-results');
      // The same composer, above the list and not in it
      expect(screen.getByTestId('composer')).toBe(composer);
      expect(composer.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(screen.queryByTestId('timeline-loading')).not.toBeInTheDocument();
      expect(list).toHaveAttribute('data-layout', 'cards');
      // A saved feed's Events list as the agenda: each date of a calendar is a row of its own
      expect(list).toHaveAttribute('data-agenda', 'true');
      expect(JSON.parse(list.dataset.feed ?? 'null')).toEqual({
        tags: ['music', 'video'],
        reach: 'following',
        sort: 'popularity',
        subKinds: ['MusicRecording'],
        needsIndex: true,
      });
      expect(mockUseStreamPagination).not.toHaveBeenCalled();
    });

    it.each([
      [REACH.NETWORK, false, 'network'],
      [REACH.FOLLOWING, false, 'following'],
      // Tagged as, whatever reach is under it: the filter shows All
      [REACH.NETWORK, true, 'all'],
      [REACH.FOLLOWING, true, 'all'],
      [REACH.FRIENDS, true, 'all'],
    ])(
      'searches Home in %s (Tagged as: %s) in %s where Pinakes serves My network',
      (reach, taggedAsActive, expected) => {
        reachSet.served = true;
        useAuthStore.setState({ currentUserPubky: 'viewer' as Pubky, session: mockSession(), restoreStatus: 'ready' });
        useHomeStore.setState({
          content: CONTENT.RESOURCES,
          reach,
          taggedAsActive,
          profileTags: taggedAsActive ? ['dev'] : [],
        });

        render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

        expect(JSON.parse(screen.getByTestId('search-resource-results').dataset.feed ?? 'null')).toMatchObject({
          reach: expected,
        });
        // Home's events keep the list a feed shows
        expect(screen.getByTestId('search-resource-results')).toHaveAttribute('data-agenda', 'false');
      },
    );

    it.each([
      ['following', ['dev'], 'following'],
      ['wot', [], 'wot'],
      // Tagged as: the resource search has none
      ['wot', ['dev'], 'all'],
    ] as const)('searches a resources feed of reach %s with profile tags %j in %s', (reach, domainTags, expected) => {
      customResourceFeed.isReady = true;
      mockUseCustomFeed.mockReturnValue({
        id: 'resource-feed',
        name: 'Music',
        tags: ['music'],
        domain_tags: [...domainTags],
        reach,
        sort: 'recent',
        content: null,
        target: 'resources',
        layout: 'columns',
        created_at: 0,
        updated_at: 0,
      });
      mockUseCustomStreamId.mockReturnValue(undefined);

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.CUSTOM} />);

      expect(JSON.parse(screen.getByTestId('search-resource-results').dataset.feed ?? 'null')).toMatchObject({
        reach: expected,
      });
    });

    it('renders the External resources tab for Search, with no post stream', () => {
      useHomeStore.setState({ content: CONTENT.RESOURCES });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.SEARCH} />);

      expect(screen.getByTestId('search-resource-results')).toHaveAttribute('data-layout', 'columns');
      expect(mockUseStreamPagination).not.toHaveBeenCalled();
    });
  });

  describe('Bookmarks Variant', () => {
    it('should render timeline with bookmarks stream', () => {
      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.BOOKMARKS} />);

      expect(screen.getByTestId('timeline-posts')).toBeInTheDocument();
      expect(mockUseStreamPagination).toHaveBeenCalledWith({
        streamId: PostStreamTypes.TIMELINE_BOOKMARKS_ALL,
      });
    });

    it('should disable pull-to-refresh for bookmarks variant', () => {
      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.BOOKMARKS} />);

      expect(mockUsePullToRefresh).toHaveBeenCalledWith(
        expect.objectContaining({
          disabled: true,
        }),
      );
    });

    it('should render the custom bookmarks empty state when the grid is empty', () => {
      mockUseStreamPagination.mockReturnValue({
        ...defaultPaginationResult,
        postIds: [],
        // A genuinely empty feed ends with reachedEnd → hasMore false. While hasMore
        // is still true, the wrapper keeps loading + the sentinel mounted instead of
        // showing the empty state (filtered stream regions may yet surface posts).
        hasMore: false,
      });
      mockUseFeedLayoutResolution.mockReturnValue({
        requestedLayout: 'columns',
        effectiveLayout: 'columns',
        isCardsActive: true,
        isVisualRequested: false,
        isVisualActive: false,
        isPhoneViewport: false,
      });

      render(
        <TimelineFeed
          variant={TIMELINE_FEED_VARIANT.BOOKMARKS}
          emptyState={<div data-testid="bookmarks-empty-state">This collection is empty.</div>}
        />,
      );

      expect(screen.getByTestId('bookmarks-empty-state')).toBeInTheDocument();
      expect(screen.queryByText('No posts found')).not.toBeInTheDocument();
    });

    it('should always use the fixed all-bookmarks stream regardless of shared filters', () => {
      // The bookmarks route exposes no filter UI; changing the shared home-store
      // content/sort must not change the bookmarks stream, and the feed must not
      // write back to the shared content filter.
      useHomeStore.setState({ content: CONTENT.COLLECTIONS, sort: SORT.ENGAGEMENT });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.BOOKMARKS} />);

      expect(mockUseStreamPagination).toHaveBeenCalledWith({
        streamId: PostStreamTypes.TIMELINE_BOOKMARKS_ALL,
      });
      // The feed leaves the shared filter state untouched.
      expect(useHomeStore.getState().content).toBe(CONTENT.COLLECTIONS);
    });
  });

  describe('Custom Variant', () => {
    it('should render timeline with custom stream', () => {
      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.CUSTOM} />);

      expect(screen.getByTestId('timeline-posts')).toBeInTheDocument();
      expect(mockUseStreamPagination).toHaveBeenCalledWith({
        streamId: 'timeline:all:all:all',
      });
    });

    it('should enable pull-to-refresh for custom variant', () => {
      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.CUSTOM} />);

      expect(mockUsePullToRefresh).toHaveBeenCalledWith(
        expect.objectContaining({
          disabled: false,
        }),
      );
    });

    it('should not sync custom feeds into the home content store', async () => {
      useHomeStore.setState({ content: CONTENT.SHORT });
      mockUseFeedLayoutResolution.mockReturnValue({
        requestedLayout: 'visual',
        effectiveLayout: 'visual',
        isCardsActive: false,
        isVisualRequested: true,
        isVisualActive: true,
        isPhoneViewport: false,
      });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.CUSTOM} />);

      await waitFor(() => {
        expect(useHomeStore.getState().content).toBe(CONTENT.SHORT);
      });
    });
  });

  describe('Hot Variant', () => {
    it('should enable pull-to-refresh for hot variant', () => {
      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOT} />);

      expect(mockUsePullToRefresh).toHaveBeenCalledWith(
        expect.objectContaining({
          disabled: false,
        }),
      );
    });
  });

  describe('Search Variant', () => {
    beforeEach(() => {
      vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    });
    afterEach(() => {
      vi.mocked(window.scrollTo).mockRestore();
      useAuthStore.setState({ currentUserPubky: null });
      useSearchStore.getState().reset();
    });
    it('renders the scoped empty action and switches only Search to All', () => {
      useAuthStore.setState({ currentUserPubky: 'viewer' });
      useSearchStore.getState().setReach(REACH.FOLLOWING);
      useHomeStore.setState({ reach: REACH.NETWORK });
      mockUseStreamPagination.mockReturnValue({
        ...defaultPaginationResult,
        postIds: [],
        loading: false,
        hasMore: false,
      });
      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.SEARCH} />);
      expect(screen.getByRole('heading', { name: 'No posts match your search' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Search in All' }));
      expect(useSearchStore.getState().reach).toBe(REACH.ALL);
      expect(useHomeStore.getState().reach).toBe(REACH.NETWORK);
      expect(screen.queryByRole('button', { name: 'Search in All' })).not.toBeInTheDocument();
    });
    it('renders the no-results state without Search in All at All reach', () => {
      useAuthStore.setState({ currentUserPubky: 'viewer' });
      mockUseStreamPagination.mockReturnValue({
        ...defaultPaginationResult,
        postIds: [],
        loading: false,
        hasMore: false,
      });
      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.SEARCH} />);
      expect(screen.getByText('Try different search terms or filters.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Search in All' })).not.toBeInTheDocument();
    });
    it('should disable pull-to-refresh for search variant', () => {
      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.SEARCH} />);

      expect(mockUsePullToRefresh).toHaveBeenCalledWith(
        expect.objectContaining({
          disabled: true,
        }),
      );
    });
  });

  describe('Pull to Refresh', () => {
    it('should show pull-to-refresh indicator when pulling on home variant', () => {
      mockUsePullToRefresh.mockReturnValue({
        state: 'pulling' as const,
        pullDistance: 50,
      });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(screen.getByTestId('pull-to-refresh-indicator')).toBeInTheDocument();
    });

    it('should show pull-to-refresh indicator when refreshing', () => {
      mockUsePullToRefresh.mockReturnValue({
        state: 'refreshing' as const,
        pullDistance: 56,
      });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(screen.getByTestId('pull-to-refresh-indicator')).toBeInTheDocument();
      expect(screen.getByTestId('pull-to-refresh-indicator')).toHaveTextContent('refreshing');
    });

    it('should not show pull-to-refresh indicator when idle', () => {
      mockUsePullToRefresh.mockReturnValue({
        state: 'idle' as const,
        pullDistance: 0,
      });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(screen.queryByTestId('pull-to-refresh-indicator')).not.toBeInTheDocument();
    });

    it('should not render pull-to-refresh indicator for disabled variants', () => {
      mockUsePullToRefresh.mockReturnValue({
        state: 'pulling' as const,
        pullDistance: 50,
      });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.BOOKMARKS} />);

      expect(screen.queryByTestId('pull-to-refresh-indicator')).not.toBeInTheDocument();
    });

    it('should pass refresh function to usePullToRefresh', () => {
      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(mockUsePullToRefresh).toHaveBeenCalledWith(
        expect.objectContaining({
          onRefresh: mockRefresh,
        }),
      );
    });
  });

  describe('Profile Variant', () => {
    const profilePubky = 'profile-user-pubky';

    const renderProfileFeed = () =>
      render(
        <ProfileProvider pubky={profilePubky}>
          <TimelineFeed variant={TIMELINE_FEED_VARIANT.PROFILE} />
        </ProfileProvider>,
      );

    /** Types into the filter bar and settles its debounce (requires fake timers). */
    const applyFilterQuery = (value: string) => {
      fireEvent.change(screen.getByRole('textbox', { name: 'Filter posts' }), { target: { value } });
      act(() => {
        vi.advanceTimersByTime(PROFILE_POSTS_FILTER_DEBOUNCE_MS);
      });
    };

    it('should show loading when profile context has no pubky', () => {
      render(
        <ProfileProvider>
          <TimelineFeed variant={TIMELINE_FEED_VARIANT.PROFILE} />
        </ProfileProvider>,
      );

      // When pubky is not available, streamId is undefined
      // TimelineFeed shows loading state and doesn't call useStreamPagination
      expect(screen.getByTestId('timeline-loading')).toBeInTheDocument();
      expect(mockUseStreamPagination).not.toHaveBeenCalled();
    });

    it('paginates the author stream and renders the filter bar when idle', () => {
      renderProfileFeed();

      expect(mockUseStreamPagination).toHaveBeenCalledWith({ streamId: `author:${profilePubky}` });
      expect(screen.getByTestId('filter-posts-bar')).toBeInTheDocument();
    });

    describe('with a settled filter query', () => {
      beforeEach(() => {
        vi.useFakeTimers();
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      it('swaps to the author-scoped content-search stream once a valid query settles', () => {
        renderProfileFeed();

        applyFilterQuery('bitcoin');

        expect(mockUseStreamPagination).toHaveBeenLastCalledWith({
          streamId: buildContentSearchStreamId('bitcoin', 'all', { type: 'author', author: profilePubky }),
        });
        // The bar survives the stream swap (focus preservation contract).
        expect(screen.getByRole('textbox', { name: 'Filter posts' })).toHaveValue('bitcoin');
      });

      it('returns to the author stream immediately when the input is cleared', () => {
        renderProfileFeed();

        applyFilterQuery('bitcoin');
        fireEvent.change(screen.getByRole('textbox', { name: 'Filter posts' }), { target: { value: '' } });

        // No debounce advance: the clear applies synchronously.
        expect(mockUseStreamPagination).toHaveBeenLastCalledWith({ streamId: `author:${profilePubky}` });
      });

      it('keeps the author stream for a query below the minimum length', () => {
        renderProfileFeed();

        applyFilterQuery('a');

        expect(mockUseStreamPagination).toHaveBeenLastCalledWith({ streamId: `author:${profilePubky}` });
      });

      it('shows the search no-results state while filtering and the regular one when idle', () => {
        mockUseStreamPagination.mockReturnValue({
          ...defaultPaginationResult,
          postIds: [],
          hasMore: false,
        });

        renderProfileFeed();
        expect(screen.getByTestId('posts-empty')).toBeInTheDocument();
        expect(screen.queryByTestId('filter-posts-empty')).not.toBeInTheDocument();

        applyFilterQuery('bitcoin');
        expect(screen.getByTestId('filter-posts-empty')).toBeInTheDocument();
        expect(screen.queryByTestId('posts-empty')).not.toBeInTheDocument();
      });
    });
  });

  describe('Profile Collections Variant', () => {
    const profilePubky = 'profile-user-pubky';

    it('should show loading when profile context has no pubky', () => {
      render(
        <ProfileProvider>
          <TimelineFeed variant={TIMELINE_FEED_VARIANT.PROFILE_COLLECTIONS} />
        </ProfileProvider>,
      );

      expect(screen.getByTestId('timeline-loading')).toBeInTheDocument();
      expect(mockUseStreamPagination).not.toHaveBeenCalled();
    });

    it('should paginate the author collections stream when pubky is available', () => {
      render(
        <ProfileProvider pubky={profilePubky}>
          <TimelineFeed variant={TIMELINE_FEED_VARIANT.PROFILE_COLLECTIONS} />
        </ProfileProvider>,
      );

      expect(mockUseStreamPagination).toHaveBeenCalledWith({
        streamId: buildAuthorCollectionsStreamId(profilePubky),
      });
    });

    it('renders the collections empty state when the author has no collections', () => {
      mockUseStreamPagination.mockReturnValue({
        ...defaultPaginationResult,
        postIds: [],
        hasMore: false,
      });

      render(
        <ProfileProvider pubky={profilePubky}>
          <TimelineFeed variant={TIMELINE_FEED_VARIANT.PROFILE_COLLECTIONS} />
        </ProfileProvider>,
      );

      expect(screen.getByTestId('collections-empty')).toBeInTheDocument();
    });
  });

  describe('Collection Variant', () => {
    const collectionAuthor = 'author-pubky';
    const collectionPost = 'collection-post';

    beforeEach(() => {
      mockUseParams.mockReturnValue({ userId: collectionAuthor, postId: collectionPost });
    });

    afterEach(() => {
      // Restore the hoisted defaults so overrides don't leak into other variants.
      mockUseParams.mockImplementation(() => ({ id: '' }));
      mockUsePostDetails.mockImplementation(() => ({ postDetails: undefined, isLoading: false }));
    });

    it('paginates the collection items stream at the max page size and reads the envelope by composite id', () => {
      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.COLLECTION} requestedLayout={LAYOUT.COLUMNS} />);

      expect(mockUseStreamPagination).toHaveBeenCalledWith({
        streamId: buildCollectionItemsStreamId(collectionAuthor, collectionPost),
        limit: NEXUS_STREAM_MAX_LIMIT,
      });
      expect(mockUsePostDetails).toHaveBeenCalledWith(`${collectionAuthor}:${collectionPost}`);
    });

    const orderedEnvelope = () =>
      mockUsePostDetails.mockReturnValue({
        postDetails: {
          content: JSON.stringify({
            name: 'Ordered',
            items: ['pubky://author_a/pub/pubky.app/posts/post_a', 'pubky://author_b/pub/pubky.app/posts/post_b'],
          }),
        },
        isLoading: false,
      });

    it('renders a signed-in viewer’s collection in envelope order', () => {
      orderedEnvelope();
      mockUseStreamPagination.mockReturnValue({
        ...defaultPaginationResult,
        postIds: ['author_b:post_b', 'author_a:post_a'],
      });
      useAuthStore.getState().init({ session: mockSession(), currentUserPubky: 'viewer' as Pubky, hasProfile: true });

      try {
        render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.COLLECTION} requestedLayout={LAYOUT.COLUMNS} />);

        expect(screen.getByTestId('timeline-posts')).toHaveAttribute(
          'data-post-ids',
          'author_a:post_a,author_b:post_b',
        );
      } finally {
        useAuthStore.getState().reset();
      }
    });

    it('mirrors the envelope for a signed-out viewer too, whose envelope the public TTL refreshes', () => {
      orderedEnvelope();
      mockUseStreamPagination.mockReturnValue({
        ...defaultPaginationResult,
        postIds: ['author_b:post_b', 'author_a:post_a'],
      });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.COLLECTION} requestedLayout={LAYOUT.COLUMNS} />);

      expect(screen.getByTestId('timeline-posts')).toHaveAttribute('data-post-ids', 'author_a:post_a,author_b:post_b');
    });

    it('hides stream ids the owner’s envelope does not list', () => {
      orderedEnvelope();
      mockUseStreamPagination.mockReturnValue({
        ...defaultPaginationResult,
        postIds: ['author_b:post_b', 'author_a:post_a', 'stranger:post_x'],
      });
      useAuthStore.getState().setCurrentUserPubky(collectionAuthor as Pubky);

      try {
        render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.COLLECTION} requestedLayout={LAYOUT.COLUMNS} />);

        // The envelope is authoritative for every viewer: a stale Nexus page cannot
        // reintroduce a removed member, and an item added elsewhere waits for the envelope.
        expect(screen.getByTestId('timeline-posts')).toHaveAttribute(
          'data-post-ids',
          'author_a:post_a,author_b:post_b',
        );
      } finally {
        useAuthStore.getState().reset();
      }
    });

    it('remounts the feed when the viewer changes so no interaction state carries over', () => {
      orderedEnvelope();
      mockUseStreamPagination.mockReturnValue({
        ...defaultPaginationResult,
        postIds: ['author_a:post_a', 'author_b:post_b'],
      });
      useAuthStore.getState().setCurrentUserPubky(collectionAuthor as Pubky);
      const feed: { current: ReturnType<typeof useTimelineFeedContext> } = { current: null };
      function FeedProbe() {
        const context = useTimelineFeedContext();
        useEffect(() => {
          feed.current = context;
        });
        return null;
      }

      try {
        render(
          <TimelineFeed variant={TIMELINE_FEED_VARIANT.COLLECTION} requestedLayout={LAYOUT.COLUMNS}>
            <FeedProbe />
          </TimelineFeed>,
        );
        expect(screen.getByTestId('timeline-posts')).toHaveAttribute(
          'data-post-ids',
          'author_a:post_a,author_b:post_b',
        );
        act(() => {
          feed.current?.removePosts?.('author_a:post_a');
        });
        expect(screen.getByTestId('timeline-posts')).toHaveAttribute('data-post-ids', 'author_b:post_b');

        act(() => {
          useAuthStore.getState().setCurrentUserPubky('viewer' as Pubky);
        });
        expect(screen.getByTestId('timeline-posts')).toHaveAttribute(
          'data-post-ids',
          'author_a:post_a,author_b:post_b',
        );
      } finally {
        useAuthStore.getState().reset();
      }
    });

    it('distinguishes a pending cache miss from a settled missing envelope', () => {
      mockUseStreamPagination.mockReturnValue({ ...defaultPaginationResult, postIds: [], hasMore: false });
      mockUsePostDetails.mockReturnValue({ postDetails: null, isLoading: true });
      const { rerender } = render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.COLLECTION} />);
      expect(screen.getByTestId('loading')).toHaveTextContent('true');
      mockUsePostDetails.mockReturnValue({ postDetails: null, isLoading: false });
      rerender(<TimelineFeed variant={TIMELINE_FEED_VARIANT.COLLECTION} />);
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
      expect(screen.getByTestId('timeline-posts')).toHaveAttribute('data-post-ids', '');
    });

    it('leaves the stream order untouched while the envelope has not resolved', () => {
      mockUseStreamPagination.mockReturnValue({
        ...defaultPaginationResult,
        postIds: ['author_b:post_b', 'author_a:post_a'],
      });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.COLLECTION} requestedLayout={LAYOUT.COLUMNS} />);

      expect(screen.getByTestId('timeline-posts')).toHaveAttribute('data-post-ids', 'author_b:post_b,author_a:post_a');
    });
  });

  describe('Loading States', () => {
    it('should show loading when streamId is undefined', () => {
      mockUseStreamIdFromFilters.mockReturnValue(asInvalid<PostStreamTypes>(undefined));

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(screen.getByTestId('timeline-loading')).toBeInTheDocument();
      // Should not call useStreamPagination when streamId is undefined
      expect(mockUseStreamPagination).not.toHaveBeenCalled();
    });

    it('should pass loading state to TimelinePosts', () => {
      mockUseStreamPagination.mockReturnValue({
        ...defaultPaginationResult,
        loading: true,
      });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(screen.getByTestId('loading')).toHaveTextContent('true');
    });

    it('should pass loadingMore state to TimelinePosts', () => {
      mockUseStreamPagination.mockReturnValue({
        ...defaultPaginationResult,
        loadingMore: true,
      });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(screen.getByTestId('loading-more')).toHaveTextContent('true');
    });

    it('should not pass loading and loadingMore state to TimelinePosts when loading is false', () => {
      mockUseStreamPagination.mockReturnValue({
        ...defaultPaginationResult,
        loading: false,
      });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(screen.getByTestId('loading-more')).not.toHaveTextContent('true');
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });
  });

  describe('Error States', () => {
    it('should pass error to TimelinePosts', () => {
      mockUseStreamPagination.mockReturnValue({
        ...defaultPaginationResult,
        error: 'Network error',
      });

      render(<TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(screen.getByTestId('error')).toHaveTextContent('Network error');
    });
  });

  describe('Context', () => {
    it('should provide prependPosts via context', async () => {
      const contextValues: ReturnType<typeof useTimelineFeedContext>[] = [];

      function ContextConsumer() {
        const value = useTimelineFeedContext();
        contextValues.push(value);
        return <div data-testid="consumer">Consumer</div>;
      }

      render(
        <TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME}>
          <ContextConsumer />
        </TimelineFeed>,
      );

      await waitFor(() => {
        const lastValue = contextValues[contextValues.length - 1];
        expect(lastValue).not.toBeNull();
        expect(lastValue?.prependPosts).toBe(mockPrependPosts);
        expect(lastValue?.prependOptimisticPosts).toBe(mockPrependOptimisticPosts);
      });
    });

    it('should return null when useTimelineFeedContext is used outside provider', () => {
      const contextValues: ReturnType<typeof useTimelineFeedContext>[] = [];

      function ContextConsumer() {
        const value = useTimelineFeedContext();
        contextValues.push(value);
        return <div>Consumer</div>;
      }

      render(<ContextConsumer />);

      expect(contextValues[contextValues.length - 1]).toBeNull();
    });
  });
});
