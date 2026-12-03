import type { SocialStats } from '@/libs/indexer/social';
import type { LocalIndexSettings } from '@/services/indexer/indexer.settings';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { formatBytes, formatCount, plural } from './network.format';

const DAY_MS = 24 * 60 * 60 * 1000;
const MB = 1024 * 1024;

/** People in reach of `hops`, the account left out. */
const within = (stats: SocialStats, hops: number) =>
  stats.hops.filter(({ hop }) => hop > 0 && hop <= hops).reduce((sum, { people }) => sum + people, 0);

/** Everyone the store holds in the network, the account left out: the one people count every surface gives. */
export const networkPeopleOf = (stats: SocialStats): number => within(stats, Number.POSITIVE_INFINITY);

/** What a reach of `hops` holds, as far as this device can tell: counted where read, estimated one hop past it. */
export interface ReachFigure {
  people: string;
  /** Whether `people` is counted from what was read, estimated from the graphs held, or not known at all. */
  known: 'counted' | 'estimated' | 'unknown';
  /** What reading it would add here, estimated; only for the hop past the farthest read. */
  bytes: number | null;
  /** People it adds to those read now, for the hop past the farthest read. */
  more: number | null;
  /** People read now, the account left out. */
  now: number;
}

export function reachFigure(stats: SocialStats | null, hops: number): ReachFigure {
  if (stats === null) return { people: 'Counting', known: 'unknown', bytes: null, more: null, now: 0 };
  const farthest = stats.hops.length - 1;
  const now = within(stats, farthest);
  if (hops <= farthest) {
    return { people: plural(within(stats, hops), 'person', 'people'), known: 'counted', bytes: null, more: null, now };
  }
  const next = stats.next;
  if (next === null || hops !== next.hop) {
    return { people: `Not known until hop ${hops - 1} is read`, known: 'unknown', bytes: null, more: null, now };
  }
  const far = stats.hops[farthest];
  const perPerson = far.people === 0 ? 0 : far.records.estimatedBytes / far.people;
  const people = now + next.people;
  const more = next.capped ? ' or more' : next.unknown > 0 ? ' or more' : '';
  return {
    // The graphs read name nobody further: the step adds no one, which an estimate equal to now would hide.
    people:
      next.people === 0 && more === ''
        ? `${plural(now, 'person', 'people')}, same as now`
        : `About ${formatCount(people)} people${more}`,
    known: 'estimated',
    bytes: Math.round(perPerson * next.people),
    more: next.people,
    now,
  };
}

/** What a window of `days` would hold here, scaling the windowed records by days: an estimate, labelled one. */
export function historyBytes(stats: SocialStats | null, windowDays: number, days: number): number | null {
  if (stats === null || windowDays <= 0) return null;
  const { estimatedBytes, windowedBytes } = stats.totals;
  return Math.round(estimatedBytes - windowedBytes + (windowedBytes * days) / windowDays);
}

/** The days the window holds now: the configured ones, or fewer where the storage limit shortened it. */
export function keptDays(status: IndexerStatus, nowMs: number): number {
  const from = status.storage?.keptFromMs ?? null;
  return from === null ? status.windowDays : Math.max(0, Math.min(status.windowDays, (nowMs - from) / DAY_MS));
}

/** What the index holds on this device by the limit's own measure, as the last count or sync measured it. */
export function usedBytes(status: IndexerStatus, stats: SocialStats | null): number | null {
  if (status.storage !== null) return status.storage.usedBytes;
  if (stats === null) return null;
  return stats.totals.estimatedBytes + stats.visits.records.estimatedBytes + stats.leftover.estimatedBytes;
}

export const limitLabel = (mb: number | null): string => (mb === null ? 'No limit' : `${formatCount(mb)} MB`);

/** What a smaller limit removes at once, about: down to the share of it a sweep keeps, `null` when nothing. */
export function removedByLimit(used: number | null, mb: number | null): number | null {
  if (used === null || mb === null || used <= mb * MB) return null;
  return used - 0.9 * mb * MB;
}

/** A change made from this tab, and what the index does about it until the next sync after it ends. */
export interface ControlChange {
  /** The last sync the status knew of when the change was made: the line stays until a later one ends. */
  syncedAt: number | null;
  from: LocalIndexSettings;
  to: LocalIndexSettings;
}

/** The line for what the index does about a change, `null` once a sync after it ended or for none worth a line. */
export function changeLine(change: ControlChange | null, status: IndexerStatus): string | null {
  if (change === null || (status.lastSyncAt !== null && status.lastSyncAt !== change.syncedAt)) return null;
  const { from, to } = change;
  if (to.hops > from.hops) return 'Reading one step further';
  if (to.hops < from.hops) return `Removing people more than ${plural(to.hops, 'hop', 'hops')} away`;
  if (to.windowDays > from.windowDays) return `Reading ${formatCount(to.windowDays - from.windowDays)} more days`;
  if (to.windowDays < from.windowDays) return `Keeping the last ${formatCount(to.windowDays)} days ready`;
  if (to.storageLimitMb !== from.storageLimitMb) {
    const smaller =
      to.storageLimitMb !== null && (from.storageLimitMb === null || to.storageLimitMb < from.storageLimitMb);
    return smaller ? 'Removing what is over the limit' : 'Reading back as far as the new limit allows';
  }
  if (to.savedCopy !== from.savedCopy) return to.savedCopy ? 'Writing a saved copy' : null;
  return null;
}

/** The storage limit's state in one line, `null` when it changes nothing. */
export function limitLine(status: IndexerStatus, nowMs: number): string | null {
  const storage = status.storage;
  if (storage === null) return null;
  if (storage.overBytes > 0) {
    return `Over the limit by ${formatBytes(storage.overBytes)}: who follows whom and what you opened are never removed`;
  }
  if (storage.keptFromMs === null) return null;
  return `The limit keeps ${plural(Math.floor(keptDays(status, nowMs)), 'day', 'days')} of the ${formatCount(status.windowDays)} ready`;
}
