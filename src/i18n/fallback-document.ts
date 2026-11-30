'use client';

import { useSyncExternalStore } from 'react';
import { type Language, LANGUAGE_COOKIE, resolveLanguage } from './locales';

// The root error page replaces the layout, so the normal request provider is unavailable.
const messages: Record<Language, { heading: string; detail: string; retry: string }> = {
  'en-US': {
    heading: 'Something went wrong',
    detail: 'Unexpected error occurred.',
    retry: 'Try again',
  },
  'pt-BR': {
    heading: 'Algo deu errado',
    detail: 'Ocorreu um erro inesperado.',
    retry: 'Tentar novamente',
  },
  'pt-PT': {
    heading: 'Ocorreu um erro',
    detail: 'Ocorreu um erro inesperado.',
    retry: 'Tentar novamente',
  },
  es: {
    heading: 'Se ha producido un error',
    detail: 'Se ha producido un error inesperado.',
    retry: 'Volver a intentar',
  },
  tr: {
    heading: 'Bir hata oluştu',
    detail: 'Beklenmeyen bir hata oluştu.',
    retry: 'Tekrar dene',
  },
  id: {
    heading: 'Terjadi kesalahan',
    detail: 'Terjadi kesalahan tak terduga.',
    retry: 'Coba lagi',
  },
};

function getBrowserLanguage() {
  const preference = document.cookie
    .split('; ')
    .find((item) => item.startsWith(LANGUAGE_COOKIE + '='))
    ?.split('=')[1];
  return resolveLanguage(preference, navigator.languages.join(','));
}

const subscribe = () => () => {};
export function useFallbackDocument() {
  const locale = useSyncExternalStore(subscribe, getBrowserLanguage, (): Language => 'en-US');
  return { locale, ...messages[locale] };
}
