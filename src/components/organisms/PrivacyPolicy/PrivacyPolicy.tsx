import { useTranslations } from 'next-intl';
import { LEGAL_ENTITY_NAME } from '@/config/legal';
import { LegalDocument, LegalLink, LegalList, LegalParagraph } from '@/organisms/LegalDocument/LegalDocument';
import type { LegalSection } from '@/organisms/LegalDocument/LegalDocument.types';

const EMAIL_PRIVACY_URL = 'mailto:privacy@synonym.to';

function getSections(t: ReturnType<typeof useTranslations>): LegalSection[] {
  return [
    {
      id: 'scope',
      title: t('scopeText1'),
      content: (
        <>
          <LegalParagraph>{t('scopeText2Rich', { entity: LEGAL_ENTITY_NAME })}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'policy-summary',
      title: t('policySummaryText1'),
      content: (
        <>
          <LegalParagraph>{t('policySummaryText2Rich', { entity: LEGAL_ENTITY_NAME })}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'notice-at-collection',
      title: t('noticeAtCollectionText1'),
      content: (
        <>
          <LegalParagraph>{t('noticeAtCollectionText2')}</LegalParagraph>
          <LegalParagraph>{t('noticeAtCollectionText3')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'types-of-information',
      title: t('typesOfInformationText1'),
      content: (
        <>
          <LegalParagraph>{t('typesOfInformationText2')}</LegalParagraph>
          <LegalList>
            <li>{t.rich('typesOfInformationText3Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('typesOfInformationText5Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('typesOfInformationText7Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('typesOfInformationText9Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('typesOfInformationText11Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('typesOfInformationText13Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('typesOfInformationText15Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('typesOfInformationText17Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('typesOfInformationText19Rich', { b: (text) => <strong>{text}</strong> })}</li>
          </LegalList>
        </>
      ),
    },
    {
      id: 'legal-basis',
      title: t('legalBasisText1'),
      content: (
        <>
          <LegalParagraph>{t('legalBasisText2')}</LegalParagraph>
          <LegalList>
            <li>{t.rich('legalBasisText3Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('legalBasisText5Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('legalBasisText7Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('legalBasisText9Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('legalBasisText11Rich', { b: (text) => <strong>{text}</strong> })}</li>
          </LegalList>
        </>
      ),
    },
    {
      id: 'how-we-collect',
      title: t('howWeCollectText1'),
      content: (
        <>
          <LegalParagraph>{t('howWeCollectText2')}</LegalParagraph>
          <LegalList>
            <li>{t.rich('howWeCollectText3Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('howWeCollectText5Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('howWeCollectText7Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('howWeCollectText9Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('howWeCollectText11Rich', { b: (text) => <strong>{text}</strong> })}</li>
          </LegalList>
        </>
      ),
    },
    {
      id: 'how-we-use',
      title: t('howWeUseText1'),
      content: (
        <>
          <LegalParagraph>{t('howWeUseText2')}</LegalParagraph>
          <LegalList>
            <li>{t.rich('howWeUseText3Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('howWeUseText5Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('howWeUseText7Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('howWeUseText9Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>
              <strong>{t('howWeUseText11')}</strong>
            </li>
          </LegalList>
        </>
      ),
    },
    {
      id: 'human-verification',
      title: t('humanVerificationText1'),
      content: (
        <>
          <LegalParagraph>{t('humanVerificationText2')}</LegalParagraph>
        </>
      ),
      subsections: [
        {
          id: 'sms-verification',
          title: t('smsVerificationText1'),
          content: (
            <>
              <LegalParagraph>{t('smsVerificationText2')}</LegalParagraph>
              <LegalList>
                <li>{t('smsVerificationText3')}</li>
                <li>{t('smsVerificationText4')}</li>
                <li>{t('smsVerificationText5')}</li>
                <li>{t('smsVerificationText6')}</li>
              </LegalList>
              <LegalParagraph>{t('smsVerificationText7')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'lightning-payment-verification',
          title: t('lightningPaymentVerificationText1'),
          content: (
            <>
              <LegalParagraph>{t('lightningPaymentVerificationText2')}</LegalParagraph>
              <LegalList>
                <li>{t('lightningPaymentVerificationText3')}</li>
                <li>{t('lightningPaymentVerificationText4')}</li>
                <li>{t('lightningPaymentVerificationText5')}</li>
              </LegalList>
              <LegalParagraph>{t('lightningPaymentVerificationText6')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'invite-code-verification',
          title: t('inviteCodeVerificationText1'),
          content: (
            <>
              <LegalParagraph>{t('inviteCodeVerificationText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'local-storage',
          title: t('localStorageText1'),
          content: (
            <>
              <LegalParagraph>{t('localStorageText2')}</LegalParagraph>
              <LegalList>
                <li>{t('localStorageText3')}</li>
                <li>{t('localStorageText4')}</li>
                <li>{t('localStorageText5')}</li>
                <li>{t('localStorageText6')}</li>
                <li>{t('localStorageText7')}</li>
                <li>{t('localStorageText8')}</li>
              </LegalList>
              <LegalParagraph>{t('localStorageText9')}</LegalParagraph>
              <LegalParagraph>{t('localStorageMobile')}</LegalParagraph>
            </>
          ),
        },
      ],
    },
    {
      id: 'how-we-share',
      title: t('howWeShareText1'),
      content: (
        <>
          <LegalParagraph>{t('howWeShareText2')}</LegalParagraph>
          <LegalList>
            <li>{t.rich('howWeShareText3Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('howWeShareText5Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('howWeShareText7Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('howWeShareText9Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('howWeShareText11Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>
              <strong>{t('howWeShareText13')}</strong>
            </li>
            <li>
              <strong>{t('howWeUseText11')}</strong>
            </li>
            <li>{t.rich('howWeShareAppStoresRich', { b: (text) => <strong>{text}</strong> })}</li>
          </LegalList>
        </>
      ),
    },
    {
      id: 'children',
      title: t('childrenText1'),
      content: (
        <>
          <LegalParagraph>
            {t.rich('childrenText2Rich', {
              email: (text) => <LegalLink href={EMAIL_PRIVACY_URL}>{text}</LegalLink>,
              link: (text) => (
                <LegalLink
                  target="_blank"
                  href="https://www.consumer.ftc.gov/articles/0031-protecting-your-childs-privacy-online"
                >
                  {text}
                </LegalLink>
              ),
            })}
          </LegalParagraph>
        </>
      ),
    },
    {
      id: 'choices',
      title: t('choicesText1'),
      content: (
        <>
          <LegalParagraph>{t('choicesText2')}</LegalParagraph>
        </>
      ),
      subsections: [
        {
          id: 'sms-messages',
          title: t('smsMessagesText1'),
          content: (
            <>
              <LegalParagraph>{t('smsMessagesText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'cookies',
          title: t('cookiesText1'),
          content: (
            <>
              <LegalList>
                <li>
                  {t.rich('cookiesText2Rich', {
                    b: (text) => <strong>{text}</strong>,
                    link: (text) => (
                      <LegalLink
                        target="_blank"
                        href="https://www.networkadvertising.org/understanding-online-advertising/what-are-my-options"
                      >
                        {text}
                      </LegalLink>
                    ),
                  })}
                </li>
              </LegalList>
            </>
          ),
        },
        {
          id: 'do-not-track',
          title: t('doNotTrackText1'),
          content: (
            <>
              <LegalList>
                <li>{t.rich('doNotTrackText2Rich', { b: (text) => <strong>{text}</strong> })}</li>
                <li>{t('doNotTrackText4')}</li>
              </LegalList>
            </>
          ),
        },
      ],
    },
    {
      id: 'your-privacy-rights',
      title: t('yourPrivacyRightsText1'),
      content: (
        <>
          <LegalParagraph>{t('yourPrivacyRightsText2')}</LegalParagraph>
          <LegalList>
            <li>{t.rich('yourPrivacyRightsText3Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('yourPrivacyRightsText5Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('yourPrivacyRightsText7Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('yourPrivacyRightsText9Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('yourPrivacyRightsText11Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('yourPrivacyRightsText13Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('yourPrivacyRightsText15Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('yourPrivacyRightsText17Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('yourPrivacyRightsText19Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('yourPrivacyRightsText21Rich', { b: (text) => <strong>{text}</strong> })}</li>
            <li>{t.rich('yourPrivacyRightsText24Rich', { b: (text) => <strong>{text}</strong> })}</li>
          </LegalList>
          <LegalParagraph>{t('yourPrivacyRightsText26')}</LegalParagraph>
          <LegalParagraph>{t('yourPrivacyRightsText27')}</LegalParagraph>
          <LegalParagraph>
            {t.rich('yourPrivacyRightsText28Rich', {
              email: (text) => <LegalLink href={EMAIL_PRIVACY_URL}>{text}</LegalLink>,
            })}
          </LegalParagraph>
          <LegalParagraph>{t('yourPrivacyRightsText31')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'security',
      title: t('securityText1'),
      content: (
        <>
          <LegalParagraph>{t('securityText2')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'storage-and-transfer',
      title: t('storageAndTransferText1'),
      content: (
        <>
          <LegalParagraph>{t('storageAndTransferText2')}</LegalParagraph>
          <LegalParagraph>{t('storageAndTransferText3')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'links',
      title: t('linksText1'),
      content: (
        <>
          <LegalParagraph>{t('linksText2')}</LegalParagraph>
          <LegalParagraph>{t('linksText3')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'contact',
      title: t('contactText1'),
      content: (
        <>
          <LegalParagraph>
            {t.rich('contactText2Rich', { email: (text) => <LegalLink href={EMAIL_PRIVACY_URL}>{text}</LegalLink> })}
          </LegalParagraph>
        </>
      ),
    },
    {
      id: 'changes',
      title: t('changesText1'),
      content: (
        <>
          <LegalParagraph>{t('changesText2')}</LegalParagraph>
        </>
      ),
    },
  ];
}

/** The Pubky Privacy Policy, shown at `/privacy-policy`. */
export function PrivacyPolicy() {
  const ui = useTranslations('PrivacyPolicy');
  return (
    <LegalDocument
      title={ui.rich('privacyTitle', { accent: (text) => <span className="text-brand">{text}</span> })}
      effectiveDate="2026-11-18"
      sections={getSections(ui)}
    />
  );
}
