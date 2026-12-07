import { useCallback, useState } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import Dexie from 'dexie';
import { describe, expect, it, vi } from 'vitest';
import { useAfterLocalIndexChanges } from '@/hooks/useLocalIndexFacts/useLocalIndexFacts';
import { useLocalIndexStatus } from '@/hooks/useLocalIndexStatus/useLocalIndexStatus';
import { asOpaque } from '@/test-utils/type-assertions';
import { useLocalFirstQuery } from './useLocalFirstQuery';

const index = vi.hoisted(() => ({
  status: { state: 'reading', seq: 0 },
  statusListeners: new Set<() => void>(),
  changeListeners: new Set<() => void>(),
}));

vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    getLocalIndexStatus: () => index.status,
    subscribeLocalIndexStatus: (listener: () => void) => {
      index.statusListeners.add(listener);
      return () => index.statusListeners.delete(listener);
    },
    subscribeLocalIndexChanges: (listener: () => void) => {
      index.changeListeners.add(listener);
      return () => index.changeListeners.delete(listener);
    },
  },
}));

/** The live queries Dexie runs again on a write: one listener each. */
const liveSubscriptions = () =>
  asOpaque<{ storagemutated: { subscribers: unknown[] } }>(Dexie.on).storagemutated.subscribers.length;

describe('live subscriptions of a mounted component as the local index reports and changes', () => {
  it('stay as many as its queries, however many statuses, changes and writes come, and end with it', async () => {
    const db = new Dexie('local-first-subscriptions');
    db.version(1).stores({ entries: 'id' });
    const entries = db.table<{ id: string; n: number }, string>('entries');
    await entries.put({ id: 'post', n: 0 });
    const before = liveSubscriptions();
    const { result, unmount } = renderHook(() => {
      const state = useLocalIndexStatus((status) => status?.state ?? null);
      const [reads, setReads] = useState(0);
      const read = useCallback(() => setReads((n) => n + 1), []);
      useAfterLocalIndexChanges(true, read);
      const post = useLocalFirstQuery({
        queryFn: async () => (await entries.get('post')) ?? null,
        fetchFn: async () => {},
        deps: ['post'],
      });
      const other = useLocalFirstQuery({
        queryFn: async () => (await entries.get('other')) ?? null,
        fetchFn: async () => {},
        deps: ['other'],
      });
      return { state, reads, post: post.data, other: other.data };
    });
    try {
      await waitFor(() => expect(result.current.post).toEqual({ id: 'post', n: 0 }));
      await waitFor(() => expect(liveSubscriptions()).toBe(before + 2));

      for (let i = 1; i <= 40; i += 1) {
        await act(async () => {
          index.status = { state: i % 2 === 0 ? 'reading' : 'upToDate', seq: i };
          for (const listener of index.statusListeners) listener();
          for (const listener of index.changeListeners) listener();
          await entries.put({ id: 'post', n: i });
        });
      }
      await waitFor(() => expect(result.current.post).toEqual({ id: 'post', n: 40 }));
      expect(result.current.reads).toBeGreaterThan(0);

      expect(liveSubscriptions()).toBe(before + 2);
    } finally {
      unmount();
      await waitFor(() => expect(liveSubscriptions()).toBe(before));
      await db.delete();
    }
  });
});
