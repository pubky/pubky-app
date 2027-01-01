'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from '@/molecules/Toaster/toast';
import { notifyLanguageChange } from './LanguageSync';
import { isLanguage, LANGUAGE_COOKIE } from './locales';

export function useLanguagePreference() {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations('Language');
  const [pending, startTransition] = useTransition();

  function selectLanguage(value: string) {
    if (pending || !isLanguage(value)) return;
    if (value === locale && document.cookie.split('; ').includes(LANGUAGE_COOKIE + '=' + value)) return;
    const reportFailure = () => toast({ variant: 'error', description: t('saveFailed') });
    if (!navigator.onLine) {
      reportFailure();
      return;
    }
    startTransition(async () => {
      try {
        const response = await fetch('/api/language', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(value),
        });
        if (response.status !== 204) {
          reportFailure();
          return;
        }
      } catch {
        reportFailure();
        return;
      }
      if (value !== locale) {
        notifyLanguageChange(value);
        if (navigator.onLine) router.refresh();
        else window.addEventListener('online', () => router.refresh(), { once: true });
      }
    });
  }
  return { locale, selectLanguage, pending };
}
