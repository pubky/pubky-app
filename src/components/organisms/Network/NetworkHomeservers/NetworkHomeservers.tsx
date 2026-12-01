'use client';

import { useState } from 'react';
import { Copy } from 'lucide-react';
import { Button } from '@/atoms/Button/Button';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard/useCopyToClipboard';
import type { HomeserverFacts } from '@/libs/indexer';
import type { HomeserverStats } from '@/libs/indexer/social';
import { cn } from '@/libs/utils/utils';
import type { RelayState } from '@/services/indexer/indexer.types';
import { formatCount, formatDuration, formatRelative, plural, shortKey } from '../network.format';

const PAGE = 10;
/** A 429 this recent still paces the homeserver's requests. */
const PACED_MS = 60 * 1000;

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
    lastRefusedAt = null,
  }: Partial<HomeserverFacts> = facts ?? {};
  const details = [
    plural(homeserver.people, 'person', 'people'),
    plural(homeserver.records, 'record', 'records'),
    lastReadAt === null ? null : `read ${formatRelative(lastReadAt, nowMs)}`,
    medianMs === null ? null : `median ${formatDuration(medianMs)}`,
    homeserver.newestEventMs === null ? null : `newest event ${formatRelative(homeserver.newestEventMs, nowMs)}`,
    lastRefusedAt !== null && nowMs - lastRefusedAt < PACED_MS
      ? `asked to slow down ${formatRelative(lastRefusedAt, nowMs)}`
      : null,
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

/** A PKARR relay lookups ask: whether it takes them, or asked this tab to slow down. */
function RelayRow({ relay }: { relay: RelayState }) {
  const host = relay.relay.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3" data-testid="network-relay">
      <span className="truncate text-sm font-medium text-foreground" title={relay.relay}>
        {`Lookup relay ${host}`}
      </span>
      <span className="text-xs font-medium text-secondary-foreground">
        {relay.refusing ? 'Asked to slow down' : 'Answering'}
      </span>
      {relay.refusing && (
        <span className="col-span-2 text-xs font-medium text-muted-foreground">
          {'Asked one lookup at a time until it stops refusing; the other relays answer meanwhile'}
        </span>
      )}
    </li>
  );
}

/**
 * Each homeserver read, by people served: its key, whether it answers, how fast, what is stored of it. The lookup
 * relays come first, as every user is found through them.
 */
export function NetworkHomeservers({
  homeservers,
  facts,
  relays,
  nowMs,
}: {
  homeservers: readonly HomeserverStats[];
  /** What this tab's crawls learned of each, by key. */
  facts: ReadonlyMap<string, HomeserverFacts>;
  relays: readonly RelayState[];
  nowMs: number;
}) {
  const [shown, setShown] = useState(PAGE);
  const visible = homeservers.slice(0, shown);
  return (
    <div className="flex w-full flex-col gap-2" data-testid="network-homeservers">
      <ul className="flex w-full flex-col divide-y divide-border">
        {relays.map((relay) => (
          <RelayRow key={relay.relay} relay={relay} />
        ))}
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
