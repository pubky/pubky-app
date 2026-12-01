import { describe, expect, it } from 'vitest';
import type { MissingUser } from '@/libs/indexer';
import type { LocalUserFacts } from '@/services/indexer/indexer.types';
import { indexerStatusOf } from '@/test-utils/indexer';
import { firstRunStages, profileNote, stageCount } from './network.state';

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
};
const context = { signedIn: true, own: false, firstRead: false, nowMs: NOW, packetsUnverifiable: false };

describe('profileNote', () => {
  it('says nothing of a member it read, nor of the account’s own profile', () => {
    expect(profileNote(facts(), context)).toBeNull();
    expect(profileNote(facts({ missing: failing }), { ...context, own: true })).toBeNull();
  });

  it('names a homeserver that does not answer, with when it last did', () => {
    expect(profileNote(facts({ missing: failing }), context)).toBe('Their homeserver is not answering');
    expect(profileNote(facts({ missing: failing, lastReadAt: NOW - 5 * MINUTE }), context)).toBe(
      'Their homeserver is not answering. Last read 5 minutes ago',
    );
  });

  it('names a key with no record of where its data lives', () => {
    expect(profileNote(facts({ missing: { ...failing, reason: 'noPacket', homeserver: null } }), context)).toBe(
      'No record of where their data lives',
    );
  });

  it('says a person outside the network is read from their homeserver, once a first read cannot still reach them', () => {
    const visited = facts({ membership: 'visited' });
    expect(profileNote(visited, context)).toBe('Not in your network. Read directly from their homeserver');
    expect(profileNote(visited, { ...context, firstRead: true })).toBeNull();
    expect(profileNote(visited, { ...context, signedIn: false })).toBe('Read directly from their homeserver');
    expect(profileNote(facts({ membership: null }), context)).toBeNull();
  });
});

describe('firstRunStages', () => {
  it('lists people, posts and tags with their counts, the running one marked', () => {
    const stages = firstRunStages(
      indexerStatusOf({
        progress: {
          stage: 'files',
          asked: false,
          users: { done: 487, total: 487 },
          window: { done: 487, total: 487 },
          files: { done: 2400, total: 9600 },
        },
      }),
    );

    expect(stages.map(stageCount)).toEqual(['487 of 487 people', '487 of 487 people', '2,400 of 9,600']);
    expect(stages.map(({ active }) => active)).toEqual([false, false, true]);
  });
});
