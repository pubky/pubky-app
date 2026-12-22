'use client';

import { useState } from 'react';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import type { FeedEndKind } from '@/hooks/useLocalIndexFacts/useLocalIndexFacts';
import { useLocalIndexStatus } from '@/hooks/useLocalIndexStatus/useLocalIndexStatus';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { arrivingLine, feedEndLine, stateOf } from '../network.state';
import { syncOf, type SyncView } from '../network.sync';
import { NetworkSyncRing } from '../NetworkSyncRing/NetworkSyncRing';
import { useSyncTitle } from '../NetworkSyncStatus/NetworkSyncStatus';
import { useNow } from '../useNow';

interface NetworkFeedEndProps {
  kind: FeedEndKind;
  /** `network` under a feed over the network, `person` under one person's posts. */
  scope: 'network' | 'person';
  /** Reads below the last post again; the button waits for it. */
  onLoadOlder: () => Promise<void>;
}

/** The sync state, as a string so the status's other changes re-render nothing. */
const arrivingKey = (status: IndexerStatus | null, online: boolean, nowMs: number): string =>
  status === null ? '' : JSON.stringify(syncOf(status, online, nowMs));

/** The state as the sync indicator shows it: its ring and its title. */
function ArrivingState({ view }: { view: SyncView }) {
  const title = useSyncTitle(view);
  return (
    <p
      className="flex items-center gap-1.5 text-xs leading-4 font-medium text-muted-foreground/80"
      data-testid="network-feed-end-sentence"
    >
      <NetworkSyncRing kind={view.kind} percent={view.percent} className="size-3" />
      {title}
    </p>
  );
}

/** Every post of the feed's authors is loaded: what that is true of, in the state the index is in. */
function Everything({ scope }: { scope: NetworkFeedEndProps['scope'] }) {
  const online = useNetworkStatus();
  const state = useLocalIndexStatus((status) => (status === null ? 'upToDate' : stateOf(status, online)));
  return (
    <div
      className="flex items-center justify-center py-8 text-center max-lg:pb-[45dvh]"
      data-testid="network-feed-end"
      data-cy="timeline-end-message"
      data-kind="everything"
      data-network-state={state}
    >
      <p className="text-base leading-6 font-medium text-muted-foreground">{feedEndLine(state, scope)}</p>
    </div>
  );
}

function Arriving() {
  const online = useNetworkStatus();
  const nowMs = useNow(useLocalIndexStatus((status) => status?.asOf ?? null));
  const key = useLocalIndexStatus((status) => arrivingKey(status, online, nowMs));
  const view = key === '' ? null : (JSON.parse(key) as SyncView);
  return (
    <div
      className="flex flex-col items-center gap-1 py-8 text-center max-lg:pb-[45dvh]"
      data-testid="network-feed-end"
      data-cy="timeline-end-message"
      data-kind="arriving"
      data-network-state={view?.state}
    >
      <p className="text-base leading-6 font-medium text-muted-foreground">{arrivingLine(view?.state ?? 'reading')}</p>
      {view !== null && <ArrivingState view={view} />}
    </div>
  );
}

/**
 * The line at the end of a feed the local index answers, in place of the plain end message. On a phone it keeps room
 * below it, so even a short feed scrolls it clear of the floating create button and the footer.
 */
export function NetworkFeedEnd({ kind, scope, onLoadOlder }: NetworkFeedEndProps) {
  const [loading, setLoading] = useState(false);
  if (kind === 'arriving') return <Arriving />;
  if (kind === 'everything') return <Everything scope={scope} />;
  const loadOlder = () => {
    setLoading(true);
    void onLoadOlder().finally(() => setLoading(false));
  };
  return (
    <div
      className="flex flex-col items-center gap-3 py-8 text-center max-lg:pb-[45dvh]"
      data-testid="network-feed-end"
      data-cy="timeline-end-message"
      data-kind="older"
    >
      <p className="text-base leading-6 font-medium text-muted-foreground">{'Older posts are not loaded yet'}</p>
      <Button
        variant={ButtonVariant.SECONDARY}
        size="sm"
        type="button"
        disabled={loading}
        onClick={loadOlder}
        data-testid="network-feed-load-older"
      >
        {loading ? 'Loading older posts' : 'Load older'}
      </Button>
    </div>
  );
}
