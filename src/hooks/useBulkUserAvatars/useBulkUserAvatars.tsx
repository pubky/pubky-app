'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileController } from '@/controllers/file/file';
import { StreamUserController } from '@/controllers/stream/users/users';
import { UserController } from '@/controllers/user/user';
import { useSharedLiveQuery } from '@/hooks/useLocalFirstQuery/useSharedLiveQuery';
import { Logger } from '@/libs/logger/logger';
import { resolveUserDisplayName } from '@/libs/utils/utils';
import type { Pubky } from '@/models/models.types';
import type { NexusUserDetails } from '@/services/nexus/nexus.types';
import type { UseBulkUserAvatarsResult, UserWithAvatar } from './useBulkUserAvatars.types';

const EMPTY_DETAILS = new Map<Pubky, NexusUserDetails>();

/**
 * Hook to get user details with avatar URLs for multiple users.
 * Fetches user details from local DB and computes CDN avatar URLs.
 *
 * @param userIds - Array of user IDs to fetch details for
 * @returns Map of users with avatars and helper function
 *
 * @example
 * ```tsx
 * const { getUsersWithAvatars } = useBulkUserAvatars(allUserIds);
 *
 * // Get formatted users for a specific list
 * const taggers = getUsersWithAvatars(tag.taggers_id);
 * ```
 */
export function useBulkUserAvatars(userIds: Pubky[]): UseBulkUserAvatarsResult {
  // Deduplicate user IDs
  const uniqueUserIds = useMemo(() => Array.from(new Set(userIds)), [userIds]);

  // Every list showing the same users, as the rows of one post's tags, shares one read of their details.
  const read = useSharedLiveQuery(
    uniqueUserIds.length > 0 ? JSON.stringify(['user.details.many', ...[...uniqueUserIds].sort()]) : null,
    async () => {
      try {
        return await UserController.getManyDetails({ userIds: uniqueUserIds });
      } catch (error) {
        Logger.error('[useBulkUserAvatars] Failed to query user details', { userIds: uniqueUserIds, error });
        return new Map<Pubky, NexusUserDetails>();
      }
    },
  );
  // A grown list reads under a new key: keep the users already shown until that read lands.
  const [shown, setShown] = useState(EMPTY_DETAILS);
  if (read !== undefined && read !== shown) setShown(read);
  const userDetailsMap = read ?? shown;

  const detailsRef = useRef(userDetailsMap);
  const inFlightIdsRef = useRef(new Set<Pubky>());
  useEffect(() => {
    detailsRef.current = userDetailsMap;
  }, [userDetailsMap]);

  useEffect(() => {
    // The previous page's details stay shown while the next page's read runs.
    // Avoid repeating the cache-miss scan for users we already have details for.
    const missingIds = uniqueUserIds.filter((id) => !detailsRef.current.has(id) && !inFlightIdsRef.current.has(id));
    if (missingIds.length === 0) return;
    const inFlight = inFlightIdsRef.current;
    missingIds.forEach((id) => inFlight.add(id));
    void StreamUserController.getOrFetchUsers({ userIds: missingIds })
      .catch(() => {
        // Service errors are already reported. A later page can retry these IDs.
      })
      .finally(() => {
        // Only actual local details count as success: a resolved batch may omit
        // users, so neither failures nor omissions become permanently "handled".
        missingIds.forEach((id) => inFlight.delete(id));
      });
  }, [uniqueUserIds]);

  // Build map of users with computed avatar URLs
  const usersMap = useMemo(() => {
    const map = new Map<Pubky, UserWithAvatar>();
    for (const id of uniqueUserIds) {
      const details = userDetailsMap.get(id);
      // Version by indexed_at: a stale CDN copy would otherwise survive the
      // profile edit that refreshed this row.
      const avatarUrl = details?.image ? FileController.getAvatarUrl(id, details.indexed_at) : undefined;
      map.set(id, {
        id,
        name: details ? resolveUserDisplayName(details) : undefined,
        avatarUrl,
      });
    }
    return map;
  }, [uniqueUserIds, userDetailsMap]);

  // Helper to get users with avatars for a list of IDs
  const getUsersWithAvatars = useCallback(
    (ids: Pubky[]): UserWithAvatar[] => {
      return ids.map((id) => usersMap.get(id) ?? { id, name: undefined, avatarUrl: undefined });
    },
    [usersMap],
  );

  return {
    usersMap,
    getUsersWithAvatars,
    isLoading: userDetailsMap.size === 0 && uniqueUserIds.length > 0,
  };
}
