'use client';

import { useRef } from 'react';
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
import { usePassportAuth } from '@/hooks/usePassportAuth/usePassportAuth';
import type { PassportAttemptSettledEvent } from '@/hooks/usePassportAuth/usePassportAuth.types';
import { usePassportEligibility } from '@/hooks/usePassportEligibility/usePassportEligibility';
import { Bitkit, PubkyIcon } from '@/icons';
import { cn } from '@/libs/utils/utils';
import { AuthQrCopyButton } from '@/molecules/AuthQrCopyButton/AuthQrCopyButton';
import { BalancedQrCard } from '@/molecules/BalancedQrCard/BalancedQrCard';
import { ContentCard } from '@/molecules/Content/Content';
import { IllustratedCard } from '@/molecules/IllustratedCard/IllustratedCard';
import { Logo } from '@/molecules/Logo/Logo';
import { PageTitle } from '@/molecules/Page/Page';
import { PassportMethodCard, PassportMethodSection } from '@/organisms/PassportMethodCard/PassportMethodCard';
import { useSignInStore } from '@/stores/signIn/signIn.store';
import type { SignInState } from '@/stores/signIn/signIn.types';

// Step configuration for the progress display
const SIGN_IN_STEPS = [
  {
    key: 'profileChecked',
    label: 'Verifying account',
  },
  {
    key: 'bootstrapFetched',
    label: 'Loading your data',
  },
  {
    key: 'dataPersisted',
    label: 'Building your feed',
  },
  {
    key: 'homeserverSynced',
    label: 'Syncing settings',
  },
] as const;
type StepKey = (typeof SIGN_IN_STEPS)[number]['key'];
type StepStatus = 'completed' | 'running' | 'pending';
const getStepStatus = (stepKey: StepKey, state: SignInState): StepStatus => {
  if (state[stepKey]) return 'completed';

  // Find the first false step (currently running)
  const firstPendingKey = SIGN_IN_STEPS.find((step) => !state[step.key])?.key;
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
  const state = useSignInStore();
  return (
    <Container className="items-start justify-center">
      <div className="flex w-full max-w-sm flex-col gap-4">
        {SIGN_IN_STEPS.map((step) => {
          const status = getStepStatus(step.key, state);
          return (
            <div key={step.key} className="flex items-center gap-3">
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
                {step.label}
              </Typography>
            </div>
          );
        })}
      </div>
    </Container>
  );
};
export const SignInContent = () => {
  const productText = useTranslations('ProductCopy');
  const ui = useTranslations('SignIn');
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
  } = useMobileAuth();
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
  const isRingLocked = isPassportPending;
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
      reloadAriaLabel={'Reload sign-in QR code'}
      disabled={isRingLocked}
    />
  );

  const mobileRingButton = (
    <Button
      className="w-full border-0 leading-5"
      variant={ButtonVariant.SECONDARY}
      size="lg"
      onClick={onAuthorizeClick}
      disabled={isLoading || isOpeningRing || isRingLocked || (!url && !isExpired)}
      aria-busy={isLoading || isOpeningRing}
      data-testid="button"
    >
      {mobileAuthorizeContent}
    </Button>
  );

  const mobileBitkitButton = (
    <Button
      className="w-full border-0 leading-5"
      variant={ButtonVariant.SECONDARY}
      size="lg"
      onClick={onAuthorizeBitkitClick}
      disabled={isLoading || isOpeningBitkit || isRingLocked || (!url && !isExpired)}
      aria-busy={isLoading || isOpeningBitkit}
    >
      {isLoading || isOpeningBitkit ? (
        <>
          <Loader2 className="size-5 animate-spin" />
          <Typography as="span" overrideDefaults aria-live="polite">
            {isOpeningBitkit ? ui('openingBitkit') : ui('generating')}
          </Typography>
        </>
      ) : isExpired ? (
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
                  {ui('scanWith') + ' '}
                  <span className="text-brand">{ui('pubkyRing')}</span>
                  {' ' + ui('or') + ' '}
                  <span className="text-brand">{ui('bitkit')}</span>
                  {'.'}
                </Typography>
              </Container>
              {qrButton}
            </IllustratedCard>
            <PassportMethodCard onContinue={startPassportAuth} isPending={isPassportPending} />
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
            <PassportMethodSection onContinue={startPassportAuth} isPending={isPassportPending} />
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
      {ui('haveARecoveryPhraseOrEncryptedFileImport') + ' '}
      <Link href="https://pubkyring.app/" target="_blank" rel="noopener noreferrer">
        {ui('pubkyRing')}
      </Link>
      {' ' + ui('toSignInSecurely')}
    </FooterLinks>
  );
};
export const SignInHeader = ({ isPassportEnabled = false }: { isPassportEnabled?: boolean }) => {
  const ui = useTranslations('SignIn');
  return (
    <PageHeader className="pt-0 md:pt-2">
      <PageTitle size="large">
        {ui('signInTo') + ' '}
        <span className="block text-brand md:inline">{ui('pubky')}</span>
      </PageTitle>
      <PageSubtitle className="hidden md:block">
        {isPassportEnabled ? (
          ui('chooseYourPreferredMethodToSignIn')
        ) : (
          <>
            {ui('authorizeWith') + ' '}
            <span className="text-brand">{ui('pubkyRing')}</span>
            {' ' + ui('or') + ' '}
            <span className="text-brand">{ui('bitkit')}</span>
            {' ' + ui('toSignIn')}
          </>
        )}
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
