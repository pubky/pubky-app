'use client';

import { cn } from '@/libs/utils/utils';
import { currentRate, formatByteRate, formatItemRate, formatRate, itemsOf, recentRate } from '../network.activity';
import { formatBytes, formatClock, formatCount, plural } from '../network.format';
import { NetworkGraph } from '../NetworkGraph/NetworkGraph';
import { useActivity } from '../useActivity';

interface NetworkActivityGraphProps {
  /** Seconds the graph spans. */
  seconds: number;
  working: boolean;
  className?: string;
}

function Figure({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="flex min-w-0 flex-col justify-end gap-0.5">
      <span className="truncate text-[11px] leading-4 font-medium text-muted-foreground">{label}</span>
      <span className="truncate text-sm leading-5 font-semibold text-foreground tabular-nums" data-testid={testId}>
        {value}
      </span>
    </div>
  );
}

/**
 * The live activity of the tab that reads: items per second as a scrolling filled line, with the rate now, requests
 * and bytes per second, and what that tab read since it started. Every number is counted, none estimated.
 */
export function NetworkActivityGraph({ seconds, working, className }: NetworkActivityGraphProps) {
  const activity = useActivity(seconds);
  const samples = activity?.samples ?? [];
  const now = currentRate(samples);
  const totals = activity?.totals ?? null;
  const since = activity?.since ?? null;
  const items = samples.map(itemsOf);
  const span = seconds >= 120 ? `${seconds / 60} min` : `${seconds} s`;
  const caption =
    activity?.from === 'tab'
      ? `Items are events and files. Per second, last ${span}, 5 s average, measured by the tab reading.`
      : `Items are events and files. Per second, last ${span}, 5 s average.`;
  return (
    <div
      className={cn('flex w-full flex-col gap-3 rounded-md border border-border bg-card/60 p-3', className)}
      data-testid="network-activity-graph"
      data-from={activity?.from ?? 'none'}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs font-medium tracking-[1.2px] text-muted-foreground uppercase">{'Activity'}</span>
        <span className="text-sm font-semibold text-foreground tabular-nums" data-testid="network-activity-rate">
          {formatItemRate(recentRate(samples, itemsOf))}
        </span>
      </div>
      <NetworkGraph
        values={items}
        working={working}
        variant="full"
        stepKey={now?.at ?? 0}
        className="h-20 w-full"
        label={`Items read per second over the last ${seconds} seconds`}
      />
      <div className="flex flex-col gap-1 text-xs leading-4 font-medium text-secondary-foreground">
        <span>{caption}</span>
        <span className="tabular-nums" data-testid="network-activity-totals">
          {totals === null || since === null
            ? 'Nothing read yet'
            : `${plural(itemsOf(totals), 'item', 'items')}, ${formatBytes(totals.bytes)} read since ${formatClock(since)}`}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Figure
          label="Requests"
          value={formatRate(recentRate(samples, ({ requests }) => requests))}
          testId="network-activity-requests"
        />
        <Figure
          label="Received"
          value={formatByteRate(recentRate(samples, ({ bytes }) => bytes))}
          testId="network-activity-bytes"
        />
        <Figure label="Pending now" value={formatCount(activity?.open ?? 0)} testId="network-activity-open" />
      </div>
    </div>
  );
}
