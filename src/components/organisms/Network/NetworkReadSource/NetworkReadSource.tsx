'use client';

import { Network } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Typography } from '@/atoms/Typography/Typography';
import { getIndexerSources } from '@/config/nexus';
import { ReadSourceController } from '@/controllers/read-source/read-source';
import {
  useLocalIndexKeptElsewhere,
  useReadReason,
  useReadsLocalIndex,
  useReadSourceChoice,
} from '@/hooks/useReadSources/useReadSources';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { SettingsSwitchGroup } from '@/molecules/Settings/SettingsSwitchGroup/SettingsSwitchGroup';
import { SettingsSwitchItem } from '@/molecules/Settings/SettingsSwitchItem/SettingsSwitchItem';
import type { ReadReason } from '@/services/read-source/read-source';

const READ_REASON_KEYS = {
  nexus: 'stateNexus',
  build: 'stateBuild',
  choice: 'stateChoice',
  failover: 'stateFailover',
} as const satisfies Record<ReadReason, string>;

/**
 * Why the app reads from this device, for the network mark: the user turned Nexus off, or Nexus is not answering.
 * `null` while Nexus reads or the build reads the local index anyway, where the mark says nothing new.
 */
export function useLocalReadReasonLine(): string | null {
  const t = useTranslations('NetworkReadSource');
  const reason = useReadReason();
  return reason === 'choice' || reason === 'failover' ? t(READ_REASON_KEYS[reason]) : null;
}

/**
 * Settings > Network: where the app reads from now, and the user's say in it while the build has both sources. The
 * failover answer is only asked by a Nexus-first build, and stays changeable here.
 */
export function NetworkReadSource() {
  const t = useTranslations('NetworkReadSource');
  const reason = useReadReason();
  const choice = useReadSourceChoice();
  const keptElsewhere = useLocalIndexKeptElsewhere();
  // Said only while the app reads the local index: while Nexus reads, no index runs here to say it is so now.
  const kept = useReadsLocalIndex() && keptElsewhere;
  const build = getIndexerSources();
  const choosable = build.includes('local');

  return (
    <Container overrideDefaults className="w-full" data-testid="network-read-source">
      <SettingsSectionCard icon={Network} title={t('title')}>
        <Typography as="p" size="md" className="text-secondary-foreground" data-testid="network-read-source-state">
          {t(READ_REASON_KEYS[reason])}
        </Typography>
        {kept && (
          <Typography as="p" size="md" className="text-secondary-foreground" data-testid="network-read-source-kept">
            {t('stateKeptElsewhere')}
          </Typography>
        )}
        {choosable && (
          <SettingsSwitchGroup>
            <SettingsSwitchItem
              id="read-source-use-nexus"
              label={t('useNexus')}
              description={t('useNexusDescription')}
              checked={choice.useNexus}
              onChange={ReadSourceController.setUseNexus}
            />
            {build[0] === 'nexus' && (
              <SettingsSwitchItem
                id="read-source-failover"
                label={t('failover')}
                description={t('failoverDescription')}
                checked={choice.failover === 'accepted'}
                disabled={!choice.useNexus}
                onChange={ReadSourceController.answerFailover}
              />
            )}
          </SettingsSwitchGroup>
        )}
      </SettingsSectionCard>
    </Container>
  );
}
