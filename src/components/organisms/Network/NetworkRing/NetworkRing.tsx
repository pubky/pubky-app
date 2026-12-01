'use client';

import { type ReactNode, type SVGProps, useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/atoms/Popover/Popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/atoms/Sheet/Sheet';
import { hasLocalIndexSource } from '@/config/nexus';
import { useLocalIndexStatus } from '@/hooks/useLocalIndexStatus/useLocalIndexStatus';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import type { IndexState } from '@/libs/indexer';
import { cn } from '@/libs/utils/utils';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { networkSentence, shareOf, stateOf } from '../network.state';
import { NetworkSummary } from '../NetworkSummary/NetworkSummary';

/** Steps the arc moves in: the ring renders again at most this many times per stage, however many requests run. */
const STEPS = 50;
/** Share of the circle the arc covers while there is nothing to measure yet. */
const MOVING_ARC = 22;

interface RingView {
  state: Exclude<IndexState, 'upToDate'>;
  /** Percent of the stage done, in `STEPS` steps; `null` while there is nothing to measure. */
  percent: number | null;
  label: string;
}

/** What the ring shows, as a string so the status's own changes re-render nothing unless it changes. */
function ringKey(status: IndexerStatus | null, online: boolean): string | null {
  // A visitor has no avatar, and a stopped index says nothing.
  if (status === null || status.seed === null) return null;
  const state = stateOf(status, online);
  if (state === 'upToDate') return null;
  const share = shareOf(status);
  const percent = share === null ? null : (Math.round(share * STEPS) * 100) / STEPS;
  // No state the ring shows says a time, so the clock does not matter here.
  const view: RingView = { state, percent, label: networkSentence(state, status, 0) };
  return JSON.stringify(view);
}

const DOT_COLOURS: Record<RingView['state'], string> = {
  starting: 'bg-brand',
  reading: 'bg-brand',
  partial: 'bg-muted-foreground',
  offline: 'bg-muted-foreground',
  paused: 'bg-muted-foreground',
  error: 'bg-destructive',
};

/** A circle 4px outside the avatar, its stroke the same width at any size. */
function Circle({ className, ...props }: SVGProps<SVGCircleElement>) {
  return (
    <circle
      cx="28"
      cy="28"
      r="27"
      fill="none"
      pathLength={100}
      vectorEffect="non-scaling-stroke"
      className={className}
      {...props}
    />
  );
}

const SVG_CLASS = 'pointer-events-none absolute -top-1 -left-1 size-[calc(100%+0.5rem)] overflow-visible';

function RingMarks({ state, percent }: Pick<RingView, 'state' | 'percent'>) {
  if (state === 'error') return null;
  if (state === 'starting' || state === 'reading') {
    // Starting has a denominator of one, the seed: nothing worth a share yet.
    const moving = state === 'starting' || percent === null;
    return (
      <>
        <svg aria-hidden="true" viewBox="0 0 56 56" className={SVG_CLASS}>
          <Circle strokeWidth={2} className="stroke-border" />
        </svg>
        <svg
          aria-hidden="true"
          viewBox="0 0 56 56"
          className={cn(
            SVG_CLASS,
            '-rotate-90',
            moving && 'motion-safe:animate-spin motion-safe:[animation-duration:1.6s]',
          )}
          data-testid="network-ring-arc"
          data-percent={moving ? 'moving' : String(percent)}
        >
          <Circle
            strokeWidth={2}
            strokeLinecap="round"
            strokeDasharray={`${moving || percent === null ? MOVING_ARC : Math.max(percent, 1)} 100`}
            className="stroke-brand transition-[stroke-dasharray] duration-500 ease-out motion-reduce:transition-none"
          />
        </svg>
      </>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 56 56" className={SVG_CLASS}>
      {state === 'partial' && <Circle strokeWidth={1} className="stroke-muted-foreground/70" />}
      {state === 'offline' && (
        <Circle strokeWidth={1.5} strokeDasharray="2.5 2.5" className="stroke-muted-foreground" />
      )}
      {state === 'paused' && <Circle strokeWidth={2} className="stroke-muted-foreground/40" />}
    </svg>
  );
}

interface NetworkRingProps {
  /** The avatar, with whatever it already does on click. */
  children: ReactNode;
  /** A popover beside the desktop header, a bottom sheet from the phone's footer. */
  panel: 'popover' | 'sheet';
}

function RingOn({ children, panel }: NetworkRingProps) {
  const online = useNetworkStatus();
  const key = useLocalIndexStatus((status) => ringKey(status, online));
  const [open, setOpen] = useState(false);
  const view: RingView | null = key === null ? null : (JSON.parse(key) as RingView);
  const close = () => setOpen(false);
  // An open panel stays while the ring goes, so its sentence can say the work ended.
  const showButton = view !== null || open;

  const button = (
    <button
      type="button"
      aria-label={view?.label ?? 'Network'}
      data-testid="network-ring-button"
      className="pointer-events-auto absolute -top-1.5 -right-1.5 grid size-6 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
    >
      <span
        aria-hidden="true"
        className={cn(
          'size-3 rounded-full border-2 border-background',
          view === null ? 'bg-muted-foreground' : DOT_COLOURS[view.state],
        )}
      />
    </button>
  );

  const panelBody = <NetworkSummary onNavigate={close} />;
  return (
    <div
      className="relative inline-flex shrink-0 rounded-full"
      data-testid="network-ring"
      data-network-state={view?.state ?? 'none'}
    >
      {children}
      {showButton && (
        // Shows only once a state lasts half a second: a warm start or a fill of a few files never flashes.
        <span className="pointer-events-none absolute inset-0 animate-in delay-500 duration-300 fill-mode-backwards fade-in motion-reduce:duration-0">
          {view !== null && <RingMarks state={view.state} percent={view.percent} />}
          {panel === 'popover' ? (
            <Popover open={open} onOpenChange={setOpen}>
              <PopoverTrigger asChild>{button}</PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={10}
                className="flex"
                onOpenAutoFocus={(event) => event.preventDefault()}
                data-testid="network-summary-panel"
              >
                {panelBody}
              </PopoverContent>
            </Popover>
          ) : (
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>{button}</SheetTrigger>
              <SheetContent
                side="bottom"
                aria-describedby={undefined}
                onOpenAutoFocus={(event) => event.preventDefault()}
                className="rounded-t-lg px-6 pt-8 pb-10"
                data-testid="network-summary-panel"
              >
                <SheetHeader className="sr-only">
                  <SheetTitle>{'Your network'}</SheetTitle>
                </SheetHeader>
                {panelBody}
              </SheetContent>
            </Sheet>
          )}
        </span>
      )}
    </div>
  );
}

/**
 * The ring around the signed-in user's avatar: a lime arc only while the index reads what a person waits for, nothing
 * once up to date, a quiet muted mark when partial, offline or paused, a destructive dot on an error. Its dot opens
 * the summary; the avatar keeps its own link. Without a local index it is the avatar alone.
 */
export function NetworkRing({ children, panel }: NetworkRingProps) {
  if (!hasLocalIndexSource()) return children;
  return <RingOn panel={panel}>{children}</RingOn>;
}
