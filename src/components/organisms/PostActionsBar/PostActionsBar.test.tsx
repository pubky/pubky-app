import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '@/atoms/Tooltip/Tooltip';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import type { Pubky } from '@/models/models.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { PostActionsBar } from './PostActionsBar';

const VIEWER = 'viewer-pubky' as Pubky;

/** Runs the app on the local index for a signed-in viewer, as counts are then of their network. */
function runLocalIndexForViewer() {
  process.env.PUBKY_RUNTIME_INDEXER_SOURCES = 'local';
  resetRuntimeConfigForTests();
  useAuthStore.setState({ currentUserPubky: VIEWER });
}

function runNexus() {
  delete process.env.PUBKY_RUNTIME_INDEXER_SOURCES;
  resetRuntimeConfigForTests();
  useAuthStore.setState({ ...authInitialState });
}

// Mock hooks
const mockUsePostCounts = vi.fn();
const mockUsePostDetails = vi.fn();
const mockUseBookmark = vi.fn();
const tagsMayGrow = vi.hoisted(() => ({ current: false }));

vi.mock('@/hooks/useLocalIndexFacts/useLocalIndexFacts', () => ({
  useTagsArriving: () => tagsMayGrow.current,
}));

vi.mock('@/hooks/usePostCounts/usePostCounts', () => ({
  usePostCounts: (postId: string) => mockUsePostCounts(postId),
}));

vi.mock('@/hooks/usePostDetails/usePostDetails', () => ({
  usePostDetails: (postId: string) => mockUsePostDetails(postId),
}));

vi.mock('@/hooks/useBookmark/useBookmark', () => ({
  useBookmark: (postId: string) => mockUseBookmark(postId),
}));

vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useIsAuthenticated: () => true,
  useRequireAuth: () => ({
    waitForAuth: async () => true,
    requireAuth: <T,>(action: () => T) => action(),
  }),
}));

// Use real libs - use actual implementations

// Mock PostMenuActions
vi.mock('@/organisms/PostMenuActions/PostMenuActions', () => {
  return {
    PostMenuActions: ({ postId, trigger }: { postId: string; trigger: React.ReactNode }) => (
      <div data-testid="post-menu-actions" data-post-id={postId}>
        {trigger}
      </div>
    ),
  };
});

vi.mock('../PostSavePicker/PostSavePicker', () => {
  return {
    PostSavePicker: ({ postId }: { postId: string }) => (
      <button aria-label="Save post" data-testid="post-save-picker" data-post-id={postId}>
        Save
      </button>
    ),
  };
});

// Minimal atoms used by PostActionsBar
vi.mock('@/atoms/Button/Button', () => {
  return {
    Button: ({
      children,
      onClick,
      className,
      variant,
      size,
      style,
      'aria-label': aria,
    }: {
      children: React.ReactNode;
      onClick?: React.MouseEventHandler;
      className?: string;
      variant?: string;
      size?: string;
      style?: React.CSSProperties;
      'aria-label'?: string;
    }) => (
      <button
        onClick={onClick}
        className={className}
        data-variant={variant}
        data-size={size}
        style={style}
        aria-label={aria}
      >
        {children}
      </button>
    ),
  };
});

vi.mock('@/atoms/Container/Container', () => {
  return {
    Container: ({ children, className }: { children: React.ReactNode; className?: string }) => (
      <div data-testid="actions-container" data-class-name={className}>
        {children}
      </div>
    ),
  };
});

vi.mock('@/atoms/Skeleton/Skeleton', () => {
  return {
    Skeleton: ({ className }: { className?: string }) => <div data-testid="skeleton" className={className} />,
  };
});

vi.mock('@/atoms/Typography/Typography', () => {
  return {
    Typography: ({
      children,
      as: Tag = 'span',
      className,
    }: {
      children: React.ReactNode;
      as?: React.ElementType;
      className?: string;
      overrideDefaults?: boolean;
    }) => (
      <Tag data-testid="typography" className={className}>
        {children}
      </Tag>
    ),
  };
});

describe('PostActionsBar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tagsMayGrow.current = false;
    // Default mock implementations
    mockUseBookmark.mockReturnValue({
      isBookmarked: false,
      isLoading: false,
      isToggling: false,
      toggle: vi.fn(),
    });
    mockUsePostDetails.mockReturnValue({
      postDetails: { kind: 'short' },
      isLoading: false,
    });
  });

  it('keeps every count and action in the standard row, saving the feed entry', () => {
    mockUsePostCounts.mockReturnValue({ postCounts: { unique_tags: 0, replies: 8, reposts: 3 }, isLoading: false });
    const onTagClick = vi.fn();
    const onReplyClick = vi.fn();
    const onRepostClick = vi.fn();
    render(
      <PostActionsBar
        postId="author:original"
        savePostId="viewer:repost"
        onTagClick={onTagClick}
        onReplyClick={onReplyClick}
        onRepostClick={onRepostClick}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Tag post (0)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reply to post (8)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Repost (3)' }));
    expect(onTagClick).toHaveBeenCalledOnce();
    expect(onReplyClick).toHaveBeenCalledOnce();
    expect(onRepostClick).toHaveBeenCalledOnce();
    expect(screen.getByTestId('post-save-picker')).toHaveAttribute('data-post-id', 'viewer:repost');
    expect(screen.getByRole('button', { name: 'More options' })).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(5);
  });

  it('holds back a tag count of zero while tags may still arrive, and shows a count it has', () => {
    tagsMayGrow.current = true;
    mockUsePostCounts.mockReturnValue({ postCounts: { unique_tags: 0, replies: 0, reposts: 0 }, isLoading: false });
    const { rerender } = render(<PostActionsBar postId="post-1" />);

    expect(screen.getByRole('button', { name: 'Tag post, tags still arriving' })).toBeInTheDocument();
    expect(screen.getByTestId('post-tag-count-arriving')).toBeInTheDocument();

    mockUsePostCounts.mockReturnValue({ postCounts: { unique_tags: 2, replies: 0, reposts: 0 }, isLoading: false });
    rerender(<PostActionsBar postId="post-1" />);
    expect(screen.getByRole('button', { name: 'Tag post (2)' })).toBeInTheDocument();
    expect(screen.queryByTestId('post-tag-count-arriving')).not.toBeInTheDocument();
  });

  it('keeps saved membership on the repost while actions address the original', () => {
    mockUsePostCounts.mockReturnValue({
      postCounts: { tags: 0, unique_tags: 0, replies: 1, reposts: 1 },
      isLoading: false,
    });
    render(<PostActionsBar postId="author:original" savePostId="me:repost" />);
    expect(screen.getByTestId('post-save-picker')).toHaveAttribute('data-post-id', 'me:repost');
    expect(screen.getByTestId('post-menu-actions')).toHaveAttribute('data-post-id', 'author:original');
    expect(mockUsePostCounts).toHaveBeenCalledWith('author:original');
  });

  it('shows skeleton loading state while counts are not available', () => {
    mockUsePostCounts.mockReturnValue({ postCounts: null, isLoading: true });

    render(<PostActionsBar postId="post-1" />);
    expect(screen.getAllByTestId('skeleton').length).toBeGreaterThan(0);
  });

  it('renders all action buttons with counts and aria labels', () => {
    mockUsePostCounts.mockReturnValue({
      postCounts: { tags: 3, unique_tags: 3, replies: 5, reposts: 2 },
      isLoading: false,
    });

    render(<PostActionsBar postId="post-2" />);

    expect(screen.getByRole('button', { name: 'Tag post (3)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reply to post (5)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Repost (2)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save post' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More options' })).toBeInTheDocument();
  });

  it('invokes callbacks when buttons are clicked', () => {
    mockUsePostCounts.mockReturnValue({
      postCounts: { tags: 1, unique_tags: 1, replies: 1, reposts: 1 },
      isLoading: false,
    });

    const onTagClick = vi.fn();
    const onReplyClick = vi.fn();
    const onRepostClick = vi.fn();

    render(
      <PostActionsBar
        postId="post-3"
        onTagClick={onTagClick}
        onReplyClick={onReplyClick}
        onRepostClick={onRepostClick}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Tag post (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reply to post (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Repost (1)' }));

    expect(onTagClick).toHaveBeenCalledTimes(1);
    expect(onReplyClick).toHaveBeenCalledTimes(1);
    expect(onRepostClick).toHaveBeenCalledTimes(1);
  });

  it('renders the save picker for bookmark and collection saves', () => {
    mockUsePostCounts.mockReturnValue({
      postCounts: { tags: 1, unique_tags: 1, replies: 1, reposts: 1 },
      isLoading: false,
    });
    render(<PostActionsBar postId="post-bookmark" />);

    expect(screen.getByTestId('post-save-picker')).toHaveAttribute('data-post-id', 'post-bookmark');
  });

  it('hides the save picker for collection posts', () => {
    mockUsePostCounts.mockReturnValue({
      postCounts: { tags: 1, unique_tags: 1, replies: 1, reposts: 1 },
      isLoading: false,
    });
    mockUsePostDetails.mockReturnValue({
      postDetails: { kind: 'collection' },
      isLoading: false,
    });

    render(<PostActionsBar postId="collection-author:collection-post" />);

    expect(screen.queryByTestId('post-save-picker')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tag post (1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More options' })).toBeInTheDocument();
  });

  it('applies the visual variant classes to the action buttons', () => {
    mockUsePostCounts.mockReturnValue({
      postCounts: { tags: 2, unique_tags: 2, replies: 3, reposts: 4 },
      isLoading: false,
    });

    render(<PostActionsBar postId="post-visual" variant="visual" />);

    expect(screen.getByRole('button', { name: 'Tag post (2)' })).toHaveClass(
      'border-white/10',
      'bg-black/40',
      'text-white',
      'hover:border-white/30',
      'hover:bg-black/70',
    );
    expect(screen.getAllByTestId('typography')[0]).toHaveClass('text-white/80');
  });

  describe('with the local index', () => {
    afterEach(runNexus);

    it('says the tag, reply and repost counts are of the viewer network', () => {
      runLocalIndexForViewer();
      mockUsePostCounts.mockReturnValue({ postCounts: { unique_tags: 2, replies: 8, reposts: 3 }, isLoading: false });
      render(
        <TooltipProvider>
          <PostActionsBar postId="author:original" />
        </TooltipProvider>,
      );

      expect(screen.getByRole('button', { name: 'Tag post (2), in your network' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Reply to post (8), in your network' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Repost (3), in your network' })).toBeInTheDocument();
      expect(screen.getByText('8')).toBeInTheDocument();
    });
  });
});
