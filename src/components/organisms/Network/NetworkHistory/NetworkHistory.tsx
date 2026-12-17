'use client';

import { useLocale, useTranslations } from 'next-intl';
import { RadioGroup, RadioGroupItem } from '@/atoms/RadioGroup/RadioGroup';
import { INDEXER_HISTORY_CHOICES } from '@/config/indexer';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { SocialStats } from '@/libs/indexer/social';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { historyBytes, keptDays } from '../network.controls';
import { formatBytes } from '../network.format';
import { NetworkBlock } from '../NetworkBlock/NetworkBlock';
import { useIndexSettings } from '../useIndexSettings';
import { useNow } from '../useNow';

/** How far back posts are kept ready, and the choice of it, each with about what it holds here. */
export function NetworkHistory({ status, stats }: { status: IndexerStatus; stats: SocialStats | null }) {
  const t = useTranslations('NetworkSync');
  const controls = useTranslations('NetworkControls');
  const locale = useLocale();
  const settings = useIndexSettings();
  const nowMs = useNow(status.asOf);
  if (settings === null) return null;
  const days = keptDays(status, nowMs);
  return (
    <div className="flex w-full flex-col" data-testid="network-history">
      <NetworkBlock title={t('historyTitle', { days: settings.windowDays })}>{t('historyBody')}</NetworkBlock>
      <RadioGroup
        aria-label={t('history')}
        value={String(settings.windowDays)}
        onValueChange={(value) => IndexerController.updateLocalIndexSettings({ windowDays: Number(value) })}
        className="mt-3 w-full grid-cols-2 gap-3"
      >
        {INDEXER_HISTORY_CHOICES.map((choice) => {
          const bytes = historyBytes(stats, days, choice);
          return (
            <RadioGroupItem
              key={choice}
              id={`network-history-${choice}`}
              value={String(choice)}
              label={choice === 365 ? controls('historyYear') : t('historyValue', { days: choice })}
              description={bytes === null ? undefined : controls('historyBytes', { size: formatBytes(bytes, locale) })}
              variant="box"
            />
          );
        })}
      </RadioGroup>
    </div>
  );
}
