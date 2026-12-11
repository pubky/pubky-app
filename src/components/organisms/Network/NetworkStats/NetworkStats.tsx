'use client';

import { type ReactNode, useEffect } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  Database,
  HardDriveUpload,
  HousePlug,
  ListChecks,
  MousePointerClick,
  Network,
  Newspaper,
  RefreshCw,
  ScrollText,
  Server,
  Settings2,
  SlidersHorizontal,
  UserRoundX,
  UsersRound,
  Waypoints,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
import { Typography } from '@/atoms/Typography/Typography';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import type { SocialStats } from '@/libs/indexer/social';
import { getNookUrl } from '@/libs/runtime-config/runtime-config';
import { cn } from '@/libs/utils/utils';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { WHAT_WORKS } from '@/services/indexer/capabilities.copy';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { limitLabel, networkPeopleOf, usedBytes } from '../network.controls';
import { formatBytes, formatClock, formatCount, formatDuration, plural, postsOf, tagsOf } from '../network.format';
import { networkView } from '../network.state';
import { NetworkActivity } from '../NetworkActivity/NetworkActivity';
import { NetworkAdvanced } from '../NetworkAdvanced/NetworkAdvanced';
import { NetworkCapabilities } from '../NetworkCapabilities/NetworkCapabilities';
import { NetworkControls } from '../NetworkControls/NetworkControls';
import { NetworkDepth } from '../NetworkDepth/NetworkDepth';
import { DEVELOPER_SECTION, NetworkDeveloper } from '../NetworkDeveloper/NetworkDeveloper';
import { NetworkFeeds } from '../NetworkFeeds/NetworkFeeds';
import { type NetworkFigure, NetworkFigures } from '../NetworkFigures/NetworkFigures';
import { NetworkHomeservers } from '../NetworkHomeservers/NetworkHomeservers';
import { NetworkLog } from '../NetworkLog/NetworkLog';
import { NetworkMissing } from '../NetworkMissing/NetworkMissing';
import { NetworkNook } from '../NetworkNook/NetworkNook';
import { NetworkOnDemand } from '../NetworkOnDemand/NetworkOnDemand';
import { NetworkPeople } from '../NetworkPeople/NetworkPeople';
import { NetworkSavedCopy } from '../NetworkSavedCopy/NetworkSavedCopy';
import { type NetworkSection, NetworkSectionNav, SECTION_SCROLL_MARGIN } from '../NetworkSectionNav/NetworkSectionNav';
import { NetworkStateMark } from '../NetworkStateMark/NetworkStateMark';
import { NetworkStored } from '../NetworkStored/NetworkStored';
import { useIndexSettings } from '../useIndexSettings';
import { useNetworkLog, usePageIndex } from '../useNetworkIndex';
import { useNetworkStats } from '../useNetworkStats';
import { useNow } from '../useNow';

function figuresOf(stats: SocialStats, status: IndexerStatus, limitMb: number | null): NetworkFigure[] {
  const { totals } = stats;
  const reached = stats.homeservers.filter(({ people }) => people > 0).length;
  const stored = usedBytes(status, stats) ?? totals.estimatedBytes;
  return [
    {
      id: 'people',
      label: 'People',
      value: formatCount(networkPeopleOf(stats)),
      detail: `and you, on ${plural(reached, 'homeserver', 'homeservers')}`,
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
      id: 'stored',
      label: 'Stored here',
      value: formatBytes(stored),
      detail: limitMb === null ? 'no storage limit' : `of the ${limitLabel(limitMb)} limit`,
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
    </Container>
  );
}

function Headline({
  status,
  online,
  nowMs,
  stats,
  limitMb,
  countMs,
  counting,
  refresh,
}: {
  status: IndexerStatus;
  online: boolean;
  nowMs: number;
  stats: SocialStats | null;
  limitMb: number | null;
  countMs: number | null;
  counting: boolean;
  refresh: () => void;
}) {
  const { state, sentence } = networkView(status, online, nowMs);
  return (
    <Container overrideDefaults className="flex w-full flex-col gap-6">
      <p
        className="flex items-center gap-2.5 text-base font-semibold text-foreground"
        data-testid="network-state"
        data-network-state={state}
      >
        <NetworkStateMark state={state} />
        {sentence}
      </p>
      {stats === null ? <StatsSkeleton /> : <NetworkFigures figures={figuresOf(stats, status, limitMb)} />}
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <Typography as="span" size="xs" className="text-muted-foreground tabular-nums" data-testid="network-as-of">
          {stats === null
            ? 'Counting what this device holds'
            : `As of ${formatClock(stats.atMs)}${countMs === null ? '' : `, counted in ${formatDuration(countMs)}`}`}
        </Typography>
        <Button size="sm" variant="secondary" onClick={refresh} disabled={counting} id="network-stats-refresh">
          <RefreshCw className={cn(counting && 'motion-safe:animate-spin')} />
          {'Refresh'}
        </Button>
      </div>
    </Container>
  );
}

/** One card of the page, under an anchor its section link scrolls to. */
function Section({
  id,
  icon,
  title,
  description,
  children,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className={cn('w-full', SECTION_SCROLL_MARGIN)} data-testid={`network-section-${id}`}>
      <SettingsSectionCard icon={icon} title={title} description={description} wrapChildren={false}>
        {children}
      </SettingsSectionCard>
    </section>
  );
}

/** The sections for people, then the fold that holds the developer's, as the section row lists them. */
const SECTIONS: readonly NetworkSection[] = [
  { id: WHAT_WORKS.anchor, label: WHAT_WORKS.navLabel },
  { id: 'overview', label: 'Overview' },
  { id: 'controls', label: 'Controls' },
  { id: 'activity', label: 'Activity' },
  { id: 'missing', label: 'Missing' },
  DEVELOPER_SECTION,
];

/** With a Nook offered, its section follows Missing. */
const SECTIONS_WITH_NOOK: readonly NetworkSection[] = SECTIONS.flatMap((section) =>
  section.id === 'missing' ? [section, { id: 'nook', label: 'Nook' }] : [section],
);

/** The developer's sections, inside the fold: a link to one opens it. */
const DEVELOPER_ANCHORS = [
  'depth',
  'stored',
  'people',
  'homeservers',
  'feeds',
  'on-demand',
  'saved-copy',
  'log',
  'advanced',
] as const;

/**
 * The Network page: what works, then what this device built of the network and how it is doing, then, in one fold for
 * developers, the store's counts down to the raw counters, each section reachable by its anchor. Shown only while the local index is a read source.
 */
export function NetworkStats() {
  const nookText = useTranslations('NetworkNook');
  const { status, missing, homeservers } = usePageIndex();
  const online = useNetworkStatus();
  const entries = useNetworkLog();
  const { stats, deviceBytes, countMs, counting, refresh } = useNetworkStats(status !== null);
  const settings = useIndexSettings();
  const nowMs = useNow(status?.asOf);
  const counted = stats !== null;

  // A link to a section lands before the count that fills it: scroll to it once it is there.
  useEffect(() => {
    if (!counted || window.location.hash.length < 2) return;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [counted]);

  const whatWorks = (
    <Section id={WHAT_WORKS.anchor} icon={ListChecks} title={WHAT_WORKS.title} description={WHAT_WORKS.description}>
      <NetworkCapabilities />
    </Section>
  );

  if (status === null) {
    return (
      <Container overrideDefaults className="flex w-full flex-col gap-6" data-testid="network-stats">
        {whatWorks}
        <SettingsSectionCard icon={Network} title={'Overview'}>
          <Typography as="p" size="md" className="text-secondary-foreground">
            {'This tab is not reading your network.'}
          </Typography>
        </SettingsSectionCard>
      </Container>
    );
  }

  // A deploy with a Nook offers it to a signed-in user; a visitor has no saved copy to keep.
  const nookOffered = getNookUrl() !== undefined && status.seed !== null;
  const countNowMs = stats?.atMs ?? nowMs;
  const reached = stats?.homeservers.filter(({ people }) => people > 0).length ?? 0;
  const facts = new Map(homeservers.map((fact) => [fact.homeserver, fact]));
  const names = new Map(stats?.persons.map(({ user, name }) => [user, name]) ?? []);
  return (
    <Container overrideDefaults className="flex w-full flex-col gap-6" data-testid="network-stats">
      <NetworkSectionNav sections={nookOffered ? SECTIONS_WITH_NOOK : SECTIONS} />
      {whatWorks}
      <Section
        id="overview"
        icon={Network}
        title={'Overview'}
        description={'Your own view of the network, read straight from homeservers and built on this device.'}
      >
        <Headline
          status={status}
          online={online}
          nowMs={nowMs}
          stats={stats}
          limitMb={settings?.storageLimitMb ?? null}
          countMs={countMs}
          counting={counting}
          refresh={refresh}
        />
      </Section>
      <Section
        id="controls"
        icon={Settings2}
        title={'Controls'}
        description={'How this device reads your network. Changes apply in every tab of this device.'}
      >
        <NetworkControls status={status} stats={stats} deviceBytes={deviceBytes} nowMs={nowMs} />
      </Section>
      <Section
        id="activity"
        icon={Activity}
        title={'Activity'}
        description={
          'What is being read now and what was read last. When another tab on this device does the reading, this tab shows what it reads.'
        }
      >
        <NetworkActivity status={status} nowMs={nowMs} />
      </Section>
      <Section
        id="missing"
        icon={UserRoundX}
        title={'Missing'}
        description={'People in your network the last sync could not read.'}
      >
        <NetworkMissing missing={missing} nameOf={(user) => names.get(user) ?? null} />
      </Section>
      {nookOffered && (
        <Section
          id="nook"
          icon={HousePlug}
          title={nookText('sectionTitle')}
          description={nookText('sectionDescription')}
        >
          <NetworkNook />
        </Section>
      )}
      <NetworkDeveloper anchors={DEVELOPER_ANCHORS}>
        {stats !== null && (
          <>
            <Section
              id="depth"
              icon={Waypoints}
              title={'Depth'}
              description={
                'You, the people you follow, and the people they follow, with their share of what is stored.'
              }
            >
              <NetworkDepth hops={stats.hops} />
            </Section>
            <Section id="stored" icon={Database} title={'What is stored'}>
              <NetworkStored totals={stats.totals} leftover={stats.leftover} />
            </Section>
            <Section
              id="people"
              icon={UsersRound}
              title={'People'}
              description={'Tap a person to open their profile. Sizes are estimates of their stored records.'}
            >
              <NetworkPeople persons={stats.persons} />
            </Section>
            <Section
              id="homeservers"
              icon={Server}
              title={'Homeservers'}
              description={`${plural(reached, 'homeserver serves', 'homeservers serve')} your network. This device reads each one directly.`}
            >
              <NetworkHomeservers
                homeservers={stats.homeservers}
                facts={facts}
                relays={status.relays}
                nowMs={countNowMs}
              />
            </Section>
            <Section
              id="feeds"
              icon={Newspaper}
              title={'Feeds'}
              description={'Posts each feed can show right now, before filters.'}
            >
              <NetworkFeeds feeds={stats.feeds} />
            </Section>
            <Section
              id="on-demand"
              icon={MousePointerClick}
              title={'On demand'}
              description={'People and posts outside your network, loaded because you opened them.'}
            >
              <NetworkOnDemand kinds={stats.visits.kinds} records={stats.visits.records} />
            </Section>
            <Section
              id="saved-copy"
              icon={HardDriveUpload}
              title={'Saved copy'}
              description={'Kept in your own storage, so your other devices start from it.'}
            >
              <NetworkSavedCopy saved={status.savedIndex} nowMs={countNowMs} />
            </Section>
          </>
        )}
        <Section
          id="log"
          icon={ScrollText}
          title={'Log'}
          description={'What this tab did, newest first. Copy the diagnostics into a bug report.'}
        >
          <NetworkLog entries={entries} />
        </Section>
        <Section id="advanced" icon={SlidersHorizontal} title={'Advanced'}>
          <NetworkAdvanced status={status} />
        </Section>
      </NetworkDeveloper>
    </Container>
  );
}
