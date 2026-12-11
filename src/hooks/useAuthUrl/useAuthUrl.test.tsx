import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthController } from '@/controllers/auth/auth';
import type { SessionView } from '@/libs/auth/session.types';
import { createAuthApprovalMismatchError } from '@/libs/error/auth-flow-canceled';
import { AuthErrorCode, NetworkErrorCode, TimeoutErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import * as passkeyHint from '@/libs/passkey/hint';
import * as shopSignIn from '@/libs/shop-embed/sign-in';
import { copyToClipboard } from '@/libs/utils/utils';
import { toast } from '@/molecules/Toaster/toast';
import type { TGenerateAuthUrlResult } from '@/services/homeserver/homeserver.types';
import { switchTestTranslationsToSpanish } from '@/test-utils/test-locale';
import spanish from '../../../messages/es.json';
import { useAuthUrl } from './useAuthUrl';

vi.mock('@/controllers/auth/auth', () => ({
  AuthController: {
    getAuthUrl: vi.fn(),
    getSignupAuthUrl: vi.fn(),
    getUpgradeAuthUrl: vi.fn(),
    requestCapabilities: vi.fn(),
  },
}));
vi.mock('@/molecules/Toaster/toast');
vi.mock('@/libs/utils/utils', async (original) => ({
  ...(await original<typeof import('@/libs/utils/utils')>()),
  copyToClipboard: vi.fn(),
}));
function flow(url = 'pubkyauth://grant', relay?: string, flowId?: string) {
  let resolve!: (session: SessionView) => void;
  let reject!: (error: unknown) => void;
  const value: TGenerateAuthUrlResult = {
    authorizationUrl: url,
    awaitApproval: new Promise<SessionView>((ok, fail) => {
      resolve = ok;
      reject = fail;
    }),
    cancelAuthFlow: vi.fn(),
    ...(relay ? { relay } : {}),
    ...(flowId ? { flowId } : {}),
  };
  return { value, resolve, reject };
}
beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe('useAuthUrl', () => {
  it('resumes on mount and explicitly starts fresh when the user regenerates', async () => {
    vi.mocked(AuthController.getAuthUrl).mockResolvedValue(flow().value);
    const { result } = renderHook(() => useAuthUrl());
    await waitFor(() => expect(result.current.url).toBe('pubkyauth://grant'));
    expect(AuthController.getAuthUrl).toHaveBeenLastCalledWith(false, undefined);
    await act(() => result.current.fetchUrl());
    expect(AuthController.getAuthUrl).toHaveBeenLastCalledWith(true, undefined);
    expect(result.current.isLoading).toBe(false);
  });
  it('does not fetch when disabled', () => {
    const { result } = renderHook(() => useAuthUrl({ autoFetch: false }));
    expect(result.current.isLoading).toBe(false);
    expect(AuthController.getAuthUrl).not.toHaveBeenCalled();
  });
  it('uses the proper signup flow with the invite code', async () => {
    vi.mocked(AuthController.getSignupAuthUrl).mockResolvedValue(flow().value);
    renderHook(() => useAuthUrl({ type: 'signup', inviteCode: 'invite' }));
    await waitFor(() => expect(AuthController.getSignupAuthUrl).toHaveBeenCalledWith('invite', false));
  });
  it('uses the grant upgrade entry point for the Locks approval screen', async () => {
    vi.mocked(AuthController.getUpgradeAuthUrl).mockResolvedValue(flow().value);
    const { result } = renderHook(() => useAuthUrl({ type: 'upgrade' }));
    await waitFor(() => expect(result.current.url).toBe('pubkyauth://grant'));
    expect(AuthController.getUpgradeAuthUrl).toHaveBeenLastCalledWith(false);
    await act(() => result.current.fetchUrl());
    expect(AuthController.getUpgradeAuthUrl).toHaveBeenLastCalledWith(true);
    expect(AuthController.getAuthUrl).not.toHaveBeenCalled();
  });
  it('uses explicit feature scopes for the shared upgrade panel', async () => {
    const requiredCapabilities = ['/pub/paykit/:rw', '/priv/pubky.app/:rw'];
    vi.mocked(AuthController.requestCapabilities).mockResolvedValue(flow().value);
    const { result } = renderHook(() => useAuthUrl({ type: 'upgrade', requiredCapabilities }));
    await waitFor(() => expect(result.current.url).toBe('pubkyauth://grant'));
    expect(AuthController.requestCapabilities).toHaveBeenCalledWith(requiredCapabilities, false);
    await act(() => result.current.fetchUrl());
    expect(AuthController.requestCapabilities).toHaveBeenLastCalledWith(requiredCapabilities, true);
    expect(AuthController.getUpgradeAuthUrl).not.toHaveBeenCalled();
  });
  it('finishes loading if another tab already supplied the required permissions', async () => {
    vi.mocked(AuthController.getUpgradeAuthUrl).mockResolvedValue(null);
    const { result } = renderHook(() => useAuthUrl({ type: 'upgrade' }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(toast).not.toHaveBeenCalled();
  });
  it('keeps controller approval alive and reports a current failure after mobile UI unmount', async () => {
    const pending = flow();
    vi.mocked(AuthController.getAuthUrl).mockResolvedValue(pending.value);
    const { unmount, result } = renderHook(() => useAuthUrl());
    await waitFor(() => expect(result.current.url).not.toBe(''));
    unmount();
    pending.reject(new Error('offline'));
    await act(async () => {});
    expect(pending.value.cancelAuthFlow).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledOnce();
  });
  it('shows a pending QR approval failure in the language selected after generating the link', async () => {
    const pending = flow();
    vi.mocked(AuthController.getAuthUrl).mockResolvedValue(pending.value);
    const { result, rerender } = renderHook(() => useAuthUrl());
    await waitFor(() => expect(result.current.url).toBe(pending.value.authorizationUrl));
    switchTestTranslationsToSpanish();
    rerender();
    await act(async () => pending.reject(new Error('offline')));
    expect(toast).toHaveBeenCalledWith({
      variant: 'error',
      description: spanish.useAuthUrl.authorizationFailedTryAgain,
    });
    expect(AuthController.getAuthUrl).toHaveBeenCalledTimes(1);
  });

  it('discards stale UI errors after generating a replacement link', async () => {
    const old = flow('old');
    const fresh = flow('new');
    vi.mocked(AuthController.getAuthUrl).mockResolvedValueOnce(old.value).mockResolvedValueOnce(fresh.value);
    const { result } = renderHook(() => useAuthUrl());
    await waitFor(() => expect(result.current.url).toBe('old'));
    await act(() => result.current.fetchUrl());
    await act(async () => old.reject(Object.assign(new Error('canceled'), { name: 'AuthFlowCanceled' })));
    expect(result.current.url).toBe('new');
    expect(toast).not.toHaveBeenCalled();
  });
  it('shows a retry after a failed request', async () => {
    vi.mocked(AuthController.getAuthUrl).mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useAuthUrl());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.isExpired).toBe(true);
  });
  it('invalidates the current canceled link without showing an error toast', async () => {
    const pending = flow();
    vi.mocked(AuthController.getAuthUrl).mockResolvedValue(pending.value);
    const { result } = renderHook(() => useAuthUrl());
    await waitFor(() => expect(result.current.url).not.toBe(''));
    await act(async () => pending.reject(Object.assign(new Error('canceled'), { name: 'AuthFlowCanceled' })));
    expect(toast).not.toHaveBeenCalled();
    expect(result.current.url).toBe('');
    expect(result.current.isExpired).toBe(true);
  });
  it('explains how to correct the device clock and lets the user request a fresh link', async () => {
    const pending = flow();
    vi.mocked(AuthController.getAuthUrl)
      .mockResolvedValueOnce(pending.value)
      .mockResolvedValueOnce(flow('fresh').value);
    const { result } = renderHook(() => useAuthUrl());
    await waitFor(() => expect(result.current.url).not.toBe(''));
    await act(async () =>
      pending.reject(
        Err.auth(AuthErrorCode.DEVICE_CLOCK_SKEW, 'Proof timestamp rejected', {
          service: ErrorService.Homeserver,
          operation: 'awaitApproval',
        }),
      ),
    );
    expect(toast).toHaveBeenCalledWith({
      variant: 'error',
      description: 'Turn on automatic date and time on this device, then try again.',
    });
    expect(result.current.isExpired).toBe(true);
    await act(() => result.current.fetchUrl());
    expect(result.current.url).toBe('fresh');
  });
  it('surfaces an environment rejection from controller adoption', async () => {
    const pending = flow();
    vi.mocked(AuthController.getAuthUrl).mockResolvedValue(pending.value);
    const { result } = renderHook(() => useAuthUrl());
    await waitFor(() => expect(result.current.url).not.toBe(''));
    await act(async () =>
      pending.reject(
        Err.auth(AuthErrorCode.WRONG_ENVIRONMENT_HOMESERVER, 'Wrong environment', {
          service: ErrorService.Homeserver,
          operation: 'test',
        }),
      ),
    );
    expect(result.current.isExpired).toBe(true);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringContaining('different homeserver') }),
    );
  });
  it.each([
    ['capabilities', 'Authorization failed. Approve every requested permission and try again.'],
    ['identity', 'Authorization failed. Approve with the key you are signed in with.'],
  ] as const)('names the cause of a %s refusal', async (reason, description) => {
    const pending = flow();
    vi.mocked(AuthController.getAuthUrl).mockResolvedValue(pending.value);
    const { result } = renderHook(() => useAuthUrl());
    await waitFor(() => expect(result.current.url).not.toBe(''));
    await act(async () => pending.reject(createAuthApprovalMismatchError(reason)));
    expect(result.current.isExpired).toBe(true);
    expect(toast).toHaveBeenCalledWith({ variant: 'error', description });
  });
  it('names a missing permission over the signed-in key during an upgrade', async () => {
    const pending = flow();
    vi.mocked(AuthController.getUpgradeAuthUrl).mockResolvedValue(pending.value);
    const { result } = renderHook(() => useAuthUrl({ type: 'upgrade' }));
    await waitFor(() => expect(result.current.url).not.toBe(''));
    await act(async () => pending.reject(createAuthApprovalMismatchError('capabilities')));
    expect(toast).toHaveBeenCalledWith({
      variant: 'error',
      description: 'Authorization failed. Approve every requested permission and try again.',
    });
  });
  it('copies only a current nonempty link', async () => {
    vi.mocked(AuthController.getAuthUrl).mockResolvedValue(flow().value);
    const { result } = renderHook(() => useAuthUrl({ autoFetch: false }));
    await result.current.copyAuthUrl();
    expect(copyToClipboard).not.toHaveBeenCalled();
    await act(() => result.current.fetchUrl());
    await result.current.copyAuthUrl();
    expect(copyToClipboard).toHaveBeenCalledWith({ text: 'pubkyauth://grant' });
  });
  it('resolves fetchUrl with true on success and false on failure, cancellation, or unmount', async () => {
    vi.mocked(AuthController.getAuthUrl).mockResolvedValueOnce(flow().value);
    const { result, unmount } = renderHook(() => useAuthUrl({ autoFetch: false }));
    let ready = false;
    await act(async () => {
      ready = await result.current.fetchUrl();
    });
    expect(ready).toBe(true);

    vi.mocked(AuthController.getAuthUrl).mockRejectedValueOnce(new Error('offline'));
    await act(async () => {
      ready = await result.current.fetchUrl();
    });
    expect(ready).toBe(false);

    let resolvePending!: (value: TGenerateAuthUrlResult) => void;
    vi.mocked(AuthController.getAuthUrl).mockReturnValueOnce(
      new Promise<TGenerateAuthUrlResult>((resolve) => {
        resolvePending = resolve;
      }),
    );
    let pendingPromise!: Promise<boolean>;
    act(() => {
      pendingPromise = result.current.fetchUrl();
    });
    unmount();
    resolvePending(flow().value);
    await expect(pendingPromise).resolves.toBe(false);
  });
});

it.each(['signin', 'upgrade'] as const)('expires an idle %s QR without a misleading error toast', async (type) => {
  const pending = flow();
  vi.mocked(AuthController.getAuthUrl).mockResolvedValue(pending.value);
  vi.mocked(AuthController.getUpgradeAuthUrl).mockResolvedValue(pending.value);
  const { result } = renderHook(() => useAuthUrl({ type }));
  await waitFor(() => expect(result.current.url).not.toBe(''));
  await act(async () =>
    pending.reject(
      Err.timeout(TimeoutErrorCode.REQUEST_TIMEOUT, 'Expired', {
        service: ErrorService.Homeserver,
        operation: 'awaitApproval',
      }),
    ),
  );
  expect(result.current.isExpired).toBe(true);
  expect(toast).not.toHaveBeenCalled();
});

it('reports post-approval bootstrap failure once even after subscribers unmount', async () => {
  const pending = flow();
  vi.mocked(AuthController.getAuthUrl).mockResolvedValue(pending.value);
  const first = renderHook(() => useAuthUrl());
  const second = renderHook(() => useAuthUrl());
  await waitFor(() => expect(second.result.current.url).not.toBe(''));
  first.unmount();
  second.unmount();
  await act(async () =>
    pending.reject(
      Err.timeout(TimeoutErrorCode.REQUEST_TIMEOUT, 'Profile timed out', {
        service: ErrorService.Homeserver,
        operation: 'bootstrapProfile',
      }),
    ),
  );
  expect(toast).toHaveBeenCalledOnce();
});

it.each([false, true])(
  'only reports approval authentication failure while its screen is attached (detached: %s)',
  async (detached) => {
    const pending = flow();
    vi.mocked(AuthController.getAuthUrl).mockResolvedValue(pending.value);
    const { result, unmount } = renderHook(() => useAuthUrl());
    await waitFor(() => expect(result.current.url).not.toBe(''));
    if (detached) unmount();
    const error = Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Proof rejected', {
      service: ErrorService.Homeserver,
      operation: 'awaitApproval',
    });
    await act(async () => pending.reject(error));
    expect(toast).toHaveBeenCalledTimes(detached ? 0 : 1);
  },
);

it('does not toast a relay polling failure after leaving the QR screen', async () => {
  const pending = flow();
  vi.mocked(AuthController.getAuthUrl).mockResolvedValue(pending.value);
  const { result, unmount } = renderHook(() => useAuthUrl());
  await waitFor(() => expect(result.current.url).not.toBe(''));
  unmount();
  await act(async () =>
    pending.reject(
      Err.network(NetworkErrorCode.CONNECTION_FAILED, 'Relay offline', {
        service: ErrorService.Homeserver,
        operation: 'awaitApproval',
      }),
    ),
  );
  expect(toast).not.toHaveBeenCalled();
});

it('binds Ring and Bitkit approval to the existing identity during Shop reauthorization', async () => {
  const identity = vi.spyOn(shopSignIn, 'getShopReauthorizationIdentity').mockReturnValue({ expectedPubky: 'alice' });
  try {
    vi.mocked(AuthController.getAuthUrl).mockResolvedValue(flow().value);
    const { result } = renderHook(() => useAuthUrl());
    await waitFor(() => expect(result.current.url).not.toBe(''));
    expect(AuthController.getAuthUrl).toHaveBeenLastCalledWith(false, 'alice');
    await act(() => result.current.fetchUrl());
    expect(AuthController.getAuthUrl).toHaveBeenLastCalledWith(true, 'alice');
  } finally {
    identity.mockRestore();
  }
});

it('asks for the signed-in key when Shop reauthorization is approved with another one', async () => {
  const identity = vi.spyOn(shopSignIn, 'getShopReauthorizationIdentity').mockReturnValue({ expectedPubky: 'alice' });
  try {
    const pending = flow();
    vi.mocked(AuthController.getAuthUrl).mockResolvedValue(pending.value);
    const { result } = renderHook(() => useAuthUrl());
    await waitFor(() => expect(result.current.url).not.toBe(''));
    await act(async () => pending.reject(createAuthApprovalMismatchError('identity')));
    expect(result.current.isExpired).toBe(true);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Authorization failed. Approve with the key you are signed in with.' }),
    );
  } finally {
    identity.mockRestore();
  }
});

describe('passkey-ready hint probe after sign-in', () => {
  it('does not probe after sign-in approval when pkh=1 was never launched for the attempt', async () => {
    const relay = 'https://httprelay.staging.pubky.app/inbox';
    const url = 'pubkyauth://signin_grant?relay=https%3A%2F%2Fhttprelay.staging.pubky.app%2Finbox&secret=abc';
    const pending = flow(url, relay, 'flow-no-pkh');
    const probeSpy = vi.spyOn(passkeyHint, 'probePasskeyReadyHint').mockResolvedValue(null);
    try {
      vi.mocked(AuthController.getAuthUrl).mockResolvedValue(pending.value);
      const { result } = renderHook(() => useAuthUrl());
      await waitFor(() => expect(result.current.url).toBe(url));

      pending.resolve({} as SessionView);
      await pending.value.awaitApproval;
      await Promise.resolve();
      expect(probeSpy).not.toHaveBeenCalled();
    } finally {
      probeSpy.mockRestore();
    }
  });

  it('fires detached after sign-in completes when pkh=1 was launched without delaying approval or breaking on unmount', async () => {
    const relay = 'https://httprelay.staging.pubky.app/inbox';
    const url = 'pubkyauth://signin_grant?relay=https%3A%2F%2Fhttprelay.staging.pubky.app%2Finbox&secret=abc';
    const pending = flow(url, relay, 'flow-in-tab');
    // Simulate a stalled hint probe that never resolves.
    const probeSpy = vi.spyOn(passkeyHint, 'probePasskeyReadyHint').mockReturnValue(new Promise(() => undefined));
    try {
      vi.mocked(AuthController.getAuthUrl).mockResolvedValue(pending.value);
      const { result, unmount } = renderHook(() => useAuthUrl());
      await waitFor(() => expect(result.current.url).toBe(url));

      act(() => result.current.markPasskeyHintLaunched());

      // Sign-in completes and navigates away (unmounting the sign-in screen).
      unmount();
      pending.resolve({} as SessionView);

      // Primary sign-in awaitApproval resolves immediately without waiting for the stalled hint fetch.
      await expect(pending.value.awaitApproval).resolves.toBeDefined();
      await waitFor(() => expect(probeSpy).toHaveBeenCalledExactlyOnceWith({ authorizationUrl: url, relay }));
    } finally {
      probeSpy.mockRestore();
    }
  });

  it('deduplicates the hint probe across Strict Mode subscribers sharing one auth flow', async () => {
    const relay = 'https://httprelay.staging.pubky.app/inbox';
    const pending = flow('pubkyauth://signin_grant?secret=abc', relay, 'flow-strict');
    const probeSpy = vi.spyOn(passkeyHint, 'probePasskeyReadyHint').mockResolvedValue(null);
    try {
      vi.mocked(AuthController.getAuthUrl).mockResolvedValue(pending.value);
      const first = renderHook(() => useAuthUrl());
      const second = renderHook(() => useAuthUrl());
      await waitFor(() => expect(second.result.current.url).not.toBe(''));

      act(() => first.result.current.markPasskeyHintLaunched());

      pending.resolve({} as SessionView);
      await waitFor(() => expect(probeSpy).toHaveBeenCalledTimes(1));
      first.unmount();
      second.unmount();
    } finally {
      probeSpy.mockRestore();
    }
  });

  it('still probes after a page reload or cross-tab orphan adoption resuming the same flowId', async () => {
    const relay = 'https://httprelay.staging.pubky.app/inbox';
    const url = 'pubkyauth://signin_grant?relay=https%3A%2F%2Fhttprelay.staging.pubky.app%2Finbox&secret=abc';
    const original = flow(url, relay, 'flow-reloaded');
    const resumed = flow(url, relay, 'flow-reloaded');
    const probeSpy = vi.spyOn(passkeyHint, 'probePasskeyReadyHint').mockResolvedValue(null);
    try {
      vi.mocked(AuthController.getAuthUrl).mockResolvedValueOnce(original.value).mockResolvedValueOnce(resumed.value);
      const tab1 = renderHook(() => useAuthUrl());
      await waitFor(() => expect(tab1.result.current.url).toBe(url));

      // Tab 1 launches Ring with pkh=1, then is evicted/reloaded before approval arrives.
      act(() => tab1.result.current.markPasskeyHintLaunched());
      tab1.unmount();

      // Reloaded or adopting tab resumes the same flowId with a brand-new awaitApproval promise.
      const tab2 = renderHook(() => useAuthUrl());
      await waitFor(() => expect(tab2.result.current.url).toBe(url));

      resumed.resolve({} as SessionView);
      await waitFor(() => expect(probeSpy).toHaveBeenCalledExactlyOnceWith({ authorizationUrl: url, relay }));
      tab2.unmount();
    } finally {
      probeSpy.mockRestore();
    }
  });

  it('does not carry a launched pkh=1 marker onto a regenerated retry flow', async () => {
    const relay = 'https://httprelay.staging.pubky.app/inbox';
    const first = flow('pubkyauth://signin_grant?secret=first', relay, 'flow-first');
    const second = flow('pubkyauth://signin_grant?secret=second', relay, 'flow-second');
    const probeSpy = vi.spyOn(passkeyHint, 'probePasskeyReadyHint').mockResolvedValue(null);
    try {
      vi.mocked(AuthController.getAuthUrl).mockResolvedValueOnce(first.value).mockResolvedValueOnce(second.value);
      const { result } = renderHook(() => useAuthUrl());
      await waitFor(() => expect(result.current.url).toBe('pubkyauth://signin_grant?secret=first'));

      act(() => result.current.markPasskeyHintLaunched());
      await act(() => result.current.fetchUrl());
      await waitFor(() => expect(result.current.url).toBe('pubkyauth://signin_grant?secret=second'));

      // Second flow approves without ever launching Ring with pkh=1 (e.g. user switched to Bitkit).
      second.resolve({} as SessionView);
      await second.value.awaitApproval;
      await Promise.resolve();
      expect(probeSpy).not.toHaveBeenCalled();
    } finally {
      probeSpy.mockRestore();
    }
  });

  it.each(['signup', 'upgrade'] as const)('does not probe passkey hint after %s approval', async (type) => {
    const pending = flow(undefined, undefined, `flow-${type}`);
    const probeSpy = vi.spyOn(passkeyHint, 'probePasskeyReadyHint').mockResolvedValue(null);
    try {
      vi.mocked(AuthController.getSignupAuthUrl).mockResolvedValue(pending.value);
      vi.mocked(AuthController.getUpgradeAuthUrl).mockResolvedValue(pending.value);
      const { result } = renderHook(() =>
        useAuthUrl(type === 'signup' ? { type: 'signup', inviteCode: 'inv' } : { type: 'upgrade' }),
      );
      await waitFor(() => expect(result.current.url).not.toBe(''));

      act(() => result.current.markPasskeyHintLaunched());

      pending.resolve({} as SessionView);
      await pending.value.awaitApproval;
      await Promise.resolve();
      expect(probeSpy).not.toHaveBeenCalled();
    } finally {
      probeSpy.mockRestore();
    }
  });
});
