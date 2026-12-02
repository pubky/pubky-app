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
import { useAuthStore } from '@/stores/auth/auth.store';
import { currentRate, itemsOf, monitorRate } from '../network.activity';
import { isWorking, monitorDetail, networkSentence, shareOf, STATE_WORDS, stateOf } from '../network.state';
import { NetworkGraph } from '../NetworkGraph/NetworkGraph';
import { NetworkStateMark } from '../NetworkStateMark/NetworkStateMark';
import { NetworkSummary } from '../NetworkSummary/NetworkSummary';
import { useActivity } from '../useActivity';
import { useNow } from '../useNow';

/** The header pill's box, kept by its placeholder too, so nothing beside it moves when it shows. */
const HEADER_SIZE = 'h-12 w-52 xl:w-64 2xl:w-80';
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

interface NetworkMonitorProps {
  /** `header`: beside the desktop navigation, opening a popover; `mobile`: in the phone header's row, a bottom sheet. */
  placement: 'header' | 'mobile';
}

function MonitorBody({ view, placement }: { view: MonitorView; placement: NetworkMonitorProps['placement'] }) {
  const activity = useActivity(SPARK_SECONDS);
  const samples = activity?.samples ?? [];
  const now = currentRate(samples);
  const working = isWorking(view.state);
  const header = placement === 'header';
  const rate = monitorRate(activity, working);
  return (
    <>
      <NetworkStateMark state={view.state} />
      <span className="flex min-w-0 flex-1 flex-col text-left">
        <span
          className={cn(
            'truncate font-semibold text-foreground',
            header ? 'text-sm leading-4' : 'text-[13px] leading-4',
          )}
          data-testid="network-monitor-word"
        >
          {view.word}
        </span>
        {header || rate === null || !working ? (
          <span
            className="truncate text-xs leading-4 font-medium text-muted-foreground tabular-nums"
            data-testid="network-monitor-detail"
          >
            {view.detail}
          </span>
        ) : (
          // A phone's row has room for one figure: while reading, the rate, which moves; the sheet has the rest
          <span
            className="truncate text-xs leading-4 font-semibold text-foreground tabular-nums"
            data-testid="network-monitor-rate"
          >
            {rate}
          </span>
        )}
      </span>
      {header && (
        <span className="flex w-16 shrink-0 flex-col items-end gap-0.5 xl:w-24 2xl:w-32">
          {rate !== null && (
            <span
              className="text-[13px] leading-4 font-semibold whitespace-nowrap text-foreground tabular-nums"
              data-testid="network-monitor-rate"
            >
              {rate}
            </span>
          )}
          <NetworkGraph
            values={samples.map(itemsOf)}
            working={working}
            variant="spark"
            stepKey={now?.at ?? 0}
            className={cn('w-full', rate === null ? 'h-8' : 'h-4')}
            label="Items read per second"
          />
        </span>
      )}
      {view.percent !== null && (
        <span aria-hidden="true" className="absolute inset-x-4 bottom-1 h-0.5 overflow-hidden rounded-full bg-border">
          <span
            className="block h-full rounded-full bg-brand transition-[width] duration-500 ease-out motion-reduce:transition-none"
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
  // The index starts as the session does, before sign-in ends; whose network it reads is known once the session is.
  const signedIn = useAuthStore((state) => state.session !== null && state.restoreStatus === 'ready');
  const online = useNetworkStatus();
  const asOf = useLocalIndexStatus((status) => status?.asOf ?? null);
  const nowMs = useNow(asOf);
  const key = useLocalIndexStatus((status) => (signedIn ? viewKey(status, online, nowMs) : null));
  const [open, setOpen] = useState(false);
  const view: MonitorView | null = key === null ? null : (JSON.parse(key) as MonitorView);
  const header = placement === 'header';

  // The header keeps the monitor's room before the status arrives, so nothing beside it moves.
  if (view === null) {
    return header ? <span aria-hidden="true" className={cn('hidden shrink-0 lg:block', HEADER_SIZE)} /> : null;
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
        'relative flex cursor-pointer items-center overflow-hidden rounded-full border border-border bg-glass backdrop-blur-md transition-colors outline-none hover:border-ring hover:bg-glass-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        header ? cn('hidden shrink-0 gap-2.5 px-4 lg:flex', HEADER_SIZE) : 'h-11 w-28 shrink-0 gap-2 px-3',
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
          className="flex w-[360px] border-ring/60 shadow-xl"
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
