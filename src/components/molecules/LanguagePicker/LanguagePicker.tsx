'use client';

import { useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/atoms/DropdownMenu/DropdownMenu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/atoms/Select/Select';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/atoms/Sheet/Sheet';
import { useIsHydrated } from '@/hooks/useIsHydrated/useIsHydrated';
import { useIsMobile } from '@/hooks/useIsMobile/useIsMobile';
import { isLanguage, type Language, LANGUAGES } from '@/i18n/locales';
import { useLanguagePreference } from '@/i18n/useLanguagePreference';

const flags: Record<Language, string> = { 'en-US': '🇺🇸', 'pt-BR': '🇧🇷', 'pt-PT': '🇵🇹', es: '🇪🇸', tr: '🇹🇷', id: '🇮🇩' };
const languages = Object.keys(LANGUAGES).filter(isLanguage);

function LanguageName({ code }: { code: Language }) {
  return (
    <span lang={code} className="inline-flex items-center gap-2">
      <span aria-hidden="true">{flags[code]}</span>
      {LANGUAGES[code]}
    </span>
  );
}

export function LanguagePicker({
  placement = 'settings',
  className,
}: {
  placement?: 'settings' | 'header' | 'footer';
  className?: string;
}) {
  const { locale, selectLanguage, pending } = useLanguagePreference();
  const t = useTranslations('Language');
  const mobile = useIsMobile();
  const hydrated = useIsHydrated();
  const [open, setOpen] = useState(false);
  const inSettings = placement === 'settings';
  const trigger = inSettings ? (
    <Button
      type="button"
      disabled={pending}
      variant="ghost"
      className="h-11 w-full justify-between px-0 text-base sm:w-72"
      aria-label={isLanguage(locale) ? t('select') + ' · ' + LANGUAGES[locale] : t('select')}
    >
      {isLanguage(locale) && <LanguageName code={locale} />} <ChevronDown aria-hidden="true" />
    </Button>
  ) : (
    <Button
      type="button"
      disabled={pending}
      variant="outline"
      size="icon"
      className={className}
      aria-label={t('title')}
      title={t('title')}
      data-cy={placement === 'footer' ? 'footer-nav-language-btn' : 'header-language-btn'}
    >
      <Globe aria-hidden="true" />
    </Button>
  );
  if (mobile && hydrated) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          className="max-h-[85dvh] overflow-y-auto pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        >
          <SheetHeader>
            <SheetTitle>{t('select')}</SheetTitle>
          </SheetHeader>
          <div className="mt-4 grid gap-1">
            {languages.map((code) => (
              <Button
                type="button"
                disabled={pending}
                key={code}
                variant="ghost"
                aria-pressed={code === locale}
                className="min-h-11 w-full justify-start rounded-md px-3 text-base"
                onClick={() => {
                  setOpen(false);
                  selectLanguage(code);
                }}
              >
                <LanguageName code={code} />
                {code === locale && <Check aria-hidden="true" className="ml-auto" />}
              </Button>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    );
  }
  if (inSettings) {
    return (
      <Select disabled={pending} value={locale} onValueChange={selectLanguage}>
        <SelectTrigger
          aria-label={isLanguage(locale) ? t('select') + ' · ' + LANGUAGES[locale] : t('select')}
          className="w-full cursor-pointer sm:w-72"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {languages.map((code) => (
            <SelectItem key={code} value={code} textValue={LANGUAGES[code]} className="cursor-pointer">
              <LanguageName code={code} />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent side={placement === 'footer' ? 'top' : 'bottom'} align="end" aria-label={t('select')}>
        <DropdownMenuRadioGroup value={locale} onValueChange={selectLanguage}>
          {languages.map((code) => (
            <DropdownMenuRadioItem
              key={code}
              value={code}
              textValue={LANGUAGES[code]}
              className="min-h-11 cursor-pointer"
            >
              <LanguageName code={code} />
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
