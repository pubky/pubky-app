'use client';

import { useSyncExternalStore } from 'react';
import { getLocale as getDeploymentLocale } from '@/libs/runtime-config/runtime-config';
import english from '../../messages/en-US.json';
import spanish from '../../messages/es.json';
import indonesian from '../../messages/id.json';
import brazilian from '../../messages/pt-BR.json';
import portuguese from '../../messages/pt-PT.json';
import turkish from '../../messages/tr.json';
import { type Language, LANGUAGE_COOKIE, resolveLanguage } from './locales';

// Global errors replace the layout, so read the catalog namespace without a provider.
const messages = {
  'en-US': english.RouteError,
  'pt-BR': brazilian.RouteError,
  'pt-PT': portuguese.RouteError,
  es: spanish.RouteError,
  tr: turkish.RouteError,
  id: indonesian.RouteError,
} satisfies Record<Language, typeof english.RouteError>;

function getBrowserLanguage() {
  const preference = document.cookie
    .split('; ')
    .find((item) => item.startsWith(LANGUAGE_COOKIE + '='))
    ?.split('=')[1];
  let deploymentLocale: string | undefined;
  try {
    deploymentLocale = getDeploymentLocale();
  } catch {
    // A root layout failure can prevent the deployment config from reaching the browser.
  }
  return resolveLanguage(preference, navigator.languages.join(','), deploymentLocale);
}

const subscribe = () => () => {};
export function useFallbackDocument() {
  const locale = useSyncExternalStore(subscribe, getBrowserLanguage, (): Language => 'en-US');
  return { locale, ...messages[locale] };
}
