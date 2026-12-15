import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnrichedPostDetails } from '@/application/moderation/moderation.types';
import { toast } from '@/molecules/Toaster/toast';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { mockSession, POST_ID_STAGING_FIXTURE, PUBKY_52_STAGING_FIXTURE } from '@/test-utils/pubky';
import { usePostMenuActions } from './usePostMenuActions';
import { POST_MENU_ACTION_IDS } from './usePostMenuActions.constants';

// Hoist mocks
const {
  mockIsAppError,
  mockParseCompositeId,
  mockUseCurrentUserProfile,
  mockUsePostDetails,
  mockUseUserProfile,
  mockUseIsFollowing,
  mockUseFollowUser,
  mockUseMuteUser,
  mockUseMutedUsers,
  mockUseCopyToClipboard,
  mockUseShareUrl,
} = vi.hoisted(() => ({
  mockIsAppError: vi.fn(),
  mockParseCompositeId: vi.fn(),
  mockUseCurrentUserProfile: vi.fn(),
  mockUsePostDetails: vi.fn(),
  mockUseUserProfile: vi.fn(),
  mockUseIsFollowing: vi.fn(),
  mockUseFollowUser: vi.fn(),
  mockUseMuteUser: vi.fn(),
  mockUseMutedUsers: vi.fn(),
  mockUseCopyToClipboard: vi.fn(),
  mockUseShareUrl: vi.fn(),
}));

// Mock dependencies
vi.mock('@/models/models.utils', () => ({
  parseCompositeId: (id: string) => mockParseCompositeId(id),
}));

// Mock Hooks
vi.mock('@/hooks/useCurrentUserProfile/useCurrentUserProfile', () => ({
  useCurrentUserProfile: mockUseCurrentUserProfile,
}));

vi.mock('@/hooks/usePostDetails/usePostDetails', () => ({
  usePostDetails: mockUsePostDetails,
}));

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

describe('usePostMenuActions', () => {
  const mockAuthorId = PUBKY_52_STAGING_FIXTURE;
  const mockPostId = `pk:${mockAuthorId}:${POST_ID_STAGING_FIXTURE}`;
  const mockCurrentUserId = 'currentUser123';

  const defaultMocks = {
    currentUserPubky: mockCurrentUserId,
    postDetails: {
      id: POST_ID_STAGING_FIXTURE,
      content: 'Test post',
      kind: 'short',
      uri: `pubky://${mockAuthorId}/pub/social/v1/posts/${POST_ID_STAGING_FIXTURE}`,
      indexed_at: Date.now(),
      attachments: null,
      is_moderated: false,
      is_blurred: false,
    } satisfies EnrichedPostDetails,
    authorProfile: { name: 'Test Author' },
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
      currentUserPubky: mockCurrentUserId,
      session: mockSession(),
      restoreStatus: 'ready',
      hasHydrated: true,
    });
    mockIsAppError.mockReturnValue(false);
    defaultMocks.isMuted.mockReturnValue(false);

    mockParseCompositeId.mockReturnValue({
      pubky: mockAuthorId,
      id: POST_ID_STAGING_FIXTURE,
    });

    mockUseCurrentUserProfile.mockReturnValue({
      currentUserPubky: defaultMocks.currentUserPubky,
    });

    mockUsePostDetails.mockReturnValue({
      postDetails: defaultMocks.postDetails,
      isLoading: false,
    });

    mockUseUserProfile.mockReturnValue({
      profile: defaultMocks.authorProfile,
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

  describe.each([
    { recovery: 'reauth-required', restoreStatus: 'reauth-required', session: null },
    { recovery: 'temporary-error', restoreStatus: 'temporary-error', session: null },
    { recovery: 'temporary-error with a live session', restoreStatus: 'temporary-error', session: mockSession() },
    { recovery: 'restoring', restoreStatus: 'restoring', session: null },
  ] as const)('an already-open menu during $recovery', ({ restoreStatus, session }) => {
    it.each([POST_MENU_ACTION_IDS.REPORT, POST_MENU_ACTION_IDS.EDIT, POST_MENU_ACTION_IDS.DELETE])(
      'blocks a retained %s callback before the account action runs',
      async (actionId) => {
        const currentUserPubky =
          actionId === POST_MENU_ACTION_IDS.EDIT || actionId === POST_MENU_ACTION_IDS.DELETE
            ? mockAuthorId
            : mockCurrentUserId;
        useAuthStore.setState({ currentUserPubky });
        mockUseCurrentUserProfile.mockReturnValue({ currentUserPubky });
        const callbacks = { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() };
        const { result } = renderHook(() => usePostMenuActions(mockPostId, callbacks));
        const retainedAction = result.current.menuItems.find((item) => item.id === actionId);
        expect(retainedAction).toBeDefined();

        await act(async () => {
          useAuthStore.setState({ restoreStatus, session });
          await retainedAction?.onClick();
        });

        expect(defaultMocks.toggleFollow).not.toHaveBeenCalled();
        expect(defaultMocks.toggleMute).not.toHaveBeenCalled();
        expect(callbacks.onReportClick).not.toHaveBeenCalled();
        expect(callbacks.onEditClick).not.toHaveBeenCalled();
        expect(callbacks.onDeleteClick).not.toHaveBeenCalled();
        expect(vi.mocked(toast)).toHaveBeenCalledTimes(restoreStatus === 'temporary-error' ? 1 : 0);
        expect(useAuthStore.getState().currentUserPubky).toBe(currentUserPubky);
        expect(useAuthStore.getState().showSignInDialog).toBe(restoreStatus === 'reauth-required');
      },
    );

    it('keeps retained public copy and share callbacks available', async () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );
      const retainedActions = result.current.menuItems.filter(
        (item) =>
          item.id === POST_MENU_ACTION_IDS.COPY_PUBKY ||
          item.id === POST_MENU_ACTION_IDS.COPY_LINK ||
          item.id === POST_MENU_ACTION_IDS.COPY_TEXT,
      );
      expect(retainedActions).toHaveLength(3);

      await act(async () => {
        useAuthStore.setState({ restoreStatus, session });
        for (const action of retainedActions) await action.onClick();
      });

      expect(defaultMocks.copyToClipboard).toHaveBeenCalledWith(`pubky${mockAuthorId}`);
      expect(defaultMocks.copyToClipboard).toHaveBeenCalledWith('Test post');
      expect(defaultMocks.shareUrl).toHaveBeenCalledWith(
        `https://example.com/post/${mockAuthorId}/${POST_ID_STAGING_FIXTURE}`,
      );
      expect(useAuthStore.getState().showSignInDialog).toBe(false);
    });
  });

  it('hides the contextual action when Pubchi has no service URL', () => {
    panelEnabled.mockReturnValueOnce(false);
    usePubchiStore.getState().setPubchi(
      {
        bot: mockAuthorId,
        displayName: 'Pubchi',
        createdAt: 1,
        backupConfirmedAt: 1,
        verified: true,
      },
      mockCurrentUserId,
    );

    const { result } = renderHook(() =>
      usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
    );
    expect(result.current.menuItems.some((item) => item.id === POST_MENU_ACTION_IDS.SUMMARIZE_WITH_PUBCHI)).toBe(false);
  });

  it('offers summarization only for a verified Pubchi', async () => {
    usePubchiStore.getState().setPubchi(
      {
        bot: mockAuthorId,
        displayName: 'Pubchi',
        createdAt: 1,
        backupConfirmedAt: 1,
        verified: true,
      },
      mockCurrentUserId,
    );

    const { result } = renderHook(() =>
      usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
    );
    const item = result.current.menuItems.find((entry) => entry.id === POST_MENU_ACTION_IDS.SUMMARIZE_WITH_PUBCHI);

    expect(item?.label).toBe('Summarize with Pubchi');
    await act(async () => item?.onClick());
    expect(usePubchiStore.getState().flyout).toEqual({
      open: true,
      prefill: {
        question: 'Summarize this thread',
        source: 'post-menu',
        ownerPubky: mockCurrentUserId,
        target: {
          kind: 'post',
          uri: `pubky://${mockAuthorId}/pub/social/v1/posts/${POST_ID_STAGING_FIXTURE}`,
        },
      },
    });
    expect(usePubchiStore.getState().conversation.turns).toEqual([]);
  });

  it('starts a fresh conversation when summarizing a second post from the menu', async () => {
    usePubchiStore.getState().setPubchi(
      {
        bot: mockAuthorId,
        displayName: 'Pubchi',
        createdAt: 1,
        backupConfirmedAt: 1,
        verified: true,
      },
      mockCurrentUserId,
    );
    usePubchiStore
      .getState()
      .addConversationTurn({ role: 'user', text: 'Summarize this thread pubky://a/posts/1' }, mockCurrentUserId);
    usePubchiStore.getState().addConversationTurn({ role: 'assistant', text: 'First summary' }, mockCurrentUserId);

    const { result } = renderHook(() =>
      usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
    );
    const item = result.current.menuItems.find((entry) => entry.id === POST_MENU_ACTION_IDS.SUMMARIZE_WITH_PUBCHI);

    await act(async () => item?.onClick());

    expect(usePubchiStore.getState().conversation.turns).toEqual([]);
    expect(usePubchiStore.getState().flyout.prefill?.source).toBe('post-menu');
    expect(usePubchiStore.getState().flyout.prefill?.target).toEqual({
      kind: 'post',
      uri: `pubky://${mockAuthorId}/pub/social/v1/posts/${POST_ID_STAGING_FIXTURE}`,
    });
  });

  it('shows summarization after bootstrap hydrates the store without mounting a Pubchi surface', async () => {
    const { result } = renderHook(() =>
      usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
    );

    await act(async () => {
      await Promise.resolve();
      usePubchiStore.getState().setPubchi(
        {
          bot: mockAuthorId,
          displayName: 'Pubchi',
          createdAt: 1,
          backupConfirmedAt: 1,
          verified: true,
        },
        mockCurrentUserId,
      );
    });

    await waitFor(() => {
      expect(result.current.menuItems.some((entry) => entry.id === POST_MENU_ACTION_IDS.SUMMARIZE_WITH_PUBCHI)).toBe(
        true,
      );
    });
  });

  it.each([
    ['signed out', null],
    ['a foreign owner', 'different-owner'],
  ])('does not offer a Pubchi prefill for %s', (_, ownerPubky) => {
    const pubchiOwner = ownerPubky ?? mockCurrentUserId;
    usePubchiStore.getState().setPubchi(
      {
        bot: mockAuthorId,
        displayName: 'Pubchi',
        createdAt: 1,
        backupConfirmedAt: 1,
        verified: true,
      },
      pubchiOwner,
    );
    if (ownerPubky === null) {
      mockUseCurrentUserProfile.mockReturnValue({ currentUserPubky: null });
    }

    const { result } = renderHook(() =>
      usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
    );
    const item = result.current.menuItems.find((entry) => entry.id === POST_MENU_ACTION_IDS.SUMMARIZE_WITH_PUBCHI);

    expect(item).toBeUndefined();
    expect(usePubchiStore.getState().flyout.prefill).toBeUndefined();
  });

  describe('Menu items for other user posts', () => {
    it('returns follow action when not following', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const followItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.FOLLOW);
      expect(followItem).toBeDefined();
      expect(followItem?.label).toBe('Follow Test Author');
      expect(followItem?.disabled).toBe(false);
    });

    it('returns unfollow action when following', () => {
      mockUseIsFollowing.mockReturnValue({
        isFollowing: true,
        isLoading: false,
      });

      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const followItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.FOLLOW);
      expect(followItem).toBeDefined();
      expect(followItem?.label).toBe('Unfollow Test Author');
    });

    it('disables follow action when loading', () => {
      mockUseFollowUser.mockReturnValue({
        toggleFollow: defaultMocks.toggleFollow,
        isLoading: true,
        isUserLoading: defaultMocks.isUserLoading,
      });

      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const followItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.FOLLOW);
      expect(followItem?.disabled).toBe(true);
    });

    it('calls toggleFollow with the author id on follow action click', async () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const followItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.FOLLOW);
      expect(followItem).toBeDefined();

      await act(async () => {
        await followItem?.onClick();
      });

      expect(defaultMocks.toggleFollow).toHaveBeenCalledWith(mockAuthorId, false);
    });

    it('calls toggleFollow with the author id on unfollow action click', async () => {
      mockUseIsFollowing.mockReturnValue({
        isFollowing: true,
        isLoading: false,
      });

      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const followItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.FOLLOW);
      expect(followItem).toBeDefined();

      await act(async () => {
        await followItem?.onClick();
      });

      expect(defaultMocks.toggleFollow).toHaveBeenCalledWith(mockAuthorId, true);
    });

    it('does not throw when the follow fails (useFollowUser handles feedback)', async () => {
      mockUseFollowUser.mockReturnValue({
        toggleFollow: vi.fn().mockResolvedValue(false),
        isLoading: false,
        isUserLoading: defaultMocks.isUserLoading,
      });

      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const followItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.FOLLOW);

      await expect(
        act(async () => {
          await followItem?.onClick();
        }),
      ).resolves.not.toThrow();
    });

    it('includes mute action', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const muteItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.MUTE);
      expect(muteItem).toBeDefined();
      expect(muteItem?.disabled).toBe(false);
      expect(muteItem?.label).toBe('Mute Test Author');
    });

    it('shows unmute when user is already muted', () => {
      defaultMocks.isMuted.mockReturnValue(true);

      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const muteItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.MUTE);
      expect(muteItem?.label).toBe('Unmute Test Author');
    });

    it('calls toggleMute on mute action click', async () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const muteItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.MUTE);

      await act(async () => {
        await muteItem?.onClick();
      });

      expect(defaultMocks.toggleMute).toHaveBeenCalledWith(mockAuthorId, false);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        title: 'User muted',
      });
    });

    it('includes report action', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const reportItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.REPORT);
      expect(reportItem).toBeDefined();
      expect(reportItem?.label).toBe('Report post');
      expect(reportItem?.disabled).toBeUndefined();
    });

    it('calls onReportClick on report action click', async () => {
      const onReportClick = vi.fn();
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick, onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );
      const reportItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.REPORT);

      await act(async () => {
        await reportItem?.onClick();
      });

      expect(onReportClick).toHaveBeenCalledOnce();
    });

    it('does not include edit action for other user posts', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const editItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.EDIT);
      expect(editItem).toBeUndefined();
    });

    it('does not include delete action for other user posts', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const deleteItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.DELETE);
      expect(deleteItem).toBeUndefined();
    });
  });

  describe('Menu items for own posts', () => {
    beforeEach(() => {
      mockUseCurrentUserProfile.mockReturnValue({
        currentUserPubky: mockAuthorId,
      });
    });

    it('does not include follow action', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const followItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.FOLLOW);
      expect(followItem).toBeUndefined();
    });

    it('does not include mute action', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const muteItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.MUTE);
      expect(muteItem).toBeUndefined();
    });

    it('does not include report action', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const reportItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.REPORT);
      expect(reportItem).toBeUndefined();
    });

    it('includes edit action', () => {
      const mockOnEditClick = vi.fn();
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, {
          onReportClick: vi.fn(),
          onEditClick: mockOnEditClick,
          onDeleteClick: vi.fn(),
        }),
      );

      const editItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.EDIT);
      expect(editItem).toBeDefined();
      expect(editItem?.label).toBe('Edit post');
      expect(editItem?.variant).toBe('default');
    });

    it('calls onEditClick on edit action click', async () => {
      const mockOnEditClick = vi.fn();
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, {
          onReportClick: vi.fn(),
          onEditClick: mockOnEditClick,
          onDeleteClick: vi.fn(),
        }),
      );

      const editItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.EDIT);

      await act(async () => {
        await editItem?.onClick();
      });

      expect(mockOnEditClick).toHaveBeenCalled();
    });

    it('includes delete action', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const deleteItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.DELETE);
      expect(deleteItem).toBeDefined();
      expect(deleteItem?.label).toBe('Delete post');
      expect(deleteItem?.variant).toBe('destructive');
      expect(deleteItem?.disabled).toBe(false);
    });

    it('disables delete action when deleting', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, {
          onReportClick: vi.fn(),
          onEditClick: vi.fn(),
          onDeleteClick: vi.fn(),
          isDeleting: true,
        }),
      );

      const deleteItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.DELETE);
      expect(deleteItem?.disabled).toBe(true);
    });

    it('calls onDeleteClick on delete action click', async () => {
      const mockOnDeleteClick = vi.fn();
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, {
          onReportClick: vi.fn(),
          onEditClick: vi.fn(),
          onDeleteClick: mockOnDeleteClick,
        }),
      );

      const deleteItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.DELETE);

      await act(async () => {
        await deleteItem?.onClick();
      });

      expect(mockOnDeleteClick).toHaveBeenCalled();
    });
  });

  describe('Copy actions', () => {
    it('includes copy pubky action', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const copyPubkyItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.COPY_PUBKY);
      expect(copyPubkyItem).toBeDefined();
      expect(copyPubkyItem?.label).toBe('Copy pubky');
    });

    it('calls copyToClipboard with pubky on copy pubky click', async () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const copyPubkyItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.COPY_PUBKY);

      await act(async () => {
        await copyPubkyItem?.onClick();
      });

      expect(defaultMocks.copyToClipboard).toHaveBeenCalledWith(`pubky${mockAuthorId}`);
    });

    it('includes copy link action', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const copyLinkItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.COPY_LINK);
      expect(copyLinkItem).toBeDefined();
      expect(copyLinkItem?.label).toBe('Copy link to post');
    });

    it('hands the post URL to shareUrl on copy link click', async () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const copyLinkItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.COPY_LINK);

      await act(async () => {
        await copyLinkItem?.onClick();
      });

      expect(defaultMocks.shareUrl).toHaveBeenCalledWith(
        `https://example.com/post/${mockAuthorId}/${POST_ID_STAGING_FIXTURE}`,
      );
    });

    it('includes copy text action for short posts', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const copyTextItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.COPY_TEXT);
      expect(copyTextItem).toBeDefined();
      expect(copyTextItem?.label).toBe('Copy text of post');
    });

    it('does not include copy text action for articles', () => {
      mockUsePostDetails.mockReturnValue({
        postDetails: {
          id: POST_ID_STAGING_FIXTURE,
          content: JSON.stringify({ title: 'Test article', body: 'Body' }),
          kind: 'long',
        },
        isLoading: false,
      });

      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const copyTextItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.COPY_TEXT);
      expect(copyTextItem).toBeUndefined();
    });

    it('includes copy text action for malformed long posts', async () => {
      mockUsePostDetails.mockReturnValue({
        postDetails: { id: POST_ID_STAGING_FIXTURE, content: 'Raw long content', kind: 'long' },
        isLoading: false,
      });

      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const copyTextItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.COPY_TEXT);
      expect(copyTextItem).toBeDefined();

      await act(async () => {
        await copyTextItem?.onClick();
      });

      expect(defaultMocks.copyToClipboard).toHaveBeenCalledWith('Raw long content');
    });

    it('does not include copy text action for collections', () => {
      mockUsePostDetails.mockReturnValue({
        postDetails: { id: 'post789', content: '{"name":"My Collection"}', kind: 'collection' },
        isLoading: false,
      });

      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const copyTextItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.COPY_TEXT);
      expect(copyTextItem).toBeUndefined();
    });

    it('calls copyToClipboard with post content on copy text click', async () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const copyTextItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.COPY_TEXT);

      await act(async () => {
        await copyTextItem?.onClick();
      });

      expect(defaultMocks.copyToClipboard).toHaveBeenCalledWith('Test post');
    });

    it('handles missing post content in copy text', async () => {
      mockUsePostDetails.mockReturnValue({
        postDetails: null,
        isLoading: false,
      });

      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const copyTextItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.COPY_TEXT);

      await act(async () => {
        await copyTextItem?.onClick();
      });

      expect(defaultMocks.copyToClipboard).toHaveBeenCalledWith('');
    });
  });

  describe('Loading state', () => {
    it('returns isLoading true when post details are loading', () => {
      mockUsePostDetails.mockReturnValue({
        postDetails: null,
        isLoading: true,
      });

      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      expect(result.current.isLoading).toBe(true);
    });

    it('returns isLoading true when author profile is loading', () => {
      mockUseUserProfile.mockReturnValue({
        profile: null,
        isLoading: true,
      });

      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      expect(result.current.isLoading).toBe(true);
    });

    it('returns isLoading true when following status is loading', () => {
      mockUseIsFollowing.mockReturnValue({
        isFollowing: false,
        isLoading: true,
      });

      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      expect(result.current.isLoading).toBe(true);
    });

    it('returns isLoading false when all data is loaded', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      expect(result.current.isLoading).toBe(false);
    });
  });

  describe('Username fallback', () => {
    it('uses author profile name when available', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const followItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.FOLLOW);
      expect(followItem?.label).toContain('Test Author');
    });

    it('falls back to author ID when profile name is not available', () => {
      mockUseUserProfile.mockReturnValue({
        profile: null,
        isLoading: false,
      });

      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const followItem = result.current.menuItems.find((item) => item.id === POST_MENU_ACTION_IDS.FOLLOW);
      expect(followItem?.label).toBe(`Follow ${mockAuthorId.slice(0, 15)}...`);
    });
  });

  describe('Menu items order', () => {
    it('returns menu items in correct order for other user posts', () => {
      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const itemIds = result.current.menuItems.map((item) => item.id);
      expect(itemIds).toEqual([
        POST_MENU_ACTION_IDS.FOLLOW,
        POST_MENU_ACTION_IDS.COPY_PUBKY,
        POST_MENU_ACTION_IDS.COPY_LINK,
        POST_MENU_ACTION_IDS.COPY_TEXT,
        POST_MENU_ACTION_IDS.MUTE,
        POST_MENU_ACTION_IDS.REPORT,
      ]);
    });

    it('returns menu items in correct order for own posts', () => {
      mockUseCurrentUserProfile.mockReturnValue({
        currentUserPubky: mockAuthorId,
      });

      const { result } = renderHook(() =>
        usePostMenuActions(mockPostId, { onReportClick: vi.fn(), onEditClick: vi.fn(), onDeleteClick: vi.fn() }),
      );

      const itemIds = result.current.menuItems.map((item) => item.id);
      expect(itemIds).toEqual([
        POST_MENU_ACTION_IDS.COPY_PUBKY,
        POST_MENU_ACTION_IDS.COPY_LINK,
        POST_MENU_ACTION_IDS.COPY_TEXT,
        POST_MENU_ACTION_IDS.EDIT,
        POST_MENU_ACTION_IDS.DELETE,
      ]);
    });
  });
});
