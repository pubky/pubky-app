import { waitFor } from '@testing-library/react';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { joinSharedRead, sharedReadValue } from './sharedLiveReads';

describe('shared live reads', () => {
  it('notify their readers outside every live query, so a reader can write', async () => {
    const db = new Dexie('shared-live-reads-context');
    db.version(1).stores({ slow: 'id', fast: 'id' });
    const slow = db.table<{ id: string; n: number }, string>('slow');
    const fast = db.table<{ id: string; n: number }, string>('fast');
    await slow.put({ id: 'a', n: 0 });
    await fast.put({ id: 'b', n: 0 });
    const gate = Promise.withResolvers<void>();
    const failures: string[] = [];
    // The slow read is still in flight when its batch closes; its rerun then leaves that batch with the fast read in it.
    const stopSlow = joinSharedRead(
      'slow',
      async () => {
        const row = await slow.get('a');
        await gate.promise;
        return row;
      },
      () => undefined,
    );
    const stopFast = joinSharedRead(
      'fast',
      () => fast.get('b'),
      () => {
        db.transaction('rw', fast, () => undefined).catch((error: Error) => failures.push(error.name));
      },
    );
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      await slow.put({ id: 'a', n: 1 });
      gate.resolve();
      await waitFor(() => expect(sharedReadValue('fast')).toEqual({ id: 'b', n: 0 }));
      await waitFor(() => expect(sharedReadValue('slow')).toEqual({ id: 'a', n: 1 }));
      expect(failures).toEqual([]);
    } finally {
      stopSlow();
      stopFast();
      gate.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
      db.close();
      await Dexie.delete('shared-live-reads-context');
    }
  });
});
