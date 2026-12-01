'use client';

import {
  Activity,
  Database,
  HardDriveUpload,
  MousePointerClick,
  Network,
  Newspaper,
  RefreshCw,
  Server,
  UsersRound,
  Waypoints,
} from 'lucide-react';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
import { Typography } from '@/atoms/Typography/Typography';
import { useLocalIndexStatus } from '@/hooks/useLocalIndexStatus/useLocalIndexStatus';
import type { SocialStats } from '@/libs/indexer/social';
import { cn } from '@/libs/utils/utils';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { LocalIndexStatus } from '@/organisms/Settings/LocalIndexStatus/LocalIndexStatus';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { formatBytes, formatCount, plural, postsOf, tagsOf } from '../network.format';
import { NetworkDepth } from '../NetworkDepth/NetworkDepth';
import { NetworkFeeds } from '../NetworkFeeds/NetworkFeeds';
import { type NetworkFigure, NetworkFigures } from '../NetworkFigures/NetworkFigures';
import { NetworkHomeservers } from '../NetworkHomeservers/NetworkHomeservers';
import { NetworkOnDemand } from '../NetworkOnDemand/NetworkOnDemand';
import { NetworkPeople } from '../NetworkPeople/NetworkPeople';
import { NetworkSavedCopy } from '../NetworkSavedCopy/NetworkSavedCopy';
import { NetworkStored } from '../NetworkStored/NetworkStored';
import { useNetworkStats } from '../useNetworkStats';
import { isReading, stateSentence } from './NetworkStats.utils';

function figuresOf(stats: SocialStats, deviceBytes: number | null): NetworkFigure[] {
  const { totals } = stats;
  const reached = stats.homeservers.filter(({ people }) => people > 0).length;
  return [
    {
      id: 'people',
      label: 'People',
      value: formatCount(stats.people),
      detail: `on ${plural(reached, 'homeserver', 'homeservers')}`,
    },
    {
      id: 'posts',
      label: 'Posts',
      value: formatCount(postsOf(totals)),
      detail: `${plural(totals.replies, 'reply', 'replies')}, ${plural(totals.reposts, 'repost', 'reposts')}`,
    },
    {
      id: 'tags',
      label: 'Tags',
      value: formatCount(tagsOf(totals)),
      detail: `${formatCount(totals.postTags)} on posts, ${formatCount(totals.userTags)} on people`,
    },
    {
      id: 'device',
      label: 'On this device',
      value: formatBytes(deviceBytes ?? totals.estimatedBytes),
      detail: `all site data, ${formatBytes(totals.estimatedBytes)} of it records`,
    },
  ];
}

function StatsSkeleton() {
  return (
    <Container overrideDefaults className="flex w-full flex-col gap-6" data-testid="network-stats-loading">
      <div className="grid w-full grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border md:grid-cols-4">
        {[0, 1, 2, 3].map((cell) => (
          <div key={cell} className="flex flex-col gap-3 bg-card p-4 md:p-5">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-7 w-20" />
            <Skeleton className="h-3 w-24" />
          </div>
        ))}
      </div>
      <Skeleton className="h-3 w-full rounded-full" />
      {[0, 1, 2].map((row) => (
        <Skeleton key={row} className="h-8 w-full" />
      ))}
    </Container>
  );
}

function Headline({
  status,
  stats,
  deviceBytes,
  countMs,
  counting,
  refresh,
}: {
  status: IndexerStatus;
  stats: SocialStats | null;
  deviceBytes: number | null;
  countMs: number | null;
  counting: boolean;
  refresh: () => void;
}) {
  const reading = isReading(status);
  // Before the first count, the time of the data stands in for now.
  const nowMs = stats?.atMs ?? status.asOf ?? 0;
  return (
    <Container overrideDefaults className="flex w-full flex-col gap-6">
      <p className="flex items-center gap-2.5 text-base font-semibold text-foreground" data-testid="network-state">
        <span
          aria-hidden="true"
          className={cn(
            'size-2 shrink-0 rounded-full',
            reading ? 'bg-brand motion-safe:animate-pulse' : 'bg-muted-foreground',
          )}
        />
        {stateSentence(status, stats, nowMs)}
      </p>
      {stats === null ? <StatsSkeleton /> : <NetworkFigures figures={figuresOf(stats, deviceBytes)} />}
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <Typography as="span" size="xs" className="text-muted-foreground tabular-nums" data-testid="network-as-of">
          {stats === null
            ? 'Counting what this device holds'
            : `As of ${new Date(stats.atMs).toLocaleTimeString('en-US')}${countMs === null ? '' : `, counted in ${formatCount(Math.round(countMs))} ms`}`}
        </Typography>
        <Button size="sm" variant="secondary" onClick={refresh} disabled={counting} id="network-stats-refresh">
          <RefreshCw className={cn(counting && 'motion-safe:animate-spin')} />
          {'Refresh'}
        </Button>
      </div>
    </Container>
  );
}

/**
 * The indexer stats: what this device built of the network, by hop, kind, person, homeserver and feed, recounted a few
 * seconds after the index changes. Shown only while the local index is a read source.
 */
export function NetworkStats() {
  const status = useLocalIndexStatus((current) => current);
  const { stats, deviceBytes, countMs, counting, refresh } = useNetworkStats(status !== null);

  if (status === null) {
    return (
      <SettingsSectionCard icon={Network} title={'Indexer stats'}>
        <Typography as="p" size="md" className="text-secondary-foreground">
          {'The local index is not running in this tab.'}
        </Typography>
      </SettingsSectionCard>
    );
  }

  const nowMs = stats?.atMs ?? 0;
  const reached = stats?.homeservers.filter(({ people }) => people > 0).length ?? 0;
  return (
    <Container overrideDefaults className="flex w-full flex-col gap-6" data-testid="network-stats">
      <SettingsSectionCard
        icon={Network}
        title={'Indexer stats'}
        description={'Your own view of the network, read straight from homeservers and built on this device.'}
        wrapChildren={false}
      >
        <Headline
          status={status}
          stats={stats}
          deviceBytes={deviceBytes}
          countMs={countMs}
          counting={counting}
          refresh={refresh}
        />
      </SettingsSectionCard>
      {stats !== null && (
        <>
          <SettingsSectionCard
            icon={Waypoints}
            title={'Depth'}
            description={'You, the people you follow, and the people they follow, with their share of what is stored.'}
            wrapChildren={false}
          >
            <NetworkDepth hops={stats.hops} />
          </SettingsSectionCard>
          <SettingsSectionCard icon={Database} title={'What is stored'} wrapChildren={false}>
            <NetworkStored totals={stats.totals} leftover={stats.leftover} />
          </SettingsSectionCard>
          <SettingsSectionCard
            icon={UsersRound}
            title={'People'}
            description={'Tap a person to open their profile. Sizes are estimates of their stored records.'}
            wrapChildren={false}
          >
            <NetworkPeople persons={stats.persons} />
          </SettingsSectionCard>
          <SettingsSectionCard
            icon={Server}
            title={'Homeservers'}
            description={`${plural(reached, 'homeserver serves', 'homeservers serve')} your network. This device reads each one directly.`}
            wrapChildren={false}
          >
            <NetworkHomeservers homeservers={stats.homeservers} nowMs={nowMs} />
          </SettingsSectionCard>
          <SettingsSectionCard
            icon={Newspaper}
            title={'Feeds'}
            description={'Posts each feed can show right now, before filters.'}
            wrapChildren={false}
          >
            <NetworkFeeds feeds={stats.feeds} />
          </SettingsSectionCard>
          <SettingsSectionCard
            icon={MousePointerClick}
            title={'On demand'}
            description={'People and posts outside your network, loaded because you opened them.'}
            wrapChildren={false}
          >
            <NetworkOnDemand kinds={stats.visits.kinds} records={stats.visits.records} />
          </SettingsSectionCard>
          <SettingsSectionCard
            icon={HardDriveUpload}
            title={'Saved copy'}
            description={'Kept in your own storage, so your other devices start from it.'}
            wrapChildren={false}
          >
            <NetworkSavedCopy saved={status.savedIndex} nowMs={nowMs} />
          </SettingsSectionCard>
        </>
      )}
      <SettingsSectionCard
        icon={Activity}
        title={'Activity'}
        description={'What the index in this tab read since it started.'}
      >
        <LocalIndexStatus />
      </SettingsSectionCard>
    </Container>
  );
}
