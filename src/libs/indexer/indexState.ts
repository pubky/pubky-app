import type { RuntimeStatus } from './runtime.types';

/**
 * The index in one word, for a person:
 * - `starting`: nothing can show yet: the tab's view does not answer;
 * - `reading`: the first sync of a store none ended on (a saved copy loaded or not), a sync someone asked for, or a
 *   fill with files it has not tried yet runs, in this tab or in the tab reading for it;
 * - `upToDate`: none of that runs, and the last sync missed nothing;
 * - `partial`: none of that runs, and the last sync missed users, homeservers or files, a user whose homeserver holds
 *   none of the records an earlier one served among them;
 * - `offline`: the app says the device is offline, or the last sync reached no homeserver and no resolver;
 * - `paused`: a person paused reading (the run is held), or this tab's index stopped. A tab in the background is not
 *   paused: it says what it still reads, as a tab another tab reads for says what that tab reads;
 * - `error`: the last sync, or the view, failed; the next sync tries again. A view that fails before it answers says
 *   so rather than `starting`, as nothing else makes it answer;
 * - `outdated`: a tab of a newer build opened, so this one stopped reading until it is reloaded.
 *
 * A sync the interval brings around, or a session's first over a store already synced, runs quietly: what is shown
 * stands until it ends.
 */
export type IndexState = 'starting' | 'reading' | 'upToDate' | 'partial' | 'offline' | 'paused' | 'error' | 'outdated';

/**
 * The runtime's status with whether the tab's view answers yet: false while it holds nothing to answer from, as
 * before a store is read. A view that fails says `error` as its state.
 */
export interface ViewedStatus extends RuntimeStatus {
  answering: boolean;
}

export interface IndexStateInput {
  /** What the app knows of the device's connection, as `navigator.onLine`; the library reads no browser state. */
  online: boolean;
}

/**
 * Whether the first sync of a store that knows no earlier one, nor any saved copy, still runs: every list the index
 * answers may still grow downwards, as people are read further back, and nothing it lacks is proven absent. A saved
 * copy being opened is not one yet, nor a store whose meta is still read.
 */
export const isFirstRead = (status: RuntimeStatus): boolean =>
  status.firstSyncPending &&
  status.syncedBefore !== null &&
  status.asOf === null &&
  status.savedIndex?.loading !== true;

/**
 * Whether what stored records add, such as the tags on a post, may still grow: a first read runs, or a fill runs or is
 * due. No path of a tag names its target, so this holds for the whole index or for no post at all.
 */
export const tagsMayGrow = (status: RuntimeStatus): boolean => isFirstRead(status) || status.bodiesPending;

/**
 * Whether what stored records add may still grow and a read brings it now: only while the state says reading, so a
 * placeholder never stands beside Up to date, Paused or Offline, when what is known is all there is to show.
 */
export function tagsArriving(status: ViewedStatus, input: IndexStateInput): boolean {
  if (!tagsMayGrow(status)) return false;
  const state = indexState(status, input);
  return state === 'starting' || state === 'reading';
}

/**
 * Whether the network is read for this device the first time: the first sync of a store none ended on, from nothing or
 * from a saved copy, which shows meanwhile.
 */
export const isFirstOnDevice = (status: RuntimeStatus): boolean =>
  status.firstSyncPending && status.syncedBefore === false;

/**
 * Whether the reading tab runs work a person waits on: the network read for this device the first time, a sync
 * someone asked for, or a fill running with files it queued from the store and has not tried yet, whatever sync runs
 * beside. Up to date promises the window is read and its files were tried.
 */
export function isReading(status: RuntimeStatus): boolean {
  const { asked, files } = status.progress;
  const filesLeft = status.bodiesPending && files.done < files.total;
  return isFirstOnDevice(status) || asked || filesLeft;
}

export function indexState(status: ViewedStatus, { online }: IndexStateInput): IndexState {
  if (status.outdated) return 'outdated';
  if (!online) return 'offline';
  if (status.state === 'stopped' || status.held) return 'paused';
  // Nothing can show before the view answers, whatever the store says of its last sync.
  if (!status.answering) return status.state === 'error' ? 'error' : 'starting';
  if (isReading(status)) return 'reading';
  if (status.networkUnreachable) return 'offline';
  if (status.state === 'error' || status.syncFailed) return 'error';
  const missing =
    status.failedHomeservers.length > 0 ||
    status.unresolvedUsers.length > 0 ||
    status.missingUsers > 0 ||
    status.bodiesFailing.length > 0;
  return missing ? 'partial' : 'upToDate';
}
