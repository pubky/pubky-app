const counts = new Intl.NumberFormat('en-US');
const relative = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' });

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const formatCount = (value: number): string => counts.format(value);

/** One decimal below 10 of a unit, none above, in the reader's own digits. */
export function formatBytes(bytes: number, locale: string): string {
  const whole = new Intl.NumberFormat(locale);
  const oneDecimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  if (bytes < 1024) return `${whole.format(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? oneDecimal.format(kb) : whole.format(Math.round(kb))} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? oneDecimal.format(mb) : whole.format(Math.round(mb))} MB`;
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

export function hopLabel(hop: number): string {
  if (hop === 0) return 'You';
  if (hop === 1) return 'People you follow';
  if (hop === 2) return 'People they follow';
  // The Reach control's own words for its widest level
  if (hop === 3) return 'People one step further';
  return `${hop} steps out`;
}

export const plural = (count: number, one: string, many: string): string =>
  `${formatCount(count)} ${count === 1 ? one : many}`;
