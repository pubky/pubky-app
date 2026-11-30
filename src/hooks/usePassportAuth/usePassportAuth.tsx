'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { getPassportUrl, isPassportAppleEnabled } from '@/config/network';
import {
  PASSPORT_ATTEMPT_TIMEOUT_MS,
  PASSPORT_POPUP_CLOSED_CONFIRMATIONS,
  PASSPORT_POPUP_CLOSED_POLL_MS,
  PASSPORT_POPUP_HEIGHT,
  PASSPORT_POPUP_NAME_PREFIX,
  PASSPORT_POPUP_WIDTH,
} from '@/config/passport';
import {
  isAuthApprovalCapabilityError,
  isAuthApprovalMismatchError,
  isAuthFlowCanceledError,
} from '@/libs/error/auth-flow-canceled';
import { isAppError, isWrongEnvironmentHomeserverError } from '@/libs/error/error.utils';
import { Logger } from '@/libs/logger/logger';
import {
  buildPassportAuthorizeUrl,
  buildPassportCallbacks,
  buildPassportOutcomeAck,
  getPassportOrigin,
  parsePassportOutcomeMessage,
  parsePassportReturnMessage,
} from '@/libs/passport/passport';
import type { PassportOutcome } from '@/libs/passport/passport.types';
import { getShopReauthorizationIdentity } from '@/libs/shop-embed/sign-in';
import { toast } from '@/molecules/Toaster/toast';
import { useAuthStore } from '@/stores/auth/auth.store';
import type {
  PassportAttemptResult,
  PassportFailureReason,
  UsePassportAuthOptions,
  UsePassportAuthReturn,
} from './usePassportAuth.types';

/**
 * One attempt's lifecycle:
 * - `authorizing`: popup open, waiting for the relay. Popup outcomes, popup closure and the
 *   wall-clock timeout can all end the attempt here.
 * - `initializing`: the SDK session was accepted. The timeout and the popup-closed poll are torn
 *   down first so nothing at hook level can interrupt or misreport `initializeAuthenticatedSession`.
 *   The message listener stays up so a late Passport `success` still gets its ack (otherwise
 *   Passport falls back to navigating the popup to the callback page).
 * - `settled`: `onAttemptSettled` fired exactly once.
 */
type AttemptPhase = 'authorizing' | 'initializing' | 'settled';

type PassportAttempt = {
  id: string;
  popup: Window;
  phase: AttemptPhase;
  /** A validated Passport `success` was received: popup closure is expected and must not fail the attempt. */
  successRecorded: boolean;
  cancelAuthFlow: (() => void) | null;
  /** Tear down the timeout and the popup-closed poll. Idempotent. */
  stopAuthorizationTimers: () => void;
  /** Remove the `message` listener. Idempotent. */
  stopMessageListener: () => void;
};

const FAILURE_TOAST_COPY: Record<PassportFailureReason, string> = {
  'popup-blocked': 'Allow pop-ups for this site to continue with Google.',
  cancel: 'Google sign-in was cancelled.',
  error: 'Passport could not complete the sign-in. Try again.',
  'popup-closed': 'The Passport window was closed before sign-in finished.',
  timeout: 'Google sign-in timed out. Try again.',
  'flow-error': 'Sign in with Google failed. Try again.',
};

/** Same copy without a provider name when Passport also offers Apple (`isPassportAppleEnabled`). */
const FAILURE_TOAST_COPY_WITH_APPLE: Record<PassportFailureReason, string> = {
  'popup-blocked': 'Allow pop-ups for this site to continue with Passport.',
  cancel: 'Passport sign-in was cancelled.',
  error: 'Passport could not complete the sign-in. Try again.',
  'popup-closed': 'The Passport window was closed before sign-in finished.',
  timeout: 'Passport sign-in timed out. Try again.',
  'flow-error': 'Sign in with Passport failed. Try again.',
};

const failureToastCopy = (reason: PassportFailureReason): string =>
  (isPassportAppleEnabled() ? FAILURE_TOAST_COPY_WITH_APPLE : FAILURE_TOAST_COPY)[reason];

/**
 * Drive one Pubky Passport ("Continue with Google") attempt.
 *
 * Passport is a signer for the same `pubkyauth://` grant flow Pubky Ring uses: the hook opens
 * Passport in a popup and waits for the HTTP relay. Only the SDK `Session` returned by the relay
 * authenticates; every popup message or callback is a UI signal that can at most end the attempt
 * early. See `docs/environment.md` (Passport) and `pubky-passport/docs/integration.md`.
 */
export function usePassportAuth(options: UsePassportAuthOptions = {}): UsePassportAuthReturn {
  const ui = useTranslations('usePassportAuth');
  const [isPending, setIsPending] = useState(false);
  const isMountedRef = useRef(true);
  const activeAttemptRef = useRef<PassportAttempt | null>(null);
  const onAttemptSettledRef = useRef(options.onAttemptSettled);
  const abandonPreflightRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    onAttemptSettledRef.current = options.onAttemptSettled;
  }, [options.onAttemptSettled]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      // A newer page can offer Ring immediately. An older click still waiting for its
      // dependencies must never start a grant there. Existing relay/SDK work keeps its owner.
      abandonPreflightRef.current?.();
    };
  }, []);

  const isCurrent = (attempt: PassportAttempt) => activeAttemptRef.current === attempt;

  const settle = (attempt: PassportAttempt, result: PassportAttemptResult) => {
    if (attempt.phase === 'settled' || !isCurrent(attempt)) return;
    attempt.phase = 'settled';
    attempt.stopAuthorizationTimers();
    attempt.stopMessageListener();
    try {
      if (!attempt.popup.closed) attempt.popup.close();
    } catch {
      // Closing a cross-origin popup is best effort.
    }
    abandonPreflightRef.current = null;
    activeAttemptRef.current = null;
    if (isMountedRef.current) setIsPending(false);
    onAttemptSettledRef.current?.({ attemptId: attempt.id, result });
  };

  /** End the authorization phase without a session. No-op once initializing or settled. */
  const fail = (attempt: PassportAttempt, reason: PassportFailureReason) => {
    if (attempt.phase !== 'authorizing' || !isCurrent(attempt)) return;
    attempt.cancelAuthFlow?.();
    toast({ variant: 'error', description: failureToastCopy(reason) });
    settle(attempt, 'failed');
  };

  const handleOutcome = (attempt: PassportAttempt, outcome: PassportOutcome) => {
    if (attempt.phase !== 'authorizing' || !isCurrent(attempt)) return;
    switch (outcome) {
      case 'success':
        // Approval submitted; the relay result, not this message, completes authentication.
        attempt.successRecorded = true;
        return;
      case 'cancel':
        fail(attempt, 'cancel');
        return;
      case 'error':
        fail(attempt, 'error');
        return;
      default: {
        const exhaustive: never = outcome;
        return exhaustive;
      }
    }
  };

  const runAttempt = async (attempt: PassportAttempt, passportUrl: string) => {
    const appOrigin = window.location.origin;
    const passportOrigin = getPassportOrigin(passportUrl);

    const onMessage = (event: MessageEvent<unknown>) => {
      if (attempt.phase === 'settled' || !isCurrent(attempt)) return;

      const passportOutcome = parsePassportOutcomeMessage(event, attempt.popup, passportOrigin);
      if (passportOutcome) {
        try {
          // Acknowledge immediately so Passport can close instead of navigating to the callback.
          // Also during initialization: the session may beat Passport's own success message.
          attempt.popup.postMessage(buildPassportOutcomeAck(passportOutcome.messageId), passportOrigin);
        } catch {
          // Passport falls back to callback navigation; the callback page reports the same outcome.
        }
        handleOutcome(attempt, passportOutcome.outcome);
        return;
      }

      const returnMessage = parsePassportReturnMessage(event, attempt.popup, appOrigin, attempt.id);
      if (returnMessage) handleOutcome(attempt, returnMessage.outcome);
    };

    // Registered before the popup navigates so no outcome can be missed.
    window.addEventListener('message', onMessage);
    const timeoutId = window.setTimeout(() => fail(attempt, 'timeout'), PASSPORT_ATTEMPT_TIMEOUT_MS);
    // The callback page posts its outcome and closes in the same tick, and `popup.closed` flips
    // before the posted message is delivered. Require consecutive closed observations so the
    // message task always gets a chance to record `success` first.
    let closedObservations = 0;
    const popupPollId = window.setInterval(() => {
      if (!attempt.popup.closed || attempt.successRecorded) {
        closedObservations = 0;
        return;
      }
      closedObservations += 1;
      if (closedObservations >= PASSPORT_POPUP_CLOSED_CONFIRMATIONS) fail(attempt, 'popup-closed');
    }, PASSPORT_POPUP_CLOSED_POLL_MS);

    let timersStopped = false;
    attempt.stopAuthorizationTimers = () => {
      if (timersStopped) return;
      timersStopped = true;
      window.clearTimeout(timeoutId);
      window.clearInterval(popupPollId);
    };
    let listenerStopped = false;
    attempt.stopMessageListener = () => {
      if (listenerStopped) return;
      listenerStopped = true;
      window.removeEventListener('message', onMessage);
    };

    try {
      const entryUrl = window.location.href;
      abandonPreflightRef.current = () => settle(attempt, 'superseded');
      const identity = getShopReauthorizationIdentity();
      const generation = useAuthStore.getState().generation;
      const [{ AuthController }] = await Promise.all([import('@/controllers/auth/auth'), options.prepare?.()]);
      if (attempt.phase !== 'authorizing' || !isCurrent(attempt)) return;
      if (useAuthStore.getState().generation !== generation || window.location.href !== entryUrl) {
        settle(attempt, 'superseded');
        return;
      }
      abandonPreflightRef.current = null;
      const { authorizationUrl, awaitApproval, cancelAuthFlow } = await AuthController.getPassportAuthUrl({
        ...identity,
        xCallback: buildPassportCallbacks(appOrigin, attempt.id),
      });

      if (attempt.phase !== 'authorizing' || !isCurrent(attempt)) {
        // The attempt ended (popup closed, cancelled, timed out) while the URL was being generated.
        cancelAuthFlow();
        awaitApproval.catch(() => undefined);
        return;
      }
      attempt.cancelAuthFlow = cancelAuthFlow;
      attempt.popup.location.replace(buildPassportAuthorizeUrl(passportUrl, authorizationUrl));

      const session = await awaitApproval;
      if (attempt.phase !== 'authorizing' || !isCurrent(attempt)) return;

      // Session accepted: from here on nothing popup-related may fail or time out the attempt.
      attempt.phase = 'initializing';
      attempt.stopAuthorizationTimers();

      try {
        await AuthController.initializeAuthenticatedSession({ session });
      } catch (error) {
        if (isAuthFlowCanceledError(error)) {
          // A newer login owns the session. Do not trigger callers' failure/retry handling.
          settle(attempt, 'superseded');
          return;
        }
        const isWrongEnvironment = isWrongEnvironmentHomeserverError(error);
        if (!isWrongEnvironment && !isAppError(error) && !isAuthApprovalMismatchError(error)) {
          Logger.error('Failed to persist Passport session and check profile:', error);
        }
        toast({
          variant: 'error',
          description: isWrongEnvironment
            ? ui('thisAccountIsLinkedToADifferentHomeserver')
            : isAuthApprovalCapabilityError(error)
              ? ui('authorizationFailedApproveEveryRequestedPermissionAndTry')
              : isAuthApprovalMismatchError(error)
                ? ui('approveWithTheAccountYouAreSignedIn')
                : ui('signInFailedTryAgain'),
        });
        settle(attempt, 'failed');
        return;
      }
      settle(attempt, 'session');
    } catch (error) {
      if (attempt.phase !== 'authorizing' || !isCurrent(attempt)) return;
      if (isAuthFlowCanceledError(error)) {
        // A newer auth flow (for example a Pubky Ring sign-in) took over: end quietly and
        // do not report a failure, the other flow owns the session now.
        settle(attempt, 'superseded');
        return;
      }
      // App errors were already logged and captured by their Err.* factory.
      if (!isAppError(error)) Logger.error('Passport authorization failed:', error);
      fail(attempt, 'flow-error');
    }
  };

  const startPassportAuth = () => {
    // Re-entrancy guard: one attempt at a time, including while a session is initializing.
    if (activeAttemptRef.current) return;

    const passportUrl = getPassportUrl();
    if (!passportUrl) {
      toast({ variant: 'error', description: ui('signInWithGoogleIsNotAvailableRight') });
      return;
    }

    const attemptId = crypto.randomUUID();
    const width = Math.min(PASSPORT_POPUP_WIDTH, window.screen.availWidth || PASSPORT_POPUP_WIDTH);
    const height = Math.min(PASSPORT_POPUP_HEIGHT, window.screen.availHeight || PASSPORT_POPUP_HEIGHT);
    // Opened synchronously from the click; awaiting first would trigger popup blocking.
    // Keep window.opener: Passport needs it for the outcome hand-off.
    const popup = window.open(
      'about:blank',
      `${PASSPORT_POPUP_NAME_PREFIX}${attemptId}`,
      `popup,width=${width},height=${height}`,
    );
    if (!popup) {
      // No auth flow was started and nothing else was touched: report it as its own outcome so
      // callers do not regenerate a Ring request that is still perfectly valid.
      toast({ variant: 'error', description: failureToastCopy('popup-blocked') });
      onAttemptSettledRef.current?.({ attemptId, result: 'popup-blocked' });
      return;
    }

    try {
      const doc = popup.document;
      doc.documentElement.lang = 'en';
      doc.title = 'Opening Passport…';
      const status = doc.createElement('p');
      status.setAttribute('role', 'status');
      status.textContent = doc.title;
      doc.body.append(status);
    } catch {
      // A browser can restrict access to the popup document while still allowing navigation.
    }

    const attempt: PassportAttempt = {
      id: attemptId,
      popup,
      phase: 'authorizing',
      successRecorded: false,
      cancelAuthFlow: null,
      stopAuthorizationTimers: () => undefined,
      stopMessageListener: () => undefined,
    };
    activeAttemptRef.current = attempt;
    setIsPending(true);

    void runAttempt(attempt, passportUrl);
  };

  return { startPassportAuth, isPending };
}
