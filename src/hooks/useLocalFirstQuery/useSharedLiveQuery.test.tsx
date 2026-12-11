import { Profiler, startTransition, Suspense, use, useState } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { useSharedLiveQuery } from './useSharedLiveQuery';

describe('useSharedLiveQuery', () => {
  it('renders the reads of cards mounted together, and of one write touching them all, in one commit each', async () => {
    const db = new Dexie('shared-live-query-batch');
    db.version(1).stores({ entries: 'id' });
    const entries = db.table<{ id: string; n: number }, string>('entries');
    const ids = Array.from({ length: 8 }, (_, i) => `post-${i}`);
    await entries.bulkPut(ids.map((id) => ({ id, n: 1 })));
    function Card({ id }: { id: string }) {
      const entry = useSharedLiveQuery(`entry:${id}`, async () => (await entries.get(id)) ?? null);
      return <span data-testid="card">{entry?.n ?? '-'}</span>;
    }
    let commits = 0;
    const shown = () => screen.getAllByTestId('card').map((card) => card.textContent);
    const view = render(
      <Profiler id="feed" onRender={() => commits++}>
        {ids.map((id) => (
          <Card key={id} id={id} />
        ))}
      </Profiler>,
    );
    try {
      await waitFor(() => expect(shown()).toEqual(ids.map(() => '1')));
      // The mount, then every card's first read.
      expect(commits).toBe(2);
      commits = 0;
      await act(async () => {
        await entries.bulkPut(ids.map((id) => ({ id, n: 2 })));
      });
      await waitFor(() => expect(shown()).toEqual(ids.map(() => '2')));
      expect(commits).toBe(1);
    } finally {
      view.unmount();
      await db.delete();
    }
  });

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

  it('renders a caller with a selection only when its own part of the answer changes', async () => {
    const db = new Dexie('shared-live-query-select');
    db.version(1).stores({ entries: 'id' });
    const entries = db.table<{ id: string; n: number }, string>('entries');
    await entries.bulkPut([
      { id: 'a', n: 1 },
      { id: 'b', n: 1 },
    ]);
    const renders = { a: 0, b: 0 };
    function Reader({ id }: { id: 'a' | 'b' }) {
      const n = useSharedLiveQuery(
        'entries',
        () => entries.toArray(),
        (all) => all?.find((entry) => entry.id === id)?.n,
      );
      renders[id] += 1;
      return <span data-testid={id}>{n ?? '-'}</span>;
    }
    const view = render(
      <>
        <Reader id="a" />
        <Reader id="b" />
      </>,
    );
    try {
      await waitFor(() => expect(screen.getByTestId('b').textContent).toBe('1'));
      const before = { ...renders };
      await act(async () => {
        await entries.put({ id: 'b', n: 2 });
      });
      await waitFor(() => expect(screen.getByTestId('b').textContent).toBe('2'));
      expect(renders.a).toBe(before.a);
      expect(renders.b).toBe(before.b + 1);
    } finally {
      view.unmount();
      await db.delete();
    }
  });

  it('renders no reader when a write leaves its result equal', async () => {
    const db = new Dexie('shared-live-query-equal');
    db.version(1).stores({ entries: 'id' });
    const entries = db.table<{ id: string; n: number }, string>('entries');
    await entries.put({ id: 'post', n: 1 });
    let renders = 0;
    function Reader() {
      const entry = useSharedLiveQuery('entry:equal', async () => (await entries.get('post')) ?? null);
      renders += 1;
      return <span data-testid="entry">{entry?.n ?? '-'}</span>;
    }
    const view = render(<Reader />);
    try {
      await waitFor(() => expect(screen.getByTestId('entry').textContent).toBe('1'));
      const before = renders;
      await act(async () => {
        await entries.put({ id: 'post', n: 1 });
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(renders).toBe(before);
      await act(async () => {
        await entries.put({ id: 'post', n: 2 });
      });
      await waitFor(() => expect(screen.getByTestId('entry').textContent).toBe('2'));
    } finally {
      view.unmount();
      await db.delete();
    }
  });

  // A page change is a transition: background data arriving meanwhile must not start the page's render over
  it('delivers a rerun at transition priority, with a pending transition and not ahead of it', async () => {
    const db = new Dexie('shared-live-query-transition');
    db.version(1).stores({ entries: 'id' });
    const entries = db.table<{ id: string; n: number }, string>('entries');
    await entries.put({ id: 'post', n: 1 });
    let release = () => {};
    const loaded = new Promise<void>((resolve) => {
      release = resolve;
    });
    function Reader() {
      const entry = useSharedLiveQuery('entry:transition', async () => (await entries.get('post')) ?? null);
      return <span data-testid="entry">{entry?.n ?? '-'}</span>;
    }
    function Page({ next }: { next: boolean }) {
      if (next) use(loaded);
      return <span data-testid="page">{next ? 'next' : 'first'}</span>;
    }
    let navigate = () => {};
    function App() {
      const [next, setNext] = useState(false);
      navigate = () => startTransition(() => setNext(true));
      return (
        <>
          <Reader />
          <Suspense fallback={null}>
            <Page next={next} />
          </Suspense>
        </>
      );
    }
    const view = render(<App />);
    try {
      await waitFor(() => expect(screen.getByTestId('entry').textContent).toBe('1'));
      await act(async () => navigate());
      await act(async () => {
        await entries.put({ id: 'post', n: 2 });
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(screen.getByTestId('page').textContent).toBe('first');
      expect(screen.getByTestId('entry').textContent).toBe('1');
      await act(async () => {
        release();
        await loaded;
      });
      await waitFor(() => expect(screen.getByTestId('page').textContent).toBe('next'));
      expect(screen.getByTestId('entry').textContent).toBe('2');
    } finally {
      view.unmount();
      await db.delete();
    }
  });
});
