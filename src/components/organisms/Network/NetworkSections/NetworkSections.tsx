'use client';

import { useEffect } from 'react';
import type { SocialStats } from '@synonymdev/pubky-indexer/social';
import { Activity, Clock, CloudCheck, Database, Info, type LucideIcon, SlidersHorizontal, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import { cn } from '@/libs/utils/utils';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { WHAT_WORKS } from '@/services/indexer/capabilities.copy';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { syncOf, type SyncView } from '../network.sync';
import { NetworkActivity } from '../NetworkActivity/NetworkActivity';
import { NetworkCapabilities } from '../NetworkCapabilities/NetworkCapabilities';
import { NetworkDeveloper } from '../NetworkDeveloper/NetworkDeveloper';
import { NetworkHistory } from '../NetworkHistory/NetworkHistory';
import { NetworkReach } from '../NetworkReach/NetworkReach';
import { NetworkSavedCopy } from '../NetworkSavedCopy/NetworkSavedCopy';
import { NetworkSectionNav, SECTION_SCROLL_MARGIN } from '../NetworkSectionNav/NetworkSectionNav';
import { NetworkStorage } from '../NetworkStorage/NetworkStorage';
import { type PageIndex, usePageIndex } from '../useNetworkIndex';
import { type NetworkStatsState, useNetworkStats } from '../useNetworkStats';
import { useNow } from '../useNow';

export type SectionId = 'reach' | 'history' | 'storage' | 'saved-copy' | 'activity' | 'what-works' | 'developer';

/** The seven details of the local index, in the order the sync details list them and the Network page shows them. */
export const SECTIONS: ReadonlyArray<{ id: SectionId; icon: LucideIcon; label: string }> = [
  { id: 'reach', icon: Users, label: 'reach' },
  { id: 'history', icon: Clock, label: 'history' },
  { id: 'storage', icon: Database, label: 'storage' },
  { id: 'saved-copy', icon: CloudCheck, label: 'savedCopy' },
  { id: 'activity', icon: Activity, label: 'activity' },
  { id: WHAT_WORKS.anchor, icon: Info, label: 'capabilities' },
  { id: 'developer', icon: SlidersHorizontal, label: 'developer' },
];

/** What every section reads: the index with its lists, its count, and the state the indicator shows. */
export interface SectionData {
  status: IndexerStatus;
  page: PageIndex;
  stats: SocialStats | null;
  deviceBytes: number | null;
  view: SyncView;
  nowMs: number;
  /** When the count was taken and how long it took, with the way to count again. */
  count: Pick<NetworkStatsState, 'countMs' | 'counting' | 'refresh'>;
  /** In the sync details: closes them as a link leaves for another page. Absent on the Network page itself. */
  onNavigate?: () => void;
}

/** One section's body, the same in the sync details and on the Network page. */
export function NetworkSectionBody({ id, data }: { id: SectionId; data: SectionData }) {
  switch (id) {
    case 'reach':
      return <NetworkReach data={data} />;
    case 'history':
      return <NetworkHistory data={data} />;
    case 'storage':
      return <NetworkStorage data={data} />;
    case 'saved-copy':
      return <NetworkSavedCopy data={data} />;
    case 'activity':
      return <NetworkActivity data={data} />;
    case 'what-works':
      return <NetworkCapabilities />;
    case 'developer':
      return <NetworkDeveloper data={data} />;
  }
}

/**
 * The Network page's sections while the local index reads: the seven details the sync details list, each under its
 * own anchor, through the same component as there.
 */
export function NetworkSections() {
  const t = useTranslations('NetworkSync');
  const page = usePageIndex();
  const online = useNetworkStatus();
  const nowMs = useNow(page.status?.asOf);
  const { stats, deviceBytes, countMs, counting, refresh } = useNetworkStats(page.status !== null);
  const counted = stats !== null;

  // A link to a section lands before the count that fills it: scroll to it once it is there.
  useEffect(() => {
    if (!counted || window.location.hash.length < 2) return;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [counted]);

  if (page.status === null) return null;
  const data: SectionData = {
    status: page.status,
    page,
    stats,
    deviceBytes,
    view: syncOf(page.status, online, nowMs),
    nowMs,
    count: { countMs, counting, refresh },
  };
  return (
    <Container overrideDefaults className="flex w-full flex-col gap-6" data-testid="network-sections">
      <NetworkSectionNav sections={SECTIONS.map(({ id, label }) => ({ id, label: t(label) }))} />
      {SECTIONS.map(({ id, icon, label }) => (
        <section key={id} id={id} className={cn('w-full', SECTION_SCROLL_MARGIN)} data-testid={`network-section-${id}`}>
          <SettingsSectionCard icon={icon} title={t(label)} wrapChildren={false}>
            <NetworkSectionBody id={id} data={data} />
          </SettingsSectionCard>
        </section>
      ))}
    </Container>
  );
}
