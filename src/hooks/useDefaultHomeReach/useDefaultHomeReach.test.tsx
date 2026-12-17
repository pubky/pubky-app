import type { Session } from '@synonymdev/pubky';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useProfileStats } from '@/hooks/useProfileStats/useProfileStats';
import type { SessionReference, SessionRestoreStatus } from '@/libs/auth/session.types';
import type { AuthStore } from '@/stores/auth/auth.types';
import { useHomeStore } from '@/stores/home/home.store';
import { homeInitialState, REACH } from '@/stores/home/home.types';
import { mockSession } from '@/test-utils/pubky';
import { mockAuthStore } from '@/test-utils/stores';
import { useDefaultHomeReach } from './useDefaultHomeReach';

let mockCurrentUserPubky: string | null = 'viewer-pubky';
let mockAuthHasHydrated = true;
let mockSessionState: Session | null = mockSession();
let mockSessionReference: SessionReference | null = null;
let mockRestoreStatus: SessionRestoreStatus = 'ready';
let mockFollowing = 0;
let mockIsLoading = false;
let mockLocalReadPending = false;

vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: (selector: (state: AuthStore) => unknown) =>
    selector(
      mockAuthStore({
        currentUserPubky: mockCurrentUserPubky,
        hasHydrated: mockAuthHasHydrated,
        session: mockSessionState,
        sessionReference: mockSessionReference,
        restoreStatus: mockRestoreStatus,
      }),
    ),
}));

vi.mock('@/hooks/useProfileStats/useProfileStats', () => ({
  useProfileStats: vi.fn(() => ({
    stats: {
      notifications: 0,
      posts: 0,
      replies: 0,
      collections: 0,
      followers: 0,
      following: mockFollowing,
      friends: 0,
      uniqueTags: 0,
    },
    isLoading: mockIsLoading,
    isLocalReadPending: mockLocalReadPending,
  })),
}));

describe('useDefaultHomeReach', () => {
  beforeEach(() => {
    mockCurrentUserPubky = 'viewer-pubky';
    mockAuthHasHydrated = true;
    mockSessionState = mockSession();
    mockSessionReference = null;
    mockRestoreStatus = 'ready';
    mockFollowing = 0;
    mockIsLoading = false;
    mockLocalReadPending = false;
    useHomeStore.setState({ ...homeInitialState, hasHydrated: true });
    vi.mocked(useProfileStats).mockClear();
  });

  it('switches a fresh eligible user to My network', () => {
    mockFollowing = 3;

    renderHook(() => useDefaultHomeReach());

    expect(useHomeStore.getState().reach).toBe(REACH.NETWORK);
    expect(useHomeStore.getState().hasUserSetReach).toBe(false);
  });

  it('reports the reach pending while the counts are read locally, then settled once the default applies', () => {
    mockIsLoading = true;
    mockLocalReadPending = true;

    const { result, rerender } = renderHook(() => useDefaultHomeReach());
    expect(result.current).toBe(true);

    mockFollowing = 3;
    mockIsLoading = false;
    mockLocalReadPending = false;
    rerender();

    expect(useHomeStore.getState().reach).toBe(REACH.NETWORK);
    expect(result.current).toBe(false);
  });

  it('reports the reach settled on All for a user who follows fewer than three accounts', () => {
    mockFollowing = 2;

    const { result } = renderHook(() => useDefaultHomeReach());

    expect(result.current).toBe(false);
  });

  it('reports the reach settled once counts settle on nothing, as for an account with no profile or a failed read', () => {
    mockFollowing = 0;
    mockIsLoading = false;

    const { result } = renderHook(() => useDefaultHomeReach());

    expect(result.current).toBe(false);
  });

  it('reports the reach settled while counts missing locally are fetched, so Home reads All at once', () => {
    mockIsLoading = true;

    const { result } = renderHook(() => useDefaultHomeReach());

    expect(result.current).toBe(false);
    expect(useHomeStore.getState().reach).toBe(REACH.ALL);
  });

  it('applies My network when counts missing locally arrive from the fetch later', () => {
    mockIsLoading = true;

    const { result, rerender } = renderHook(() => useDefaultHomeReach());
    expect(result.current).toBe(false);

    mockFollowing = 3;
    mockIsLoading = false;
    rerender();

    expect(useHomeStore.getState().reach).toBe(REACH.NETWORK);
    expect(result.current).toBe(false);
  });

  it('reports the reach settled for a visitor', () => {
    mockCurrentUserPubky = null;
    mockIsLoading = true;
    mockLocalReadPending = true;

    const { result } = renderHook(() => useDefaultHomeReach());

    expect(result.current).toBe(false);
  });

  it('reports a chosen reach settled while counts still load', () => {
    useHomeStore.setState({ reach: REACH.ALL, hasUserSetReach: true });
    mockIsLoading = true;
    mockLocalReadPending = true;

    const { result } = renderHook(() => useDefaultHomeReach());

    expect(result.current).toBe(false);
  });

  it('stays on All when the user follows fewer than three accounts', () => {
    mockFollowing = 2;

    renderHook(() => useDefaultHomeReach());

    expect(useHomeStore.getState().reach).toBe(REACH.ALL);
  });

  it('stays on All when the count query resolves without eligible data', () => {
    mockFollowing = 0;

    renderHook(() => useDefaultHomeReach());

    expect(useHomeStore.getState().reach).toBe(REACH.ALL);
  });

  it('does not load counts or apply a default before both stores hydrate', () => {
    mockFollowing = 10;
    mockAuthHasHydrated = false;
    useHomeStore.setState({ hasHydrated: false });

    renderHook(() => useDefaultHomeReach());

    expect(useProfileStats).toHaveBeenCalledWith('viewer-pubky', { enabled: false });
    expect(useHomeStore.getState().reach).toBe(REACH.ALL);
  });

  it('does not apply the default while counts are loading', () => {
    mockFollowing = 10;
    mockIsLoading = true;

    renderHook(() => useDefaultHomeReach());

    expect(useHomeStore.getState().reach).toBe(REACH.ALL);
  });

  it('keeps a persisted reach choice', () => {
    useHomeStore.setState({ reach: REACH.FRIENDS, hasUserSetReach: true });
    mockFollowing = 10;

    renderHook(() => useDefaultHomeReach());

    expect(useHomeStore.getState().reach).toBe(REACH.FRIENDS);
    expect(useProfileStats).toHaveBeenCalledWith('viewer-pubky', { enabled: false });
  });

  it('lets a user choice win when counts resolve later', () => {
    mockIsLoading = true;
    mockFollowing = 10;
    const { rerender } = renderHook(() => useDefaultHomeReach());

    act(() => {
      useHomeStore.getState().setReach(REACH.ME);
      mockIsLoading = false;
    });
    rerender();

    expect(useHomeStore.getState().reach).toBe(REACH.ME);
    expect(useHomeStore.getState().hasUserSetReach).toBe(true);
  });

  it('does not apply the default for a signed-out user', () => {
    mockCurrentUserPubky = null;
    mockFollowing = 10;

    renderHook(() => useDefaultHomeReach());

    expect(useProfileStats).toHaveBeenCalledWith('', { enabled: false });
    expect(useHomeStore.getState().reach).toBe(REACH.ALL);
  });

  it('does not load counts for a generated pubky with no session and nothing to restore (#2955)', () => {
    // A stored pubky without an account; Nexus has no counts for it.
    mockCurrentUserPubky = 'generated-key';
    mockSessionState = null;
    mockSessionReference = null;
    mockRestoreStatus = 'idle';
    mockFollowing = 10;

    renderHook(() => useDefaultHomeReach());

    expect(useProfileStats).toHaveBeenCalledWith('', { enabled: false });
    expect(useHomeStore.getState().reach).toBe(REACH.ALL);
  });

  it.each(['restoring', 'reauth-required', 'temporary-error'] as const)(
    'still loads counts for a member during %s',
    (restoreStatus) => {
      mockSessionState = null;
      mockRestoreStatus = restoreStatus;
      mockFollowing = 3;

      renderHook(() => useDefaultHomeReach());

      expect(useProfileStats).toHaveBeenCalledWith('viewer-pubky', { enabled: true });
      expect(useHomeStore.getState().reach).toBe(REACH.NETWORK);
    },
  );
});
