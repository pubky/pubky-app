import { getTranslations } from 'next-intl/server';
import { LEGAL_ROUTES } from '@/app/routes';
import { localizedMetadata } from '@/i18n/metadata';
import { PrivacyPolicy } from '@/organisms/PrivacyPolicy/PrivacyPolicy';
import { LegalPage } from '@/templates/Public/LegalPage/LegalPage';

export async function generateMetadata() {
  const ui = await getTranslations('RoutePrivacyPolicyPage');
  return localizedMetadata({
    title: ui('privacyPolicyPubkyApp'),
    description: ui('howSynonymCollectsUsesSharesAndProtectsYour'),
    url: LEGAL_ROUTES.PRIVACY_POLICY,
  });
}

/** Public: reachable signed out and never redirected (`PUBLIC_ROUTES`). */
export default function PrivacyPolicyPage() {
  return (
    <LegalPage>
      <PrivacyPolicy />
    </LegalPage>
  );
}
