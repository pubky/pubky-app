import { type IndexState, indexState, type MissingUser } from '@/libs/indexer';
import type { IndexerStatus, LocalUserFacts } from '@/services/indexer/indexer.types';
import { keptDays } from './network.controls';
import { formatCount, formatRelative, plural } from './network.format';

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
      return status.held ? 'Paused on this device' : 'Paused';
    case 'error':
      return 'Something failed. Retrying';
  }
}

/** The saved copy's last call was refused for this session: it is neither read nor written until it is taken again. */
export const savedRefused = (status: IndexerStatus): boolean =>
  status.savedIndex?.error?.name === 'StorageRefusedError';

/** Up to three short facts that apply, in muted text under the sentence: never a counter or a key. */
export function summaryFacts(state: IndexState, status: IndexerStatus, nowMs: number): string[] {
  const facts: string[] = [];
  if (status.packetsUnverifiable) facts.push('This browser cannot check where people keep their data');
  if (status.relays.some(({ refusing }) => refusing))
    facts.push('A lookup relay asks to slow down, so some people wait');
  if (savedRefused(status)) facts.push('Your storage refused this session, so the saved copy waits');
  if (state === 'paused') {
    if (status.held) facts.push('Only what you open is read');
    else facts.push(status.paused ? 'Reading starts again when you resume' : 'Another tab is reading your network');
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
  return facts.slice(0, 3);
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
