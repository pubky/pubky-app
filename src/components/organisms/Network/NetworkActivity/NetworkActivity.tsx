'use client';

import { RefreshCw } from 'lucide-react';
import { Progress } from '@/atoms/Progress/Progress';
import { IndexerController } from '@/controllers/indexer/indexer';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import type { IndexState } from '@/libs/indexer';
import { cn } from '@/libs/utils/utils';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { formatCount, formatDuration, formatRelative, plural } from '../network.format';
import { isSyncReading, isWorking, shareLabel, shareOf, stageLine, stageOf, stateOf } from '../network.state';
import { NetworkAction } from '../NetworkAction/NetworkAction';
import { NetworkActivityGraph } from '../NetworkActivityGraph/NetworkActivityGraph';
import { type NetworkDetail, NetworkDetails } from '../NetworkDetails/NetworkDetails';
import { useActivity } from '../useActivity';
import { usePending } from '../usePending';

/**
 * What runs now, in one line that moves while it runs: the reading tab's work, whichever tab reads. `open` is its
 * requests out, as the graph's Pending now counts them: with no sync or fill, they answer what pages asked for.
 */
function nowLine(status: IndexerStatus, nowMs: number, open: number, state: IndexState): string {
  if (status.held) return 'Paused on this device. Only what you open is read.';
  if (status.paused && status.reader !== 'this')
    return 'This tab is in the background. It reads again when you come back.';
  const stage = stageOf(status);
  if (state === 'offline' && stage === null)
    return 'This device is offline. The next sync starts once it is back online.';
  const other = status.reader === 'tab';
  if (stage === null && open > 0) {
    const asked = `${plural(open, 'request', 'requests')} out for what a page opened`;
    return other ? `Another tab on this device does the reading: ${asked}.` : `No sync runs. ${asked}.`;
  }
  if (stage === null) {
    return other
      ? 'Another tab on this device does the reading. Nothing is running there now.'
      : 'Nothing is running. The next sync starts within a minute.';
  }
  if (other) return `Another tab on this device is reading. ${stageLine(stage)}`;
  const { lookups, streamRequests, bodyRequests } = status.stats;
  const parts = [stageLine(stage), plural(lookups + streamRequests + bodyRequests, 'request', 'requests')];
  if (status.lastSyncAt !== null && stage.kind === 'step')
    parts.push(`last sync ${formatRelative(status.lastSyncAt, nowMs)}`);
  return parts.join(' · ');
}

/** The reading tab's last sync and fills, as its log closed them. */
function lastRows(status: IndexerStatus, nowMs: number): NetworkDetail[] {
  const rows: NetworkDetail[] = [];
  const sync = status.lastSync;
  if (sync !== null) {
    rows.push([
      'Last sync',
      `${formatRelative(sync.at, nowMs)}, ${sync.ok ? 'took' : 'failed after'} ${formatDuration(sync.durationMs)}`,
    ]);
    rows.push([
      'People read',
      `${plural(sync.people, 'person', 'people')} and you, on ${plural(sync.homeservers, 'homeserver', 'homeservers')}`,
    ]);
    rows.push(['Not answering', plural(sync.failedHomeservers, 'homeserver', 'homeservers')]);
    rows.push(['Requests in last sync', formatCount(sync.requests)]);
  }
  const fill = status.lastFill;
  if (fill !== null) {
    rows.push([
      'Files last read',
      `${formatRelative(fill.at, nowMs)}, ${formatCount(fill.fetched)} in ${formatDuration(fill.durationMs)}`,
    ]);
  }
  return rows;
}

/**
 * What the reading tab runs now and ran last, with a line that moves while a sync runs, and the button that starts
 * one. Every tab shows the same: the reading tab's report.
 */
export function NetworkActivity({ status, nowMs }: { status: IndexerStatus; nowMs: number }) {
  const [syncing, sync] = usePending();
  const online = useNetworkStatus();
  const state = stateOf(status, online);
  const stage = stageOf(status);
  const share = shareOf(status);
  const rows = lastRows(status, nowMs);
  const open = useActivity(300)?.open ?? 0;
  const busy = syncing || isSyncReading(state, status);
  return (
    <div className="flex w-full flex-col gap-6" data-testid="network-activity">
      <NetworkActivityGraph seconds={300} working={isWorking(state)} />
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
          {nowLine(status, nowMs, open, state)}
        </p>
        {stage !== null && share !== null && (
          <div className="flex items-center gap-3">
            <Progress value={share * 100} aria-label={shareLabel(status, share)} className="h-1.5 flex-1" />
            <span className="shrink-0 text-xs font-medium text-foreground tabular-nums">{`${Math.floor(share * 100)}%`}</span>
          </div>
        )}
      </div>
      {rows.length > 0 && <NetworkDetails rows={rows} data-testid="network-activity-last" />}
      <NetworkAction
        busy={busy}
        disabled={status.held || !online}
        icon={<RefreshCw />}
        label="Sync now"
        busyLabel="Syncing"
        className="self-start"
        id="local-index-sync-btn"
        onClick={() => sync(() => IndexerController.syncLocalIndexNow())}
      />
    </div>
  );
}
