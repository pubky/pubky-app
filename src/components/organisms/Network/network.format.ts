import type { PersonStats, RecordCounts } from '@synonymdev/pubky-indexer/social';
import { formatPublicKey } from '@/libs/utils/utils';

const counts = new Intl.NumberFormat('en-US');
const oneDecimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const relative = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' });
const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const formatCount = (value: number): string => counts.format(value);

/** One decimal below 10 of a unit, none above, so a column of sizes stays narrow; in the reader's digits when given. */
export function formatBytes(bytes: number, locale = 'en-US'): string {
  const whole = new Intl.NumberFormat(locale);
  const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  if (bytes < 1024) return `${whole.format(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? decimal.format(kb) : whole.format(Math.round(kb))} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? decimal.format(mb) : whole.format(Math.round(mb))} MB`;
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

/** "Mar 3, 2026": a date the index estimates, never a time it cannot know to the minute. */
export const formatDate = (atMs: number): string => day.format(atMs);

/** "just now", "3 min ago", "5 h ago", "2 d ago": short enough for the monitor's line on a phone. */
export function formatAgo(atMs: number, nowMs: number): string {
  const size = Math.max(0, nowMs - atMs);
  if (size < MINUTE_MS) return 'just now';
  if (size < HOUR_MS) return `${counts.format(Math.round(size / MINUTE_MS))} min ago`;
  if (size < DAY_MS) return `${counts.format(Math.round(size / HOUR_MS))} h ago`;
  return `${counts.format(Math.round(size / DAY_MS))} d ago`;
}

export function formatShare(part: number, whole: number): string {
  if (whole <= 0 || part <= 0) return '0%';
  const share = (part / whole) * 100;
  return share < 1 ? '<1%' : `${Math.round(share)}%`;
}

/** A key as the app shows one everywhere else, as on a profile: its ends, upper case. */
export const shortKey = (key: string): string => formatPublicKey({ key }).toUpperCase();

export function hopLabel(hop: number): string {
  if (hop === 0) return 'You';
  if (hop === 1) return 'People you follow';
  if (hop === 2) return 'People they follow';
  // The Reach control's own words for its widest level
  if (hop === 3) return 'People one step further';
  return `${hop} steps out`;
}

export const postsOf = (records: RecordCounts): number => records.posts + records.replies + records.reposts;

/** Every record of the counts once: waiting files and tombstones are not records of their own. */
export const recordsOf = (records: RecordCounts): number =>
  postsOf(records) + tagsOf(records) + records.follows + records.profiles + records.files;

export const tagsOf = (records: RecordCounts): number => records.postTags + records.userTags + records.otherTags;

export const displayName = (person: PersonStats): string => person.name ?? formatPublicKey({ key: person.user });

export const plural = (count: number, one: string, many: string): string =>
  `${formatCount(count)} ${count === 1 ? one : many}`;

/** Between a number and its unit, so a narrow column never breaks one from the other. */
const NBSP = '\u00a0';

/** "850 ms", "4.2 s", "3 min 12 s", each number kept with its unit. */
export function formatDuration(ms: number): string {
  if (ms < 1000) return `${counts.format(Math.round(ms))}${NBSP}ms`;
  if (ms < MINUTE_MS) return `${oneDecimal.format(ms / 1000)}${NBSP}s`;
  const minutes = Math.floor(ms / MINUTE_MS);
  return `${counts.format(minutes)}${NBSP}min ${Math.round((ms - minutes * MINUTE_MS) / 1000)}${NBSP}s`;
}

/** A time of day to the second, 24 h, as log lines show it. */
export const formatClock = (atMs: number): string =>
  new Date(atMs).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
