import { getTranslations } from 'next-intl/server';
import { LEGAL_ROUTES } from '@/app/routes';
import { localizedMetadata } from '@/i18n/metadata';
import { TermsOfService } from '@/organisms/TermsOfService/TermsOfService';
import { LegalPage } from '@/templates/Public/LegalPage/LegalPage';

export async function generateMetadata() {
  const ui = await getTranslations('RouteTermsOfUsePage');
  return localizedMetadata({
    title: ui('termsOfServicePubkyApp'),
    description: ui('theTermsAndConditionsThatGovernYourAccess'),
    url: LEGAL_ROUTES.TERMS_OF_USE,
  });
}

/** Public: reachable signed out and never redirected (`PUBLIC_ROUTES`). */
export default function TermsOfUsePage() {
  return (
    <LegalPage>
      <TermsOfService />
    </LegalPage>
  );
}
