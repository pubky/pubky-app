'use client';

/**
 * usePostMenuActions
 *
 * Hook for generating menu items for post actions menu.
 * Returns a list of menu items based on post ownership, post type, and user relationships.
 * Handles follow/unfollow, copy actions (pubky, link, text), mute, report, and delete.
 *
 * @param postId - Composite post ID in format "author:postId"
 * @param options - Optional configuration including callbacks
 * @returns Menu items array, loading state, and report post data
 */
import {
  Bot,
  Edit,
  FileText,
  Flag,
  Key,
  Link,
  Megaphone,
  MegaphoneOff,
  Trash,
  UserRoundMinus,
  UserRoundPlus,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { buildUri } from 'pubky-social-specs';
import { POST_ROUTES } from '@/app/routes';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard/useCopyToClipboard';
import { useCurrentUserProfile } from '@/hooks/useCurrentUserProfile/useCurrentUserProfile';
import { useFollowUser } from '@/hooks/useFollowUser/useFollowUser';
import { useIsFollowing } from '@/hooks/useIsFollowing/useIsFollowing';
import { useMutedUsers } from '@/hooks/useMutedUsers/useMutedUsers';
import { useMuteUser } from '@/hooks/useMuteUser/useMuteUser';
import { usePostDetails } from '@/hooks/usePostDetails/usePostDetails';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { useShareUrl } from '@/hooks/useShareUrl/useShareUrl';
import { useUserProfile } from '@/hooks/useUserProfile/useUserProfile';
import { actionErrorMessage } from '@/i18n/actionErrorMessage';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import { isArticleContent } from '@/libs/post/articleContent';
import { isPubchiPanelEnabled } from '@/libs/pubchi/flags';
import { PUBCHI_QUESTIONS } from '@/libs/pubchi/questions';
import { stripPubkyPrefix, truncateString, withPubkyPrefix } from '@/libs/utils/utils';
import type { Pubky } from '@/models/models.types';
import { parseCompositeId } from '@/models/models.utils';
import { toast } from '@/molecules/Toaster/toast';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { POST_MENU_ACTION_IDS, POST_MENU_ACTION_VARIANTS } from './usePostMenuActions.constants';
import type {
  PostMenuActionItem,
  UsePostMenuActionsOptions,
  UsePostMenuActionsResult,
} from './usePostMenuActions.types';

export function usePostMenuActions(postId: string, options: UsePostMenuActionsOptions): UsePostMenuActionsResult {
  const errorText = useAsyncTranslations('ActionErrors');
  const ui = useTranslations('usePostMenuActions');
  const clipboardText = useTranslations('useCopyToClipboard');
  const { onReportClick, onEditClick, onDeleteClick, isDeleting = false, active = true } = options;
  const parsedId = parseCompositeId(postId);
  // Normalize author ID to ensure consistent format (strip pubky: or pk: prefix)
  // This is necessary because composite IDs may contain prefixed pubky IDs
  const postAuthorId = stripPubkyPrefix(parsedId.pubky) as Pubky;
  const { currentUserPubky } = useCurrentUserProfile();
  const { requireAuth } = useRequireAuth();
  const pubchi = usePubchiStore((state) => state.pubchi);
  const pubchiOwner = usePubchiStore((state) => state.ownerPubky);
  const { postDetails, isLoading: isPostLoading } = usePostDetails(postId);
  const { profile: authorProfile, isLoading: isAuthorLoading } = useUserProfile(postAuthorId);
  const { isFollowing, isLoading: isFollowingLoading } = useIsFollowing(postAuthorId);
  const { toggleFollow, isLoading: isFollowLoading, isUserLoading } = useFollowUser(active);
  const { toggleMute, isLoading: isMuteLoading, isUserLoading: isMuteUserLoading } = useMuteUser(active);
  const { isMuted, isLoading: isMutedUsersLoading } = useMutedUsers();
  const { copyToClipboard: copyPubky } = useCopyToClipboard({ kind: 'pubky' });
  // Touch devices (an installed PWA has no address bar) get the native share sheet;
  // everywhere else the link is copied, as the label promises.
  const { shareUrl: copyLink } = useShareUrl({
    successTitle: clipboardText('linkCopied'),
  });
  const { copyToClipboard: copyText } = useCopyToClipboard({
    successTitle: clipboardText('textCopied'),
  });
  const isOwnPost = currentUserPubky === postAuthorId;
  const isUserMuted = isMuted(postAuthorId);
  const rawUsername = authorProfile?.name || postAuthorId;
  const username = truncateString(rawUsername, 15);
  const isArticle = postDetails?.kind === 'long' && isArticleContent(postDetails.content);
  // Collections store a JSON envelope in `content`; copying that raw JSON would
  // be useless to the user, so we hide "Copy text" for them just like articles.
  const isCollection = postDetails?.kind === 'collection';
  const isLoading = isPostLoading || isAuthorLoading || isFollowingLoading || isMutedUsersLoading;
  const postUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}${POST_ROUTES.POST}/${parsedId.pubky}/${parsedId.id}`;
  const menuItems: PostMenuActionItem[] = [];
  if (!isOwnPost) {
    menuItems.push({
      id: POST_MENU_ACTION_IDS.FOLLOW,
      label: isFollowing
        ? ui('unfollowUsername', { username: String(username) })
        : ui('followUsername', { username: String(username) }),
      icon: isFollowing ? UserRoundMinus : UserRoundPlus,
      onClick: async () => {
        // useFollowUser handles all feedback (toast + state) and never throws.
        await toggleFollow(postAuthorId, isFollowing);
      },
      variant: POST_MENU_ACTION_VARIANTS.DEFAULT,
      disabled: isFollowLoading || isUserLoading(postAuthorId),
    });
  }
  menuItems.push({
    id: POST_MENU_ACTION_IDS.COPY_PUBKY,
    label: ui('copyPubky'),
    icon: Key,
    onClick: async () => {
      // useCopyToClipboard reports its own success/failure toasts and never throws.
      await copyPubky(withPubkyPrefix(postAuthorId));
    },
    variant: POST_MENU_ACTION_VARIANTS.DEFAULT,
  });
  menuItems.push({
    id: POST_MENU_ACTION_IDS.COPY_LINK,
    label: ui('copyLinkToPost'),
    icon: Link,
    onClick: async () => {
      // useShareUrl reports its own success/failure toasts and never throws.
      await copyLink(postUrl);
    },
    variant: POST_MENU_ACTION_VARIANTS.DEFAULT,
  });
  if (!isArticle && !isCollection) {
    menuItems.push({
      id: POST_MENU_ACTION_IDS.COPY_TEXT,
      label: ui('copyTextOfPost'),
      icon: FileText,
      onClick: async () => {
        await copyText(postDetails?.content ?? '');
      },
      variant: POST_MENU_ACTION_VARIANTS.DEFAULT,
    });
  }
  if (isPubchiPanelEnabled() && currentUserPubky && pubchiOwner === currentUserPubky && pubchi?.verified) {
    menuItems.push({
      id: POST_MENU_ACTION_IDS.SUMMARIZE_WITH_PUBCHI,
      label: ui('summarizeWithPubchi'),
      icon: Bot,
      onClick: () => {
        PubchiController.openFlyout({
          question: PUBCHI_QUESTIONS.summarizeThread,
          source: 'post-menu',
          target: { kind: 'post', uri: buildUri(postAuthorId, 'post', parsedId.id) },
        });
      },
      variant: POST_MENU_ACTION_VARIANTS.DEFAULT,
    });
  }
  if (!isOwnPost) {
    menuItems.push({
      id: POST_MENU_ACTION_IDS.MUTE,
      label: isUserMuted
        ? ui('unmuteUsername', { username: String(username) })
        : ui('muteUsername', { username: String(username) }),
      icon: isUserMuted ? Megaphone : MegaphoneOff,
      onClick: async () => {
        try {
          if (!(await toggleMute(postAuthorId, isUserMuted))) return;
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
      variant: POST_MENU_ACTION_VARIANTS.DEFAULT,
      disabled: isMuteLoading || isMuteUserLoading(postAuthorId),
    });
    menuItems.push({
      id: POST_MENU_ACTION_IDS.REPORT,
      label: ui('reportPost'),
      icon: Flag,
      onClick: () => requireAuth(onReportClick),
      variant: POST_MENU_ACTION_VARIANTS.DEFAULT,
    });
  }
  if (isOwnPost) {
    menuItems.push({
      id: POST_MENU_ACTION_IDS.EDIT,
      label: ui('editPost'),
      icon: Edit,
      onClick: () => requireAuth(onEditClick),
      variant: POST_MENU_ACTION_VARIANTS.DEFAULT,
    });
    menuItems.push({
      id: POST_MENU_ACTION_IDS.DELETE,
      label: ui('deletePost'),
      icon: Trash,
      onClick: () => requireAuth(onDeleteClick),
      variant: POST_MENU_ACTION_VARIANTS.DESTRUCTIVE,
      disabled: isDeleting,
    });
  }
  return {
    menuItems,
    isLoading,
  };
}
