import {
  INDEXER_CLEARED_PREFIX,
  INDEXER_DEFAULT_STORAGE_LIMIT_MB,
  INDEXER_HISTORY_CHOICES,
  INDEXER_REACH_CHOICES,
  INDEXER_SETTINGS_PREFIX,
  INDEXER_STORAGE_CHOICES_MB,
} from '@/config/indexer';
import { getIndexerWindowMs } from '@/libs/runtime-config/runtime-config';
import type { Pubky } from '@/models/models.types';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How this device indexes an account. Device settings, not the account's: each device has its own space and link, and
 * the saved copy holds only what was read, true under any settings, so nothing here travels with it.
 */
export interface LocalIndexSettings {
  /** Link distance from the account still read. */
  hops: number;
  /** Days of activity kept ready; older posts load as someone scrolls to them. */
  windowDays: number;
  /** Most megabytes of records the index keeps on this device, `null` for no limit. */
  storageLimitMb: number | null;
  /** Keep a copy of the index in the account's own storage, for its other devices to start from. */
  savedCopy: boolean;
  /** Read nothing in the background, only what a page opened needs. */
  paused: boolean;
}

/** The window a deploy configures, in days, else 30. */
const defaultWindowDays = (): number => {
  const windowMs = getIndexerWindowMs();
  return windowMs === undefined ? 30 : windowMs / DAY_MS;
};

export const defaultLocalIndexSettings = (): LocalIndexSettings => ({
  hops: 2,
  windowDays: defaultWindowDays(),
  storageLimitMb: INDEXER_DEFAULT_STORAGE_LIMIT_MB,
  savedCopy: true,
  paused: false,
});

const settingsKey = (owner: Pubky) => `${INDEXER_SETTINGS_PREFIX}${owner}`;

/** Whatever a stored value names that is not a choice falls back to the default, field by field. */
function parse(value: string | null): LocalIndexSettings {
  const defaults = defaultLocalIndexSettings();
  if (value === null) return defaults;
  let raw: Partial<Record<keyof LocalIndexSettings, unknown>>;
  try {
    raw = JSON.parse(value) as typeof raw;
  } catch {
    return defaults;
  }
  if (typeof raw !== 'object' || raw === null) return defaults;
  const oneOf = <T>(choices: readonly T[], candidate: unknown, fallback: T): T =>
    choices.includes(candidate as T) ? (candidate as T) : fallback;
  return {
    hops: oneOf(INDEXER_REACH_CHOICES, raw.hops, defaults.hops),
    windowDays: oneOf([...INDEXER_HISTORY_CHOICES, defaults.windowDays], raw.windowDays, defaults.windowDays),
    storageLimitMb: oneOf<number | null>(INDEXER_STORAGE_CHOICES_MB, raw.storageLimitMb, defaults.storageLimitMb),
    savedCopy: typeof raw.savedCopy === 'boolean' ? raw.savedCopy : defaults.savedCopy,
    paused: typeof raw.paused === 'boolean' ? raw.paused : defaults.paused,
  };
}

/** Storage access can throw, as in a private window: the defaults then hold for the session. */
function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

const listeners = new Set<(owner: Pubky) => void>();
/** The parsed settings per stored text, so readers get the same object until the text changes. */
const parsed = new Map<string, { text: string | null; window: number; settings: LocalIndexSettings }>();

export function readLocalIndexSettings(owner: Pubky): LocalIndexSettings {
  const text = readStored(settingsKey(owner));
  // The defaults follow the deploy's window, so a cached value holds only under the same one.
  const windowDays = defaultWindowDays();
  const known = parsed.get(owner);
  if (known !== undefined && known.text === text && known.window === windowDays) return known.settings;
  const settings = parse(text);
  parsed.set(owner, { text, window: windowDays, settings });
  return settings;
}

/** Stores the change for every tab of this device; this tab hears it at once, the others through `storage`. */
export function writeLocalIndexSettings(owner: Pubky, patch: Partial<LocalIndexSettings>): void {
  const next = { ...readLocalIndexSettings(owner), ...patch };
  try {
    localStorage.setItem(settingsKey(owner), JSON.stringify(next));
  } catch {
    return;
  }
  for (const listener of listeners) listener(owner);
}

/**
 * Calls `listener` with the account after each change of its settings, in this tab or another one of this device.
 * Only a browser has storage events; elsewhere only this tab's changes are heard.
 */
export function subscribeLocalIndexSettings(listener: (owner: Pubky) => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key?.startsWith(INDEXER_SETTINGS_PREFIX))
      listener(event.key.slice(INDEXER_SETTINGS_PREFIX.length) as Pubky);
  };
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
  };
}

/** Tells the other tabs of this device that the account's index was cleared and starts again empty. */
export function announceLocalIndexCleared(owner: Pubky): void {
  try {
    localStorage.setItem(`${INDEXER_CLEARED_PREFIX}${owner}`, String(Date.now()));
  } catch {
    // Without storage the other tabs find their store closed and say so until reloaded.
  }
}

/** Calls `listener` with the account when another tab of this device cleared its index. */
export function subscribeLocalIndexCleared(listener: (owner: Pubky) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const onStorage = (event: StorageEvent) => {
    if (event.key?.startsWith(INDEXER_CLEARED_PREFIX))
      listener(event.key.slice(INDEXER_CLEARED_PREFIX.length) as Pubky);
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
