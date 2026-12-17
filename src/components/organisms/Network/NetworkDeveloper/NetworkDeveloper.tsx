'use client';

import { useState } from 'react';
import { Copy } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { IndexerController } from '@/controllers/indexer/indexer';
import { Env } from '@/libs/env/env';
import { INDEX_FILE_VERSION, STORE_GENERATION, TAB_PROTOCOL } from '@/libs/indexer';
import { copyToClipboard } from '@/libs/utils/utils';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { NetworkBlock } from '../NetworkBlock/NetworkBlock';
import { NetworkCta } from '../NetworkCta/NetworkCta';

type Row = [label: string, value: string];

/** This tab's raw counters and what this build reads and writes: what a bug report starts from. */
function useCounters(status: IndexerStatus): Row[] {
  const t = useTranslations('NetworkSync');
  const locale = useLocale();
  const count = (value: number) => new Intl.NumberFormat(locale).format(value);
  const { stats, savedIndex } = status;
  return [
    // A commit hash fits a phone at 12 characters; the diagnostics carry it whole.
    [t('counterBuild'), Env.NEXT_PUBLIC_APP_VERSION.replace(/^([0-9a-f]{12})[0-9a-f]{28}$/, '$1')],
    [t('counterStoreGeneration'), String(STORE_GENERATION)],
    [t('counterTabProtocol'), String(TAB_PROTOCOL)],
    [t('counterSavedFormat'), String(INDEX_FILE_VERSION)],
    [t('counterState'), t('counterStateValue', { state: status.state })],
    [t('counterFirstSync'), status.firstSyncPending ? t('counterRunning') : t('counterDone')],
    [t('counterTagsAndCounts'), status.bodiesPending ? t('counterLoading') : t('counterDone')],
    [t('counterReader'), t('counterReaderValue', { reader: status.reader })],
    ...stats.usersPerHop.map((users, hop): Row => [t('counterUsersAtHop', { hop }), count(users)]),
    [t('counterHomeserversFound'), count(stats.homeserversSeen)],
    [t('counterHomeserversFailed'), count(stats.homeserversFailed)],
    [t('counterUnresolved'), count(status.unresolvedUsers.length)],
    [t('counterLookups'), count(stats.lookups)],
    [t('counterStreamRequests'), count(stats.streamRequests)],
    [t('counterFileFetches'), count(stats.bodyRequests)],
    [t('counterEvents'), count(stats.events)],
    [t('counterPacketLookups'), status.packetsUnverifiable ? t('counterUnsupported') : t('counterSupported')],
    ...(savedIndex === undefined
      ? []
      : ([
          [t('counterSavedApplied'), count(savedIndex.appliedFiles)],
          [t('counterSavedPending'), count(savedIndex.pendingFiles)],
          [t('counterSavedRefused'), count(savedIndex.refusedFiles)],
        ] satisfies Row[])),
    ...(status.lastError === null ? [] : [[t('counterLastError'), status.lastError.message] satisfies Row]),
  ];
}

/** The diagnostics a bug report needs: the counters on screen, and everything else one copy away. */
export function NetworkDeveloper({ status }: { status: IndexerStatus }) {
  const t = useTranslations('NetworkSync');
  const rows = useCounters(status);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const diagnostics = await IndexerController.getLocalIndexDiagnostics();
    if (diagnostics === null) return;
    await copyToClipboard({ text: JSON.stringify(diagnostics, null, 2) });
    setCopied(true);
  };
  return (
    <div className="flex w-full flex-col" data-testid="network-developer">
      <NetworkBlock title={t('diagnosticsTitle')}>
        <p>{t('diagnosticsBody')}</p>
        <dl
          className="mt-3 grid w-full grid-cols-[minmax(6rem,auto)_minmax(0,1fr)] gap-x-4 gap-y-2"
          data-testid="local-index-stats"
        >
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-[13px]">{label}</dt>
              <dd className="text-right text-[13px] font-semibold break-words text-[#fafafa] tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </NetworkBlock>
      <NetworkCta
        onClick={() => void copy().catch(() => setCopied(false))}
        className="mt-3 w-full"
        id="network-copy-diagnostics"
        data-testid="network-copy-diagnostics"
      >
        <Copy aria-hidden="true" />
        {copied ? t('copied') : t('copyDiagnostics')}
      </NetworkCta>
    </div>
  );
}
