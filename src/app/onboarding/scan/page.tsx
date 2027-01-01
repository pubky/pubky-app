import { getTranslations } from 'next-intl/server';
import { localizedMetadata } from '@/i18n/metadata';
import { OnboardingScanPage } from '@/templates/Onboarding/OnboardingScanPage/OnboardingScanPage';

export async function generateMetadata() {
  const ui = await getTranslations('RouteOnboardingScanPage');
  return localizedMetadata({
    title: ui('scanOnboarding'),
    description: ui('onboardingScanPageOnPubkyApp'),
  });
}

export default function ScanPage() {
  return <OnboardingScanPage />;
}
