'use client';

import { useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type React from 'react';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Input } from '@/atoms/Input/Input';
import { Popover, PopoverContent, PopoverTrigger } from '@/atoms/Popover/Popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/atoms/Sheet/Sheet';
import { Typography } from '@/atoms/Typography/Typography';
import { useIsHydrated } from '@/hooks/useIsHydrated/useIsHydrated';
import { useIsMobile } from '@/hooks/useIsMobile/useIsMobile';
import {
  getLanguageDisplayName,
  getLanguageNativeName,
  TRANSLATION_SOURCE_LANGUAGES,
  TRANSLATION_TARGET_LANGUAGES,
} from '@/libs/translation/translation.languages';
import type { TranslationLanguageCode } from '@/libs/translation/translation.types';
import { cn } from '@/libs/utils/utils';

interface TranslationLanguagePickerProps {
  /** 'target' offers all targetable languages (Settings); 'source' offers all source languages (per-post override). */
  mode: 'target' | 'source';
  value: TranslationLanguageCode | null;
  onSelect: (code: TranslationLanguageCode) => void;
  /** Optional controlled open state (e.g. auto-opened when detection is uncertain). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Exclude a language code (e.g. omit the current target language when picking a source language). */
  excludeCode?: TranslationLanguageCode;
  /** Custom trigger element; falls back to a settings-style selector button when omitted. */
  trigger?: React.ReactNode;
  title?: string;
  align?: 'start' | 'center' | 'end';
  disabled?: boolean;
  className?: string;
}

const stopPropagation = (event: React.SyntheticEvent) => event.stopPropagation();

export function TranslationLanguagePicker({
  mode,
  value,
  onSelect,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  excludeCode,
  trigger,
  title,
  align = 'start',
  disabled = false,
  className,
}: TranslationLanguagePickerProps) {
  const locale = useLocale();
  const t = useTranslations('PostTranslation');
  const mobile = useIsMobile();
  const hydrated = useIsHydrated();
  const [internalOpen, setInternalOpen] = useState(false);
  const [query, setQuery] = useState('');

  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = (nextOpen: boolean) => {
    if (!nextOpen) setQuery('');
    if (isControlled) {
      controlledOnOpenChange?.(nextOpen);
    } else {
      setInternalOpen(nextOpen);
    }
  };

  const rawLanguages = mode === 'target' ? TRANSLATION_TARGET_LANGUAGES : TRANSLATION_SOURCE_LANGUAGES;
  const sortedLanguages = rawLanguages
    .filter((lang) => lang.code !== excludeCode)
    .map((lang) => ({
      code: lang.code,
      displayName: getLanguageDisplayName(lang.code, locale),
      nativeName: getLanguageNativeName(lang.code),
      fallbackName: lang.fallbackName,
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, locale));

  const normalizedQuery = query.trim().toLowerCase();
  const filteredLanguages = normalizedQuery
    ? sortedLanguages.filter(
        (lang) =>
          lang.displayName.toLowerCase().includes(normalizedQuery) ||
          lang.nativeName.toLowerCase().includes(normalizedQuery) ||
          lang.fallbackName.toLowerCase().includes(normalizedQuery) ||
          lang.code.toLowerCase() === normalizedQuery,
      )
    : sortedLanguages;

  const selectedLabel = value ? getLanguageDisplayName(value, locale) : t('selectLanguage');
  const selectedNative = value ? getLanguageNativeName(value) : null;
  const headingText = title ?? (mode === 'target' ? t('selectTargetLanguage') : t('selectSourceLanguage'));

  const handleSelect = (code: TranslationLanguageCode) => {
    setOpen(false);
    onSelect(code);
  };

  const defaultTrigger = (
    <Button
      type="button"
      disabled={disabled}
      variant="outline"
      className={cn('h-11 w-full justify-between rounded-md px-3 text-base sm:w-72 lg:h-9', className)}
      aria-label={`${headingText} · ${selectedLabel}`}
      data-testid={mode === 'target' ? 'translation-target-language-trigger' : 'translation-source-language-trigger'}
    >
      <span className="inline-flex min-w-0 items-center gap-2 truncate">
        <span className="truncate">{selectedLabel}</span>
        {selectedNative && selectedNative.toLowerCase() !== selectedLabel.toLowerCase() && (
          <span className="truncate text-sm font-normal text-muted-foreground">{selectedNative}</span>
        )}
      </span>
      <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
    </Button>
  );

  const triggerNode = trigger ?? defaultTrigger;
  const showSheet = mobile && hydrated;

  const listBody = (
    <Container overrideDefaults className="flex flex-col gap-2" onClick={stopPropagation} onAuxClick={stopPropagation}>
      <Container overrideDefaults className="relative flex items-center">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('searchLanguages')}
          aria-label={t('searchLanguages')}
          className="pl-9 text-sm"
          data-testid="translation-language-search"
        />
      </Container>

      <Container
        overrideDefaults
        role="listbox"
        aria-label={headingText}
        className={cn('flex flex-col gap-0.5 overflow-y-auto', showSheet ? 'max-h-[55dvh]' : 'max-h-64')}
      >
        {filteredLanguages.length === 0 ? (
          <Typography as="p" overrideDefaults className="px-3 py-4 text-center text-sm text-muted-foreground">
            {t('noLanguagesFound')}
          </Typography>
        ) : (
          filteredLanguages.map((lang) => {
            const isSelected = lang.code === value;
            const showNative = lang.nativeName.toLowerCase() !== lang.displayName.toLowerCase();
            return (
              <Button
                key={lang.code}
                type="button"
                variant="ghost"
                role="option"
                aria-selected={isSelected}
                className={cn(
                  'w-full justify-between rounded-md px-3 text-left font-normal',
                  showSheet ? 'min-h-11 text-base' : 'h-9 text-sm',
                  isSelected && 'bg-accent font-medium text-accent-foreground',
                )}
                onClick={() => handleSelect(lang.code)}
                data-testid={`translation-lang-option-${lang.code}`}
              >
                <span className="inline-flex min-w-0 items-center gap-2 truncate">
                  <span className="truncate">{lang.displayName}</span>
                  {showNative && <span className="truncate text-xs text-muted-foreground">{lang.nativeName}</span>}
                </span>
                {isSelected && <Check aria-hidden="true" className="size-4 shrink-0 text-brand" />}
              </Button>
            );
          })
        )}
      </Container>
    </Container>
  );

  if (showSheet) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>{triggerNode}</SheetTrigger>
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          onClick={stopPropagation}
          className="max-h-[85dvh] overflow-y-auto pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        >
          <SheetHeader className="mb-3">
            <SheetTitle>{headingText}</SheetTitle>
          </SheetHeader>
          {listBody}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{triggerNode}</PopoverTrigger>
      <PopoverContent align={align} sideOffset={6} className="w-72 p-3">
        {listBody}
      </PopoverContent>
    </Popover>
  );
}
