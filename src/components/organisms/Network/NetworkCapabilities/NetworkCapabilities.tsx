'use client';

import { useTranslations } from 'next-intl';
import { NetworkBlock } from '../NetworkBlock/NetworkBlock';

/** What works while the app reads the local index, in three plain groups: ready, ranging over the network, limited. */
export function NetworkCapabilities() {
  const t = useTranslations('NetworkSync');
  return (
    <div className="flex w-full flex-col" data-testid="network-capabilities">
      <NetworkBlock title={t('capabilitiesReadyTitle')}>{t('capabilitiesReadyBody')}</NetworkBlock>
      <NetworkBlock title={t('capabilitiesNetworkTitle')}>{t('capabilitiesNetworkBody')}</NetworkBlock>
      <NetworkBlock title={t('capabilitiesLimitedTitle')}>{t('capabilitiesLimitedBody')}</NetworkBlock>
    </div>
  );
}
