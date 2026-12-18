'use client';

import { type ReactNode, useEffect, useId, useRef } from 'react';
import { ArrowLeft, ChevronDown, ChevronRight, type LucideIcon, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { FileController } from '@/controllers/file/file';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import { cn } from '@/libs/utils/utils';
import { AvatarWithFallback } from '@/organisms/AvatarWithFallback/AvatarWithFallback';
import { networkPeopleOf } from '../network.controls';
import { retriesSoon, serverId, syncOf } from '../network.sync';
import { NetworkBlock } from '../NetworkBlock/NetworkBlock';
import { NetworkCta } from '../NetworkCta/NetworkCta';
import { reachChecking } from '../NetworkReach/NetworkReach';
import { useSavedCopyOn } from '../NetworkSavedCopy/NetworkSavedCopy';
import { NetworkSectionBody, type SectionData, type SectionId, SECTIONS } from '../NetworkSections/NetworkSections';
import { useStorageFigure } from '../NetworkStorage/NetworkStorage';
import { NetworkSyncStatus, useRetryNow } from '../NetworkSyncStatus/NetworkSyncStatus';
import { useIndexSettings } from '../useIndexSettings';
import { useMissingPeople, usePageIndex } from '../useNetworkIndex';
import { useNetworkStats } from '../useNetworkStats';
import { useNow } from '../useNow';

/** Where the sync details are: the main view, a detail, who could not be read, or the review of a homeserver change. */
export type SyncPage = 'main' | SectionId | 'person' | 'review';

export interface SyncNav {
  page: SyncPage;
  /** The list of details is open under the status. */
  expanded: boolean;
  /** What the main view gives focus back to after a layer above it closed: a row, the toggle, or a state action. */
  from: SyncPage | 'toggle' | null;
}

export const MAIN: SyncNav = { page: 'main', expanded: false, from: null };

/** Escape closes the innermost layer first: a screen, then the list, then the details; `null` closes the details. */
export function escapeNav(nav: SyncNav): SyncNav | null {
  if (nav.page !== 'main') return { page: 'main', expanded: nav.expanded, from: nav.page };
  if (nav.expanded) return { page: 'main', expanded: false, from: 'toggle' };
  return null;
}

function IconAction({
  label,
  icon: Icon,
  onClick,
  testId,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-foreground outline-none hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:opacity-80"
      data-testid={testId}
    >
      <Icon aria-hidden="true" className="size-5" />
    </button>
  );
}

/** A screen of its own inside the details: back, its title, close, then its body. Its title takes focus. */
function SubScreen({
  page,
  title,
  backLabel,
  onBack,
  onClose,
  children,
}: {
  page: SyncPage;
  title: string;
  backLabel: string;
  onBack: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTranslations('NetworkSync');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <div className="flex flex-col px-3.5 pt-2 pb-4" data-testid="network-sync-sub" data-page={page}>
      <div className="-mx-1.5 mb-3 flex min-h-11 items-center justify-between gap-2 border-b border-border pb-1.5">
        <IconAction label={backLabel} icon={ArrowLeft} onClick={onBack} testId="network-sync-back" />
        <h3
          ref={heading}
          tabIndex={-1}
          className="min-w-0 flex-1 text-center text-lg leading-tight font-semibold outline-none"
          data-testid="network-sync-sub-title"
        >
          {title}
        </h3>
        <IconAction label={t('close')} icon={X} onClick={onClose} testId="network-sync-close" />
      </div>
      {children}
    </div>
  );
}

/** Who the last sync could not read: by name and face for one, a list for more, and the way to try them now. */
function PersonScreen({ data }: { data: SectionData }) {
  const t = useTranslations('NetworkSync');
  const { people } = useMissingPeople();
  const online = useNetworkStatus();
  const nowMs = useNow(data.status.asOf);
  const [retrying, retry] = useRetryNow(data.page);
  const shown = (user: string, name: string | null) => name ?? serverId(user);
  const one = people.length === 1 ? people[0] : null;
  return (
    <>
      {one !== null ? (
        <>
          <AvatarWithFallback
            avatarUrl={FileController.getAvatarUrl(one.missing.user)}
            name={shown(one.missing.user, one.name)}
            fallbackSeed={one.missing.user}
            className="mx-auto mb-3 size-11"
          />
          <NetworkBlock
            title={
              one.ties?.followed
                ? t('personFollowTitle', { name: shown(one.missing.user, one.name) })
                : t('personNetworkTitle', { name: shown(one.missing.user, one.name) })
            }
          >
            {t('personBody', { count: 1 })}
          </NetworkBlock>
        </>
      ) : (
        <>
          <ul className="flex flex-col gap-2" data-testid="network-sync-people">
            {people.map(({ missing, name }) => (
              <li key={missing.user} className="flex items-center gap-2.5">
                <AvatarWithFallback
                  avatarUrl={FileController.getAvatarUrl(missing.user)}
                  name={shown(missing.user, name)}
                  fallbackSeed={missing.user}
                  size="md"
                />
                <span className="min-w-0 truncate text-sm font-semibold">{shown(missing.user, name)}</span>
              </li>
            ))}
          </ul>
          <NetworkBlock className="mt-3">{t('personBody', { count: people.length })}</NetworkBlock>
        </>
      )}
      {/* The next check is a minute away only while every person's retry is due by then. */}
      {retriesSoon(
        people.map(({ missing }) => missing),
        nowMs,
      ) && <NetworkBlock title={t('personNextTitle')}>{t('personNextBody')}</NetworkBlock>}
      <NetworkCta
        primary
        busy={retrying}
        disabled={!online}
        onClick={retry}
        className="mt-3 w-full"
        data-testid="network-sync-person-retry"
      >
        {retrying ? t('checking') : t('retryNow')}
      </NetworkCta>
    </>
  );
}

/** The account's homeserver changed: where the saved feed came from, where posts go now, and what to check. */
function ReviewScreen({ data, onBack, onClose }: { data: SectionData; onBack: () => void; onClose: () => void }) {
  const t = useTranslations('NetworkSync');
  const back = useRef<HTMLDivElement>(null);
  useEffect(() => back.current?.querySelector('button')?.focus({ preventScroll: true }), []);
  const moved = data.status.seedMissing;
  const rows: Array<{ title: string; id?: string; body: string }> = [
    ...(moved?.previous === undefined
      ? []
      : [{ title: t('reviewPreviousTitle'), id: serverId(moved.previous), body: t('reviewPreviousBody') }]),
    {
      title: t('reviewCurrentTitle'),
      ...(moved?.homeserver ? { id: serverId(moved.homeserver) } : {}),
      body: t('reviewCurrentBody'),
    },
    { title: t('reviewBeforeTitle'), body: t('reviewBeforeBody') },
  ];
  return (
    <div className="flex flex-col px-3" data-testid="network-sync-review-screen">
      <div ref={back} className="-mx-3 grid grid-cols-[44px_minmax(0,1fr)_44px] items-center py-1">
        <IconAction label={t('backToSync')} icon={ArrowLeft} onClick={onBack} testId="network-sync-back" />
        <h4 className="text-center text-base leading-tight font-semibold text-balance">{t('reviewConnection')}</h4>
        <IconAction label={t('close')} icon={X} onClick={onClose} testId="network-sync-close" />
      </div>
      <dl className="m-0">
        {rows.map(({ title, id, body }) => (
          <div key={title} className="border-t border-border pt-3 pb-3.5">
            <dt className="text-sm leading-tight font-semibold text-foreground">{title}</dt>
            {id !== undefined && (
              <dd
                className="mt-0.5 text-xs leading-4 font-medium tracking-widest whitespace-nowrap text-muted-foreground uppercase"
                data-testid="network-sync-server-id"
              >
                {id}
              </dd>
            )}
            <dd
              className={cn(
                'text-sm leading-snug font-normal text-pretty [overflow-wrap:anywhere] text-secondary-foreground',
                id === undefined ? 'mt-1' : 'mt-2',
              )}
            >
              {body}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The seven details as rows: each one's icon, name and short value, opening its screen. */
function Rows({ data, onOpen }: { data: SectionData; onOpen: (id: SectionId) => void }) {
  const t = useTranslations('NetworkSync');
  const settings = useIndexSettings();
  const storage = useStorageFigure(data.status, data.stats);
  const savedOn = useSavedCopyOn();
  const values: Partial<Record<SectionId, string | null>> = {
    reach: reachChecking(data)
      ? t('checkingValue')
      : t('reachValue', { count: data.stats === null ? 0 : networkPeopleOf(data.stats) }),
    history: settings === null ? null : t('historyValue', { days: settings.windowDays }),
    storage,
    'saved-copy':
      savedOn === null
        ? null
        : settings?.savedCopy && data.status.indexKeyMissing
          ? t('savedCopyDeviceOnly')
          : savedOn
            ? t('savedCopyOn')
            : t('savedCopyOff'),
  };
  return (
    <div className="rounded-xl bg-card px-2.5">
      {SECTIONS.map(({ id, icon: Icon, label }) => {
        const value = values[id] ?? null;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onOpen(id)}
            className="flex min-h-12 w-full cursor-pointer items-center gap-2 text-left text-base text-foreground outline-none not-first:border-t not-first:border-border hover:text-brand focus-visible:rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand active:opacity-80"
            data-testid="network-sync-row"
            data-row={id}
            data-return={id}
          >
            <Icon aria-hidden="true" className="size-4 shrink-0 text-secondary-foreground" />
            <b className="leading-tight font-medium">{t(label)}</b>
            {value !== null && (
              <span
                className="ml-auto text-sm whitespace-nowrap text-secondary-foreground"
                data-testid="network-sync-row-value"
              >
                {value}
              </span>
            )}
            <ChevronRight
              aria-hidden="true"
              className={cn('size-4 shrink-0 text-muted-foreground', value === null && 'ml-auto')}
            />
          </button>
        );
      })}
    </div>
  );
}

interface NetworkSyncDetailsProps {
  nav: SyncNav;
  onNav: (nav: SyncNav) => void;
  onClose: () => void;
}

/**
 * What the sync indicator opens: the state with what to do about it, and under Show details the seven details of the
 * local index, each opening a screen of its own in place, as do who could not be read and a homeserver change.
 */
export function NetworkSyncDetails({ nav, onNav, onClose }: NetworkSyncDetailsProps) {
  const t = useTranslations('NetworkSync');
  const page = usePageIndex();
  const online = useNetworkStatus();
  const nowMs = useNow(page.status?.asOf);
  const shown = nav.expanded || nav.page !== 'main';
  const { stats, deviceBytes, countMs, counting, refresh } = useNetworkStats(page.status !== null && shown);
  const detailsId = useId();
  const main = useRef<HTMLDivElement>(null);

  // Back on the main view, focus returns to what opened the layer that closed.
  useEffect(() => {
    if (nav.page !== 'main' || nav.from === null) return;
    const target = nav.from === 'toggle' ? 'toggle' : nav.from;
    main.current?.querySelector<HTMLElement>(`[data-return="${target}"]`)?.focus({ preventScroll: true });
  }, [nav]);

  if (page.status === null) return null;
  const data: SectionData = {
    status: page.status,
    page,
    stats,
    deviceBytes,
    view: syncOf(page.status, online, nowMs),
    nowMs,
    count: { countMs, counting, refresh },
    onNavigate: onClose,
  };
  const back = () => onNav({ page: 'main', expanded: nav.expanded, from: nav.page });

  if (nav.page === 'review') return <ReviewScreen data={data} onBack={back} onClose={onClose} />;
  if (nav.page === 'person') {
    const others = data.page.missing.filter(({ user }) => user !== data.status.seed);
    const name = others.length === 1 ? (page.names.get(others[0].user) ?? serverId(others[0].user)) : '';
    return (
      <SubScreen
        page="person"
        title={t('personTitle', { count: others.length, name })}
        backLabel={t('backToSync')}
        onBack={back}
        onClose={onClose}
      >
        <PersonScreen data={data} />
      </SubScreen>
    );
  }
  if (nav.page !== 'main') {
    const section = SECTIONS.find(({ id }) => id === nav.page);
    return (
      <SubScreen
        page={nav.page}
        title={t(section?.label ?? 'reach')}
        backLabel={t('backToDetails')}
        onBack={back}
        onClose={onClose}
      >
        <NetworkSectionBody id={nav.page} data={data} />
      </SubScreen>
    );
  }

  return (
    <div ref={main} className="flex flex-col px-3.5 pt-3.5" data-testid="network-sync-main">
      <NetworkSyncStatus
        view={data.view}
        page={page}
        onViewDetails={() => onNav({ ...nav, page: 'person', from: null })}
        onReview={() => onNav({ ...nav, page: 'review', from: null })}
      />
      <button
        type="button"
        aria-expanded={nav.expanded}
        aria-controls={detailsId}
        onClick={() => onNav({ page: 'main', expanded: !nav.expanded, from: null })}
        className="mt-px flex min-h-12.5 w-full cursor-pointer items-center justify-between text-base leading-tight font-semibold outline-none hover:text-brand focus-visible:rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand active:opacity-80"
        data-testid="network-sync-toggle"
        data-return="toggle"
      >
        <span>{nav.expanded ? t('hideDetails') : t('showDetails')}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'size-4.5 text-secondary-foreground transition-transform duration-200 ease-in-out motion-reduce:transition-none',
            nav.expanded && 'rotate-180',
          )}
        />
      </button>
      <div
        id={detailsId}
        role="region"
        aria-label={t('detailsRegion')}
        hidden={!nav.expanded}
        className="pb-3.5"
        data-testid="network-sync-details-list"
      >
        {nav.expanded && <Rows data={data} onOpen={(id) => onNav({ page: id, expanded: true, from: null })} />}
      </div>
    </div>
  );
}
