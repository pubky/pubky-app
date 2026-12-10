import { act, render, waitFor } from '@testing-library/react';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { useSharedLiveQuery } from './useSharedLiveQuery';

describe('useSharedLiveQuery', () => {
  it('keeps a key read across a page change, so the tree that replaces another reading it renders its value at once', async () => {
    const db = new Dexie('shared-live-query-remount');
    db.version(1).stores({ entries: 'id' });
    const entries = db.table<{ id: string; n: number }, string>('entries');
    await entries.put({ id: 'post', n: 1 });
    const seen: Record<string, unknown[]> = { feed: [], page: [] };
    function Reader({ page }: { page: string }) {
      const value = useSharedLiveQuery('entry:post', async () => (await entries.get('post')) ?? null);
      seen[page].push(value);
      return null;
    }
    const view = render(<Reader key="feed" page="feed" />);
    try {
      await waitFor(() => expect(seen.feed.at(-1)).toEqual({ id: 'post', n: 1 }));
      view.rerender(<Reader key="page" page="page" />);
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(seen.page.length).toBeGreaterThan(0);
      expect(seen.page.filter((value) => value === undefined)).toEqual([]);
    } finally {
      view.unmount();
      await db.delete();
    }
  });
});
