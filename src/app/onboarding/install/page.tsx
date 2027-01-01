import { getTranslations } from 'next-intl/server';
import { localizedMetadata } from '@/i18n/metadata';
import { Install } from '@/templates/Onboarding/Install/Install';

export async function generateMetadata() {
  const ui = await getTranslations('RouteOnboardingInstallPage');
  return localizedMetadata({
    title: ui('installOnboarding'),
    description: ui('onboardingInstallPageOnPubkyApp'),
  });
}

export default function InstallPage() {
  return <Install />;
}
