import { getTranslations } from 'next-intl/server';
import { localizedMetadata } from '@/i18n/metadata';
import { TagsOfInterest } from '@/templates/Onboarding/TagsOfInterest/TagsOfInterest';

export async function generateMetadata() {
  const ui = await getTranslations('RouteOnboardingTagsPage');
  return localizedMetadata({
    title: ui('tagsOfInterestOnboarding'),
    description: ui('onboardingTagsOfInterestPageOnPubkyApp'),
  });
}

export default function TagsPage() {
  return <TagsOfInterest />;
}
