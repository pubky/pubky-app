import type { LogEntry } from '@synonymdev/pubky-indexer';
import { formatBytes, formatCount, formatDuration, plural } from './network.format';

/** The log's filters: what a person looking for one kind of trouble narrows it to. */
export type LogGroup = 'sync' | 'homeservers' | 'files' | 'saved' | 'tabs';

export const LOG_GROUPS: ReadonlyArray<{ group: LogGroup; label: string }> = [
  { group: 'sync', label: 'Syncs' },
  { group: 'homeservers', label: 'Homeservers' },
  { group: 'files', label: 'Files' },
  { group: 'saved', label: 'Saved copy' },
  { group: 'tabs', label: 'Tabs' },
];

export interface LogLine {
  group: LogGroup;
  text: string;
  /** The homeserver the line is about, shown as a key. */
  homeserver?: string;
  /** Something failed: the line is marked, still in muted words. */
  failed?: boolean;
}

/** One log entry as a line a developer reads. */
export function logLine(entry: LogEntry): LogLine {
  switch (entry.kind) {
    case 'sync.started':
      return { group: 'sync', text: entry.asked ? 'Sync started (asked for)' : 'Sync started' };
    case 'sync.ended': {
      if (!entry.ok) return { group: 'sync', text: `Sync failed: ${entry.error ?? 'unknown error'}`, failed: true };
      const failing = entry.failedHomeservers > 0 ? `, ${formatCount(entry.failedHomeservers)} not answering` : '';
      return {
        group: 'sync',
        text: `Sync ended in ${formatDuration(entry.durationMs)}: ${plural(entry.people, 'person', 'people')} and you on ${plural(entry.homeservers, 'homeserver', 'homeservers')}${failing}, ${plural(entry.requests, 'request', 'requests')}`,
      };
    }
    case 'fill.ended': {
      const left = entry.remaining > 0 ? `, ${formatCount(entry.remaining)} still missing` : '';
      return {
        group: 'files',
        text: `Files read in ${formatDuration(entry.durationMs)}: ${formatCount(entry.fetched)} fetched${left}`,
      };
    }
    case 'homeserver.ok':
      return {
        group: 'homeservers',
        text: entry.recovered ? 'answers again' : 'answered',
        homeserver: entry.homeserver,
      };
    case 'homeserver.failed':
      return {
        group: 'homeservers',
        text: `not answering: ${entry.error}`,
        homeserver: entry.homeserver,
        failed: true,
      };
    case 'restore':
      return {
        group: 'homeservers',
        text: 'went back in time, everything read again',
        homeserver: entry.homeserver,
        failed: true,
      };
    case 'file.missing':
      return {
        group: 'files',
        text: `${plural(entry.files, 'file', 'files')} not found`,
        homeserver: entry.homeserver,
      };
    case 'file.mismatch':
      return {
        group: 'files',
        text: `${plural(entry.files, 'file', 'files')} not matching their hash`,
        homeserver: entry.homeserver,
        failed: true,
      };
    case 'saved.loaded':
      return {
        group: 'saved',
        text: `Saved copy read: ${plural(entry.applied, 'file', 'files')} used, ${formatCount(entry.refused)} not usable, ${formatCount(entry.pending)} kept for after the next sync`,
      };
    case 'saved.written':
      return { group: 'saved', text: entry.folded ? 'Saved copy folded' : 'Saved copy updated' };
    case 'saved.failed':
      return {
        group: 'saved',
        text: `${entry.lockLost ? 'Saved copy lock lost' : 'Saved copy failed'}: ${entry.error}`,
        failed: true,
      };
    case 'leader':
      return { group: 'tabs', text: entry.leading ? 'This tab started reading' : 'This tab stopped reading' };
    case 'held':
      return { group: 'tabs', text: entry.held ? 'Paused: only what you open is read' : 'Resumed' };
    case 'indexer':
      return {
        group: 'saved',
        text: entry.elsewhere
          ? 'Another indexer holds your indexer lock: reading its files, no sync of your own'
          : 'Your indexer lock is free: syncing here again',
      };
    case 'outdated':
      return { group: 'tabs', text: 'A newer version opened in another tab: this tab stopped reading', failed: true };
    case 'evicted':
      return {
        group: 'sync',
        text: `${plural(entry.scopes, 'stored part', 'stored parts')} no longer needed, removed`,
      };
    case 'trimmed':
      return {
        group: 'sync',
        text:
          entry.keptFromMs === null
            ? `${formatBytes(entry.bytes)} over the storage limit removed`
            : `${formatBytes(entry.bytes)} over the storage limit removed, keeping posts since ${new Date(entry.keptFromMs).toLocaleDateString('en-US')}`,
      };
  }
}
