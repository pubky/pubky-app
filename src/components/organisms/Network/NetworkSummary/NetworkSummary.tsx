'use client';

import Link from 'next/link';
import { ChevronRight, Pause, Play, RefreshCw, RotateCw } from 'lucide-react';
import { SETTINGS_ROUTES } from '@/app/routes';
import { Button } from '@/atoms/Button/Button';
import { Progress } from '@/atoms/Progress/Progress';
import { IndexerController } from '@/controllers/indexer/indexer';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import { cn } from '@/libs/utils/utils';
import { formatCount, plural } from '../network.format';
import {
  isSyncReading,
  isWorking,
  networkSentence,
  readerLine,
  shareOf,
  stageOf,
  stateOf,
  stateReason,
  summaryFacts,
} from '../network.state';
import { NetworkActivityGraph } from '../NetworkActivityGraph/NetworkActivityGraph';
import { NetworkStateMark } from '../NetworkStateMark/NetworkStateMark';
import { usePageIndex } from '../useNetworkIndex';
import { useNow } from '../useNow';
import { usePending } from '../usePending';

interface NetworkSummaryProps {
  /** The panel closes when the person leaves for the Network page. */
  onNavigate: () => void;
}

const ACTION = 'border-border text-foreground';

/**
 * The summary the monitor opens: the state as a title, why in a sentence, progress while reading, the live activity,
 * the facts that apply, the actions, and the way to the Network page. Title, facts and actions each have their own
 * type, so none reads as another.
 */
export function NetworkSummary({ onNavigate }: NetworkSummaryProps) {
  const { status, missing, homeservers } = usePageIndex();
  const online = useNetworkStatus();
  const nowMs = useNow(status?.asOf);
  const [syncing, sync] = usePending();
  const [retrying, retry] = usePending();

  if (status === null) {
    return <p className="text-sm text-secondary-foreground">{'The local index is not running in this tab.'}</p>;
  }

  const state = stateOf(status, online);
  const working = isWorking(state);
  const stage = stageOf(status);
  const share = shareOf(status);
  const reader = readerLine(status);
  const facts = summaryFacts(state, status, nowMs, homeservers);
  const busy = syncing || isSyncReading(state, status);
  return (
    <div className="flex w-full flex-col gap-4" data-testid="network-summary" data-state={state}>
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] leading-4 font-medium tracking-[1.2px] text-muted-foreground uppercase">
          {'Your network, on this device'}
        </span>
        <p className="flex items-center gap-2 text-base leading-6 font-semibold text-foreground">
          <NetworkStateMark state={state} />
          <span data-testid="network-summary-sentence">{networkSentence(state, status, nowMs)}</span>
        </p>
        <p className="text-sm leading-5 text-secondary-foreground" data-testid="network-summary-reason">
          {stateReason(state, status, online)}
        </p>
        {reader !== null && (
          <p className="text-sm leading-5 text-secondary-foreground" data-testid="network-summary-reader">
            {reader}
          </p>
        )}
      </div>
      {working && (
        <div className="flex flex-col gap-2" data-testid="network-summary-progress">
          <div className="flex items-baseline justify-between gap-3 text-xs font-medium text-muted-foreground">
            <span data-testid="network-summary-stage">
              {stage === null
                ? 'Finding your people'
                : stage.kind === 'step'
                  ? `Step ${formatCount(stage.step ?? 1)} of ${formatCount(stage.steps ?? 1)}: ${stage.label}`
                  : stage.label}
            </span>
            {stage !== null && stage.total > 0 && (
              <span className="text-foreground tabular-nums">{`${formatCount(stage.done)} of ${formatCount(stage.total)}`}</span>
            )}
          </div>
          <Progress
            value={share === null ? null : share * 100}
            aria-label={stage?.label ?? 'Starting'}
            className="h-1.5"
          />
          {/* Files fetched beside the sync are work too, so a step waiting on them never looks stuck */}
          {stage?.kind === 'step' && status.progress.files.done < status.progress.files.total && (
            <div
              className="flex items-baseline justify-between gap-3 text-xs font-medium text-muted-foreground"
              data-testid="network-summary-files"
            >
              <span>{'Tags and posts their events point to'}</span>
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
            <li key={fact} className="flex gap-2 text-xs leading-4 text-muted-foreground">
              <span aria-hidden="true" className="mt-1.5 size-1 shrink-0 rounded-full bg-muted-foreground" />
              {fact}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2" data-testid="network-summary-actions">
        {status.held ? (
          <Button
            size="sm"
            variant="outline"
            className={ACTION}
            onClick={() => IndexerController.updateLocalIndexSettings({ paused: false })}
            data-testid="network-summary-pause"
            data-action="resume"
          >
            <Play />
            {'Resume'}
          </Button>
        ) : (
          <>
            <Button
              size="sm"
              variant="outline"
              // Running, it stays bright: it says what it does, it is not out of use
              className={cn(ACTION, busy && 'disabled:opacity-100')}
              disabled={!online || busy}
              onClick={() => sync(() => IndexerController.syncLocalIndexNow())}
              title="Read everyone in your network again now"
              data-testid="network-summary-sync"
            >
              <RefreshCw className={cn(busy && 'motion-safe:animate-spin')} />
              {busy ? 'Syncing' : 'Sync now'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className={ACTION}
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
        {missing.length > 0 && !status.held && (
          <Button
            size="sm"
            variant="outline"
            className={ACTION}
            disabled={!online || retrying}
            onClick={() => retry(() => IndexerController.retryLocalIndexUsers(missing.map(({ user }) => user)))}
            title="Read only the people who could not be read, now"
            data-testid="network-summary-retry"
          >
            <RotateCw className={cn(retrying && 'motion-safe:animate-spin')} />
            {retrying ? 'Retrying' : `Retry ${plural(missing.length, 'person', 'people')}`}
          </Button>
        )}
      </div>
      <Link
        href={SETTINGS_ROUTES.NETWORK}
        onClick={onNavigate}
        className="-mx-4 -mb-4 flex items-center justify-between rounded-b-md border-t border-border px-4 py-3 text-sm font-semibold text-foreground underline-offset-4 hover:bg-glass-hover hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        data-testid="network-summary-settings"
      >
        {'Open the Network page'}
        <ChevronRight className="size-4 text-muted-foreground" />
      </Link>
    </div>
  );
}
