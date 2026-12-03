import { getLocale, getTranslations } from 'next-intl/server';
import { OG_SIZE } from '@/libs/og/ogConstants';
import { Metadata } from '@/molecules/Metadata/Metadata';

const ogLocales: Record<string, string> = {
  'en-US': 'en_US',
  'pt-BR': 'pt_BR',
  'pt-PT': 'pt_PT',
  es: 'es_ES',
  tr: 'tr_TR',
  id: 'id_ID',
};

type LocalizedMetadataProps = Parameters<typeof Metadata>[0] &
  ({ preview?: undefined } | { preview: 'post' | 'profile' | 'collection'; url: string });

export async function localizedMetadata(props: LocalizedMetadataProps) {
  const locale = await getLocale();
  const metadata = Metadata({
    ...props,
    omitImages: props.preview ? true : props.omitImages,
    locale: props.locale ?? ogLocales[locale],
  });
  if (!props.preview) return metadata;
  const t = await getTranslations('SocialPreview');
  const alt = t(props.preview);
  return {
    ...metadata,
    openGraph: { ...metadata.openGraph, images: [{ url: props.url + '/opengraph-image', ...OG_SIZE, alt }] },
    twitter: { ...metadata.twitter, images: [{ url: props.url + '/twitter-image', ...OG_SIZE, alt }] },
  };
}
