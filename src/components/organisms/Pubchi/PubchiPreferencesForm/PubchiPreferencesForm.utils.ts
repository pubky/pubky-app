export type QuietHourOption = {
  /** The hour that is saved. The service and the daily check work in UTC. */
  utcHour: number;
  date: Date;
};

/**
 * Every hour that can be saved, in the order of the user's own clock. The saved value stays the UTC hour, so a
 * zone that is half an hour off loses nothing.
 */
export function quietHourOptions(timeZone: string, today: Date): QuietHourOption[] {
  const localClock = new Intl.DateTimeFormat('en-GB', { timeZone, timeStyle: 'short' });
  return Array.from({ length: 24 }, (_, utcHour) => ({
    utcHour,
    date: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), utcHour)),
  })).sort((a, b) => localClock.format(a.date).localeCompare(localClock.format(b.date)));
}
