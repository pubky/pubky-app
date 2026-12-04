import { useRouter } from 'next/navigation';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TIMELINE_MAX_UNPRODUCTIVE_AUTO_LOADS } from '@/config/feed';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll/useInfiniteScroll';
import { TimelinePosts } from './Posts';
import { TimelineInterleavedItemsProvider } from './TimelineInterleavedItemsContext';

// Mock dependencies
vi.mock('next/navigation');
vi.mock('dexie-react-hooks');

vi.mock('@/hooks/useInfiniteScroll/useInfiniteScroll', () => ({
  useInfiniteScroll: vi.fn(),
}));

// Mock components
vi.mock('@/atoms/Container/Container', () => {
  return {
    Container: ({ children, ...props }: { children?: React.ReactNode; [key: string]: unknown }) => (
      <div data-testid="container" {...props}>
        {children}
      </div>
    ),
  };
});

vi.mock('@/molecules/Timeline/TimelineEndMessage', () => {
  return {
    TimelineEndMessage: () => <div data-testid="timeline-end-message">End of timeline</div>,
  };
});

vi.mock('@/molecules/Timeline/TimelineError', () => {
  return {
    TimelineError: ({ message }: { message: string }) => <div data-testid="timeline-error">Error: {message}</div>,
  };
});

vi.mock('@/molecules/Timeline/TimelineLoading', () => {
  return {
    TimelineLoading: () => <div data-testid="timeline-loading">Loading...</div>,
  };
});

vi.mock('@/molecules/Timeline/TimelineLoadingMore', () => {
  return {
    TimelineLoadingMore: () => <div data-testid="timeline-loading-more">Loading more...</div>,
  };
});

vi.mock('@/molecules/Timeline/TimelineLoadMore', () => {
  return {
    TimelineLoadMore: ({ onLoadMore }: { onLoadMore: () => void }) => (
      <button data-testid="timeline-load-more" onClick={onLoadMore}>
        Load more
      </button>
    ),
  };
});

vi.mock('@/molecules/Timeline/TimelineStateWrapper/TimelineStateWrapper', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/molecules/Timeline/TimelineStateWrapper/TimelineStateWrapper')>();
  return {
    ...actual,
    TimelineStateWrapper: ({
      loading,
      error,
      hasItems,
      hasMore,
      children,
      emptyComponent,
    }: {
      loading: boolean;
      error: string | null;
      hasItems: boolean;
      hasMore?: boolean;
      children: React.ReactNode;
      emptyComponent?: React.ReactNode;
    }) => {
      if (loading) return <div data-testid="timeline-loading">Loading...</div>;
      if (error && !hasItems) return <div data-testid="timeline-initial-error">Error: {error}</div>;
      if (!hasItems && hasMore)
        return (
          <>
            <div data-testid="timeline-loading">Loading...</div>
            {children}
          </>
        );
      if (!hasItems) return <>{emptyComponent ?? <div data-testid="timeline-empty">No posts</div>}</>;
      return <>{children}</>;
    },
  };
});

vi.mock('@/organisms/PostMain/PostMain', () => {
  return {
    PostMain: ({ postId, onClick, ...props }: { postId: string; onClick: () => void; [key: string]: unknown }) => (
      <div data-testid={`post-${postId}`} onClick={onClick} {...props} />
    ),
  };
});

vi.mock('@/organisms/Timeline/PostReplies/PostReplies', () => {
  return {
    TimelinePostReplies: ({ postId }: { postId: string }) => <div data-testid={`replies-${postId}`} />,
  };
});

const mockPush = vi.fn();
const mockUseLiveQuery = vi.mocked(useLiveQuery);
const mockUseRouter = vi.mocked(useRouter);
const mockUseInfiniteScroll = vi.mocked(useInfiniteScroll);

const mockPostIds = ['author1:post1', 'author2:post2', 'author3:post3'];
describe('TimelinePosts', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Mock router
    mockUseRouter.mockReturnValue({
      push: mockPush,
      back: vi.fn(),
      forward: vi.fn(),
      refresh: vi.fn(),
      replace: vi.fn(),
      prefetch: vi.fn(),
      bfcacheId: '',
    } as ReturnType<typeof useRouter>);

    mockUseInfiniteScroll.mockReturnValue({
      sentinelRef: vi.fn(),
      isStalled: false,
      resumeAutoLoad: vi.fn(),
    });

    // Mock useLiveQuery to return no replies by default
    mockUseLiveQuery.mockImplementation((_queryFn, deps) => ({
      query: deps?.[0],
      data: { id: 'test', replies: 0, tags: 0, unique_tags: 0, reposts: 0 },
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Loading States', () => {
    it('should render loading state initially', async () => {
      render(
        <TimelinePosts
          postIds={[]}
          loading={true}
          loadingMore={false}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );

      expect(screen.getByTestId('timeline-loading')).toBeInTheDocument();
    });

    it('should render posts after successful fetch', async () => {
      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.queryByTestId('timeline-loading')).not.toBeInTheDocument();
        expect(screen.queryByTestId('timeline-loading-more')).not.toBeInTheDocument();
      });
    });

    it('should show loading more indicator when paginating', async () => {
      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={true}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByTestId('timeline-loading-more')).toBeInTheDocument();
      });
    });
  });

  describe('Empty States', () => {
    it('keeps loading and the sentinel mounted when empty but hasMore (filtered stream region)', () => {
      // Regression: a fully-filtered first load round returns zero visible posts with
      // hasMore=true. Showing the empty state would unmount the infinite-scroll
      // sentinel and stall the feed permanently ("No posts found" one round away
      // from real posts). The wrapper must keep loading + children mounted instead.
      render(
        <TimelinePosts
          postIds={[]}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );

      expect(screen.queryByTestId('timeline-empty')).not.toBeInTheDocument();
      expect(screen.getByTestId('timeline-loading')).toBeInTheDocument();
      // Children mounted → the feed container (and with it the sentinel) exists.
      expect(screen.getByRole('feed')).toBeInTheDocument();
    });

    it('should render empty state when no posts are returned', async () => {
      render(
        <TimelinePosts
          postIds={[]}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={false}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByTestId('timeline-empty')).toBeInTheDocument();
        expect(screen.queryByTestId('timeline-loading')).not.toBeInTheDocument();
        expect(screen.queryByTestId('timeline-loading-more')).not.toBeInTheDocument();
      });
    });

    it('renders a supplied empty state when no posts are returned', () => {
      render(
        <TimelinePosts
          postIds={[]}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={false}
          loadMore={vi.fn()}
          emptyState={<div data-testid="custom-empty">Collection is empty</div>}
        />,
      );

      expect(screen.getByTestId('custom-empty')).toBeInTheDocument();
      expect(screen.queryByTestId('timeline-empty')).not.toBeInTheDocument();
    });

    it('renders the custom empty state followed by a trailing CTA', () => {
      render(
        <TimelinePosts
          postIds={[]}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={false}
          loadMore={vi.fn()}
          emptyState={<div data-testid="custom-empty">Collection is empty</div>}
          trailingSlot={<button data-testid="trailing-cta">Add content</button>}
        />,
      );

      expect(screen.getByTestId('custom-empty')).toBeInTheDocument();
      expect(screen.getByTestId('trailing-cta')).toBeInTheDocument();
    });

    it('reports a failed load beside the trailing CTA instead of the custom empty state', () => {
      render(
        <TimelinePosts
          postIds={[]}
          loading={false}
          loadingMore={false}
          error="Network error"
          hasMore={false}
          loadMore={vi.fn()}
          emptyState={<div data-testid="custom-empty">Collection is empty</div>}
          trailingSlot={<button data-testid="trailing-cta">Add content</button>}
        />,
      );

      expect(screen.getByText('Error: Network error')).toBeInTheDocument();
      expect(screen.queryByTestId('custom-empty')).not.toBeInTheDocument();
      expect(screen.getByTestId('trailing-cta')).toBeInTheDocument();
    });

    it('should render end message when no more posts to load', async () => {
      const fewPosts = ['author1:post1', 'author2:post2']; // Less than NEXUS_POSTS_PER_PAGE

      render(
        <TimelinePosts
          postIds={fewPosts}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={false}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByTestId('timeline-end-message')).toBeInTheDocument();
        expect(screen.queryByTestId('timeline-loading')).not.toBeInTheDocument();
        expect(screen.queryByTestId('timeline-loading-more')).not.toBeInTheDocument();
      });
    });
  });

  describe('Error States', () => {
    it('should render error state on initial fetch failure', async () => {
      render(
        <TimelinePosts
          postIds={[]}
          loading={false}
          loadingMore={false}
          error="Network error"
          hasMore={false}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByTestId('timeline-initial-error')).toBeInTheDocument();
        expect(screen.getByText(/network error/i)).toBeInTheDocument();
        expect(screen.queryByTestId('timeline-loading')).not.toBeInTheDocument();
        expect(screen.queryByTestId('timeline-loading-more')).not.toBeInTheDocument();
      });
    });

    it('should show error message when pagination fails', async () => {
      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error="Pagination failed"
          hasMore={false}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByTestId('timeline-error')).toBeInTheDocument();
        expect(screen.queryByTestId('timeline-loading')).not.toBeInTheDocument();
        expect(screen.queryByTestId('timeline-loading-more')).not.toBeInTheDocument();
      });
    });

    it('should stop loading more posts after pagination error', async () => {
      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error="Pagination failed"
          hasMore={false}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByTestId('timeline-error')).toBeInTheDocument();
        expect(screen.queryByTestId('timeline-loading-more')).not.toBeInTheDocument();
      });
    });
  });

  describe('Post Rendering', () => {
    it('should render all fetched posts', async () => {
      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        mockPostIds.forEach((postId) => {
          expect(screen.getByTestId(`post-${postId}`)).toBeInTheDocument();
        });
      });
    });

    it('should render PostWithReplies for each post', async () => {
      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        const postContainers = screen.getAllByTestId(/^post-/);
        expect(postContainers).toHaveLength(mockPostIds.length);
      });
    });

    it('should make all post cards individually tabbable', async () => {
      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getAllByRole('article')).toHaveLength(mockPostIds.length);
      });

      const cards = screen.getAllByRole('article');
      expect(cards[0]).toHaveAttribute('tabindex', '0');
      expect(cards[1]).toHaveAttribute('tabindex', '0');
      expect(cards[2]).toHaveAttribute('tabindex', '0');
    });

    it('should render posts with correct keys', async () => {
      const { container } = render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        const posts = container.querySelectorAll('[data-testid^="post-"]');
        expect(posts).toHaveLength(mockPostIds.length);
      });
    });
  });

  describe('Pagination', () => {
    it('should call loadMore when infinite scroll triggers', async () => {
      const mockLoadMore = vi.fn();
      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={true}
          loadMore={mockLoadMore}
        />,
      );

      await waitFor(() => {
        expect(screen.getByTestId('post-author1:post1')).toBeInTheDocument();
      });

      const { onLoadMore } = mockUseInfiniteScroll.mock.calls[0][0];
      await onLoadMore();

      expect(mockLoadMore).toHaveBeenCalled();
    });

    it('should show end message when hasMore is false', async () => {
      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={false}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByTestId('timeline-end-message')).toBeInTheDocument();
      });
    });

    it('should show loading more indicator when loadingMore is true', async () => {
      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={true}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByTestId('timeline-loading-more')).toBeInTheDocument();
      });
    });

    it('renders a trailing CTA after populated List posts without an end message', () => {
      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={false}
          loadMore={vi.fn()}
          trailingSlot={<button data-testid="trailing-cta">Add content</button>}
          showEndMessage={false}
        />,
      );

      expect(screen.getByTestId('trailing-cta')).toBeInTheDocument();
      expect(screen.queryByTestId('timeline-end-message')).not.toBeInTheDocument();
    });
  });

  describe('Stream Changes', () => {
    it('should render posts with provided props', async () => {
      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByTestId('post-author1:post1')).toBeInTheDocument();
      });
    });

    it('should handle large number of posts in list', async () => {
      const largePostCount = 2100;
      const largePostIds = Array.from({ length: largePostCount }, (_, i) => `author${i + 1}:post${i + 1}`);
      render(
        <TimelinePosts
          postIds={largePostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        const postContainers = screen.getAllByTestId(/^post-/);
        expect(postContainers).toHaveLength(largePostCount);
        expect(screen.getByTestId('post-author1:post1')).toBeInTheDocument();
        expect(screen.getByTestId(`post-author${largePostCount}:post${largePostCount}`)).toBeInTheDocument();
      });
    });
  });

  describe('Infinite scroll configuration', () => {
    it('should configure infinite scroll with correct parameters', async () => {
      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(mockUseInfiniteScroll).toHaveBeenCalledWith({
          onLoadMore: expect.any(Function),
          hasMore: expect.any(Boolean),
          isLoading: expect.any(Boolean),
          threshold: 3000,
          debounceMs: 20,
          // Rounds that do not grow the list are budgeted so a filtered region cannot
          // chain loads to the end of the stream (#2523).
          itemCount: mockPostIds.length,
          maxUnproductiveLoads: TIMELINE_MAX_UNPRODUCTIVE_AUTO_LOADS,
        });
      });
    });

    it('replaces the sentinel with a manual Load more once auto-loading stalls', async () => {
      const resumeAutoLoad = vi.fn();
      mockUseInfiniteScroll.mockReturnValue({
        sentinelRef: vi.fn(),
        isStalled: true,
        resumeAutoLoad,
      });

      const { container } = render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );

      expect(container.querySelector('.h-5')).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId('timeline-load-more'));
      expect(resumeAutoLoad).toHaveBeenCalledTimes(1);
    });

    it('hides the manual Load more while a resumed load is in flight or the stream has ended', () => {
      mockUseInfiniteScroll.mockReturnValue({
        sentinelRef: vi.fn(),
        isStalled: true,
        resumeAutoLoad: vi.fn(),
      });

      const { rerender } = render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={true}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );
      expect(screen.queryByTestId('timeline-load-more')).not.toBeInTheDocument();
      expect(screen.getByTestId('timeline-loading-more')).toBeInTheDocument();

      rerender(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={false}
          loadMore={vi.fn()}
        />,
      );
      expect(screen.queryByTestId('timeline-load-more')).not.toBeInTheDocument();
    });

    it('should render sentinel element for infinite scroll', async () => {
      mockUseInfiniteScroll.mockReturnValue({
        sentinelRef: vi.fn(),
        isStalled: false,
        resumeAutoLoad: vi.fn(),
      });

      const { container } = render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        const sentinel = container.querySelector('.h-5');
        expect(sentinel).toBeInTheDocument();
      });
    });

    it('should pass hasMore to infinite scroll hook', async () => {
      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={false}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        const { hasMore } = mockUseInfiniteScroll.mock.calls[0][0];
        expect(hasMore).toBe(false);
      });
    });

    it('should pass loadingMore to infinite scroll hook', async () => {
      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={true}
          error={null}
          hasMore={true}
          loadMore={vi.fn()}
        />,
      );

      await waitFor(() => {
        const { isLoading } = mockUseInfiniteScroll.mock.calls[0][0];
        expect(isLoading).toBe(true);
      });
    });
  });

  describe('a collection’s other items', () => {
    const uriOf = (postId: string) => `pubky://${postId.replace(':', '/pub/pubky.app/posts/')}`;
    const LINK_ONE = 'https://example.org/articles/one';
    const LINK_TWO = 'https://example.org/articles/two';
    const renderItem = (uri: string) => <div data-testid="link" data-order={uri} />;
    const shown = () =>
      Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="post-"], [data-testid="link"]')).map(
        (cell) => cell.dataset.order ?? cell.dataset.testid,
      );
    const renderFeed = (
      itemUris: string[],
      props: Partial<React.ComponentProps<typeof TimelinePosts>> = {},
      postIds: string[] = mockPostIds,
    ) =>
      render(
        <TimelineInterleavedItemsProvider value={{ itemUris, renderItem }}>
          <TimelinePosts
            postIds={postIds}
            loading={false}
            loadingMore={false}
            error={null}
            hasMore={false}
            loadMore={vi.fn()}
            {...props}
          />
        </TimelineInterleavedItemsProvider>,
      );

    it('draws them among the posts, each at its saved place', () => {
      const [first, second, third] = mockPostIds;
      renderFeed([LINK_ONE, uriOf(first), uriOf(second), LINK_TWO, uriOf(third)]);

      expect(shown()).toEqual([LINK_ONE, `post-${first}`, `post-${second}`, LINK_TWO, `post-${third}`]);
      // Cells of the same list as the posts.
      const feed = screen.getByRole('feed');
      screen.getAllByTestId('link').forEach((link) => expect(link.parentElement).toBe(feed));
    });

    it('shows a collection of links only instead of the empty state', () => {
      renderFeed([LINK_TWO, LINK_ONE], { emptyState: <p>Nothing here</p>, trailingSlot: <button>Add</button> }, []);

      expect(shown()).toEqual([LINK_TWO, LINK_ONE]);
      expect(screen.queryByText('Nothing here')).not.toBeInTheDocument();
      expect(screen.queryByTestId('timeline-empty')).not.toBeInTheDocument();
    });

    it('keeps the links and reports a failed load of the posts under them', () => {
      renderFeed([LINK_ONE, uriOf(mockPostIds[0])], { error: 'Network error' }, []);

      expect(shown()).toEqual([LINK_ONE]);
      expect(screen.queryByTestId('timeline-initial-error')).not.toBeInTheDocument();
      expect(screen.getAllByText(/network error/i)).toHaveLength(1);
    });

    it('reports a failed load once beside the trailing CTA', () => {
      renderFeed([LINK_ONE], { error: 'Network error', trailingSlot: <button>Add</button> }, []);

      expect(shown()).toEqual([LINK_ONE]);
      expect(screen.getAllByText(/network error/i)).toHaveLength(1);
    });

    it('draws posts alone without a provider, and for a list of posts only', () => {
      const postsOnly = renderFeed(mockPostIds.map(uriOf));
      expect(shown()).toEqual(mockPostIds.map((postId) => `post-${postId}`));
      postsOnly.unmount();

      render(
        <TimelinePosts
          postIds={mockPostIds}
          loading={false}
          loadingMore={false}
          error={null}
          hasMore={false}
          loadMore={vi.fn()}
        />,
      );
      expect(shown()).toEqual(mockPostIds.map((postId) => `post-${postId}`));
    });
  });

  it('should match snapshot for empty state', async () => {
    render(
      <TimelinePosts
        postIds={[]}
        loading={false}
        loadingMore={false}
        error={null}
        hasMore={false}
        loadMore={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('timeline-empty')).toBeInTheDocument();
    });
  });

  it('should match snapshot for error state', async () => {
    render(
      <TimelinePosts
        postIds={[]}
        loading={false}
        loadingMore={false}
        error="Network error"
        hasMore={false}
        loadMore={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('timeline-initial-error')).toBeInTheDocument();
    });
  });

  it('should match snapshot with posts', async () => {
    render(
      <TimelinePosts
        postIds={mockPostIds}
        loading={false}
        loadingMore={false}
        error={null}
        hasMore={true}
        loadMore={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.queryByTestId('timeline-loading')).not.toBeInTheDocument();
    });
  });
});
