import type { GrantSession } from '@synonymdev/pubky';
import { buildPost, buildUri } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModerationDecisionApplication } from '@/application/moderation-decision/moderation-decision';
import type { TModerationDecision } from '@/services/moderation-decision/moderation-decision.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { useModerationDecisionStore } from '@/stores/moderationDecision/moderationDecision.store';
import { moderationDecisionInitialState } from '@/stores/moderationDecision/moderationDecision.types';
import { mockSession } from '@/test-utils/pubky';
import { asOpaque } from '@/test-utils/type-assertions';
import { MODERATION_DECISION_FRESH_MS, ModerationDecisionController } from './moderation-decision';

vi.mock('@/application/moderation-decision/moderation-decision', () => ({
  ModerationDecisionApplication: { fetchDecisions: vi.fn() },
}));

const ALICE = fakeOwner(1);
const BOB = fakeOwner(2);

const decision: TModerationDecision = {
  id: '481d54f9-bdbf-83f3-9ec3-39ffc2891179',
  restriction: 'content_removed',
  targetUri: buildUri(ALICE, 'post', buildPost(ALICE, { kind: 'note', content: 'removed' }).id),
  territorialScope: 'Everywhere pubky.app is offered',
  endsAt: null,
  decidedAt: '2026-11-06T07:25:36Z',
  basis: 'own_initiative',
  facts: 'The content was identified as personal information content.',
  automatedDetection: true,
  automatedDecision: false,
  automatedMeans: 'Detected automatically; a person decided.',
  ground: 'terms',
  groundReference: 'Pubky Terms of Service, Community Guidelines',
  explanation: 'The Community Guidelines do not allow it.',
};

const signIn = (pubky: string, generation = `gen-${pubky}`) => {
  useAuthStore.setState({
    ...authInitialState,
    currentUserPubky: pubky,
    generation,
    isLoggingOut: false,
    session: mockSession({
      info: asOpaque({ publicKey: { z32: () => pubky }, capabilities: ['/:rw'] }),
      grant: asOpaque<GrantSession>({ createCustomPop: vi.fn() }),
    }),
  });
};

describe('ModerationDecisionController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-06T08:00:00Z'));
    useAuthStore.setState(authInitialState);
    ModerationDecisionController.reset();
    signIn(ALICE, 'gen-alice-1');
  });

  afterEach(() => {
    useAuthStore.setState(authInitialState);
    ModerationDecisionController.reset();
    vi.useRealTimers();
  });

  it('stores the statements the service returns for the user and forwards pubky and generation', async () => {
    vi.mocked(ModerationDecisionApplication.fetchDecisions).mockResolvedValue({
      status: 'ready',
      decisions: [decision, null],
    });

    await ModerationDecisionController.fetchDecisions(ALICE);

    expect(ModerationDecisionApplication.fetchDecisions).toHaveBeenCalledWith(ALICE, 'gen-alice-1');
    expect(useModerationDecisionStore.getState()).toMatchObject({
      status: 'ready',
      forPubky: ALICE,
      decisions: [decision, null],
      settledAt: Date.now(),
    });
  });

  it('marks the read failed when the service is unavailable', async () => {
    vi.mocked(ModerationDecisionApplication.fetchDecisions).mockResolvedValue({ status: 'unavailable' });

    await ModerationDecisionController.fetchDecisions(ALICE);

    expect(useModerationDecisionStore.getState()).toMatchObject({ status: 'failed', forPubky: ALICE, decisions: [] });
  });

  it('does not fetch when logging out, when another user is active, when generation is stale, or when session has no grant', async () => {
    useAuthStore.setState({ isLoggingOut: true });
    await ModerationDecisionController.fetchDecisions(ALICE);
    expect(ModerationDecisionApplication.fetchDecisions).not.toHaveBeenCalled();

    signIn(ALICE, 'gen-alice-2');
    await ModerationDecisionController.fetchDecisions(ALICE, 'gen-alice-1');
    expect(ModerationDecisionApplication.fetchDecisions).not.toHaveBeenCalled();

    signIn(BOB, 'gen-bob-1');
    await ModerationDecisionController.fetchDecisions(ALICE);
    expect(ModerationDecisionApplication.fetchDecisions).not.toHaveBeenCalled();

    useAuthStore.setState({
      ...authInitialState,
      currentUserPubky: ALICE,
      generation: 'gen-cookie',
      session: mockSession({ grant: undefined }),
    });
    await ModerationDecisionController.fetchDecisions(ALICE);
    expect(ModerationDecisionApplication.fetchDecisions).not.toHaveBeenCalled();
  });

  it('does not ask again while a read is in flight', async () => {
    let finish: (value: { status: 'unavailable' }) => void = () => {};
    vi.mocked(ModerationDecisionApplication.fetchDecisions).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );

    const first = ModerationDecisionController.fetchDecisions(ALICE);
    await ModerationDecisionController.fetchDecisions(ALICE);
    finish({ status: 'unavailable' });
    await first;

    expect(ModerationDecisionApplication.fetchDecisions).toHaveBeenCalledTimes(1);
  });

  it('reuses a read for a minute, successful or not, then asks again', async () => {
    vi.mocked(ModerationDecisionApplication.fetchDecisions).mockResolvedValue({ status: 'ready', decisions: [] });

    await ModerationDecisionController.fetchDecisions(ALICE);
    vi.advanceTimersByTime(MODERATION_DECISION_FRESH_MS - 1);
    await ModerationDecisionController.fetchDecisions(ALICE);
    expect(ModerationDecisionApplication.fetchDecisions).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    await ModerationDecisionController.fetchDecisions(ALICE);
    expect(ModerationDecisionApplication.fetchDecisions).toHaveBeenCalledTimes(2);
  });

  it('clears the 60s cooldown on reset() so logout and re-login reads fresh statements immediately', async () => {
    vi.mocked(ModerationDecisionApplication.fetchDecisions)
      .mockResolvedValueOnce({ status: 'unavailable' })
      .mockResolvedValueOnce({ status: 'ready', decisions: [decision] });

    await ModerationDecisionController.fetchDecisions(ALICE);
    expect(useModerationDecisionStore.getState().status).toBe('failed');

    ModerationDecisionController.reset();
    signIn(ALICE, 'gen-alice-2');
    await ModerationDecisionController.fetchDecisions(ALICE);

    expect(ModerationDecisionApplication.fetchDecisions).toHaveBeenCalledTimes(2);
    expect(useModerationDecisionStore.getState()).toMatchObject({
      status: 'ready',
      forPubky: ALICE,
      decisions: [decision],
    });
  });

  it('keeps the earlier statements when a refresh fails', async () => {
    vi.mocked(ModerationDecisionApplication.fetchDecisions).mockResolvedValueOnce({
      status: 'ready',
      decisions: [decision],
    });
    await ModerationDecisionController.fetchDecisions(ALICE);
    vi.advanceTimersByTime(MODERATION_DECISION_FRESH_MS);

    vi.mocked(ModerationDecisionApplication.fetchDecisions).mockResolvedValueOnce({ status: 'unavailable' });
    await ModerationDecisionController.fetchDecisions(ALICE);

    expect(useModerationDecisionStore.getState()).toMatchObject({ status: 'failed', decisions: [decision] });
  });

  it('reads for a different user straight away', async () => {
    vi.mocked(ModerationDecisionApplication.fetchDecisions).mockResolvedValue({ status: 'ready', decisions: [] });

    await ModerationDecisionController.fetchDecisions(ALICE);
    signIn(BOB, 'gen-bob-1');
    await ModerationDecisionController.fetchDecisions(BOB);

    expect(ModerationDecisionApplication.fetchDecisions).toHaveBeenCalledTimes(2);
    expect(useModerationDecisionStore.getState().forPubky).toBe(BOB);
  });

  it('drops an in-flight read when reset() runs (e.g. sign-out)', async () => {
    let finish: (value: { status: 'ready'; decisions: TModerationDecision[] }) => void = () => {};
    vi.mocked(ModerationDecisionApplication.fetchDecisions).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );

    const pending = ModerationDecisionController.fetchDecisions(ALICE);
    ModerationDecisionController.reset();
    useAuthStore.setState(authInitialState);
    finish({ status: 'ready', decisions: [decision] });
    await pending;

    expect(useModerationDecisionStore.getState()).toMatchObject(moderationDecisionInitialState);
  });

  it('drops an in-flight read when logout begins or auth generation changes before settlement', async () => {
    let finishLogout: (value: { status: 'ready'; decisions: TModerationDecision[] }) => void = () => {};
    vi.mocked(ModerationDecisionApplication.fetchDecisions).mockReturnValueOnce(
      new Promise((resolve) => {
        finishLogout = resolve;
      }),
    );

    const pendingLogout = ModerationDecisionController.fetchDecisions(ALICE);
    useAuthStore.setState({ isLoggingOut: true });
    finishLogout({ status: 'ready', decisions: [decision] });
    await pendingLogout;
    expect(useModerationDecisionStore.getState().decisions).toEqual([]);

    ModerationDecisionController.reset();
    signIn(ALICE, 'gen-alice-1');

    let finishStaleGen: (value: { status: 'ready'; decisions: TModerationDecision[] }) => void = () => {};
    vi.mocked(ModerationDecisionApplication.fetchDecisions).mockReturnValueOnce(
      new Promise((resolve) => {
        finishStaleGen = resolve;
      }),
    );

    const pendingGen = ModerationDecisionController.fetchDecisions(ALICE);
    signIn(ALICE, 'gen-alice-2');
    finishStaleGen({ status: 'ready', decisions: [decision] });
    await pendingGen;
    expect(useModerationDecisionStore.getState().decisions).toEqual([]);
  });

  it('drops a read that settles after another user took over', async () => {
    let finish: (value: { status: 'ready'; decisions: TModerationDecision[] }) => void = () => {};
    vi.mocked(ModerationDecisionApplication.fetchDecisions)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      )
      .mockResolvedValueOnce({ status: 'ready', decisions: [] });

    const alice = ModerationDecisionController.fetchDecisions(ALICE);
    signIn(BOB, 'gen-bob-1');
    await ModerationDecisionController.fetchDecisions(BOB);
    finish({ status: 'ready', decisions: [decision] });
    await alice;

    expect(useModerationDecisionStore.getState()).toMatchObject({ forPubky: BOB, status: 'ready', decisions: [] });
  });

  it('lets only the latest read commit, so an older one settling late cannot overwrite it', async () => {
    let finishFirst: (value: { status: 'ready'; decisions: TModerationDecision[] }) => void = () => {};
    vi.mocked(ModerationDecisionApplication.fetchDecisions)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finishFirst = resolve;
        }),
      )
      .mockResolvedValueOnce({ status: 'ready', decisions: [] })
      .mockResolvedValueOnce({ status: 'ready', decisions: [null] });

    const first = ModerationDecisionController.fetchDecisions(ALICE);
    signIn(BOB, 'gen-bob-1');
    await ModerationDecisionController.fetchDecisions(BOB);
    signIn(ALICE, 'gen-alice-2');
    await ModerationDecisionController.fetchDecisions(ALICE);
    expect(useModerationDecisionStore.getState().decisions).toEqual([null]);

    finishFirst({ status: 'ready', decisions: [decision] });
    await first;

    expect(useModerationDecisionStore.getState()).toMatchObject({ forPubky: ALICE, decisions: [null] });
  });
});
