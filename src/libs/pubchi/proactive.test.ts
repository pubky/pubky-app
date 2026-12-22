import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asOpaque } from '@/test-utils/type-assertions';
import {
  claimProactiveDay,
  clearProactiveLocalState,
  decideProactiveAsk,
  DEFAULT_PROACTIVE,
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
  quietHoursUtc: DEFAULT_PROACTIVE.quiet_hours_utc,
  nowMs: noon,
  visible: true,
  askedToday: false,
  existingSuggestionId: null as string | null,
};

describe('pubchi app-open proactive coordinator helpers', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    setProactiveLocksForTests(undefined);
  });

  it('treats wrap-around quiet hours 22–7 UTC as quiet and 12:00 as eligible', () => {
    const quiet = DEFAULT_PROACTIVE.quiet_hours_utc;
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
