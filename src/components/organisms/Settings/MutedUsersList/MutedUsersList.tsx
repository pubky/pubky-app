'use client';

import * as React from 'react';
import { Megaphone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { getUserProfileUrl } from '@/app/routes';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { useBulkUserAvatars } from '@/hooks/useBulkUserAvatars/useBulkUserAvatars';
import { useMutedUsers } from '@/hooks/useMutedUsers/useMutedUsers';
import { useMuteUser } from '@/hooks/useMuteUser/useMuteUser';
import { actionErrorMessage } from '@/i18n/actionErrorMessage';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import { truncateMiddle } from '@/libs/utils/utils';
import { toast } from '@/molecules/Toaster/toast';
import { AvatarWithFallback } from '@/organisms/AvatarWithFallback/AvatarWithFallback';
import { useAuthStore } from '@/stores/auth/auth.store';
import { MutedUsersListSkeleton } from './MutedUsersList.skeleton';
import { mapUserIdsToMutedUsers } from './MutedUsersList.utils';

export function MutedUsersList() {
  const errorText = useAsyncTranslations('ActionErrors');
  const ui = useTranslations('MutedUsersList');
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);
  const { mutedUserIds, isLoading: isMutedLoading } = useMutedUsers();
  const { usersMap, isLoading: isUsersLoading } = useBulkUserAvatars(mutedUserIds);
  const { toggleMute, isLoading: isMuteLoading, isUserLoading: isMuteUserLoading } = useMuteUser();
  const [isLoadingUnmuteAll, setIsLoadingUnmuteAll] = React.useState(false);
  const mutedUsers = mapUserIdsToMutedUsers(mutedUserIds, usersMap);
  const isLoading = isMutedLoading || isUsersLoading;
  const handleUnmute = async (userId: string) => {
    try {
      if (!(await toggleMute(userId, true))) return;
      toast({
        title: ui('userUnmuted'),
      });
    } catch (error) {
      toast({
        variant: 'error',
        description: actionErrorMessage(error, ui('couldNotUpdateMuteStatus'), errorText),
      });
    }
  };
  const handleUnmuteAll = async () => {
    if (mutedUserIds.length === 0) return;

    // Capture the current list to avoid issues with reactive updates during iteration
    const idsToUnmute = [...mutedUserIds];
    setIsLoadingUnmuteAll(true);
    try {
      // Use Promise.allSettled for parallel execution with graceful error handling
      const results = await Promise.allSettled(idsToUnmute.map((userId) => toggleMute(userId, true)));
      const failedCount = results.filter((r) => r.status === 'rejected' || !r.value).length;
      if (failedCount > 0) {
        toast({
          variant: 'warning',
          title: ui('partialSuccess'),
          description: ui('value1UsersUnmutedFailedcountFailed', {
            value1: String(idsToUnmute.length - failedCount),
            failedCount: String(failedCount),
          }),
        });
      } else {
        toast({
          title: ui('allUsersUnmuted'),
        });
      }
    } catch (error) {
      toast({
        variant: 'error',
        description: actionErrorMessage(error, ui('couldNotUpdateMuteStatus'), errorText),
      });
    } finally {
      setIsLoadingUnmuteAll(false);
    }
  };
  return (
    <Container data-cy="muted-users-root" overrideDefaults className="inline-flex w-full flex-col gap-6">
      {isLoading ? (
        <MutedUsersListSkeleton />
      ) : mutedUsers && mutedUsers.length > 0 ? (
        <>
          {mutedUsers.map((mutedUser) => (
            <Container overrideDefaults key={mutedUser?.id} className="flex w-full items-center justify-between gap-3">
              <Link
                href={getUserProfileUrl(mutedUser.id, currentUserPubky)}
                overrideDefaults
                className="flex min-w-0 flex-1 items-center gap-3 hover:opacity-80"
              >
                <AvatarWithFallback
                  avatarUrl={mutedUser?.avatar}
                  name={mutedUser?.name ?? ''}
                  fallbackSeed={mutedUser?.id}
                  className="h-10 w-10"
                />
                <Container overrideDefaults className="flex min-w-0 flex-1 flex-col items-start">
                  <Typography as="span" overrideDefaults className="block max-w-full truncate text-base font-bold">
                    {mutedUser?.name || ui('unknownUser')}
                  </Typography>
                  <Typography
                    as="span"
                    overrideDefaults
                    className="text-xs tracking-widest text-muted-foreground uppercase"
                  >
                    {truncateMiddle(mutedUser?.id || '', 12)}
                  </Typography>
                </Container>
              </Link>
              <Button
                id="unmute-btn"
                variant="secondary"
                size="sm"
                className="rounded-full"
                onClick={() => handleUnmute(mutedUser.id)}
                disabled={isMuteLoading || isMuteUserLoading(mutedUser.id)}
              >
                <Megaphone size={16} />
                {ui('unmute')}
              </Button>
            </Container>
          ))}
          {mutedUsers.length > 1 && (
            <Button
              variant="secondary"
              size="lg"
              className="rounded-full"
              onClick={handleUnmuteAll}
              disabled={isLoadingUnmuteAll}
            >
              <Megaphone size={16} />
              {ui('unmuteAllUsers')}
            </Button>
          )}
        </>
      ) : (
        <Typography as="p" overrideDefaults className="w-full py-4 text-center text-lg text-muted-foreground">
          {ui('noMutedUsersYet')}
        </Typography>
      )}
    </Container>
  );
}
