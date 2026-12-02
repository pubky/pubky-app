import { type HomeserverFacts, type IndexState, indexState, isFirstRead, type MissingUser } from '@/libs/indexer';
import type { IndexerStatus, LocalUserFacts } from '@/services/indexer/indexer.types';
import { keptDays } from './network.controls';
import { formatBytes, formatCount, formatRelative, plural } from './network.format';

/** What the work running is reading, in the words a person reads: people, then their posts, then the tags. */
export interface StageView {
  label: 'People' | 'Posts' | 'Tags';
  done: number;
  total: number;
}

export function stageOf(status: IndexerStatus): StageView | null {
  const { stage, users, window, files } = status.progress;
  if (stage === 'users') return { label: 'People', ...users };
  if (stage === 'window') return { label: 'Posts', ...window };
  if (stage === 'files') return { label: 'Tags', ...files };
  return null;
}

export const stateOf = (status: IndexerStatus, online: boolean): IndexState => indexState(status, { online });

/** Whether the state shows lime: work a person waits on runs. */
export const isWorking = (state: IndexState): boolean => state === 'starting' || state === 'reading';

/** Share of the running stage done, `null` when it has nothing to measure yet. */
export function shareOf(status: IndexerStatus): number | null {
  const stage = stageOf(status);
  return stage === null || stage.total === 0 ? null : stage.done / stage.total;
}

function readingSentence(status: IndexerStatus): string {
  const stage = stageOf(status);
  if (stage === null || stage.total === 0) return 'Reading your network';
  const { label, done, total } = stage;
  if (label === 'People') return `Reading your network, ${formatCount(done)} of ${plural(total, 'person', 'people')}`;
  if (label === 'Posts') return `Reading posts, ${formatCount(done)} of ${plural(total, 'person', 'people')}`;
  return `Reading tags, ${formatCount(done)} of ${formatCount(total)}`;
}

/** The one sentence the ring, the summary panel and the Network page say for the state. */
export function networkSentence(state: IndexState, status: IndexerStatus, nowMs: number): string {
  switch (state) {
    case 'starting':
      return 'Reading your network';
    case 'reading':
      return readingSentence(status);
    case 'upToDate':
      return status.asOf === null ? 'Up to date' : `Up to date, ${formatRelative(status.asOf, nowMs)}`;
    case 'partial':
      return status.missingUsers > 0
        ? `Up to date, ${plural(status.missingUsers, 'person', 'people')} unreachable`
        : 'Up to date, some tags could not load';
    case 'offline':
      return 'Offline. Showing what this device has';
    case 'paused':
      if (status.held) return 'Paused on this device';
      return status.paused ? 'Paused in this tab' : 'Stopped in this tab';
    case 'error':
      return 'Something failed. Retrying';
  }
}

/** The state in one word for the monitor: the seven words every surface uses. */
export const STATE_WORDS: Record<IndexState, string> = {
  starting: 'Starting',
  reading: 'Reading',
  upToDate: 'Up to date',
  partial: 'Partial',
  offline: 'Offline',
  paused: 'Paused',
  error: 'Error',
};

/** The short line under the word in the monitor: how far, since when, or what is missing. */
export function monitorDetail(state: IndexState, status: IndexerStatus, nowMs: number): string {
  const stage = stageOf(status);
  switch (state) {
    case 'starting':
      return 'Finding your people';
    case 'reading':
      if (stage === null || stage.total === 0) return 'Your network';
      return stage.label === 'Tags'
        ? `${formatCount(stage.done)} of ${formatCount(stage.total)} files`
        : `${formatCount(stage.done)} of ${plural(stage.total, 'person', 'people')}`;
    case 'upToDate':
      if (status.state === 'syncing') return 'Checking now';
      return status.asOf === null ? 'Your network' : formatRelative(status.asOf, nowMs);
    case 'partial':
      return status.missingUsers > 0 ? `${formatCount(status.missingUsers)} unreachable` : 'Some files missing';
    case 'offline':
      return 'Showing saved';
    case 'paused':
      return status.held ? 'By you' : 'This tab';
    case 'error':
      return 'Retrying';
  }
}

/** Why the index is in this state, in one sentence, for the summary under its title. */
export function stateReason(state: IndexState, status: IndexerStatus, online: boolean): string {
  switch (state) {
    case 'starting':
    case 'reading':
      if (isFirstRead(status)) return 'First read of your network on this device. Posts show up as they arrive.';
      if (status.progress.asked) return 'Reading because a sync was asked for.';
      if (status.progress.stage === 'files') return 'Fetching the posts and tags that new events point to.';
      return 'Reading what changed since the last sync.';
    case 'upToDate':
      return status.state === 'syncing'
        ? 'Checking the people you follow for anything new. This runs every minute.'
        : 'Everything your network published is here. The next check runs within a minute.';
    case 'partial':
      return status.missingUsers > 0
        ? 'Some people could not be read: their homeserver did not answer, or they have no record. Tried again every minute.'
        : 'Some posts or tags could not be fetched yet. Tried again after the next sync.';
    case 'offline':
      return online
        ? 'The last sync reached no homeserver and no lookup relay. Tried again every minute.'
        : 'This device is offline. You see what it already holds.';
    case 'paused':
      if (status.held) return 'You paused reading on this device. Pages still load what you open.';
      return status.paused
        ? 'This tab is in the background. It reads again when you come back to it.'
        : 'The index stopped in this tab.';
    case 'error':
      return status.lastError === null
        ? 'The last sync failed. It tries again within a minute.'
        : `The last sync failed: ${status.lastError.message}. It tries again within a minute.`;
  }
}

/** Who reads, when it is not this tab: another tab whose numbers this one shows, or a handover under way. */
export function readerLine(status: IndexerStatus): string | null {
  if (status.reader === 'tab') return 'Another tab on this device is reading. This tab shows what it reads.';
  if (status.reader === 'none' && !status.paused && !status.held && status.state !== 'stopped') {
    return 'Reading is moving to this tab.';
  }
  return null;
}

/** A homeserver asked to slow down within this long: the crawl still paces it. */
const REFUSED_RECENTLY_MS = 2 * 60 * 1000;

/** The saved copy's last call was refused for this session: it is neither read nor written until it is taken again. */
export const savedRefused = (status: IndexerStatus): boolean =>
  status.savedIndex?.error?.name === 'StorageRefusedError';

/** Another device held or took the saved copy's lock: this one writes again at its next save. */
const savedLocked = (status: IndexerStatus): boolean =>
  status.savedIndex?.error?.name === 'IndexFileLockedError' ||
  status.savedIndex?.error?.name === 'IndexFileLockLostError';

/** Up to four short facts that apply, in muted text under the reason: never a counter or a key. */
export function summaryFacts(
  state: IndexState,
  status: IndexerStatus,
  nowMs: number,
  homeservers: readonly HomeserverFacts[] = [],
): string[] {
  const facts: string[] = [];
  if (status.packetsUnverifiable) facts.push('This browser cannot check where people keep their data');
  if (status.relays.some(({ refusing }) => refusing))
    facts.push('A lookup relay asks to slow down, so some people wait');
  if (savedRefused(status)) facts.push('Your storage refused this session, so the saved copy waits');
  if (savedLocked(status)) facts.push('Another device is updating the saved copy. This one saves next time');
  const refusing = homeservers.filter(
    ({ lastRefusedAt }) => lastRefusedAt !== null && nowMs - lastRefusedAt < REFUSED_RECENTLY_MS,
  ).length;
  if (refusing > 0) {
    facts.push(
      refusing === 1
        ? 'A homeserver asked to slow down, so reading it takes longer'
        : `${formatCount(refusing)} homeservers asked to slow down, so reading them takes longer`,
    );
  }
  if ((status.storage?.overBytes ?? 0) > 0) {
    facts.push(`${formatBytes(status.storage?.overBytes ?? 0)} over the storage limit that nothing can cut`);
  }
  // The partial sentence already names the people; another state still lists them.
  if (status.missingUsers > 0 && state !== 'partial') {
    facts.push(`${plural(status.missingUsers, 'person', 'people')} unreachable`);
  }
  if (status.bodiesFailing.length > 0 && !(state === 'partial' && status.missingUsers === 0)) {
    facts.push('Some tags could not load yet');
  }
  if (state !== 'starting') {
    facts.push(`Older than ${formatCount(Math.floor(keptDays(status, nowMs)))} days loads when you scroll`);
  }
  const savedAt = status.savedIndex?.lastSavedAt ?? null;
  if (savedAt !== null) facts.push(`Saved to your storage ${formatRelative(savedAt, nowMs)}`);
  return facts.slice(0, 4);
}

/** Why nothing of a person was read, in the words of someone who does not know what a relay is, mostly. */
export function missingReason(missing: MissingUser, packetsUnverifiable: boolean): string {
  switch (missing.reason) {
    case 'noPacket':
      return 'No record of where their data lives';
    case 'lookupFailed':
      return packetsUnverifiable ? 'This browser cannot check their record' : 'Their record could not be looked up';
    case 'lookupRefused':
      return 'The lookup relays asked to wait, tried again soon';
    case 'homeserverFailing':
      return 'Their homeserver is not answering';
  }
}

/** One stage of a first read: its word, how far it got, and whether it runs now. */
export interface FirstRunStage {
  label: StageView['label'];
  done: number;
  total: number;
  active: boolean;
}

/** The three stages of a first read with the counts the crawl reports, the one running marked. */
export function firstRunStages(status: IndexerStatus): FirstRunStage[] {
  const { stage, users, window, files } = status.progress;
  return [
    { label: 'People', ...users, active: stage === 'users' },
    { label: 'Posts', ...window, active: stage === 'window' },
    { label: 'Tags', ...files, active: stage === 'files' },
  ];
}

/** How a stage's count reads: nothing measured yet, or done of total, people for the first two. */
export function stageCount({ label, done, total }: FirstRunStage): string {
  if (total === 0) return 'Waiting';
  return label === 'Tags'
    ? `${formatCount(done)} of ${formatCount(total)}`
    : `${formatCount(done)} of ${plural(total, 'person', 'people')}`;
}

/**
 * The line a profile shows when the index cannot show all of a person: who could not be read and why, or who is read
 * on demand from outside the network. `null` for a member it read, for the account's own profile, and while a first
 * read may still reach them.
 */
export function profileNote(
  facts: LocalUserFacts,
  {
    signedIn,
    own,
    firstRead,
    nowMs,
    packetsUnverifiable,
  }: {
    signedIn: boolean;
    own: boolean;
    firstRead: boolean;
    nowMs: number;
    packetsUnverifiable: boolean;
  },
): string | null {
  if (own) return null;
  if (facts.missing !== null) {
    const reason = missingReason(facts.missing, packetsUnverifiable);
    return facts.missing.reason === 'homeserverFailing' && facts.lastReadAt !== null
      ? `${reason}. Last read ${formatRelative(facts.lastReadAt, nowMs)}`
      : reason;
  }
  // Nothing loaded yet, or a member read: nothing to say.
  if (facts.membership === null || facts.membership === 'member') return null;
  if (!signedIn) return 'Read directly from their homeserver';
  // Someone a first read has not reached yet may still turn out to be in the network.
  if (firstRead) return null;
  return 'Not in your network. Read directly from their homeserver';
}
