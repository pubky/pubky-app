'use client';

import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Heading } from '@/atoms/Heading/Heading';
import { NEXUS_USERS_PER_PAGE } from '@/config/nexus';
import { useFollowUser } from '@/hooks/useFollowUser/useFollowUser';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll/useInfiniteScroll';
import { useProfileConnections } from '@/hooks/useProfileConnections/useProfileConnections';
import { CONNECTION_TYPE } from '@/hooks/useProfileConnections/useProfileConnections.types';
import { getConnectionsHeadingCount } from '@/hooks/useProfileConnections/useProfileConnections.utils';
import { CapabilityNote } from '@/molecules/CapabilityNote/CapabilityNote';
import { FriendsEmpty } from '@/molecules/FriendsEmpty/FriendsEmpty';
import { useProfileContext } from '@/providers/ProfileProvider/ProfileProvider';
import { useProfileStatsContext } from '@/providers/ProfileStatsProvider/ProfileStatsProvider';
import { useAuthStore } from '@/stores/auth/auth.store';
import { FullUserListItemSkeleton } from '../FullUserListItemSkeleton/FullUserListItemSkeleton';
import { UserListItem } from '../UserListItem/UserListItem';

const LOAD_MORE_SKELETON_COUNT = 2;

/**
 * ProfileFriends
 *
 * Organism that displays a user's friends list with infinite scroll pagination.
 * Handles data fetching, loading states, and follow/unfollow actions.
 * Uses ProfileContext to get the target user's pubky.
 *
 * Note: Friends are by definition mutual follows, so isFollowing is always true.
 */
export function ProfileFriends() {
  const ui = useTranslations('ProfileFriends');
  // Get the profile pubky from context
  const { pubky } = useProfileContext();
  // Get the current logged-in user's pubky
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);

  const { connections, count, retainedCount, isLoading, isLoadingMore, error, unavailable, hasMore, loadMore } =
    useProfileConnections(CONNECTION_TYPE.FRIENDS, pubky ?? undefined);
  const { toggleFollow, isUserLoading } = useFollowUser();
  // The list is paginated, so its length is only what has loaded so far. The total comes from the
  // counts the profile layout already reads.
  const stats = useProfileStatsContext();
  const totalCount = getConnectionsHeadingCount({
    total: stats?.friends ?? 0,
    loaded: count,
    retained: retainedCount,
    hasMore,
    failed: error !== null,
  });

  // Handle infinite scroll
  const { sentinelRef } = useInfiniteScroll({
    onLoadMore: loadMore,
    hasMore,
    isLoading: isLoadingMore,
  });

  if (isLoading) {
    return (
      <Container className="gap-4">
        <Heading level={5} size="lg" className="leading-normal font-light text-muted-foreground lg:hidden">
          {ui('friends')}
        </Heading>
        <Container
          data-cy="profile-connections-list"
          className="gap-3.5 rounded-md bg-transparent p-0 lg:gap-3 lg:bg-card lg:p-6"
        >
          {Array.from({ length: NEXUS_USERS_PER_PAGE }).map((_, index) => (
            <FullUserListItemSkeleton key={`profile-friends-skeleton-${index}`} />
          ))}
        </Container>
      </Container>
    );
  }

  // A list the local index cannot offer here says why, in place of an empty list
  if (unavailable) {
    return (
      <Container>
        <CapabilityNote capability={unavailable} align="center" className="py-8" />
      </Container>
    );
  }

  if (connections.length === 0) {
    return (
      <Container className="gap-4">
        <FriendsEmpty />
        <CapabilityNote capability="friends" align="center" />
      </Container>
    );
  }

  return (
    <Container className="gap-4">
      <Heading level={5} size="lg" className="leading-normal font-light text-muted-foreground lg:hidden">
        {totalCount > 0 ? ui('withCount', { count: totalCount }) : ui('friends')}
      </Heading>
      <CapabilityNote capability="friends" />
      <Container
        data-cy="profile-connections-list"
        className="gap-3.5 rounded-md bg-transparent p-0 lg:gap-3 lg:bg-card lg:p-6"
      >
        {connections.map((connection) => (
          <UserListItem
            key={connection.id}
            user={connection}
            variant="full"
            followButtonVariant="icon"
            isLoading={isUserLoading(connection.id)}
            isStatusLoading={isLoading}
            isCurrentUser={currentUserPubky === connection.id}
            onFollowClick={toggleFollow}
          />
        ))}
      </Container>

      {/* Infinite scroll trigger */}
      <div ref={sentinelRef} className="h-1" />

      {isLoadingMore && (
        <Container className="gap-4 py-4">
          {Array.from({ length: LOAD_MORE_SKELETON_COUNT }).map((_, i) => (
            <FullUserListItemSkeleton key={`friends-load-more-skeleton-${i}`} />
          ))}
        </Container>
      )}
    </Container>
  );
}
