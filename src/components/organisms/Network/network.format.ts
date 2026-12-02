import type { PersonStats, RecordCounts } from '@/libs/indexer/social';
import { formatPublicKey } from '@/libs/utils/utils';

const counts = new Intl.NumberFormat('en-US');
const oneDecimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const relative = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' });

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const formatCount = (value: number): string => counts.format(value);

/** One decimal below 10 of a unit, none above, so a column of sizes stays narrow. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${counts.format(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? oneDecimal.format(kb) : counts.format(Math.round(kb))} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? oneDecimal.format(mb) : counts.format(Math.round(mb))} MB`;
}

/** "3 min ago" or "in 3 min", "just now" within a minute, "Never" without a time. */
export function formatRelative(atMs: number | null, nowMs: number): string {
  if (atMs === null) return 'Never';
  const offset = atMs - nowMs;
  const size = Math.abs(offset);
  const sign = Math.sign(offset);
  if (size < MINUTE_MS) return 'just now';
  if (size < HOUR_MS) return relative.format(sign * Math.round(size / MINUTE_MS), 'minute');
  if (size < DAY_MS) return relative.format(sign * Math.round(size / HOUR_MS), 'hour');
  return relative.format(sign * Math.round(size / DAY_MS), 'day');
}

export function formatShare(part: number, whole: number): string {
  if (whole <= 0 || part <= 0) return '0%';
  const share = (part / whole) * 100;
  return share < 1 ? '<1%' : `${Math.round(share)}%`;
}

export const shortKey = (key: string): string => formatPublicKey({ key, length: 12 });

export function hopLabel(hop: number): string {
  if (hop === 0) return 'You';
  if (hop === 1) return 'People you follow';
  if (hop === 2) return 'People they follow';
  return `${hop} hops out`;
}

export const postsOf = (records: RecordCounts): number => records.posts + records.replies + records.reposts;

/** Every record of the counts once: waiting files and tombstones are not records of their own. */
export const recordsOf = (records: RecordCounts): number =>
  postsOf(records) + tagsOf(records) + records.follows + records.profiles + records.files;

export const tagsOf = (records: RecordCounts): number => records.postTags + records.userTags + records.otherTags;

export const displayName = (person: PersonStats): string => person.name ?? formatPublicKey({ key: person.user });

export const plural = (count: number, one: string, many: string): string =>
  `${formatCount(count)} ${count === 1 ? one : many}`;

/**
 * People in your network, the one count every surface gives: everyone a sync reaches but you, from a count of members
 * that has you in it.
 */
export const networkPeopleCount = (membersWithYou: number): number => Math.max(0, membersWithYou - 1);

export const networkPeople = (membersWithYou: number): string =>
  plural(networkPeopleCount(membersWithYou), 'person', 'people');

/** "850 ms", "4.2 s", "3 min 12 s". */
export function formatDuration(ms: number): string {
  if (ms < 1000) return `${counts.format(Math.round(ms))} ms`;
  if (ms < MINUTE_MS) return `${oneDecimal.format(ms / 1000)} s`;
  const minutes = Math.floor(ms / MINUTE_MS);
  return `${counts.format(minutes)} min ${Math.round((ms - minutes * MINUTE_MS) / 1000)} s`;
}

/** A time of day to the second, 24 h, as log lines show it. */
export const formatClock = (atMs: number): string =>
  new Date(atMs).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
