'use client';

import Link from 'next/link';
import { ChevronRight, ListChecks, Pause, Play, RefreshCw, RotateCw } from 'lucide-react';
import { SETTINGS_ROUTES } from '@/app/routes';
import { Button } from '@/atoms/Button/Button';
import { Progress } from '@/atoms/Progress/Progress';
import { IndexerController } from '@/controllers/indexer/indexer';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import { cn } from '@/libs/utils/utils';
import { whatWorksHref } from '@/molecules/CapabilityNote/CapabilityNote';
import { WHAT_WORKS } from '@/services/indexer/capabilities.copy';
import { formatCount, plural } from '../network.format';
import {
  isSyncReading,
  isWorking,
  missingNames,
  networkView,
  readerLine,
  shareLabel,
  shareOf,
  stageLine,
  stageOf,
  stateReason,
  summaryFacts,
} from '../network.state';
import { NetworkAction } from '../NetworkAction/NetworkAction';
import { NetworkActivityGraph } from '../NetworkActivityGraph/NetworkActivityGraph';
import { useLocalReadReasonLine } from '../NetworkReadSource/NetworkReadSource';
import { NetworkStateMark } from '../NetworkStateMark/NetworkStateMark';
import { usePageIndex } from '../useNetworkIndex';
import { useNow } from '../useNow';
import { usePending } from '../usePending';

interface NetworkSummaryProps {
  /** The panel closes when the person leaves for the Network page. */
  onNavigate: () => void;
}

/**
 * The summary the monitor opens: the state as a title, why in a sentence, who is missing, progress while reading, the
 * live activity, the facts that apply, the actions in one row, and the way to the Network page. Title, facts and
 * actions each have their own type, so none reads as another.
 */
export function NetworkSummary({ onNavigate }: NetworkSummaryProps) {
  const { status, missing, names, homeservers } = usePageIndex();
  const online = useNetworkStatus();
  const nowMs = useNow(status?.asOf);
  const [syncing, sync] = usePending();
  const [retrying, retry] = usePending();
  const reasonLine = useLocalReadReasonLine();

  if (status === null) {
    return <p className="text-sm text-secondary-foreground">{'This tab is not reading your network.'}</p>;
  }

  const { state, sentence } = networkView(status, online, nowMs);
  const working = isWorking(state);
  const stage = stageOf(status);
  const share = shareOf(status);
  const reader = readerLine(status);
  const facts = summaryFacts(state, status, nowMs, homeservers);
  const busy = syncing || isSyncReading(state, status);
  const retryable = missing.length > 0 && !status.held;
  // The reason already says why the account's own data is missing.
  const others = missing.filter(({ user }) => user !== status.seed);
  return (
    <div className="flex w-full flex-col gap-4" data-testid="network-summary" data-state={state}>
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] leading-4 font-medium tracking-[1.2px] text-muted-foreground uppercase">
          {'Your network, on this device'}
        </span>
        <p className="flex items-center gap-2 text-base leading-6 font-semibold text-foreground">
          <NetworkStateMark state={state} />
          <span data-testid="network-summary-sentence">{sentence}</span>
        </p>
        {reasonLine !== null && (
          <p className="text-sm leading-5 text-secondary-foreground" data-testid="network-summary-source">
            {reasonLine}
          </p>
        )}
        <p className="text-sm leading-5 text-secondary-foreground" data-testid="network-summary-reason">
          {stateReason(state, status, online)}
        </p>
        {others.length > 0 && (
          <p className="text-sm leading-5 text-secondary-foreground" data-testid="network-summary-missing">
            {`Could not read ${missingNames(others, (user) => names.get(user) ?? null)}. `}
            <Link
              href={SETTINGS_ROUTES.NETWORK_MISSING}
              onClick={onNavigate}
              className="font-semibold whitespace-nowrap text-foreground underline underline-offset-4"
              data-testid="network-summary-missing-open"
            >
              {'See who and why'}
            </Link>
          </p>
        )}
        {reader !== null && (
          <p className="text-sm leading-5 text-secondary-foreground" data-testid="network-summary-reader">
            {reader}
          </p>
        )}
      </div>
      {working && (
        <div className="flex flex-col gap-2" data-testid="network-summary-progress">
          <div className="flex items-baseline justify-between gap-3 text-xs font-medium text-muted-foreground">
            <span data-testid="network-summary-stage">{stage === null ? 'Finding your people' : stageLine(stage)}</span>
            {share !== null && (
              <span className="shrink-0 text-foreground tabular-nums" data-testid="network-summary-share">
                {shareLabel(status, share)}
              </span>
            )}
          </div>
          <Progress
            value={share === null ? null : share * 100}
            aria-label={share === null ? (stage?.label ?? 'Starting') : shareLabel(status, share)}
            className="h-1.5"
          />
          {/* Files fetched beside the sync are work too, so a step waiting on them never looks stuck */}
          {stage?.kind === 'step' && status.progress.files.done < status.progress.files.total && (
            <div
              className="flex items-baseline justify-between gap-3 text-xs font-medium text-muted-foreground"
              data-testid="network-summary-files"
            >
              <span>{'Linked posts and tags'}</span>
              <span className="text-foreground tabular-nums">
                {`${formatCount(status.progress.files.done)} of ${plural(status.progress.files.total, 'file', 'files')}`}
              </span>
            </div>
          )}
        </div>
      )}
      <NetworkActivityGraph seconds={60} working={working} />
      {facts.length > 0 && (
        <ul className="flex flex-col gap-1.5" data-testid="network-summary-facts">
          {facts.map((fact) => (
            <li key={fact} className="flex gap-2 text-xs leading-4 text-secondary-foreground">
              <span aria-hidden="true" className="mt-1.5 size-1 shrink-0 rounded-full bg-muted-foreground" />
              {fact}
            </li>
          ))}
        </ul>
      )}
      <div
        className={cn('grid gap-2', status.held ? 'grid-cols-1' : retryable ? 'grid-cols-3' : 'grid-cols-2')}
        data-testid="network-summary-actions"
      >
        {status.held ? (
          <Button
            size="sm"
            variant="outline"
            className="border-border text-foreground max-lg:h-11"
            onClick={() => IndexerController.updateLocalIndexSettings({ paused: false })}
            data-testid="network-summary-pause"
            data-action="resume"
          >
            <Play />
            {'Resume'}
          </Button>
        ) : (
          <>
            <NetworkAction
              busy={busy}
              disabled={!online}
              icon={<RefreshCw />}
              label="Sync now"
              busyLabel="Syncing"
              onClick={() => sync(() => IndexerController.syncLocalIndexNow())}
              title="Read everyone in your network again now"
              data-testid="network-summary-sync"
            />
            <Button
              size="sm"
              variant="outline"
              className="border-border text-foreground max-lg:h-11"
              onClick={() => IndexerController.updateLocalIndexSettings({ paused: true })}
              title="Stop reading in the background on this device. Pages still load what you open"
              data-testid="network-summary-pause"
              data-action="pause"
            >
              <Pause />
              {'Pause'}
            </Button>
          </>
        )}
        {retryable && (
          <NetworkAction
            busy={retrying}
            disabled={!online}
            icon={<RotateCw />}
            label="Retry"
            busyLabel="Retrying"
            onClick={() => retry(() => IndexerController.retryLocalIndexUsers(missing.map(({ user }) => user)))}
            title={`Read only the ${plural(missing.length, 'person', 'people')} who could not be read, now`}
            aria-label={`Retry ${plural(missing.length, 'person', 'people')}`}
            data-testid="network-summary-retry"
          />
        )}
      </div>
      {retryable && !status.held && (
        <p className="-mt-2 text-xs leading-4 text-muted-foreground" data-testid="network-summary-actions-line">
          {`Sync now reads everyone again. Retry reads only the ${plural(missing.length, 'person', 'people')} who could not be read.`}
        </p>
      )}
      <Link
        href={whatWorksHref()}
        onClick={onNavigate}
        className="-mb-1 flex items-center gap-1.5 self-start text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:underline"
        data-testid="network-summary-what-works"
      >
        <ListChecks aria-hidden="true" className="size-3.5" />
        {WHAT_WORKS.title}
      </Link>
      <Link
        href={SETTINGS_ROUTES.NETWORK}
        onClick={onNavigate}
        className="-mx-4 -mb-4 flex min-h-11 items-center justify-between rounded-b-md border-t border-border px-4 py-3 text-sm font-semibold text-foreground underline-offset-4 hover:bg-glass-hover hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        data-testid="network-summary-settings"
      >
        {'Open the Network page'}
        <ChevronRight className="size-4 text-muted-foreground" />
      </Link>
    </div>
  );
}
