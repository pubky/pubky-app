import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { localizedMetadata } from '@/i18n/metadata';

export async function generateMetadata() {
  const ui = await getTranslations('RouteNotfound');
  return localizedMetadata({
    title: ui('pageNotFoundPubkyApp'),
    description: ui('thePageYouAreLookingForDoesNot'),
    robots: false,
  });
}

export default function NotFound() {
  const ui = useTranslations('RouteNotfound');
  return (
    <div className="flex h-screen flex-col items-center justify-center">
      <h2 className="text-2xl font-bold">{ui('notFound')}</h2>
      <p>{ui('couldNotFindRequestedResource')}</p>
    </div>
  );
}
