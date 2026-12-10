import { act, renderHook, waitFor } from '@testing-library/react';
import Dexie, { type Table } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocalIndexReach } from '@/services/indexer/indexer.types';
import { useLocalFirstQuery } from './useLocalFirstQuery';

const index = vi.hoisted(() => ({ answerListeners: new Set<(reach: LocalIndexReach) => void>() }));

vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    subscribeLocalIndexAnswers: (listener: (reach: LocalIndexReach) => void) => {
      index.answerListeners.add(listener);
      return () => index.answerListeners.delete(listener);
    },
  },
}));

const AUTHOR = 'a'.repeat(52);
const OTHER = 'b'.repeat(52);
const POST = `${AUTHOR}:0034ABCDEF000`;

const tell = (reach: LocalIndexReach) => {
  for (const listener of [...index.answerListeners]) listener(reach);
};

describe('useLocalFirstQuery reads again what it missed as the local index can answer better', () => {
  let db: Dexie;
  let posts: Table<{ id: string }, string>;

  beforeEach(() => {
    index.answerListeners.clear();
    db = new Dexie(`local-first-retry-${Math.random()}`);
    db.version(1).stores({ posts: 'id' });
    posts = db.table<{ id: string }, string>('posts');
  });

  afterEach(async () => {
    await db.delete();
  });

  const render = (fetch: () => Promise<unknown>) =>
    renderHook(() =>
      useLocalFirstQuery({
        key: ['post.details', POST],
        queryFn: async () => (await posts.get(POST)) ?? null,
        fetchFn: fetch,
        deps: [POST],
      }),
    );

  it('fetches again once an index starts or replaces another, after a fetch at mount that failed', async () => {
    const fetch = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new Error('no local index runs here'))
      .mockImplementation(() => posts.put({ id: POST }));
    const { result, unmount } = render(fetch);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.data).toBeNull();

    await act(async () => tell('everyone'));

    await waitFor(() => expect(result.current.data).toEqual({ id: POST }));
    expect(fetch).toHaveBeenCalledTimes(2);
    unmount();
  });

  it('fetches again for a change naming the user its read names, and not for one naming only others', async () => {
    const fetch = vi.fn<() => Promise<unknown>>().mockResolvedValue(undefined);
    const { result, unmount } = render(fetch);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(fetch).toHaveBeenCalledOnce();

    await act(async () => tell(new Set([OTHER])));
    expect(fetch).toHaveBeenCalledOnce();

    await act(async () => tell(new Set([OTHER, AUTHOR])));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    unmount();
  });

  it('stays settled while it fetches again, so a card shows no skeleton for a retry', async () => {
    const retry = Promise.withResolvers<void>();
    const fetch = vi.fn<() => Promise<unknown>>().mockResolvedValueOnce(undefined).mockReturnValue(retry.promise);
    const { result, unmount } = render(fetch);
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => tell('everyone'));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result.current.isLoading).toBe(false);

    await act(async () => retry.resolve());
    unmount();
  });

  it('makes one more fetch after the one in flight for any number of index events during it', async () => {
    const first = Promise.withResolvers<void>();
    const fetch = vi.fn<() => Promise<unknown>>().mockReturnValueOnce(first.promise).mockResolvedValue(undefined);
    const { result, unmount } = render(fetch);
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce());

    await act(async () => {
      tell('everyone');
      tell(new Set([AUTHOR]));
      tell('everyone');
    });
    expect(fetch).toHaveBeenCalledOnce();

    await act(async () => first.resolve());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(fetch).toHaveBeenCalledTimes(2);
    unmount();
  });

  it('stops listening once it holds its data, and once it unmounts', async () => {
    const fetch = vi
      .fn<() => Promise<unknown>>()
      .mockImplementationOnce(() => posts.put({ id: POST }))
      .mockResolvedValue(undefined);
    const { result, unmount } = render(fetch);
    await waitFor(() => expect(result.current.data).toEqual({ id: POST }));
    expect(index.answerListeners.size).toBe(0);

    await act(async () => posts.delete(POST));
    await waitFor(() => expect(index.answerListeners.size).toBe(1));
    unmount();
    expect(index.answerListeners.size).toBe(0);
  });
});
