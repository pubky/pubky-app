'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { UsersRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { APP_ROUTES, getUserProfileUrl } from '@/app/routes';
import { useCapability } from '@/hooks/useCapability/useCapability';
import { useFollowingCount } from '@/hooks/useFollowingCount/useFollowingCount';
import { useLocalIndexFirstRead, useLocalIndexOwnMissing } from '@/hooks/useLocalIndexFacts/useLocalIndexFacts';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { useUserStream } from '@/hooks/useUserStream/useUserStream';
import {
  WHO_TO_FOLLOW_BUFFER_SIZE,
  WHO_TO_FOLLOW_REFILL_THRESHOLD,
  WHO_TO_FOLLOW_USER_LIMIT,
} from '@/hooks/useUserStream/useUserStream.constants';
import { useWhoToFollowFollowPreservation } from '@/hooks/useWhoToFollowFollowPreservation/useWhoToFollowFollowPreservation';
import type { Pubky } from '@/models/models.types';
import { UserStreamTypes } from '@/models/stream/user/userStream.types';
import { SidebarSection } from '@/molecules/SidebarSection/SidebarSection';
import { CompactUserListItemSkeleton } from '@/organisms/CompactUserListItemSkeleton/CompactUserListItemSkeleton';
import { UserListItem } from '@/organisms/UserListItem/UserListItem';
import { suggestionsEmptyLine } from '@/services/indexer/capabilities.copy';
import { useAuthStore } from '@/stores/auth/auth.store';

/**
 * WhoToFollowSidebar
 *
 * Sidebar section showing recommended users to follow.
 * Uses SidebarSection and UserListItem for consistent layout.
 *
 * Note: This is an Organism because it interacts with data hooks (useUserStream, useFollowUser).
 */
export function WhoToFollowSidebar() {
  const common = useTranslations('InterfaceText');
  const ui = useTranslations('WhoToFollowSidebar');
  const router = useRouter();
  const pathname = usePathname();
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);
  const isAuthenticated = Boolean(currentUserPubky);
  const { requireAuth } = useRequireAuth();
  const { preservedFollowedUserIds, handleFollowClick, isUserLoading } = useWhoToFollowFollowPreservation({
    resetKey: pathname,
  });
  const {
    users,
    isLoading: isStreamLoading,
    refetch,
  } = useUserStream({
    streamId: isAuthenticated ? UserStreamTypes.RECOMMENDED : UserStreamTypes.MOST_FOLLOWED,
    limit: WHO_TO_FOLLOW_USER_LIMIT,
    bufferSize: WHO_TO_FOLLOW_BUFFER_SIZE,
    refillThreshold: WHO_TO_FOLLOW_REFILL_THRESHOLD,
    includeRelationships: isAuthenticated,
    excludeFollowing: isAuthenticated,
    preserveFollowedUserIds: preservedFollowedUserIds,
  });
  const visibleUsers = isAuthenticated ? users : users.slice(0, WHO_TO_FOLLOW_USER_LIMIT);
  const rankings = useCapability('rankings');
  const { followingCount } = useFollowingCount();
  const firstRead = useLocalIndexFirstRead();
  const ownMissing = useLocalIndexOwnMissing();
  // Suggestions come from the follows a first read brings: the list, which stays mounted, reads them once it ends
  const firstReadRef = useRef(firstRead);
  useEffect(() => {
    const wasFirstRead = firstReadRef.current;
    firstReadRef.current = firstRead;
    if (wasFirstRead && !firstRead) void refetch();
  }, [firstRead, refetch]);
  // A visitor's local index has no network to rank, and no Nexus answers for it
  if (rankings?.class === 'unavailable') return null;

  const handleUserClick = (pubky: Pubky) => {
    router.push(getUserProfileUrl(pubky, currentUserPubky));
  };
  // In Explore mode there are no real recommendations, so prompt Join Pubky instead of routing.
  const handleSeeAll = () => {
    requireAuth(() => router.push(APP_ROUTES.WHO_TO_FOLLOW));
  };
  return (
    <SidebarSection
      title={ui('whoToFollow')}
      hint={rankings?.tag}
      footerIcon={UsersRound}
      footerText={common('seeAll')}
      onFooterClick={handleSeeAll}
      dataCy="who-to-follow"
      footerDataCy="who-to-follow-see-all"
      data-testid="who-to-follow"
    >
      {isStreamLoading ? (
        Array.from({
          length: WHO_TO_FOLLOW_USER_LIMIT,
        }).map((_, index) => <CompactUserListItemSkeleton key={`who-to-follow-skeleton-${index}`} />)
      ) : visibleUsers.length === 0 && rankings?.tag ? (
        <p className="text-sm text-muted-foreground" data-testid="who-to-follow-empty-local">
          {suggestionsEmptyLine({ following: followingCount, firstRead, ownMissing })}
        </p>
      ) : (
        visibleUsers.map((user) => (
          <UserListItem
            key={user.id}
            user={user}
            variant="compact"
            isLoading={isUserLoading(user.id)}
            isStatusLoading={isStreamLoading}
            onUserClick={handleUserClick}
            onFollowClick={handleFollowClick}
          />
        ))
      )}
    </SidebarSection>
  );
}
