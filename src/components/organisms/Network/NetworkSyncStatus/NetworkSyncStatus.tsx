'use client';

import { ChevronRight, CircleCheck, Clock, type LucideIcon, RefreshCw, TriangleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Progress } from '@/atoms/Progress/Progress';
import { IndexerController } from '@/controllers/indexer/indexer';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import { useLocalIndexKeptElsewhere } from '@/hooks/useReadSources/useReadSources';
import type { MissingUser } from '@/libs/indexer';
import { cn } from '@/libs/utils/utils';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { formatSyncAge, hasAction, retriesSoon, serverId, type SyncKind, type SyncView } from '../network.sync';
import { NetworkCta } from '../NetworkCta/NetworkCta';
import { useLocalReadReasonLine } from '../NetworkReadSource/NetworkReadSource';
import type { PageIndex } from '../useNetworkIndex';
import { useNow } from '../useNow';
import { usePending } from '../usePending';

const ICONS: Record<SyncKind, LucideIcon> = {
  syncing: RefreshCw,
  feedReady: CircleCheck,
  synced: CircleCheck,
  delayed: Clock,
  stale: Clock,
  changed: TriangleAlert,
};

/** The state's title, as the indicator's name and the status block's heading say it. */
export function useSyncTitle(view: SyncView): string {
  const t = useTranslations('NetworkSync');
  const locale = useLocale();
  const nowMs = useNow(view.asOf);
  switch (view.kind) {
    case 'syncing':
      return t('syncingTitle');
    case 'feedReady':
      return t('feedReadyTitle');
    case 'synced':
      return t('syncedTitle');
    case 'delayed':
      return t('delayedTitle');
    case 'stale':
      return t('staleTitle', { age: formatSyncAge(view.asOf ?? nowMs, nowMs, locale) });
    case 'changed':
      return t('changedTitle');
  }
}

/** Everyone the last sync could not read but the account, whose own data has its own state. */
export const missingOthers = (page: PageIndex): MissingUser[] =>
  page.missing.filter(({ user }) => user !== page.status?.seed);

/** A person's name as this device holds it, else their key's ends. */
export const nameOf = (page: PageIndex, user: string): string => page.names.get(user) ?? serverId(user);

/** The line under the title: what the state means for the feed. */
export function useSyncDetail(view: SyncView, page: PageIndex): string {
  const t = useTranslations('NetworkSync');
  const kept = useLocalIndexKeptElsewhere();
  const nowMs = useNow(view.asOf);
  switch (view.kind) {
    case 'syncing':
      return kept ? t('syncingDetailKept') : t('syncingDetail');
    case 'feedReady':
      return t('feedReadyDetail');
    case 'synced':
      return t('syncedDetail');
    case 'delayed': {
      const others = missingOthers(page);
      const detail = t('delayedDetail', {
        count: others.length,
        name: others.length === 0 ? '' : nameOf(page, others[0].user),
      });
      // The promise of a retry in a minute holds only while everyone's next try is that close.
      return retriesSoon(others, nowMs) ? `${detail} ${t('delayedRetry')}` : detail;
    }
    case 'stale':
      return t('staleDetail');
    case 'changed':
      return t('changedDetail');
  }
}

/**
 * Check now: the next sync, now. A tab a newer version stopped can only sync once reloaded, and reading a person
 * paused resumes first, so the button always does what it says.
 */
export function useCheckNow(status: IndexerStatus | null): [boolean, () => void] {
  const [busy, run] = usePending();
  const check = () =>
    run(async () => {
      if (status?.outdated) {
        window.location.reload();
        return;
      }
      if (status?.held) IndexerController.updateLocalIndexSettings({ paused: false });
      await IndexerController.syncLocalIndexNow();
    });
  return [busy, check];
}

/** Retry now: only the people the last sync could not read, past any wait. */
export function useRetryNow(page: PageIndex): [boolean, () => void] {
  const [busy, run] = usePending();
  return [busy, () => run(() => IndexerController.retryLocalIndexUsers(missingOthers(page).map(({ user }) => user)))];
}

function SyncProgress({ view }: { view: SyncView }) {
  const t = useTranslations('NetworkSync');
  const label = view.kind === 'feedReady' ? t('feedReadyProgress') : t('syncingProgress');
  return (
    <div className="mt-4 text-sm" data-testid="network-sync-progress-bar">
      <div className="flex items-baseline justify-between gap-3">
        <b className="font-[545]">{label}</b>
        {view.percent !== null && (
          <strong className="font-[565] text-brand tabular-nums" data-testid="network-sync-percent">
            {t('percent', { percent: view.percent })}
          </strong>
        )}
      </div>
      <Progress value={view.percent} aria-label={label} className="mt-[9px] h-[5px] rounded-[9px]" />
    </div>
  );
}

interface NetworkSyncStatusProps {
  view: SyncView;
  page: PageIndex;
  /** Delayed: opens who could not be read. */
  onViewDetails: () => void;
  /** Changed: opens the review of the account's homeservers. */
  onReview: () => void;
}

/** The state in the sync details: an icon and a title, what it means, then its progress or what to do about it. */
export function NetworkSyncStatus({ view, page, onViewDetails, onReview }: NetworkSyncStatusProps) {
  const t = useTranslations('NetworkSync');
  const online = useNetworkStatus();
  const title = useSyncTitle(view);
  const detail = useSyncDetail(view, page);
  const reason = useLocalReadReasonLine();
  const [checking, check] = useCheckNow(page.status);
  const [retrying, retry] = useRetryNow(page);
  const alert = hasAction(view.kind);
  const Icon = ICONS[view.kind];
  return (
    <div
      className="rounded-xl bg-card px-4 py-[15px]"
      data-testid="network-sync-status"
      data-sync-state={view.kind}
      data-alert={alert ? 'yes' : 'no'}
    >
      <div aria-live="polite">
        <div className="flex items-center gap-[9px] text-base leading-[1.28]">
          <Icon
            aria-hidden="true"
            className={cn(
              'size-[18px] shrink-0',
              alert ? 'text-warning' : 'text-brand',
              view.kind === 'syncing' && 'motion-safe:animate-[spin_3s_linear_infinite]',
            )}
          />
          <b className="font-[645]" data-testid="network-sync-title">
            {title}
          </b>
        </div>
        <p
          className="mt-1.5 text-[13px] leading-[1.4] font-[425] text-secondary-foreground"
          data-testid="network-sync-detail"
        >
          {reason === null ? detail : `${detail} ${reason}`}
        </p>
      </div>
      {(view.kind === 'syncing' || view.kind === 'feedReady') && <SyncProgress view={view} />}
      {view.kind === 'delayed' && (
        <div className="mt-[15px] flex flex-wrap items-center gap-[7px]">
          <NetworkCta
            primary
            busy={retrying}
            disabled={!online}
            onClick={retry}
            className="min-w-[84px] px-[5px] py-[7px] text-[13px]"
            data-testid="network-sync-retry"
          >
            {retrying ? t('checking') : t('retryNow')}
          </NetworkCta>
          <NetworkCta
            onClick={onViewDetails}
            className="min-w-[84px] px-[5px] py-[7px] text-[13px]"
            data-testid="network-sync-view-details"
            data-return="person"
          >
            {t('viewDetails')}
          </NetworkCta>
        </div>
      )}
      {view.kind === 'stale' && (
        <NetworkCta
          primary
          busy={checking}
          disabled={!online}
          onClick={check}
          className="mt-4 w-full"
          data-testid="network-sync-check"
        >
          {checking ? t('checking') : t('checkNow')}
        </NetworkCta>
      )}
      {view.kind === 'changed' && (
        <button
          type="button"
          onClick={onReview}
          className="mt-[13px] -mb-3 flex min-h-12 w-full cursor-pointer items-center justify-between border-t border-border text-sm leading-[1.3] font-[560] outline-none hover:text-brand focus-visible:rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
          data-testid="network-sync-review"
          data-return="review"
        >
          {t('reviewConnection')}
          <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
        </button>
      )}
    </div>
  );
}
