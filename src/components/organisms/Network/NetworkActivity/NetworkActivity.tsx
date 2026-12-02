'use client';

import { RefreshCw } from 'lucide-react';
import { Button } from '@/atoms/Button/Button';
import { Progress } from '@/atoms/Progress/Progress';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { LogEntry } from '@/libs/indexer';
import { cn } from '@/libs/utils/utils';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { formatCount, formatDuration, formatRelative, plural } from '../network.format';
import { stageOf } from '../network.state';
import { NetworkActivityGraph } from '../NetworkActivityGraph/NetworkActivityGraph';
import { type NetworkDetail, NetworkDetails } from '../NetworkDetails/NetworkDetails';
import { usePending } from '../usePending';

type Ended<K extends LogEntry['kind']> = Extract<LogEntry, { kind: K }>;

function lastOf<K extends LogEntry['kind']>(entries: readonly LogEntry[], kind: K): Ended<K> | null {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const entry = entries[i];
    if (entry.kind === kind) return entry as Ended<K>;
  }
  return null;
}

const STAGE_WORDS = { People: 'Reading people', Posts: 'Reading their posts', Tags: 'Reading tags' } as const;

/** What runs now, in one line that moves while it runs. */
function nowLine(status: IndexerStatus, entries: readonly LogEntry[], nowMs: number): string {
  if (status.held) return 'Paused on this device. Only what you open is read.';
  if (status.paused) return 'This tab is in the background. It reads again when you come back.';
  const stage = stageOf(status);
  const other = status.reader === 'tab';
  if (stage === null) {
    return other
      ? 'Another tab on this device is reading. Nothing is running there now.'
      : 'Nothing is running. The next sync starts within a minute.';
  }
  const doing = `${STAGE_WORDS[stage.label]}, ${formatCount(stage.done)} of ${formatCount(stage.total)}`;
  if (other) return `Another tab on this device is reading: ${doing}`;
  const started = lastOf(entries, 'sync.started');
  const { lookups, streamRequests, bodyRequests } = status.stats;
  const parts = [
    doing,
    plural(lookups + streamRequests + bodyRequests, 'request', 'requests'),
    ...(started === null ? [] : [`started ${formatRelative(started.at, nowMs)}`]),
  ];
  return parts.join(' · ');
}

function lastRows(entries: readonly LogEntry[], nowMs: number): NetworkDetail[] {
  const rows: NetworkDetail[] = [];
  const sync = lastOf(entries, 'sync.ended');
  if (sync !== null) {
    rows.push([
      'Last sync',
      `${formatRelative(sync.at, nowMs)}, ${sync.ok ? 'took' : 'failed after'} ${formatDuration(sync.durationMs)}`,
    ]);
    rows.push([
      'People read',
      `${formatCount(sync.users)} on ${plural(sync.homeservers, 'homeserver', 'homeservers')}`,
    ]);
    rows.push(['Not answering', plural(sync.failedHomeservers, 'homeserver', 'homeservers')]);
    rows.push(['Requests', formatCount(sync.requests)]);
  }
  const fill = lastOf(entries, 'fill.ended');
  if (fill !== null) {
    rows.push([
      'Files last read',
      `${formatRelative(fill.at, nowMs)}, ${formatCount(fill.fetched)} in ${formatDuration(fill.durationMs)}`,
    ]);
  }
  return rows;
}

/**
 * What the index of this tab runs now and what it ran last, with a line that moves while a sync runs, and the button
 * that starts one.
 */
export function NetworkActivity({
  status,
  entries,
  nowMs,
}: {
  status: IndexerStatus;
  entries: readonly LogEntry[];
  nowMs: number;
}) {
  const [syncing, sync] = usePending();
  const stage = stageOf(status);
  const share = stage === null || stage.total === 0 ? null : (stage.done / stage.total) * 100;
  const rows = lastRows(entries, nowMs);
  const asked = status.progress.asked;
  return (
    <div className="flex w-full flex-col gap-6" data-testid="network-activity">
      <NetworkActivityGraph seconds={300} working={stage !== null} />
      <div className="flex w-full flex-col gap-3">
        <span className="text-xs font-medium tracking-[1.2px] text-muted-foreground uppercase">{'Now'}</span>
        <p
          className={cn(
            'text-sm font-semibold tabular-nums',
            stage === null ? 'text-secondary-foreground' : 'text-foreground',
          )}
          data-testid="network-activity-now"
          aria-live="polite"
        >
          {nowLine(status, entries, nowMs)}
        </p>
        {stage !== null && <Progress value={share} aria-label={stage.label} className="h-1.5" />}
      </div>
      {rows.length > 0 && <NetworkDetails rows={rows} data-testid="network-activity-last" />}
      <Button
        size="sm"
        variant="outline"
        className={cn('self-start border-border text-foreground', (syncing || asked) && 'disabled:opacity-100')}
        id="local-index-sync-btn"
        disabled={status.held || syncing || asked}
        onClick={() => sync(() => IndexerController.syncLocalIndexNow())}
      >
        <RefreshCw className={cn((syncing || asked) && 'motion-safe:animate-spin')} />
        {syncing || asked ? 'Syncing' : 'Sync now'}
      </Button>
    </div>
  );
}
