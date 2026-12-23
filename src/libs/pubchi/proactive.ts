/**
 * "What did I miss?", asked for the owner when the App is opened, if they turned it on.
 *
 * One question per UTC day and account, only while the App is visible and outside quiet hours. There is no
 * server scheduler. The question is an ordinary `POST /v1/query` and counts against the same daily limits as
 * one the user types.
 */

import { z } from 'zod';
import type { PubchiConfigV1 } from './schemas/config';

export const PROACTIVE_QUESTION = 'What did I miss?';
export const PROACTIVE_PURPOSE = 'ask' as const;
export const DEFAULT_PROACTIVE = {
  enabled: false,
  max_suggestions_per_day: 1,
  quiet_hours_utc: { start: 22, end: 7 },
} as const;
/** Hours on the user's own clock. */
export const DEFAULT_QUIET_HOURS: QuietHours = { start: 22, end: 7 };

export const PROACTIVE_DISMISS_PREFIX = 'pubchi-proactive-dismiss:';
export const PROACTIVE_CLAIM_PREFIX = 'pubchi-proactive-claim:';
export const PROACTIVE_LOCK_PREFIX = 'pubchi-proactive-';

export type QuietHours = { start: number; end: number };

const dayHour = z.number().int().min(0).max(23);
const quietHoursSchema = z.object({ start: dayHour, end: dayHour });

export type ProactiveGateInput = {
  quietHours: QuietHours;
  nowMs: number;
  visible: boolean;
  askedToday: boolean;
  existingSuggestionId?: string | null;
};

export type ProactiveSkipReason = 'hidden' | 'quiet-hours' | 'asked-today' | 'deduped';

export function localHour(nowMs: number): number {
  return new Date(nowMs).getHours();
}

export function utcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10).replaceAll('-', '');
}

export function proactiveSuggestionId(nowMs: number): string {
  return `what-i-missed-${utcDayKey(nowMs)}`;
}

/** Same-origin Web Lock name: `pubchi-proactive-YYYYMMDD`. */
export function proactiveLockName(nowMs: number): string {
  return `${PROACTIVE_LOCK_PREFIX}${utcDayKey(nowMs)}`;
}

export function proactiveClaimKey(owner: string, nowMs: number): string {
  return `${PROACTIVE_CLAIM_PREFIX}${owner}:${utcDayKey(nowMs)}`;
}

type ProactiveLock = { name: string } | null;

export type ProactiveLockManager = {
  request: <T>(
    name: string,
    options: { ifAvailable: true },
    callback: (lock: ProactiveLock) => Promise<T>,
  ) => Promise<T>;
};

let locksForTests: ProactiveLockManager | null | undefined;

export function setProactiveLocksForTests(locks: ProactiveLockManager | null | undefined): void {
  locksForTests = locks;
}

function resolveLockManager(): ProactiveLockManager | null {
  if (locksForTests !== undefined) return locksForTests;
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks?.request) return null;
  return {
    request: (name, options, callback) =>
      locks.request(name, options, (lock) => callback(lock)) as Promise<Awaited<ReturnType<typeof callback>>>,
  };
}

export function hasProactiveDayClaim(owner: string, nowMs: number): boolean {
  return Boolean(storage()?.getItem(proactiveClaimKey(owner, nowMs)));
}

/** Persist that this origin already spent today's ask. Survives Web Lock release. */
export function claimProactiveDay(owner: string, nowMs: number): boolean {
  const store = storage();
  if (!store) return true;
  const key = proactiveClaimKey(owner, nowMs);
  if (store.getItem(key)) return false;
  const token = `${nowMs}:${Math.random().toString(36).slice(2)}`;
  store.setItem(key, token);
  return store.getItem(key) === token;
}

/**
 * Lets one tab ask at a time. Without Web Locks the work just runs: `claimProactiveDay` still allows one
 * question per account and day.
 */
export async function withProactiveDayLock<T>(
  nowMs: number,
  work: () => Promise<T>,
): Promise<{ acquired: false } | { acquired: true; value: T }> {
  const locks = resolveLockManager();
  if (!locks) return { acquired: true, value: await work() };
  return locks.request(proactiveLockName(nowMs), { ifAvailable: true }, async (lock) => {
    if (!lock) return { acquired: false } as const;
    return { acquired: true as const, value: await work() };
  });
}

/** Inclusive of `start`, exclusive of `end`. Wrap-around (22→7) is quiet. */
export function isQuietHour(hour: number, quiet: QuietHours): boolean {
  if (quiet.start === quiet.end) return false;
  if (quiet.start < quiet.end) return hour >= quiet.start && hour < quiet.end;
  return hour >= quiet.start || hour < quiet.end;
}

export function decideProactiveAsk(
  input: ProactiveGateInput,
): { ok: true } | { ok: false; reason: ProactiveSkipReason } {
  if (!input.visible) return { ok: false, reason: 'hidden' };
  if (isQuietHour(localHour(input.nowMs), input.quietHours)) return { ok: false, reason: 'quiet-hours' };
  if (input.existingSuggestionId) return { ok: false, reason: 'deduped' };
  if (input.askedToday) return { ok: false, reason: 'asked-today' };
  return { ok: true };
}

export function proactiveFromConfig(config: PubchiConfigV1 | null | undefined): PubchiConfigV1['proactive'] {
  return config?.proactive ?? { ...DEFAULT_PROACTIVE };
}

/**
 * The part of the config that holds the quiet hours. Only the App checks them, on the user's own device, so they are
 * plain clock hours: they stay the same when the clock changes, and the public file does not tell the time zone.
 * The UTC hours are a required field of the contract. They go back to the default, or both together would tell it.
 */
export function quietHoursConfig(quiet: QuietHours) {
  return {
    proactive: { quiet_hours_utc: { ...DEFAULT_PROACTIVE.quiet_hours_utc } },
    ext: { quiet_hours_local: { start: quiet.start, end: quiet.end } },
  };
}

/**
 * A config from before the clock hours has only UTC hours, which are read with today's offset. The default there was
 * nobody's choice, so it means the default hours of the clock.
 */
export function quietHoursFromConfig(config: PubchiConfigV1 | null | undefined, nowMs = Date.now()): QuietHours {
  if (!config) return DEFAULT_QUIET_HOURS;
  const local = quietHoursSchema.safeParse(config.ext?.quiet_hours_local);
  if (local.success) return local.data;
  const { start, end } = config.proactive.quiet_hours_utc;
  const { quiet_hours_utc: untouched } = DEFAULT_PROACTIVE;
  if (start === untouched.start && end === untouched.end) return DEFAULT_QUIET_HOURS;
  return { start: localHour(utcAtHour(nowMs, start)), end: localHour(utcAtHour(nowMs, end)) };
}

/** The stored daily number is older than the on/off switch. Zero still means off, any other number means one. */
export function isProactiveEnabled(config: PubchiConfigV1 | null | undefined): boolean {
  const { enabled, max_suggestions_per_day } = proactiveFromConfig(config);
  return enabled && max_suggestions_per_day > 0;
}

function storage(): Storage | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage;
}

export function readDismissedIds(owner: string): string[] {
  const raw = storage()?.getItem(`${PROACTIVE_DISMISS_PREFIX}${owner}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0);
  } catch {
    return [];
  }
}

export function isSuggestionDismissed(owner: string, suggestionId: string): boolean {
  return readDismissedIds(owner).includes(suggestionId);
}

export function persistDismissedId(owner: string, suggestionId: string): void {
  try {
    const next = new Set(readDismissedIds(owner));
    next.add(suggestionId);
    storage()?.setItem(`${PROACTIVE_DISMISS_PREFIX}${owner}`, JSON.stringify([...next]));
  } catch {
    // Storage is full or blocked: the suggestion can come back after a reload.
  }
}

/** Sign-out cleanup. Other accounts keep their own state. */
export function clearProactiveLocalState(owner: string): void {
  const store = storage();
  if (!store) return;
  const keys = Array.from({ length: store.length }, (_, index) => store.key(index)).filter(
    (key): key is string => key !== null && key.startsWith(`${PROACTIVE_CLAIM_PREFIX}${owner}:`),
  );
  for (const key of [...keys, `${PROACTIVE_DISMISS_PREFIX}${owner}`]) store.removeItem(key);
}

export function isAppForeground(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'visible';
}

function utcAtHour(nowMs: number, hour: number, dayOffset = 0): number {
  const date = new Date(nowMs);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + dayOffset, hour, 0, 0, 0);
}

function localAtHour(nowMs: number, hour: number, dayOffset = 0): number {
  const date = new Date(nowMs);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + dayOffset, hour).getTime();
}

/** The next moment that is outside quiet hours, by this device's clock. */
export function nextEligibleWindowMs(nowMs: number, quiet: QuietHours): number {
  if (!isQuietHour(localHour(nowMs), quiet)) return nowMs;
  const endToday = localAtHour(nowMs, quiet.end);
  return endToday > nowMs ? endToday : localAtHour(nowMs, quiet.end, 1);
}

/** Once today's question is used, wait for the next UTC day and the end of quiet hours in it. */
export function nextCapResetMs(nowMs: number, quiet: QuietHours): number {
  return nextEligibleWindowMs(utcAtHour(nowMs, 0, 1), quiet);
}

export function visibleProactiveSuggestions<T extends { suggestion_id: string; expires_at: number }>(
  suggestions: T[],
  owner: string,
  nowSeconds: number,
): T[] {
  return suggestions.filter(
    (suggestion) => suggestion.expires_at > nowSeconds && !isSuggestionDismissed(owner, suggestion.suggestion_id),
  );
}
