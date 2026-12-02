'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/atoms/Collapsible/Collapsible';
import { Env } from '@/libs/env/env';
import { INDEX_FILE_VERSION, STORE_GENERATION, TAB_PROTOCOL } from '@/libs/indexer';
import { cn } from '@/libs/utils/utils';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { formatCount } from '../network.format';
import { type NetworkDetail, NetworkDetails } from '../NetworkDetails/NetworkDetails';

const STATE_WORDS: Record<IndexerStatus['state'], string> = {
  idle: 'Idle',
  syncing: 'Syncing',
  stopped: 'Stopped',
  error: 'Error',
};

function rowsOf(status: IndexerStatus): NetworkDetail[] {
  const { stats, savedIndex } = status;
  return [
    // A commit hash fits a phone at 12 characters; the diagnostics carry it whole.
    ['Build', Env.NEXT_PUBLIC_APP_VERSION.replace(/^([0-9a-f]{12})[0-9a-f]{28}$/, '$1')],
    ['Store generation', String(STORE_GENERATION)],
    ['Tab protocol', String(TAB_PROTOCOL)],
    ['Saved format version', String(INDEX_FILE_VERSION)],
    ['State', STATE_WORDS[status.state]],
    ['First sync', status.firstSyncPending ? 'Running' : 'Done'],
    ['Tags and counts', status.bodiesPending ? 'Loading' : 'Done'],
    ['Who reads', status.reader === 'this' ? 'This tab' : status.reader === 'tab' ? 'Another tab' : 'Nobody right now'],
    ...stats.usersPerHop.map((users, hop): NetworkDetail => [`Users at hop ${hop}`, formatCount(users)]),
    ['Homeservers found', formatCount(stats.homeserversSeen)],
    ['Homeservers failed', formatCount(stats.homeserversFailed)],
    ['Users not resolved', formatCount(status.unresolvedUsers.length)],
    ['Lookups', formatCount(stats.lookups)],
    ['Stream requests', formatCount(stats.streamRequests)],
    ['File fetches', formatCount(stats.bodyRequests)],
    ['Events', formatCount(stats.events)],
    ['Packet lookups', status.packetsUnverifiable ? 'Not supported by this browser' : 'Supported'],
    ...(savedIndex === undefined
      ? []
      : ([
          ['Saved files applied', formatCount(savedIndex.appliedFiles)],
          ['Saved files pending', formatCount(savedIndex.pendingFiles)],
          ['Saved files refused', formatCount(savedIndex.refusedFiles)],
        ] satisfies NetworkDetail[])),
    ...(status.lastError === null ? [] : [['Last error', status.lastError.message] satisfies NetworkDetail]),
  ];
}

/** Raw counters of this tab's index since its last scope sync started, and what this build reads and writes. */
export function NetworkAdvanced({ status }: { status: IndexerStatus }) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="flex w-full flex-col gap-6">
      <CollapsibleTrigger
        className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] cursor-pointer items-center justify-between gap-4 rounded-md px-2 text-left text-sm font-medium text-secondary-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        data-testid="network-advanced-toggle"
      >
        {open ? 'Hide counters and build' : 'Show counters and build'}
        <ChevronDown aria-hidden="true" className={cn('size-4 transition-transform', open && 'rotate-180')} />
      </CollapsibleTrigger>
      <CollapsibleContent className="w-full">
        <NetworkDetails rows={rowsOf(status)} data-testid="local-index-stats" />
      </CollapsibleContent>
    </Collapsible>
  );
}
