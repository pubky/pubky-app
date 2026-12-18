import { type IndexState, type MissingUser, SYNC_INTERVAL_MS } from '@synonymdev/pubky-indexer';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { shareOf, stageOf, stateOf } from './network.state';

/**
 * The six states the sync indicator and its details show. Every index state lands on one of them: work a person waits
 * on is `syncing` or `feedReady`, a sync that missed someone is `delayed`, the account's own homeserver moving is
 * `changed`, and anything that keeps this device from syncing now is `stale`.
 */
export type SyncKind = 'syncing' | 'feedReady' | 'synced' | 'delayed' | 'stale' | 'changed';

/**
 * Up to date this long after the last sync means no tab synced for ten intervals in a row: the device slept or no tab
 * was open, so what shows is saved. The next sync, within a minute of a tab opening, clears it.
 */
export const STALE_AFTER_MS = 10 * SYNC_INTERVAL_MS;

export interface SyncView {
  kind: SyncKind;
  state: IndexState;
  /** Share of the work shown, in whole percent; `null` outside `syncing` and `feedReady`, or with nothing measured. */
  percent: number | null;
  /** When the data shown was last synced, for the stale title. */
  asOf: number | null;
}

/** People of the last sync nothing could be read of, the account left out. */
const othersMissing = (status: IndexerStatus): number => status.missingUsers - (status.seedMissing === null ? 0 : 1);

function kindOf(state: IndexState, status: IndexerStatus, nowMs: number): SyncKind {
  // With no sync ever ended there is nothing saved to show: the first sync is what the person still waits on.
  const stale: SyncKind = status.asOf === null ? 'syncing' : 'stale';
  switch (state) {
    case 'starting':
      return 'syncing';
    case 'reading':
      return stageOf(status)?.kind === 'files' ? 'feedReady' : 'syncing';
    case 'upToDate':
      return status.asOf !== null && nowMs - status.asOf > STALE_AFTER_MS ? 'stale' : 'synced';
    case 'partial':
      if (status.seedMissing?.reason === 'notOnHomeserver') return 'changed';
      return othersMissing(status) > 0 ? 'delayed' : stale;
    case 'offline':
    case 'paused':
    case 'error':
    case 'outdated':
      return stale;
  }
}

export function syncOf(status: IndexerStatus, online: boolean, nowMs: number): SyncView {
  const state = stateOf(status, online);
  const kind = kindOf(state, status, nowMs);
  const share = kind === 'syncing' || kind === 'feedReady' ? shareOf(status) : null;
  return { kind, state, percent: share === null ? null : Math.floor(share * 100), asOf: status.asOf };
}

/** Whether the state has something to do: its status icon turns amber. */
export const hasAction = (kind: SyncKind): boolean => kind === 'delayed' || kind === 'stale' || kind === 'changed';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** "17h", "5m", "2d" in the locale's narrow units: the age in the stale title, never under a minute. */
export function formatSyncAge(atMs: number, nowMs: number, locale: string): string {
  const age = Math.max(0, nowMs - atMs);
  const [unit, size] =
    age < HOUR_MS
      ? (['minute', MINUTE_MS] as const)
      : age < DAY_MS
        ? (['hour', HOUR_MS] as const)
        : (['day', DAY_MS] as const);
  const value = Math.max(1, Math.floor(age / size));
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'narrow' }).format(value);
}

/** Whether everyone missing is tried again within about a minute: their retry is due, or the next sync reads them. */
export const retriesSoon = (missing: readonly MissingUser[], nowMs: number): boolean =>
  missing.every(({ retryAt }) => retryAt === null || retryAt - nowMs <= SYNC_INTERVAL_MS);

/** A homeserver's key as the review shows it: its ends, upper case, one ellipsis between. */
export const serverId = (key: string): string => `${key.slice(0, 4)}…${key.slice(-4)}`.toUpperCase();
