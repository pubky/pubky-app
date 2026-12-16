'use client';

import { Network } from 'lucide-react';
import { Typography } from '@/atoms/Typography/Typography';
import { useReadsLocalIndex } from '@/hooks/useReadSources/useReadSources';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { NetworkStats } from '../NetworkStats/NetworkStats';

/** Settings > Network: the indexer stats, while the local index reads. */
export function NetworkSettings() {
  const readsLocal = useReadsLocalIndex();
  if (!readsLocal) {
    return (
      <SettingsSectionCard icon={Network} title={'Indexer stats'}>
        <Typography as="p" size="md" className="text-secondary-foreground">
          {'Reads come from Nexus now, so the local index does not run.'}
        </Typography>
      </SettingsSectionCard>
    );
  }
  return <NetworkStats />;
}
