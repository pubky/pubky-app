import { getLocale } from 'next-intl/server';
import { Metadata } from '@/molecules/Metadata/Metadata';

const ogLocales: Record<string, string> = {
  'en-US': 'en_US',
  'pt-BR': 'pt_BR',
  'pt-PT': 'pt_PT',
  es: 'es_ES',
  tr: 'tr_TR',
  id: 'id_ID',
};

export async function localizedMetadata(props: Parameters<typeof Metadata>[0]) {
  const locale = await getLocale();
  return Metadata({ ...props, locale: props.locale ?? ogLocales[locale] });
}
