import { type IndexState, indexState } from '@/libs/indexer';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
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
      return 'Paused';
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
    facts.push(status.paused ? 'Reading starts again when you resume' : 'Another tab is reading your network');
  }
  // The partial sentence already names the people; another state still lists them.
  if (status.missingUsers > 0 && state !== 'partial') {
    facts.push(`${plural(status.missingUsers, 'person', 'people')} unreachable`);
  }
  if (status.bodiesFailing.length > 0 && !(state === 'partial' && status.missingUsers === 0)) {
    facts.push('Some tags could not load yet');
  }
  if (state !== 'starting') facts.push(`Older than ${formatCount(status.windowDays)} days loads when you scroll`);
  const savedAt = status.savedIndex?.lastSavedAt ?? null;
  if (savedAt !== null) facts.push(`Saved to your storage ${formatRelative(savedAt, nowMs)}`);
  return facts.slice(0, 3);
}
