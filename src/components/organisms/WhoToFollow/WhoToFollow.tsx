'use client';

import { Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Typography } from '@/atoms/Typography/Typography';
import { useCapabilityTag } from '@/hooks/useCapability/useCapability';
import { useFollowingCount } from '@/hooks/useFollowingCount/useFollowingCount';
import { useLocalIndexFirstRead, useLocalIndexOwnMissing } from '@/hooks/useLocalIndexFacts/useLocalIndexFacts';
import { useUserStream } from '@/hooks/useUserStream/useUserStream';
import { WHO_TO_FOLLOW_PAGE_SIZE } from '@/hooks/useUserStream/useUserStream.constants';
import { useWhoToFollowFollowPreservation } from '@/hooks/useWhoToFollowFollowPreservation/useWhoToFollowFollowPreservation';
import { UserStreamTypes } from '@/models/stream/user/userStream.types';
import { CapabilityNote } from '@/molecules/CapabilityNote/CapabilityNote';
import { FullUserListItemSkeleton } from '@/organisms/FullUserListItemSkeleton/FullUserListItemSkeleton';
import { UserListItem } from '@/organisms/UserListItem/UserListItem';
import { suggestionsEmptyLine } from '@/services/indexer/capabilities.copy';
import { useAuthStore } from '@/stores/auth/auth.store';

const LOAD_MORE_SKELETON_COUNT = 2;

/**
 * WhoToFollow
 *
 * Main content component for the Who To Follow page.
 * Displays every recommended user the cached stream holds, in one list: Nexus serves `recommended`
 * as a random sample of a small per-user pool and ignores `skip`, so there is no stream to page.
 */
export function WhoToFollow() {
  const ui = useTranslations('WhoToFollow');
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);
  // The local index suggests from the follows it read: friends of friends, never everyone
  const localScope = useCapabilityTag('rankings') !== undefined;
  const { followingCount } = useFollowingCount();
  const firstRead = useLocalIndexFirstRead();
  const ownMissing = useLocalIndexOwnMissing();
  const { preservedFollowedUserIds, handleFollowClick, isUserLoading } = useWhoToFollowFollowPreservation();
  const { users, isLoading, isLoadingMore } = useUserStream({
    streamId: UserStreamTypes.RECOMMENDED,
    limit: WHO_TO_FOLLOW_PAGE_SIZE,
    bufferSize: WHO_TO_FOLLOW_PAGE_SIZE,
    refillThreshold: WHO_TO_FOLLOW_PAGE_SIZE,
    includeRelationships: true,
    includeCounts: true,
    excludeFollowing: true,
    showAll: true,
    preserveFollowedUserIds: preservedFollowedUserIds,
  });

  if (isLoading) {
    return (
      <Container className="mt-6 gap-4 lg:mt-0">
        <Container className="gap-3.5 rounded-md bg-transparent p-0 lg:gap-3 lg:bg-card lg:p-6">
          {Array.from({
            length: WHO_TO_FOLLOW_PAGE_SIZE,
          }).map((_, index) => (
            <FullUserListItemSkeleton key={`who-to-follow-page-skeleton-${index}`} />
          ))}
        </Container>
      </Container>
    );
  }
  if (users.length === 0) {
    return (
      <Container data-testid="who-to-follow-empty" className="relative mt-6 items-center gap-6 px-0 py-6 lg:mt-0">
        {/* Icon */}
        <Container overrideDefaults className="flex items-center rounded-full bg-brand/16 p-6">
          <Users className="size-12 text-brand" strokeWidth={1.5} />
        </Container>

        {/* Title and subtitle */}
        <Container className="items-center gap-6">
          <Typography as="h3" size="lg">
            {ui('noRecommendationsYet')}
          </Typography>
          {localScope ? (
            <Typography className="text-center text-base leading-6 font-medium text-secondary-foreground">
              {suggestionsEmptyLine({ following: followingCount, firstRead, ownMissing })}
              {followingCount === 0 && (
                <>
                  <br />
                  {ui('pasteTheirPubkyInSearch')}
                </>
              )}
            </Typography>
          ) : (
            <Typography className="text-center text-base leading-6 font-medium text-secondary-foreground">
              {ui('weReStillLearningAboutYourInterests')}
              <br />
              {ui('followSomeUsersOrExploreTagsToGet')}
            </Typography>
          )}
        </Container>
      </Container>
    );
  }
  return (
    <Container data-cy="who-to-follow-page" className="mt-6 gap-4 lg:mt-0">
      <Container className="gap-3.5 rounded-md bg-transparent p-0 lg:gap-3 lg:bg-card lg:p-6">
        <CapabilityNote capability="suggestions" />
        {users.map((user) => (
          <UserListItem
            key={user.id}
            user={user}
            variant="full"
            isLoading={isUserLoading(user.id)}
            isStatusLoading={isLoading}
            isCurrentUser={currentUserPubky === user.id}
            onFollowClick={handleFollowClick}
          />
        ))}
      </Container>

      {isLoadingMore && (
        <Container className="gap-4 py-4">
          {Array.from({
            length: LOAD_MORE_SKELETON_COUNT,
          }).map((_, i) => (
            <FullUserListItemSkeleton key={`who-to-follow-load-more-skeleton-${i}`} />
          ))}
        </Container>
      )}
    </Container>
  );
}
