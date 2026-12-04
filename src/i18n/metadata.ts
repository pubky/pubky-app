import { getLocale, getTranslations } from 'next-intl/server';
import { APP_VERSION } from '@/config/app';
import { OG_CONTENT_TYPE, OG_SIZE } from '@/libs/og/ogConstants';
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
  const images = await localizedPreviewImages(props.preview, props.url);
  return {
    ...metadata,
    openGraph: { ...metadata.openGraph, images: images.openGraph },
    twitter: { ...metadata.twitter, images: images.twitter },
  };
}

export async function localizedPreviewImages(kind: 'post' | 'profile' | 'collection', path: string) {
  const t = await getTranslations('SocialPreview');
  const image = { ...OG_SIZE, type: OG_CONTENT_TYPE, alt: t(kind) };
  const version = '?v=' + encodeURIComponent(APP_VERSION);
  return {
    openGraph: [{ url: path + '/opengraph-image' + version, ...image }],
    twitter: [{ url: path + '/twitter-image' + version, ...image }],
  };
}
