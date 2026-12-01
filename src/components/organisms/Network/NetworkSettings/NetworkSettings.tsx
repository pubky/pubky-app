'use client';

import { Network } from 'lucide-react';
import { Typography } from '@/atoms/Typography/Typography';
import { hasLocalIndexSource } from '@/config/nexus';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { NetworkStats } from '../NetworkStats/NetworkStats';

/** Settings > Network: the indexer stats, on a build that reads from the local index. */
export function NetworkSettings() {
  if (!hasLocalIndexSource()) {
    return (
      <SettingsSectionCard icon={Network} title={'Indexer stats'}>
        <Typography as="p" size="md" className="text-secondary-foreground">
          {'This build reads from Nexus, so this device keeps no index of its own.'}
        </Typography>
      </SettingsSectionCard>
    );
  }
  return <NetworkStats />;
}
