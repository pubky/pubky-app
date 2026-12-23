import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asOpaque } from '@/test-utils/type-assertions';
import {
  claimProactiveDay,
  clearProactiveLocalState,
  decideProactiveAsk,
  DEFAULT_PROACTIVE,
  DEFAULT_QUIET_HOURS,
  hasProactiveDayClaim,
  isProactiveEnabled,
  isQuietHour,
  isSuggestionDismissed,
  nextCapResetMs,
  nextEligibleWindowMs,
  persistDismissedId,
  PROACTIVE_DISMISS_PREFIX,
  proactiveLockName,
  proactiveSuggestionId,
  quietHoursConfig,
  quietHoursFromConfig,
  setProactiveLocksForTests,
  utcDayKey,
  visibleProactiveSuggestions,
  withProactiveDayLock,
} from './proactive';
import type { PubchiConfigV1 } from './schemas/config';

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const noon = Date.UTC(2026, 8, 21, 12, 0, 0);
const quietHour = Date.UTC(2026, 8, 21, 23, 0, 0);
const baseGate = {
  quietHours: DEFAULT_QUIET_HOURS,
  nowMs: noon,
  visible: true,
  askedToday: false,
  existingSuggestionId: null as string | null,
};

describe('pubchi app-open proactive coordinator helpers', () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'UTC');
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    localStorage.clear();
    setProactiveLocksForTests(undefined);
  });

  it('treats wrap-around quiet hours 22–7 as quiet and 12:00 as eligible', () => {
    const quiet = DEFAULT_QUIET_HOURS;
    expect(isQuietHour(22, quiet)).toBe(true);
    expect(isQuietHour(6, quiet)).toBe(true);
    expect(isQuietHour(7, quiet)).toBe(false);
    expect(isQuietHour(12, quiet)).toBe(false);
    expect(isQuietHour(21, quiet)).toBe(false);
    expect(decideProactiveAsk({ ...baseGate, nowMs: quietHour })).toEqual({ ok: false, reason: 'quiet-hours' });
    expect(decideProactiveAsk(baseGate)).toEqual({ ok: true });
    expect(nextEligibleWindowMs(quietHour, quiet)).toBe(Date.UTC(2026, 8, 22, 7, 0, 0));
    expect(nextCapResetMs(noon, quiet)).toBe(Date.UTC(2026, 8, 22, 7, 0, 0));
  });

  it('keeps quiet hours at the same clock time on both sides of a clock change', () => {
    vi.stubEnv('TZ', 'America/New_York');
    const quiet = quietHoursFromConfig(asOpaque<PubchiConfigV1>(quietHoursConfig({ start: 22, end: 7 })));
    const at = (nowMs: number) => decideProactiveAsk({ ...baseGate, quietHours: quiet, nowMs }).ok;
    // 22:30 and 21:30 in New York, first in winter (UTC-5), then in summer (UTC-4).
    expect([at(Date.UTC(2026, 0, 16, 3, 30)), at(Date.UTC(2026, 0, 16, 2, 30))]).toEqual([false, true]);
    expect([at(Date.UTC(2026, 6, 16, 2, 30)), at(Date.UTC(2026, 6, 16, 1, 30))]).toEqual([false, true]);
    // The clock goes forward in the night of 8 March, so 07:00 is one hour closer.
    expect(nextEligibleWindowMs(Date.UTC(2026, 2, 8, 3, 30), quiet)).toBe(Date.UTC(2026, 2, 8, 11));
  });

  it.each([
    ['America/Los_Angeles', { start: 19, end: 4 }],
    ['Asia/Kolkata', { start: 8, end: 17 }],
    ['UTC', { start: 3, end: 12 }],
  ])('reads UTC hours saved before with the offset of %s', (timeZone, expected) => {
    vi.stubEnv('TZ', timeZone);
    const proactive = { ...DEFAULT_PROACTIVE, quiet_hours_utc: { start: 3, end: 12 } };
    const read = (ext?: Record<string, unknown>) =>
      quietHoursFromConfig(asOpaque<PubchiConfigV1>({ proactive, ext }), Date.UTC(2026, 11, 23, 12));
    expect(read()).toEqual(expected);
    // A value this version cannot read counts as missing.
    expect(read({ quiet_hours_local: { start: 25, end: 7 } })).toEqual(expected);
    // Nobody chose the default hours, so they are not converted.
    const untouched = asOpaque<PubchiConfigV1>({ proactive: DEFAULT_PROACTIVE });
    expect(quietHoursFromConfig(untouched)).toEqual(DEFAULT_QUIET_HOURS);
    expect(quietHoursFromConfig(null)).toEqual(DEFAULT_QUIET_HOURS);
  });

  it('asks once per UTC day and dedupes an existing suggestion_id before a query', () => {
    expect(proactiveSuggestionId(noon)).toBe(`what-i-missed-${utcDayKey(noon)}`);
    expect(decideProactiveAsk({ ...baseGate, askedToday: true })).toEqual({ ok: false, reason: 'asked-today' });
    expect(decideProactiveAsk({ ...baseGate, existingSuggestionId: 'what-i-missed-20260921' })).toEqual({
      ok: false,
      reason: 'deduped',
    });
    expect(decideProactiveAsk({ ...baseGate, visible: false })).toEqual({ ok: false, reason: 'hidden' });
  });

  it.each([
    [{ enabled: true, max_suggestions_per_day: 1 }, true],
    [{ enabled: true, max_suggestions_per_day: 10 }, true],
    [{ enabled: true, max_suggestions_per_day: 0 }, false],
    [{ enabled: false, max_suggestions_per_day: 1 }, false],
  ])('reads %j as %s', (stored, enabled) => {
    const proactive = { ...stored, quiet_hours_utc: DEFAULT_PROACTIVE.quiet_hours_utc };
    expect(isProactiveEnabled(asOpaque<PubchiConfigV1>({ proactive }))).toBe(enabled);
    expect(isProactiveEnabled(null)).toBe(false);
  });

  it('persists dismiss locally and clears it on sign-out', () => {
    persistDismissedId(OWNER, 'what-i-missed-20260921');
    expect(isSuggestionDismissed(OWNER, 'what-i-missed-20260921')).toBe(true);
    expect(
      visibleProactiveSuggestions(
        [{ suggestion_id: 'what-i-missed-20260921', expires_at: nowSecondsFrom(noon) + 10 }],
        OWNER,
        nowSecondsFrom(noon),
      ),
    ).toEqual([]);
    expect(localStorage.getItem(`${PROACTIVE_DISMISS_PREFIX}${OWNER}`)).toContain('what-i-missed-20260921');
    clearProactiveLocalState(OWNER);
    expect(localStorage.getItem(`${PROACTIVE_DISMISS_PREFIX}${OWNER}`)).toBeNull();
    expect(isSuggestionDismissed(OWNER, 'what-i-missed-20260921')).toBe(false);
  });

  it('clears only an outgoing owner and preserves another account', () => {
    const otherOwner = `${OWNER}other`;
    for (const owner of [OWNER, otherOwner]) {
      persistDismissedId(owner, 'suggestion');
      claimProactiveDay(owner, noon);
    }
    localStorage.setItem('unrelated', 'keep');

    clearProactiveLocalState(OWNER);

    expect(isSuggestionDismissed(OWNER, 'suggestion')).toBe(false);
    expect(hasProactiveDayClaim(OWNER, noon)).toBe(false);
    expect(isSuggestionDismissed(otherOwner, 'suggestion')).toBe(true);
    expect(hasProactiveDayClaim(otherOwner, noon)).toBe(true);
    expect(localStorage.getItem('unrelated')).toBe('keep');
  });

  it('names the Web Lock pubchi-proactive-YYYYMMDD and skips a second ifAvailable waiter', async () => {
    expect(proactiveLockName(noon)).toBe(`pubchi-proactive-${utcDayKey(noon)}`);
    expect(claimProactiveDay(OWNER, noon)).toBe(true);
    expect(claimProactiveDay(OWNER, noon)).toBe(false);
    expect(hasProactiveDayClaim(OWNER, noon)).toBe(true);

    const held = new Set<string>();
    setProactiveLocksForTests({
      request: async (name, _options, callback) => {
        if (held.has(name)) return callback(null);
        held.add(name);
        try {
          return await callback({ name });
        } finally {
          held.delete(name);
        }
      },
    });

    let releaseHolder: () => void = () => undefined;
    const hold = new Promise<void>((resolve) => {
      releaseHolder = resolve;
    });
    const first = withProactiveDayLock(noon, async () => {
      await hold;
      return 'one';
    });
    await vi.waitFor(() => expect(held.size).toBe(1));
    const second = await withProactiveDayLock(noon, async () => 'two');
    expect(second).toEqual({ acquired: false });
    releaseHolder();
    await expect(first).resolves.toEqual({ acquired: true, value: 'one' });
  });

  it('gives a second account its own question on the same day without Web Locks', async () => {
    setProactiveLocksForTests(null);
    const ask = (owner: string) => withProactiveDayLock(noon, async () => claimProactiveDay(owner, noon));

    await expect(ask(OWNER)).resolves.toEqual({ acquired: true, value: true });
    await expect(ask(OWNER)).resolves.toEqual({ acquired: true, value: false });
    await expect(ask(`${OWNER}other`)).resolves.toEqual({ acquired: true, value: true });
  });
});

function nowSecondsFrom(nowMs: number): number {
  return Math.floor(nowMs / 1000);
}
