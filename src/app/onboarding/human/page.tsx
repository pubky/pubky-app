import { getTranslations } from 'next-intl/server';
import { localizedMetadata } from '@/i18n/metadata';
import { Human } from '@/templates/Onboarding/Human/Human';

export async function generateMetadata() {
  const ui = await getTranslations('RouteOnboardingHumanPage');
  return localizedMetadata({
    title: ui('fairAccessOnboarding'),
    description: ui('onboardingFairAccessPageOnPubkyApp'),
  });
}

export default function HumanPage() {
  return <Human />;
}
