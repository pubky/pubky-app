'use client';

import { cn } from '@/libs/utils/utils';
import { currentRate, formatByteRate, formatRate, itemsOf, recentRate } from '../network.activity';
import { formatBytes, plural } from '../network.format';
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
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[11px] leading-4 font-medium text-muted-foreground">{label}</span>
      <span className="truncate text-sm leading-5 font-semibold text-foreground tabular-nums" data-testid={testId}>
        {value}
      </span>
    </div>
  );
}

/**
 * The live activity of the tab that reads: items per second as a scrolling filled line, with the rate now, requests
 * and bytes per second, and what this session read in all. Every number is counted, none estimated.
 */
export function NetworkActivityGraph({ seconds, working, className }: NetworkActivityGraphProps) {
  const activity = useActivity(seconds);
  const samples = activity?.samples ?? [];
  const now = currentRate(samples);
  const totals = activity?.totals ?? null;
  const items = samples.map(itemsOf);
  const span = seconds >= 120 ? `${seconds / 60} min` : `${seconds} s`;
  const caption =
    activity?.from === 'tab'
      ? `Events and files read per second, last ${span}, measured by the tab reading`
      : `Events and files read per second, last ${span}`;
  return (
    <div
      className={cn('flex w-full flex-col gap-3 rounded-md border border-border bg-card/60 p-3', className)}
      data-testid="network-activity-graph"
      data-from={activity?.from ?? 'none'}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs font-medium tracking-[1.2px] text-muted-foreground uppercase">{'Activity'}</span>
        <span className="text-sm font-semibold text-foreground tabular-nums" data-testid="network-activity-rate">
          {`${formatRate(recentRate(samples, itemsOf)).replace('/s', '')} items/s`}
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
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[11px] leading-4 font-medium text-muted-foreground">
        <span>{caption}</span>
        <span className="text-secondary-foreground tabular-nums" data-testid="network-activity-totals">
          {totals === null
            ? 'Nothing read yet'
            : `${plural(itemsOf(totals), 'item', 'items')}, ${formatBytes(totals.bytes)} this session`}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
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
      </div>
    </div>
  );
}
