'use client';

import { useLocale, useTranslations } from 'next-intl';
import { RadioGroup, RadioGroupItem } from '@/atoms/RadioGroup/RadioGroup';
import { INDEXER_HISTORY_CHOICES } from '@/config/indexer';
import { historyBytes, keptDays } from '../network.controls';
import { formatBytes } from '../network.format';
import { NetworkBlock } from '../NetworkBlock/NetworkBlock';
import { NetworkChange } from '../NetworkChange/NetworkChange';
import { NetworkFeeds } from '../NetworkFeeds/NetworkFeeds';
import { NetworkMore } from '../NetworkMore/NetworkMore';
import type { SectionData } from '../NetworkSections/NetworkSections';
import { useControlChange } from '../useControlChange';
import { useIndexSettings } from '../useIndexSettings';

/** How far back posts are kept ready, and the choice of it, each with about what it holds here. */
export function NetworkHistory({ data }: { data: SectionData }) {
  const { status, stats, nowMs } = data;
  const t = useTranslations('NetworkSync');
  const controls = useTranslations('NetworkControls');
  const locale = useLocale();
  const settings = useIndexSettings();
  const [changing, update] = useControlChange(status, settings);
  if (settings === null) return null;
  const days = keptDays(status, nowMs);
  return (
    <div className="flex w-full flex-col" data-testid="network-history">
      <NetworkBlock title={t('historyTitle', { days: settings.windowDays })}>{t('historyBody')}</NetworkBlock>
      <RadioGroup
        aria-label={t('history')}
        value={String(settings.windowDays)}
        onValueChange={(value) => update({ windowDays: Number(value) })}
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
      {changing !== null && <NetworkChange line={changing} />}
      {stats !== null && (
        <NetworkMore
          title={'Feeds'}
          line={'Posts each feed can show right now, before filters.'}
          data-testid="network-history-feeds"
        >
          <NetworkFeeds feeds={stats.feeds} />
        </NetworkMore>
      )}
    </div>
  );
}
