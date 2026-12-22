import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TPinakesEpisode } from '@/services/pinakes/pinakes.types';
import { SHOW_EPISODES_PAGE_SIZE, useShowEpisodes } from './useShowEpisodes';

const mocks = vi.hoisted(() => ({ configured: true, fetchEpisodes: vi.fn() }));

vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => mocks.configured,
}));
vi.mock('@/controllers/pinakes/pinakes', () => ({ PinakesController: { fetchEpisodes: mocks.fetchEpisodes } }));

const SHOW = '5988142d26dde2e4a9e9e5e064d0e9b0';
const episode = (n: number): TPinakesEpisode => ({
  uri: `https://lexfridman.com/feed/podcast/?guid=https://lexfridman.com/?p=${n}`,
  name: `#${n} – Episode ${n}`,
  guid: `https://lexfridman.com/?p=${n}`,
  stream: { url: `https://media.example.com/${n}.mp3`, type: 'audio/mpeg', preview: false },
});

describe('useShowEpisodes', () => {
  beforeEach(() => {
    mocks.configured = true;
    mocks.fetchEpisodes.mockReset();
  });

  it('reads the first page, then the next from its offset, newest first', async () => {
    mocks.fetchEpisodes
      .mockResolvedValueOnce({ items: [episode(504), episode(503)], next_offset: 20 })
      .mockResolvedValueOnce({ items: [episode(502)], next_offset: null });

    const { result } = renderHook(() => useShowEpisodes(SHOW));
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mocks.fetchEpisodes).toHaveBeenLastCalledWith({ id: SHOW, limit: SHOW_EPISODES_PAGE_SIZE, q: null });
    expect(result.current.hasMore).toBe(true);

    await act(() => result.current.loadMore());
    expect(mocks.fetchEpisodes).toHaveBeenLastCalledWith({ id: SHOW, limit: 20, offset: 20, q: null });
    expect(result.current.episodes.map((item) => item.name)).toEqual([
      '#504 – Episode 504',
      '#503 – Episode 503',
      '#502 – Episode 502',
    ]);
    expect(result.current.hasMore).toBe(false);
  });

  it('searches the titles with q, from the first page, and pages that search', async () => {
    mocks.fetchEpisodes
      .mockResolvedValueOnce({ items: [episode(504)], next_offset: 20 })
      .mockResolvedValueOnce({ items: [episode(500)], next_offset: 20 })
      .mockResolvedValueOnce({ items: [episode(400)], next_offset: null });

    const { result, rerender } = renderHook(({ q }) => useShowEpisodes(SHOW, q), { initialProps: { q: '' } });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    rerender({ q: ' khabib ' });
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mocks.fetchEpisodes).toHaveBeenLastCalledWith({ id: SHOW, limit: 20, q: 'khabib' });
    expect(result.current.episodes.map((item) => item.guid)).toEqual(['https://lexfridman.com/?p=500']);

    await act(() => result.current.loadMore());
    expect(mocks.fetchEpisodes).toHaveBeenLastCalledWith({ id: SHOW, limit: 20, offset: 20, q: 'khabib' });
    expect(result.current.episodes).toHaveLength(2);
  });

  describe('a next page of an earlier read of the same search', () => {
    /** Episodes `from` to `to`, as a page of the show's list. */
    const page = (from: number, to: number) => ({
      items: Array.from({ length: to - from + 1 }, (_, index) => episode(from + index)),
      next_offset: to,
    });
    const names = (episodes: TPinakesEpisode[]) => episodes.map((item) => item.name);
    type TPage = ReturnType<typeof page>;
    /** Pages that answer when the test says so, by the offset and words they were asked with. */
    let asked: { offset?: number; q: string | null; answer: (page: TPage) => void; fail: () => void }[] = [];

    beforeEach(() => {
      asked = [];
      mocks.fetchEpisodes.mockImplementation(
        ({ offset, q }: { offset?: number; q: string | null }) =>
          new Promise<TPage>((resolve, reject) =>
            asked.push({ offset, q, answer: resolve, fail: () => reject(new Error('down')) }),
          ),
      );
    });

    /** Episodes 1 to 40 read and 41 to 60 asked for, then a title filter, in effect and cleared again. */
    const comeBack = async () => {
      const hook = renderHook(({ q }) => useShowEpisodes(SHOW, q), { initialProps: { q: '' } });
      await act(async () => asked[0].answer(page(1, 20)));
      act(() => void hook.result.current.loadMore());
      await act(async () => asked[1].answer(page(21, 40)));
      act(() => void hook.result.current.loadMore());
      expect(asked[2]).toMatchObject({ offset: 40, q: null });

      hook.rerender({ q: 'khabib' });
      await act(async () => asked[3].answer(page(7, 7)));
      expect(names(hook.result.current.episodes)).toEqual(names([episode(7)]));

      hook.rerender({ q: '' });
      await act(async () => asked[4].answer(page(1, 20)));
      expect(hook.result.current.episodes).toHaveLength(20);
      return { ...hook, late: asked[2] };
    };

    it('adds nothing to the list started again, which reads on from its own end', async () => {
      const { result, late } = await comeBack();
      await act(async () => late.answer(page(41, 60)));

      expect(names(result.current.episodes)).toEqual(names(page(1, 20).items));
      expect(result.current.hasMore).toBe(true);

      act(() => void result.current.loadMore());
      expect(asked[5]).toMatchObject({ offset: 20, q: null });
      await act(async () => asked[5].answer(page(21, 40)));
      expect(names(result.current.episodes)).toEqual(names(page(1, 40).items));
    });

    it('reports no failure of its own there', async () => {
      const { result, late } = await comeBack();
      await act(async () => late.fail());

      expect(result.current.isMoreError).toBe(false);
      expect(result.current.hasMore).toBe(true);
    });

    it('neither holds up the next page asked there nor lets it be asked twice', async () => {
      const { result, late } = await comeBack();
      act(() => void result.current.loadMore());
      expect(asked).toHaveLength(6);

      await act(async () => late.answer(page(41, 60)));
      expect(result.current.isLoadingMore).toBe(true);
      act(() => void result.current.loadMore());
      expect(asked).toHaveLength(6);
    });

    it.each([
      ['answers', (late: (typeof asked)[number]) => late.answer(page(41, 60))],
      ['fails', (late: (typeof asked)[number]) => late.fail()],
    ])('changes nothing when it %s after a filter cleared before its own first answer', async (_name, settle) => {
      const { result, rerender } = renderHook(({ q }) => useShowEpisodes(SHOW, q), { initialProps: { q: '' } });
      await act(async () => asked[0].answer(page(1, 20)));
      act(() => void result.current.loadMore());
      await act(async () => asked[1].answer(page(21, 40)));
      act(() => void result.current.loadMore());

      rerender({ q: 'khabib' });
      rerender({ q: '' });
      expect(asked).toHaveLength(5);
      // Read anew, as a search left and come back to is: never the list from before
      expect(result.current).toMatchObject({ episodes: [], isLoading: true, hasMore: false });

      await act(async () => settle(asked[2]));
      expect(result.current).toMatchObject({ episodes: [], isLoading: true, hasMore: false, isMoreError: false });

      // The filter's own late answer is not this search's either
      await act(async () => asked[3].answer(page(7, 7)));
      expect(result.current.isLoading).toBe(true);

      await act(async () => asked[4].answer(page(1, 20)));
      expect(names(result.current.episodes)).toEqual(names(page(1, 20).items));
      expect(result.current.hasMore).toBe(true);
    });

    it('is dropped too when it was asked again from a render before the list moved on', async () => {
      const { result } = renderHook(() => useShowEpisodes(SHOW));
      await act(async () => asked[0].answer(page(1, 20)));
      const { loadMore } = result.current;
      act(() => void loadMore());
      await act(async () => asked[1].answer(page(21, 40)));

      act(() => void loadMore());
      await act(async () => asked[2]?.answer(page(21, 40)));
      expect(names(result.current.episodes)).toEqual(names(page(1, 40).items));
      expect(result.current.hasMore).toBe(true);
      expect(result.current.isLoadingMore).toBe(false);
    });
  });

  it('lists an episode once when a page repeats one', async () => {
    mocks.fetchEpisodes
      .mockResolvedValueOnce({ items: [episode(504), episode(503)], next_offset: 2 })
      .mockResolvedValueOnce({ items: [episode(503), episode(502)], next_offset: null });

    const { result } = renderHook(() => useShowEpisodes(SHOW));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(() => result.current.loadMore());

    expect(result.current.episodes.map((item) => item.guid)).toHaveLength(3);
  });

  it('ends the list at a page that is empty or points back', async () => {
    mocks.fetchEpisodes
      .mockResolvedValueOnce({ items: [episode(504)], next_offset: 20 })
      .mockResolvedValueOnce({ items: [episode(503)], next_offset: 20 })
      .mockResolvedValueOnce({ items: [], next_offset: 40 });

    const { result } = renderHook(() => useShowEpisodes(SHOW));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(() => result.current.loadMore());
    expect(result.current.hasMore).toBe(false);

    const empty = renderHook(() => useShowEpisodes(SHOW, 'zzz'));
    await waitFor(() => expect(empty.result.current.isLoading).toBe(false));
    expect(empty.result.current.hasMore).toBe(false);
  });

  it('keeps the episodes read when the next page fails, and asks again on loadMore', async () => {
    mocks.fetchEpisodes
      .mockResolvedValueOnce({ items: [episode(504)], next_offset: 20 })
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ items: [episode(503)], next_offset: null });

    const { result } = renderHook(() => useShowEpisodes(SHOW));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(() => result.current.loadMore());
    expect(result.current.isMoreError).toBe(true);
    expect(result.current.episodes).toHaveLength(1);

    await act(() => result.current.loadMore());
    expect(result.current.isMoreError).toBe(false);
    expect(result.current.episodes).toHaveLength(2);
  });

  it('says when the first page fails, and reads it again on retry', async () => {
    mocks.fetchEpisodes.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce({ items: [episode(504)] });

    const { result } = renderHook(() => useShowEpisodes(SHOW));
    await waitFor(() => expect(result.current.isError).toBe(true));
    act(() => result.current.retry());

    await waitFor(() => expect(result.current.episodes).toHaveLength(1));
    expect(mocks.fetchEpisodes).toHaveBeenCalledTimes(2);
    expect(result.current.hasMore).toBe(false);
  });

  it('reads nothing without a show or without Pinakes', () => {
    const { result } = renderHook(() => useShowEpisodes(null));
    expect(result.current.isLoading).toBe(false);
    mocks.configured = false;
    renderHook(() => useShowEpisodes(SHOW));
    expect(mocks.fetchEpisodes).not.toHaveBeenCalled();
  });
  it('says the feed lists older episodes than Pinakes keeps once any page says so', async () => {
    mocks.fetchEpisodes
      .mockResolvedValueOnce({ items: [episode(504)], next_offset: 20 })
      .mockResolvedValueOnce({ items: [episode(503)], next_offset: null, truncated: true });

    const { result } = renderHook(() => useShowEpisodes(SHOW));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.isTruncated).toBe(false);
    await act(() => result.current.loadMore());
    expect(result.current.isTruncated).toBe(true);
    expect(result.current.hasMore).toBe(false);
  });
});
