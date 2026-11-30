'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/atoms/Select/Select';
import { notifyLanguageChange } from '@/i18n/LanguageSync';
import { isLanguage, LANGUAGE_COOKIE, LANGUAGES } from '@/i18n/locales';

export function LanguageSelector() {
  const locale = useLocale();
  const t = useTranslations('Language');
  const router = useRouter();

  function selectLanguage(value: string) {
    if (!isLanguage(value)) return;
    document.cookie = `${LANGUAGE_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax`;
    notifyLanguageChange(value);
    router.refresh();
  }

  return (
    <Select value={locale} onValueChange={selectLanguage}>
      <SelectTrigger aria-label={t('select')} className="w-full sm:w-72">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(LANGUAGES).map(([code, name]) => (
          <SelectItem key={code} value={code}>
            <span lang={code}>{name}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
