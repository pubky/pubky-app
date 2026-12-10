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
    subscribeLocalIndexAnswers: () => () => undefined,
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
        key: ['subscriptions', 'post'],
        queryFn: async () => (await entries.get('post')) ?? null,
        fetchFn: async () => {},
        deps: ['post'],
      });
      const other = useLocalFirstQuery({
        key: ['subscriptions', 'other'],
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

  it('share one live query among the components reading one key, end with the last of them, and update them all', async () => {
    const db = new Dexie('local-first-shared-subscriptions');
    db.version(1).stores({ entries: 'id' });
    const entries = db.table<{ id: string; n: number }, string>('entries');
    await entries.bulkPut([
      { id: 'post', n: 0 },
      { id: 'other', n: 0 },
    ]);
    const before = liveSubscriptions();
    const useEntry = (id: string) =>
      useLocalFirstQuery({
        key: ['entry', id],
        queryFn: async () => (await entries.get(id)) ?? null,
        fetchFn: async () => {},
        deps: [id],
      }).data;
    const posts = Array.from({ length: 5 }, () => renderHook(() => useEntry('post')));
    const other = renderHook(() => useEntry('other'));
    const mounted = new Set([...posts, other]);
    const unmount = (hook: (typeof posts)[number]) => {
      if (mounted.delete(hook)) hook.unmount();
    };
    try {
      await waitFor(() => {
        for (const { result } of posts) expect(result.current).toEqual({ id: 'post', n: 0 });
        expect(other.result.current).toEqual({ id: 'other', n: 0 });
      });
      expect(liveSubscriptions()).toBe(before + 2);

      await act(async () => {
        await entries.put({ id: 'post', n: 1 });
      });
      await waitFor(() => {
        for (const { result } of posts) expect(result.current).toEqual({ id: 'post', n: 1 });
      });
      expect(other.result.current).toEqual({ id: 'other', n: 0 });

      for (const hook of posts.slice(1)) unmount(hook);
      expect(liveSubscriptions()).toBe(before + 2);
      unmount(posts[0]);
      await waitFor(() => expect(liveSubscriptions()).toBe(before + 1));
    } finally {
      for (const hook of [...mounted]) unmount(hook);
      await waitFor(() => expect(liveSubscriptions()).toBe(before));
      await db.delete();
    }
  });
});
