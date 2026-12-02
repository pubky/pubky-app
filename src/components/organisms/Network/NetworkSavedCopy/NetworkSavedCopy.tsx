import type { SavedIndexStatus } from '@/libs/indexer';
import { formatCount, formatRelative } from '../network.format';
import { type NetworkDetail, NetworkDetails } from '../NetworkDetails/NetworkDetails';

/** The copy of the index this device keeps in the account's own storage, for its other devices to start from. */
export function NetworkSavedCopy({ saved, nowMs }: { saved: SavedIndexStatus | undefined; nowMs: number }) {
  if (saved === undefined) {
    return (
      <p className="text-sm font-medium text-muted-foreground" data-testid="network-saved-copy">
        {'This device keeps no saved copy.'}
      </p>
    );
  }
  const rows: NetworkDetail[] = [
    ['Last written by this device', formatRelative(saved.lastSavedAt, nowMs)],
    ['Files read at start', formatCount(saved.appliedFiles)],
    ['Files still to read', formatCount(saved.pendingFiles)],
    ['Files refused', formatCount(saved.refusedFiles)],
  ];
  if (saved.error?.name === 'StorageRefusedError') {
    rows.unshift(['State', 'Your storage refused this session. It is tried again after the next sync']);
  }
  if (saved.error !== null) rows.push(['Last error', saved.error.message]);
  return <NetworkDetails rows={rows} data-testid="network-saved-copy" />;
}
