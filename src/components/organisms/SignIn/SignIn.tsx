'use client';

import { useEffect, useRef } from 'react';
import Image from 'next/image';
import { CheckCircle, Circle, Loader2, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { FooterLinks } from '@/atoms/FooterLinks/FooterLinks';
import { Link } from '@/atoms/Link/Link';
import { PageHeader } from '@/atoms/PageHeader/PageHeader';
import { PageSubtitle } from '@/atoms/PageSubtitle/PageSubtitle';
import { Typography } from '@/atoms/Typography/Typography';
import { useMobileAuth } from '@/hooks/useMobileAuth/useMobileAuth';
import { usePasskeyAuth } from '@/hooks/usePasskeyAuth/usePasskeyAuth';
import type { PasskeyAttemptResult } from '@/hooks/usePasskeyAuth/usePasskeyAuth.types';
import { usePassportAuth } from '@/hooks/usePassportAuth/usePassportAuth';
import type { PassportAttemptSettledEvent } from '@/hooks/usePassportAuth/usePassportAuth.types';
import { usePassportEligibility } from '@/hooks/usePassportEligibility/usePassportEligibility';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import { Bitkit, PubkyIcon } from '@/icons';
import { cn } from '@/libs/utils/utils';
import { AuthQrCopyButton } from '@/molecules/AuthQrCopyButton/AuthQrCopyButton';
import { BalancedQrCard } from '@/molecules/BalancedQrCard/BalancedQrCard';
import { ContentCard } from '@/molecules/Content/Content';
import { IllustratedCard } from '@/molecules/IllustratedCard/IllustratedCard';
import { Logo } from '@/molecules/Logo/Logo';
import { PageTitle } from '@/molecules/Page/Page';
import { toast, type ToastHandle } from '@/molecules/Toaster/toast';
import { PassportMethodCard, PassportMethodSection } from '@/organisms/PassportMethodCard/PassportMethodCard';
import { useSignInStore } from '@/stores/signIn/signIn.store';
import type { SignInState } from '@/stores/signIn/signIn.types';

// Step configuration for the progress display
const SIGN_IN_STEPS = ['profileChecked', 'bootstrapFetched', 'dataPersisted', 'homeserverSynced'] as const;
type StepKey = (typeof SIGN_IN_STEPS)[number];
type StepStatus = 'completed' | 'running' | 'pending';
const getStepStatus = (stepKey: StepKey, state: SignInState): StepStatus => {
  if (state[stepKey]) return 'completed';

  // Find the first false step (currently running)
  const firstPendingKey = SIGN_IN_STEPS.find((step) => !state[step]);
  if (stepKey === firstPendingKey) return 'running';
  return 'pending';
};
const StepIcon = ({ status }: { status: StepStatus }) => {
  switch (status) {
    case 'completed':
      return <CheckCircle className="h-6 w-6 text-brand" />;
    case 'running':
      return <Loader2 className="h-6 w-6 animate-spin text-brand" />;
    case 'pending':
      return <Circle className="h-6 w-6 text-muted-foreground" />;
  }
};
const SignInProgress = () => {
  const ui = useTranslations('SignIn');
  const state = useSignInStore();
  return (
    <Container className="items-start justify-center">
      <div className="flex w-full max-w-sm flex-col gap-4">
        {SIGN_IN_STEPS.map((step) => {
          const status = getStepStatus(step, state);
          return (
            <div key={step} className="flex items-center gap-3">
              <StepIcon status={status} />
              <Typography
                as="span"
                className={cn(
                  'text-base leading-normal font-light',
                  status === 'completed' && 'font-bold text-foreground',
                  status === 'running' && 'text-foreground',
                  status === 'pending' && 'text-muted-foreground',
                )}
              >
                {ui(step)}
              </Typography>
            </div>
          );
        })}
      </div>
    </Container>
  );
};
export const SignInContent = () => {
  // Forwarded via ref because passkey settlement regenerates useMobileAuth's URL, while
  // useMobileAuth needs usePasskeyAuth's readiness state to decide whether to append `pkh=1`.
  const handlePasskeyAttemptSettledRef = useRef<(result: PasskeyAttemptResult) => void>(() => {});
  const {
    isReady: isPasskeyReady,
    shouldRequestHintNow: shouldRequestPasskeyHintNow,
    resetPasskeyReady,
    startPasskeyAuth,
    continuePasskeyAuth,
    needsTap: passkeyNeedsTap,
    isPending: isPasskeyPending,
  } = usePasskeyAuth({
    onAttemptSettled: (result) => handlePasskeyAttemptSettledRef.current(result),
  });
  const authQrCopyButtonText = useTranslations('AuthQrCopyButton');
  const productText = useTranslations('ProductCopy');
  const ui = useTranslations('SignIn');
  const asyncUi = useAsyncTranslations('SignIn');
  const {
    url,
    isLoading,
    isExpired,
    fetchUrl,
    copyAuthUrl,
    isOpeningRing,
    onAuthorizeClick,
    isOpeningBitkit,
    onAuthorizeBitkitClick,
  } = useMobileAuth({ requestPasskeyHint: shouldRequestPasskeyHintNow });
  const authUrlResolved = useSignInStore((state) => state.authUrlResolved);
  const passportEligibility = usePassportEligibility();
  const isPassportEnabled = passportEligibility === 'enabled';
  // Starting Passport cancels the pending Ring request (single active auth flow), which expires the QR.
  // Regenerate it exactly once per Passport attempt that genuinely failed. Never on `session`
  // (RouteGuard navigates away), `superseded` (another sign-in, e.g. Bitkit, owns the
  // session and is bootstrapping: a new Ring flow would clear its database) or `popup-blocked`
  // (no flow was started, the Ring request on screen is still valid).
  const ringRefetchedForAttemptRef = useRef<string | null>(null);
  const handlePassportAttemptSettled = ({ attemptId, result }: PassportAttemptSettledEvent) => {
    if (result !== 'failed') return;
    if (ringRefetchedForAttemptRef.current === attemptId) return;
    ringRefetchedForAttemptRef.current = attemptId;
    if (isLoading) return;
    void fetchUrl();
  };
  const { startPassportAuth, isPending: isPassportPending } = usePassportAuth({
    onAttemptSettled: handlePassportAttemptSettled,
  });
  const isPasskeyWaiting = isPasskeyPending && !passkeyNeedsTap;
  const isRingLocked = isPassportPending;
  const isCompetingMethodLocked = isPassportPending || isPasskeyPending;
  // The persistent hint toast outlives the render that created it, so its action reads the latest
  // reset, deep-link, and competing-method lock state. Intentionally omit the dependency array:
  // useMobileAuth returns a fresh onAuthorizeClick each render, so syncing after every commit keeps
  // refs current without mutating refs during render.
  const openRingRef = useRef(onAuthorizeClick);
  const resetPasskeyReadyRef = useRef(resetPasskeyReady);
  const isCompetingMethodLockedRef = useRef(isCompetingMethodLocked);
  const isMountedRef = useRef(true);
  const passkeyHintAttemptRef = useRef(0);
  const passkeyHintToastRef = useRef<ToastHandle | null>(null);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      passkeyHintAttemptRef.current += 1;
      passkeyHintToastRef.current?.dismiss();
      passkeyHintToastRef.current = null;
    };
  }, []);
  const dismissPasskeyHint = () => {
    passkeyHintToastRef.current?.dismiss();
    passkeyHintToastRef.current = null;
  };
  // Dismiss any lingering persistent fallback toast as soon as sign-in completes via any method.
  useEffect(() => {
    if (!authUrlResolved) return;
    passkeyHintAttemptRef.current += 1;
    dismissPasskeyHint();
  }, [authUrlResolved]);
  // Dismiss any lingering persistent fallback toast (and invalidate any pending regeneration)
  // whenever Passport or Bitkit sign-in starts.
  useEffect(() => {
    if (!isPassportPending && !isOpeningBitkit) return;
    passkeyHintAttemptRef.current += 1;
    dismissPasskeyHint();
  }, [isPassportPending, isOpeningBitkit]);
  const showPasskeyHint = () => {
    dismissPasskeyHint();
    passkeyHintToastRef.current = toast({
      variant: 'info',
      description: asyncUi('passkeyFallbackDescription'),
      persistent: true,
      action: {
        label: asyncUi('openPubkyRingAction'),
        altText: asyncUi('openPubkyRingActionAlt'),
        onClick: () => {
          if (isCompetingMethodLockedRef.current) return;
          dismissPasskeyHint();
          // Clear `ready` -> `unset` BEFORE building/opening the deep link so `pkh=1` is appended
          // synchronously and the post-sign-in hint probe runs when Ring approves.
          resetPasskeyReadyRef.current();
          openRingRef.current();
        },
      },
    });
  };
  // Starting a passkey attempt also cancels the pending Ring request. Always regenerate it when the
  // attempt did not sign in — even if the previous load was still flagged loading — so the deep link
  // and QR keep working. When the passkey step itself failed, offer the deep link only after a fresh
  // URL actually succeeded and this screen is still mounted; the tap on the toast is a fresh gesture,
  // so the app opens without a redirect the user did not ask for.
  const handlePasskeyAttemptSettled = (result: PasskeyAttemptResult) => {
    const hintId = ++passkeyHintAttemptRef.current;
    if (result === 'session' || result === 'superseded') {
      dismissPasskeyHint();
      return;
    }
    if (result !== 'failed' && result !== 'passkey-failed') return;
    const regenerated = fetchUrl();
    if (result === 'passkey-failed') {
      void regenerated.then(
        (ready) => {
          if (!ready || !isMountedRef.current || passkeyHintAttemptRef.current !== hintId) return;
          showPasskeyHint();
        },
        () => undefined,
      );
    }
  };
  useEffect(() => {
    openRingRef.current = onAuthorizeClick;
    resetPasskeyReadyRef.current = resetPasskeyReady;
    isCompetingMethodLockedRef.current = isCompetingMethodLocked;
    handlePasskeyAttemptSettledRef.current = handlePasskeyAttemptSettled;
  });
  const handleStartPasskeyAuth = () => {
    passkeyHintAttemptRef.current += 1;
    dismissPasskeyHint();
    startPasskeyAuth();
  };
  const handleDeepLinkRingClick = () => {
    passkeyHintAttemptRef.current += 1;
    dismissPasskeyHint();
    onAuthorizeClick();
  };
  const handleStartPassportAuth = () => {
    passkeyHintAttemptRef.current += 1;
    dismissPasskeyHint();
    startPassportAuth();
  };
  const handleAuthorizeBitkitClick = () => {
    passkeyHintAttemptRef.current += 1;
    dismissPasskeyHint();
    onAuthorizeBitkitClick();
  };
  const mobileAuthorizeContent =
    isLoading || isOpeningRing ? (
      <>
        <Loader2 className="size-5 animate-spin" />
        <Typography as="span" overrideDefaults aria-live="polite">
          {isOpeningRing ? ui('openingPubkyRing') : ui('generating')}
        </Typography>
      </>
    ) : isExpired ? (
      <>
        <RefreshCw className="size-5" />
        {ui('clickToReload')}
      </>
    ) : (
      <>
        <PubkyIcon className="size-5 text-foreground [&_path]:fill-current" aria-hidden="true" />
        {ui('continueWithPubkyRing')}
      </>
    );

  // Show progress steps once auth URL is resolved
  if (authUrlResolved) {
    return (
      <Container size="container" className="flex flex-col">
        <SignInProgressHeader />
        <ContentCard layout="column">
          <SignInProgress />
        </ContentCard>
      </Container>
    );
  }
  const qrButton = (
    <AuthQrCopyButton
      url={url}
      isLoading={isLoading}
      isExpired={isExpired}
      onCopy={copyAuthUrl}
      onReload={fetchUrl}
      reloadAriaLabel={authQrCopyButtonText('reloadSignIn')}
      disabled={isCompetingMethodLocked}
    />
  );

  const deepLinkRingButton = (
    <Button
      className="w-full border-0 leading-5"
      variant={ButtonVariant.SECONDARY}
      size="lg"
      onClick={handleDeepLinkRingClick}
      disabled={isLoading || isOpeningRing || isCompetingMethodLocked || (!url && !isExpired)}
      aria-busy={isLoading || isOpeningRing}
      data-testid="button"
    >
      {mobileAuthorizeContent}
    </Button>
  );

  // Pubky Ring as the OS passkey provider (pubky-ring docs/passkey-provider/PLAN.md). Shown first
  // only once Ring has reported passkey readiness on this device (`ready`). Backing out or a miss
  // leaves `ready` intact and offers a persistent fallback toast; tapping Open clears `ready` back
  // to unset before opening the deep link so `pkh=1` is appended and Ring re-confirms readiness.
  const passkeyRingButton = (
    <Button
      className="w-full border-0 leading-5"
      variant={ButtonVariant.SECONDARY}
      size="lg"
      onClick={passkeyNeedsTap ? continuePasskeyAuth : handleStartPasskeyAuth}
      disabled={isPasskeyWaiting || isOpeningRing || isRingLocked}
      aria-busy={isPasskeyWaiting || isOpeningRing}
      data-testid="passkey-ring-button"
    >
      {isPasskeyWaiting || isOpeningRing ? (
        <>
          <Loader2 className="size-5 animate-spin" />
          <Typography as="span" overrideDefaults aria-live="polite">
            {isOpeningRing ? ui('openingPubkyRing') : ui('waitingForPubkyRing')}
          </Typography>
        </>
      ) : (
        <>
          <PubkyIcon className="size-5 text-foreground [&_path]:fill-current" aria-hidden="true" />
          {passkeyNeedsTap ? ui('tapToOpenPasskeys') : ui('continueWithPubkyRing')}
        </>
      )}
    </Button>
  );

  // Only passkey-ready devices try passkey first; everyone else gets the direct deep link unchanged.
  const mobileRingButton = isPasskeyReady ? passkeyRingButton : deepLinkRingButton;

  const mobileBitkitButton = (
    <Button
      className="w-full border-0 leading-5"
      variant={ButtonVariant.SECONDARY}
      size="lg"
      onClick={handleAuthorizeBitkitClick}
      disabled={isLoading || isOpeningBitkit || isCompetingMethodLocked || (!url && !isExpired)}
      aria-busy={isLoading || isOpeningBitkit}
    >
      {isLoading || isOpeningBitkit ? (
        <>
          <Loader2 className="size-5 animate-spin" />
          <Typography as="span" overrideDefaults aria-live="polite">
            {isOpeningBitkit ? ui('openingBitkit') : ui('generating')}
          </Typography>
        </>
      ) : isExpired && !isPasskeyPending ? (
        <>
          <RefreshCw className="size-5" />
          {ui('clickToReload')}
        </>
      ) : (
        <>
          <Bitkit className="size-5 translate-y-px" aria-hidden="true" />
          {ui('continueWithBitkit')}
        </>
      )}
    </Button>
  );

  return (
    <>
      <Container size="container" className="hidden md:flex">
        <SignInHeader isPassportEnabled={isPassportEnabled} />
        {isPassportEnabled ? (
          <Container className="flex-row items-stretch gap-6" data-testid="sign-in-methods">
            <IllustratedCard
              data-testid="sign-in-ring-card"
              className="flex-1 rounded-md"
              visual={
                <Image
                  priority
                  src="/images/keyring.webp"
                  alt={ui('limePubkyKeyringRepresentingKeysYouControl')}
                  width={192}
                  height={192}
                  className="size-48"
                />
              }
            >
              <Container className="gap-3">
                <Typography as="h3" size="lg" className="leading-8">
                  {productText('sovereignSecure')}
                </Typography>
                <Typography as="p" className="leading-6 text-secondary-foreground/80">
                  {ui.rich('scanWithSigners', {
                    ring: (text) => <span className="text-brand">{text}</span>,
                    bitkit: (text) => <span className="text-brand">{text}</span>,
                  })}
                </Typography>
              </Container>
              {qrButton}
            </IllustratedCard>
            <PassportMethodCard
              onContinue={handleStartPassportAuth}
              isPending={isPassportPending}
              disabled={isPasskeyPending}
            />
          </Container>
        ) : (
          <BalancedQrCard
            data-testid="sign-in-qr-card"
            illustration={
              <Image
                priority
                src="/images/scan.webp"
                alt={ui('pubkyRingPhoneScanningAQrCode')}
                width={192}
                height={192}
                className="size-48"
              />
            }
          >
            {qrButton}
          </BalancedQrCard>
        )}
      </Container>

      {/** Mobile view */}
      <Container size="container" className="md:hidden">
        <SignInHeader isPassportEnabled={isPassportEnabled} />
        {isPassportEnabled ? (
          <Container className="gap-6" data-testid="sign-in-methods-mobile">
            <Container className="gap-4 rounded-md bg-card p-6" data-testid="sign-in-sovereign-card-mobile">
              <Typography as="h3" className="text-xl leading-7 font-bold">
                {productText('sovereignSecure')}
              </Typography>
              {mobileRingButton}
              {mobileBitkitButton}
            </Container>
            <PassportMethodSection
              onContinue={handleStartPassportAuth}
              isPending={isPassportPending}
              disabled={isPasskeyPending}
            />
          </Container>
        ) : (
          <ContentCard layout="column">
            <Container className="flex-col items-center justify-center gap-6">
              <Image src="/images/logo-pubky-ring.svg" alt={ui('pubkyRing')} width={137} height={30} />
              {mobileRingButton}
              {mobileBitkitButton}
            </Container>
          </ContentCard>
        )}
      </Container>
    </>
  );
};
export const SignInFooter = () => {
  const ui = useTranslations('SignIn');
  const authUrlResolved = useSignInStore((state) => state.authUrlResolved);
  if (authUrlResolved) return null;
  return (
    <FooterLinks className="py-6">
      {ui.rich('importRecoveryForSignIn', {
        ring: (text) => (
          <Link href="https://pubkyring.app/" target="_blank" rel="noopener noreferrer">
            {text}
          </Link>
        ),
      })}
    </FooterLinks>
  );
};
export const SignInHeader = ({ isPassportEnabled = false }: { isPassportEnabled?: boolean }) => {
  const ui = useTranslations('SignIn');
  return (
    <PageHeader className="pt-0 md:pt-2">
      <PageTitle size="large">
        {ui.rich('signInTitle', { brand: (text) => <span className="block text-brand md:inline">{text}</span> })}
      </PageTitle>
      <PageSubtitle className="hidden md:block">
        {isPassportEnabled
          ? ui('chooseYourPreferredMethodToSignIn')
          : ui.rich('authorizeWithSigners', {
              ring: (text) => <span className="text-brand">{text}</span>,
              bitkit: (text) => <span className="text-brand">{text}</span>,
            })}
      </PageSubtitle>
    </PageHeader>
  );
};
const SignInProgressHeader = () => {
  const ui = useTranslations('SignIn');
  return (
    <PageHeader>
      <Logo className="py-6 lg:hidden" />
      <PageTitle size="large">{ui('signingIn')}</PageTitle>
      <PageSubtitle>{ui('pleaseWaitWhileYourPubkyExperienceLoads')}</PageSubtitle>
    </PageHeader>
  );
};
