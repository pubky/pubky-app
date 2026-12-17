'use client';

import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { RadioGroup, RadioGroupItem } from '@/atoms/RadioGroup/RadioGroup';
import { INDEXER_STORAGE_CHOICES_MB } from '@/config/indexer';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { SocialStats } from '@/libs/indexer/social';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { formatMegabytes, removedByLimit, usedBytes } from '../network.controls';
import { formatBytes } from '../network.format';
import { NetworkBlock } from '../NetworkBlock/NetworkBlock';
import { type ConfirmAsk, NetworkConfirm } from '../NetworkConfirm/NetworkConfirm';
import { NetworkCta } from '../NetworkCta/NetworkCta';
import { useIndexSettings } from '../useIndexSettings';

/** The index's size on this device as the Storage row and title read it: used of the limit, in MB. */
export function useStorageFigure(status: IndexerStatus, stats: SocialStats | null): string | null {
  const t = useTranslations('NetworkSync');
  const locale = useLocale();
  const settings = useIndexSettings();
  const used = usedBytes(status, stats);
  if (used === null || settings === null) return null;
  const mb = formatMegabytes(used, locale);
  return settings.storageLimitMb === null
    ? t('storageValueNoLimit', { used: mb })
    : t('storageValue', { used: mb, limit: settings.storageLimitMb });
}

interface NetworkStorageProps {
  status: IndexerStatus;
  stats: SocialStats | null;
  /** All of this site's data on the device, `null` where the browser does not say. */
  deviceBytes: number | null;
}

/** What the index takes on this device, the most it may take, and the way to build it again from the start. */
export function NetworkStorage({ status, stats, deviceBytes }: NetworkStorageProps) {
  const t = useTranslations('NetworkSync');
  const controls = useTranslations('NetworkControls');
  const locale = useLocale();
  const settings = useIndexSettings();
  const [ask, setAsk] = useState<ConfirmAsk | null>(null);
  if (settings === null) return null;

  const used = usedBytes(status, stats);
  const limitLabel = (mb: number | null) => (mb === null ? controls('limitNone') : controls('limitMb', { mb }));
  const choose = (value: string) => {
    const mb = value === 'none' ? null : Number(value);
    const removed = removedByLimit(used, mb);
    if (removed === null) {
      IndexerController.updateLocalIndexSettings({ storageLimitMb: mb });
      return;
    }
    setAsk({
      title: controls('limitConfirmTitle', { limit: limitLabel(mb) }),
      body: controls('limitConfirmBody', { size: formatBytes(removed, locale) }),
      action: controls('limitConfirmAction'),
      run: () => IndexerController.updateLocalIndexSettings({ storageLimitMb: mb }),
    });
  };
  const rebuild = () =>
    setAsk({
      title: controls('rebuildTitle'),
      body: controls('rebuildBody'),
      action: controls('rebuildConfirm'),
      icon: <RotateCcw aria-hidden="true" />,
      destructive: true,
      run: () => IndexerController.clearLocalIndex(),
    });

  const mb = used === null ? null : formatMegabytes(used, locale);
  const title =
    mb === null
      ? t('checkingValue')
      : settings.storageLimitMb === null
        ? t('storageTitleNoLimit', { used: mb })
        : t('storageTitle', { used: mb, limit: settings.storageLimitMb });
  return (
    <div className="flex w-full flex-col" data-testid="network-storage">
      <NetworkBlock title={title}>{t('storageBody')}</NetworkBlock>
      <RadioGroup
        aria-label={t('storage')}
        value={settings.storageLimitMb === null ? 'none' : String(settings.storageLimitMb)}
        onValueChange={choose}
        className="mt-3 w-full grid-cols-2 gap-3"
      >
        {INDEXER_STORAGE_CHOICES_MB.map((choice) => (
          <RadioGroupItem
            key={choice ?? 'none'}
            id={`network-storage-${choice ?? 'none'}`}
            value={choice === null ? 'none' : String(choice)}
            label={limitLabel(choice)}
            variant="box"
          />
        ))}
      </RadioGroup>
      {deviceBytes !== null && (
        <p className="mt-3 text-xs leading-4 font-medium text-muted-foreground" data-testid="network-storage-site-data">
          {controls('siteData', { size: formatBytes(deviceBytes, locale) })}
        </p>
      )}
      <NetworkCta onClick={rebuild} className="mt-3 w-full" data-testid="network-storage-rebuild">
        {t('rebuildOpen')}
      </NetworkCta>
      <NetworkConfirm ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}
