'use client';

import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Typography } from '@/atoms/Typography/Typography';
import { isTranslationTargetLanguageCode } from '@/libs/translation/translation.languages';
import { clearCachedTranslationModels, getCachedTranslationModelsStats } from '@/libs/translation/translation.models';
import type { CachedModelsStats } from '@/libs/translation/translation.types';
import { TranslationLanguagePicker } from '@/molecules/TranslationLanguagePicker/TranslationLanguagePicker';
import { useTranslationStore } from '@/stores/translation/translation.store';

function formatCachedSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 10 ? `${Math.round(mb)} MB` : `${mb.toFixed(1)} MB`;
}

export function TranslationSettings() {
  const t = useTranslations('PostTranslation');
  const targetLanguage = useTranslationStore((state) => state.targetLanguage);
  const setTargetLanguage = useTranslationStore((state) => state.setTargetLanguage);
  const [cacheStats, setCacheStats] = useState<CachedModelsStats | null>(null);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getCachedTranslationModelsStats().then((stats) => {
      if (!cancelled) setCacheStats(stats);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleClearCache = async () => {
    setClearing(true);
    try {
      await clearCachedTranslationModels();
      setCacheStats({ fileCount: 0, totalBytes: 0 });
    } finally {
      setClearing(false);
    }
  };

  return (
    <Container overrideDefaults className="flex w-full flex-col items-start gap-6">
      <Container overrideDefaults className="flex w-full flex-col items-start gap-2">
        <Typography as="label" overrideDefaults className="text-sm font-medium text-foreground">
          {t('settingsTargetLabel')}
        </Typography>
        <TranslationLanguagePicker
          mode="target"
          value={targetLanguage}
          onSelect={(code) => {
            if (isTranslationTargetLanguageCode(code)) {
              setTargetLanguage(code);
            }
          }}
        />
        <Typography as="p" overrideDefaults className="text-sm leading-5 text-muted-foreground">
          {t('settingsLocalNote')}
        </Typography>
      </Container>

      {cacheStats && cacheStats.totalBytes > 0 && (
        <Container
          overrideDefaults
          className="flex w-full flex-wrap items-center justify-between gap-3 border-t border-border pt-4"
          data-testid="translation-cache-section"
        >
          <Typography as="p" overrideDefaults className="text-sm text-secondary-foreground">
            {t('cachedModelsSize', { size: formatCachedSize(cacheStats.totalBytes) })}
          </Typography>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={clearing}
            onClick={() => void handleClearCache()}
            data-testid="translation-clear-cache-btn"
          >
            <Trash2 aria-hidden="true" className="size-4" />
            {t('clearCachedModels')}
          </Button>
        </Container>
      )}
    </Container>
  );
}
