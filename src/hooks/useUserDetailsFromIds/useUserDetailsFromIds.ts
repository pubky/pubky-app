'use client';

import { useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslations } from 'next-intl';
import { FileController } from '@/controllers/file/file';
import { UserController } from '@/controllers/user/user';
import { Logger } from '@/libs/logger/logger';
import { resolveUserDisplayName } from '@/libs/utils/utils';
import type { Pubky } from '@/models/models.types';
import type { NexusUserDetails } from '@/services/nexus/nexus.types';
import type {
  AutocompleteUserData,
  UseUserDetailsFromIdsParams,
  UseUserDetailsFromIdsResult,
} from './useUserDetailsFromIds.types';

/**
 * Hook to fetch and transform user details from a list of user IDs.
 *
 * Uses useLiveQuery for reactive cache reads and optionally prefetches
 * user details into the cache.
 *
 * @example
 * ```tsx
 * const [userIds, setUserIds] = useState<Pubky[]>([]);
 * const { users, isLoading } = useUserDetailsFromIds({ userIds });
 * ```
 */
export function useUserDetailsFromIds({
  userIds,
  prefetch = true,
}: UseUserDetailsFromIdsParams): UseUserDetailsFromIdsResult {
  const ui = useTranslations('MutedUsersList');
  // Fetch user details from cache reactively
  const userDetailsMap = useLiveQuery(
    async () => {
      if (userIds.length === 0) return new Map<Pubky, NexusUserDetails>();
      return await UserController.getManyDetails({ userIds });
    },
    [userIds],
    new Map<Pubky, NexusUserDetails>(),
  );

  // Transform user details map to AutocompleteUserData array
  // Memoized to provide stable reference
  const users = useMemo(() => {
    const result: AutocompleteUserData[] = [];
    if (userDetailsMap.size > 0) {
      for (const userId of userIds) {
        const details = userDetailsMap.get(userId);
        if (details) {
          const avatarUrl = details.image ? FileController.getAvatarUrl(details.id, details.indexed_at) : undefined;
          result.push({
            id: userId,
            name: resolveUserDisplayName(details) || ui('unknownUser'),
            avatarUrl,
          });
        }
      }
    }
    return result;
  }, [userIds, userDetailsMap, ui]);

  // Prefetch user details into cache
  useEffect(() => {
    if (!prefetch || userIds.length === 0) return;

    void Promise.all(
      userIds.map((userId) =>
        UserController.getOrFetchDetails({ userId }).catch((error) => {
          Logger.error('[useUserDetailsFromIds] Failed to fetch user details:', { userId, error });
        }),
      ),
    );
  }, [userIds, prefetch]);

  // Loading state: waiting for user details to load
  const isLoading = userIds.length > 0 && userDetailsMap.size === 0;

  return {
    users,
    isLoading,
  };
}
