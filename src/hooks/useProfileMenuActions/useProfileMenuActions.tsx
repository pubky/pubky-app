'use client';

import { useRouter } from 'next/navigation';
import { Key, Link, Megaphone, MegaphoneOff, TextSearch, UserRoundMinus, UserRoundPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PROFILE_ROUTES } from '@/app/routes';
import { isPinakesConfigured } from '@/config/pinakes';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard/useCopyToClipboard';
import { useFollowUser } from '@/hooks/useFollowUser/useFollowUser';
import { useIsFollowing } from '@/hooks/useIsFollowing/useIsFollowing';
import { useMutedUsers } from '@/hooks/useMutedUsers/useMutedUsers';
import { useMuteUser } from '@/hooks/useMuteUser/useMuteUser';
import { getResourceSearchUrl } from '@/hooks/useResourceSearchFilters/useResourceSearchFilters';
import { useShareUrl } from '@/hooks/useShareUrl/useShareUrl';
import { useUserProfile } from '@/hooks/useUserProfile/useUserProfile';
import { actionErrorMessage } from '@/i18n/actionErrorMessage';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import { truncateString, withPubkyPrefix } from '@/libs/utils/utils';
import { toast } from '@/molecules/Toaster/toast';
import { PROFILE_MENU_ACTION_IDS } from './useProfileMenuActions.constants';
import type { ProfileMenuActionItem, UseProfileMenuActionsResult } from './useProfileMenuActions.types';

/**
 * useProfileMenuActions
 *
 * Hook for generating menu items for profile actions menu.
 * Returns a list of menu items based on user relationships.
 * Handles follow/unfollow, copy actions (pubky, profile link), and mute.
 *
 * @param userId - The public key of the profile user
 * @returns Menu items array and loading state
 */
export function useProfileMenuActions(userId: string, active = true): UseProfileMenuActionsResult {
  const errorText = useAsyncTranslations('ActionErrors');
  const ui = useTranslations('useProfileMenuActions');
  const clipboardText = useTranslations('useCopyToClipboard');
  const { profile, isLoading: isProfileLoading } = useUserProfile(userId);
  const { isFollowing, isLoading: isFollowingLoading } = useIsFollowing(userId);
  const { toggleFollow, isLoading: isFollowLoading, isUserLoading } = useFollowUser(active);
  const { toggleMute, isLoading: isMuteLoading, isUserLoading: isMuteUserLoading } = useMuteUser(active);
  const { isMuted } = useMutedUsers();
  const router = useRouter();
  const { copyToClipboard: copyPubky } = useCopyToClipboard({ kind: 'pubky' });
  // Touch devices (an installed PWA has no address bar) get the native share sheet;
  // everywhere else the link is copied, as the label promises.
  const { shareUrl: copyLink } = useShareUrl({
    successTitle: clipboardText('profileCopied'),
  });
  const isUserMuted = isMuted(userId);
  const rawUsername = profile?.name || userId;
  const username = truncateString(rawUsername, 15);
  const isLoading = isProfileLoading || isFollowingLoading;
  const profileUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}${PROFILE_ROUTES.PROFILE}/${userId}`;
  const menuItems: ProfileMenuActionItem[] = [];

  // Follow/Unfollow
  menuItems.push({
    id: PROFILE_MENU_ACTION_IDS.FOLLOW,
    label: isFollowing
      ? ui('unfollowUsername', { username: String(username) })
      : ui('followUsername', { username: String(username) }),
    icon: isFollowing ? UserRoundMinus : UserRoundPlus,
    onClick: async () => {
      // useFollowUser handles all feedback (toast + state) and never throws.
      await toggleFollow(userId, isFollowing);
    },
    disabled: isFollowLoading || isUserLoading(userId),
  });

  // Copy pubky
  menuItems.push({
    id: PROFILE_MENU_ACTION_IDS.COPY_PUBKY,
    label: ui('copyUserPubky'),
    icon: Key,
    onClick: async () => {
      // useCopyToClipboard reports its own success/failure toasts and never throws.
      await copyPubky(withPubkyPrefix(userId));
    },
  });

  // Copy profile link
  menuItems.push({
    id: PROFILE_MENU_ACTION_IDS.COPY_LINK,
    label: ui('copyProfileLink'),
    icon: Link,
    onClick: async () => {
      // useShareUrl reports its own success/failure toasts and never throws.
      await copyLink(profileUrl);
    },
  });

  // The external resources this user shared, in the search with every resource filter. Only Pinakes
  // can search by who shared (Nexus' resource stream cannot): without it the entry is not offered.
  if (isPinakesConfigured()) {
    menuItems.push({
      id: PROFILE_MENU_ACTION_IDS.SHARED_LINKS,
      label: ui('linksSharedByUsername', { username: String(username) }),
      icon: TextSearch,
      onClick: () => router.push(getResourceSearchUrl({ author: userId })),
    });
  }

  // Mute/Unmute
  menuItems.push({
    id: PROFILE_MENU_ACTION_IDS.MUTE,
    label: isUserMuted
      ? ui('unmuteUsername', { username: String(username) })
      : ui('muteUsername', { username: String(username) }),
    icon: isUserMuted ? Megaphone : MegaphoneOff,
    onClick: async () => {
      try {
        if (!(await toggleMute(userId, isUserMuted))) return;
        toast({
          title: isUserMuted ? ui('userUnmuted') : ui('userMuted'),
        });
      } catch (error) {
        toast({
          variant: 'error',
          description: actionErrorMessage(error, ui('couldNotUpdateMuteStatus'), errorText),
        });
      }
    },
    disabled: isMuteLoading || isMuteUserLoading(userId),
  });
  return {
    menuItems,
    isLoading,
  };
}
