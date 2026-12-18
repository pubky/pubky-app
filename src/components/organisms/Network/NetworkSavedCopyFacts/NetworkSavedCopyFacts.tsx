import type { SavedIndexStatus } from '@synonymdev/pubky-indexer';
import { formatBytes, formatCount, formatRelative } from '../network.format';
import { type NetworkDetail, NetworkDetails } from '../NetworkDetails/NetworkDetails';

/** The copy of the index this device keeps in the account's own storage, for its other devices to start from. */
export function NetworkSavedCopyFacts({ saved, nowMs }: { saved: SavedIndexStatus | undefined; nowMs: number }) {
  if (saved === undefined) {
    return (
      <p className="text-sm font-medium text-muted-foreground" data-testid="network-saved-copy-facts">
        {'This device keeps no saved copy.'}
      </p>
    );
  }
  const rows: NetworkDetail[] = [
    ['Updated by this device', formatRelative(saved.lastSavedAt, nowMs)],
    ['Size in your storage', saved.knownBytes > 0 ? `About ${formatBytes(saved.knownBytes)}` : 'Not known yet'],
    ['Files read at start', formatCount(saved.appliedFiles)],
    ['Files still to read', formatCount(saved.pendingFiles)],
    ['Files refused', formatCount(saved.refusedFiles)],
  ];
  if (saved.error?.name === 'StorageRefusedError') {
    rows.unshift(['State', 'Your storage refused this session. It is tried again after the next sync']);
  }
  if (saved.error !== null) rows.push(['Last error', saved.error.message]);
  return <NetworkDetails rows={rows} data-testid="network-saved-copy-facts" />;
}
