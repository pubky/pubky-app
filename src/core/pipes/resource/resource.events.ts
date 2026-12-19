import type { EventLifecycle } from '../../../../messages/en-US.json';

/** The `event_status` of an event going ahead as planned. */
const SCHEDULED = 'scheduled';

/** A message of the `EventLifecycle` catalog namespace: one lifecycle value in words. */
type TEventLifecycleKey = keyof typeof EventLifecycle;

/**
 * Says an `EventLifecycle` message in the viewer's language: `useTranslations('EventLifecycle')` where the
 * status is shown, `englishTranslations('EventLifecycle')` in a test.
 */
export type TEventLifecycleTranslator = (key: TEventLifecycleKey) => string;

/** The lifecycle values Pinakes documents for an occurrence, each as its message (`Cancelled`, `Moved online`). */
const LIFECYCLE_LABELS: Readonly<Record<string, TEventLifecycleKey>> = {
  cancelled: 'cancelled',
  postponed: 'postponed',
  rescheduled: 'rescheduled',
  moved_online: 'movedOnline',
};

/**
 * What to say about an event that is not going ahead as planned: Pinakes' lifecycle values in
 * words (through `translate`, in the viewer's language), any other status as the source wrote it
 * (through `formatOther`, for a surface that says what such a value is). `null` for `scheduled` or
 * no status.
 */
export function getEventLifecycleLabel(
  status: string | null | undefined,
  translate: TEventLifecycleTranslator,
  formatOther: (value: string) => string = (value) => value,
): string | null {
  const value = status?.trim();
  if (!value || value.toLowerCase() === SCHEDULED) return null;
  const key = value.toLowerCase();
  // Own keys only: a status such as `constructor` must not read a built-in property of the object
  return Object.hasOwn(LIFECYCLE_LABELS, key) ? translate(LIFECYCLE_LABELS[key]) : formatOther(value);
}
