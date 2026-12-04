import { getTranslations } from 'next-intl/server';
import { localizedMetadata } from '@/i18n/metadata';
import { Join } from '@/templates/Onboarding/Join/Join';

export async function generateMetadata() {
  const ui = await getTranslations('RouteOnboardingJoinPage');
  return localizedMetadata({
    title: ui('joinOnboarding'),
    description: ui('chooseHowToCreateYourPubkyOnPubky'),
  });
}

export default function JoinPage() {
  return <Join />;
}
