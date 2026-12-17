import { TriangleAlert } from 'lucide-react';
import { cn } from '@/libs/utils/utils';
import type { SyncKind } from '../network.sync';

/** The ring's colour per state: lime while work runs, grey once synced, amber when something waits. */
const COLOURS: Record<Exclude<SyncKind, 'changed'>, string> = {
  syncing: 'text-brand',
  feedReady: 'text-brand',
  synced: 'text-muted-foreground',
  delayed: 'text-warning',
  stale: 'text-warning',
};

interface NetworkSyncRingProps {
  kind: SyncKind;
  /** The arc while syncing, in percent of the ring; nothing measured yet draws none. */
  percent: number | null;
  className?: string;
}

/**
 * The sync state as one glyph: an arc as long as the work done while syncing, a full ring once synced, a two-thirds
 * ring for delayed updates, a dashed ring for a stale feed, and a warning sign when the account's homeserver changed.
 */
export function NetworkSyncRing({ kind, percent, className }: NetworkSyncRingProps) {
  if (kind === 'changed') {
    return (
      <TriangleAlert
        aria-hidden="true"
        className={cn('size-[18px] shrink-0 text-warning', className)}
        data-testid="network-sync-ring"
        data-kind={kind}
      />
    );
  }
  const progress = kind === 'syncing' || kind === 'feedReady';
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      strokeWidth={2}
      aria-hidden="true"
      className={cn('size-[18px] shrink-0', COLOURS[kind], className)}
      data-testid="network-sync-ring"
      data-kind={kind}
      data-percent={progress ? (percent ?? 0) : undefined}
    >
      <circle cx="10" cy="10" r="7.6" className="stroke-accent" />
      <circle
        cx="10"
        cy="10"
        r="7.6"
        stroke="currentColor"
        strokeLinecap={kind === 'stale' ? 'butt' : 'round'}
        transform="rotate(-90 10 10)"
        {...(progress
          ? { pathLength: 100, strokeDasharray: `${percent ?? 0} 100` }
          : { strokeDasharray: kind === 'synced' ? '48 0' : kind === 'delayed' ? '31 48' : '3.97 3.97' })}
      />
    </svg>
  );
}
