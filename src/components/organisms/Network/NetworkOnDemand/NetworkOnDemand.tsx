import type { RecordCounts, VisitKindStats } from '@/libs/indexer/social';
import { formatBytes, formatCount, plural, recordsOf } from '../network.format';
import { NetworkRow } from '../NetworkRow/NetworkRow';

const KIND_LABELS: Record<string, string> = {
  user: 'People opened',
  post: 'Posts opened alone',
  profile: 'Profiles for names',
  file: 'File records',
};

/** What was loaded because someone opened it, against the limit past which the oldest goes. */
export function NetworkOnDemand({ kinds, records }: { kinds: readonly VisitKindStats[]; records: RecordCounts }) {
  return (
    <div className="flex w-full flex-col gap-6" data-testid="network-on-demand">
      <dl className="flex w-full flex-col gap-4">
        {kinds.map(({ kind, held, limit }) => (
          <NetworkRow
            key={kind}
            label={KIND_LABELS[kind] ?? kind}
            value={formatCount(held)}
            detail={`of ${formatCount(limit)}`}
            amount={held}
            max={limit}
          />
        ))}
      </dl>
      <p className="border-t border-border pt-4 text-xs font-medium text-muted-foreground">
        {`${plural(recordsOf(records), 'record', 'records')} held for them, about ${formatBytes(records.estimatedBytes)}. Each goes a day after it was last opened.`}
      </p>
    </div>
  );
}
