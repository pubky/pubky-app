import { getTranslations } from 'next-intl/server';
import { localizedMetadata } from '@/i18n/metadata';
import { FollowBestMatches } from '@/templates/Onboarding/FollowBestMatches/FollowBestMatches';

export async function generateMetadata() {
  const ui = await getTranslations('RouteOnboardingFollowPage');
  return localizedMetadata({
    title: ui('followYourBestMatchesOnboarding'),
    description: ui('onboardingFollowYourBestMatchesPageOnPubky'),
  });
}

export default function FollowPage() {
  return <FollowBestMatches />;
}
