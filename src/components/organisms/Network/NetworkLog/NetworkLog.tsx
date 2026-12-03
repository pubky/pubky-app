'use client';

import { useState } from 'react';
import { ClipboardCopy } from 'lucide-react';
import { Button } from '@/atoms/Button/Button';
import { IndexerController } from '@/controllers/indexer/indexer';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard/useCopyToClipboard';
import type { LogEntry } from '@/libs/indexer';
import { cn } from '@/libs/utils/utils';
import { formatClock, formatCount, shortKey } from '../network.format';
import { LOG_GROUPS, type LogGroup, logLine } from '../network.log';

const PAGE = 25;

function LogRow({ entry }: { entry: LogEntry }) {
  const line = logLine(entry);
  return (
    <li
      className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 py-2"
      data-testid="network-log-entry"
      data-kind={entry.kind}
    >
      <time
        dateTime={new Date(entry.at).toISOString()}
        className="font-mono text-xs text-muted-foreground tabular-nums"
      >
        {formatClock(entry.at)}
      </time>
      <span className="min-w-0 text-sm font-medium break-words text-secondary-foreground">
        {line.failed === true && (
          <span
            aria-hidden="true"
            className="mr-2 inline-block size-1.5 rounded-full bg-muted-foreground align-middle"
          />
        )}
        {line.homeserver !== undefined && (
          <code className="mr-1.5 font-mono text-xs text-foreground" title={line.homeserver}>
            {shortKey(line.homeserver)}
          </code>
        )}
        {line.text}
      </span>
    </li>
  );
}

/**
 * This tab's index events, newest first, filterable by what they are about and paged, with the diagnostics a bug
 * report needs one click away.
 */
export function NetworkLog({ entries }: { entries: readonly LogEntry[] }) {
  const [group, setGroup] = useState<LogGroup | null>(null);
  const [shown, setShown] = useState(PAGE);
  const { copyToClipboard } = useCopyToClipboard({ successTitle: 'Diagnostics copied' });
  const filtered = [...entries].reverse().filter((entry) => group === null || logLine(entry).group === group);
  const visible = filtered.slice(0, shown);

  const copyDiagnostics = async () => {
    const diagnostics = await IndexerController.getLocalIndexDiagnostics();
    if (diagnostics !== null) await copyToClipboard(JSON.stringify(diagnostics, null, 2));
  };

  const filters: ReadonlyArray<{ group: LogGroup | null; label: string }> = [
    { group: null, label: 'All' },
    ...LOG_GROUPS,
  ];
  return (
    <div className="flex w-full flex-col gap-4" data-testid="network-log">
      <div className="flex w-full flex-wrap gap-1" role="group" aria-label={'Show events about'}>
        {filters.map((filter) => (
          <Button
            key={filter.label}
            size="sm"
            variant={group === filter.group ? 'secondary' : 'ghost'}
            aria-pressed={group === filter.group}
            onClick={() => {
              setGroup(filter.group);
              setShown(PAGE);
            }}
            className={cn('h-8 px-3 text-xs', group !== filter.group && 'text-muted-foreground')}
          >
            {filter.label}
          </Button>
        ))}
      </div>
      {visible.length === 0 ? (
        <p className="text-sm font-medium text-muted-foreground">{'Nothing logged yet.'}</p>
      ) : (
        <ol className="flex w-full flex-col divide-y divide-border">
          {visible.map((entry) => (
            <LogRow key={entry.seq} entry={entry} />
          ))}
        </ol>
      )}
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {`${formatCount(visible.length)} of ${formatCount(filtered.length)}, this tab only`}
        </span>
        <div className="flex gap-2">
          {filtered.length > visible.length && (
            <Button size="sm" variant="ghost" onClick={() => setShown(shown + PAGE)}>
              {'Show more'}
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => void copyDiagnostics()} id="network-copy-diagnostics">
            <ClipboardCopy />
            {'Copy diagnostics'}
          </Button>
        </div>
      </div>
    </div>
  );
}
