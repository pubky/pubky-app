import { Pause } from 'lucide-react';
import type { IndexState } from '@/libs/indexer';
import { cn } from '@/libs/utils/utils';

/**
 * Each state's own mark, so two states never look alike: lime only while work runs, amber for something missing,
 * red for a failure, a ring for offline, a pause sign for paused, a hollow red ring for a tab a newer version stopped,
 * and the plain foreground for up to date.
 */
// A few pulses mark the start of work; an endless one keeps the compositor drawing every frame for the whole sync.
const WORKING = 'bg-brand motion-safe:animate-[pulse_2s_cubic-bezier(0.4,0,0.6,1)_3]';

const MARKS: Record<Exclude<IndexState, 'paused'>, string> = {
  starting: WORKING,
  reading: WORKING,
  upToDate: 'bg-foreground',
  partial: 'bg-chart-6',
  offline: 'border-[1.5px] border-muted-foreground bg-transparent',
  error: 'bg-destructive',
  outdated: 'border-[1.5px] border-destructive bg-transparent',
};

export function NetworkStateMark({ state, className }: { state: IndexState; className?: string }) {
  if (state === 'paused') {
    return (
      <Pause
        aria-hidden="true"
        className={cn('size-3 shrink-0 fill-muted-foreground text-muted-foreground', className)}
        data-testid="network-state-mark"
        data-mark={state}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn('size-2 shrink-0 rounded-full', MARKS[state], className)}
      data-testid="network-state-mark"
      data-mark={state}
    />
  );
}
