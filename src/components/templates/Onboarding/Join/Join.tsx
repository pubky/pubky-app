'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ONBOARDING_ROUTES } from '@/app/routes';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Image } from '@/atoms/Image/Image';
import { PageHeader } from '@/atoms/PageHeader/PageHeader';
import { PageSubtitle } from '@/atoms/PageSubtitle/PageSubtitle';
import { Typography } from '@/atoms/Typography/Typography';
import { usePassportAuth } from '@/hooks/usePassportAuth/usePassportAuth';
import { usePassportEligibility } from '@/hooks/usePassportEligibility/usePassportEligibility';
import { HumanFooter } from '@/molecules/HumanFooter/HumanFooter';
import { IllustratedCard } from '@/molecules/IllustratedCard/IllustratedCard';
import { OnboardingLayout } from '@/molecules/OnboardingLayout/OnboardingLayout';
import { PageTitle } from '@/molecules/Page/Page';
import { PassportMethodCard, PassportMethodSection } from '@/organisms/PassportMethodCard/PassportMethodCard';

/**
 * Sign-up step 1 when Pubky Passport is available: choose between managing your own keys (the
 * existing fair-access flow) and "Continue with Google" (Passport creates the identity and signs
 * it up through Homegate, so the fair-access step is skipped).
 *
 * Eligibility is resolved after mount. While pending, the shell renders without the Google option;
 * once resolved as disabled the page replaces itself with the fair-access step.
 */
export function Join() {
  const productText = useTranslations('ProductCopy');
  const ui = useTranslations('Join');
  const router = useRouter();
  const eligibility = usePassportEligibility();
  const { startPassportAuth, isPending } = usePassportAuth();

  useEffect(() => {
    if (eligibility === 'disabled') router.replace(ONBOARDING_ROUTES.HUMAN);
  }, [eligibility, router]);

  const isPassportEnabled = eligibility === 'enabled';

  const manageOwnKeysButton = (
    <Button
      type="button"
      variant={ButtonVariant.SECONDARY}
      size="lg"
      className="h-15 w-full border-0 leading-5"
      onClick={() => router.push(ONBOARDING_ROUTES.HUMAN)}
      disabled={isPending}
      data-testid="join-manage-own-keys"
    >
      <KeyRound className="size-4" />
      {productText('manageYourOwnKeys')}
    </Button>
  );

  return (
    <OnboardingLayout testId="join-content" className="pt-0 md:pt-4">
      <PageHeader className="pt-0 md:pt-2">
        <PageTitle size="large">
          {ui.rich('title', { accent: (chunks) => <span className="block text-brand md:inline">{chunks}</span> })}
        </PageTitle>
        <PageSubtitle className="hidden md:block">{ui('howWouldYouLikeToCreateYourPubky')}</PageSubtitle>
      </PageHeader>

      {/* Desktop: two method cards side by side */}
      <Container className="hidden gap-6 md:flex md:flex-row md:items-stretch" data-testid="join-methods">
        <IllustratedCard
          data-testid="join-sovereign-card"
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
              {productText('takeFullControlOfYourPubky')}
            </Typography>
          </Container>
          {manageOwnKeysButton}
        </IllustratedCard>
        {isPassportEnabled && <PassportMethodCard onContinue={startPassportAuth} isPending={isPending} />}
      </Container>

      {/* Mobile: compact method cards */}
      <Container className="gap-6 md:hidden" data-testid="join-methods-mobile">
        <Container className="gap-4 rounded-md bg-card p-6" data-testid="join-sovereign-card-mobile">
          <Typography as="h3" className="text-xl leading-7 font-bold">
            {productText('sovereignSecure')}
          </Typography>
          {manageOwnKeysButton}
        </Container>
        {isPassportEnabled && <PassportMethodSection onContinue={startPassportAuth} isPending={isPending} />}
      </Container>

      <HumanFooter variant="inline" showBranding />
    </OnboardingLayout>
  );
}
