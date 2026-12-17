'use client';

import { useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Popover, PopoverArrow, PopoverContent, PopoverTrigger } from '@/atoms/Popover/Popover';
import { getBreakpoint } from '@/config/theme';
import { useLocalIndexStatus } from '@/hooks/useLocalIndexStatus/useLocalIndexStatus';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import { useReadReason, useReadsLocalIndex } from '@/hooks/useReadSources/useReadSources';
import { selectDisplayUserPubky } from '@/stores/auth/auth.selectors';
import { useAuthStore } from '@/stores/auth/auth.store';
import { syncOf, type SyncView } from '../network.sync';
import { useLocalReadReasonLine } from '../NetworkReadSource/NetworkReadSource';
import { escapeNav, MAIN, NetworkSyncDetails, type SyncNav } from '../NetworkSyncDetails/NetworkSyncDetails';
import { NetworkSyncRing } from '../NetworkSyncRing/NetworkSyncRing';
import { useSyncTitle } from '../NetworkSyncStatus/NetworkSyncStatus';
import { useNow } from '../useNow';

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

/** Before the first status arrives the title has nothing to say: the indicator is not shown yet. */
const NO_VIEW: SyncView = { kind: 'syncing', state: 'starting', percent: null, asOf: null };

interface NetworkSyncProps {
  /** `header`: beside the desktop navigation; `mobile`: in the phone header's row, before the right button. */
  placement: 'header' | 'mobile';
}

function SyncOn({ phone }: { phone: boolean }) {
  const t = useTranslations('NetworkSync');
  // The account's index runs while its session is restored, which can take seconds on a slow phone: what it opens
  // shows from its start, and nothing shows for an index that is not the account's
  const account = useAuthStore(selectDisplayUserPubky);
  const online = useNetworkStatus();
  const asOf = useLocalIndexStatus((status) => status?.asOf ?? null);
  const nowMs = useNow(asOf);
  const key = useLocalIndexStatus((status) =>
    account !== null && status !== null && status.seed === account
      ? JSON.stringify(syncOf(status, online, nowMs))
      : null,
  );
  const reason = useReadReason();
  const reasonLine = useLocalReadReasonLine();
  const [open, setOpen] = useState(false);
  const [nav, setNav] = useState<SyncNav>(MAIN);
  const view: SyncView | null = key === null ? null : (JSON.parse(key) as SyncView);
  const title = useSyncTitle(view ?? NO_VIEW);

  // The desktop header keeps the indicator's room before the status arrives, so nothing beside it moves.
  if (view === null) return phone ? null : <span aria-hidden="true" className="block size-11 shrink-0" />;

  const change = (next: boolean) => {
    setOpen(next);
    if (!next) setNav(MAIN);
  };
  const label =
    reasonLine === null
      ? t(open ? 'closeLabel' : 'openLabel', { title })
      : t(open ? 'closeLabelReason' : 'openLabelReason', { title, reason: reasonLine });
  const progress = view.kind === 'syncing' || view.kind === 'feedReady';
  return (
    <span className="relative flex size-11 shrink-0">
      <Popover open={open} onOpenChange={change}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={label}
            className="grid size-11 cursor-pointer place-items-center rounded-full outline-none hover:bg-glass focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-brand active:opacity-[.79]"
            data-testid="network-sync"
            data-sync-state={view.kind}
            data-network-state={view.state}
            data-read-reason={reason}
            data-placement={phone ? 'mobile' : 'header'}
          >
            <NetworkSyncRing kind={view.kind} percent={view.percent} />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          sideOffset={10}
          collisionPadding={15}
          role="region"
          aria-label={nav.page === 'review' ? t('reviewConnection') : t('region')}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            const next = escapeNav(nav);
            if (next === null) return;
            event.preventDefault();
            setNav(next);
          }}
          className="mx-0 max-h-[calc(100dvh-7rem)] w-[min(360px,calc(100vw-30px))] overflow-y-auto rounded-[14px] border-[#39393f] bg-[#101015] px-3 pt-[13px] pb-0 text-[#fafafa] shadow-[0_8px_26px_#0007]"
          data-testid="network-sync-details"
        >
          <PopoverArrow asChild width={13} height={7}>
            <svg viewBox="0 0 13 7" aria-hidden="true">
              <path d="M0 0 L6.5 6.5 L13 0" fill="#101015" stroke="#39393f" />
            </svg>
          </PopoverArrow>
          <NetworkSyncDetails nav={nav} onNav={setNav} onClose={() => change(false)} />
        </PopoverContent>
      </Popover>
      {/* A button's content is hidden from assistive technology: the ring's progress is told beside it. */}
      {progress && (
        <span
          role="progressbar"
          aria-label={view.kind === 'feedReady' ? t('feedReadyProgress') : t('syncingProgress')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={view.percent ?? undefined}
          className="sr-only"
          data-testid="network-sync-progress"
        />
      )}
      {/* The page under the header dims while the details are open on a phone; the header stays above it. */}
      {phone && open && (
        <span
          aria-hidden="true"
          className="fixed inset-0 -z-10 bg-[linear-gradient(#07060b8c,#07060bc9)]"
          data-testid="network-sync-shade"
        />
      )}
    </span>
  );
}

/**
 * The local index's sync indicator, on every page while it is a read source: a ring whose arc and colour say the
 * state, opening the sync details. Nothing while Nexus reads. Each viewport mounts one placement, the header's or the
 * phone's, so one indicator follows the status.
 */
export function NetworkSync({ placement }: NetworkSyncProps) {
  const phone = usePhoneViewport();
  const readsLocal = useReadsLocalIndex();
  if (!readsLocal || phone !== (placement === 'mobile')) return null;
  return <SyncOn phone={phone} />;
}
