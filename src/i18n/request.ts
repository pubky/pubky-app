import { cookies, headers } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { getLocale as getDeploymentLocale } from '@/libs/runtime-config/runtime-config';
import { LANGUAGE_COOKIE, resolveLanguage } from './locales';

export default getRequestConfig(async () => {
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  const locale = resolveLanguage(
    cookieStore.get(LANGUAGE_COOKIE)?.value,
    requestHeaders.get('accept-language'),
    getDeploymentLocale(),
  );
  return { locale, timeZone: 'UTC', messages: (await import(`../../messages/${locale}.json`)).default };
});
