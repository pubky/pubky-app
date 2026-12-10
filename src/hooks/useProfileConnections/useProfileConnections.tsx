'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslations } from 'next-intl';
import { NEXUS_USERS_PER_PAGE } from '@/config/nexus';
import { FileController } from '@/controllers/file/file';
import { StreamUserController } from '@/controllers/stream/users/users';
import { UserController } from '@/controllers/user/user';
import { isAppError } from '@/libs/error/error.utils';
import { Logger } from '@/libs/logger/logger';
import type { Pubky } from '@/models/models.types';
import type { UserStreamCompositeId } from '@/models/stream/user/userStream.types';
import type { UserRelationshipsModelSchema } from '@/models/user/relationships/userRelationships.schema';
import { LocalStreamUsersService } from '@/services/local/stream/users/users';
import type { NexusTag, NexusUserCounts, NexusUserDetails } from '@/services/nexus/nexus.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import {
  CONNECTION_TYPE,
  type ConnectionType,
  type UseProfileConnectionsResult,
  type UserConnectionData,
} from './useProfileConnections.types';

export type { ConnectionType, UseProfileConnectionsResult, UserConnectionData };
export { CONNECTION_TYPE } from './useProfileConnections.types';

type FollowObservation = 'cached' | 'following' | 'unfollowed';

function areStreamContentsEqual(a: readonly Pubky[] | null, b: readonly Pubky[] | null): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

// ============================================================================
// Hook Implementation
// ============================================================================

/**
 * useProfileConnections
 *
 * Hook for fetching and managing profile connections (followers, following, friends).
 * Uses StreamUserController for pagination and Dexie for reactive user details.
 *
 * @param type - Type of connections to fetch: 'followers', 'following', or 'friends'
 * @param userId - Optional user ID (defaults to current authenticated user)
 * @returns Connections array with full user details, pagination state, and handlers
 *
 * @example
 * ```tsx
 * const { connections, isLoading, loadMore, hasMore } = useProfileConnections(
 *   CONNECTION_TYPE.FOLLOWERS
 * );
 * ```
 */
export function useProfileConnections(type: ConnectionType, userId?: Pubky): UseProfileConnectionsResult {
  const ui = useTranslations('useProfileConnections');
  // Get current user from auth store if userId not provided
  const { currentUserPubky } = useAuthStore();
  const targetUserId = userId ?? currentUserPubky;

  // State for user IDs (pagination)
  const [userIds, setUserIds] = useState<Pubky[]>([]);
  const [skip, setSkip] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [observedFollows, setObservedFollows] = useState<ReadonlyMap<Pubky, FollowObservation>>(() => new Map());

  // Build stream ID: userId:connectionType (e.g., 'user123:followers')
  const streamId = targetUserId ? (`${targetUserId}:${type}` as UserStreamCompositeId) : null;

  // Refs for stable callbacks
  const userIdsRef = useRef<Pubky[]>([]);
  const currentStreamIdRef = useRef<UserStreamCompositeId | null>(streamId);
  const fetchGenerationRef = useRef(0);
  const prevCachedStreamRef = useRef<{
    streamId: UserStreamCompositeId | null;
    stream: Pubky[] | null | undefined;
  }>({
    streamId: null,
    stream: undefined,
  });

  // Subscribe to stream changes for reactive updates (follow/unfollow).
  // Tag each result with its streamId so a lingering value from the previous stream
  // on dependency change is ignored until the new subscription emits.
  const cachedStreamEntry = useLiveQuery(
    async () => {
      try {
        if (!streamId) return null;
        const stream = (await LocalStreamUsersService.findById(streamId))?.stream ?? null;
        return { streamId, stream };
      } catch (error) {
        Logger.error('[useProfileConnections] Failed to query cached stream', { streamId, error });
        return null;
      }
    },
    [streamId],
    null,
  );
  const cachedStream = cachedStreamEntry?.streamId === streamId ? cachedStreamEntry.stream : undefined;

  // For own following/friends lists, rows unfollowed from the list itself stay on screen (see below)
  const preserveOnUnfollow =
    targetUserId === currentUserPubky && (type === CONNECTION_TYPE.FOLLOWING || type === CONNECTION_TYPE.FRIENDS);

  // Sync userIds when stream changes in cache (e.g., after follow/unfollow)
  useEffect(() => {
    const previous = prevCachedStreamRef.current;

    if (previous.streamId !== streamId) {
      prevCachedStreamRef.current = { streamId, stream: cachedStream };
      return;
    }
    if (cachedStream === undefined) return;
    if (previous.stream === undefined) {
      prevCachedStreamRef.current = { streamId, stream: cachedStream };
      return;
    }
    if (isLoading) return;

    prevCachedStreamRef.current = { streamId, stream: cachedStream };
    if (cachedStream === null) return;
    if (areStreamContentsEqual(cachedStream, previous.stream)) return;
    if (areStreamContentsEqual(cachedStream, userIdsRef.current)) return;

    const hasPaginated = skip > NEXUS_USERS_PER_PAGE;
    if (hasPaginated) return;

    // For own following/friends lists: only sync when cache has MORE users (new follows)
    // Block sync when cache has fewer users (unfollows) to preserve UI state
    // This allows new follows to appear reactively while keeping unfollowed users visible
    if (preserveOnUnfollow && cachedStream.length <= userIdsRef.current.length) return;

    userIdsRef.current = cachedStream;
    setUserIds(cachedStream);
  }, [cachedStream, isLoading, skip, preserveOnUnfollow, streamId]);

  // Subscribe to user details from local database (reactive via Controller)
  const userDetailsMap = useLiveQuery(
    async () => {
      try {
        if (userIds.length === 0) return new Map<Pubky, NexusUserDetails>();
        return await UserController.getManyDetails({ userIds });
      } catch (error) {
        Logger.error('[useProfileConnections] Failed to query user details', { userIds, error });
        return new Map<Pubky, NexusUserDetails>();
      }
    },
    [userIds],
    new Map<Pubky, NexusUserDetails>(),
  );

  // Subscribe to user counts from local database (reactive via Controller)
  const userCountsMap = useLiveQuery(
    async () => {
      try {
        if (userIds.length === 0) return new Map<Pubky, NexusUserCounts>();
        return await UserController.getManyCounts({ userIds });
      } catch (error) {
        Logger.error('[useProfileConnections] Failed to query user counts', { userIds, error });
        return new Map<Pubky, NexusUserCounts>();
      }
    },
    [userIds],
    new Map<Pubky, NexusUserCounts>(),
  );

  // Subscribe to relationships from local database (reactive via Controller)
  // This tracks whether the current user is following each connection
  const userRelationshipsMap = useLiveQuery(
    async () => {
      try {
        if (userIds.length === 0) return new Map<Pubky, UserRelationshipsModelSchema>();
        return await UserController.getManyRelationships({ userIds });
      } catch (error) {
        Logger.error('[useProfileConnections] Failed to query user relationships', { userIds, error });
        return new Map<Pubky, UserRelationshipsModelSchema>();
      }
    },
    [userIds],
    new Map<Pubky, UserRelationshipsModelSchema>(),
  );

  // State for user tags (fetched with local-first strategy + API fallback)
  const [userTagsMap, setUserTagsMap] = useState<Map<Pubky, NexusTag[]>>(new Map());

  // Fetch user tags (local-first with API fallback for missing)
  useEffect(() => {
    if (userIds.length === 0) {
      setUserTagsMap(new Map());
      return;
    }

    const fetchTags = async () => {
      try {
        const tagsMap = await UserController.getManyTagsOrFetch({ userIds });
        setUserTagsMap(tagsMap);
      } catch (err) {
        Logger.error('[useProfileConnections] Failed to fetch user tags:', err);
        setUserTagsMap(new Map());
      }
    };

    void fetchTags();
  }, [userIds]);

  // Combine user IDs with their details, tags, and computed avatar URLs
  const connections = useMemo((): UserConnectionData[] => {
    return userIds.map((id) => {
      const details = userDetailsMap.get(id);
      const counts = userCountsMap.get(id);
      const relationship = userRelationshipsMap.get(id);
      const userTags = userTagsMap.get(id);
      // Only compute CDN avatar URL if user has an image set
      const avatarUrl = details?.image ? FileController.getAvatarUrl(id, details.indexed_at) : null;
      // Extract tag labels from NexusTag objects
      const tags = userTags?.map((tag) => tag.label) ?? [];

      if (!details) {
        // Return minimal data if details not yet loaded
        return {
          id,
          name: '',
          bio: '',
          image: null,
          status: null,
          links: null,
          indexed_at: 0,
          avatarUrl: null,
          tags,
          stats: { tags: 0, posts: 0 },
          isFollowing: relationship?.following ?? false,
        } as UserConnectionData;
      }

      return {
        ...details,
        avatarUrl,
        tags,
        stats: {
          tags: counts?.tagged ?? 0,
          posts: counts?.posts ?? 0,
        },
        isFollowing: relationship?.following ?? false,
      } as UserConnectionData;
    });
    // Note: We no longer filter out users with empty names - they will appear
    // with placeholder data while their details are being fetched in background
  }, [userIds, userDetailsMap, userCountsMap, userRelationshipsMap, userTagsMap]);

  /**
   * Fetches a slice from the user stream
   */
  const fetchStreamSlice = useCallback(
    async (isInitialLoad: boolean) => {
      if (!streamId || currentStreamIdRef.current !== streamId) {
        if (isInitialLoad && currentStreamIdRef.current === streamId) setIsLoading(false);
        return;
      }

      const requestGeneration = isInitialLoad ? ++fetchGenerationRef.current : fetchGenerationRef.current;
      const isCurrentRequest = () =>
        fetchGenerationRef.current === requestGeneration && currentStreamIdRef.current === streamId;

      if (isInitialLoad) {
        setIsLoading(true);
      } else {
        setIsLoadingMore(true);
      }
      setError(null);

      try {
        let currentSkip = isInitialLoad ? 0 : skip;

        let result = await StreamUserController.getOrFetchStreamSlice({
          streamId,
          skip: currentSkip,
          limit: NEXUS_USERS_PER_PAGE,
        });

        // A full Nexus page can reconcile to empty when every user on it has a pending unfollow;
        // advance past filtered-empty pages until we get items or Nexus actually ends.
        while (
          isCurrentRequest() &&
          result.nextPageIds.length === 0 &&
          !result.isExhausted &&
          result.skip !== undefined &&
          result.skip > currentSkip
        ) {
          currentSkip = result.skip;
          result = await StreamUserController.getOrFetchStreamSlice({
            streamId,
            skip: currentSkip,
            limit: NEXUS_USERS_PER_PAGE,
          });
        }

        if (!isCurrentRequest()) return;

        const pageIds = result.nextPageIds;

        // Handle empty results
        if (pageIds.length === 0) {
          Logger.debug('[useProfileConnections] Empty result, no more connections');
          setHasMore(false);
          return;
        }

        // Deduplicate user IDs
        const existingIds = new Set(userIdsRef.current);
        const newUniqueIds = pageIds.filter((id) => !existingIds.has(id));

        // Update skip cursor for next pagination
        const nextSkip = result.skip ?? currentSkip + pageIds.length;
        setSkip(nextSkip);

        // On Nexus fetches, a reconciled page can be shorter than page size while more pages remain.
        setHasMore(result.skip === undefined ? pageIds.length >= NEXUS_USERS_PER_PAGE : !result.isExhausted);

        // Update state with all IDs (including duplicates for cursor tracking)
        const updatedIds = isInitialLoad ? pageIds : [...userIdsRef.current, ...newUniqueIds];
        userIdsRef.current = updatedIds;
        setUserIds(updatedIds);
      } catch (err) {
        if (!isCurrentRequest()) return;
        const errorMessage = isAppError(err) ? err.message : ui('failedToFetchConnections');
        setError(errorMessage);
        setHasMore(false);
        Logger.error('[useProfileConnections] Failed to fetch stream slice:', err);
      } finally {
        if (isCurrentRequest()) {
          if (isInitialLoad) {
            setIsLoading(false);
          } else {
            setIsLoadingMore(false);
          }
        }
      }
    },
    [streamId, skip, ui],
  );

  /**
   * Clears all state
   */
  const clearState = useCallback(() => {
    fetchGenerationRef.current += 1;
    userIdsRef.current = [];
    setUserIds([]);
    setSkip(0);
    setIsLoadingMore(false);
    setHasMore(true);
    setError(null);
    setObservedFollows(new Map());
  }, []);

  /**
   * Refresh function - clears state and fetches from beginning
   */
  const refresh = useCallback(async () => {
    clearState();
    await fetchStreamSlice(true);
  }, [clearState, fetchStreamSlice]);

  /**
   * Load more function - fetches next page
   */
  const loadMore = useCallback(async () => {
    if (isLoadingMore || !hasMore) return;
    await fetchStreamSlice(false);
  }, [isLoadingMore, hasMore, fetchStreamSlice]);

  // Initial load and reset when streamId changes
  useEffect(() => {
    currentStreamIdRef.current = streamId;
    clearState();
    fetchStreamSlice(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamId]);

  // A late page can restore an unfollowed ID to the stream cache. Keep the transition from
  // followed to unfollowed for rows still on screen, even while the relationship read is pending.
  // A row removed from the cache before its first relationship read can also be retained. Require
  // prior membership in that case so a fresh row with an initially stale relationship still counts.
  let retainedCount = 0;
  if (preserveOnUnfollow) {
    const cachedIds = cachedStream && new Set(cachedStream);
    const nextObservedFollows = new Map<Pubky, FollowObservation>();
    let changed = false;
    for (const id of userIds) {
      const previous = observedFollows.get(id);
      const following = userRelationshipsMap.get(id)?.following;
      const inCache = cachedIds?.has(id);
      let observation = previous;

      if (following === true) {
        observation = 'following';
      } else if (following === false && (previous === 'following' || (previous === 'cached' && inCache === false))) {
        observation = 'unfollowed';
      } else if (previous === undefined && inCache) {
        observation = 'cached';
      }

      if (observation === undefined) continue;
      nextObservedFollows.set(id, observation);
      if (observation !== previous) changed = true;
      if (observation === 'unfollowed') retainedCount += 1;
    }
    if (changed || nextObservedFollows.size !== observedFollows.size) {
      setObservedFollows(nextObservedFollows);
    }
  }

  return {
    connections,
    count: connections.length,
    retainedCount,
    isLoading,
    isLoadingMore,
    error,
    hasMore,
    loadMore,
    refresh,
  };
}
