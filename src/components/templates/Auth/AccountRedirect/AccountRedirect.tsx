'use client';

import { useEffect, useEffectEvent, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { AUTH_ROUTES, isAccountLaunch } from '@/app/routes';
import { Container } from '@/atoms/Container/Container';
import { Spinner } from '@/atoms/Spinner/Spinner';
import { AuthController } from '@/controllers/auth/auth';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import { accountsSignInSearch, clearAccountsRequest, readAccountsRequest } from '@/libs/auth/accounts';
import {
  isAuthApprovalCapabilityError,
  isAuthApprovalMismatchError,
  isAuthFlowCanceledError,
} from '@/libs/error/auth-flow-canceled';
import { AuthErrorCode } from '@/libs/error/error.codes';
import { isAppError, isWrongEnvironmentHomeserverError } from '@/libs/error/error.utils';
import { shopSignInReturn } from '@/libs/shop-embed/bridge';
import { toast } from '@/molecules/Toaster/toast';

export function AccountRedirect() {
  const router = useRouter();
  const ui = useAsyncTranslations();
  const attempt = useRef<Promise<string | void> | null>(null);

  const errorDescription = useEffectEvent((error: unknown) => {
    if (isAuthFlowCanceledError(error)) return ui('usePassportAuth.cancelled', { provider: 'Pubky Account' });
    if (isWrongEnvironmentHomeserverError(error)) return ui('useAuthUrl.thisKeyIsLinkedToADifferentHomeserver');
    if (isAuthApprovalCapabilityError(error))
      return ui('useAuthUrl.authorizationFailedApproveEveryRequestedPermissionAndTry');
    if (isAuthApprovalMismatchError(error)) return ui('useAuthUrl.authorizationFailedApproveWithTheKeyYouAre');
    if (isAppError(error) && error.code === AuthErrorCode.SESSION_EXPIRED) return ui('usePasskeyAuth.refusalExpired');
    return ui('usePassportAuth.flowError', { provider: 'Pubky Account' });
  });

  useEffect(() => {
    let active = true;
    const launch = isAccountLaunch(location);
    const returnTo = launch ? shopSignInReturn(location.search) : (readAccountsRequest()?.returnTo ?? null);
    // Strict Mode can run this effect twice. Only one SDK request may own the callback.
    attempt.current ??= launch
      ? AuthController.startRedirectAuthFlow(returnTo)
      : AuthController.completeRedirectAuthFlow().then(clearAccountsRequest);
    void attempt.current.then(
      (url) => {
        if (active && url) location.replace(url);
      },
      (error: unknown) => {
        if (!active) return;
        const cancelled = isAuthFlowCanceledError(error);
        if (
          !launch &&
          (cancelled ||
            isAuthApprovalMismatchError(error) ||
            (isAppError(error) && error.code === AuthErrorCode.FORBIDDEN))
        ) {
          clearAccountsRequest();
        }
        toast({ variant: cancelled ? 'info' : 'error', description: errorDescription(error) });
        const search = accountsSignInSearch(returnTo);
        router.replace(search ? `${AUTH_ROUTES.SIGN_IN}?${search}` : AUTH_ROUTES.SIGN_IN);
      },
    );
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <Container overrideDefaults className="flex min-h-screen items-center justify-center">
      <Spinner />
    </Container>
  );
}
