import type { RecordCounts } from '@synonymdev/pubky-indexer/social';
import { formatBytes, formatCount, plural, recordsOf } from '../network.format';
import { NetworkRow, NetworkRows } from '../NetworkRow/NetworkRow';

/** Records by kind as a quiet bar list, then what is kept besides them. */
export function NetworkStored({ totals, leftover }: { totals: RecordCounts; leftover: RecordCounts }) {
  const rows: Array<[label: string, amount: number]> = [
    ['Posts', totals.posts],
    ['Replies', totals.replies],
    ['Reposts', totals.reposts],
    ['Tags on posts', totals.postTags],
    ['Tags on people', totals.userTags],
    ['Other tags', totals.otherTags],
    ['Follows', totals.follows],
    ['Profiles', totals.profiles],
    ['File records', totals.files],
  ];
  const max = Math.max(...rows.map(([, amount]) => amount));
  const notes = [
    `About ${formatBytes(totals.estimatedBytes)} of records, estimated from the size of each one stored.`,
    totals.waiting > 0
      ? totals.waiting === 1
        ? '1 record waits for its file.'
        : `${formatCount(totals.waiting)} records wait for their files.`
      : null,
    totals.older > 0 ? `${plural(totals.older, 'older post', 'older posts')} load when you scroll to them.` : null,
    totals.tombstones > 0
      ? `${plural(totals.tombstones, 'deletion', 'deletions')} kept, so deleted posts stay deleted.`
      : null,
    recordsOf(leftover) > 0
      ? `${plural(recordsOf(leftover), 'record', 'records')} nothing shows any more, dropped at the next cleanup.`
      : null,
  ].filter((note): note is string => note !== null);
  return (
    <div className="flex w-full flex-col gap-6" data-testid="network-stored">
      <NetworkRows>
        {rows
          .filter(([label, amount]) => amount > 0 || label !== 'Other tags')
          .map(([label, amount]) => (
            <NetworkRow key={label} label={label} value={formatCount(amount)} amount={amount} max={max} />
          ))}
      </NetworkRows>
      <ul className="flex w-full flex-col gap-1.5 border-t border-border pt-4">
        {notes.map((note) => (
          <li key={note} className="text-xs font-medium text-muted-foreground">
            {note}
          </li>
        ))}
      </ul>
    </div>
  );
}
