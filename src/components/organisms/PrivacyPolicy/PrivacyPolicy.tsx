import { useTranslations } from 'next-intl';
import { LEGAL_ENTITY_NAME } from '@/config/legal';
import { LegalDocument, LegalLink, LegalList, LegalParagraph } from '@/organisms/LegalDocument/LegalDocument';
import type { LegalSection } from '@/organisms/LegalDocument/LegalDocument.types';

const EMAIL_PRIVACY_URL = 'mailto:privacy@synonym.to';

function getSections(t: (key: string) => string): LegalSection[] {
  return [
    {
      id: 'scope',
      title: t('scopeText1'),
      content: (
        <>
          <LegalParagraph>
            {t('scopeText2')} {LEGAL_ENTITY_NAME} {t('scopeText3')}
          </LegalParagraph>
        </>
      ),
    },
    {
      id: 'policy-summary',
      title: t('policySummaryText1'),
      content: (
        <>
          <LegalParagraph>
            {t('policySummaryText2')} {LEGAL_ENTITY_NAME} {t('policySummaryText3')}
          </LegalParagraph>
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
            <li>
              <strong>{t('typesOfInformationText3')}</strong> {t('typesOfInformationText4')}
            </li>
            <li>
              <strong>{t('typesOfInformationText5')}</strong> {t('typesOfInformationText6')}
            </li>
            <li>
              <strong>{t('typesOfInformationText7')}</strong> {t('typesOfInformationText8')}
            </li>
            <li>
              <strong>{t('typesOfInformationText9')}</strong> {t('typesOfInformationText10')}
            </li>
            <li>
              <strong>{t('typesOfInformationText11')}</strong> {t('typesOfInformationText12')}
            </li>
            <li>
              <strong>{t('typesOfInformationText13')}</strong> {t('typesOfInformationText14')}
            </li>
            <li>
              <strong>{t('typesOfInformationText15')}</strong> {t('typesOfInformationText16')}
            </li>
            <li>
              <strong>{t('typesOfInformationText17')}</strong> {t('typesOfInformationText18')}
            </li>
            <li>
              <strong>{t('typesOfInformationText19')}</strong> {t('typesOfInformationText20')}
            </li>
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
            <li>
              <strong>{t('legalBasisText3')}</strong> {t('legalBasisText4')}
            </li>
            <li>
              <strong>{t('legalBasisText5')}</strong> {t('legalBasisText6')}
            </li>
            <li>
              <strong>{t('legalBasisText7')}</strong> {t('legalBasisText8')}
            </li>
            <li>
              <strong>{t('legalBasisText9')}</strong> {t('legalBasisText10')}
            </li>
            <li>
              <strong>{t('legalBasisText11')}</strong> {t('legalBasisText12')}
            </li>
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
            <li>
              <strong>{t('howWeCollectText3')}</strong> {t('howWeCollectText4')}
            </li>
            <li>
              <strong>{t('howWeCollectText5')}</strong> {t('howWeCollectText6')}
            </li>
            <li>
              <strong>{t('howWeCollectText7')}</strong> {t('howWeCollectText8')}
            </li>
            <li>
              <strong>{t('howWeCollectText9')}</strong> {t('howWeCollectText10')}
            </li>
            <li>
              <strong>{t('howWeCollectText11')}</strong> {t('howWeCollectText12')}
            </li>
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
            <li>
              <strong>{t('howWeUseText3')}</strong> {t('howWeUseText4')}
            </li>
            <li>
              <strong>{t('howWeUseText5')}</strong> {t('howWeUseText6')}
            </li>
            <li>
              <strong>{t('howWeUseText7')}</strong> {t('howWeUseText8')}
            </li>
            <li>
              <strong>{t('howWeUseText9')}</strong> {t('howWeUseText10')}
            </li>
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
            <li>
              <strong>{t('howWeShareText3')}</strong> {t('howWeShareText4')}
            </li>
            <li>
              <strong>{t('howWeShareText5')}</strong> {t('howWeShareText6')}
            </li>
            <li>
              <strong>{t('howWeShareText7')}</strong> {t('howWeShareText8')}
            </li>
            <li>
              <strong>{t('howWeShareText9')}</strong> {t('howWeShareText10')}
            </li>
            <li>
              <strong>{t('howWeShareText11')}</strong> {t('howWeShareText12')}
            </li>
            <li>
              <strong>{t('howWeShareText13')}</strong>
            </li>
            <li>
              <strong>{t('howWeUseText11')}</strong>
            </li>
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
            {t('childrenText2')} <LegalLink href={EMAIL_PRIVACY_URL}>privacy@synonym.to</LegalLink>
            {t('childrenText3')}{' '}
            <LegalLink
              target="_blank"
              href="https://www.consumer.ftc.gov/articles/0031-protecting-your-childs-privacy-online"
            >
              {t('childrenText4')}
            </LegalLink>
            .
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
                  <strong>{t('cookiesText2')}</strong> {t('cookiesText3')}{' '}
                  <LegalLink
                    target="_blank"
                    href="https://www.networkadvertising.org/understanding-online-advertising/what-are-my-options"
                  >
                    {t('cookiesText4')}
                  </LegalLink>
                  {t('cookiesText5')}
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
                <li>
                  <strong>{t('doNotTrackText2')}</strong> {t('doNotTrackText3')}
                </li>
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
            <li>
              <strong>{t('yourPrivacyRightsText3')}</strong> {t('yourPrivacyRightsText4')}
            </li>
            <li>
              <strong>{t('yourPrivacyRightsText5')}</strong> {t('yourPrivacyRightsText6')}
            </li>
            <li>
              <strong>{t('yourPrivacyRightsText7')}</strong> {t('yourPrivacyRightsText8')}
            </li>
            <li>
              <strong>{t('yourPrivacyRightsText9')}</strong> {t('yourPrivacyRightsText10')}
            </li>
            <li>
              <strong>{t('yourPrivacyRightsText11')}</strong> {t('yourPrivacyRightsText12')}
            </li>
            <li>
              <strong>{t('yourPrivacyRightsText13')}</strong> {t('yourPrivacyRightsText14')}
            </li>
            <li>
              <strong>{t('yourPrivacyRightsText15')}</strong> {t('yourPrivacyRightsText16')}
            </li>
            <li>
              <strong>{t('yourPrivacyRightsText17')}</strong> {t('yourPrivacyRightsText18')}
            </li>
            <li>
              <strong>{t('yourPrivacyRightsText19')}</strong> {t('yourPrivacyRightsText20')}
            </li>
            <li>
              <strong>{t('yourPrivacyRightsText21')}</strong> {t('yourPrivacyRightsText22')}{' '}
              <strong>{t('yourPrivacyRightsText23')}</strong>
            </li>
            <li>
              <strong>{t('yourPrivacyRightsText24')}</strong> {t('yourPrivacyRightsText25')}
            </li>
          </LegalList>
          <LegalParagraph>{t('yourPrivacyRightsText26')}</LegalParagraph>
          <LegalParagraph>{t('yourPrivacyRightsText27')}</LegalParagraph>
          <LegalParagraph>
            {t('yourPrivacyRightsText28')} <LegalLink href={EMAIL_PRIVACY_URL}>privacy@synonym.to</LegalLink>
            {t('yourPrivacyRightsText29')}
            <LegalLink href={EMAIL_PRIVACY_URL}> privacy@synonym.to</LegalLink>
            {t('yourPrivacyRightsText30')}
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
            {t('contactText2')} <LegalLink href={EMAIL_PRIVACY_URL}>privacy@synonym.to</LegalLink>.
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
      title={
        <>
          {ui('privacy') + ' '}
          <span className="text-brand">{ui('policy')}</span>
        </>
      }
      effectiveDate="January 29, 2026"
      sections={getSections(ui)}
    />
  );
}
