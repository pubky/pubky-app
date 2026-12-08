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

const mockUseLiveQuery = vi.fn(<T,>(queryFn: () => Promise<T> | T, deps: unknown[], defaultValue: T): T => {
  // Stream cache query: deps is [streamId]
  if (deps && deps.length === 1 && typeof deps[0] === 'string') {
    const streamId = deps[0];
    if (mockCachedStreamsByStreamId.has(streamId)) {
      const stream = mockCachedStreamsByStreamId.get(streamId) ?? null;
      return (stream ? [...stream] : null) as T;
    }
    return mockCachedStream as T;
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
    });
    mockUserDetailsMap = new Map();
    mockUserCountsMap = new Map();
    mockUserRelationshipsMap = new Map();
    mockCachedStream = null;
    mockCachedStreamsByStreamId = new Map();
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
        })
        .mockResolvedValueOnce({
          nextPageIds: page2,
          skip: 40,
        })
        .mockResolvedValueOnce({
          nextPageIds: page3,
          skip: 45,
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

    it.each([CONNECTION_TYPE.FOLLOWING, CONNECTION_TYPE.FOLLOWERS])(
      'does not resurrect a stale pre-fetch cached stream when the initial authoritative fetch returns empty (%s)',
      async (connectionType) => {
        mockCachedStream = ['user-1'] as Pubky[];
        mockMocks.mockGetOrFetchStreamSlice.mockResolvedValue({
          nextPageIds: [],
          skip: undefined,
          isExhausted: true,
        });

        const { result, rerender } = renderHook(() => useProfileConnections(connectionType));

        await waitFor(() => {
          expect(result.current.isLoading).toBe(false);
        });

        expect(result.current.connections).toEqual([]);
        expect(result.current.count).toBe(0);

        mockCachedStream = [];
        rerender();

        expect(result.current.connections).toEqual([]);
        expect(result.current.count).toBe(0);
      },
    );

    it('does not resurrect stale cached IDs when the initial authoritative fetch returns a shorter page', async () => {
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

      expect(result.current.connections.map((connection) => connection.id)).toEqual(['user-1']);

      mockCachedStream = ['user-1'] as Pubky[];
      rerender();

      expect(result.current.connections.map((connection) => connection.id)).toEqual(['user-1']);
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

      expect(result.current.connections.map((connection) => connection.id)).toEqual(['user-1']);

      // Simulate Dexie re-emitting a new array instance with the exact same stale pre-fetch contents.
      mockCachedStream = ['user-1', 'user-2'] as Pubky[];
      rerender();

      expect(result.current.connections.map((connection) => connection.id)).toEqual(['user-1']);

      // A genuine new follow with different contents still syncs reactively.
      mockCachedStream = ['user-3', 'user-1'] as Pubky[];
      rerender();

      await waitFor(() => {
        expect(result.current.connections.map((connection) => connection.id)).toEqual(['user-3', 'user-1']);
      });
    });

    it('resets cache-sync tracking across tab switches without resurrecting stale rows or blocking reactive updates', async () => {
      const followingStreamId = `${mockCurrentUserPubky}:following`;
      const followersStreamId = `${mockCurrentUserPubky}:followers`;
      const friendsStreamId = `${mockCurrentUserPubky}:friends`;

      mockCachedStreamsByStreamId.set(followingStreamId, ['user-1', 'user-2'] as Pubky[]);
      mockCachedStreamsByStreamId.set(followersStreamId, ['user-1', 'user-2'] as Pubky[]);
      mockCachedStreamsByStreamId.set(friendsStreamId, ['user-1'] as Pubky[]);

      mockMocks.mockGetOrFetchStreamSlice.mockImplementation(async ({ streamId }: { streamId: string }) => {
        if (streamId === followingStreamId) {
          return { nextPageIds: ['user-1', 'user-2'] as Pubky[], skip: 2, isExhausted: true };
        }
        if (streamId === followersStreamId) {
          return { nextPageIds: [] as Pubky[], skip: undefined, isExhausted: true };
        }
        return { nextPageIds: ['user-1'] as Pubky[], skip: 1, isExhausted: true };
      });

      const { result, rerender } = renderHook(({ type }: { type: ConnectionType }) => useProfileConnections(type), {
        initialProps: { type: CONNECTION_TYPE.FOLLOWING as ConnectionType },
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.connections.map((c) => c.id)).toEqual(['user-1', 'user-2']);
      });

      // Switch tab to FOLLOWERS whose authoritative first page is empty while cache still has stale entries.
      rerender({ type: CONNECTION_TYPE.FOLLOWERS });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(result.current.connections).toEqual([]);

      // Even a fresh array reference with the same stale pre-fetch IDs must not resurrect FOLLOWERS.
      mockCachedStreamsByStreamId.set(followersStreamId, ['user-1', 'user-2'] as Pubky[]);
      rerender({ type: CONNECTION_TYPE.FOLLOWERS });
      expect(result.current.connections).toEqual([]);

      // When FOLLOWERS cache genuinely updates to new contents, reactive sync applies.
      mockCachedStreamsByStreamId.set(followersStreamId, ['user-2'] as Pubky[]);
      rerender({ type: CONNECTION_TYPE.FOLLOWERS });
      await waitFor(() => {
        expect(result.current.connections.map((c) => c.id)).toEqual(['user-2']);
      });

      // Switch tab to FRIENDS: preserveOnUnfollow applies, and reactive new follows still appear.
      rerender({ type: CONNECTION_TYPE.FRIENDS });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.connections.map((c) => c.id)).toEqual(['user-1']);
      });

      // Unfollow on own FRIENDS keeps the row on screen during this mount.
      mockCachedStreamsByStreamId.set(friendsStreamId, [] as Pubky[]);
      rerender({ type: CONNECTION_TYPE.FRIENDS });
      expect(result.current.connections.map((c) => c.id)).toEqual(['user-1']);

      // A new mutual follow grows the list reactively.
      mockCachedStreamsByStreamId.set(friendsStreamId, ['user-2', 'user-1'] as Pubky[]);
      rerender({ type: CONNECTION_TYPE.FRIENDS });
      await waitFor(() => {
        expect(result.current.connections.map((c) => c.id)).toEqual(['user-2', 'user-1']);
      });
    });

    it('resets cache-sync tracking and preserveOnUnfollow when switching profiles', async () => {
      const otherProfile = 'other-user-456' as Pubky;
      const ownFollowingStreamId = `${mockCurrentUserPubky}:following`;
      const otherFollowingStreamId = `${otherProfile}:following`;

      mockCachedStreamsByStreamId.set(ownFollowingStreamId, ['user-1', 'user-2'] as Pubky[]);
      mockCachedStreamsByStreamId.set(otherFollowingStreamId, ['user-1', 'user-2'] as Pubky[]);

      mockMocks.mockGetOrFetchStreamSlice.mockImplementation(async ({ streamId }: { streamId: string }) => {
        if (streamId === ownFollowingStreamId) {
          return { nextPageIds: ['user-1', 'user-2'] as Pubky[], skip: 2, isExhausted: true };
        }
        return { nextPageIds: ['user-1'] as Pubky[], skip: 1, isExhausted: true };
      });

      const { result, rerender } = renderHook(
        ({ userId }) => useProfileConnections(CONNECTION_TYPE.FOLLOWING, userId),
        {
          initialProps: { userId: mockCurrentUserPubky as Pubky },
        },
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.connections.map((c) => c.id)).toEqual(['user-1', 'user-2']);
      });

      // Own profile keeps unfollowed rows visible on the same mount.
      mockCachedStreamsByStreamId.set(ownFollowingStreamId, ['user-1'] as Pubky[]);
      rerender({ userId: mockCurrentUserPubky as Pubky });
      expect(result.current.connections.map((c) => c.id)).toEqual(['user-1', 'user-2']);

      // Switch to another user's profile: stale pre-fetch cache ['user-1', 'user-2'] must not overwrite ['user-1'].
      rerender({ userId: otherProfile });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.connections.map((c) => c.id)).toEqual(['user-1']);
      });

      // Fresh reference with stale pre-fetch contents stays ignored.
      mockCachedStreamsByStreamId.set(otherFollowingStreamId, ['user-1', 'user-2'] as Pubky[]);
      rerender({ userId: otherProfile });
      expect(result.current.connections.map((c) => c.id)).toEqual(['user-1']);

      // Another profile does not have preserveOnUnfollow, so a real shrink in Dexie syncs cleanly.
      mockCachedStreamsByStreamId.set(otherFollowingStreamId, [] as Pubky[]);
      rerender({ userId: otherProfile });
      await waitFor(() => {
        expect(result.current.connections).toEqual([]);
      });
    });

    it('ignores late in-flight responses from a previous tab or profile after switching', async () => {
      const followingStreamId = `${mockCurrentUserPubky}:following`;
      const followersStreamId = `${mockCurrentUserPubky}:followers`;

      const slowFollowingFetch = Promise.withResolvers<{ nextPageIds: Pubky[]; skip?: number; isExhausted: boolean }>();
      mockMocks.mockGetOrFetchStreamSlice.mockImplementation(({ streamId }: { streamId: string }) => {
        if (streamId === followingStreamId) return slowFollowingFetch.promise;
        if (streamId === followersStreamId) {
          return Promise.resolve({ nextPageIds: ['user-2'] as Pubky[], skip: 1, isExhausted: true });
        }
        return Promise.resolve({ nextPageIds: [] as Pubky[], skip: undefined, isExhausted: true });
      });

      const { result, rerender } = renderHook(({ type }: { type: ConnectionType }) => useProfileConnections(type), {
        initialProps: { type: CONNECTION_TYPE.FOLLOWING as ConnectionType },
      });

      // Switch to FOLLOWERS before FOLLOWING settles.
      rerender({ type: CONNECTION_TYPE.FOLLOWERS });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.connections.map((c) => c.id)).toEqual(['user-2']);
      });

      // Late FOLLOWING response resolves after we switched tabs; it must be discarded.
      await act(async () => {
        slowFollowingFetch.resolve({ nextPageIds: ['user-1'] as Pubky[], skip: 1, isExhausted: true });
        await slowFollowingFetch.promise;
      });

      expect(result.current.connections.map((c) => c.id)).toEqual(['user-2']);
    });
  });
});
