'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Switch } from '@/atoms/Switch/Switch';
import { IndexerController } from '@/controllers/indexer/indexer';
import { useLocalIndexKeptElsewhere } from '@/hooks/useReadSources/useReadSources';
import { NetworkBlock } from '../NetworkBlock/NetworkBlock';
import { type ConfirmAsk, NetworkConfirm } from '../NetworkConfirm/NetworkConfirm';
import { NetworkCta } from '../NetworkCta/NetworkCta';
import { useIndexSettings } from '../useIndexSettings';

/** Whether a saved copy is kept: by this device, or by the always-on indexer that keeps the index for it. */
export function useSavedCopyOn(): boolean | null {
  const settings = useIndexSettings();
  const kept = useLocalIndexKeptElsewhere();
  return settings === null ? null : kept || settings.savedCopy;
}

/** The copy of the index in the account's own storage: what it is for, who keeps it, and the choice of keeping it. */
export function NetworkSavedCopy() {
  const t = useTranslations('NetworkSync');
  const controls = useTranslations('NetworkControls');
  const settings = useIndexSettings();
  const kept = useLocalIndexKeptElsewhere();
  const [ask, setAsk] = useState<ConfirmAsk | null>(null);
  if (settings === null) return null;
  const remove = () =>
    setAsk({
      title: controls('deleteConfirmTitle'),
      body: controls('deleteConfirmBody'),
      action: controls('deleteConfirmAction'),
      destructive: true,
      run: () => IndexerController.deleteLocalIndexSavedCopy(),
    });
  return (
    <div className="flex w-full flex-col" data-testid="network-saved-copy">
      {kept ? (
        <NetworkBlock title={t('savedCopyKeptTitle')}>{t('savedCopyKeptBody')}</NetworkBlock>
      ) : settings.savedCopy ? (
        <NetworkBlock title={t('savedCopyOn')}>{t('savedCopyBody')}</NetworkBlock>
      ) : (
        <NetworkBlock title={t('savedCopyOff')}>{t('savedCopyOffBody')}</NetworkBlock>
      )}
      <NetworkBlock title={t('savedCopyIncludedTitle')}>{t('savedCopyIncludedBody')}</NetworkBlock>
      <div className="mt-3 flex w-full items-center justify-between gap-4">
        <label htmlFor="network-saved-copy-switch" className="text-sm leading-5 font-semibold">
          {t('savedCopy')}
        </label>
        <Switch
          id="network-saved-copy-switch"
          checked={settings.savedCopy}
          onCheckedChange={(savedCopy) => IndexerController.updateLocalIndexSettings({ savedCopy })}
        />
      </div>
      <NetworkCta onClick={remove} className="mt-3 w-full" data-testid="network-saved-copy-delete">
        {controls('deleteSaved')}
      </NetworkCta>
      <NetworkConfirm ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}
