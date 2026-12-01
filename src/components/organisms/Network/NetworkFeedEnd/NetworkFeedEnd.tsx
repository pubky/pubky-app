'use client';

import { useState } from 'react';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import type { FeedEndKind } from '@/hooks/useLocalIndexFacts/useLocalIndexFacts';
import { useLocalIndexStatus } from '@/hooks/useLocalIndexStatus/useLocalIndexStatus';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { networkSentence, stateOf } from '../network.state';

interface NetworkFeedEndProps {
  kind: FeedEndKind;
  /** `network` under a feed over the network, `person` under one person's posts. */
  scope: 'network' | 'person';
  /** Reads below the last post again; the button waits for it. */
  onLoadOlder: () => Promise<void>;
}

// What the arriving line says under it, as a string so the status's other changes re-render nothing. Reading is the
// only state of a first read the ring tells apart, and the device is online while the feed asks.
const progressLine = (status: IndexerStatus | null): string =>
  status === null ? '' : networkSentence(stateOf(status, true), status, 0);

function Arriving() {
  const line = useLocalIndexStatus(progressLine);
  return (
    <div
      className="flex flex-col items-center gap-1 py-8 text-center max-lg:pb-[45dvh]"
      data-testid="network-feed-end"
      data-cy="timeline-end-message"
      data-kind="arriving"
    >
      <p className="flex items-center gap-2 text-base leading-6 font-medium text-muted-foreground">
        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-brand motion-safe:animate-pulse" />
        {'More posts arrive as your network is read'}
      </p>
      {line !== '' && <p className="text-xs leading-4 font-medium text-muted-foreground/80">{line}</p>}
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
  if (kind === 'everything') {
    return (
      <div
        className="flex items-center justify-center py-8 text-center max-lg:pb-[45dvh]"
        data-testid="network-feed-end"
        data-cy="timeline-end-message"
        data-kind="everything"
      >
        <p className="text-base leading-6 font-medium text-muted-foreground">
          {scope === 'network' ? 'That is everything from your network' : 'That is everything they posted'}
        </p>
      </div>
    );
  }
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
