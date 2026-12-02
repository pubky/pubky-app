'use client';

import { Network } from 'lucide-react';
import { Progress } from '@/atoms/Progress/Progress';
import { useLocalIndexStatus } from '@/hooks/useLocalIndexStatus/useLocalIndexStatus';
import { cn } from '@/libs/utils/utils';
import { CapabilityNote } from '@/molecules/CapabilityNote/CapabilityNote';
import { IllustratedEmptyState } from '@/molecules/IllustratedEmptyState/IllustratedEmptyState';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { type FirstRunStage, firstRunStages, stageCount } from '../network.state';
import { NetworkBar } from '../NetworkBar/NetworkBar';

/** The stages as a string, so the status's other changes re-render nothing. */
const stagesKey = (status: IndexerStatus | null): string =>
  status === null ? '[]' : JSON.stringify(firstRunStages(status));

function StageRow({ stage }: { stage: FirstRunStage }) {
  return (
    <li className="flex flex-col gap-1.5" data-testid="network-first-run-stage" data-active={stage.active}>
      <div className="flex items-baseline justify-between gap-3 text-xs leading-4 font-medium">
        <span className={cn('flex items-center gap-2', stage.active ? 'text-foreground' : 'text-muted-foreground')}>
          <span
            aria-hidden="true"
            className={cn(
              'size-1.5 shrink-0 rounded-full',
              stage.active ? 'bg-brand motion-safe:animate-pulse' : 'bg-muted-foreground/40',
            )}
          />
          {stage.label}
        </span>
        <span className="text-muted-foreground tabular-nums">{stageCount(stage)}</span>
      </div>
      {stage.active ? (
        <Progress
          value={stage.total === 0 ? null : (stage.done / stage.total) * 100}
          aria-label={stage.label}
          className="h-1"
        />
      ) : (
        <NetworkBar value={stage.done} max={stage.total} className="h-1" />
      )}
    </li>
  );
}

/**
 * What an empty feed shows while the index reads the network for the first time: what is happening, in the monitor's
 * words, and how far each stage got, from the crawl's own counts. It goes once the first posts arrive.
 */
export function NetworkFirstRun() {
  const stages = JSON.parse(useLocalIndexStatus(stagesKey)) as FirstRunStage[];
  return (
    <IllustratedEmptyState
      imageSrc="/images/posts-replies-empty-state.webp"
      imageAlt="Feed - Reading your network"
      icon={Network}
      title={'Reading your network'}
      subtitle={'Your feed is built on this device from the people you follow. Posts appear as they arrive.'}
      dataCy="local-index-first-sync"
    >
      {stages.length > 0 && (
        <ol
          className="flex w-72 max-w-full flex-col gap-3 rounded-md border border-border bg-background/80 p-4"
          aria-label={'Progress'}
          data-testid="network-first-run"
        >
          {stages.map((stage) => (
            <StageRow key={stage.label} stage={stage} />
          ))}
        </ol>
      )}
      <CapabilityNote capability="first_read" align="center" className="mt-2" />
    </IllustratedEmptyState>
  );
}
