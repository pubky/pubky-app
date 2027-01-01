'use client';

import { useState } from 'react';
import { AlertCircle, Languages, RotateCcw, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type React from 'react';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Progress } from '@/atoms/Progress/Progress';
import { Spinner } from '@/atoms/Spinner/Spinner';
import { Typography } from '@/atoms/Typography/Typography';
import type { UsePostTranslationResult } from '@/hooks/usePostTranslation/usePostTranslation.types';
import { getLanguageDisplayName } from '@/libs/translation/translation.languages';
import type { TranslationErrorReason } from '@/libs/translation/translation.types';
import { cn } from '@/libs/utils/utils';
import { TranslationLanguagePicker } from '../TranslationLanguagePicker/TranslationLanguagePicker';

interface PostTranslationBarProps {
  translation: UsePostTranslationResult;
  className?: string;
}

const stopCardPropagation = (event: React.SyntheticEvent) => event.stopPropagation();

function formatMegabytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

function getErrorCopyKey(
  reason: TranslationErrorReason | null,
): 'errorOffline' | 'errorDownloadFailed' | 'errorUnsupportedPair' | 'errorGeneric' {
  switch (reason) {
    case 'offline':
      return 'errorOffline';
    case 'download_failed':
      return 'errorDownloadFailed';
    case 'unsupported_pair':
      return 'errorUnsupportedPair';
    default:
      return 'errorGeneric';
  }
}

export function PostTranslationBar({ translation, className }: PostTranslationBarProps) {
  const locale = useLocale();
  const t = useTranslations('PostTranslation');
  const [sourcePickerOpen, setSourcePickerOpen] = useState(false);

  if (!translation.shouldShowControl) {
    return null;
  }

  const {
    status,
    showingTranslation,
    sourceLanguage,
    targetLanguage,
    needsSourcePicker,
    progress,
    errorReason,
    hasCachedTranslation,
    translate,
    changeSourceLanguage,
    showOriginal,
    showTranslation,
    cancel,
    retry,
    dismissSourcePicker,
  } = translation;

  const pickerOpen = sourcePickerOpen || needsSourcePicker;
  const handlePickerOpenChange = (nextOpen: boolean) => {
    setSourcePickerOpen(nextOpen);
    if (!nextOpen && needsSourcePicker) {
      dismissSourcePicker();
    }
  };

  const sourceLanguageName = sourceLanguage ? getLanguageDisplayName(sourceLanguage, locale) : null;

  return (
    <Container
      overrideDefaults
      onClick={stopCardPropagation}
      onAuxClick={stopCardPropagation}
      className={cn('mt-1 flex flex-col gap-2', className)}
      data-testid="post-translation-bar"
    >
      {status === 'downloading' || status === 'loading' ? (
        <Container
          overrideDefaults
          className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 px-3 py-2"
          data-testid="post-translation-progress"
          role="status"
          aria-live="polite"
        >
          <Container overrideDefaults className="flex items-center justify-between gap-2">
            <Typography
              as="span"
              overrideDefaults
              className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-secondary-foreground"
              aria-label={
                status === 'downloading' && progress?.percent !== null && progress?.percent !== undefined
                  ? t('downloadingModelPercent', { percent: progress.percent })
                  : undefined
              }
            >
              <Languages aria-hidden="true" className="size-3.5 shrink-0 text-brand" />
              <span className="truncate">{status === 'downloading' ? t('downloadingModel') : t('preparingModel')}</span>
              {status === 'downloading' && progress?.percent !== null && progress?.percent !== undefined && (
                <span className="shrink-0 tabular-nums">{progress.percent}%</span>
              )}
              {status === 'downloading' &&
                progress?.loadedBytes !== undefined &&
                progress?.totalBytes !== undefined &&
                progress.totalBytes > 0 && (
                  <span className="hidden shrink-0 text-muted-foreground sm:inline">
                    ({formatMegabytes(progress.loadedBytes)} / {formatMegabytes(progress.totalBytes)} MB)
                  </span>
                )}
            </Typography>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-1.5 text-xs text-muted-foreground hover:text-foreground"
              onClick={cancel}
              aria-label={t('cancel')}
              data-testid="post-translation-cancel"
            >
              <X aria-hidden="true" className="size-3.5" />
            </Button>
          </Container>
          <Progress value={status === 'downloading' ? (progress?.percent ?? null) : null} className="h-1.5" />
        </Container>
      ) : status === 'translating' ? (
        <Container
          overrideDefaults
          className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground"
          data-testid="post-translation-translating"
          role="status"
          aria-live="polite"
        >
          <Spinner size="sm" />
          <span>{t('translating')}</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-1.5 text-xs text-muted-foreground hover:text-foreground"
            onClick={cancel}
            data-testid="post-translation-cancel"
          >
            {t('cancel')}
          </Button>
        </Container>
      ) : status === 'error' ? (
        <Container
          overrideDefaults
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2"
          role="alert"
          data-testid="post-translation-error"
        >
          <Typography
            as="span"
            overrideDefaults
            className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-destructive"
          >
            <AlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
            <span>{t(getErrorCopyKey(errorReason))}</span>
          </Typography>
          <Container overrideDefaults className="flex items-center gap-2">
            <TranslationLanguagePicker
              mode="source"
              value={sourceLanguage}
              excludeCode={targetLanguage}
              open={pickerOpen}
              onOpenChange={handlePickerOpenChange}
              onSelect={(code) => void changeSourceLanguage(code)}
              trigger={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs font-medium text-secondary-foreground hover:text-foreground"
                  data-testid="post-translation-change-source"
                >
                  {t('changeSource')}
                </Button>
              }
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 gap-1 px-2 text-xs font-medium text-foreground"
              onClick={retry}
              data-testid="post-translation-retry"
            >
              <RotateCcw aria-hidden="true" className="size-3" />
              {t('tryAgain')}
            </Button>
          </Container>
        </Container>
      ) : showingTranslation && sourceLanguageName ? (
        <Container
          overrideDefaults
          className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground"
          data-testid="post-translation-meta"
        >
          <Languages aria-hidden="true" className="size-3.5 shrink-0 text-brand" />
          <span>{t('translatedFrom', { language: sourceLanguageName })}</span>
          <span aria-hidden="true">·</span>
          <TranslationLanguagePicker
            mode="source"
            value={sourceLanguage}
            excludeCode={targetLanguage}
            open={pickerOpen}
            onOpenChange={handlePickerOpenChange}
            onSelect={(code) => void changeSourceLanguage(code)}
            trigger={
              <Button
                type="button"
                variant="link"
                overrideDefaults
                className="cursor-pointer text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                data-testid="post-translation-change-source"
              >
                {t('changeSource')}
              </Button>
            }
          />
          <span aria-hidden="true">·</span>
          <Button
            type="button"
            variant="link"
            overrideDefaults
            className="cursor-pointer text-xs font-medium text-brand underline-offset-4 hover:underline"
            onClick={showOriginal}
            data-testid="post-translation-show-original"
          >
            {t('showOriginal')}
          </Button>
        </Container>
      ) : (
        <Container overrideDefaults className="flex flex-wrap items-center gap-2">
          {needsSourcePicker ? (
            <TranslationLanguagePicker
              mode="source"
              value={sourceLanguage}
              excludeCode={targetLanguage}
              open={pickerOpen}
              onOpenChange={handlePickerOpenChange}
              onSelect={(code) => void changeSourceLanguage(code)}
              trigger={
                <Button
                  type="button"
                  variant="link"
                  overrideDefaults
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-brand"
                  data-testid="post-translation-trigger"
                >
                  <Languages aria-hidden="true" className="size-3.5" />
                  <span>{t('selectSourceLanguage')}</span>
                </Button>
              }
            />
          ) : (
            <Button
              type="button"
              variant="link"
              overrideDefaults
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-brand"
              onClick={hasCachedTranslation ? showTranslation : () => void translate()}
              data-testid="post-translation-trigger"
            >
              <Languages aria-hidden="true" className="size-3.5" />
              <span>{hasCachedTranslation ? t('showTranslation') : t('translate')}</span>
            </Button>
          )}
        </Container>
      )}
    </Container>
  );
}
