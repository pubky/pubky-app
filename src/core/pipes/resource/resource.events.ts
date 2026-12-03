/** The `event_status` of an event going ahead as planned. */
const SCHEDULED = 'scheduled';

/** The lifecycle values Pinakes documents for an occurrence, in words. */
const LIFECYCLE_LABELS: Readonly<Record<string, string>> = {
  cancelled: 'Cancelled',
  postponed: 'Postponed',
  rescheduled: 'Rescheduled',
  moved_online: 'Moved online',
};

/**
 * What to say about an event that is not going ahead as planned: Pinakes' lifecycle values in
 * words, any other status as the source wrote it (through `formatOther`, for a surface that says
 * what such a value is). `null` for `scheduled` or no status.
 */
export function getEventLifecycleLabel(
  status: string | null | undefined,
  formatOther: (value: string) => string = (value) => value,
): string | null {
  const value = status?.trim();
  if (!value || value.toLowerCase() === SCHEDULED) return null;
  const key = value.toLowerCase();
  // Own keys only: a status such as `constructor` must not read a built-in property of the object
  return Object.hasOwn(LIFECYCLE_LABELS, key) ? LIFECYCLE_LABELS[key] : formatOther(value);
}
