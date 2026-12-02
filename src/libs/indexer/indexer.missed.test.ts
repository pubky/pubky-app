import { describe, expect, it } from 'vitest';
import { missedAfterUsers, type SyncMissed } from './indexer';

const missed: SyncMissed = {
  failedHomeservers: ['hs2', 'hs3'],
  unresolvedUsers: ['ghost', 'shade'],
  syncFailed: false,
  networkUnreachable: false,
};

describe('missedAfterUsers', () => {
  it('drops a homeserver that answered a retry and a user it resolved, so the state leaves Partial at once', () => {
    const after = missedAfterUsers(missed, {
      failedHomeservers: [],
      homeservers: new Map([
        ['bob', 'hs2'],
        ['ghost', 'hs4'],
      ]),
    });
    expect(after.failedHomeservers).toEqual(['hs3']);
    expect(after.unresolvedUsers).toEqual(['shade']);
  });

  it('keeps a homeserver that failed again and a user still unresolved', () => {
    const after = missedAfterUsers(missed, {
      failedHomeservers: ['hs2'],
      homeservers: new Map([
        ['bob', 'hs2'],
        ['shade', null],
      ]),
    });
    expect(after).toEqual(missed);
  });
});
