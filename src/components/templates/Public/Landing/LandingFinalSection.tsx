'use client';

import { useRouter } from 'next/navigation';
import { UserRoundPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { FooterLinks } from '@/atoms/FooterLinks/FooterLinks';
import { Heading } from '@/atoms/Heading/Heading';
import { CONTENT_GUTTER_CLASS } from '@/config/layoutClasses';
import { useJoinRoute } from '@/hooks/useJoinRoute/useJoinRoute';
import { cn } from '@/libs/utils/utils';
import { HomeBrandFooter } from '@/molecules/Home/Home';
import { AccountAgreement, PubkyAttribution } from '@/molecules/HumanFooter/AccountLegalCopy';
import { Logo } from '@/molecules/Logo/Logo';
import { LANDING_FINAL_SECTION_ID } from './Landing.constants';

export function LandingFinalSection() {
  const ui = useTranslations('LandingFinalSection');
  const router = useRouter();
  const joinRoute = useJoinRoute();

  const handleJoin = () => {
    router.push(joinRoute);
  };

  return (
    <section id={LANDING_FINAL_SECTION_ID} className="relative z-0 flex min-h-svh items-center py-10 sm:py-20">
      <Container size="container" className={cn('items-center gap-8 text-center', CONTENT_GUTTER_CLASS)}>
        <Heading level={2} size="xl" className="max-w-[820px] text-5xl sm:text-7xl">
          {ui('enterThe') + ' '}
          <span className="block">
            <span className="text-brand">{ui('freedomWeb')}</span>
            {'.'}
          </span>
        </Heading>
        <Button variant="brand" size="lg" className="px-10" onClick={handleJoin}>
          <UserRoundPlus className="mr-2 h-4 w-4" />
          {ui('joinNow')}
        </Button>
        <Logo noLink width={151} height={50} />
        <FooterLinks className="max-w-xl text-center [&_a]:no-underline">
          <AccountAgreement /> <PubkyAttribution linkClassName="font-semibold" />
        </FooterLinks>
        <HomeBrandFooter />
      </Container>
    </section>
  );
}
