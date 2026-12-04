'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { getDefaultHttpRelay } from '@/config/network';
import { AuthController } from '@/controllers/auth/auth';
import {
  isAuthApprovalCapabilityError,
  isAuthApprovalMismatchError,
  isAuthFlowCanceledError,
} from '@/libs/error/auth-flow-canceled';
import { AuthErrorCode, TimeoutErrorCode } from '@/libs/error/error.codes';
import { isAppError, isWrongEnvironmentHomeserverError } from '@/libs/error/error.utils';
import { probePasskeyReadyHint } from '@/libs/passkey/hint';
import { getShopReauthorizationIdentity } from '@/libs/shop-embed/sign-in';
import { copyToClipboard } from '@/libs/utils/utils';
import { toast } from '@/molecules/Toaster/toast';
import type { UseAuthUrlOptions, UseAuthUrlReturn } from './useAuthUrl.types';

const reportedApprovalFailures = new WeakSet<object>();
const probedPasskeyHints = new WeakSet<object>();

/** The controller owns approval/adoption so mobile handoff and Strict Mode cannot adopt twice. */
export function useAuthUrl(options: UseAuthUrlOptions = {}): UseAuthUrlReturn {
  const autoFetch = options.autoFetch ?? true;
  const type = options.type ?? 'signin';
  const requiredCapabilities = options.type === 'upgrade' ? options.requiredCapabilities : undefined;
  const inviteCode = options.type === 'signup' ? options.inviteCode : '';
  const [url, setUrl] = useState('');
  const [isLoading, setIsLoading] = useState(autoFetch);
  const [isExpired, setIsExpired] = useState(false);
  const requestId = useRef(0);

  async function load(fresh: boolean): Promise<boolean> {
    const id = ++requestId.current;
    const current = () => id === requestId.current;
    setIsLoading(true);
    setIsExpired(false);
    setUrl('');
    try {
      const { expectedPubky } = getShopReauthorizationIdentity();
      const flow =
        type === 'signup'
          ? await AuthController.getSignupAuthUrl(inviteCode, fresh)
          : type === 'upgrade'
            ? requiredCapabilities
              ? await AuthController.requestCapabilities(requiredCapabilities, fresh)
              : await AuthController.getUpgradeAuthUrl(fresh)
            : await AuthController.getAuthUrl(fresh, expectedPubky);
      if (!flow) return false;
      void flow.awaitApproval.then(
        () => {
          if (type !== 'signin') return;
          if (probedPasskeyHints.has(flow.awaitApproval)) return;
          probedPasskeyHints.add(flow.awaitApproval);
          // Detached best-effort UX hint probe: runs after sign-in completes and never blocks navigation.
          void probePasskeyReadyHint({
            authorizationUrl: flow.authorizationUrl,
            relay: flow.relay ?? getDefaultHttpRelay(),
          });
        },
        (error: unknown) => {
          if (current()) {
            setUrl('');
            setIsExpired(true);
          }
          if (isAuthFlowCanceledError(error)) return;
          if (!current() && isAppError(error) && error.operation === 'awaitApproval') return;
          if (
            isAppError(error) &&
            error.operation === 'awaitApproval' &&
            error.code === TimeoutErrorCode.REQUEST_TIMEOUT
          )
            return;
          if (typeof error === 'object' && error !== null) {
            if (reportedApprovalFailures.has(error)) return;
            reportedApprovalFailures.add(error);
          }
          if (isAppError(error) && error.code === AuthErrorCode.DEVICE_CLOCK_SKEW) {
            toast({ variant: 'error', description: 'Turn on automatic date and time on this device, then try again.' });
            return;
          }
          toast({
            variant: 'error',
            description: isWrongEnvironmentHomeserverError(error)
              ? 'This key is linked to a different homeserver. Use a staging account on this site.'
              : isAuthApprovalCapabilityError(error)
                ? 'Authorization failed. Approve every requested permission and try again.'
                : type === 'upgrade' || isAuthApprovalMismatchError(error)
                  ? 'Authorization failed. Approve with the key you are signed in with.'
                  : 'Authorization failed. Try again.',
          });
        },
      );
      if (!current() || !flow.authorizationUrl) return false;
      setUrl(flow.authorizationUrl);
      return true;
    } catch (error) {
      if (!current()) return false;
      setIsExpired(true);
      if (isAuthFlowCanceledError(error)) return false;
      toast({ variant: 'error', description: 'Could not generate QR. Refresh and try again.' });
      return false;
    } finally {
      if (current()) setIsLoading(false);
    }
  }

  const resume = useEffectEvent(() => {
    void load(false);
  });
  useEffect(() => {
    const subscriber = requestId;
    if (autoFetch) resume();
    // Keep controller polling alive during the Ring handoff. Only detach this UI subscriber.
    return () => {
      subscriber.current++;
    };
  }, [autoFetch, type, inviteCode, requiredCapabilities]);

  return {
    url,
    isLoading,
    isExpired,
    fetchUrl: () => load(true),
    copyAuthUrl: async () => {
      if (url) await copyToClipboard({ text: url });
    },
  };
}
