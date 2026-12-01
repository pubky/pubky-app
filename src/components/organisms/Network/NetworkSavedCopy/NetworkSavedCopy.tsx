import type { SavedIndexStatus } from '@/libs/indexer';
import { formatCount, formatRelative } from '../network.format';

/** The copy of the index this device keeps in the account's own storage, for its other devices to start from. */
export function NetworkSavedCopy({ saved, nowMs }: { saved: SavedIndexStatus | undefined; nowMs: number }) {
  if (saved === undefined) {
    return (
      <p className="text-sm font-medium text-muted-foreground" data-testid="network-saved-copy">
        {'This account keeps no saved copy.'}
      </p>
    );
  }
  const rows: Array<[label: string, value: string]> = [
    ['Last written', formatRelative(saved.lastSavedAt, nowMs)],
    ['Files read at start', formatCount(saved.appliedFiles)],
    ['Files still to read', formatCount(saved.pendingFiles)],
    ['Files refused', formatCount(saved.refusedFiles)],
  ];
  if (saved.error !== null) rows.push(['Last error', saved.error.message]);
  return (
    <dl className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3" data-testid="network-saved-copy">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-sm font-medium text-secondary-foreground">{label}</dt>
          <dd className="text-right text-sm font-semibold break-all text-foreground tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
