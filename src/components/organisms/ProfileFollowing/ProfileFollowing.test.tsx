import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useFollowUser } from '@/hooks/useFollowUser/useFollowUser';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll/useInfiniteScroll';
import { useProfileConnections } from '@/hooks/useProfileConnections/useProfileConnections';
import type { Pubky } from '@/models/models.types';
import { useProfileContext } from '@/providers/ProfileProvider/ProfileProvider';
import { asOpaque } from '@/test-utils/type-assertions';
import { ProfileFollowing } from './ProfileFollowing';

// Mock Providers
vi.mock('@/providers/ProfileProvider/ProfileProvider', () => ({
  useProfileContext: vi.fn(() => ({
    pubky: 'user123',
    isOwnProfile: true,
    isLoading: false,
  })),
}));

// Mock dependencies
vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: vi.fn((selector) => {
    const state = { currentUserPubky: 'current-user-123' };
    return selector ? selector(state) : state;
  }),
}));

// Mock Hooks
const mockUseProfileConnections = vi.fn(() => ({
  connections: [],
  count: 0,
  retainedCount: 0,
  isLoading: false,
  isLoadingMore: false,
  hasMore: false,
  loadMore: vi.fn(),
  refresh: vi.fn(),
  error: null,
  unavailable: null,
}));

const mockUseInfiniteScroll = vi.fn(() => ({
  sentinelRef: { current: null },
}));

const mockUseFollowUser = vi.fn(() => ({
  toggleFollow: vi.fn(),
  isUserLoading: vi.fn(() => false),
  isLoading: false,
  error: null,
}));

vi.mock('@/hooks/useProfileConnections/useProfileConnections', () => ({
  useProfileConnections: vi.fn(),
}));

vi.mock('@/hooks/useInfiniteScroll/useInfiniteScroll', () => ({
  useInfiniteScroll: vi.fn(),
}));

vi.mock('@/hooks/useFollowUser/useFollowUser', () => ({
  useFollowUser: vi.fn(),
}));

const mockProfileStats = vi.hoisted(() => ({ value: { followers: 0, following: 0, friends: 0 } }));

vi.mock('@/providers/ProfileStatsProvider/ProfileStatsProvider', () => ({
  useProfileStatsContext: vi.fn(() => mockProfileStats.value),
}));

// Mock Atoms
vi.mock('@/atoms/Container/Container', () => {
  return {
    Container: ({ children, className }: { children: React.ReactNode; className?: string }) => (
      <div data-testid="container" className={className}>
        {children}
      </div>
    ),
  };
});

vi.mock('@/atoms/Heading/Heading', () => {
  return {
    Heading: ({ children }: { children: React.ReactNode }) => <h5 data-testid="heading">{children}</h5>,
  };
});

vi.mock('@/atoms/Spinner/Spinner', () => {
  return {
    Spinner: () => <div data-testid="spinner">Loading...</div>,
  };
});

// Mock Molecules
vi.mock('@/molecules/FollowingEmpty/FollowingEmpty', () => {
  return {
    FollowingEmpty: () => <div data-testid="following-empty">No following</div>,
  };
});

// Mock Organisms
vi.mock('@/organisms/FullUserListItemSkeleton/FullUserListItemSkeleton', () => {
  return {
    FullUserListItemSkeleton: () => <div data-testid="user-list-item-skeleton-full">Skeleton</div>,
  };
});

vi.mock('@/organisms/UserListItem/UserListItem', () => {
  return {
    UserListItem: ({ user, followButtonVariant }: { user: { id: string }; followButtonVariant?: string }) => (
      <div data-testid="user-list-item" data-user-id={user.id} data-follow-button-variant={followButtonVariant}>
        User item
      </div>
    ),
  };
});

const mockConnections = [
  {
    id: 'user-1' as Pubky,
    name: 'John Doe',
    bio: 'Test bio',
    image: null,
    status: 'active',
    links: null,
    indexed_at: 1704067200000,
    avatarUrl: null,
    tags: [],
    stats: { tags: 10, posts: 5 },
    isFollowing: false,
  },
  {
    id: 'user-2' as Pubky,
    name: 'Jane Smith',
    bio: 'Another bio',
    image: null,
    status: 'active',
    links: null,
    indexed_at: 1704067200000,
    avatarUrl: null,
    tags: [],
    stats: { tags: 20, posts: 10 },
    isFollowing: true,
  },
];

const mockLoadingConnectionsResult = {
  connections: [],
  count: 0,
  retainedCount: 0,
  isLoading: true,
  isLoadingMore: false,
  hasMore: false,
  loadMore: vi.fn(),
  refresh: vi.fn(),
  error: null,
  unavailable: null,
};

const mockConnectionsResult = {
  connections: mockConnections,
  count: 2,
  retainedCount: 0,
  isLoading: false,
  isLoadingMore: false,
  hasMore: false,
  loadMore: vi.fn(),
  refresh: vi.fn(),
  error: null,
  unavailable: null,
};

describe('ProfileFollowing', () => {
  beforeEach(() => {
    mockProfileStats.value = { followers: 0, following: 0, friends: 0 };
    vi.mocked(useProfileConnections).mockImplementation(mockUseProfileConnections);
    vi.mocked(useInfiniteScroll).mockReturnValue(
      asOpaque<ReturnType<typeof useInfiniteScroll>>(mockUseInfiniteScroll()),
    );
    vi.mocked(useFollowUser).mockReturnValue(asOpaque<ReturnType<typeof useFollowUser>>(mockUseFollowUser()));
  });

  it('renders empty state when no connections', () => {
    render(<ProfileFollowing />);
    expect(screen.getByTestId('following-empty')).toBeInTheDocument();
  });

  it('renders loading state with skeleton list when isLoading is true', () => {
    vi.mocked(useProfileConnections).mockReturnValue(mockLoadingConnectionsResult);
    render(<ProfileFollowing />);
    expect(screen.queryByTestId('spinner')).not.toBeInTheDocument();
    expect(screen.getByTestId('heading')).toHaveTextContent('Following');
    const skeletons = screen.getAllByTestId('user-list-item-skeleton-full');
    expect(skeletons.length).toBeGreaterThan(0);
  });

  it('renders connections when there are items', () => {
    vi.mocked(useProfileConnections).mockReturnValue(mockConnectionsResult);

    render(<ProfileFollowing />);
    const userItems = screen.getAllByTestId('user-list-item');
    expect(userItems).toHaveLength(2);
    expect(userItems[0]).toHaveAttribute('data-user-id', 'user-1');
    expect(userItems[1]).toHaveAttribute('data-user-id', 'user-2');
  });

  it('passes followButtonVariant="icon" to UserListItem', () => {
    vi.mocked(useProfileConnections).mockReturnValue(mockConnectionsResult);

    render(<ProfileFollowing />);
    const userItems = screen.getAllByTestId('user-list-item');
    userItems.forEach((item) => {
      expect(item).toHaveAttribute('data-follow-button-variant', 'icon');
    });
  });

  it('shows the total following count from the profile stats, not the number of loaded rows', () => {
    mockProfileStats.value = { ...mockProfileStats.value, following: 30 };
    vi.mocked(useProfileConnections).mockReturnValue({ ...mockConnectionsResult, hasMore: true });

    render(<ProfileFollowing />);
    expect(screen.getByTestId('heading')).toHaveTextContent('Following (30)');
  });

  it('falls back to the loaded count while the profile stats are not available', () => {
    vi.mocked(useProfileConnections).mockReturnValue(mockConnectionsResult);

    render(<ProfileFollowing />);
    expect(screen.getByTestId('heading')).toHaveTextContent('Following (2)');
  });

  it('shows the loaded count once the list is exhausted, even when the cached total is higher', () => {
    mockProfileStats.value = { ...mockProfileStats.value, following: 3 };
    vi.mocked(useProfileConnections).mockReturnValue(mockConnectionsResult);

    render(<ProfileFollowing />);
    expect(screen.getByTestId('heading')).toHaveTextContent('Following (2)');
  });

  it('on the own profile, an exhausted list does not count the rows kept after an unfollow', () => {
    vi.mocked(useProfileContext).mockReturnValue({ pubky: 'current-user-123', isOwnProfile: true, isLoading: false });
    mockProfileStats.value = { ...mockProfileStats.value, following: 2 };
    vi.mocked(useProfileConnections).mockReturnValue({ ...mockConnectionsResult, retainedCount: 1 });

    render(<ProfileFollowing />);
    expect(screen.getByTestId('heading')).toHaveTextContent('Following (1)');
  });

  it('on the own profile, a fresh exhausted list wins over a stale lower total', () => {
    vi.mocked(useProfileContext).mockReturnValue({ pubky: 'current-user-123', isOwnProfile: true, isLoading: false });
    mockProfileStats.value = { ...mockProfileStats.value, following: 1 };
    vi.mocked(useProfileConnections).mockReturnValue(mockConnectionsResult);

    render(<ProfileFollowing />);
    expect(screen.getByTestId('heading')).toHaveTextContent('Following (2)');
  });

  it('keeps the total when a later page failed to load', () => {
    mockProfileStats.value = { ...mockProfileStats.value, following: 25 };
    vi.mocked(useProfileConnections).mockReturnValue({
      ...mockConnectionsResult,
      error: 'Failed to fetch connections',
    });

    render(<ProfileFollowing />);
    expect(screen.getByTestId('heading')).toHaveTextContent('Following (25)');
  });
});
