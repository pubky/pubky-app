'use client';

import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intl';
import { notifyLanguageChange } from './LanguageSync';
import { isLanguage, LANGUAGE_COOKIE } from './locales';

export function useLanguagePreference() {
  const locale = useLocale();
  const router = useRouter();

  function selectLanguage(value: string) {
    if (!isLanguage(value)) return;
    document.cookie = `${LANGUAGE_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax`;
    notifyLanguageChange(value);
    router.refresh();
  }

  return { locale, selectLanguage };
}
