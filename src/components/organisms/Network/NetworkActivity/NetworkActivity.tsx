'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import { currentRate, itemsOf, recentRate } from '../network.activity';
import { stageOf } from '../network.state';
import type { SyncView } from '../network.sync';
import { NetworkActivityDetails } from '../NetworkActivityDetails/NetworkActivityDetails';
import { NetworkBlock } from '../NetworkBlock/NetworkBlock';
import { NetworkCta } from '../NetworkCta/NetworkCta';
import { NetworkGraph } from '../NetworkGraph/NetworkGraph';
import { NetworkMore } from '../NetworkMore/NetworkMore';
import type { SectionData } from '../NetworkSections/NetworkSections';
import { useCheckNow, useRetryNow, useSyncDetail, useSyncTitle } from '../NetworkSyncStatus/NetworkSyncStatus';
import { useActivity } from '../useActivity';
import type { PageIndex } from '../useNetworkIndex';

/** Seconds of activity the tags graph spans. */
const GRAPH_SECONDS = 60;

function TagsBlock({ view, page }: { view: SyncView; page: PageIndex }) {
  const t = useTranslations('NetworkSync');
  const locale = useLocale();
  const activity = useActivity(GRAPH_SECONDS);
  const samples = activity?.samples ?? [];
  const { done, total } = page.status?.progress.files ?? { done: 0, total: 0 };
  const count = new Intl.NumberFormat(locale);
  const rate = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(recentRate(samples, itemsOf));
  return (
    <NetworkBlock title={t('activityTags', { percent: view.percent ?? 0 })} data-testid="network-activity-tags">
      <NetworkGraph
        values={samples.map(itemsOf)}
        working
        variant="spark"
        stepKey={currentRate(samples)?.at ?? 0}
        className="my-1 h-16 w-full"
        label={t('activityChart')}
      />
      <span className="tabular-nums" data-testid="network-activity-files">
        {t('activityFiles', { done: count.format(done), total, rate })}
      </span>
    </NetworkBlock>
  );
}

/**
 * What the sync does now: the state as the status says it, then how far it got, or what to do about it; below, the
 * whole of it with Sync now and Pause.
 */
export function NetworkActivity({ data }: { data: SectionData }) {
  const { view, page } = data;
  const t = useTranslations('NetworkSync');
  const locale = useLocale();
  const online = useNetworkStatus();
  const title = useSyncTitle(view);
  const detail = useSyncDetail(view, page);
  const [checking, check] = useCheckNow(page.status);
  const [retrying, retry] = useRetryNow(page);
  const stage = page.status === null ? null : stageOf(page.status);
  // The account's own step reads one person: the count means something from the people followed on.
  const hop = stage?.kind === 'step' ? (stage.step ?? 1) - 1 : 0;
  return (
    <div className="flex w-full flex-col" data-testid="network-activity" data-sync-state={view.kind}>
      <NetworkBlock title={title}>{detail}</NetworkBlock>
      {view.kind === 'syncing' && stage !== null && hop > 0 && (
        <NetworkBlock title={t('activityReadingTitle')} data-testid="network-activity-people">
          {t(hop === 1 ? 'activityPeople' : 'activityPeopleFar', {
            done: new Intl.NumberFormat(locale).format(stage.done),
            total: stage.total,
          })}
        </NetworkBlock>
      )}
      {view.kind === 'feedReady' && <TagsBlock view={view} page={page} />}
      {view.kind === 'stale' && (
        <NetworkCta
          primary
          busy={checking}
          disabled={!online}
          onClick={check}
          className="mt-3 w-full"
          data-testid="network-activity-check"
        >
          {checking ? t('checking') : t('checkNow')}
        </NetworkCta>
      )}
      {view.kind === 'delayed' && (
        <NetworkCta
          primary
          busy={retrying}
          disabled={!online}
          onClick={retry}
          className="mt-3 w-full"
          data-testid="network-activity-retry"
        >
          {retrying ? t('checking') : t('retryNow')}
        </NetworkCta>
      )}
      <NetworkMore title={t('moreDetails')} data-testid="network-activity-more">
        <NetworkActivityDetails page={page} nowMs={data.nowMs} onNavigate={data.onNavigate} />
      </NetworkMore>
    </div>
  );
}
