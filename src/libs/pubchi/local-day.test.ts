import { afterEach, describe, expect, it, vi } from 'vitest';
import { localDay } from './local-day';

describe('localDay', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ['America/New_York', '2026-12-22'],
    ['UTC', '2026-12-23'],
    ['Pacific/Auckland', '2026-12-23'],
  ])('is the day that the calendar shows in %s', (timeZone, day) => {
    vi.stubEnv('TZ', timeZone);
    expect(localDay(Date.UTC(2026, 11, 23, 1) / 1000).toISOString()).toBe(`${day}T00:00:00.000Z`);
  });
});
