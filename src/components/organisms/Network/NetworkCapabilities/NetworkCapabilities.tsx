'use client';

import { useTranslations } from 'next-intl';
import { WHAT_WORKS } from '@/services/indexer/capabilities.copy';
import { NetworkBlock } from '../NetworkBlock/NetworkBlock';
import { NetworkCapabilityList } from '../NetworkCapabilityList/NetworkCapabilityList';
import { NetworkMore } from '../NetworkMore/NetworkMore';

/** What works while the app reads the local index, in three plain groups, then feature by feature. */
export function NetworkCapabilities() {
  const t = useTranslations('NetworkSync');
  return (
    <div className="flex w-full flex-col" data-testid="network-capabilities">
      <NetworkBlock title={t('capabilitiesReadyTitle')}>{t('capabilitiesReadyBody')}</NetworkBlock>
      <NetworkBlock title={t('capabilitiesNetworkTitle')}>{t('capabilitiesNetworkBody')}</NetworkBlock>
      <NetworkBlock title={t('capabilitiesLimitedTitle')}>{t('capabilitiesLimitedBody')}</NetworkBlock>
      <NetworkMore title={t('featureByFeature')} line={WHAT_WORKS.description} data-testid="network-capabilities-more">
        <NetworkCapabilityList />
      </NetworkMore>
    </div>
  );
}
