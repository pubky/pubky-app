import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { Container } from '@/atoms/Container/Container';
import { Spinner } from '@/atoms/Spinner/Spinner';
import { localizedMetadata } from '@/i18n/metadata';
import { ShareTarget } from '@/templates/Feed/ShareTarget/ShareTarget';

export async function generateMetadata() {
  const ui = await getTranslations('RouteSharePage');
  return localizedMetadata({
    title: ui('shareToPubky'),
    description: ui('shareContentToPubkyApp'),
    robots: false,
  });
}

function ShareLoadingFallback() {
  return (
    <Container className="flex min-h-[50vh] items-center justify-center">
      <Spinner />
    </Container>
  );
}

export default function SharePage() {
  return (
    <Suspense fallback={<ShareLoadingFallback />}>
      <ShareTarget />
    </Suspense>
  );
}
