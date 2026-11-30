import { getTranslations } from 'next-intl/server';
import { localizedMetadata } from '@/i18n/metadata';
import { Profile } from '@/templates/Onboarding/Profile/Profile';

export async function generateMetadata() {
  const ui = await getTranslations('RouteOnboardingProfilePage');
  return localizedMetadata({
    title: ui('profileOnboarding'),
    description: ui('onboardingProfilePageOnPubkyApp'),
  });
}

export default function ProfilePage() {
  return <Profile />;
}
