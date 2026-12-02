'use client';

import { useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/atoms/Popover/Popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/atoms/Sheet/Sheet';
import { hasLocalIndexSource } from '@/config/nexus';
import { useLocalIndexStatus } from '@/hooks/useLocalIndexStatus/useLocalIndexStatus';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import type { IndexState } from '@/libs/indexer';
import { cn } from '@/libs/utils/utils';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { anyActivity, currentRate, formatRate, itemsOf, recentRate } from '../network.activity';
import { isWorking, monitorDetail, networkSentence, shareOf, STATE_WORDS, stateOf } from '../network.state';
import { NetworkGraph } from '../NetworkGraph/NetworkGraph';
import { NetworkSummary } from '../NetworkSummary/NetworkSummary';
import { useActivity } from '../useActivity';
import { useNow } from '../useNow';

/** Seconds of activity the monitor's line spans. */
const SPARK_SECONDS = 40;
/** The progress line moves in steps of this many percent, so a crawl's every request does not render it again. */
const STEP_PERCENT = 2;

interface MonitorView {
  state: IndexState;
  word: string;
  detail: string;
  /** Share of the running stage done, in percent, `null` while not reading or with nothing to measure. */
  percent: number | null;
  label: string;
}

/** What the monitor shows, as a string so the status's other changes render nothing. */
function viewKey(status: IndexerStatus | null, online: boolean, nowMs: number): string | null {
  // A visitor's index reads only what is opened: there is no network of theirs to report on.
  if (status === null || status.seed === null) return null;
  const state = stateOf(status, online);
  const share = isWorking(state) ? shareOf(status) : null;
  const view: MonitorView = {
    state,
    word: STATE_WORDS[state],
    detail: monitorDetail(state, status, nowMs),
    percent: share === null ? null : Math.round((share * 100) / STEP_PERCENT) * STEP_PERCENT,
    label: networkSentence(state, status, nowMs),
  };
  return JSON.stringify(view);
}

const DOT: Record<IndexState, string> = {
  starting: 'bg-brand motion-safe:animate-pulse',
  reading: 'bg-brand motion-safe:animate-pulse',
  upToDate: 'bg-muted-foreground',
  partial: 'bg-muted-foreground',
  offline: 'bg-muted-foreground ring-1 ring-muted-foreground ring-offset-1 ring-offset-background',
  paused: 'bg-muted-foreground/50',
  error: 'bg-destructive',
};

interface NetworkMonitorProps {
  /** `header`: beside the desktop navigation, opening a popover; `mobile`: under the phone header, a bottom sheet. */
  placement: 'header' | 'mobile';
}

function MonitorBody({ view, placement }: { view: MonitorView; placement: NetworkMonitorProps['placement'] }) {
  const activity = useActivity(SPARK_SECONDS);
  const samples = activity?.samples ?? [];
  const now = currentRate(samples);
  const working = isWorking(view.state);
  const header = placement === 'header';
  // Reading with nothing coming in for five seconds: the crawl waits on answers
  const rate = recentRate(samples, itemsOf);
  return (
    <>
      <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', DOT[view.state])} />
      <span className={cn('flex min-w-0 flex-1 text-left', header ? 'flex-col' : 'items-baseline gap-1.5')}>
        <span
          className={cn('truncate font-semibold text-foreground', header ? 'text-sm leading-4' : 'text-xs leading-4')}
          data-testid="network-monitor-word"
        >
          {view.word}
        </span>
        <span
          className="truncate text-[11px] leading-4 font-medium text-muted-foreground tabular-nums"
          data-testid="network-monitor-detail"
        >
          {view.detail}
        </span>
      </span>
      <span className={cn('flex shrink-0 flex-col items-end', header ? 'w-12 gap-0.5 xl:w-16' : 'w-10')}>
        <NetworkGraph
          values={samples.map(itemsOf)}
          working={working}
          variant="spark"
          stepKey={now?.at ?? 0}
          className={cn('w-full', header ? 'h-5' : 'h-3.5')}
          label="Items read per second"
        />
        {/* Idle all along the line: no rate, so a quiet monitor says only its word and time */}
        {header && (working || anyActivity(samples)) && (
          <span
            className="text-[10px] leading-3 font-medium text-muted-foreground tabular-nums"
            data-testid="network-monitor-rate"
          >
            {rate === 0 && working ? 'waiting' : formatRate(rate)}
          </span>
        )}
      </span>
      {view.percent !== null && (
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-border">
          <span
            className="block h-full bg-brand transition-[width] duration-500 ease-out motion-reduce:transition-none"
            style={{ width: `${Math.max(view.percent, 2)}%` }}
            data-testid="network-monitor-progress"
            data-percent={view.percent}
          />
        </span>
      )}
    </>
  );
}

function MonitorOn({ placement }: NetworkMonitorProps) {
  const online = useNetworkStatus();
  const asOf = useLocalIndexStatus((status) => status?.asOf ?? null);
  const nowMs = useNow(asOf);
  const key = useLocalIndexStatus((status) => viewKey(status, online, nowMs));
  const [open, setOpen] = useState(false);
  const view: MonitorView | null = key === null ? null : (JSON.parse(key) as MonitorView);
  const header = placement === 'header';

  // The header keeps the monitor's room before the status arrives, so nothing beside it moves.
  if (view === null) {
    return header ? <span aria-hidden="true" className="hidden h-12 w-48 shrink-0 lg:block xl:w-64" /> : null;
  }

  const trigger = (
    <button
      type="button"
      aria-label={`${view.label}. Open the network summary`}
      title={`Your network on this device: ${view.label}. Click for details`}
      data-testid="network-monitor"
      data-network-state={view.state}
      data-placement={placement}
      className={cn(
        'pointer-events-auto relative flex shrink-0 cursor-pointer items-center overflow-hidden rounded-full border border-border bg-glass backdrop-blur-md transition-colors hover:border-ring hover:bg-glass-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        header ? 'hidden h-12 w-48 gap-2.5 px-4 lg:flex xl:w-64' : 'h-[22px] w-60 gap-2 bg-background/80 px-3',
        open && 'border-ring bg-glass-hover',
      )}
    >
      <MonitorBody view={view} placement={placement} />
    </button>
  );
  const body = <NetworkSummary onNavigate={() => setOpen(false)} />;

  if (header) {
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent
          align="end"
          sideOffset={10}
          className="flex w-[360px]"
          onOpenAutoFocus={(event) => event.preventDefault()}
          data-testid="network-summary-panel"
        >
          {body}
        </PopoverContent>
      </Popover>
    );
  }
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        side="bottom"
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => event.preventDefault()}
        className="max-h-[85dvh] overflow-y-auto rounded-t-lg px-6 pt-8 pb-10"
        data-testid="network-summary-panel"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>{'Your network'}</SheetTitle>
        </SheetHeader>
        {body}
      </SheetContent>
    </Sheet>
  );
}

/**
 * The local index's monitor, on every page while it is a read source: the state in one word, how far or since when,
 * a live line of the items read per second, and a progress line while reading. A click opens the summary, which leads
 * to the Network page. Lime only while work a person waits on runs. Nothing when Nexus is the source.
 */
export function NetworkMonitor({ placement }: NetworkMonitorProps) {
  if (!hasLocalIndexSource()) return null;
  return <MonitorOn placement={placement} />;
}
