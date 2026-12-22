import type { Session } from '@synonymdev/pubky';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { buildPost, buildUri } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApplication } from '@/application/auth/auth';
import { BootstrapApplication } from '@/application/bootstrap/bootstrap';
import { ModerationDecisionApplication } from '@/application/moderation-decision/moderation-decision';
import { SettingsApplication } from '@/application/settings/settings';
import { UserApplication } from '@/application/user/user';
import { APP_CAPABILITIES, getAuthClientId, LOCKS_CAPABILITIES, SOCIAL_V1_APP_CAPABILITIES } from '@/config/auth';
import { getHomeserverCapabilities } from '@/config/network';
import { AuthController } from '@/controllers/auth/auth';
import { ModerationDecisionController } from '@/controllers/moderation-decision/moderation-decision';
import { SocialMigrationController } from '@/controllers/social-migration/social-migration';
import { useModerationDecisions } from '@/hooks/useModerationDecisions/useModerationDecisions';
import type { SessionReference } from '@/libs/auth/session.types';
import type { TModerationDecision } from '@/services/moderation-decision/moderation-decision.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { useModerationDecisionStore } from '@/stores/moderationDecision/moderationDecision.store';
import { moderationDecisionInitialState } from '@/stores/moderationDecision/moderationDecision.types';
import { AUTH_PERSIST_KEY } from '@/stores/persistedKeys';
import { asOpaque } from '@/test-utils/type-assertions';

vi.mock('@/config/moderation', () => ({ getModerationDecisionsUrl: vi.fn(() => 'https://moderation.example') }));

const ALICE = fakeOwner(1);
const BOB = fakeOwner(2);

const grantReference = (grantId: string): SessionReference => ({
  kind: 'grant',
  grantId,
  sessionStoreId: grantId,
  clientId: getAuthClientId(),
  grantExpiresAt: Date.now() / 1000 + 60_000,
  tokenExpiresAt: Date.now() / 1000 + 3600,
});

const makeGrantSession = (
  pubky: string,
  grantId: string,
  capabilities = getHomeserverCapabilities().split(','),
): Session =>
  asOpaque({
    info: { publicKey: { z32: () => pubky }, capabilities },
    grant: {
      sessionInfo: vi.fn().mockResolvedValue({ ...grantReference(grantId), publicKey: { z32: () => pubky } }),
      createCustomPop: vi.fn().mockResolvedValue({ grant: 'aaa.bbb.ccc', pop: 'ddd.eee.fff' }),
    },
    signout: vi.fn().mockResolvedValue(undefined),
  });

const aliceDecision: TModerationDecision = {
  id: '481d54f9-bdbf-83f3-9ec3-39ffc2891179',
  restriction: 'content_removed',
  targetUri: buildUri(ALICE, 'post', buildPost(ALICE, { kind: 'note', content: 'alice' }).id),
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

function seedAuth(
  pubky: string,
  generation: string,
  grantId: string,
  capabilities = getHomeserverCapabilities().split(','),
) {
  const session = makeGrantSession(pubky, grantId, capabilities);
  const reference = grantReference(grantId);
  useAuthStore.setState({
    ...authInitialState,
    hasHydrated: true,
    generation,
    session,
    sessionReference: reference,
    currentUserPubky: pubky,
    hasProfile: true,
    restoreStatus: 'ready',
  });
  localStorage.setItem(
    AUTH_PERSIST_KEY,
    JSON.stringify({
      version: 3,
      state: {
        generation,
        currentUserPubky: pubky,
        sessionReference: reference,
        hasProfile: true,
        retiringSession: null,
      },
    }),
  );
  return session;
}

describe('AuthController <-> ModerationDecisionController lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { request: async (_name: string, callback: () => void) => callback() },
    });
    localStorage.clear();
    sessionStorage.clear();
    ModerationDecisionController.reset();
    vi.spyOn(SocialMigrationController, 'ensureMigrated').mockResolvedValue('passed');
    vi.spyOn(SocialMigrationController, 'hasPassedLocally').mockReturnValue(true);
    vi.spyOn(AuthApplication, 'clearPendingAuthFlow').mockImplementation(() => {});
    AuthController.cancelActiveAuthFlow();
    vi.spyOn(AuthApplication, 'assertUserHomeserverAllowed').mockResolvedValue(undefined);
    vi.spyOn(AuthApplication, 'logout').mockResolvedValue(undefined);
    vi.spyOn(AuthApplication, 'logoutLegacyCookie').mockResolvedValue(undefined);
    vi.spyOn(AuthApplication, 'revokeLegacyCookieSessions').mockResolvedValue(undefined);
    vi.spyOn(AuthApplication, 'removeSessionRecord').mockResolvedValue(undefined);
    vi.spyOn(AuthApplication, 'retainUnusedSession').mockResolvedValue(undefined);
    vi.spyOn(AuthApplication, 'cleanupEmbeddedShop').mockResolvedValue(undefined);
    vi.spyOn(AuthApplication, 'userIsSignedUp').mockResolvedValue(true);
    vi.spyOn(SettingsApplication, 'initializeSettings').mockResolvedValue(null);
    vi.spyOn(BootstrapApplication, 'initialize').mockResolvedValue({
      unread: 0,
      lastRead: 0,
      lastPolledTimestamp: undefined,
    });
    vi.spyOn(UserApplication, 'ensureModerationFollow').mockResolvedValue(undefined);
    vi.spyOn(AuthApplication, 'saveSession').mockImplementation(async (session) => {
      const info = await session.grant!.sessionInfo();
      return grantReference(info.grantId);
    });
  });

  afterEach(async () => {
    cleanup();
    AuthController.cancelActiveAuthFlow();
    AuthController.cancelModerationFollow();
    ModerationDecisionController.reset();
    await new Promise((resolve) => setTimeout(resolve, 0));
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('clears stored statements on AuthController.logout() and drops an in-flight read', async () => {
    seedAuth(ALICE, 'gen-alice-1', 'grant-alice-1');
    useModerationDecisionStore.getState().markReady(ALICE, [aliceDecision], Date.now());

    let finish: (value: { status: 'ready'; decisions: TModerationDecision[] }) => void = () => {};
    vi.spyOn(ModerationDecisionApplication, 'fetchDecisions').mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );

    // Force an in-flight refresh for ALICE
    useModerationDecisionStore.setState({ settledAt: 0 });
    const inFlight = ModerationDecisionController.fetchDecisions(ALICE);
    expect(useModerationDecisionStore.getState().status).toBe('loading');

    await AuthController.logout();
    expect(useModerationDecisionStore.getState()).toMatchObject(moderationDecisionInitialState);

    // Settling ALICE's old in-flight fetch after logout must not write anything back.
    finish({ status: 'ready', decisions: [aliceDecision] });
    await inFlight;
    expect(useModerationDecisionStore.getState()).toMatchObject(moderationDecisionInitialState);
  });

  it('clears statements on cross-tab account switch via AuthController.syncSessionFromStorage()', async () => {
    seedAuth(ALICE, 'gen-alice-1', 'grant-alice-1');
    useModerationDecisionStore.getState().markReady(ALICE, [aliceDecision], Date.now());

    // Another tab switches durable auth to BOB (without visiting /profile).
    const bobRef = grantReference('grant-bob-1');
    const bobSession = makeGrantSession(BOB, 'grant-bob-1');
    vi.spyOn(AuthApplication, 'restoreReference').mockResolvedValue(bobSession);
    localStorage.setItem(
      AUTH_PERSIST_KEY,
      JSON.stringify({
        version: 3,
        state: {
          generation: 'gen-bob-1',
          currentUserPubky: BOB,
          sessionReference: bobRef,
          hasProfile: true,
          retiringSession: null,
        },
      }),
    );

    expect(AuthApplication.readPersistedAuth()?.generation).toBe('gen-bob-1');
    expect(useAuthStore.getState().generation).toBe('gen-alice-1');

    await AuthController.syncSessionFromStorage();

    expect(useAuthStore.getState().currentUserPubky).toBe(BOB);
    expect(useModerationDecisionStore.getState()).toMatchObject(moderationDecisionInitialState);
  });

  it('clears statements and resets cooldown on AuthController session adoption (account switch and same-account re-auth)', async () => {
    seedAuth(ALICE, 'gen-alice-1', 'grant-alice-1');
    useModerationDecisionStore.getState().markReady(ALICE, [aliceDecision], Date.now());

    let resolveBob!: (session: Session) => void;
    vi.spyOn(AuthApplication, 'startGrantFlow').mockResolvedValueOnce({
      authorizationUrl: 'pubkyauth://grant',
      awaitApproval: new Promise((resolve) => {
        resolveBob = resolve;
      }),
      cancelAuthFlow: vi.fn(),
      completeAuthFlow: vi.fn(),
    });

    const flow = await AuthController.getAuthUrl();
    resolveBob(makeGrantSession(BOB, 'grant-bob-2'));
    await flow.awaitApproval;

    expect(useAuthStore.getState().currentUserPubky).toBe(BOB);
    expect(useModerationDecisionStore.getState()).toMatchObject(moderationDecisionInitialState);

    // Seed a failed cooldown for BOB and perform a same-account re-auth: cooldown must reset.
    useModerationDecisionStore.getState().markFailed(BOB, Date.now());
    let resolveBobReauth!: (session: Session) => void;
    vi.spyOn(AuthApplication, 'startGrantFlow').mockResolvedValueOnce({
      authorizationUrl: 'pubkyauth://grant',
      awaitApproval: new Promise((resolve) => {
        resolveBobReauth = resolve;
      }),
      cancelAuthFlow: vi.fn(),
      completeAuthFlow: vi.fn(),
    });

    const reauth = await AuthController.getAuthUrl();
    resolveBobReauth(makeGrantSession(BOB, 'grant-bob-3'));
    await reauth.awaitApproval;

    expect(useModerationDecisionStore.getState()).toMatchObject(moderationDecisionInitialState);
  });

  it('re-fetches and restores statements in a mounted useModerationDecisions hook after a same-account grant upgrade', async () => {
    seedAuth(ALICE, 'gen-alice-1', 'grant-alice-1', [APP_CAPABILITIES, ...SOCIAL_V1_APP_CAPABILITIES]);
    const fetchSpy = vi
      .spyOn(ModerationDecisionApplication, 'fetchDecisions')
      .mockResolvedValue({ status: 'ready', decisions: [aliceDecision] });

    const { result } = renderHook(() => useModerationDecisions());

    await waitFor(() => expect(result.current).toEqual([aliceDecision]));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(ALICE, 'gen-alice-1');

    // Approve extra permissions for the same account: pubky and hasGrantSession stay unchanged,
    // completeAuthenticatedSession clears stored statements via reset() and bumps generation.
    let resolveUpgrade!: (session: Session) => void;
    let requestedCapabilities: string[] = [];
    vi.spyOn(AuthApplication, 'startGrantFlow').mockImplementationOnce(async (request) => {
      requestedCapabilities = request.capabilities.split(',');
      return {
        authorizationUrl: 'pubkyauth://upgrade',
        awaitApproval: new Promise((resolve) => {
          resolveUpgrade = resolve;
        }),
        cancelAuthFlow: vi.fn(),
        completeAuthFlow: vi.fn(),
      };
    });

    const upgrade = await AuthController.requestCapabilities(LOCKS_CAPABILITIES);
    expect(upgrade).not.toBeNull();

    await act(async () => {
      resolveUpgrade(makeGrantSession(ALICE, 'grant-alice-2', requestedCapabilities));
      await upgrade!.awaitApproval;
    });

    const nextGeneration = useAuthStore.getState().generation;
    expect(useAuthStore.getState().currentUserPubky).toBe(ALICE);
    expect(Boolean(useAuthStore.getState().session?.grant)).toBe(true);
    expect(nextGeneration).not.toBe('gen-alice-1');

    await waitFor(() => expect(result.current).toEqual([aliceDecision]));
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy).toHaveBeenLastCalledWith(ALICE, nextGeneration);
  });
});
