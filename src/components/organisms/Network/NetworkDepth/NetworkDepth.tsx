import type { HopStats } from '@synonymdev/pubky-indexer/social';
import { cn } from '@/libs/utils/utils';
import { formatCount, formatShare, hopLabel, plural, recordsOf } from '../network.format';

/** Nearer hops darker: the seed in full foreground, each hop out a step quieter. */
const SHADES = ['bg-foreground', 'bg-foreground/60', 'bg-foreground/35', 'bg-foreground/20'];
const shadeOf = (hop: number) => SHADES[Math.min(hop, SHADES.length - 1)];

/** The hops as one bar of their share of the records, then a line per hop with its people and records. */
export function NetworkDepth({ hops }: { hops: readonly HopStats[] }) {
  const total = hops.reduce((sum, hop) => sum + recordsOf(hop.records), 0);
  const summary = hops
    .map((hop) => `${hopLabel(hop.hop)}: ${formatShare(recordsOf(hop.records), total)} of records`)
    .join(', ');
  return (
    <div className="flex w-full flex-col gap-6" data-testid="network-depth">
      <div role="img" aria-label={summary} className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
        {hops.map((hop) => {
          const records = recordsOf(hop.records);
          return records === 0 ? null : (
            <div
              key={hop.hop}
              className={cn(
                'h-full min-w-1 transition-[flex-grow] duration-300 ease-out motion-reduce:transition-none',
                shadeOf(hop.hop),
              )}
              style={{ flexGrow: records, flexBasis: 0 }}
            />
          );
        })}
      </div>
      <ol className="flex w-full flex-col gap-4">
        {hops.map((hop) => {
          const records = recordsOf(hop.records);
          return (
            <li
              key={hop.hop}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4"
              data-testid={`network-hop-${hop.hop}`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-xs', shadeOf(hop.hop))} />
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-semibold text-foreground">{hopLabel(hop.hop)}</span>
                  <span className="text-xs font-medium text-muted-foreground">{`Hop ${hop.hop}`}</span>
                </div>
              </div>
              <div className="flex flex-col items-end">
                <span className="text-sm font-semibold text-foreground tabular-nums">
                  {plural(hop.people, 'person', 'people')}
                </span>
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  {`${formatCount(records)} records, ${formatShare(records, total)}`}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
