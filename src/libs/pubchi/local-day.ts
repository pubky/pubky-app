/**
 * The day on the user's own calendar. next-intl formats in UTC for the whole App, which near midnight is another day,
 * so this is the start of the local day in UTC.
 */
export function localDay(seconds: number): Date {
  const date = new Date(seconds * 1000);
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
}
