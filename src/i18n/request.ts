import { cookies, headers } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { getLocale as getDeploymentLocale } from '@/libs/runtime-config/runtime-config';
import { HAS_APP_SERVER } from '@/libs/static-export/appServer';
import { type Language, LANGUAGE_COOKIE, resolveLanguage } from './locales';

async function requestLanguage(): Promise<Language> {
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  return resolveLanguage(
    cookieStore.get(LANGUAGE_COOKIE)?.value,
    requestHeaders.get('accept-language'),
    getDeploymentLocale(),
  );
}

export default getRequestConfig(async () => {
  // The static export renders every page at build time, with no request: it bakes the deployment's language.
  const locale = HAS_APP_SERVER ? await requestLanguage() : resolveLanguage(undefined, null, getDeploymentLocale());
  return { locale, timeZone: 'UTC', messages: (await import(`../../messages/${locale}.json`)).default };
});
