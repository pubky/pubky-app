import { useTranslations } from 'next-intl';
import { COPYRIGHT_ROUTES, LEGAL_ROUTES } from '@/app/routes';
import { LEGAL_ENTITY_NAME } from '@/config/legal';
import { LegalDocument, LegalLink, LegalList, LegalParagraph } from '@/organisms/LegalDocument/LegalDocument';
import type { LegalPreamble, LegalSection } from '@/organisms/LegalDocument/LegalDocument.types';

const EMAIL_URL = 'mailto:info@synonym.to';
const EMAIL_REPORT_URL = 'mailto:report@synonym.to';

function getPreamble(t: (key: string) => string): LegalPreamble {
  return {
    id: 'terms-and-conditions',
    title: t('termsAndConditionsText1'),
    content: (
      <>
        <LegalParagraph>{t('termsAndConditionsText2')}</LegalParagraph>
        <LegalParagraph>
          <strong>{t('termsAndConditionsText3')}</strong>
        </LegalParagraph>
        <LegalParagraph>
          <strong>{t('termsAndConditionsText4')}</strong>
        </LegalParagraph>
      </>
    ),
  };
}

function getSections(t: (key: string) => string): LegalSection[] {
  return [
    {
      id: 'introduction',
      title: t('introductionText1'),
      content: (
        <>
          <LegalParagraph>
            {t('introductionText2')} <LegalLink href={EMAIL_URL}>info@synonym.to</LegalLink> {t('introductionText3')}
          </LegalParagraph>
          <LegalParagraph italic>{t('introductionText4')}</LegalParagraph>
          <LegalParagraph>
            {t('introductionText5')}
            <strong>{t('introductionText6')}</strong>”, “<strong>{t('introductionText7')}</strong>
            {t('introductionText8')}
            <strong>{t('introductionText9')}</strong>
            {t('introductionText10')} {LEGAL_ENTITY_NAME}
            {t('introductionText11')}
            <strong>{t('introductionText12')}</strong>”, “<strong>{t('introductionText13')}</strong>”, “
            <strong>{t('introductionText14')}</strong>
            {t('introductionText8')}
            <strong>{t('introductionText15')}</strong>
            {t('introductionText16')}
            <strong>{t('introductionText17')}</strong>
            {t('introductionText18')}
            <strong>{t('introductionText19')}</strong>”).
          </LegalParagraph>
          <LegalParagraph>{t('introductionText20')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'acceptance',
      title: t('acceptanceText1'),
      content: (
        <>
          <LegalParagraph italic>{t('acceptanceText2')}</LegalParagraph>
          <LegalParagraph>{t('acceptanceText3')}</LegalParagraph>
          <LegalParagraph>{t('acceptanceText4')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'requirements',
      title: t('requirementsText1'),
      content: (
        <>
          <LegalParagraph italic>{t('requirementsText2')}</LegalParagraph>
        </>
      ),
      subsections: [
        {
          id: 'user-identity-requirements',
          title: t('userIdentityRequirementsText1'),
          content: (
            <>
              <LegalParagraph>{t('userIdentityRequirementsText2')}</LegalParagraph>
              <LegalList>
                <li>{t('userIdentityRequirementsText3')}</li>
                <li>{t('userIdentityRequirementsText4')}</li>
                <li>{t('userIdentityRequirementsText5')}</li>
                <li>{t('userIdentityRequirementsText6')}</li>
                <li>{t('userIdentityRequirementsText7')}</li>
              </LegalList>
            </>
          ),
        },
        {
          id: 'eligible-users',
          title: t('eligibleUsersText1'),
          content: (
            <>
              <LegalParagraph>{t('eligibleUsersText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'license-to-synonym',
          title: t('licenseToSynonymText1'),
          content: (
            <>
              <LegalParagraph>{t('licenseToSynonymText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'license-to-users',
          title: t('licenseToUsersText1'),
          content: (
            <>
              <LegalParagraph>{t('licenseToUsersText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'removal-of-content',
          title: t('removalOfContentText1'),
          content: (
            <>
              <LegalParagraph>{t('removalOfContentText2')}</LegalParagraph>
              <LegalParagraph>{t('removalOfContentText3')}</LegalParagraph>
            </>
          ),
        },
      ],
    },
    {
      id: 'cryptographic-keys',
      title: t('cryptographicKeysText1'),
      content: (
        <>
          <LegalParagraph>{t('cryptographicKeysText2')}</LegalParagraph>
          <LegalParagraph>{t('cryptographicKeysText3')}</LegalParagraph>
          <LegalParagraph>
            <strong>{t('cryptographicKeysText4')}</strong> {t('cryptographicKeysText5')}
            <br />
            <strong>{t('cryptographicKeysText6')}</strong> {t('cryptographicKeysText7')}
            <br />
            <strong>{t('cryptographicKeysText8')}</strong> {t('cryptographicKeysText9')}
          </LegalParagraph>
          <LegalParagraph>
            <strong>{t('cryptographicKeysText10')}</strong>
          </LegalParagraph>
          <LegalParagraph>{t('cryptographicKeysText11')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'human-verification',
      title: t('humanVerificationText1'),
      content: (
        <>
          <LegalParagraph>{t('humanVerificationText2')}</LegalParagraph>
          <LegalParagraph>{t('humanVerificationText3')}</LegalParagraph>
          <LegalList>
            <li>
              <strong>{t('humanVerificationText4')}</strong>
              {t('humanVerificationText5')}
            </li>
            <li>
              <strong>{t('humanVerificationText6')}</strong>
              {t('humanVerificationText7')}
            </li>
            <li>
              <strong>{t('humanVerificationText8')}</strong>
              {t('humanVerificationText9')}
            </li>
          </LegalList>
        </>
      ),
    },
    {
      id: 'regional-availability',
      title: t('regionalAvailabilityText1'),
      content: (
        <>
          <LegalParagraph>{t('regionalAvailabilityText2')}</LegalParagraph>
          <LegalParagraph>{t('regionalAvailabilityText3')}</LegalParagraph>
          <LegalParagraph>
            <strong>{t('regionalAvailabilityText4')}</strong> {t('regionalAvailabilityText5')}
            <strong>{t('regionalAvailabilityText6')}</strong>
            {t('regionalAvailabilityText7')}
          </LegalParagraph>
          <LegalParagraph>{t('regionalAvailabilityText8')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'community-guidelines',
      title: t('communityGuidelinesText1'),
      content: (
        <>
          <LegalParagraph italic>{t('communityGuidelinesText2')}</LegalParagraph>
          <LegalParagraph>{t('communityGuidelinesText3')}</LegalParagraph>
          <LegalList>
            <li>{t('communityGuidelinesText4')}</li>
            <li>{t('communityGuidelinesText5')}</li>
            <li>{t('communityGuidelinesText6')}</li>
            <li>{t('communityGuidelinesText7')}</li>
            <li>{t('communityGuidelinesText8')}</li>
            <li>
              {t('communityGuidelinesText9')}
              <LegalList className="mt-2">
                <li>{t('communityGuidelinesText10')}</li>
                <li>{t('communityGuidelinesText11')}</li>
                <li>{t('communityGuidelinesText12')}</li>
              </LegalList>
            </li>
            <li>{t('communityGuidelinesText13')}</li>
            <li>{t('communityGuidelinesText14')}</li>
            <li>{t('communityGuidelinesText15')}</li>
            <li>{t('communityGuidelinesText16')}</li>
          </LegalList>
          <LegalParagraph>{t('communityGuidelinesText17')}</LegalParagraph>
          <LegalParagraph>{t('communityGuidelinesText18')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'complaint-procedure',
      title: t('complaintProcedureText1'),
      content: (
        <>
          <LegalParagraph italic>{t('complaintProcedureText2')}</LegalParagraph>
          <LegalParagraph>
            {t('complaintProcedureText3')}
            <LegalLink href={EMAIL_REPORT_URL}> report@synonym.to</LegalLink>
            {t('complaintProcedureText4')}
            <strong>{t('complaintProcedureText5')}</strong>
            {t('complaintProcedureText6')}
          </LegalParagraph>
          <LegalList>
            <li>{t('complaintProcedureText7')}</li>
            <li>{t('complaintProcedureText8')}</li>
            <li>{t('complaintProcedureText9')}</li>
            <li>{t('complaintProcedureText10')}</li>
            <li>{t('complaintProcedureText11')}</li>
          </LegalList>
          <LegalParagraph>{t('complaintProcedureText12')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'compliance',
      title: t('complianceText1'),
      content: (
        <>
          <LegalParagraph italic>{t('complianceText2')}</LegalParagraph>
          <LegalParagraph>{t('complianceText3')}</LegalParagraph>
          <LegalParagraph>{t('complianceText4')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'privacy-policy',
      title: t('privacyPolicyText1'),
      content: (
        <>
          <LegalParagraph italic>{t('privacyPolicyText2')}</LegalParagraph>
          <LegalParagraph>
            {t('privacyPolicyText3')}{' '}
            <LegalLink href={LEGAL_ROUTES.PRIVACY_POLICY}>{t('privacyPolicyText4')}</LegalLink>{' '}
            {t('privacyPolicyText5')}
          </LegalParagraph>
        </>
      ),
    },
    {
      id: 'intellectual-property',
      title: t('intellectualPropertyText1'),
      content: (
        <>
          <LegalParagraph italic>{t('intellectualPropertyText2')}</LegalParagraph>
          <LegalParagraph>{t('intellectualPropertyText3')}</LegalParagraph>
          <LegalParagraph>{t('intellectualPropertyText4')}</LegalParagraph>
          <LegalParagraph>{t('intellectualPropertyText5')}</LegalParagraph>
          <LegalParagraph>
            {t('intellectualPropertyText6')}{' '}
            <LegalLink href={COPYRIGHT_ROUTES.COPYRIGHT}>{t('intellectualPropertyText7')}</LegalLink>
            {t('intellectualPropertyText8')}
            <LegalLink href={COPYRIGHT_ROUTES.COPYRIGHT}> {t('intellectualPropertyText7')}</LegalLink>.
          </LegalParagraph>
          <LegalParagraph>
            {t('intellectualPropertyText9')}{' '}
            <LegalLink href={COPYRIGHT_ROUTES.COPYRIGHT}>{t('intellectualPropertyText10')}</LegalLink>
            {t('intellectualPropertyText11')}
          </LegalParagraph>
          <LegalParagraph>{t('intellectualPropertyText12')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'pubky-shop',
      title: t('pubkyShopText1'),
      content: (
        <>
          <LegalParagraph italic>{t('pubkyShopText2')}</LegalParagraph>
        </>
      ),
      subsections: [
        {
          id: 'what-pubky-shop-is',
          title: t('whatPubkyShopIsText1'),
          content: (
            <>
              <LegalParagraph>{t('whatPubkyShopIsText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'what-pubky-market-is',
          title: t('whatPubkyMarketIsText1'),
          content: (
            <>
              <LegalParagraph>{t('whatPubkyMarketIsText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'not-a-party-to-the-sale',
          title: t('notAPartyToTheSaleText1'),
          content: (
            <>
              <LegalParagraph>{t('notAPartyToTheSaleText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'listings-and-the-index',
          title: t('listingsAndTheIndexText1'),
          content: (
            <>
              <LegalParagraph>{t('listingsAndTheIndexText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'prohibited-goods',
          title: t('prohibitedGoodsText1'),
          content: (
            <>
              <LegalParagraph>{t('prohibitedGoodsText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'payments-no-synonym-fee',
          title: t('paymentsNoSynonymFeeText1'),
          content: (
            <>
              <LegalParagraph>{t('paymentsNoSynonymFeeText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'how-buyers-pay-sellers',
          title: t('howBuyersPaySellersText1'),
          content: (
            <>
              <LegalParagraph>{t('howBuyersPaySellersText2')}</LegalParagraph>
              <LegalList>
                <li>
                  <strong>{t('howBuyersPaySellersText3')}</strong> {t('howBuyersPaySellersText4')}
                </li>
                <li>
                  <strong>{t('howBuyersPaySellersText5')}</strong> {t('howBuyersPaySellersText6')}
                </li>
              </LegalList>
              <LegalParagraph>{t('howBuyersPaySellersText7')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'verification-and-locks',
          title: t('verificationAndLocksText1'),
          content: (
            <>
              <LegalParagraph>{t('verificationAndLocksText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'orders-shipping-and-messages',
          title: t('ordersShippingAndMessagesText1'),
          content: (
            <>
              <LegalParagraph>{t('ordersShippingAndMessagesText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'purchase-guarantees',
          title: t('purchaseGuaranteesText1'),
          content: (
            <>
              <LegalParagraph>{t('purchaseGuaranteesText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'shop-taxes',
          title: t('shopTaxesText1'),
          content: (
            <>
              <LegalParagraph>{t('shopTaxesText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'your-keys',
          title: t('yourKeysText1'),
          content: (
            <>
              <LegalParagraph>{t('yourKeysText2')}</LegalParagraph>
            </>
          ),
        },
      ],
    },
    {
      id: 'third-party-materials',
      title: t('thirdPartyMaterialsText1'),
      content: (
        <>
          <LegalParagraph italic>{t('thirdPartyMaterialsText2')}</LegalParagraph>
          <LegalParagraph>{t('thirdPartyMaterialsText3')}</LegalParagraph>
          <LegalList>
            <li>{t('thirdPartyMaterialsText4')}</li>
            <li>{t('thirdPartyMaterialsText5')}</li>
            <li>{t('thirdPartyMaterialsText6')}</li>
            <li>{t('thirdPartyMaterialsText7')}</li>
            <li>{t('thirdPartyMaterialsText8')}</li>
          </LegalList>
          <LegalParagraph>{t('thirdPartyMaterialsText9')}</LegalParagraph>
          <LegalParagraph>{t('thirdPartyMaterialsText10')}</LegalParagraph>
          <LegalParagraph>{t('thirdPartyMaterialsText11')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'publishing',
      title: t('publishingText1'),
      content: (
        <>
          <LegalParagraph italic>{t('publishingText2')}</LegalParagraph>
          <LegalParagraph>{t('publishingText3')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'prohibited-uses',
      title: t('prohibitedUsesText1'),
      content: (
        <>
          <LegalParagraph italic>{t('prohibitedUsesText2')}</LegalParagraph>
          <LegalParagraph>{t('prohibitedUsesText3')}</LegalParagraph>
          <LegalParagraph>
            {t('prohibitedUsesText4')}
            <strong>{t('prohibitedUsesText5')}</strong>
            {t('prohibitedUsesText6')}
          </LegalParagraph>
        </>
      ),
    },
    {
      id: 'no-representation',
      title: t('noRepresentationText1'),
      content: (
        <>
          <LegalParagraph italic>{t('noRepresentationText2')}</LegalParagraph>
          <LegalParagraph>{t('noRepresentationText3')}</LegalParagraph>
          <LegalParagraph>{t('noRepresentationText4')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'progressive-web-application',
      title: t('progressiveWebApplicationText1'),
      content: (
        <>
          <LegalParagraph italic>{t('progressiveWebApplicationText2')}</LegalParagraph>
        </>
      ),
      subsections: [
        {
          id: 'progressive-web-application-requirements',
          title: t('progressiveWebApplicationRequirementsText1'),
          content: (
            <>
              <LegalParagraph>{t('progressiveWebApplicationRequirementsText2')}</LegalParagraph>
            </>
          ),
        },
      ],
    },
    {
      id: 'tax',
      title: t('taxText1'),
      content: (
        <>
          <LegalParagraph italic>{t('taxText2')}</LegalParagraph>
          <LegalParagraph>{t('taxText3')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'liability',
      title: t('liabilityText1'),
      content: (
        <>
          <LegalParagraph italic>{t('liabilityText2')}</LegalParagraph>
          <LegalParagraph>{t('liabilityText3')}</LegalParagraph>
          <LegalParagraph>{t('liabilityText4')}</LegalParagraph>
          <LegalParagraph>{t('liabilityText5')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'force-majeure',
      title: t('forceMajeureText1'),
      content: (
        <>
          <LegalParagraph italic>{t('forceMajeureText2')}</LegalParagraph>
          <LegalParagraph>{t('forceMajeureText3')}</LegalParagraph>
        </>
      ),
    },
    {
      id: 'arbitration',
      title: t('arbitrationText1'),
      content: (
        <>
          <LegalParagraph italic>{t('arbitrationText2')}</LegalParagraph>
        </>
      ),
      subsections: [
        {
          id: 'covered-claims',
          title: t('coveredClaimsText1'),
          content: (
            <>
              <LegalParagraph>{t('coveredClaimsText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'excluded-claims',
          title: t('excludedClaimsText1'),
          content: (
            <>
              <LegalParagraph>{t('excludedClaimsText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'delegation',
          title: t('delegationText1'),
          content: (
            <>
              <LegalParagraph>{t('delegationText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'class-action-waiver',
          title: t('classActionWaiverText1'),
          content: (
            <>
              <LegalParagraph>{t('classActionWaiverText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'confidentiality',
          title: t('confidentialityText1'),
          content: (
            <>
              <LegalParagraph>{t('confidentialityText2')}</LegalParagraph>
            </>
          ),
        },
      ],
    },
    {
      id: 'jury-trial-waiver',
      title: t('juryTrialWaiverText1'),
      content: (
        <>
          <LegalParagraph>
            <strong>{t('juryTrialWaiverText2')}</strong>
          </LegalParagraph>
        </>
      ),
    },
    {
      id: 'definitions',
      title: t('definitionsText1'),
      content: (
        <>
          <LegalParagraph italic>{t('definitionsText2')}</LegalParagraph>
          <LegalParagraph>{t('definitionsText3')}</LegalParagraph>
          <LegalList>
            <li>
              “<strong>{t('definitionsText4')}</strong>
              {t('definitionsText5')}
            </li>
            <li>
              “<strong>{t('definitionsText6')}</strong>
              {t('definitionsText7')}
            </li>
            <li>
              “<strong>{t('definitionsText8')}</strong>
              {t('definitionsText9')}
            </li>
            <li>
              “<strong>{t('definitionsText10')}</strong>
              {t('definitionsText11')}
            </li>
            <li>
              “<strong>{t('definitionsText12')}</strong>
              {t('definitionsText13')}
            </li>
            <li>
              “<strong>{t('definitionsText14')}</strong>
              {t('definitionsText15')}
            </li>
            <li>
              “<strong>{t('definitionsText16')}</strong>
              {t('definitionsText17')}
            </li>
            <li>
              “<strong>{t('privacyPolicyText4')}</strong>
              {t('definitionsText18')}
              <LegalLink href={LEGAL_ROUTES.PRIVACY_POLICY}> {t('privacyPolicyText4')}</LegalLink>{' '}
              {t('definitionsText19')}
              <LegalLink href={LEGAL_ROUTES.PRIVACY_POLICY}> {t('definitionsText20')}</LegalLink>.
            </li>
            <li>
              “<strong>{t('definitionsText21')}</strong>
              {t('definitionsText22')}
            </li>
            <li>
              “<strong>{t('definitionsText23')}</strong>
              {t('definitionsText24')}
            </li>
            <li>
              &quot;<strong>{t('definitionsText25')}</strong>
              {t('definitionsText26')}
            </li>
            <li>
              &quot;<strong>{t('definitionsText27')}</strong>
              {t('definitionsText28')}
            </li>
            <li>
              &quot;<strong>{t('definitionsText29')}</strong>
              {t('definitionsText30')}
            </li>
            <li>
              “<strong>{t('definitionsText31')}</strong>
              {t('definitionsText32')}
            </li>
            <li>
              “<strong>{t('definitionsText33')}</strong>
              {t('definitionsText34')}
            </li>
          </LegalList>
        </>
      ),
    },
    {
      id: 'miscellaneous',
      title: t('miscellaneousText1'),
      content: (
        <>
          <LegalParagraph italic>{t('miscellaneousText2')}</LegalParagraph>
        </>
      ),
      subsections: [
        {
          id: 'governing-law',
          title: t('governingLawText1'),
          content: (
            <>
              <LegalParagraph>{t('governingLawText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'no-waiver',
          title: t('noWaiverText1'),
          content: (
            <>
              <LegalParagraph>{t('noWaiverText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'assignment',
          title: t('assignmentText1'),
          content: (
            <>
              <LegalParagraph>{t('assignmentText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'severability',
          title: t('severabilityText1'),
          content: (
            <>
              <LegalParagraph>{t('severabilityText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'electronic-communications',
          title: t('electronicCommunicationsText1'),
          content: (
            <>
              <LegalParagraph>{t('electronicCommunicationsText2')}</LegalParagraph>
            </>
          ),
        },
        {
          id: 'termination',
          title: t('terminationText1'),
          content: (
            <>
              <LegalParagraph>{t('terminationText2')}</LegalParagraph>
              <LegalParagraph>{t('terminationText3')}</LegalParagraph>
              <LegalParagraph>{t('terminationText4')}</LegalParagraph>
              <LegalParagraph>{t('terminationText5')}</LegalParagraph>
            </>
          ),
        },
      ],
    },
  ];
}

/** The Pubky Terms of Service, shown at `/terms-of-use`. */
export function TermsOfService() {
  const ui = useTranslations('TermsOfService');
  return (
    <LegalDocument
      title={
        <>
          {ui('termsOf') + ' '}
          <span className="text-brand">{ui('service')}</span>
        </>
      }
      effectiveDate="October 22, 2026"
      preamble={getPreamble(ui)}
      sections={getSections(ui)}
    />
  );
}
