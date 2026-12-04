'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AuthController } from '@/controllers/auth/auth';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import {
  isAuthApprovalCapabilityError,
  isAuthApprovalMismatchError,
  isAuthFlowCanceledError,
} from '@/libs/error/auth-flow-canceled';
import { AuthErrorCode, TimeoutErrorCode } from '@/libs/error/error.codes';
import { isAppError, isWrongEnvironmentHomeserverError } from '@/libs/error/error.utils';
import { getShopReauthorizationIdentity } from '@/libs/shop-embed/sign-in';
import { copyToClipboard } from '@/libs/utils/utils';
import { toast } from '@/molecules/Toaster/toast';
import type { UseAuthUrlOptions, UseAuthUrlReturn } from './useAuthUrl.types';

const reportedApprovalFailures = new WeakSet<object>();

/** The controller owns approval/adoption so mobile handoff and Strict Mode cannot adopt twice. */
export function useAuthUrl(options: UseAuthUrlOptions = {}): UseAuthUrlReturn {
  const ui = useAsyncTranslations('useAuthUrl');
  const autoFetch = options.autoFetch ?? true;
  const type = options.type ?? 'signin';
  const requiredCapabilities = options.type === 'upgrade' ? options.requiredCapabilities : undefined;
  const inviteCode = options.type === 'signup' ? options.inviteCode : '';
  const [url, setUrl] = useState('');
  const [isLoading, setIsLoading] = useState(autoFetch);
  const [isExpired, setIsExpired] = useState(false);
  const requestId = useRef(0);

  async function load(fresh: boolean): Promise<void> {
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
      if (!flow) return;
      void flow.awaitApproval.catch((error: unknown) => {
        if (current()) {
          setUrl('');
          setIsExpired(true);
        }
        if (isAuthFlowCanceledError(error)) return;
        if (!current() && isAppError(error) && error.operation === 'awaitApproval') return;
        if (isAppError(error) && error.operation === 'awaitApproval' && error.code === TimeoutErrorCode.REQUEST_TIMEOUT)
          return;
        if (typeof error === 'object' && error !== null) {
          if (reportedApprovalFailures.has(error)) return;
          reportedApprovalFailures.add(error);
        }
        if (isAppError(error) && error.code === AuthErrorCode.DEVICE_CLOCK_SKEW) {
          toast({ variant: 'error', description: ui('automaticDeviceTime') });
          return;
        }
        toast({
          variant: 'error',
          description: isWrongEnvironmentHomeserverError(error)
            ? ui('thisKeyIsLinkedToADifferentHomeserver')
            : isAuthApprovalCapabilityError(error)
              ? ui('authorizationFailedApproveEveryRequestedPermissionAndTry')
              : type === 'upgrade' || isAuthApprovalMismatchError(error)
                ? ui('authorizationFailedApproveWithTheKeyYouAre')
                : ui('authorizationFailedTryAgain'),
        });
      });
      if (current()) setUrl(flow.authorizationUrl);
    } catch (error) {
      if (!current()) return;
      setIsExpired(true);
      if (isAuthFlowCanceledError(error)) return;
      toast({ variant: 'error', description: ui('couldNotGenerateQrRefreshAndTryAgain') });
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
