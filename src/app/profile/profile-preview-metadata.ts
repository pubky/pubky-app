import type { Metadata, ResolvingMetadata } from 'next';
import { localizedPreviewImages } from '@/i18n/metadata';
import { normalizeProfileId } from '@/libs/og/routeIds';

type ProfileParams = { params: Promise<{ pubky: string }> };

export async function generateProfilePreviewMetadata(
  { params }: ProfileParams,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const id = normalizeProfileId((await params).pubky);
  if (!id) return {};
  const [inherited, images] = await Promise.all([parent, localizedPreviewImages('profile', '/profile/' + id)]);
  return {
    openGraph: { ...inherited.openGraph, images: images.openGraph },
    twitter: { ...inherited.twitter, images: images.twitter },
  };
}
