import type { SocialStats } from '@/libs/indexer/social';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { formatRelative, plural } from '../network.format';

/** Whether the index is reading: the only state the page marks in the brand colour. */
export const isReading = (status: IndexerStatus): boolean => status.firstSyncPending || status.state === 'syncing';

/** The state in the words the ring and the summary use too. */
export function stateSentence(status: IndexerStatus, stats: SocialStats | null, nowMs: number): string {
  if (status.state === 'error') return 'Something failed. Retrying';
  if (isReading(status)) {
    return stats === null || stats.people <= 1
      ? 'Reading your network'
      : `Reading your network, ${plural(stats.people, 'person', 'people')} so far`;
  }
  const unreachable = stats?.persons.filter(({ state }) => state === 'unreachable').length ?? 0;
  if (unreachable > 0) return `Up to date, ${plural(unreachable, 'person', 'people')} unreachable`;
  return status.asOf === null ? 'Up to date' : `Up to date, ${formatRelative(status.asOf, nowMs)}`;
}
