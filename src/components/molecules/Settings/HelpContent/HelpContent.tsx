'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FileText, HelpCircle, LockKeyhole, MessageCircle, MessageSquare, Send } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { LEGAL_ROUTES } from '@/app/routes';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Heading } from '@/atoms/Heading/Heading';
import { Typography } from '@/atoms/Typography/Typography';
import { BROWSER_KEY_DELETION_DATE } from '@/config/auth';
import { HAS_APP_SERVER } from '@/libs/static-export/appServer';
import { DialogFeedback } from '@/organisms/DialogFeedback/DialogFeedback';
import { FAQAccordion } from '../../FAQAccordion/FAQAccordion';
import type { FAQAccordionItem } from '../../FAQAccordion/FAQAccordion.types';
import { SettingsDivider } from '../SettingsDivider/SettingsDivider';
import { SUPPORT_LINKS } from './HelpContent.constants';

export function HelpContent() {
  const ui = useTranslations('HelpContent');
  const [isFeedbackDialogOpen, setIsFeedbackDialogOpen] = useState(false);
  const handleUserGuideClick = () => {
    window.open(SUPPORT_LINKS.userGuide, '_blank', 'noopener,noreferrer');
  };
  const handleSupportClick = () => {
    window.open(SUPPORT_LINKS.telegram, '_blank', 'noopener,noreferrer');
  };
  const handleFeedbackClick = () => {
    setIsFeedbackDialogOpen(true);
  };

  const faqSections = [
    {
      id: 'onboarding',
      title: ui('1GettingStartedOnboarding'),
      questions: [
        {
          id: '1',
          question: ui('howDoIUsePubkyRingWithThe'),
          answer: ui('firstCreateYourKeypairInThePubkyRing'),
        },
        {
          id: '2',
          question: ui('whyDoesLoginSometimesFailWhenUsingThe'),
          answer: ui('privacyBrowserJit'),
        },
      ] as FAQAccordionItem[],
    },
    {
      id: 'backup',
      title: ui('2BackupsAccountRecovery'),
      questions: [
        {
          id: '3',
          question: ui('howCanIRestoreMyAccount'),
          answer: ui('ifYouSignedUpWithPubkyRingSign', { date: BROWSER_KEY_DELETION_DATE }),
        },
        {
          id: '4',
          question: ui('canIRestoreMyPubkyAccountOnAnother'),
          answer: ui('yesSignInWithPubkyRingOnThe'),
        },
        {
          id: '5',
          question: ui('canIConvertASeedPhraseIntoA'),
          answer: ui('notYetThisFunctionalityIsPlannedForA'),
        },
        {
          id: '6',
          question: ui('iBackedUpMyAccountButCanT'),
          answer: ui('someOperatingSystemsMayRenameThePkarrFile'),
        },
        {
          id: '7',
          question: ui('iDownloadedATxtFileInsteadOfA'),
          answer: ui('thisHappensIfYouChoseTheMnemonicSeed'),
        },
        {
          id: '8',
          question: ui('iMissedDownloadingTheRecoveryFileCanI'),
          answer: ui('currentlyBackupsCanOnlyBeCreatedOnceVia'),
        },
      ] as FAQAccordionItem[],
    },
    {
      id: 'profile',
      title: ui('3ProfileSocialFeatures'),
      questions: [
        {
          id: '9',
          question: ui('howCanIUpdateMyProfileInformation'),
          answer: ui('clickYourAvatarTopRightCornerThenClick'),
        },
        {
          id: '10',
          question: ui('howCanIDeleteMyPost'),
          answer: ui('hoverOverTheThreeDotsOnThePost'),
        },
        {
          id: '11',
          question: ui('howDoIMuteSomeone'),
          answer: ui('goToTheirProfileClickTheThreeDots'),
        },
      ] as FAQAccordionItem[],
    },
    {
      id: 'pubky',
      title: ui('4HowPubkyAppWorks'),
      questions: [
        {
          id: '12',
          question: ui('howIsPubkyDifferentFromOtherSocialMedia'),
          answer: ui('pubkyIsBuiltForSelfSovereignDecentralizedSocial'),
        },
        {
          id: '13',
          question: ui('howDoesPubkyDifferFromNostr'),
          answer: ui('pubkyUsesEd25519KeysForCompatibilityAndAvoids'),
        },
      ] as FAQAccordionItem[],
    },
  ];
  return (
    <Container overrideDefaults className="flex w-full flex-col items-start gap-10">
      {/* FAQ Section */}
      <Container overrideDefaults className="flex w-full flex-col items-start gap-6">
        <Container overrideDefaults className="inline-flex items-center gap-3">
          <HelpCircle size={24} />
          <Heading level={2} size="lg" className="leading-8">
            {ui('faq')}
          </Heading>
        </Container>
        <Typography as="p" overrideDefaults className="text-base leading-6 font-medium text-secondary-foreground">
          {ui('frequentlyAskedQuestionsFromPubkyUsers')}
        </Typography>

        <Container overrideDefaults className="flex w-full flex-col items-start gap-6">
          {faqSections.map((section) => (
            <Container key={section.id} overrideDefaults className="flex w-full flex-col items-start gap-6">
              <Heading level={4} size="md" className="leading-7 font-bold">
                {section.title}
              </Heading>
              <FAQAccordion items={section.questions} className="w-full gap-3" />
            </Container>
          ))}
        </Container>
      </Container>

      <SettingsDivider />

      {/* Feedback is sent through the app server, which the static export does not have. */}
      {HAS_APP_SERVER && (
        <>
          {/* Feedback Section - Mobile only (hidden on lg screens where sidebar is visible) */}
          <Container overrideDefaults className="flex w-full flex-col items-start gap-6 lg:hidden">
            <Container overrideDefaults className="inline-flex items-center gap-3">
              <MessageSquare size={24} />
              <Heading level={2} size="lg" className="leading-8">
                {ui('feedback')}
              </Heading>
            </Container>
            <Typography as="p" overrideDefaults className="text-base leading-6 font-medium text-secondary-foreground">
              {ui('weDLoveToHearYourThoughtsOn')}
            </Typography>
            <Button id="feedback-btn" variant="secondary" size="default" onClick={handleFeedbackClick}>
              <Send size={16} />
              {ui('sendFeedback')}
            </Button>
          </Container>

          <Container overrideDefaults className="w-full lg:hidden">
            <SettingsDivider />
          </Container>
        </>
      )}

      {/* User Guide Section */}
      <Container overrideDefaults className="flex w-full flex-col items-start gap-6">
        <Container overrideDefaults className="inline-flex items-center gap-3">
          <FileText size={24} />
          <Heading level={2} size="lg" className="leading-8">
            {ui('userGuide')}
          </Heading>
        </Container>
        <Typography as="p" overrideDefaults className="text-base leading-6 font-medium text-secondary-foreground">
          {ui('thePubkyUserGuideWillHelpYouNavigate')}
        </Typography>
        <Button id="user-guide-btn" variant="secondary" size="default" onClick={handleUserGuideClick}>
          <FileText size={16} />
          {ui('userGuide2')}
        </Button>
      </Container>

      <SettingsDivider />

      {/* Support Section */}
      <Container overrideDefaults className="flex w-full flex-col items-start gap-6">
        <Container overrideDefaults className="inline-flex items-center gap-3">
          <MessageCircle size={24} />
          <Heading level={2} size="lg" className="leading-8">
            {ui('support')}
          </Heading>
        </Container>
        <Typography as="p" overrideDefaults className="text-base leading-6 font-medium text-secondary-foreground">
          {ui('cannotFindTheAnswerYouReLookingFor')}
        </Typography>
        <Button id="support-btn" variant="secondary" size="default" onClick={handleSupportClick}>
          <Send size={16} />
          {ui('supportTelegram')}
        </Button>
      </Container>

      {/* Terms of Service & Privacy - Mobile only (hidden on lg screens where sidebar is visible) */}
      <Container overrideDefaults className="flex w-full flex-col items-start gap-6 lg:hidden">
        <SettingsDivider />
        <Container overrideDefaults className="flex w-full flex-col items-start gap-6">
          <Container overrideDefaults className="inline-flex items-center gap-3">
            <LockKeyhole size={24} />
            <Heading level={2} size="lg" className="leading-8">
              {ui('termsOfServicePrivacy')}
            </Heading>
          </Container>
          <Typography as="p" overrideDefaults className="text-base leading-6 font-medium text-secondary-foreground">
            {ui('pleaseReadOurTermsCarefully')}
          </Typography>
          <Container overrideDefaults className="flex flex-wrap gap-2">
            <Button id="tos-btn" variant="secondary" size="default" asChild>
              <Link href={LEGAL_ROUTES.TERMS_OF_USE}>
                <FileText size={16} />
                {ui('termsOfService')}
              </Link>
            </Button>
            <Button id="privacy-btn" variant="secondary" size="default" asChild>
              <Link href={LEGAL_ROUTES.PRIVACY_POLICY}>
                <LockKeyhole size={16} />
                {ui('privacyPolicy')}
              </Link>
            </Button>
          </Container>
        </Container>
      </Container>

      {/* Feedback Dialog */}
      <DialogFeedback open={isFeedbackDialogOpen} onOpenChange={setIsFeedbackDialogOpen} />
    </Container>
  );
}
