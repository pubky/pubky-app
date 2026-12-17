import { type Count, type IndexState, indexState, isFirstOnDevice, type MissingUser } from '@/libs/indexer';
import type { IndexerStatus, LocalUserFacts } from '@/services/indexer/indexer.types';
import { formatCount, formatRelative, hopLabel, plural } from './network.format';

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

export const stateOf = (status: IndexerStatus, online: boolean): IndexState => indexState(status, { online });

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
