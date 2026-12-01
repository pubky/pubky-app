'use client';

import Link from 'next/link';
import { RefreshCw } from 'lucide-react';
import { SETTINGS_ROUTES } from '@/app/routes';
import { Button } from '@/atoms/Button/Button';
import { Progress } from '@/atoms/Progress/Progress';
import { IndexerController } from '@/controllers/indexer/indexer';
import { useLocalIndexStatus } from '@/hooks/useLocalIndexStatus/useLocalIndexStatus';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import { formatCount } from '../network.format';
import { isWorking, networkSentence, shareOf, stageOf, stateOf, summaryFacts } from '../network.state';
import { useNow } from '../useNow';

interface NetworkSummaryProps {
  /** The panel closes when the person leaves for the Network page. */
  onNavigate: () => void;
}

/**
 * The summary the ring opens: the state in one sentence, one progress bar while reading, up to three facts and two
 * actions. It answers "is it done, and is anything missing"; counters and keys live on the Network page.
 */
export function NetworkSummary({ onNavigate }: NetworkSummaryProps) {
  const status = useLocalIndexStatus((current) => current);
  const online = useNetworkStatus();
  const nowMs = useNow(status?.asOf);

  if (status === null) {
    return <p className="text-sm text-secondary-foreground">{'The local index is not running in this tab.'}</p>;
  }

  const state = stateOf(status, online);
  const stage = stageOf(status);
  const share = shareOf(status);
  const facts = summaryFacts(state, status, nowMs);
  // A sync asked for runs already, and another tab's reading is not this tab's to start.
  const canSync = status.leading && !status.paused && !status.progress.asked;
  return (
    <div className="flex w-full flex-col gap-4" data-testid="network-summary" data-state={state}>
      <p className="text-sm leading-5 font-semibold text-foreground" data-testid="network-summary-sentence">
        {networkSentence(state, status, nowMs)}
      </p>
      {isWorking(state) && (
        <div className="flex flex-col gap-2" data-testid="network-summary-progress">
          <div className="flex items-baseline justify-between gap-3 text-xs font-medium text-muted-foreground">
            <span>{stage?.label ?? 'Starting'}</span>
            {stage !== null && stage.total > 0 && (
              <span className="tabular-nums">{`${formatCount(stage.done)} of ${formatCount(stage.total)}`}</span>
            )}
          </div>
          <Progress
            value={share === null ? null : share * 100}
            aria-label={stage?.label ?? 'Starting'}
            className="h-1.5"
          />
        </div>
      )}
      {facts.length > 0 && (
        <ul className="flex flex-col gap-1.5 text-xs leading-4 font-medium text-muted-foreground">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={!canSync}
          onClick={() => IndexerController.syncLocalIndexNow()}
          data-testid="network-summary-sync"
        >
          <RefreshCw />
          {'Sync now'}
        </Button>
        <Button size="sm" variant="ghost" asChild>
          <Link href={SETTINGS_ROUTES.NETWORK} onClick={onNavigate} data-testid="network-summary-settings">
            {'Network settings'}
          </Link>
        </Button>
      </div>
    </div>
  );
}
