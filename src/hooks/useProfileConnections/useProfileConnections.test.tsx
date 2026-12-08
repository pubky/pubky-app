import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pubky } from '@/models/models.types';
import type { UserRelationshipsModelSchema } from '@/models/user/relationships/userRelationships.schema';
import type { NexusUserCounts, NexusUserDetails } from '@/services/nexus/nexus.types';
import { CONNECTION_TYPE, type ConnectionType, useProfileConnections } from './useProfileConnections';

// Hoist mock functions before vi.mock
const mockMocks = vi.hoisted(() => {
  const mockGetOrFetchStreamSlice = vi.fn();
  const mockBulkGetDetails = vi.fn();
  const mockBulkGetCounts = vi.fn();
  const mockBulkGetRelationships = vi.fn();
  const mockGetAvatarUrl = vi.fn();
  return {
    mockGetOrFetchStreamSlice,
    mockBulkGetDetails,
    mockBulkGetCounts,
    mockBulkGetRelationships,
    mockGetAvatarUrl,
  };
});

// Mock direct dependencies
const mockCurrentUserPubky = 'user123';
vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: vi.fn(() => ({
    currentUserPubky: mockCurrentUserPubky,
  })),
}));
vi.mock('@/controllers/stream/users/users', () => ({
  StreamUserController: {
    getOrFetchStreamSlice: mockMocks.mockGetOrFetchStreamSlice,
  },
}));
vi.mock('@/controllers/user/user', () => ({
  UserController: {
    bulkGetDetails: mockMocks.mockBulkGetDetails,
    bulkGetCounts: mockMocks.mockBulkGetCounts,
    bulkGetRelationships: mockMocks.mockBulkGetRelationships,
  },
}));
vi.mock('@/controllers/file/file', () => ({
  FileController: {
    getAvatarUrl: mockMocks.mockGetAvatarUrl,
  },
}));
vi.mock('@/models/user/details/userDetails', () => ({
  UserDetailsModel: {
    table: {
      where: vi.fn(() => ({
        anyOf: vi.fn(() => ({
          toArray: vi.fn().mockResolvedValue([]),
        })),
      })),
    },
  },
}));
vi.mock('@/models/user/counts/userCounts', () => ({
  UserCountsModel: {
    table: {
      where: vi.fn(() => ({
        anyOf: vi.fn(() => ({
          toArray: vi.fn().mockResolvedValue([]),
        })),
      })),
    },
  },
}));

// Mock Config
vi.mock('@/config/nexus', () => ({
  NEXUS_USERS_PER_PAGE: 20,
}));

vi.mock('@/config/moderation', () => ({
  MODERATED_TAGS: ['nudity'],
}));

// Mock dexie-react-hooks
let mockUserDetailsMap = new Map<Pubky, NexusUserDetails>();
let mockUserCountsMap = new Map<Pubky, NexusUserCounts>();
let mockUserRelationshipsMap = new Map<Pubky, UserRelationshipsModelSchema>();
let mockCachedStream: Pubky[] | null = null;
let mockCachedStreamsByStreamId = new Map<string, Pubky[] | null>();
let mockLingeringCachedEntry: { streamId: string; stream: Pubky[] | null } | null = null;

const mockUseLiveQuery = vi.fn(<T,>(queryFn: () => Promise<T> | T, deps: unknown[], defaultValue: T): T => {
  // Stream cache query: deps is [streamId]
  if (deps && deps.length === 1 && typeof deps[0] === 'string') {
    const streamId = deps[0];
    if (mockLingeringCachedEntry) return mockLingeringCachedEntry as T;
    if (mockCachedStreamsByStreamId.has(streamId)) {
      const stream = mockCachedStreamsByStreamId.get(streamId) ?? null;
      return { streamId, stream: stream ? [...stream] : null } as T;
    }
    return { streamId, stream: mockCachedStream } as T;
  }

  // Check which query function is being called based on dependencies
  if (deps && deps[0] && Array.isArray(deps[0])) {
    // Determine which map to return based on the query function
    const queryFnString = queryFn.toString();
    if (queryFnString.includes('getManyDetails') || queryFnString.includes('UserController.getManyDetails')) {
      return mockUserDetailsMap as T;
    }
    if (queryFnString.includes('getManyCounts') || queryFnString.includes('UserController.getManyCounts')) {
      return mockUserCountsMap as T;
    }
    if (
      queryFnString.includes('getManyRelationships') ||
      queryFnString.includes('UserController.getManyRelationships')
    ) {
      return mockUserRelationshipsMap as T;
    }
  }
  return defaultValue;
});

vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: <T,>(queryFn: () => Promise<T> | T, deps: unknown[], defaultValue: T): T =>
    mockUseLiveQuery(queryFn, deps, defaultValue) as T,
}));

describe('useProfileConnections', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset to default empty state
    mockMocks.mockGetOrFetchStreamSlice.mockResolvedValue({
      nextPageIds: [],
      skip: 0,
      isExhausted: true,
    });
    mockUserDetailsMap = new Map();
    mockUserCountsMap = new Map();
    mockUserRelationshipsMap = new Map();
    mockCachedStream = null;
    mockCachedStreamsByStreamId = new Map();
    mockLingeringCachedEntry = null;
    mockMocks.mockGetAvatarUrl.mockReturnValue(null);
  });

  it('provides loadMore and refresh functions', async () => {
    const { result } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWERS));

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(typeof result.current.loadMore).toBe('function');
    expect(typeof result.current.refresh).toBe('function');
  });

  it('has correct initial state', async () => {
    const { result } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWERS));

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.isLoadingMore).toBe(false);
    expect(result.current.error).toBe(null);
    expect(result.current.hasMore).toBe(false); // No results means no more
  });

  it('returns count matching connections length', async () => {
    const { result } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWERS));

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.count).toBe(result.current.connections.length);
  });

  describe('without data', () => {
    it('returns empty connections array initially for FOLLOWERS', async () => {
      const { result } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWERS));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.connections).toHaveLength(0);
      expect(result.current.count).toBe(0);
    });

    it('returns empty connections array initially for FOLLOWING', async () => {
      const { result } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWING));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.connections).toHaveLength(0);
      expect(result.current.count).toBe(0);
    });

    it('returns empty connections array initially for FRIENDS', async () => {
      const { result } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FRIENDS));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.connections).toHaveLength(0);
      expect(result.current.count).toBe(0);
    });
  });

  describe('with data', () => {
    beforeEach(() => {
      const userIds: Pubky[] = ['user-1', 'user-2'] as Pubky[];
      mockMocks.mockGetOrFetchStreamSlice.mockResolvedValue({
        nextPageIds: userIds,
        skip: 2,
        isExhausted: true,
      });

      mockUserDetailsMap = new Map<Pubky, NexusUserDetails>([
        [
          'user-1',
          {
            id: 'user-1' as Pubky,
            name: 'John Doe',
            bio: 'Test bio',
            image: 'image-1',
            status: 'active',
            links: null,
            indexed_at: 1704067200000,
          },
        ],
        [
          'user-2',
          {
            id: 'user-2' as Pubky,
            name: 'Jane Smith',
            bio: 'Another bio',
            image: null,
            status: 'active',
            links: null,
            indexed_at: 1704067200000,
          },
        ],
      ]);

      mockUserCountsMap = new Map<Pubky, NexusUserCounts>([
        [
          'user-1',
          {
            tagged: 4,
            tags: 10,
            unique_tags: 10,
            posts: 5,
            replies: 0,
            following: 0,
            followers: 0,
            friends: 0,
            collections: 0,
            bookmarks: 0,
          },
        ],
        [
          'user-2',
          {
            tagged: 7,
            tags: 20,
            unique_tags: 20,
            posts: 10,
            replies: 0,
            following: 0,
            followers: 0,
            friends: 0,
            collections: 0,
            bookmarks: 0,
          },
        ],
      ]);

      mockUserRelationshipsMap = new Map<Pubky, UserRelationshipsModelSchema>([
        ['user-1', { id: 'user-1' as Pubky, following: false, followed_by: false }],
        ['user-2', { id: 'user-2' as Pubky, following: true, followed_by: false }],
      ]);

      mockMocks.mockGetAvatarUrl.mockImplementation((id: Pubky) => {
        if (id === 'user-1') return 'https://cdn.example.com/avatar/user-1.png';
        return null;
      });
    });

    it('returns connections with user data for FOLLOWERS', async () => {
      const { result } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWERS));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await waitFor(() => {
        expect(result.current.connections.length).toBeGreaterThan(0);
      });

      expect(result.current.connections).toHaveLength(2);
      expect(result.current.count).toBe(2);

      const connection1 = result.current.connections.find((c) => c.id === 'user-1');
      expect(connection1).toBeDefined();
      expect(connection1?.name).toBe('John Doe');
      expect(connection1?.bio).toBe('Test bio');
      expect(connection1?.avatarUrl).toBe('https://cdn.example.com/avatar/user-1.png');
      expect(mockMocks.mockGetAvatarUrl).toHaveBeenCalledWith('user-1', 1704067200000);
      expect(connection1?.stats?.tags).toBe(4);
      expect(connection1?.stats?.posts).toBe(5);
      expect(connection1?.isFollowing).toBe(false);

      const connection2 = result.current.connections.find((c) => c.id === 'user-2');
      expect(connection2).toBeDefined();
      expect(connection2?.name).toBe('Jane Smith');
      expect(connection2?.bio).toBe('Another bio');
      expect(connection2?.avatarUrl).toBe(null); // No image, so no avatar URL
      expect(connection2?.stats?.tags).toBe(7);
      expect(connection2?.stats?.posts).toBe(10);
      expect(connection2?.isFollowing).toBe(true);
    });

    it('returns connections with user data for FOLLOWING', async () => {
      const { result } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWING));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await waitFor(() => {
        expect(result.current.connections.length).toBeGreaterThan(0);
      });

      expect(result.current.connections).toHaveLength(2);
      expect(result.current.count).toBe(2);
    });

    it('returns connections with user data for FRIENDS', async () => {
      const { result } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FRIENDS));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await waitFor(() => {
        expect(result.current.connections.length).toBeGreaterThan(0);
      });

      expect(result.current.connections).toHaveLength(2);
      expect(result.current.count).toBe(2);
    });

    it('sets hasMore correctly when more connections available', async () => {
      // Mock response with full page (20 items)
      const fullPageIds = Array.from({ length: 20 }, (_, i) => `user-${i}` as Pubky);
      mockMocks.mockGetOrFetchStreamSlice.mockResolvedValue({
        nextPageIds: fullPageIds,
        skip: 20,
        isExhausted: false,
      });

      const { result } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWERS));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.hasMore).toBe(true);
    });

    it('sets hasMore to false when fewer than page size returned', async () => {
      // Mock response with less than page size
      const smallPageIds = ['user-1', 'user-2'] as Pubky[];
      mockMocks.mockGetOrFetchStreamSlice.mockResolvedValue({
        nextPageIds: smallPageIds,
        skip: 2,
        isExhausted: true,
      });

      const { result } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWERS));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.hasMore).toBe(false);
    });

    it('loads all pages for own FOLLOWING without truncating page 2 and stops on short page', async () => {
      const page1 = Array.from({ length: 20 }, (_, i) => `user-${i + 1}` as Pubky);
      const page2 = Array.from({ length: 20 }, (_, i) => `user-${i + 21}` as Pubky);
      const page3 = Array.from({ length: 5 }, (_, i) => `user-${i + 41}` as Pubky);

      mockMocks.mockGetOrFetchStreamSlice
        .mockResolvedValueOnce({
          nextPageIds: page1,
          skip: 20,
          isExhausted: false,
        })
        .mockResolvedValueOnce({
          nextPageIds: page2,
          skip: 40,
          isExhausted: false,
        })
        .mockResolvedValueOnce({
          nextPageIds: page3,
          skip: 45,
          isExhausted: true,
        });

      const { result } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWING));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.connections.map((connection) => connection.id)).toEqual(page1);
      expect(result.current.hasMore).toBe(true);

      await act(async () => {
        await result.current.loadMore();
      });

      await waitFor(() => {
        expect(result.current.connections).toHaveLength(40);
      });

      expect(result.current.connections.map((connection) => connection.id)).toEqual([...page1, ...page2]);
      expect(result.current.hasMore).toBe(true);

      await act(async () => {
        await result.current.loadMore();
      });

      await waitFor(() => {
        expect(result.current.connections).toHaveLength(45);
      });

      expect(result.current.connections.map((connection) => connection.id)).toEqual([...page1, ...page2, ...page3]);
      expect(result.current.hasMore).toBe(false);
    });

    it('preserves own FOLLOWING list when cached stream shrinks after unfollow', async () => {
      const initialFollowing = ['user-1', 'user-2', 'user-3'] as Pubky[];
      const afterUnfollow = ['user-1', 'user-2'] as Pubky[];

      mockCachedStream = initialFollowing;
      mockMocks.mockGetOrFetchStreamSlice.mockResolvedValue({
        nextPageIds: initialFollowing,
        skip: 3,
      });

      const { result, rerender } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWING));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await waitFor(() => {
        expect(result.current.connections.map((connection) => connection.id)).toEqual(initialFollowing);
      });

      mockCachedStream = afterUnfollow;
      rerender();

      await waitFor(() => {
        expect(result.current.connections.map((connection) => connection.id)).toEqual(initialFollowing);
      });
    });

    it('preserves own FRIENDS list when cached stream shrinks after unfollow', async () => {
      const initialFriends = ['user-1', 'user-2', 'user-3'] as Pubky[];
      const afterUnfollow = ['user-1', 'user-2'] as Pubky[];

      mockCachedStream = initialFriends;
      mockMocks.mockGetOrFetchStreamSlice.mockResolvedValue({
        nextPageIds: initialFriends,
        skip: 3,
      });

      const { result, rerender } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FRIENDS));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await waitFor(() => {
        expect(result.current.connections.map((connection) => connection.id)).toEqual(initialFriends);
      });

      mockCachedStream = afterUnfollow;
      rerender();

      await waitFor(() => {
        expect(result.current.connections.map((connection) => connection.id)).toEqual(initialFriends);
      });
    });

    it.each([
      { update: 'is observed before the response', observesStreamShrink: true },
      { update: 'is coalesced with the response', observesStreamShrink: false },
    ])('keeps an unfollowed row out of the count when the stream update $update', async ({ observesStreamShrink }) => {
      const initialFollowing = ['user-1', 'user-2', 'user-3'];
      const previouslyFollowed = { id: 'user-3', following: true, followed_by: false };

      mockUserRelationshipsMap = new Map([['user-3', previouslyFollowed]]);
      mockCachedStream = initialFollowing;
      mockMocks.mockGetOrFetchStreamSlice.mockResolvedValue({
        nextPageIds: initialFollowing,
        skip: 3,
      });

      const { result, rerender } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWING));

      await waitFor(() => {
        expect(result.current.count).toBe(3);
      });
      expect(result.current.retainedCount).toBe(0);

      // The stream observer may see the shrink first or only see the restored page.
      if (observesStreamShrink) {
        mockCachedStream = ['user-1', 'user-2'];
        rerender();
        expect(result.current.retainedCount).toBe(0);
      }

      mockUserRelationshipsMap = new Map([['user-3', { ...previouslyFollowed, following: false }]]);
      rerender();

      await waitFor(() => {
        expect(result.current.retainedCount).toBe(1);
      });
      expect(result.current.count).toBe(3);

      // A response started before the unfollow overwrites the cached stream.
      mockCachedStream = initialFollowing;
      rerender();
      expect(result.current.retainedCount).toBe(1);
      expect(result.current.count).toBe(3);

      mockUserRelationshipsMap = new Map();
      rerender();
      expect(result.current.retainedCount).toBe(1);

      mockUserRelationshipsMap = new Map([['user-3', previouslyFollowed]]);
      rerender();
      await waitFor(() => {
        expect(result.current.retainedCount).toBe(0);
      });
    });

    it('excludes a previously cached row after an unfollow before its relationship read settled', async () => {
      const following = ['user-1', 'user-2', 'user-3'];
      mockCachedStream = following;
      mockMocks.mockGetOrFetchStreamSlice.mockResolvedValue({
        nextPageIds: following,
        skip: following.length,
      });

      const { result, rerender } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWING));

      await waitFor(() => {
        expect(result.current.count).toBe(3);
      });
      expect(result.current.retainedCount).toBe(0);

      mockCachedStream = ['user-1', 'user-2'];
      mockUserRelationshipsMap = new Map([['user-3', { id: 'user-3', following: false, followed_by: false }]]);
      rerender();

      await waitFor(() => {
        expect(result.current.retainedCount).toBe(1);
      });
      expect(result.current.count).toBe(3);
    });

    it('counts fresh rows while the stream and relationship reads are catching up', async () => {
      const following = ['user-1', 'user-2', 'user-3'];
      mockCachedStream = ['user-1'];
      mockUserRelationshipsMap = new Map([['user-2', { id: 'user-2', following: false, followed_by: false }]]);
      mockMocks.mockGetOrFetchStreamSlice.mockResolvedValue({
        nextPageIds: following,
        skip: following.length,
        isExhausted: true,
      });

      const { result } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWING));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(result.current.hasMore).toBe(false);
      expect(result.current.count).toBe(3);
      expect(result.current.retainedCount).toBe(0);
    });

    it('syncs own FOLLOWING list when cached stream grows after follow', async () => {
      const initialFollowing = ['user-1', 'user-2'] as Pubky[];
      const afterFollow = ['user-3', 'user-1', 'user-2'] as Pubky[];

      mockCachedStream = initialFollowing;
      mockMocks.mockGetOrFetchStreamSlice.mockResolvedValue({
        nextPageIds: initialFollowing,
        skip: 2,
      });

      const { result, rerender } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWING));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await waitFor(() => {
        expect(result.current.connections.map((connection) => connection.id)).toEqual(initialFollowing);
      });

      mockCachedStream = afterFollow;
      rerender();

      await waitFor(() => {
        expect(result.current.connections.map((connection) => connection.id)).toEqual(afterFollow);
      });
    });

    it('does not resurrect stale cached IDs when useLiveQuery re-emits a fresh array reference with identical contents', async () => {
      mockCachedStream = ['user-1', 'user-2'] as Pubky[];
      mockMocks.mockGetOrFetchStreamSlice.mockResolvedValue({
        nextPageIds: ['user-1'] as Pubky[],
        skip: 1,
        isExhausted: true,
      });

      const { result, rerender } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWING));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(result.current.connections.map((c) => c.id)).toEqual(['user-1']);

      // Fresh array reference with the exact same stale pre-fetch contents is ignored.
      mockCachedStream = ['user-1', 'user-2'] as Pubky[];
      rerender();
      expect(result.current.connections.map((c) => c.id)).toEqual(['user-1']);

      // A genuine new follow with different contents still syncs reactively.
      mockCachedStream = ['user-3', 'user-1'] as Pubky[];
      rerender();
      await waitFor(() => {
        expect(result.current.connections.map((c) => c.id)).toEqual(['user-3', 'user-1']);
      });
    });

    it('resets cache-sync tracking across tab and profile switches while keeping preserveOnUnfollow on own profile', async () => {
      const otherProfile = 'other-user-456' as Pubky;
      const ownFollowing = `${mockCurrentUserPubky}:following`;
      const ownFollowers = `${mockCurrentUserPubky}:followers`;
      const otherFollowing = `${otherProfile}:following`;

      mockCachedStreamsByStreamId.set(ownFollowing, ['user-1', 'user-2'] as Pubky[]);
      mockCachedStreamsByStreamId.set(ownFollowers, ['user-1', 'user-2'] as Pubky[]);
      mockCachedStreamsByStreamId.set(otherFollowing, ['user-1', 'user-2'] as Pubky[]);

      mockMocks.mockGetOrFetchStreamSlice.mockImplementation(async ({ streamId }: { streamId: string }) => {
        if (streamId === ownFollowing) {
          return { nextPageIds: ['user-1', 'user-2'] as Pubky[], skip: 2, isExhausted: true };
        }
        if (streamId === ownFollowers) {
          return { nextPageIds: [] as Pubky[], skip: undefined, isExhausted: true };
        }
        return { nextPageIds: ['user-1'] as Pubky[], skip: 1, isExhausted: true };
      });

      const { result, rerender } = renderHook(
        ({ type, userId }: { type: ConnectionType; userId: Pubky }) => useProfileConnections(type, userId),
        { initialProps: { type: CONNECTION_TYPE.FOLLOWING as ConnectionType, userId: mockCurrentUserPubky as Pubky } },
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.connections.map((c) => c.id)).toEqual(['user-1', 'user-2']);
      });

      // Own FOLLOWING keeps unfollowed rows visible on the same mount.
      mockCachedStreamsByStreamId.set(ownFollowing, ['user-1'] as Pubky[]);
      rerender({ type: CONNECTION_TYPE.FOLLOWING, userId: mockCurrentUserPubky as Pubky });
      expect(result.current.connections.map((c) => c.id)).toEqual(['user-1', 'user-2']);

      // Tab switch to FOLLOWERS: empty first page is not overwritten by stale pre-fetch cache,
      // and genuine reactive updates still apply.
      rerender({ type: CONNECTION_TYPE.FOLLOWERS, userId: mockCurrentUserPubky as Pubky });
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(result.current.connections).toEqual([]);

      mockCachedStreamsByStreamId.set(ownFollowers, ['user-2'] as Pubky[]);
      rerender({ type: CONNECTION_TYPE.FOLLOWERS, userId: mockCurrentUserPubky as Pubky });
      await waitFor(() => {
        expect(result.current.connections.map((c) => c.id)).toEqual(['user-2']);
      });

      // Profile switch: stale pre-fetch cache is ignored and preserveOnUnfollow does not apply.
      rerender({ type: CONNECTION_TYPE.FOLLOWING, userId: otherProfile });
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.connections.map((c) => c.id)).toEqual(['user-1']);
      });

      mockCachedStreamsByStreamId.set(otherFollowing, [] as Pubky[]);
      rerender({ type: CONNECTION_TYPE.FOLLOWING, userId: otherProfile });
      await waitFor(() => {
        expect(result.current.connections).toEqual([]);
      });
    });

    it('ignores late in-flight responses from a previous tab or profile after switching', async () => {
      const followingStreamId = `${mockCurrentUserPubky}:following`;
      const followersStreamId = `${mockCurrentUserPubky}:followers`;
      const fullFollowingPage = Array.from({ length: 20 }, (_, i) => `following-${i}` as Pubky);

      const slowFollowingFetch = Promise.withResolvers<{ nextPageIds: Pubky[]; skip?: number; isExhausted: boolean }>();
      const slowFollowingLoadMore = Promise.withResolvers<{
        nextPageIds: Pubky[];
        skip?: number;
        isExhausted: boolean;
      }>();
      let followingCallCount = 0;
      mockMocks.mockGetOrFetchStreamSlice.mockImplementation(
        ({ streamId, skip }: { streamId: string; skip: number }) => {
          if (streamId === followingStreamId) {
            followingCallCount += 1;
            if (followingCallCount === 1) return slowFollowingFetch.promise;
            if (skip === 0) {
              return Promise.resolve({ nextPageIds: fullFollowingPage, skip: 20, isExhausted: false });
            }
            return slowFollowingLoadMore.promise;
          }
          if (streamId === followersStreamId) {
            return Promise.resolve({ nextPageIds: ['user-2'] as Pubky[], skip: 1, isExhausted: true });
          }
          return Promise.resolve({ nextPageIds: [] as Pubky[], skip: undefined, isExhausted: true });
        },
      );

      const { result, rerender } = renderHook(({ type }: { type: ConnectionType }) => useProfileConnections(type), {
        initialProps: { type: CONNECTION_TYPE.FOLLOWING as ConnectionType },
      });

      rerender({ type: CONNECTION_TYPE.FOLLOWERS });
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.connections.map((c) => c.id)).toEqual(['user-2']);
      });

      await act(async () => {
        slowFollowingFetch.resolve({ nextPageIds: ['user-1'] as Pubky[], skip: 1, isExhausted: true });
        await slowFollowingFetch.promise;
      });

      expect(result.current.connections.map((c) => c.id)).toEqual(['user-2']);

      // Switch back to FOLLOWING, start a loadMore, and switch to FOLLOWERS before it settles.
      rerender({ type: CONNECTION_TYPE.FOLLOWING });
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.hasMore).toBe(true);
      });

      const staleFollowingLoadMore = result.current.loadMore;
      let inFlightLoadMore: Promise<void>;
      act(() => {
        inFlightLoadMore = staleFollowingLoadMore();
      });

      rerender({ type: CONNECTION_TYPE.FOLLOWERS });
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.connections.map((c) => c.id)).toEqual(['user-2']);
      });

      await act(async () => {
        slowFollowingLoadMore.resolve({ nextPageIds: ['user-1'] as Pubky[], skip: 21, isExhausted: true });
        await inFlightLoadMore!;
        await staleFollowingLoadMore();
      });

      expect(result.current.connections.map((c) => c.id)).toEqual(['user-2']);
      expect(result.current.isLoadingMore).toBe(false);
    });

    it('keeps hasMore true and paginates from raw skip when reconciliation shortens a full page', async () => {
      const reconciledPage1 = Array.from({ length: 19 }, (_, i) => `user-${i + 1}` as Pubky);
      const page2 = ['user-21', 'user-22'] as Pubky[];

      mockMocks.mockGetOrFetchStreamSlice
        .mockResolvedValueOnce({ nextPageIds: reconciledPage1, skip: 20, isExhausted: false })
        .mockResolvedValueOnce({ nextPageIds: page2, skip: 22, isExhausted: true });

      const { result } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWING));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.connections).toHaveLength(19);
      expect(result.current.hasMore).toBe(true);

      await act(async () => {
        await result.current.loadMore();
      });

      expect(mockMocks.mockGetOrFetchStreamSlice).toHaveBeenLastCalledWith(expect.objectContaining({ skip: 20 }));
      expect(result.current.connections).toHaveLength(21);
      expect(result.current.hasMore).toBe(false);
    });

    it('syncs an unfollow cache change that lands while another profile followers initial load is in flight', async () => {
      const otherProfile = 'other-user-456' as Pubky;
      const inFlightInitialLoad = Promise.withResolvers<{
        nextPageIds: Pubky[];
        skip?: number;
        isExhausted: boolean;
      }>();

      mockCachedStream = ['a', mockCurrentUserPubky] as Pubky[];
      mockMocks.mockGetOrFetchStreamSlice.mockReturnValueOnce(inFlightInitialLoad.promise);

      const { result, rerender } = renderHook(() => useProfileConnections(CONNECTION_TYPE.FOLLOWERS, otherProfile));

      // While missing-user hydration is still in flight, the viewer unfollows otherProfile.
      mockCachedStream = ['a'] as Pubky[];
      rerender();

      await act(async () => {
        inFlightInitialLoad.resolve({
          nextPageIds: ['a', mockCurrentUserPubky] as Pubky[],
          skip: undefined,
          isExhausted: false,
        });
        await inFlightInitialLoad.promise;
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.connections.map((c) => c.id)).toEqual(['a']);
      });
    });

    it('does not resurrect a stale Following cache entry when switching from Followers with a lingering useLiveQuery value', async () => {
      const ownFollowers = `${mockCurrentUserPubky}:followers`;
      const ownFollowing = `${mockCurrentUserPubky}:following`;
      const followingFetch = Promise.withResolvers<{
        nextPageIds: Pubky[];
        skip?: number;
        isExhausted: boolean;
      }>();

      mockCachedStreamsByStreamId.set(ownFollowers, ['follower-a'] as Pubky[]);
      mockCachedStreamsByStreamId.set(ownFollowing, ['target'] as Pubky[]);
      mockMocks.mockGetOrFetchStreamSlice.mockImplementation(({ streamId }: { streamId: string }) => {
        if (streamId === ownFollowers) {
          return Promise.resolve({ nextPageIds: ['follower-a'] as Pubky[], skip: 1, isExhausted: true });
        }
        return followingFetch.promise;
      });

      const { result, rerender } = renderHook(({ type }: { type: ConnectionType }) => useProfileConnections(type), {
        initialProps: { type: CONNECTION_TYPE.FOLLOWERS as ConnectionType },
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.connections.map((c) => c.id)).toEqual(['follower-a']);
      });

      // Switch to FOLLOWING while useLiveQuery still returns the previous Followers entry.
      mockLingeringCachedEntry = { streamId: ownFollowers, stream: ['follower-a'] as Pubky[] };
      rerender({ type: CONNECTION_TYPE.FOLLOWING });

      // Live query catches up with the stale pre-replace Following row while loading.
      mockLingeringCachedEntry = null;
      rerender({ type: CONNECTION_TYPE.FOLLOWING });

      // Nexus responds with [] before useLiveQuery emits the replaced [] cache row.
      await act(async () => {
        followingFetch.resolve({ nextPageIds: [], skip: undefined, isExhausted: true });
        await followingFetch.promise;
      });

      expect(result.current.isLoading).toBe(false);
      expect(result.current.connections).toEqual([]);

      // Cache updates to [] after page-1 replacement; list must stay [].
      mockCachedStreamsByStreamId.set(ownFollowing, [] as Pubky[]);
      rerender({ type: CONNECTION_TYPE.FOLLOWING });
      expect(result.current.connections).toEqual([]);
    });
  });
});
