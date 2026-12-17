'use client';

import { useEffect } from 'react';
import { Activity, Clock, CloudCheck, Database, Info, type LucideIcon, SlidersHorizontal, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import type { SocialStats } from '@/libs/indexer/social';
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
import { NetworkStorage } from '../NetworkStorage/NetworkStorage';
import { type PageIndex, usePageIndex } from '../useNetworkIndex';
import { useNetworkStats } from '../useNetworkStats';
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
}

/** Whether the people in reach are still found: the first sync runs, or nothing was counted yet. */
export const reachChecking = ({ status, stats, view }: SectionData): boolean =>
  stats === null || (view.kind === 'syncing' && status.firstSyncPending);

/** One section's body, the same in the sync details and on the Network page. */
export function NetworkSectionBody({ id, data }: { id: SectionId; data: SectionData }) {
  switch (id) {
    case 'reach':
      return <NetworkReach stats={data.stats} checking={reachChecking(data)} />;
    case 'history':
      return <NetworkHistory status={data.status} stats={data.stats} />;
    case 'storage':
      return <NetworkStorage status={data.status} stats={data.stats} deviceBytes={data.deviceBytes} />;
    case 'saved-copy':
      return <NetworkSavedCopy />;
    case 'activity':
      return <NetworkActivity view={data.view} page={data.page} />;
    case 'what-works':
      return <NetworkCapabilities />;
    case 'developer':
      return <NetworkDeveloper status={data.status} />;
  }
}

/** The page's anchors sit clear of the header that covers the top of the page. */
const SCROLL_MARGIN =
  'scroll-mt-[calc(var(--settings-mobile-chrome-height)+1rem)] lg:scroll-mt-[calc(var(--header-offset-main)+1rem)]';

/**
 * The Network page's sections while the local index reads: the seven details the sync details list, each under its
 * own anchor, through the same component as there.
 */
export function NetworkSections() {
  const t = useTranslations('NetworkSync');
  const page = usePageIndex();
  const online = useNetworkStatus();
  const nowMs = useNow(page.status?.asOf);
  const { stats, deviceBytes } = useNetworkStats(page.status !== null);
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
  };
  return (
    <Container overrideDefaults className="flex w-full flex-col gap-6" data-testid="network-sections">
      {SECTIONS.map(({ id, icon, label }) => (
        <section key={id} id={id} className={cn('w-full', SCROLL_MARGIN)} data-testid={`network-section-${id}`}>
          <SettingsSectionCard icon={icon} title={t(label)} wrapChildren={false}>
            <NetworkSectionBody id={id} data={data} />
          </SettingsSectionCard>
        </section>
      ))}
    </Container>
  );
}
