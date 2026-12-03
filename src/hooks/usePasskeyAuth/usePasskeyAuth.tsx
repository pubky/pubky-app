'use client';

import { useEffect, useRef, useState } from 'react';
import type { Session } from '@synonymdev/pubky';
import { getDefaultHttpRelay } from '@/config/network';
import { getPasskeyRpId } from '@/config/passkey';
import { AuthController } from '@/controllers/auth/auth';
import {
  createAuthApprovalMismatchError,
  isAuthApprovalMismatchError,
  isAuthFlowCanceledError,
} from '@/libs/error/auth-flow-canceled';
import { isAppError, isWrongEnvironmentHomeserverError } from '@/libs/error/error.utils';
import { Logger } from '@/libs/logger/logger';
import {
  getPasskeyAssertion,
  isPasskeySignInSupported,
  PasskeyCeremonyError,
  type PasskeyClientCapabilities,
  type PasskeyReadinessState,
  type PasskeyRequest,
  preparePasskeyRequest,
  readPasskeyClientCapabilities,
  readPasskeyState,
  resetPasskeyReadyState,
} from '@/libs/passkey/passkey';
import { type PasskeyRefusalReason, readRefusalReport } from '@/libs/passkey/report';
import { isIosDevice } from '@/libs/pwa/platform';
import { getShopReauthorizationIdentity } from '@/libs/shop-embed/sign-in';
import { toast } from '@/molecules/Toaster/toast';
import type { PasskeyAttemptResult, UsePasskeyAuthOptions, UsePasskeyAuthReturn } from './usePasskeyAuth.types';

/** Ring posts the approval before it returns the assertion; allow for relay latency after that. */
export const PASSKEY_APPROVAL_GRACE_MS = 30_000;
/** A NotAllowedError this fast on iOS means Safari refused the call, not that the user cancelled. */
const IOS_GESTURE_REFUSAL_MS = 1_500;

type Attempt = {
  request: PasskeyRequest;
  authorizationUrl: string;
  relay: string;
  rpId: string;
  reportDecryptKey?: Uint8Array;
  awaitApproval: Promise<Session>;
  cancelAuthFlow: () => void;
  signal: AbortSignal;
  expectedPubky?: string;
};

/**
 * Maps an encrypted refusal report to a user-facing toast message.
 * Refusal reports are treated strictly as untrusted UX hints (never as an auth signal).
 */
const refusalHintMessage = (reason: PasskeyRefusalReason): string => {
  switch (reason) {
    case 'browser_not_allowed':
      return 'This browser is not supported for Pubky Ring passkey sign-in. Use the deep link instead.';
    case 'client_id_mismatch':
    case 'origin_mismatch':
      return 'Pubky Ring refused because this site does not match the sign-in request.';
    case 'expired':
    case 'lifetime':
    case 'replayed':
      return 'The sign-in request expired. Try again.';
    case 'unknown_pubky':
    case 'expected_signer_mismatch':
    case 'no_pubkys':
      return 'The requested identity is not available in Pubky Ring.';
    case 'secret_unavailable':
    case 'approval_failed':
      return 'Open Pubky Ring to unlock your key and try again.';
    default:
      return 'Pubky Ring refused the sign-in request. Try again.';
  }
};

const withTimeout = <T,>(promise: Promise<T>, ms: number, signal?: AbortSignal): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Passkey approval wait aborted', 'AbortError'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('Passkey approval wait aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      reject(new PasskeyCeremonyError('timeout', 'Timed out waiting for the Pubky Ring approval'));
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });

/** Every ceremony error except an unreachable relay means Ring never answered the passkey request. */
const isPasskeyStepFailure = (error: unknown): boolean =>
  error instanceof PasskeyCeremonyError && error.reason !== 'mailbox';

/**
 * Sign in with Pubky Ring through the OS passkey sheet (pubky-ring docs/passkey-provider/PLAN.md).
 * The WebAuthn ceremony only carries the request to Ring and proves which pubky the user picked;
 * the session still comes from the Pubky grant on the relay, exactly as with a QR scan.
 */
export function usePasskeyAuth(options: UsePasskeyAuthOptions = {}): UsePasskeyAuthReturn {
  const [isSupported, setIsSupported] = useState(false);
  const [passkeyState, setPasskeyState] = useState<PasskeyReadinessState>('unset');
  const [isPending, setIsPending] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const attemptRef = useRef<Attempt | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isPendingRef = useRef(false);
  const needsTapRef = useRef(false);
  const nextIdRef = useRef(0);
  const capabilitiesRef = useRef<PasskeyClientCapabilities>({});
  const capabilitiesResolvedRef = useRef(false);
  const capabilitiesPromiseRef = useRef<Promise<PasskeyClientCapabilities> | null>(null);
  const onAttemptSettledRef = useRef(options.onAttemptSettled);

  useEffect(() => {
    onAttemptSettledRef.current = options.onAttemptSettled;
  }, [options.onAttemptSettled]);

  useEffect(() => {
    let active = true;
    capabilitiesResolvedRef.current = false;
    setPasskeyState(readPasskeyState());
    setIsSupported(isPasskeySignInSupported());
    // Resolved before the tap, so the button can pick the deep link synchronously inside the gesture.
    // If a tap lands before resolution finishes, startPasskeyAuth awaits this promise so immediateGet
    // and capability exclusions (e.g. extension:prf === false on iOS) are never missed.
    const capabilitiesPromise = readPasskeyClientCapabilities().then((capabilities) => {
      if (active) {
        capabilitiesRef.current = capabilities;
        capabilitiesResolvedRef.current = true;
        setPasskeyState(readPasskeyState());
        setIsSupported(isPasskeySignInSupported(capabilities));
      }
      return capabilities;
    });
    capabilitiesPromiseRef.current = capabilitiesPromise;
    return () => {
      active = false;
      nextIdRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      attemptRef.current?.reportDecryptKey?.fill(0);
      attemptRef.current?.cancelAuthFlow();
      attemptRef.current = null;
      isPendingRef.current = false;
      needsTapRef.current = false;
    };
  }, []);

  const isCurrent = (attempt: Attempt) => attemptRef.current === attempt;

  const resetReadyToUnset = () => {
    resetPasskeyReadyState();
    setPasskeyState(readPasskeyState());
  };

  const shouldRequestHintNow = () =>
    isPasskeySignInSupported(capabilitiesRef.current) && readPasskeyState() === 'unset';

  const settle = (attempt: Attempt, result: PasskeyAttemptResult) => {
    if (!isCurrent(attempt)) return;
    attempt.reportDecryptKey?.fill(0);
    attemptRef.current = null;
    abortControllerRef.current = null;
    isPendingRef.current = false;
    needsTapRef.current = false;
    setNeedsTap(false);
    setIsPending(false);
    if (result === 'failed' || result === 'passkey-failed') attempt.cancelAuthFlow();
    onAttemptSettledRef.current?.(result);
  };

  const runCeremony = async (attempt: Attempt, allowTapRetry: boolean) => {
    const startedAt = Date.now();
    try {
      const assertion = await getPasskeyAssertion(attempt.request);
      if (!isCurrent(attempt)) return;
      if (attempt.expectedPubky && assertion.pubky !== attempt.expectedPubky) {
        throw createAuthApprovalMismatchError('identity');
      }
      const session = await withTimeout(attempt.awaitApproval, PASSKEY_APPROVAL_GRACE_MS, attempt.signal);
      if (!isCurrent(attempt)) {
        void AuthController.retainUnusedSession({ session });
        return;
      }
      // A provider that saw the request could race a forged approval for its own key onto the relay.
      // Only accept the session if the pubky that approved is the one the user picked in the OS sheet.
      if (session.info.publicKey.z32() !== assertion.pubky) {
        Logger.warn('Passkey sign-in refused: approving pubky did not match the passkey userHandle.');
        await AuthController.retainUnusedSession({ session });
        settle(attempt, 'passkey-failed');
        return;
      }
      await AuthController.initializeAuthenticatedSession({ session });
      settle(attempt, 'session');
    } catch (error) {
      if (!isCurrent(attempt)) return;
      if (
        error instanceof PasskeyCeremonyError &&
        (error.reason === 'cancelled' || error.reason === 'failed') &&
        attempt.reportDecryptKey
      ) {
        // Best-effort encrypted UX hint; must run before the iOS quick-NotAllowedError heuristic.
        const hint = await readRefusalReport({
          envelope: attempt.request.envelope,
          relay: attempt.relay,
          rpId: attempt.rpId,
          authorizationUrl: attempt.authorizationUrl,
          recipientSecret: attempt.reportDecryptKey,
          signal: attempt.signal,
        });
        if (!isCurrent(attempt)) return;
        if (hint) {
          if (hint === 'browser_not_allowed' || hint === 'ios_too_old') {
            resetReadyToUnset();
          }
          toast({ variant: 'error', description: refusalHintMessage(hint) });
          settle(attempt, 'failed');
          return;
        }
      }
      if (
        allowTapRetry &&
        error instanceof PasskeyCeremonyError &&
        error.reason === 'cancelled' &&
        isIosDevice() &&
        Date.now() - startedAt < IOS_GESTURE_REFUSAL_MS
      ) {
        needsTapRef.current = true;
        setNeedsTap(true);
        return;
      }
      if (isAuthFlowCanceledError(error)) {
        settle(attempt, 'superseded');
        return;
      }
      if (isPasskeyStepFailure(error)) {
        settle(attempt, 'passkey-failed');
        return;
      }
      if (!isAppError(error) && !isAuthApprovalMismatchError(error) && !isWrongEnvironmentHomeserverError(error)) {
        Logger.error('Passkey sign-in failed:', error);
      }
      toast({
        variant: 'error',
        description: isWrongEnvironmentHomeserverError(error)
          ? 'This account is linked to a different homeserver. Use a staging account on this site.'
          : isAuthApprovalMismatchError(error)
            ? 'Approve with the account you are signed in with.'
            : error instanceof PasskeyCeremonyError && error.reason === 'mailbox'
              ? 'Could not reach the Pubky relay. Check your connection and try again.'
              : 'Passkey sign-in failed. Try again.',
      });
      settle(attempt, 'failed');
    }
  };

  const startPasskeyAuth = () => {
    if (isPendingRef.current || attemptRef.current) return;
    isPendingRef.current = true;
    needsTapRef.current = false;
    const id = ++nextIdRef.current;
    const isLatest = () => nextIdRef.current === id;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsPending(true);
    setNeedsTap(false);
    void (async () => {
      let flow: Awaited<ReturnType<typeof AuthController.getPasskeyAuthUrl>> | null = null;
      try {
        const capabilities = capabilitiesResolvedRef.current
          ? capabilitiesRef.current
          : capabilitiesPromiseRef.current
            ? await capabilitiesPromiseRef.current
            : capabilitiesRef.current;
        if (!isLatest()) return;
        if (!isPasskeySignInSupported(capabilities)) {
          setIsSupported(false);
          throw new PasskeyCeremonyError('unsupported', 'Passkey sign-in is not supported');
        }
        const { expectedPubky } = getShopReauthorizationIdentity();
        flow = await AuthController.getPasskeyAuthUrl(expectedPubky);
        void flow.awaitApproval.catch(() => undefined);
        if (!isLatest()) {
          flow.reportDecryptKey?.fill(0);
          flow.cancelAuthFlow();
          return;
        }
        const relay = flow.relay ?? getDefaultHttpRelay();
        const rpId = getPasskeyRpId();
        const request = await preparePasskeyRequest({
          authorizationUrl: flow.authorizationUrl,
          relay,
          capabilities,
          signal: controller.signal,
        });
        if (!isLatest()) {
          flow.reportDecryptKey?.fill(0);
          flow.cancelAuthFlow();
          return;
        }
        const attempt: Attempt = {
          request,
          authorizationUrl: flow.authorizationUrl,
          relay,
          rpId,
          reportDecryptKey: flow.reportDecryptKey,
          awaitApproval: flow.awaitApproval,
          cancelAuthFlow: flow.cancelAuthFlow,
          signal: controller.signal,
          expectedPubky,
        };
        attemptRef.current = attempt;
        await runCeremony(attempt, true);
      } catch (error) {
        flow?.reportDecryptKey?.fill(0);
        flow?.cancelAuthFlow();
        if (!isLatest()) return;
        isPendingRef.current = false;
        needsTapRef.current = false;
        abortControllerRef.current = null;
        setIsPending(false);
        if (isAuthFlowCanceledError(error)) {
          onAttemptSettledRef.current?.('superseded');
          return;
        }
        if (isPasskeyStepFailure(error)) {
          onAttemptSettledRef.current?.('passkey-failed');
          return;
        }
        if (!isAppError(error) && !isAuthApprovalMismatchError(error)) {
          Logger.error('Passkey sign-in failed to start:', error);
        }
        toast({
          variant: 'error',
          description:
            error instanceof PasskeyCeremonyError && error.reason === 'mailbox'
              ? 'Could not reach the Pubky relay. Check your connection and try again.'
              : 'Could not start passkey sign-in. Try again.',
        });
        onAttemptSettledRef.current?.('failed');
      }
    })();
  };

  const continuePasskeyAuth = () => {
    const attempt = attemptRef.current;
    if (!attempt || !needsTapRef.current) return;
    needsTapRef.current = false;
    setNeedsTap(false);
    void runCeremony(attempt, false);
  };

  const isReady = isSupported && passkeyState === 'ready';
  const shouldRequestHint = isSupported && passkeyState === 'unset';

  return {
    isSupported,
    isReady,
    shouldRequestHint,
    shouldRequestHintNow,
    resetPasskeyReady: resetReadyToUnset,
    startPasskeyAuth,
    continuePasskeyAuth,
    needsTap,
    isPending,
  };
}
