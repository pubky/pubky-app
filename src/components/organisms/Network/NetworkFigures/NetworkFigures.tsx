import type { SocialStats } from '@synonymdev/pubky-indexer/social';
import { RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { cn } from '@/libs/utils/utils';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { limitLabel, networkPeopleOf, usedBytes } from '../network.controls';
import { formatBytes, formatClock, formatCount, formatDuration, plural, postsOf, tagsOf } from '../network.format';
import type { SectionData } from '../NetworkSections/NetworkSections';

export interface NetworkFigure {
  /** Names the figure for tests. */
  id: string;
  label: string;
  value: string;
  detail: string;
}

/** The headline numbers, two per row on a phone, four from md up, in hairline cells. */
export function NetworkFigures({ figures }: { figures: readonly NetworkFigure[] }) {
  return (
    <dl
      className="grid w-full grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border md:grid-cols-4"
      data-testid="network-figures"
    >
      {figures.map(({ id, label, value, detail }) => (
        <div key={id} className="flex min-w-0 flex-col gap-2 bg-card p-4 md:p-5">
          <dt className="text-xs font-medium tracking-widest text-muted-foreground uppercase">{label}</dt>
          <dd
            className="text-3xl leading-none font-bold text-foreground tabular-nums"
            data-testid={`network-figure-${id}`}
          >
            {value}
          </dd>
          <dd className="text-xs font-medium text-muted-foreground">{detail}</dd>
        </div>
      ))}
    </dl>
  );
}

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

/** What this device holds in four figures, when they were counted, and the way to count again. */
export function NetworkCount({ data, limitMb }: { data: SectionData; limitMb: number | null }) {
  const t = useTranslations('NetworkSync');
  const { stats, status, count } = data;
  return (
    <div className="flex w-full flex-col gap-4" data-testid="network-count">
      {stats !== null && <NetworkFigures figures={figuresOf(stats, status, limitMb)} />}
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground tabular-nums" data-testid="network-as-of">
          {stats === null
            ? 'Counting what this device holds'
            : `As of ${formatClock(stats.atMs)}${count.countMs === null ? '' : `, counted in ${formatDuration(count.countMs)}`}`}
        </span>
        <Button
          size="sm"
          variant="secondary"
          onClick={count.refresh}
          disabled={count.counting}
          id="network-stats-refresh"
          className="max-lg:h-11"
        >
          <RefreshCw className={cn(count.counting && 'motion-safe:animate-spin')} />
          {t('refresh')}
        </Button>
      </div>
    </div>
  );
}
