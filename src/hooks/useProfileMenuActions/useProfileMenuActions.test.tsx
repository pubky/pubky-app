import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isAppError } from '@/libs/error/error.utils';
import { toast } from '@/molecules/Toaster/toast';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { mockSession, PUBKY_52_STAGING_FIXTURE } from '@/test-utils/pubky';
import { useProfileMenuActions } from './useProfileMenuActions';
import { PROFILE_MENU_ACTION_IDS } from './useProfileMenuActions.constants';

// Hoist mocks
const {
  mockIsAppError,
  mockUseTranslations,
  mockUseUserProfile,
  mockUseIsFollowing,
  mockUseFollowUser,
  mockUseMuteUser,
  mockUseMutedUsers,
  mockUseCopyToClipboard,
  mockUseShareUrl,
} = vi.hoisted(() => ({
  mockIsAppError: vi.fn(),
  mockUseTranslations: vi.fn(),
  mockUseUserProfile: vi.fn(),
  mockUseIsFollowing: vi.fn(),
  mockUseFollowUser: vi.fn(),
  mockUseMuteUser: vi.fn(),
  mockUseMutedUsers: vi.fn(),
  mockUseCopyToClipboard: vi.fn(),
  mockUseShareUrl: vi.fn(),
}));

// Mock Hooks
vi.mock('@/hooks/useUserProfile/useUserProfile', () => ({
  useUserProfile: mockUseUserProfile,
}));

vi.mock('@/hooks/useIsFollowing/useIsFollowing', () => ({
  useIsFollowing: mockUseIsFollowing,
}));

vi.mock('@/hooks/useFollowUser/useFollowUser', () => ({
  useFollowUser: mockUseFollowUser,
}));

vi.mock('@/hooks/useMuteUser/useMuteUser', () => ({
  useMuteUser: mockUseMuteUser,
}));

vi.mock('@/hooks/useMutedUsers/useMutedUsers', () => ({
  useMutedUsers: mockUseMutedUsers,
}));

vi.mock('@/hooks/useCopyToClipboard/useCopyToClipboard', () => ({
  useCopyToClipboard: mockUseCopyToClipboard,
}));

vi.mock('@/hooks/useShareUrl/useShareUrl', () => ({
  useShareUrl: mockUseShareUrl,
}));

const panelEnabled = vi.hoisted(() => vi.fn(() => true));
vi.mock('@/libs/pubchi/flags', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/libs/pubchi/flags')>()),
  isPubchiEnabled: () => true,
  isPubchiPanelEnabled: panelEnabled,
}));

// Mock Molecules
vi.mock('@/molecules/Toaster/toast');

vi.mock('@/libs/error/error.utils', async () => {
  const actual = await vi.importActual<typeof import('@/libs/error/error.utils')>('@/libs/error/error.utils');
  return {
    ...actual,
    isAppError: mockIsAppError,
  };
});

// Mock window.location
Object.defineProperty(window, 'location', {
  value: {
    origin: 'https://example.com',
  },
  writable: true,
});

describe('useProfileMenuActions', () => {
  const mockUserId = 'user123';

  const defaultMocks = {
    profile: { name: 'Test User' },
    isFollowing: false,
    toggleFollow: vi.fn().mockResolvedValue(undefined),
    isFollowLoading: false,
    isUserLoading: vi.fn().mockReturnValue(false),
    toggleMute: vi.fn().mockResolvedValue(true),
    isMuteLoading: false,
    isMuteUserLoading: vi.fn().mockReturnValue(false),
    isMuted: vi.fn().mockReturnValue(false),
    copyToClipboard: vi.fn().mockResolvedValue(true),
    shareUrl: vi.fn().mockResolvedValue(true),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    usePubchiStore.getState().clear();
    useAuthStore.setState({
      ...authInitialState,
      currentUserPubky: 'currentUser123',
      session: mockSession(),
      restoreStatus: 'ready',
      hasHydrated: true,
    });
    mockIsAppError.mockReturnValue(false);
    defaultMocks.isMuted.mockReturnValue(false);

    // Mock translations
    mockUseTranslations.mockImplementation((namespace: string) => {
      const translations: Record<string, Record<string, string>> = {
        'profile.actions': {
          followUser: 'Follow {username}',
          unfollowUser: 'Unfollow {username}',
          copyPubky: 'Copy user pubky',
          copyLink: 'Copy profile link',
          mute: 'Mute {username}',
          unmute: 'Unmute {username}',
        },
        toast: {
          'copy.pubkyCopied': 'Pubky copied to clipboard',
          'copy.profileLinkCopied': 'Profile link copied to clipboard',
          'copy.copyFailedDesc': 'Could not copy to clipboard',
          'follow.followed': 'Following {username}',
          'follow.unfollowed': 'Unfollowed {username}',
          'follow.failed': 'Could not update follow status',
          'mute.muted': '{username} muted',
          'mute.unmuted': '{username} unmuted',
          'mute.failed': 'Could not update mute status',
        },
        errors: {
          title: 'Error',
        },
      };
      return (key: string, params?: Record<string, string>) => {
        let value = translations[namespace]?.[key] || key;
        if (params) {
          Object.entries(params).forEach(([paramKey, paramValue]) => {
            value = value.replace(`{${paramKey}}`, paramValue);
          });
        }
        return value;
      };
    });

    mockUseUserProfile.mockReturnValue({
      profile: defaultMocks.profile,
      isLoading: false,
    });

    mockUseIsFollowing.mockReturnValue({
      isFollowing: defaultMocks.isFollowing,
      isLoading: false,
    });

    mockUseFollowUser.mockReturnValue({
      toggleFollow: defaultMocks.toggleFollow,
      isLoading: defaultMocks.isFollowLoading,
      isUserLoading: defaultMocks.isUserLoading,
    });

    mockUseMuteUser.mockReturnValue({
      toggleMute: defaultMocks.toggleMute,
      isLoading: defaultMocks.isMuteLoading,
      isUserLoading: defaultMocks.isMuteUserLoading,
    });

    mockUseMutedUsers.mockReturnValue({
      mutedUserIds: [],
      mutedUserIdSet: new Set(),
      isMuted: defaultMocks.isMuted,
      isLoading: false,
    });

    mockUseCopyToClipboard.mockReturnValue({
      copyToClipboard: defaultMocks.copyToClipboard,
    });
    mockUseShareUrl.mockReturnValue({
      shareUrl: defaultMocks.shareUrl,
    });
  });

  it('hides the contextual action when Pubchi has no service URL', () => {
    panelEnabled.mockReturnValueOnce(false);
    usePubchiStore
      .getState()
      .setPubchi(
        { bot: PUBKY_52_STAGING_FIXTURE, displayName: 'Pubchi', createdAt: 1, backupConfirmedAt: 1, verified: true },
        'currentUser123',
      );
    const { result } = renderHook(() => useProfileMenuActions(PUBKY_52_STAGING_FIXTURE));
    expect(result.current.menuItems.some((item) => item.id === PROFILE_MENU_ACTION_IDS.SUGGEST_TAGS_WITH_PUBCHI)).toBe(
      false,
    );
  });

  it('opens tag suggestions for the Social v1 profile reference', async () => {
    usePubchiStore
      .getState()
      .setPubchi(
        { bot: PUBKY_52_STAGING_FIXTURE, displayName: 'Pubchi', createdAt: 1, backupConfirmedAt: 1, verified: true },
        'currentUser123',
      );
    const { result } = renderHook(() => useProfileMenuActions(PUBKY_52_STAGING_FIXTURE));
    const suggest = result.current.menuItems.find(
      (item) => item.id === PROFILE_MENU_ACTION_IDS.SUGGEST_TAGS_WITH_PUBCHI,
    );
    await act(async () => suggest?.onClick());
    expect(usePubchiStore.getState().flyout.prefill?.target).toEqual({
      kind: 'user',
      uri: `pubky://${PUBKY_52_STAGING_FIXTURE}/pub/social/v1/profile.json`,
    });
  });

  describe.each([
    { recovery: 'reauth-required', restoreStatus: 'reauth-required', session: null },
    { recovery: 'temporary-error', restoreStatus: 'temporary-error', session: null },
    { recovery: 'temporary-error with a live session', restoreStatus: 'temporary-error', session: mockSession() },
    { recovery: 'restoring', restoreStatus: 'restoring', session: null },
  ] as const)('an already-open menu during $recovery', ({ restoreStatus, session }) => {
    it('does not announce a mute that the mutation hook canceled', async () => {
      defaultMocks.toggleMute.mockResolvedValueOnce(false);
      const { result } = renderHook(() => useProfileMenuActions(mockUserId));
      await act(async () => {
        await result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.MUTE)?.onClick();
      });
      expect(toast).not.toHaveBeenCalled();
    });

    it('keeps retained public copy and share callbacks available', async () => {
      const { result } = renderHook(() => useProfileMenuActions(mockUserId));
      const retainedActions = result.current.menuItems.filter(
        (item) => item.id === PROFILE_MENU_ACTION_IDS.COPY_PUBKY || item.id === PROFILE_MENU_ACTION_IDS.COPY_LINK,
      );
      expect(retainedActions).toHaveLength(2);

      await act(async () => {
        useAuthStore.setState({ restoreStatus, session });
        for (const action of retainedActions) await action.onClick();
      });

      expect(defaultMocks.copyToClipboard).toHaveBeenCalledWith(`pubky${mockUserId}`);
      expect(defaultMocks.shareUrl).toHaveBeenCalledWith(`https://example.com/profile/${mockUserId}`);
      expect(useAuthStore.getState().showSignInDialog).toBe(false);
    });
  });

  describe('Follow action', () => {
    it('returns follow action when not following', () => {
      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const followItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.FOLLOW);
      expect(followItem).toBeDefined();
      expect(followItem?.label).toBe('Follow Test User');
      expect(followItem?.disabled).toBe(false);
    });

    it('returns unfollow action when following', () => {
      mockUseIsFollowing.mockReturnValue({
        isFollowing: true,
        isLoading: false,
      });

      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const followItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.FOLLOW);
      expect(followItem).toBeDefined();
      expect(followItem?.label).toBe('Unfollow Test User');
    });

    it('disables follow action when loading', () => {
      mockUseFollowUser.mockReturnValue({
        toggleFollow: defaultMocks.toggleFollow,
        isLoading: true,
        isUserLoading: defaultMocks.isUserLoading,
      });

      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const followItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.FOLLOW);
      expect(followItem?.disabled).toBe(true);
    });

    it('calls toggleFollow with the user id on follow action click', async () => {
      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const followItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.FOLLOW);
      expect(followItem).toBeDefined();

      await act(async () => {
        await followItem?.onClick();
      });

      expect(defaultMocks.toggleFollow).toHaveBeenCalledWith(mockUserId, false);
    });

    it('calls toggleFollow with the user id on unfollow action click', async () => {
      mockUseIsFollowing.mockReturnValue({
        isFollowing: true,
        isLoading: false,
      });

      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const followItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.FOLLOW);
      expect(followItem).toBeDefined();

      await act(async () => {
        await followItem?.onClick();
      });

      expect(defaultMocks.toggleFollow).toHaveBeenCalledWith(mockUserId, true);
    });

    it('does not throw when the follow fails (useFollowUser handles feedback)', async () => {
      mockUseFollowUser.mockReturnValue({
        toggleFollow: vi.fn().mockResolvedValue(false),
        isLoading: false,
        isUserLoading: defaultMocks.isUserLoading,
      });

      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const followItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.FOLLOW);

      await expect(
        act(async () => {
          await followItem?.onClick();
        }),
      ).resolves.not.toThrow();
    });
  });

  describe('Mute action', () => {
    it('returns mute action when user is not muted', () => {
      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const muteItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.MUTE);
      expect(muteItem).toBeDefined();
      expect(muteItem?.label).toBe('Mute Test User');
      expect(muteItem?.disabled).toBe(false);
    });

    it('returns unmute action when user is muted', () => {
      defaultMocks.isMuted.mockReturnValue(true);

      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const muteItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.MUTE);
      expect(muteItem).toBeDefined();
      expect(muteItem?.label).toBe('Unmute Test User');
    });

    it('disables mute action when loading', () => {
      mockUseMuteUser.mockReturnValue({
        toggleMute: defaultMocks.toggleMute,
        isLoading: true,
        isUserLoading: defaultMocks.isMuteUserLoading,
      });

      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const muteItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.MUTE);
      expect(muteItem?.disabled).toBe(true);
    });

    it('calls toggleMute on mute action click', async () => {
      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const muteItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.MUTE);

      await act(async () => {
        await muteItem?.onClick();
      });

      expect(defaultMocks.toggleMute).toHaveBeenCalledWith(mockUserId, false);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        title: 'User muted',
      });
    });

    it('calls toggleMute with true when unmuting', async () => {
      defaultMocks.isMuted.mockReturnValue(true);

      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const muteItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.MUTE);

      await act(async () => {
        await muteItem?.onClick();
      });

      expect(defaultMocks.toggleMute).toHaveBeenCalledWith(mockUserId, true);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        title: 'User unmuted',
      });
    });

    it('shows error toast when mute fails', async () => {
      const error = new Error('Mute failed');
      vi.mocked(isAppError).mockReturnValue(false);
      defaultMocks.toggleMute.mockRejectedValue(error);

      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const muteItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.MUTE);

      await act(async () => {
        await muteItem?.onClick();
      });

      await waitFor(() => {
        expect(vi.mocked(toast)).toHaveBeenCalledWith({
          variant: 'error',
          description: 'Could not update mute status',
        });
      });
    });
  });

  describe('Copy actions', () => {
    it('includes copy pubky action', () => {
      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const copyPubkyItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.COPY_PUBKY);
      expect(copyPubkyItem).toBeDefined();
      expect(copyPubkyItem?.label).toBe('Copy user pubky');
    });

    it('calls copyToClipboard with pubky on copy pubky click', async () => {
      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const copyPubkyItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.COPY_PUBKY);

      await act(async () => {
        await copyPubkyItem?.onClick();
      });

      expect(defaultMocks.copyToClipboard).toHaveBeenCalledWith(`pubky${mockUserId}`);
    });

    it('includes copy profile link action', () => {
      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const copyLinkItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.COPY_LINK);
      expect(copyLinkItem).toBeDefined();
      expect(copyLinkItem?.label).toBe('Copy profile link');
    });

    it('hands the profile URL to shareUrl on copy link click', async () => {
      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const copyLinkItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.COPY_LINK);

      await act(async () => {
        await copyLinkItem?.onClick();
      });

      expect(defaultMocks.shareUrl).toHaveBeenCalledWith(`https://example.com/profile/${mockUserId}`);
    });

    it('stays silent when copying the pubky fails (useCopyToClipboard owns the feedback)', async () => {
      defaultMocks.copyToClipboard.mockResolvedValue(false);

      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const copyPubkyItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.COPY_PUBKY);

      await act(async () => {
        await copyPubkyItem?.onClick();
      });

      expect(defaultMocks.copyToClipboard).toHaveBeenCalledWith(`pubky${mockUserId}`);
      expect(vi.mocked(toast)).not.toHaveBeenCalled();
    });

    it('stays silent when the share sheet is dismissed (useShareUrl owns the feedback)', async () => {
      defaultMocks.shareUrl.mockResolvedValue(false);

      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const copyLinkItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.COPY_LINK);

      await act(async () => {
        await copyLinkItem?.onClick();
      });

      expect(defaultMocks.shareUrl).toHaveBeenCalledWith(`https://example.com/profile/${mockUserId}`);
      expect(vi.mocked(toast)).not.toHaveBeenCalled();
    });
  });

  describe('Loading state', () => {
    it('returns isLoading true when profile is loading', () => {
      mockUseUserProfile.mockReturnValue({
        profile: null,
        isLoading: true,
      });

      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      expect(result.current.isLoading).toBe(true);
    });

    it('returns isLoading true when following status is loading', () => {
      mockUseIsFollowing.mockReturnValue({
        isFollowing: false,
        isLoading: true,
      });

      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      expect(result.current.isLoading).toBe(true);
    });

    it('returns isLoading false when all data is loaded', () => {
      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      expect(result.current.isLoading).toBe(false);
    });
  });

  describe('Username fallback', () => {
    it('uses profile name when available', () => {
      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const followItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.FOLLOW);
      expect(followItem?.label).toContain('Test User');
    });

    it('falls back to user ID when profile name is not available', () => {
      mockUseUserProfile.mockReturnValue({
        profile: null,
        isLoading: false,
      });

      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const followItem = result.current.menuItems.find((item) => item.id === PROFILE_MENU_ACTION_IDS.FOLLOW);
      expect(followItem?.label).toContain(mockUserId);
    });
  });

  describe('Menu items order', () => {
    it('returns menu items in correct order', () => {
      const { result } = renderHook(() => useProfileMenuActions(mockUserId));

      const itemIds = result.current.menuItems.map((item) => item.id);
      expect(itemIds).toEqual([
        PROFILE_MENU_ACTION_IDS.FOLLOW,
        PROFILE_MENU_ACTION_IDS.COPY_PUBKY,
        PROFILE_MENU_ACTION_IDS.COPY_LINK,
        PROFILE_MENU_ACTION_IDS.MUTE,
      ]);
    });
  });
});
