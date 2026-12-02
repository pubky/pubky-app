import type { RuntimeStatus } from './runtime.types';

/**
 * The index in one word, for a person:
 * - `starting`: the first sync runs and has nothing to measure yet, as the seed's graph is not read;
 * - `reading`: a first sync of a store that knows no earlier one, a sync someone asked for, or a fill with files left,
 *   runs, in this tab or in the tab reading for it;
 * - `upToDate`: none of that runs, and the last sync missed nothing;
 * - `partial`: none of that runs, and the last sync missed users, homeservers or files;
 * - `offline`: the app says the device is offline, or the last sync reached no homeserver and no resolver;
 * - `paused`: nothing reads on its own: the run is held, or this tab is paused or stopped. A tab another tab reads for
 *   is not paused: it shows what that tab reads;
 * - `error`: the last sync, or the view, failed; the next sync tries again.
 *
 * A sync the interval brings around, or a session's first over a store already synced, runs quietly: what is shown
 * stands until it ends.
 */
export type IndexState = 'starting' | 'reading' | 'upToDate' | 'partial' | 'offline' | 'paused' | 'error';

export interface IndexStateInput {
  /** What the app knows of the device's connection, as `navigator.onLine`; the library reads no browser state. */
  online: boolean;
}

/**
 * Whether the first sync of a store that knows no earlier one, nor any saved copy, still runs: every list the index
 * answers may still grow downwards, as people are read further back, and nothing it lacks is proven absent.
 */
export const isFirstRead = (status: RuntimeStatus): boolean => status.firstSyncPending && status.asOf === null;

/**
 * Whether what stored records add, such as the tags on a post, may still grow: a first read runs, or a fill runs or is
 * due. No path of a tag names its target, so this holds for the whole index or for no post at all.
 */
export const tagsMayGrow = (status: RuntimeStatus): boolean => isFirstRead(status) || status.bodiesPending;

/** Whether this tab runs work a person waits on. */
export function isReading(status: RuntimeStatus): boolean {
  const { stage, asked, files } = status.progress;
  return isFirstRead(status) || asked || (stage === 'files' && files.done < files.total);
}

export function indexState(status: RuntimeStatus, { online }: IndexStateInput): IndexState {
  if (!online) return 'offline';
  if (status.state === 'stopped' || status.paused || status.held) return 'paused';
  if (isReading(status)) {
    return status.firstSyncPending && status.progress.users.total <= 1 ? 'starting' : 'reading';
  }
  if (status.networkUnreachable) return 'offline';
  if (status.state === 'error' || status.syncFailed) return 'error';
  const missing =
    status.failedHomeservers.length > 0 || status.unresolvedUsers.length > 0 || status.bodiesFailing.length > 0;
  return missing ? 'partial' : 'upToDate';
}
