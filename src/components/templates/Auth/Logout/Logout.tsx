'use client';

import { type Dispatch, type SetStateAction, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ROOT_ROUTES } from '@/app/routes';
import { Container } from '@/atoms/Container/Container';
import { PageHeader } from '@/atoms/PageHeader/PageHeader';
import { PageSubtitle } from '@/atoms/PageSubtitle/PageSubtitle';
import { Spinner } from '@/atoms/Spinner/Spinner';
import { CONTENT_GUTTER_CLASS } from '@/config/layoutClasses';
import { AuthController } from '@/controllers/auth/auth';
import { useHasBackupAccount } from '@/hooks/useHasBackupAccount/useHasBackupAccount';
import { isAuthFlowCanceledError } from '@/libs/error/auth-flow-canceled';
import { Identity } from '@/libs/identity/identity';
import { Logger } from '@/libs/logger/logger';
import { cn } from '@/libs/utils/utils';
import { ButtonsNavigation } from '@/molecules/ButtonsNavigation/ButtonsNavigation';
import { ContentCard } from '@/molecules/Content/Content';
import { LogoutContent, LogoutNavigation } from '@/molecules/Logout/Logout';
import { PageTitle } from '@/molecules/Page/Page';
import { toast } from '@/molecules/Toaster/toast';
import { AlertBackup } from '@/organisms/AlertBackup/AlertBackup';
import { hasAccountState } from '@/stores/auth/auth.selectors';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useOnboardingStore } from '@/stores/onboarding/onboarding.store';

type LogoutViewState = 'idle' | 'loading' | 'success' | 'error' | 'canceled';

// The `.onboarding-nav` wrapper already supplies the bottom inset on mobile (1.5rem, or the
// safe-area inset when larger), and drops to 0 at `lg`. The nav itself therefore only needs its
// own bottom padding from `lg` up, otherwise the two insets stack and push the page into scroll.
const LOGOUT_NAV_CLASSNAME = 'pb-0 lg:pb-6';

async function handleRouteLogout(
  setViewState: Dispatch<SetStateAction<LogoutViewState>>,
  onPubchiAccessKept: () => void,
) {
  setViewState('loading');
  try {
    await AuthController.logout(onPubchiAccessKept);
    setViewState('success');
  } catch (error) {
    if (isAuthFlowCanceledError(error)) {
      setViewState('canceled');
      return;
    }
    Logger.error('Failed to logout from /logout route', { error });
    setViewState('error');
  }
}

export function Logout() {
  const interfaceText = useTranslations('InterfaceText');
  const profilePageHeaderText = useTranslations('ProfilePageHeader');
  const ui = useTranslations('Logout');
  const signOutText = useTranslations('useSignOut');
  const router = useRouter();
  const onboardingHasHydrated = useOnboardingStore((state) => state.hasHydrated);
  const authHasHydrated = useAuthStore((state) => state.hasHydrated);
  const hasAuthAccount = useAuthStore(hasAccountState);
  const generation = useAuthStore((state) => state.generation);
  const logoutIntent = useRef<{ pubky: string | null; generation: string } | null>(null);
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);
  const isLoggingOut = useAuthStore((state) => state.isLoggingOut);
  const [viewState, setViewState] = useState<LogoutViewState>('idle');

  const secretKey = useOnboardingStore((state) => state.secretKey);
  // Same rule as AlertBackup, which this page renders: a generated pubky without an account has nothing to back up,
  // while a key whose sign-up already started keeps the prompt (#2955).
  const hasBackupAccount = useHasBackupAccount();
  const needsBackup = Boolean(
    hasBackupAccount && secretKey && currentUserPubky && Identity.tryZ32FromSecret(secretKey) === currentUserPubky,
  );

  const isHydrated = onboardingHasHydrated && authHasHydrated;
  const isSignedOut = !hasAuthAccount && currentUserPubky === null;

  const signOut = useEffectEvent(() => {
    void handleRouteLogout(setViewState, () =>
      toast({ variant: 'warning', description: signOutText('pubchiAccessKept') }),
    );
  });

  useEffect(() => {
    if (!isHydrated || isLoggingOut || viewState !== 'idle') return;
    if (!logoutIntent.current) logoutIntent.current = { pubky: currentUserPubky, generation };
    if (
      !isSignedOut &&
      (logoutIntent.current.pubky !== currentUserPubky || logoutIntent.current.generation !== generation)
    ) {
      setViewState('canceled');
      return;
    }
    if (needsBackup) return;

    if (isSignedOut) {
      setViewState('success');
      return;
    }

    signOut();
  }, [isHydrated, isLoggingOut, isSignedOut, viewState, needsBackup, currentUserPubky, generation]);

  const onHandleHome = () => {
    router.push(ROOT_ROUTES);
  };

  const onHandleRetry = () => {
    logoutIntent.current = { pubky: currentUserPubky, generation };
    setViewState('idle');
  };

  const renderLoadingState = () => (
    <Container size="container">
      <PageHeader>
        <PageTitle size="large">{ui('signingYouOut')}</PageTitle>
        <PageSubtitle>{ui('weReEndingYourSessionSecurely')}</PageSubtitle>
      </PageHeader>
      <ContentCard layout="column">
        <Container className="items-center justify-center gap-4 py-10">
          <Spinner size="lg" />
        </Container>
      </ContentCard>
    </Container>
  );

  const renderErrorState = () => (
    <>
      <Container size="container">
        <PageHeader>
          <PageTitle size="large">{ui('weCouldnTSignYouOutYet')}</PageTitle>
          <PageSubtitle>{ui('pleaseTryAgainToFinishSigningOutSecurely')}</PageSubtitle>
        </PageHeader>
      </Container>
      <div className="onboarding-nav mt-auto w-full lg:mt-0">
        <ButtonsNavigation
          id="logout-error-navigation"
          className={LOGOUT_NAV_CLASSNAME}
          backText={interfaceText('homepage')}
          continueText={interfaceText('retry')}
          onHandleBackButton={onHandleHome}
          onHandleContinueButton={onHandleRetry}
        />
      </div>
    </>
  );

  const renderSuccessState = () => (
    <>
      <LogoutContent />
      <div className="onboarding-nav mt-auto w-full lg:mt-0">
        <LogoutNavigation className={LOGOUT_NAV_CLASSNAME} />
      </div>
    </>
  );

  const shouldShowLoading =
    !isHydrated || isLoggingOut || viewState === 'loading' || (viewState === 'idle' && !isSignedOut);

  const content =
    needsBackup && isHydrated && viewState !== 'canceled' ? (
      <>
        <Container className="gap-6">
          <PageHeader>
            <PageTitle size="large">{ui('backUpYourKeyBeforeSigningOut')}</PageTitle>
            <PageSubtitle>{ui('yourRecoveryKeyIsOnlySavedInThis')}</PageSubtitle>
          </PageHeader>
          <AlertBackup />
        </Container>
        <div className="onboarding-nav mt-auto w-full lg:mt-0">
          <ButtonsNavigation
            id="logout-backup-navigation"
            className={LOGOUT_NAV_CLASSNAME}
            backText={interfaceText('homepage')}
            hiddenContinueButton
            onHandleBackButton={onHandleHome}
          />
        </div>
      </>
    ) : viewState === 'canceled' ? (
      <>
        <Container className="gap-6">
          <PageHeader>
            <PageTitle size="large">{ui('yourAccountChanged')}</PageTitle>
            <PageSubtitle>{ui('signOutWasCanceledBecauseAnotherTabUpdated')}</PageSubtitle>
          </PageHeader>
        </Container>
        <div className="onboarding-nav mt-auto w-full lg:mt-0">
          <ButtonsNavigation
            id="logout-canceled-navigation"
            className={LOGOUT_NAV_CLASSNAME}
            backText={interfaceText('homepage')}
            continueText={profilePageHeaderText('signOut')}
            onHandleBackButton={onHandleHome}
            onHandleContinueButton={onHandleRetry}
          />
        </div>
      </>
    ) : shouldShowLoading ? (
      renderLoadingState()
    ) : viewState === 'error' ? (
      renderErrorState()
    ) : (
      renderSuccessState()
    );

  return (
    <Container
      size="container"
      className={cn(
        'gap-0',
        // The global header is hidden on mobile while this account is still signed in.
        currentUserPubky
          ? 'min-h-dvh lg:min-h-[calc(100dvh-var(--header-offset-auth-pages))]'
          : 'h-screen-without-page-header-auth-pages',
        CONTENT_GUTTER_CLASS,
      )}
    >
      {content}
    </Container>
  );
}
