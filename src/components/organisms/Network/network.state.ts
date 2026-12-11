import {
  type Count,
  type HomeserverFacts,
  type IndexState,
  indexState,
  isFirstOnDevice,
  isFirstRead,
  type MissingReason,
  type MissingUser,
} from '@/libs/indexer';
import { ownDataLine } from '@/services/indexer/capabilities.copy';
import type { IndexerStatus, LocalUserFacts } from '@/services/indexer/indexer.types';
import { keptDays } from './network.controls';
import { formatAgo, formatBytes, formatCount, formatRelative, hopLabel, plural, shortKey } from './network.format';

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
  /** The sync reads everything a second time: its steps count again from the first. */
  again: boolean;
  /** A step's files its people wait on before they show, tried of listed; absent for files and for a step with none. */
  files?: Count;
}

/** The step a sync is on: the first whose people are not all read, which only moves forward during a sync. */
const currentStep = (steps: readonly Count[]): number => {
  const open = steps.findIndex(({ done, total }) => done < total);
  return open === -1 ? steps.length - 1 : open;
};

/**
 * The work a person waits on now, as one stage: the sync's step when the sync is what they wait for, else the files a
 * fill still fetches, which a quiet sync beside it never hides.
 */
export function stageOf(status: IndexerStatus): StageView | null {
  const { stage, steps, reach, files, again, asked } = status.progress;
  const filesView: StageView = { kind: 'files', label: 'Tags', ...files, step: null, steps: null, again: false };
  if (stage === 'files') return filesView;
  if (stage === null) return null;
  const waitedOn = asked || again || isFirstOnDevice(status);
  if (!waitedOn && files.done < files.total) return filesView;
  if (steps.length === 0) return null;
  const at = currentStep(steps);
  const { done, total, files: stepFiles } = steps[at];
  return {
    kind: 'step',
    label: hopLabel(at),
    done,
    total,
    step: at + 1,
    steps: reach,
    again,
    ...(stepFiles === undefined ? {} : { files: stepFiles }),
  };
}

/**
 * Whether the reading tab runs any work now, a quiet interval sync included: what "checking" and "Nothing is running"
 * both read, so no two surfaces disagree on it.
 */
export const isRunning = (status: IndexerStatus): boolean => status.progress.stage !== null;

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
 * Share of the work the line beside the bar counts: while tags are fetched, the files tried of those listed, so the bar
 * stays until they all are; otherwise the running pass of the sync, from the library, which never lets it go down
 * within a pass. `null` with nothing to measure yet.
 */
export function shareOf(status: IndexerStatus): number | null {
  const stage = stageOf(status);
  if (stage?.kind === 'files') return stage.total === 0 ? null : Math.min(stage.done / stage.total, 1);
  return status.progress.share;
}

/** What the bar measures, in its own words: the tags, the whole sync, or its second pass. */
export function shareLabel(status: IndexerStatus, share: number): string {
  const what = stageOf(status)?.kind === 'files' ? 'the tags' : status.progress.again ? 'the second pass' : 'this sync';
  return `${Math.floor(share * 100)}% of ${what}`;
}

/** The step a sync is on, its people counted, in one line: what the step's numbers mean, apart from the bar. */
export function stageLine(stage: StageView): string {
  if (stage.kind === 'files') return `Tags, ${formatCount(stage.done)} of ${plural(stage.total, 'file', 'files')}`;
  const step = `${stage.again ? 'Again, step' : 'Step'} ${formatCount(stage.step ?? 1)} of ${formatCount(stage.steps ?? 1)}`;
  const read = `${step}: ${stage.label}, ${formatCount(stage.done)} of ${formatCount(stage.total)} read`;
  // People of a step show together once their files are in: while they wait, the files are what moves.
  const files = stage.files;
  if (files === undefined || files.done >= files.total || stage.done >= stage.total) return read;
  return `${read}, ${formatCount(files.done)} of ${plural(files.total, 'file', 'files')}`;
}

/** The state in one word: the seven words every surface uses, and the first word of every sentence. */
export const STATE_WORDS: Record<IndexState, string> = {
  starting: 'Starting',
  reading: 'Reading',
  upToDate: 'Up to date',
  partial: 'Partial',
  offline: 'Offline',
  paused: 'Paused',
  error: 'Error',
  outdated: 'Reload',
};

/**
 * The short line under the word in the monitor: how far, since when, or what is missing, in words that fit the phone's
 * pill in every state.
 */
export function monitorDetail(state: IndexState, status: IndexerStatus, nowMs: number): string {
  const stage = stageOf(status);
  switch (state) {
    case 'starting':
      if (!opening(status)) return 'First read';
      return status.syncedBefore === false ? 'Saved copy' : 'Opening';
    case 'reading':
      if (stage === null) return 'Your network';
      return stage.kind === 'step'
        ? `${stage.again ? 'Again' : 'Step'} ${formatCount(stage.step ?? 1)} of ${formatCount(stage.steps ?? 1)}`
        : `Files ${formatCount(stage.done)}/${formatCount(stage.total)}`;
    // A quiet check is no state of its own: Up to date stands until it finds something
    case 'upToDate':
      // The account's Nook keeps the index: this device reads its files and syncs nothing of its own
      if (status.indexedElsewhere) return 'Your Nook';
      return status.asOf === null ? 'Your network' : formatAgo(status.asOf, nowMs);
    case 'partial':
      if (status.seedMissing !== null) return 'Your data';
      return status.missingUsers > 0 ? `${formatCount(status.missingUsers)} missing` : 'Files missing';
    case 'offline':
      return 'This device';
    case 'paused':
      return status.held ? 'By you' : 'This tab';
    case 'error':
      return 'Retrying';
    case 'outdated':
      return 'Newer version';
  }
}

/**
 * Starting as the tab opens what this device read before, or the saved copy another device left, rather than as a
 * first read finds the seed's people.
 */
const opening = (status: IndexerStatus): boolean => !status.answering && !isFirstRead(status);

/** The sentence's detail when the account's own data is what the last sync could not read. */
const OWN_DETAIL: Record<MissingReason, string> = {
  notOnHomeserver: 'your homeserver holds none of your data',
  homeserverFailing: 'your homeserver is not answering',
  noPacket: 'no record of where your data lives',
  lookupFailed: 'your record could not be looked up',
  lookupRefused: 'your record could not be looked up',
};

/** What follows the word in the sentence: the monitor's line, in full. */
function sentenceDetail(state: IndexState, status: IndexerStatus, nowMs: number): string | null {
  switch (state) {
    case 'starting':
      return opening(status) ? 'opening what is on this device' : 'finding your people';
    case 'reading': {
      const stage = stageOf(status);
      if (stage === null) return 'your network';
      return stage.kind === 'step'
        ? `your network${stage.again ? ' again' : ''}, step ${formatCount(stage.step ?? 1)} of ${formatCount(stage.steps ?? 1)}`
        : `tags, ${formatCount(stage.done)} of ${plural(stage.total, 'file', 'files')}`;
    }
    case 'upToDate':
      return status.asOf === null ? null : formatRelative(status.asOf, nowMs);
    case 'partial':
      if (status.seedMissing !== null) return OWN_DETAIL[status.seedMissing.reason];
      return status.missingUsers > 0 ? `${plural(status.missingUsers, 'person', 'people')} missing` : 'files missing';
    case 'offline':
      return 'showing what is on this device';
    case 'paused':
      return status.held ? 'on this device' : 'in this tab';
    case 'error':
      return 'retrying';
    case 'outdated':
      return 'a newer version is open in another tab';
  }
}

/** The state as every surface says it: the word, the monitor's short line and the sentence, from one status. */
export interface NetworkView {
  state: IndexState;
  word: string;
  detail: string;
  sentence: string;
}

/** What the monitor, the summary, the Network page and the feed show of the state, all through this one call. */
export function networkView(status: IndexerStatus, online: boolean, nowMs: number): NetworkView {
  const state = stateOf(status, online);
  return {
    state,
    word: STATE_WORDS[state],
    detail: monitorDetail(state, status, nowMs),
    sentence: networkSentence(state, status, nowMs),
  };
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

/**
 * The feed's last line once every post of its authors is loaded, one pattern for every feed: everything there is
 * while the index reads live, everything this device holds when a state holds reading back.
 */
export function feedEndLine(state: IndexState, scope: 'network' | 'person'): string {
  const live = state === 'starting' || state === 'reading' || state === 'upToDate';
  if (scope === 'person')
    return live ? 'That is everything they posted' : 'That is everything this device holds of their posts';
  return live ? 'That is everything from your network' : 'That is everything this device holds from your network';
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
    case 'outdated':
      return 'More posts arrive once this tab is reloaded';
    default:
      return 'More posts arrive as your network is read';
  }
}

/** Why the index is in this state, in one sentence, for the summary under its title. */
export function stateReason(state: IndexState, status: IndexerStatus, online: boolean): string {
  switch (state) {
    case 'starting':
    case 'reading':
      if (state === 'starting' && opening(status)) {
        return status.syncedBefore === false
          ? 'Opening the saved copy of your network from your storage. Posts show in a moment.'
          : 'Opening what this device read before. Posts show in a moment.';
      }
      if (isFirstRead(status)) return 'First read of your network on this device. Posts show up as they arrive.';
      if (isFirstOnDevice(status))
        return 'First read of your network on this device. Your saved copy shows meanwhile, and more arrives as it is read.';
      if (status.progress.again) return 'A homeserver changed while it was read, so the sync reads it all once more.';
      if (status.progress.asked) return 'Reading because a sync was asked for.';
      if (stageOf(status)?.kind === 'files') return 'Fetching the posts and tags that new events point to.';
      return 'Reading what changed since the last sync.';
    case 'upToDate':
      return 'This device holds everything your network published, as of the last check. The next one runs within a minute.';
    case 'partial':
      if (status.seedMissing !== null) return ownReason(status.seedMissing);
      return status.missingUsers > 0
        ? 'Some people could not be read: their homeserver did not answer, or there is no record of where their data lives. Each is tried again on their own schedule.'
        : 'Some files of posts or tags could not be fetched yet. Retrying after the next sync.';
    case 'offline':
      return online
        ? 'The last sync reached no homeserver and no lookup relay. The next sync tries again.'
        : 'New posts load when this device is back online.';
    case 'paused':
      if (status.held) return 'You paused reading on this device. Pages still load what you open.';
      return 'The index stopped in this tab.';
    case 'error':
      return status.lastError === null
        ? 'The last sync failed. It tries again within a minute.'
        : `The last sync failed: ${status.lastError.message}. It tries again within a minute.`;
    case 'outdated':
      return 'A newer version of the app opened in another tab, so this tab stopped reading. Reload it to keep reading.';
  }
}

/**
 * Why the account's own data could not be read, naming the homeserver its pubky points to and the one whose data still
 * shows, and where what it writes now goes: to the homeserver the pubky points to, which holds no session of it.
 */
function ownReason(missing: MissingUser): string {
  const at = missing.homeserver === null ? 'a homeserver' : `the homeserver ${shortKey(missing.homeserver)}`;
  const shown =
    missing.previous === undefined
      ? 'Nothing of yours shows until it can be read.'
      : `What shows is what your previous homeserver ${shortKey(missing.previous)} served.`;
  switch (missing.reason) {
    case 'notOnHomeserver':
      return `Your pubky now points to ${at}, which holds none of your data. ${shown} What you post now goes there, and it does not know this sign-in.`;
    case 'homeserverFailing':
      return `Your pubky points to ${at}, which is not answering. ${shown} It is tried again later.`;
    default:
      return `${ownDataLine(missing.reason)} ${shown} It is tried again later.`;
  }
}

/** Who reads, when it is not this tab: another tab whose numbers this one shows, or a handover under way. */
export function readerLine(status: IndexerStatus): string | null {
  if (status.reader === 'tab') return 'Another tab on this device does the reading. This tab shows what it reads.';
  if (status.reader === 'none' && !status.paused && !status.held && status.state !== 'stopped') {
    return 'Reading is moving between tabs.';
  }
  return null;
}

/** Who the last sync could not read, by name where this device holds one: the first two, then how many more. */
export function missingNames(missing: readonly MissingUser[], nameOf: (user: string) => string | null): string {
  const named = missing.slice(0, 2).map(({ user }) => nameOf(user) ?? shortKey(user));
  const more = missing.length - named.length;
  if (more > 0) return `${named.join(', ')} and ${formatCount(more)} more`;
  return named.join(' and ');
}

/** When this device last updated the saved copy in your storage, in any tab or session; `null` when unknown. */
export const savedCopyAt = (status: IndexerStatus): number | null => status.savedIndex?.lastSavedAt ?? null;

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
    facts.push(`${plural(status.missingUsers, 'person', 'people')} missing`);
  }
  if (status.bodiesFailing.length > 0 && !(state === 'partial' && status.missingUsers === 0)) {
    facts.push('Some files could not load yet');
  }
  if (state !== 'starting') {
    facts.push(`Posts older than ${formatCount(Math.floor(keptDays(status, nowMs)))} days load when you scroll`);
  }
  const savedAt = savedCopyAt(status);
  if (savedAt !== null) facts.push(`Saved copy updated ${formatRelative(savedAt, nowMs)}`);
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
      return missing.previous === undefined
        ? 'Their homeserver is not answering'
        : 'Their new homeserver is not answering. Showing what the one before served';
    case 'notOnHomeserver':
      return 'Their new homeserver holds none of their data. Showing what the one before served';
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

/** What a profile says of a person the index cannot show whole: a line of its own, or the note of a capability. */
export type ProfileNote = { text: string } | { capability: 'outside.on_demand' };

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
): ProfileNote | null {
  if (own) return null;
  if (facts.missing !== null) {
    const reason = missingReason(facts.missing, packetsUnverifiable);
    return {
      text:
        facts.missing.reason === 'homeserverFailing' && facts.lastReadAt !== null
          ? `${reason}. Last read ${formatRelative(facts.lastReadAt, nowMs)}`
          : reason,
    };
  }
  // Nothing loaded yet, or a member read: nothing to say.
  if (facts.membership === null || facts.membership === 'member') return null;
  if (!signedIn) return { text: 'Loaded from their homeserver.' };
  // Someone a first read has not reached yet may still turn out to be in the network.
  if (firstRead) return null;
  return { capability: 'outside.on_demand' };
}
