'use client';

import { useState, useSyncExternalStore } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/atoms/Popover/Popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/atoms/Sheet/Sheet';
import { getBreakpoint } from '@/config/theme';
import { useLocalIndexStatus } from '@/hooks/useLocalIndexStatus/useLocalIndexStatus';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import { useReadReason, useReadsLocalIndex } from '@/hooks/useReadSources/useReadSources';
import { cn } from '@/libs/utils/utils';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { selectDisplayUserPubky } from '@/stores/auth/auth.selectors';
import { useAuthStore } from '@/stores/auth/auth.store';
import { currentRate, itemsOf, monitorRate } from '../network.activity';
import { isWorking, type NetworkView, networkView, shareOf } from '../network.state';
import { NetworkGraph } from '../NetworkGraph/NetworkGraph';
import { useLocalReadReasonLine } from '../NetworkReadSource/NetworkReadSource';
import { NetworkStateMark } from '../NetworkStateMark/NetworkStateMark';
import { NetworkSummary } from '../NetworkSummary/NetworkSummary';
import { useActivity } from '../useActivity';
import { useNow } from '../useNow';

/** The header pill's box, kept by its placeholder too, so nothing beside it moves when it shows. */
const HEADER_SIZE = 'h-12 w-56 xl:w-64 2xl:w-80';
/** Below this width the phone header shows, and with it the phone's placement. */
const PHONE_BELOW = getBreakpoint('lg');

const subscribeWidth = (notify: () => void) => {
  window.addEventListener('resize', notify);
  return () => window.removeEventListener('resize', notify);
};

/** Whether the viewport is a phone's; the server and the first render say not, so hydration matches. */
const usePhoneViewport = (): boolean =>
  useSyncExternalStore(
    subscribeWidth,
    () => window.innerWidth < PHONE_BELOW,
    () => false,
  );

/** Seconds of activity the monitor's line spans. */
const SPARK_SECONDS = 40;
/** The progress line moves in steps of this many percent, so a crawl's every request does not render it again. */
const STEP_PERCENT = 2;

interface MonitorView extends NetworkView {
  /** Work a person waits on runs. */
  working: boolean;
  /** Share of the running pass done, in percent, `null` while not reading or with nothing to measure. */
  percent: number | null;
  /** The sync reads a second pass, whose bar starts again from zero. */
  again: boolean;
}

/** What the monitor shows, as a string so the status's other changes render nothing. */
function viewKey(status: IndexerStatus | null, online: boolean, nowMs: number): string | null {
  // A visitor's index reads only what is opened: there is no network of theirs to report on.
  if (status === null || status.seed === null) return null;
  const shown = networkView(status, online, nowMs);
  const working = isWorking(shown.state);
  const share = working ? shareOf(status) : null;
  const view: MonitorView = {
    ...shown,
    working,
    percent: share === null ? null : Math.round((share * 100) / STEP_PERCENT) * STEP_PERCENT,
    again: status.progress.again,
  };
  return JSON.stringify(view);
}

interface NetworkMonitorProps {
  /** `header`: beside the desktop navigation, opening a popover; `mobile`: in the phone header's row, a bottom sheet. */
  placement: 'header' | 'mobile';
}

/** The progress line, under the text so it never runs into the line graph. */
function MonitorProgress({ view }: { view: MonitorView }) {
  if (!view.working) return null;
  // Work with nothing to measure yet, as a fill of tags whose total grows, still shows as work
  if (view.percent === null) {
    return (
      <span aria-hidden="true" className="mt-1 block h-0.5 w-full overflow-hidden rounded-full bg-border">
        <span
          className="block h-full w-full rounded-full bg-brand/60 motion-safe:animate-pulse"
          data-testid="network-monitor-progress-pending"
        />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className="mt-1 block h-0.5 w-full overflow-hidden rounded-full bg-border">
      {/* A scale moves on the compositor; a width lays out and paints the page every frame of each step. Steps land
          about once a second, so a short glide leaves the compositor idle between them */}
      <span
        className="block h-full w-full origin-left rounded-full bg-brand transition-transform duration-150 ease-out motion-reduce:transition-none"
        style={{ transform: `scaleX(${Math.max(view.percent, 2) / 100})` }}
        data-testid="network-monitor-progress"
        data-percent={view.percent}
        data-again={view.again}
      />
    </span>
  );
}

/** The phone's pill: the word and its line, which fit in every state; the rate and the graph live in the sheet. */
function PhoneBody({ view }: { view: MonitorView }) {
  return (
    <>
      <NetworkStateMark state={view.state} />
      <span className="flex min-w-0 flex-1 flex-col text-left">
        <span
          className="truncate text-[13px] leading-4 font-semibold text-foreground"
          data-testid="network-monitor-word"
        >
          {view.word}
        </span>
        <span
          className="truncate text-xs leading-4 font-medium text-muted-foreground tabular-nums"
          data-testid="network-monitor-detail"
        >
          {view.detail}
        </span>
        <MonitorProgress view={view} />
      </span>
    </>
  );
}

function HeaderBody({ view }: { view: MonitorView }) {
  const activity = useActivity(SPARK_SECONDS);
  const samples = activity?.samples ?? [];
  const now = currentRate(samples);
  const working = isWorking(view.state);
  const rate = monitorRate(activity, working);
  return (
    <>
      <NetworkStateMark state={view.state} />
      <span className="flex min-w-0 flex-1 flex-col text-left">
        <span className="truncate text-sm leading-4 font-semibold text-foreground" data-testid="network-monitor-word">
          {view.word}
        </span>
        <span
          className="truncate text-xs leading-4 font-medium text-muted-foreground tabular-nums"
          data-testid="network-monitor-detail"
        >
          {view.detail}
        </span>
        <MonitorProgress view={view} />
      </span>
      {/* The rate and its line belong to reading: beside any other word they would say a second state */}
      {working && (
        <span className="flex w-20 shrink-0 flex-col items-end gap-0.5 xl:w-24 2xl:w-32">
          {rate !== null && (
            <span
              className="text-xs leading-4 font-semibold whitespace-nowrap text-foreground tabular-nums"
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
    </>
  );
}

function MonitorOn({ placement }: NetworkMonitorProps) {
  // The account's index runs while its session is restored, which can take seconds on a slow phone: what it opens
  // shows from its start, and nothing shows for an index that is not the account's
  const account = useAuthStore(selectDisplayUserPubky);
  const online = useNetworkStatus();
  const asOf = useLocalIndexStatus((status) => status?.asOf ?? null);
  const nowMs = useNow(asOf);
  const key = useLocalIndexStatus((status) =>
    account !== null && status?.seed === account ? viewKey(status, online, nowMs) : null,
  );
  const reason = useReadReason();
  const reasonLine = useLocalReadReasonLine();
  const why = reasonLine === null ? '' : `${reasonLine} `;
  const [open, setOpen] = useState(false);
  const view: MonitorView | null = key === null ? null : (JSON.parse(key) as MonitorView);
  const header = placement === 'header';

  // The header keeps the monitor's room before the status arrives, so nothing beside it moves.
  if (view === null) {
    return header ? <span aria-hidden="true" className={cn('block shrink-0', HEADER_SIZE)} /> : null;
  }

  const trigger = (
    <button
      type="button"
      aria-label={`${view.sentence}. ${why}Open the network summary`}
      title={`Your network on this device: ${view.sentence}. ${why}Click for details`}
      data-testid="network-monitor"
      data-network-state={view.state}
      data-read-reason={reason}
      data-placement={placement}
      className={cn(
        'relative flex cursor-pointer items-center overflow-hidden rounded-full border border-border bg-glass backdrop-blur-md transition-colors outline-none hover:border-ring hover:bg-glass-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        header ? cn('shrink-0 gap-2.5 px-4', HEADER_SIZE) : 'h-11 w-[7.5rem] shrink-0 gap-1.5 px-2.5',
        open && 'border-ring bg-glass-hover',
      )}
    >
      {header ? <HeaderBody view={view} /> : <PhoneBody view={view} />}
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
        className="max-h-[85dvh] overflow-y-auto rounded-t-lg px-6 pt-12 pb-10"
        closeClassName="top-2 right-2 flex size-11 items-center justify-center rounded-md"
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
 * to the Network page. Lime only while work a person waits on runs. Nothing when Nexus is the source. Each viewport
 * mounts one placement, the header's or the phone's, so one monitor follows the status and the activity.
 */
export function NetworkMonitor({ placement }: NetworkMonitorProps) {
  const phone = usePhoneViewport();
  const readsLocal = useReadsLocalIndex();
  if (!readsLocal || phone !== (placement === 'mobile')) return null;
  return <MonitorOn placement={placement} />;
}
