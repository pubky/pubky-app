import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAuthApprovalMismatchError, createCanceledError } from '@/libs/error/auth-flow-canceled';
import { NetworkErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { Logger } from '@/libs/logger/logger';
import { PasskeyCeremonyError, type PasskeyClientCapabilities } from '@/libs/passkey/passkey';
import * as shopSignIn from '@/libs/shop-embed/sign-in';
import { toast } from '@/molecules/Toaster/toast';
import { mockRingSession } from '@/test-utils/pubky';
import { switchTestTranslationsToSpanish } from '@/test-utils/test-locale';
import spanish from '../../../messages/es.json';
import { PASSKEY_APPROVAL_GRACE_MS, usePasskeyAuth } from './usePasskeyAuth';

const mockGetPasskeyAuthUrl = vi.fn();
const mockInitializeAuthenticatedSession = vi.fn();
const mockRetainUnusedSession = vi.fn();
const mockPrepare = vi.fn();
const mockGetAssertion = vi.fn();
const mockReadRefusalReport = vi.fn();
const mockIsIos = vi.fn(() => false);
const mockIsSupported = vi.fn((_capabilities?: PasskeyClientCapabilities) => true);
const mockReadCapabilities = vi.fn(async (): Promise<PasskeyClientCapabilities> => ({}));

vi.mock('@/molecules/Toaster/toast');
vi.mock('@/config/network', () => ({ getDefaultHttpRelay: () => 'https://relay.example.com/inbox' }));
vi.mock('@/config/passkey', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/passkey')>()),
  getPasskeyRpId: () => 'demo.example',
}));
vi.mock('@/libs/pwa/platform', () => ({ isIosDevice: () => mockIsIos(), isAndroidDevice: () => true }));
vi.mock('@/controllers/auth/auth', () => ({
  AuthController: {
    getPasskeyAuthUrl: (...args: unknown[]) => mockGetPasskeyAuthUrl(...args),
    initializeAuthenticatedSession: (...args: unknown[]) => mockInitializeAuthenticatedSession(...args),
    retainUnusedSession: (...args: unknown[]) => mockRetainUnusedSession(...args),
  },
}));
vi.mock('@/libs/passkey/passkey', async () => {
  const actual = await vi.importActual<typeof import('@/libs/passkey/passkey')>('@/libs/passkey/passkey');
  return {
    ...actual,
    isPasskeySignInSupported: (capabilities?: PasskeyClientCapabilities) => mockIsSupported(capabilities),
    readPasskeyClientCapabilities: () => mockReadCapabilities(),
    preparePasskeyRequest: (...args: unknown[]) => mockPrepare(...args),
    getPasskeyAssertion: (...args: unknown[]) => mockGetAssertion(...args),
  };
});
vi.mock('@/libs/passkey/report', () => ({
  readRefusalReport: (...args: unknown[]) => mockReadRefusalReport(...args),
}));

const PUBKY = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const OTHER_PUBKY = 'pxnu33x7jtpx9ar1ytsi4yxbp6a5o36gwhffs8zoxmbuptici1jy';

const startFlow = (
  session = mockRingSession(['/pub/pubky.app/:rw'], PUBKY),
  awaitApproval: Promise<unknown> = Promise.resolve(session),
  reportDecryptKey?: Uint8Array,
) => {
  const cancelAuthFlow = vi.fn();
  mockGetPasskeyAuthUrl.mockResolvedValue({
    authorizationUrl: 'pubkyauth://signin_grant?cid=demo.example',
    awaitApproval,
    cancelAuthFlow,
    ...(reportDecryptKey ? { reportDecryptKey } : {}),
  });
  return { cancelAuthFlow, session };
};

describe('usePasskeyAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsIos.mockReturnValue(false);
    mockIsSupported.mockReturnValue(true);
    mockReadCapabilities.mockResolvedValue({});
    mockPrepare.mockResolvedValue({ options: {}, envelope: new Uint8Array() });
    mockInitializeAuthenticatedSession.mockResolvedValue(undefined);
    mockRetainUnusedSession.mockResolvedValue(undefined);
    mockReadRefusalReport.mockResolvedValue(null);
  });

  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('adopts the session when the passkey names the approving pubky', async () => {
    const { session } = startFlow();
    mockGetAssertion.mockResolvedValue({ pubky: PUBKY, credentialId: 'abc' });
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));
    await waitFor(() => expect(result.current.isSupported).toBe(true));

    act(() => result.current.startPasskeyAuth());

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('session'));
    expect(mockPrepare).toHaveBeenCalledWith({
      authorizationUrl: 'pubkyauth://signin_grant?cid=demo.example',
      relay: 'https://relay.example.com/inbox',
      capabilities: {},
      signal: expect.any(AbortSignal),
    });
    expect(mockInitializeAuthenticatedSession).toHaveBeenCalledWith({ session });
    expect(result.current.isPending).toBe(false);
  });

  it('passes the client capabilities to the request so it can pick immediate mode', async () => {
    const capabilities = { immediateGet: true };
    mockReadCapabilities.mockResolvedValue(capabilities);
    startFlow();
    mockGetAssertion.mockResolvedValue({ pubky: PUBKY, credentialId: 'abc' });
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));
    await waitFor(() => expect(mockIsSupported).toHaveBeenCalledWith(capabilities));

    act(() => result.current.startPasskeyAuth());

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('session'));
    expect(mockPrepare).toHaveBeenCalledWith(expect.objectContaining({ capabilities }));
  });

  it('turns support off when the client capabilities rule the passkey out', async () => {
    mockReadCapabilities.mockResolvedValue({ passkeyPlatformAuthenticator: false });
    mockIsSupported.mockImplementation((capabilities) => capabilities?.passkeyPlatformAuthenticator !== false);
    const { result } = renderHook(() => usePasskeyAuth());

    await waitFor(() => expect(mockReadCapabilities).toHaveBeenCalled());
    await waitFor(() => expect(result.current.isSupported).toBe(false));
  });

  it('waits for pending client capabilities on an early tap so immediateGet is not missed', async () => {
    let resolveCapabilities!: (value: PasskeyClientCapabilities) => void;
    mockReadCapabilities.mockReturnValueOnce(
      new Promise<PasskeyClientCapabilities>((resolve) => {
        resolveCapabilities = resolve;
      }),
    );
    const { session } = startFlow();
    mockGetAssertion.mockResolvedValueOnce({ pubky: PUBKY, credentialId: 'abc' });
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());
    expect(mockGetPasskeyAuthUrl).not.toHaveBeenCalled();

    resolveCapabilities({ immediateGet: true });

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('session'));
    expect(mockPrepare).toHaveBeenCalledWith(expect.objectContaining({ capabilities: { immediateGet: true } }));
    expect(mockInitializeAuthenticatedSession).toHaveBeenCalledWith({ session });
  });

  it('settles as passkey-failed without starting a flow if an early tap resolves to unsupported capabilities', async () => {
    let resolveCapabilities!: (value: PasskeyClientCapabilities) => void;
    mockReadCapabilities.mockReturnValueOnce(
      new Promise<PasskeyClientCapabilities>((resolve) => {
        resolveCapabilities = resolve;
      }),
    );
    mockIsSupported.mockImplementation((capabilities) => capabilities?.['extension:prf'] !== false);
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());
    resolveCapabilities({ 'extension:prf': false });

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('passkey-failed'));
    expect(result.current.isSupported).toBe(false);
    expect(mockGetPasskeyAuthUrl).not.toHaveBeenCalled();
    expect(mockPrepare).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('aborts cleanly if unmounted while an early tap is awaiting client capabilities', async () => {
    let resolveCapabilities!: (value: PasskeyClientCapabilities) => void;
    mockReadCapabilities.mockReturnValueOnce(
      new Promise<PasskeyClientCapabilities>((resolve) => {
        resolveCapabilities = resolve;
      }),
    );
    const onAttemptSettled = vi.fn();
    const { result, unmount } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());
    unmount();
    resolveCapabilities({ immediateGet: true });
    await act(async () => {
      await Promise.resolve();
    });

    expect(mockGetPasskeyAuthUrl).not.toHaveBeenCalled();
    expect(onAttemptSettled).not.toHaveBeenCalled();
  });

  it('refuses a session approved by a different pubky, retains it, logs without personal data, and offers the deep link', async () => {
    const attackerPubky = 'attacker-pubky';
    const { cancelAuthFlow, session } = startFlow(mockRingSession(['/pub/pubky.app/:rw'], attackerPubky));
    mockGetAssertion.mockResolvedValue({ pubky: PUBKY, credentialId: 'cred-id-123' });
    const warnSpy = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('passkey-failed'));
    expect(mockInitializeAuthenticatedSession).not.toHaveBeenCalled();
    expect(mockRetainUnusedSession).toHaveBeenCalledExactlyOnceWith({ session });
    expect(cancelAuthFlow).toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledOnce();
    const logged = JSON.stringify(warnSpy.mock.calls);
    expect(logged).not.toContain(PUBKY);
    expect(logged).not.toContain(attackerPubky);
    expect(logged).not.toContain('cred-id-123');
  });

  it.each([
    ['a cancelled or empty sheet', new PasskeyCeremonyError('cancelled', 'NotAllowedError')],
    ['an assertion without a pubky', new PasskeyCeremonyError('no-user-handle', 'no userHandle')],
    ['a failed ceremony', new PasskeyCeremonyError('failed', 'SecurityError')],
  ])('reports %s as a passkey failure without a toast', async (_label, error) => {
    const { cancelAuthFlow } = startFlow();
    mockGetAssertion.mockRejectedValue(error);
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('passkey-failed'));
    expect(onAttemptSettled).toHaveBeenCalledTimes(1);
    expect(cancelAuthFlow).toHaveBeenCalled();
    expect(mockInitializeAuthenticatedSession).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('reports a missing approval after the passkey as a passkey failure', async () => {
    vi.useFakeTimers();
    const { cancelAuthFlow } = startFlow(undefined, new Promise(() => undefined));
    mockGetAssertion.mockResolvedValue({ pubky: PUBKY, credentialId: 'abc' });
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PASSKEY_APPROVAL_GRACE_MS);
    });

    expect(onAttemptSettled).toHaveBeenCalledWith('passkey-failed');
    expect(cancelAuthFlow).toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('reports an unsupported request as a passkey failure', async () => {
    const { cancelAuthFlow } = startFlow();
    mockPrepare.mockRejectedValue(new PasskeyCeremonyError('unsupported', 'unsupported'));
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('passkey-failed'));
    expect(cancelAuthFlow).toHaveBeenCalled();
    expect(mockGetAssertion).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('keeps the relay error toast when the mailbox cannot be posted', async () => {
    startFlow();
    mockPrepare.mockRejectedValue(new PasskeyCeremonyError('mailbox', 'relay down'));
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('failed'));
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'error',
        description: 'Could not reach the Pubky relay. Check your connection and try again.',
      }),
    );
  });

  it('keeps the error toast when the session cannot be set up', async () => {
    startFlow();
    mockGetAssertion.mockResolvedValue({ pubky: PUBKY, credentialId: 'abc' });
    mockInitializeAuthenticatedSession.mockRejectedValue(new Error('bootstrap failed'));
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('failed'));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' }));
  });

  it('asks for a second tap when Safari refuses the call outside the gesture', async () => {
    mockIsIos.mockReturnValue(true);
    const { session } = startFlow();
    mockGetAssertion
      .mockRejectedValueOnce(new PasskeyCeremonyError('cancelled', 'NotAllowedError'))
      .mockResolvedValueOnce({ pubky: PUBKY, credentialId: 'abc' });
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());
    await waitFor(() => expect(result.current.needsTap).toBe(true));
    expect(onAttemptSettled).not.toHaveBeenCalled();

    act(() => result.current.continuePasskeyAuth());

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('session'));
    expect(mockPrepare).toHaveBeenCalledTimes(1);
    expect(mockGetAssertion).toHaveBeenCalledTimes(2);
    expect(mockInitializeAuthenticatedSession).toHaveBeenCalledWith({ session });
    mockIsIos.mockReturnValue(false);
  });

  it('settles as passkey-failed on fast iOS cancellation during the second tap instead of looping', async () => {
    mockIsIos.mockReturnValue(true);
    const { cancelAuthFlow } = startFlow();
    mockGetAssertion
      .mockRejectedValueOnce(new PasskeyCeremonyError('cancelled', 'NotAllowedError'))
      .mockRejectedValueOnce(new PasskeyCeremonyError('cancelled', 'NotAllowedError'));
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());
    await waitFor(() => expect(result.current.needsTap).toBe(true));

    act(() => result.current.continuePasskeyAuth());

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('passkey-failed'));
    expect(result.current.needsTap).toBe(false);
    expect(result.current.isPending).toBe(false);
    expect(cancelAuthFlow).toHaveBeenCalledOnce();
    expect(toast).not.toHaveBeenCalled();
  });

  it('ignores rapid double-taps on startPasskeyAuth before re-render', async () => {
    let resolveFlow!: (value: {
      authorizationUrl: string;
      awaitApproval: Promise<unknown>;
      cancelAuthFlow: () => void;
    }) => void;
    mockGetPasskeyAuthUrl.mockReturnValue(
      new Promise((resolve) => {
        resolveFlow = resolve;
      }),
    );
    const session = mockRingSession(['/pub/pubky.app/:rw'], PUBKY);
    mockGetAssertion.mockResolvedValue({ pubky: PUBKY, credentialId: 'abc' });
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));
    await waitFor(() => expect(mockIsSupported).toHaveBeenCalledWith({}));

    act(() => {
      result.current.startPasskeyAuth();
      result.current.startPasskeyAuth();
    });

    expect(mockGetPasskeyAuthUrl).toHaveBeenCalledTimes(1);
    resolveFlow({
      authorizationUrl: 'pubkyauth://signin_grant?cid=demo.example',
      awaitApproval: Promise.resolve(session),
      cancelAuthFlow: vi.fn(),
    });
    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('session'));
    expect(mockPrepare).toHaveBeenCalledTimes(1);
  });

  it('ignores rapid double-taps on continuePasskeyAuth before re-render', async () => {
    mockIsIos.mockReturnValue(true);
    const { session } = startFlow();
    let resolveSecond!: (value: { pubky: string; credentialId: string }) => void;
    mockGetAssertion
      .mockRejectedValueOnce(new PasskeyCeremonyError('cancelled', 'NotAllowedError'))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());
    await waitFor(() => expect(result.current.needsTap).toBe(true));

    act(() => {
      result.current.continuePasskeyAuth();
      result.current.continuePasskeyAuth();
    });

    expect(mockGetAssertion).toHaveBeenCalledTimes(2);
    resolveSecond({ pubky: PUBKY, credentialId: 'abc' });
    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('session'));
    expect(mockInitializeAuthenticatedSession).toHaveBeenCalledWith({ session });
  });

  it('cancels the flow and skips prepare and credentials.get on unmount during getPasskeyAuthUrl', async () => {
    const cancelAuthFlow = vi.fn();
    let resolveFlow!: (value: {
      authorizationUrl: string;
      awaitApproval: Promise<unknown>;
      cancelAuthFlow: () => void;
    }) => void;
    mockGetPasskeyAuthUrl.mockReturnValue(
      new Promise((resolve) => {
        resolveFlow = resolve;
      }),
    );
    const onAttemptSettled = vi.fn();
    const { result, unmount } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));
    await waitFor(() => expect(mockIsSupported).toHaveBeenCalledWith({}));

    act(() => result.current.startPasskeyAuth());
    unmount();

    resolveFlow({
      authorizationUrl: 'pubkyauth://signin_grant?cid=demo.example',
      awaitApproval: new Promise(() => undefined),
      cancelAuthFlow,
    });
    await waitFor(() => expect(cancelAuthFlow).toHaveBeenCalledOnce());
    expect(mockPrepare).not.toHaveBeenCalled();
    expect(mockGetAssertion).not.toHaveBeenCalled();
    expect(onAttemptSettled).not.toHaveBeenCalled();
  });

  it('aborts preparePasskeyRequest, cancels the flow, and skips credentials.get on unmount', async () => {
    const { cancelAuthFlow } = startFlow();
    let passedSignal: AbortSignal | undefined;
    let rejectPrepare!: (error: unknown) => void;
    mockPrepare.mockImplementation(
      ({ signal }: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          passedSignal = signal;
          rejectPrepare = reject;
        }),
    );
    const errorSpy = vi.spyOn(Logger, 'error').mockImplementation(() => undefined);
    const onAttemptSettled = vi.fn();
    const { result, unmount } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());
    await waitFor(() => expect(mockPrepare).toHaveBeenCalledOnce());
    expect(passedSignal?.aborted).toBe(false);

    unmount();

    expect(passedSignal?.aborted).toBe(true);
    rejectPrepare(new PasskeyCeremonyError('mailbox', 'aborted'));
    await waitFor(() => expect(cancelAuthFlow).toHaveBeenCalledOnce());
    expect(mockGetAssertion).not.toHaveBeenCalled();
    expect(onAttemptSettled).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('logs unexpected start failures without double-logging AppError', async () => {
    const errorSpy = vi.spyOn(Logger, 'error').mockImplementation(() => undefined);
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    mockGetPasskeyAuthUrl.mockRejectedValueOnce(new Error('unexpected failure'));
    act(() => result.current.startPasskeyAuth());
    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('failed'));
    expect(errorSpy).toHaveBeenCalledOnce();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: 'error', description: 'Could not start passkey sign-in. Try again.' }),
    );

    errorSpy.mockClear();
    onAttemptSettled.mockClear();
    mockGetPasskeyAuthUrl.mockRejectedValueOnce(
      Err.network(NetworkErrorCode.CONNECTION_FAILED, 'offline', {
        service: ErrorService.Homeserver,
        operation: 'startGrantFlow',
      }),
    );
    // Err.* logs on construction; clear that before running the hook's catch path.
    errorSpy.mockClear();
    act(() => result.current.startPasskeyAuth());
    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('failed'));
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('settles quietly as superseded on AuthFlowCanceled', async () => {
    startFlow(undefined, Promise.reject(createCanceledError()));
    mockGetAssertion.mockResolvedValue({ pubky: PUBKY, credentialId: 'abc' });
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('superseded'));
    expect(toast).not.toHaveBeenCalled();
  });

  it('shows the approval mismatch toast without logging an error', async () => {
    startFlow(undefined, Promise.reject(createAuthApprovalMismatchError('identity')));
    mockGetAssertion.mockResolvedValue({ pubky: PUBKY, credentialId: 'abc' });
    const errorSpy = vi.spyOn(Logger, 'error').mockImplementation(() => undefined);
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('failed'));
    expect(errorSpy).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'error',
        description: 'Approve with the account you are signed in with.',
      }),
    );
  });

  it.each(['cancelled', 'failed'] as const)(
    'never adopts a session if a grant arrives after a %s passkey ceremony',
    async (reason) => {
      let resolveApproval!: (session: ReturnType<typeof mockRingSession>) => void;
      const awaitApproval = new Promise<ReturnType<typeof mockRingSession>>((resolve) => {
        resolveApproval = resolve;
      });
      const { cancelAuthFlow } = startFlow(undefined, awaitApproval);
      mockGetAssertion.mockRejectedValueOnce(new PasskeyCeremonyError(reason, `Passkey ${reason}`));
      const onAttemptSettled = vi.fn();
      const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

      act(() => result.current.startPasskeyAuth());

      await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('passkey-failed'));
      expect(cancelAuthFlow).toHaveBeenCalledOnce();
      expect(result.current.isPending).toBe(false);
      expect(mockInitializeAuthenticatedSession).not.toHaveBeenCalled();

      // Simulate a grant still arriving on the relay after Ring cancelled or refused.
      resolveApproval(mockRingSession(['/pub/pubky.app/:rw'], PUBKY));
      await act(async () => {
        await Promise.resolve();
      });

      expect(mockInitializeAuthenticatedSession).not.toHaveBeenCalled();
      expect(onAttemptSettled).toHaveBeenCalledTimes(1);
    },
  );

  it('passes expectedPubky during Shop reauthorization and refuses a mismatched passkey identity', async () => {
    const identity = vi.spyOn(shopSignIn, 'getShopReauthorizationIdentity').mockReturnValue({ expectedPubky: PUBKY });
    try {
      const { cancelAuthFlow } = startFlow(mockRingSession(['/pub/pubky.app/:rw'], OTHER_PUBKY));
      mockGetAssertion.mockResolvedValueOnce({ pubky: OTHER_PUBKY, credentialId: 'abc' });
      const onAttemptSettled = vi.fn();
      const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

      act(() => result.current.startPasskeyAuth());

      await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('failed'));
      expect(mockGetPasskeyAuthUrl).toHaveBeenCalledExactlyOnceWith(PUBKY);
      expect(cancelAuthFlow).toHaveBeenCalledOnce();
      expect(mockInitializeAuthenticatedSession).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: 'error',
          description: 'Approve with the account you are signed in with.',
        }),
      );
    } finally {
      identity.mockRestore();
    }
  });

  it('completes Shop reauthorization when passkey and session match expectedPubky', async () => {
    const identity = vi.spyOn(shopSignIn, 'getShopReauthorizationIdentity').mockReturnValue({ expectedPubky: PUBKY });
    try {
      const { session } = startFlow(mockRingSession(['/pub/pubky.app/:rw'], PUBKY));
      mockGetAssertion.mockResolvedValueOnce({ pubky: PUBKY, credentialId: 'abc' });
      const onAttemptSettled = vi.fn();
      const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

      act(() => result.current.startPasskeyAuth());

      await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('session'));
      expect(mockGetPasskeyAuthUrl).toHaveBeenCalledExactlyOnceWith(PUBKY);
      expect(mockInitializeAuthenticatedSession).toHaveBeenCalledWith({ session });
    } finally {
      identity.mockRestore();
    }
  });

  it('surfaces a decrypted refusal report as a UX hint and settles failed without authenticating', async () => {
    mockIsIos.mockReturnValue(true);
    const decryptKey = new Uint8Array(32).fill(7);
    const { cancelAuthFlow } = startFlow(undefined, undefined, decryptKey);
    mockGetAssertion.mockRejectedValue(new PasskeyCeremonyError('cancelled', 'NotAllowedError'));
    mockReadRefusalReport.mockResolvedValue('client_id_mismatch');
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('failed'));
    expect(mockReadRefusalReport).toHaveBeenCalledWith(
      expect.objectContaining({
        relay: 'https://relay.example.com/inbox',
        rpId: 'demo.example',
        authorizationUrl: 'pubkyauth://signin_grant?cid=demo.example',
        recipientSecret: decryptKey,
        signal: expect.any(AbortSignal),
      }),
    );
    expect(result.current.needsTap).toBe(false);
    expect(mockInitializeAuthenticatedSession).not.toHaveBeenCalled();
    expect(cancelAuthFlow).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'error',
        description: expect.stringContaining('does not match'),
      }),
    );
    expect(decryptKey.every((b) => b === 0)).toBe(true);
  });

  it('zeroes reportDecryptKey on unmount and falls back to normal gesture retry when no report is found', async () => {
    mockIsIos.mockReturnValue(true);
    const decryptKey = new Uint8Array(32).fill(9);
    startFlow(undefined, undefined, decryptKey);
    mockGetAssertion.mockRejectedValueOnce(new PasskeyCeremonyError('cancelled', 'NotAllowedError'));
    mockReadRefusalReport.mockResolvedValueOnce(null);
    const onAttemptSettled = vi.fn();
    const { result, unmount } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());

    await waitFor(() => expect(result.current.needsTap).toBe(true));
    expect(onAttemptSettled).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();

    unmount();
    expect(decryptKey.every((b) => b === 0)).toBe(true);
  });

  it('still enters needsTap on iOS when readRefusalReport takes >1,500 ms and resolves null', async () => {
    vi.useFakeTimers();
    mockIsIos.mockReturnValue(true);
    const decryptKey = new Uint8Array(32).fill(9);
    const { session } = startFlow(undefined, undefined, decryptKey);
    mockGetAssertion
      .mockRejectedValueOnce(new PasskeyCeremonyError('cancelled', 'NotAllowedError'))
      .mockResolvedValueOnce({ pubky: PUBKY, credentialId: 'abc' });
    mockReadRefusalReport.mockImplementationOnce(
      () =>
        new Promise<null>((resolve) => {
          setTimeout(() => resolve(null), 2_000);
        }),
    );
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });

    expect(mockReadRefusalReport).toHaveBeenCalledTimes(1);
    expect(result.current.needsTap).toBe(true);
    expect(result.current.isPending).toBe(true);
    expect(onAttemptSettled).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();

    act(() => result.current.continuePasskeyAuth());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(onAttemptSettled).toHaveBeenCalledWith('session');
    expect(mockInitializeAuthenticatedSession).toHaveBeenCalledWith({ session });
    expect(decryptKey.every((b) => b === 0)).toBe(true);
  });

  it('does not enter needsTap when the iOS ceremony itself cancels after >=1,500 ms', async () => {
    vi.useFakeTimers();
    mockIsIos.mockReturnValue(true);
    const decryptKey = new Uint8Array(32).fill(9);
    const { cancelAuthFlow } = startFlow(undefined, undefined, decryptKey);
    mockGetAssertion.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          setTimeout(() => reject(new PasskeyCeremonyError('cancelled', 'NotAllowedError')), 1_600);
        }),
    );
    mockReadRefusalReport.mockResolvedValueOnce(null);
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_600);
    });

    expect(result.current.needsTap).toBe(false);
    expect(onAttemptSettled).toHaveBeenCalledWith('passkey-failed');
    expect(cancelAuthFlow).toHaveBeenCalledOnce();
    expect(decryptKey.every((b) => b === 0)).toBe(true);
  });

  it('exposes isReady=false and shouldRequestHintNow()=true when state is unset on a supported device', async () => {
    const { result } = renderHook(() => usePasskeyAuth());
    await waitFor(() => expect(result.current.isSupported).toBe(true));

    expect(result.current.isReady).toBe(false);
    expect(result.current.shouldRequestHintNow()).toBe(true);
  });

  it('keeps state ready on passkey-failed (cancel or miss) until resetPasskeyReady is called explicitly', async () => {
    window.localStorage.setItem('pubky-ring-passkey-state', 'ready');
    startFlow();
    mockGetAssertion.mockRejectedValueOnce(new PasskeyCeremonyError('cancelled', 'NotAllowedError'));
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(result.current.shouldRequestHintNow()).toBe(false);

    act(() => result.current.startPasskeyAuth());

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('passkey-failed'));
    // User cancel / no-credential miss must NOT lose ready on its own.
    expect(window.localStorage.getItem('pubky-ring-passkey-state')).toBe('ready');
    expect(result.current.isReady).toBe(true);
    expect(result.current.shouldRequestHintNow()).toBe(false);

    // Explicitly resetting (e.g. pressing Open on the fallback toast) clears ready -> unset
    // synchronously so shouldRequestHintNow() flips to true immediately before React re-renders.
    let hintImmediatelyAfterReset = false;
    act(() => {
      result.current.resetPasskeyReady();
      hintImmediatelyAfterReset = result.current.shouldRequestHintNow();
    });
    expect(hintImmediatelyAfterReset).toBe(true);
    expect(window.localStorage.getItem('pubky-ring-passkey-state')).toBeNull();
    expect(result.current.isReady).toBe(false);
    expect(result.current.shouldRequestHintNow()).toBe(true);
  });

  it('keeps state ready on session success, mailbox relay failure, superseded, and iOS gesture retry', async () => {
    window.localStorage.setItem('pubky-ring-passkey-state', 'ready');
    startFlow();
    mockPrepare.mockRejectedValueOnce(new PasskeyCeremonyError('mailbox', 'relay down'));
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));
    await waitFor(() => expect(result.current.isReady).toBe(true));

    act(() => result.current.startPasskeyAuth());
    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('failed'));
    expect(window.localStorage.getItem('pubky-ring-passkey-state')).toBe('ready');
    expect(result.current.isReady).toBe(true);

    mockIsIos.mockReturnValue(true);
    mockGetAssertion
      .mockRejectedValueOnce(new PasskeyCeremonyError('cancelled', 'NotAllowedError'))
      .mockResolvedValueOnce({ pubky: PUBKY, credentialId: 'abc' });
    act(() => result.current.startPasskeyAuth());
    await waitFor(() => expect(result.current.needsTap).toBe(true));
    expect(window.localStorage.getItem('pubky-ring-passkey-state')).toBe('ready');

    act(() => result.current.continuePasskeyAuth());
    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('session'));
    expect(window.localStorage.getItem('pubky-ring-passkey-state')).toBe('ready');
    expect(result.current.isReady).toBe(true);
  });

  it.each(['browser_not_allowed', 'ios_too_old'] as const)(
    'resets ready to unset on genuine capability refusal (%s) without setting disabled',
    async (reason) => {
      window.localStorage.setItem('pubky-ring-passkey-state', 'ready');
      const decryptKey = new Uint8Array(32).fill(5);
      startFlow(undefined, undefined, decryptKey);
      mockGetAssertion.mockRejectedValueOnce(new PasskeyCeremonyError('cancelled', 'NotAllowedError'));
      mockReadRefusalReport.mockResolvedValueOnce(reason);
      const onAttemptSettled = vi.fn();
      const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));
      await waitFor(() => expect(result.current.isReady).toBe(true));

      act(() => result.current.startPasskeyAuth());
      await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('failed'));
      expect(window.localStorage.getItem('pubky-ring-passkey-state')).toBeNull();
      expect(result.current.isReady).toBe(false);
    },
  );

  it('preserves disabled state and never overwrites it via resetPasskeyReady', async () => {
    window.localStorage.setItem('pubky-ring-passkey-state', 'disabled');
    mockIsSupported.mockReturnValue(false);
    const { result } = renderHook(() => usePasskeyAuth());
    await waitFor(() => expect(mockReadCapabilities).toHaveBeenCalled());

    act(() => result.current.resetPasskeyReady());
    expect(window.localStorage.getItem('pubky-ring-passkey-state')).toBe('disabled');
    expect(result.current.isSupported).toBe(false);
    expect(result.current.isReady).toBe(false);
    expect(result.current.shouldRequestHintNow()).toBe(false);
  });

  it.each([
    ['browser_not_allowed', spanish.usePasskeyAuth.refusalBrowserNotAllowed],
    ['client_id_mismatch', spanish.usePasskeyAuth.refusalSiteMismatch],
    ['origin_mismatch', spanish.usePasskeyAuth.refusalSiteMismatch],
    ['expired', spanish.usePasskeyAuth.refusalExpired],
    ['lifetime', spanish.usePasskeyAuth.refusalExpired],
    ['replayed', spanish.usePasskeyAuth.refusalExpired],
    ['unknown_pubky', spanish.usePasskeyAuth.refusalIdentityUnavailable],
    ['expected_signer_mismatch', spanish.usePasskeyAuth.refusalIdentityUnavailable],
    ['no_pubkys', spanish.usePasskeyAuth.refusalIdentityUnavailable],
    ['secret_unavailable', spanish.usePasskeyAuth.refusalUnlockKey],
    ['approval_failed', spanish.usePasskeyAuth.refusalUnlockKey],
    ['malformed', spanish.usePasskeyAuth.refusalGeneric],
  ] as const)('localizes refusal report %s in the active locale', async (reason, expectedDescription) => {
    switchTestTranslationsToSpanish();
    const decryptKey = new Uint8Array(32).fill(7);
    startFlow(undefined, undefined, decryptKey);
    mockGetAssertion.mockRejectedValueOnce(new PasskeyCeremonyError('cancelled', 'NotAllowedError'));
    mockReadRefusalReport.mockResolvedValueOnce(reason);
    const onAttemptSettled = vi.fn();
    const { result } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('failed'));
    expect(toast).toHaveBeenCalledWith({ variant: 'error', description: expectedDescription });
  });

  it('uses the locale selected after starting passkey auth when an async error toast fires', async () => {
    let rejectPrepare!: (error: unknown) => void;
    mockPrepare.mockReturnValueOnce(
      new Promise((_, reject) => {
        rejectPrepare = reject;
      }),
    );
    startFlow();
    const onAttemptSettled = vi.fn();
    const { result, rerender } = renderHook(() => usePasskeyAuth({ onAttemptSettled }));

    act(() => result.current.startPasskeyAuth());
    await waitFor(() => expect(mockPrepare).toHaveBeenCalled());

    switchTestTranslationsToSpanish();
    rerender();

    await act(async () => {
      rejectPrepare(new PasskeyCeremonyError('mailbox', 'relay down'));
    });

    await waitFor(() => expect(onAttemptSettled).toHaveBeenCalledWith('failed'));
    expect(toast).toHaveBeenCalledWith({
      variant: 'error',
      description: spanish.usePasskeyAuth.couldNotReachRelay,
    });
  });
});
