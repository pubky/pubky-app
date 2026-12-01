'use client';

import { useState } from 'react';
import { Copy } from 'lucide-react';
import { Button } from '@/atoms/Button/Button';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard/useCopyToClipboard';
import type { HomeserverFacts } from '@/libs/indexer';
import type { HomeserverStats } from '@/libs/indexer/social';
import { cn } from '@/libs/utils/utils';
import { formatCount, formatDuration, formatRelative, plural, shortKey } from '../network.format';

const PAGE = 10;

const STATE_WORDS: Record<HomeserverStats['state'], string> = {
  ok: 'Answering',
  failing: 'Not answering',
  backingOff: 'Not answering',
};

function HomeserverRow({
  homeserver,
  facts,
  nowMs,
}: {
  homeserver: HomeserverStats;
  facts: HomeserverFacts | undefined;
  nowMs: number;
}) {
  const { copyToClipboard } = useCopyToClipboard({ successTitle: 'Homeserver key copied' });
  const answering = homeserver.state === 'ok';
  const retry =
    homeserver.state === 'backingOff' && homeserver.retryAtMs !== null
      ? `, next try ${formatRelative(homeserver.retryAtMs, nowMs)}`
      : '';
  const {
    lastReadAt = null,
    medianMs = null,
    lastError = null,
    lastErrorAt = null,
  }: Partial<HomeserverFacts> = facts ?? {};
  const details = [
    plural(homeserver.people, 'person', 'people'),
    plural(homeserver.records, 'record', 'records'),
    lastReadAt === null ? null : `read ${formatRelative(lastReadAt, nowMs)}`,
    medianMs === null ? null : `median ${formatDuration(medianMs)}`,
    homeserver.newestEventMs === null ? null : `newest event ${formatRelative(homeserver.newestEventMs, nowMs)}`,
  ].filter((detail): detail is string => detail !== null);
  // An error an answer came after is history; one still standing is what a developer looks for.
  const error = lastError !== null && (lastReadAt === null || (lastErrorAt ?? 0) > lastReadAt) ? lastError : null;
  return (
    <li
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3"
      data-testid="network-homeserver"
    >
      <div className="flex min-w-0 items-center gap-1">
        <code className="truncate font-mono text-sm text-foreground" title={homeserver.homeserver}>
          {shortKey(homeserver.homeserver)}
        </code>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 shrink-0 text-muted-foreground"
          aria-label={'Copy homeserver key'}
          onClick={() => void copyToClipboard(homeserver.homeserver)}
        >
          <Copy className="size-3.5" />
        </Button>
      </div>
      <span className="inline-flex items-center gap-2 text-xs font-medium text-secondary-foreground">
        <span
          aria-hidden="true"
          className={cn(
            'size-2 rounded-full',
            answering ? 'bg-foreground/60' : 'border border-muted-foreground bg-transparent',
          )}
        />
        {STATE_WORDS[homeserver.state]}
      </span>
      <span className="col-span-2 text-xs leading-5 font-medium text-muted-foreground tabular-nums">
        {details.join(' · ')}
        {retry}
      </span>
      {error !== null && (
        <span
          className="col-span-2 truncate text-xs font-medium text-secondary-foreground"
          title={error}
          data-testid="network-homeserver-error"
        >
          {error}
        </span>
      )}
    </li>
  );
}

/** Each homeserver read, by people served: its key, whether it answers, how fast, what is stored of it. */
export function NetworkHomeservers({
  homeservers,
  facts,
  nowMs,
}: {
  homeservers: readonly HomeserverStats[];
  /** What this tab's crawls learned of each, by key. */
  facts: ReadonlyMap<string, HomeserverFacts>;
  nowMs: number;
}) {
  const [shown, setShown] = useState(PAGE);
  const visible = homeservers.slice(0, shown);
  return (
    <div className="flex w-full flex-col gap-2" data-testid="network-homeservers">
      <ul className="flex w-full flex-col divide-y divide-border">
        {visible.map((homeserver) => (
          <HomeserverRow
            key={homeserver.homeserver}
            homeserver={homeserver}
            facts={facts.get(homeserver.homeserver)}
            nowMs={nowMs}
          />
        ))}
      </ul>
      {homeservers.length > visible.length && (
        <div className="flex w-full items-center justify-between gap-4">
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {`Showing ${formatCount(visible.length)} of ${formatCount(homeservers.length)}`}
          </span>
          <Button size="sm" variant="secondary" onClick={() => setShown(shown + PAGE)}>
            {'Show more'}
          </Button>
        </div>
      )}
    </div>
  );
}
