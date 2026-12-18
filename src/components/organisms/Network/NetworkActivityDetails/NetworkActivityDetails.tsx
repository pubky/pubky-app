'use client';

import type { IndexState } from '@synonymdev/pubky-indexer';
import { Pause, Play, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Progress } from '@/atoms/Progress/Progress';
import { IndexerController } from '@/controllers/indexer/indexer';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import { cn } from '@/libs/utils/utils';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { formatCount, formatDuration, formatRelative, plural } from '../network.format';
import {
  isSyncReading,
  isWorking,
  readerLine,
  shareLabel,
  shareOf,
  stageLine,
  stageOf,
  stateOf,
  stateReason,
  summaryFacts,
} from '../network.state';
import { NetworkAction } from '../NetworkAction/NetworkAction';
import { NetworkActivityGraph } from '../NetworkActivityGraph/NetworkActivityGraph';
import { type NetworkDetail, NetworkDetails } from '../NetworkDetails/NetworkDetails';
import { NetworkMissing } from '../NetworkMissing/NetworkMissing';
import { useActivity } from '../useActivity';
import type { PageIndex } from '../useNetworkIndex';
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
 * Everything about the sync under the Sync activity screen: why the state is what it is, who reads, the five minutes
 * of activity, what runs now and ran last, the facts that apply, who could not be read, and Sync now with Pause or
 * Resume. Every tab shows the same: the reading tab's report.
 */
export function NetworkActivityDetails({
  page,
  nowMs,
  onNavigate,
}: {
  page: PageIndex;
  nowMs: number;
  onNavigate?: () => void;
}) {
  const t = useTranslations('NetworkSync');
  const [syncing, sync] = usePending();
  const online = useNetworkStatus();
  const open = useActivity(300)?.open ?? 0;
  const { status, missing, names, homeservers } = page;
  if (status === null) return null;
  const state = stateOf(status, online);
  const stage = stageOf(status);
  const share = shareOf(status);
  const rows = lastRows(status, nowMs);
  const reader = readerLine(status);
  const facts = summaryFacts(state, status, nowMs, homeservers);
  const busy = syncing || isSyncReading(state, status);
  const others = missing.filter(({ user }) => user !== status.seed);
  return (
    <div className="flex w-full flex-col gap-6" data-testid="network-activity-details">
      <div className="flex flex-col gap-1.5">
        <p className="text-sm leading-5 text-secondary-foreground" data-testid="network-activity-reason">
          {stateReason(state, status, online)}
        </p>
        {reader !== null && (
          <p className="text-sm leading-5 text-secondary-foreground" data-testid="network-activity-reader">
            {reader}
          </p>
        )}
      </div>
      <NetworkActivityGraph seconds={300} working={isWorking(state)} />
      <div className="flex w-full flex-col gap-3">
        <span className="text-xs font-medium tracking-widest text-muted-foreground uppercase">{'Now'}</span>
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
        {/* Files fetched beside the sync are work too, so a step waiting on them never looks stuck */}
        {stage?.kind === 'step' && status.progress.files.done < status.progress.files.total && (
          <div
            className="flex items-baseline justify-between gap-3 text-xs font-medium text-muted-foreground"
            data-testid="network-activity-linked"
          >
            <span>{'Linked posts and tags'}</span>
            <span className="text-foreground tabular-nums">
              {`${formatCount(status.progress.files.done)} of ${plural(status.progress.files.total, 'file', 'files')}`}
            </span>
          </div>
        )}
      </div>
      {rows.length > 0 && <NetworkDetails rows={rows} data-testid="network-activity-last" />}
      {facts.length > 0 && (
        <ul className="flex flex-col gap-1.5" data-testid="network-activity-facts">
          {facts.map((fact) => (
            <li key={fact} className="flex gap-2 text-xs leading-4 text-secondary-foreground">
              <span aria-hidden="true" className="mt-1.5 size-1 shrink-0 rounded-full bg-muted-foreground" />
              {fact}
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <NetworkMissing missing={others} nameOf={(user) => names.get(user) ?? null} onNavigate={onNavigate} />
      )}
      <div className="flex flex-wrap gap-2">
        <NetworkAction
          busy={busy}
          disabled={status.held || !online}
          icon={<RefreshCw />}
          label={t('syncNow')}
          busyLabel={t('syncingNow')}
          title={t('syncNowHint')}
          id="local-index-sync-btn"
          onClick={() => sync(() => IndexerController.syncLocalIndexNow())}
        />
        <Button
          size="sm"
          variant="outline"
          className="border-border text-foreground max-lg:h-11"
          onClick={() => IndexerController.updateLocalIndexSettings({ paused: !status.held })}
          title={status.held ? undefined : t('pauseHint')}
          data-testid="network-activity-pause"
          data-action={status.held ? 'resume' : 'pause'}
        >
          {status.held ? <Play /> : <Pause />}
          {status.held ? t('resume') : t('pause')}
        </Button>
      </div>
    </div>
  );
}
