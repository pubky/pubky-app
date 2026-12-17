import { describe, expect, it } from 'vitest';
import type { MissingUser, StepCount } from '@/libs/indexer';
import type { LocalUserFacts } from '@/services/indexer/indexer.types';
import { indexerStatusOf } from '@/test-utils/indexer';
import {
  arrivingLine,
  feedEndLine,
  firstRunStages,
  missingReason,
  profileNote,
  shareOf,
  stageCount,
  stageOf,
  stateOf,
} from './network.state';

const NOW = Date.UTC(2026, 11, 1, 12);
const MINUTE = 60_000;

const facts = (overrides: Partial<LocalUserFacts> = {}): LocalUserFacts => ({
  membership: 'member',
  history: { complete: false, sinceMs: NOW - 30 * 24 * 60 * MINUTE, held: false },
  missing: null,
  lastReadAt: null,
  ...overrides,
});
const failing: MissingUser = {
  user: 'dan',
  reason: 'homeserverFailing',
  homeserver: 'hs-dead',
  error: 'timed out',
  triedAt: NOW,
  retryAt: null,
};
const context = { signedIn: true, own: false, firstRead: false, nowMs: NOW, packetsUnverifiable: false };

describe('profileNote', () => {
  it('says nothing of a member it read, nor of the account’s own profile', () => {
    expect(profileNote(facts(), context)).toBeNull();
    expect(profileNote(facts({ missing: failing }), { ...context, own: true })).toBeNull();
  });

  it('names a homeserver that does not answer, with when it last did', () => {
    expect(profileNote(facts({ missing: failing }), context)).toEqual({ text: 'Their homeserver is not answering' });
    expect(profileNote(facts({ missing: failing, lastReadAt: NOW - 5 * MINUTE }), context)).toEqual({
      text: 'Their homeserver is not answering. Last read 5 minutes ago',
    });
  });

  it('names a key with no record of where its data lives', () => {
    expect(profileNote(facts({ missing: { ...failing, reason: 'noPacket', homeserver: null } }), context)).toEqual({
      text: 'No record of where their data lives',
    });
  });

  it('says a person outside the network is read from their homeserver, once a first read cannot still reach them', () => {
    const visited = facts({ membership: 'visited' });
    expect(profileNote(visited, context)).toEqual({ capability: 'outside.on_demand' });
    expect(profileNote(visited, { ...context, firstRead: true })).toBeNull();
    expect(profileNote(visited, { ...context, signedIn: false })).toEqual({ text: 'Loaded from their homeserver.' });
    expect(profileNote(facts({ membership: null }), context)).toBeNull();
  });
});

describe('firstRunStages', () => {
  it('lists every step the sync reads, then the tags, with their counts, the running one marked', () => {
    const stages = firstRunStages(
      indexerStatusOf({
        progress: {
          stage: 'window',
          asked: false,
          again: false,
          steps: [
            { done: 1, total: 1 },
            { done: 120, total: 487 },
          ],
          reach: 3,
          share: 0.4,
          files: { done: 0, total: 0 },
        },
      }),
    );

    expect(stages.map(({ label }) => label)).toEqual(['You', 'People you follow', 'People they follow', 'Tags']);
    expect(stages.map(stageCount)).toEqual(['1 of 1 person', '120 of 487 people', 'Waiting', 'Waiting']);
    expect(stages.map(({ active }) => active)).toEqual([false, true, false, false]);
  });

  it('marks the tags once the sync is over and files are fetched', () => {
    const stages = firstRunStages(
      indexerStatusOf({
        progress: {
          stage: 'files',
          asked: false,
          again: false,
          steps: [
            { done: 1, total: 1 },
            { done: 487, total: 487 },
          ],
          reach: 2,
          share: null,
          files: { done: 2400, total: 9600 },
        },
      }),
    );

    expect(stages.map(stageCount)).toEqual(['1 of 1 person', '487 of 487 people', '2,400 of 9,600 files']);
    expect(stages.map(({ active }) => active)).toEqual([false, false, true]);
  });
});

describe('stageOf', () => {
  const reading = (steps: StepCount[]) =>
    indexerStatusOf({
      state: 'syncing',
      progress: {
        stage: 'users',
        asked: true,
        again: false,
        steps,
        reach: 3,
        share: 0.5,
        files: { done: 0, total: 0 },
      },
    });

  it('names the files a step’s people wait on while none of them is read yet', () => {
    const stage = stageOf(
      reading([
        { done: 1, total: 1 },
        { done: 0, total: 18, files: { done: 40, total: 85 } },
      ]),
    );
    expect(stage).toMatchObject({ kind: 'step', step: 2, files: { done: 40, total: 85 } });
  });

  it('is the first step with people left, numbered against the steps a sync reads', () => {
    expect(
      stageOf(
        reading([
          { done: 1, total: 1 },
          { done: 1, total: 2 },
        ]),
      ),
    ).toEqual({
      kind: 'step',
      label: 'People you follow',
      done: 1,
      total: 2,
      step: 2,
      steps: 3,
      again: false,
    });
    // A later hop that started while an earlier one still reads leaves the step where it is.
    expect(
      stageOf(
        reading([
          { done: 1, total: 1 },
          { done: 1, total: 2 },
          { done: 0, total: 1 },
        ]),
      )?.step,
    ).toBe(2);
    expect(
      stageOf(
        reading([
          { done: 1, total: 1 },
          { done: 2, total: 2 },
          { done: 0, total: 1 },
        ]),
      )?.step,
    ).toBe(3);
  });
});

describe('the state in words', () => {
  it('says what holds the posts that still arrive', () => {
    expect(arrivingLine('reading')).toBe('More posts arrive as your network is read');
    expect(arrivingLine('paused')).toBe('More posts arrive once reading resumes');
  });

  it('opens a new device on its saved copy while it loads and applies, never a first read meanwhile', () => {
    const saved = { appliedFiles: 0, refusedFiles: 0, pendingFiles: 0, lastSavedAt: null, error: null, knownBytes: 0 };
    const newDevice = { answering: false, firstSyncPending: true, syncedBefore: false };
    const loading = indexerStatusOf({ ...newDevice, asOf: null, savedIndex: { ...saved, loading: true } });
    const applied = indexerStatusOf({ ...newDevice, asOf: NOW - MINUTE, savedIndex: { ...saved, loading: false } });
    for (const status of [loading, applied]) expect(stateOf(status, true)).toBe('starting');
  });

  it('says why a person’s new homeserver shows what the one before served', () => {
    const missing: MissingUser = {
      user: 'carol',
      reason: 'notOnHomeserver',
      homeserver: 'hs3',
      previous: 'hs2',
      error: null,
      triedAt: NOW,
      retryAt: null,
    };
    expect(missingReason(missing, false)).toBe(
      'Their new homeserver holds none of their data. Showing what the one before served',
    );
    expect(missingReason({ ...missing, reason: 'homeserverFailing' }, false)).toBe(
      'Their new homeserver is not answering. Showing what the one before served',
    );
    const unread: MissingUser = {
      user: 'carol',
      reason: 'homeserverFailing',
      homeserver: 'hs3',
      error: null,
      triedAt: NOW,
      retryAt: null,
    };
    expect(missingReason(unread, false)).toBe('Their homeserver is not answering');
  });
});

describe('the work a person waits on', () => {
  const quiet = (files: { done: number; total: number }) =>
    indexerStatusOf({
      state: 'syncing',
      progress: {
        stage: 'users',
        asked: false,
        again: false,
        steps: [{ done: 1, total: 1 }],
        reach: 3,
        share: 0.2,
        files,
      },
    });

  it('names the files a fill still fetches beside a quiet sync, never hiding them behind it', () => {
    expect(stageOf(quiet({ done: 19, total: 161 }))).toMatchObject({ kind: 'files', done: 19, total: 161 });
    expect(stageOf(quiet({ done: 161, total: 161 }))).toMatchObject({ kind: 'step' });
  });

  it('measures the tags stage with the bar by the files the line counts, never by the sync share', () => {
    const fill = quiet({ done: 10, total: 147 });
    expect(shareOf(fill)).toBeCloseTo(10 / 147);
    expect(shareOf(quiet({ done: 0, total: 0 }))).toBe(0.2);
  });

  it('says what the end of a feed is true of in each state', () => {
    expect(feedEndLine('upToDate', 'network')).toBe('That is everything from your network');
    expect(feedEndLine('offline', 'network')).toBe('That is everything this device holds from your network');
    expect(feedEndLine('paused', 'person')).toBe('That is everything this device holds of their posts');
    // One pattern: a partial or failed read holds back like offline, never a sentence of its own
    expect(feedEndLine('partial', 'network')).toBe(feedEndLine('error', 'network'));
    expect(feedEndLine('reading', 'person')).toBe('That is everything they posted');
  });
});
