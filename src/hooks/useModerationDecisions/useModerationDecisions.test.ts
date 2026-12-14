import type { GrantSession } from '@synonymdev/pubky';
import { act, cleanup, renderHook } from '@testing-library/react';
import { fakeOwner } from 'pubky-social-specs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getModerationDecisionsUrl } from '@/config/moderation';
import { ModerationDecisionController } from '@/controllers/moderation-decision/moderation-decision';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { useModerationDecisionStore } from '@/stores/moderationDecision/moderationDecision.store';
import { moderationDecisionInitialState } from '@/stores/moderationDecision/moderationDecision.types';
import { mockSession } from '@/test-utils/pubky';
import { asOpaque } from '@/test-utils/type-assertions';
import { useModerationDecisions } from './useModerationDecisions';

vi.mock('@/config/moderation', () => ({ getModerationDecisionsUrl: vi.fn() }));
vi.mock('@/controllers/moderation-decision/moderation-decision', () => ({
  ModerationDecisionController: { fetchDecisions: vi.fn() },
}));

const ALICE = fakeOwner(1);
const BOB = fakeOwner(2);

const signIn = (pubky: string) =>
  act(() =>
    useAuthStore.setState({
      currentUserPubky: pubky,
      isLoggingOut: false,
      session: mockSession({
        info: asOpaque({ publicKey: { z32: () => pubky }, capabilities: ['/:rw'] }),
        grant: asOpaque<GrantSession>({ createCustomPop: vi.fn() }),
      }),
    }),
  );

describe('useModerationDecisions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getModerationDecisionsUrl).mockReturnValue('https://moderation.example');
    vi.mocked(ModerationDecisionController.fetchDecisions).mockResolvedValue();
    act(() => useAuthStore.setState(authInitialState));
    act(() => useModerationDecisionStore.setState(moderationDecisionInitialState));
  });

  afterEach(() => {
    cleanup();
    act(() => useAuthStore.setState(authInitialState));
  });

  it('asks for the signed-in user’s statements when a grant session is active', () => {
    signIn(ALICE);

    renderHook(() => useModerationDecisions());

    expect(ModerationDecisionController.fetchDecisions).toHaveBeenCalledWith(ALICE);
  });

  it('asks nothing when no moderation service is configured', () => {
    vi.mocked(getModerationDecisionsUrl).mockReturnValue(undefined);
    signIn(ALICE);

    const { result } = renderHook(() => useModerationDecisions());

    expect(ModerationDecisionController.fetchDecisions).not.toHaveBeenCalled();
    expect(result.current).toEqual([]);
  });

  it('asks nothing without a session', () => {
    act(() => useAuthStore.setState({ currentUserPubky: ALICE, session: null }));

    renderHook(() => useModerationDecisions());

    expect(ModerationDecisionController.fetchDecisions).not.toHaveBeenCalled();
  });

  it('asks nothing for a cookie session without a grant, then fetches immediately once upgraded to a grant session', () => {
    act(() =>
      useAuthStore.setState({
        currentUserPubky: ALICE,
        isLoggingOut: false,
        session: mockSession({ grant: undefined }),
      }),
    );

    const { result } = renderHook(() => useModerationDecisions());
    expect(ModerationDecisionController.fetchDecisions).not.toHaveBeenCalled();
    expect(result.current).toEqual([]);

    signIn(ALICE);
    expect(ModerationDecisionController.fetchDecisions).toHaveBeenCalledWith(ALICE);
  });

  it('asks nothing and hides statements immediately while logging out', () => {
    signIn(ALICE);
    act(() => useModerationDecisionStore.getState().markReady(ALICE, [null], 1000));
    const { result } = renderHook(() => useModerationDecisions());
    expect(result.current).toEqual([null]);

    vi.mocked(ModerationDecisionController.fetchDecisions).mockClear();
    act(() => useAuthStore.setState({ isLoggingOut: true }));

    expect(result.current).toEqual([]);
    expect(ModerationDecisionController.fetchDecisions).not.toHaveBeenCalled();
  });

  it('returns the statements read for this user and none read for another', () => {
    signIn(ALICE);
    act(() => useModerationDecisionStore.getState().markReady(ALICE, [null], 1000));
    const { result } = renderHook(() => useModerationDecisions());
    expect(result.current).toEqual([null]);

    signIn(BOB);

    expect(result.current).toEqual([]);
    expect(ModerationDecisionController.fetchDecisions).toHaveBeenLastCalledWith(BOB);
  });

  it('returns nothing after sign-out', () => {
    signIn(ALICE);
    act(() => useModerationDecisionStore.getState().markReady(ALICE, [null], 1000));
    const { result } = renderHook(() => useModerationDecisions());

    act(() => useAuthStore.setState({ currentUserPubky: null, session: null }));

    expect(result.current).toEqual([]);
  });
});
