import {
  type Count,
  type HomeserverFacts,
  type IndexState,
  indexState,
  isFirstRead,
  type MissingUser,
} from '@/libs/indexer';
import type { IndexerStatus, LocalUserFacts } from '@/services/indexer/indexer.types';
import { keptDays } from './network.controls';
import { formatBytes, formatCount, formatRelative, hopLabel, plural } from './network.format';

/**
 * What the work running reads, in the words a person reads: a step of the network, the seed's own first, counted
 * against the people that step holds, or the files new events point to.
 */
export interface StageView {
  kind: 'step' | 'files';
  /** The step's people, as the Depth section names them, or `Tags`. */
  label: string;
  done: number;
  total: number;
  /** A step's number from 1, of the steps a sync reads at most; `null` for files. */
  step: number | null;
  steps: number | null;
}

/** The step a sync is on: the first whose people are not all read, which only moves forward during a sync. */
const currentStep = (steps: readonly Count[]): number => {
  const open = steps.findIndex(({ done, total }) => done < total);
  return open === -1 ? steps.length - 1 : open;
};

export function stageOf(status: IndexerStatus): StageView | null {
  const { stage, steps, reach, files } = status.progress;
  if (stage === 'files') return { kind: 'files', label: 'Tags', ...files, step: null, steps: null };
  if (stage === null || steps.length === 0) return null;
  const at = currentStep(steps);
  return { kind: 'step', label: hopLabel(at), ...steps[at], step: at + 1, steps: reach };
}

export const stateOf = (status: IndexerStatus, online: boolean): IndexState => indexState(status, { online });

/** Whether the state shows lime: work a person waits on runs. */
export const isWorking = (state: IndexState): boolean => state === 'starting' || state === 'reading';

/**
 * Whether a sync of the network is what reads now, so Sync now has nothing to add: asking would only queue another
 * behind it. A fill of tags is not one.
 */
export const isSyncReading = (state: IndexState, status: IndexerStatus): boolean =>
  isWorking(state) && status.progress.stage !== 'files';

/**
 * Share of the running sync done, from the library, which never lets it go down during a sync; `null` for files,
 * whose total grows as new events point to more, and with nothing running.
 */
export const shareOf = (status: IndexerStatus): number | null => status.progress.share;

/** The state in one word: the seven words every surface uses, and the first word of every sentence. */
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
      return opening(status) ? 'Opening saved posts' : 'Finding your people';
    case 'reading':
      if (stage === null) return 'Your network';
      return stage.kind === 'step'
        ? `Step ${formatCount(stage.step ?? 1)} of ${formatCount(stage.steps ?? 1)}`
        : `${formatCount(stage.done)} of ${plural(stage.total, 'file', 'files')}`;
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

/** Starting as the tab opens what this device read before, rather than as a first read finds the seed's people. */
const opening = (status: IndexerStatus): boolean => status.answering === false && !isFirstRead(status);

/** What follows the word in the sentence: the monitor's line, in full. */
function sentenceDetail(state: IndexState, status: IndexerStatus, nowMs: number): string | null {
  switch (state) {
    case 'starting':
      return opening(status) ? 'opening what this device saved' : 'finding your people';
    case 'reading': {
      const stage = stageOf(status);
      if (stage === null) return 'your network';
      return stage.kind === 'step'
        ? `your network, step ${formatCount(stage.step ?? 1)} of ${formatCount(stage.steps ?? 1)}`
        : `tags, ${formatCount(stage.done)} of ${plural(stage.total, 'file', 'files')}`;
    }
    case 'upToDate':
      if (status.state === 'syncing') return 'checking now';
      return status.asOf === null ? null : formatRelative(status.asOf, nowMs);
    case 'partial':
      return status.missingUsers > 0
        ? `${plural(status.missingUsers, 'person', 'people')} unreachable`
        : 'some tags could not load';
    case 'offline':
      return 'showing what this device has';
    case 'paused':
      return status.held ? 'on this device' : 'in this tab';
    case 'error':
      return 'retrying';
  }
}

/**
 * The one sentence the monitor, the summary, the Network page and the feed say for the state: its word, then the
 * monitor's line in full, so no surface can name the state differently.
 */
export function networkSentence(state: IndexState, status: IndexerStatus, nowMs: number): string {
  const detail = sentenceDetail(state, status, nowMs);
  if (detail === null) return STATE_WORDS[state];
  return `${STATE_WORDS[state]}${state === 'reading' || state === 'paused' ? ' ' : ', '}${detail}`;
}

/** The feed's line while it waits for posts a read still brings: what brings them, or what holds them. */
export function arrivingLine(state: IndexState): string {
  switch (state) {
    case 'paused':
      return 'More posts arrive once reading resumes';
    case 'offline':
      return 'More posts arrive when this device is back online';
    case 'error':
      return 'More posts arrive once the next sync succeeds';
    default:
      return 'More posts arrive as your network is read';
  }
}

/** Why the index is in this state, in one sentence, for the summary under its title. */
export function stateReason(state: IndexState, status: IndexerStatus, online: boolean): string {
  switch (state) {
    case 'starting':
    case 'reading':
      if (state === 'starting' && opening(status))
        return 'Opening what this device read before. Posts show in a moment.';
      if (isFirstRead(status)) return 'First read of your network on this device. Posts show up as they arrive.';
      if (status.progress.asked) return 'Reading because a sync was asked for.';
      if (status.progress.stage === 'files') return 'Fetching the posts and tags that new events point to.';
      return 'Reading what changed since the last sync.';
    case 'upToDate':
      return status.state === 'syncing'
        ? 'Checking the people you follow for anything new. This runs every minute.'
        : 'This device holds everything your network published, as of the last check. The next one runs within a minute.';
    case 'partial':
      return status.missingUsers > 0
        ? 'Some people could not be read: their homeserver did not answer, or there is no record of where their data lives. Retrying every minute.'
        : 'Some posts or tags could not be fetched yet. Retrying after the next sync.';
    case 'offline':
      return online
        ? 'The last sync reached no homeserver and no lookup relay. Retrying every minute.'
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

/** One row of a first read: a step of the network or the tags, how far it got, and whether it runs now. */
export interface FirstRunStage {
  label: string;
  done: number;
  total: number;
  active: boolean;
}

/** Every step a sync reads, the seed's first, then the tags, with the counts the crawl reports, the one running marked. */
export function firstRunStages(status: IndexerStatus): FirstRunStage[] {
  const { stage, steps, reach, files } = status.progress;
  const running = stage === 'users' || stage === 'window' ? currentStep(steps) : -1;
  const rows = Array.from({ length: Math.max(reach, steps.length) }, (_, i) => ({
    label: hopLabel(i),
    done: steps[i]?.done ?? 0,
    total: steps[i]?.total ?? 0,
    active: i === running,
  }));
  return [...rows, { label: 'Tags', ...files, active: stage === 'files' }];
}

/** How a row's count reads: nothing measured yet, or done of total, people for a step. */
export function stageCount({ label, done, total }: FirstRunStage): string {
  if (total === 0) return 'Waiting';
  return label === 'Tags'
    ? `${formatCount(done)} of ${plural(total, 'file', 'files')}`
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
