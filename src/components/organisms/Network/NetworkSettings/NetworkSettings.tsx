'use client';

import { Container } from '@/atoms/Container/Container';
import { buildHasNexus } from '@/config/nexus';
import { useReadsLocalIndex } from '@/hooks/useReadSources/useReadSources';
import { NetworkReadSource } from '../NetworkReadSource/NetworkReadSource';
import { NetworkStats } from '../NetworkStats/NetworkStats';

/** Settings > Network: where the app reads from in a build with Nexus, then the stats while the local index reads. */
export function NetworkSettings() {
  const readsLocal = useReadsLocalIndex();
  return (
    <Container overrideDefaults className="flex w-full flex-col gap-6">
      {buildHasNexus() && <NetworkReadSource />}
      {readsLocal && <NetworkStats />}
    </Container>
  );
}
