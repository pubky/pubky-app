import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/libs/error/error';
import { ClientErrorCode, RateLimitErrorCode, ServerErrorCode, ValidationErrorCode } from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import type { TResourceQuery } from '@/pipes/resource/resource.search';
import { switchTestTranslationsToSpanish } from '@/test-utils/test-locale';
import english from '../../../messages/en-US.json';
import spanish from '../../../messages/es.json';
import { useResourceSearch } from './useResourceSearch';

const mocks = vi.hoisted(() => ({ fetchSearchPage: vi.fn() }));

vi.mock('@/controllers/resource/resource', () => ({ ResourceController: { fetchSearchPage: mocks.fetchSearchPage } }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  PINAKES_SEARCH_DEBOUNCE_MS: 0,
}));

const query = (tags: string[]): TResourceQuery => ({
  input: { kind: 'tags', tags },
  sort: 'activity',
  reach: 'all',
  viewer: null,
  collapse: true,
});
const page = (uris: string[], cursor: string | null, extra = {}) => ({
  source: 'pinakes',
  uris,
  next: cursor ? { source: 'pinakes', cursor } : null,
  ...extra,
});
const appError = (statusCode: 400 | 503) =>
  statusCode === 400
    ? new AppError({
        category: ErrorCategory.Client,
        code: ClientErrorCode.BAD_REQUEST,
        message: 'Pinakes answered 400',
        service: ErrorService.Pinakes,
        operation: 'search',
        context: { statusCode },
      })
    : new AppError({
        category: ErrorCategory.Server,
        code: ServerErrorCode.SERVICE_UNAVAILABLE,
        message: 'Pinakes answered 503',
        service: ErrorService.Pinakes,
        operation: 'search',
        context: { statusCode },
      });

const notAvailable = english.useResourceSearch.searchingExternalResourcesIsNotAvailable;

describe('useResourceSearch', () => {
  beforeEach(() => {
    mocks.fetchSearchPage.mockReset();
  });

  it('reads the first page with the facets, then the next pages by cursor, each link once', async () => {
    mocks.fetchSearchPage
      .mockResolvedValueOnce(
        page(['a', 'b'], 'c2', {
          typeFacets: [{ type: 'Book', type_path: ['Thing'], count: 3 }],
          relatedTags: ['track'],
        }),
      )
      .mockResolvedValueOnce(page(['b', 'c'], null));
    const q = query(['music']);

    const { result } = renderHook(() => useResourceSearch(q, { limit: 2, facets: true }));

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mocks.fetchSearchPage).toHaveBeenLastCalledWith({ query: q, limit: 2, facets: true });
    expect(result.current).toMatchObject({
      uris: ['a', 'b'],
      typeFacets: [{ type: 'Book', type_path: ['Thing'], count: 3 }],
      relatedTags: ['track'],
      source: 'pinakes',
      hasMore: true,
    });

    await act(() => result.current.loadMore());

    expect(mocks.fetchSearchPage).toHaveBeenLastCalledWith({
      query: q,
      cursor: { source: 'pinakes', cursor: 'c2' },
      limit: 2,
    });
    expect(result.current.uris).toEqual(['a', 'b', 'c']);
    expect(result.current.hasMore).toBe(false);
  });

  it('keeps every row’s own card when asked: a calendar’s occurrences share one link and stay separate rows, page after page', async () => {
    const occurrence = (uid: string) => ({
      id: 'feed',
      uri: 'https://example.com/feed.ics',
      start: `2026-11-${uid}T00:00:00Z`,
      occurrence: { feed_id: 'feed', feed_uri: 'https://example.com/feed.ics', uid, status: 'scheduled' },
    });
    const concert = { id: 'concert', uri: 'https://example.com/concert', start: '2026-11-16T19:00:00Z' };
    mocks.fetchSearchPage
      .mockResolvedValueOnce(
        page(['https://example.com/feed.ics', 'https://example.com/concert', 'https://example.com/feed.ics'], 'c2', {
          cards: [occurrence('15'), concert, occurrence('18')],
        }),
      )
      // The next page repeats the last row and brings another date of the same calendar
      .mockResolvedValueOnce(
        page(['https://example.com/feed.ics'], null, { cards: [occurrence('18'), occurrence('22')] }),
      );
    const q = query(['music']);

    const { result } = renderHook(() => useResourceSearch(q, { limit: 3, cards: true }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(mocks.fetchSearchPage).toHaveBeenLastCalledWith({ query: q, limit: 3, facets: false, withCards: true });
    expect(result.current.cards.map((card) => card.occurrence?.uid ?? card.id)).toEqual(['15', 'concert', '18']);
    // The links, each once, as before: the list of links is not what tells occurrences apart
    expect(result.current.uris).toEqual(['https://example.com/feed.ics', 'https://example.com/concert']);

    await act(() => result.current.loadMore());

    expect(mocks.fetchSearchPage).toHaveBeenLastCalledWith({
      query: q,
      cursor: { source: 'pinakes', cursor: 'c2' },
      limit: 3,
      withCards: true,
    });
    expect(result.current.cards.map((card) => card.occurrence?.uid ?? card.id)).toEqual(['15', 'concert', '18', '22']);
  });

  it('has no cards unless asked, and none from the stream standing in', async () => {
    mocks.fetchSearchPage.mockResolvedValueOnce(page(['a'], null));

    const { result } = renderHook(() => useResourceSearch(query(['music'])));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.cards).toEqual([]);
  });

  it('reads one query once, however often an equal query is passed', async () => {
    mocks.fetchSearchPage.mockResolvedValue(page(['a'], null));
    const { result, rerender } = renderHook(({ tags }) => useResourceSearch(query(tags)), {
      initialProps: { tags: ['music'] },
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    rerender({ tags: ['music'] });
    rerender({ tags: ['music'] });

    expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(1);
  });

  it('asks for the stream’s own order on failure only when told (a preview)', async () => {
    mocks.fetchSearchPage.mockResolvedValue(page(['a'], null));
    const q = query(['music']);
    const { result } = renderHook(() => useResourceSearch(q, { limit: 4, latestOnFailure: true }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(mocks.fetchSearchPage).toHaveBeenCalledWith({ query: q, limit: 4, facets: false, latestOnFailure: true });
  });

  it('starts over from the first page once when Pinakes refuses a cursor, then shows the error', async () => {
    mocks.fetchSearchPage
      .mockResolvedValueOnce(page(['a'], 'stale'))
      .mockRejectedValueOnce(appError(400))
      .mockResolvedValueOnce(page(['a'], 'stale-again'))
      .mockRejectedValueOnce(appError(400));
    const q = query(['music']);
    const { result } = renderHook(() => useResourceSearch(q));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.loadMore());
    await waitFor(() => expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(result.current.loading).toBe(false));
    // Started over past the cache, which still holds the refused cursor
    expect(mocks.fetchSearchPage.mock.calls[2][0]).toEqual({ query: q, limit: 10, facets: false, fresh: true });

    await act(() => result.current.loadMore());
    expect(result.current.error).toBe(notAvailable);
    expect(result.current.hasMore).toBe(false);
    expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(4);
  });

  it('shows a failed first page with a retry that reads it again', async () => {
    mocks.fetchSearchPage.mockRejectedValueOnce(appError(503)).mockResolvedValueOnce(page(['a'], null));
    const { result } = renderHook(() => useResourceSearch(query(['music'])));
    await waitFor(() => expect(result.current.error).toBe(notAvailable));

    act(() => result.current.retry());

    await waitFor(() => expect(result.current.uris).toEqual(['a']));
    expect(result.current.error).toBeNull();
  });

  it.each([
    ['Try again', false],
    ['a search started over after a refused cursor', true],
  ])('reads another query from the cache again after %s', async (_name, isRefusal) => {
    if (isRefusal) {
      mocks.fetchSearchPage.mockResolvedValueOnce(page(['a'], 'stale')).mockRejectedValueOnce(appError(400));
    } else {
      mocks.fetchSearchPage.mockRejectedValueOnce(appError(503));
    }
    mocks.fetchSearchPage.mockResolvedValue(page(['a'], null));
    const { result, rerender } = renderHook(({ tags }) => useResourceSearch(query(tags)), {
      initialProps: { tags: ['music'] },
    });
    if (isRefusal) {
      await waitFor(() => expect(result.current.loading).toBe(false));
      await act(() => result.current.loadMore());
    } else {
      await waitFor(() => expect(result.current.error).toBe(notAvailable));
      act(() => result.current.retry());
    }
    await waitFor(() =>
      expect(mocks.fetchSearchPage).toHaveBeenLastCalledWith(expect.objectContaining({ fresh: true })),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    const asked = mocks.fetchSearchPage.mock.calls.length;

    // Another query, and the first one again: neither was started over
    rerender({ tags: ['video'] });
    await waitFor(() => expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(asked + 1));
    expect(mocks.fetchSearchPage).toHaveBeenLastCalledWith({ query: query(['video']), limit: 10, facets: false });
    await waitFor(() => expect(result.current.loading).toBe(false));
    rerender({ tags: ['music'] });
    await waitFor(() => expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(asked + 2));
    expect(mocks.fetchSearchPage).toHaveBeenLastCalledWith({ query: query(['music']), limit: 10, facets: false });
  });

  it('says a failed read in the interface’s words, never the error’s own message, and again after a language change', async () => {
    mocks.fetchSearchPage.mockRejectedValueOnce(appError(503));
    const { result, rerender } = renderHook(() => useResourceSearch(query(['music'])));
    await waitFor(() => expect(result.current.error).toBe(notAvailable));

    switchTestTranslationsToSpanish();
    rerender();
    expect(result.current.error).toBe(spanish.useResourceSearch.searchingExternalResourcesIsNotAvailable);
    expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(1);
  });

  it('says a throttled read as too many requests', async () => {
    mocks.fetchSearchPage.mockRejectedValueOnce(
      new AppError({
        category: ErrorCategory.RateLimit,
        code: RateLimitErrorCode.RATE_LIMITED,
        message: 'Pinakes answered 429',
        service: ErrorService.Pinakes,
        operation: 'search',
        context: { statusCode: 429 },
      }),
    );
    const { result } = renderHook(() => useResourceSearch(query(['music'])));

    await waitFor(() => expect(result.current.error).toBe(english.ActionErrors.rateLimited));
  });

  it('says a refused read (a validation failure) as the search not being available, not a form’s words', async () => {
    mocks.fetchSearchPage.mockRejectedValueOnce(
      new AppError({
        category: ErrorCategory.Validation,
        code: ValidationErrorCode.INVALID_INPUT,
        message: 'Too many tags for the stream',
        service: ErrorService.Nexus,
        operation: 'fetchStream',
      }),
    );
    const { result } = renderHook(() => useResourceSearch(query(['music'])));

    await waitFor(() => expect(result.current.error).toBe(notAvailable));
  });

  it('says a failed read of a next page in the interface’s words', async () => {
    mocks.fetchSearchPage.mockResolvedValueOnce(page(['a'], 'c2')).mockRejectedValueOnce(appError(503));
    const { result } = renderHook(() => useResourceSearch(query(['music'])));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.loadMore());
    expect(result.current).toMatchObject({ uris: ['a'], error: notAvailable, hasMore: false });
  });

  it('says so when no source can answer the query', async () => {
    mocks.fetchSearchPage.mockResolvedValueOnce({ source: 'unavailable', uris: [], next: null });
    const { result, rerender } = renderHook(() => useResourceSearch(query(['music'])));

    await waitFor(() => expect(result.current.error).toBe(notAvailable));
    expect(result.current.hasMore).toBe(false);
    expect(result.current.unavailable).toBe(true);
    switchTestTranslationsToSpanish();
    rerender();
    expect(result.current.error).toBe(spanish.useResourceSearch.searchingExternalResourcesIsNotAvailable);
  });

  it('drops a page that comes back for an older query', async () => {
    let resolveOld: (value: unknown) => void = () => {};
    mocks.fetchSearchPage
      .mockReturnValueOnce(new Promise((resolve) => (resolveOld = resolve)))
      .mockResolvedValueOnce(page(['video'], null));
    const { result, rerender } = renderHook(({ tags }) => useResourceSearch(query(tags)), {
      initialProps: { tags: ['music'] },
    });
    await waitFor(() => expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(1));
    rerender({ tags: ['video'] });
    await waitFor(() => expect(result.current.uris).toEqual(['video']));

    resolveOld(page(['music'], null));
    await act(async () => {});
    expect(result.current.uris).toEqual(['video']);
  });

  describe('a query left and come back to', () => {
    type TAnswer = ReturnType<typeof Promise.withResolvers<ReturnType<typeof page>>>;

    /** Music with its second page on its way, then video, then music again with its new first page read. */
    async function comeBackWithAPageOnItsWay(oldPage: TAnswer) {
      mocks.fetchSearchPage
        .mockResolvedValueOnce(page(['a', 'b'], 'old-2'))
        .mockReturnValueOnce(oldPage.promise)
        .mockResolvedValueOnce(page(['video'], null))
        .mockResolvedValueOnce(page(['c', 'd'], 'new-2'));
      const view = renderHook(({ tags }) => useResourceSearch(query(tags)), { initialProps: { tags: ['music'] } });
      await waitFor(() => expect(view.result.current.uris).toEqual(['a', 'b']));
      act(() => void view.result.current.loadMore());
      await waitFor(() => expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(2));
      view.rerender({ tags: ['video'] });
      await waitFor(() => expect(view.result.current.uris).toEqual(['video']));
      view.rerender({ tags: ['music'] });
      await waitFor(() => expect(view.result.current.uris).toEqual(['c', 'd']));
      return view;
    }

    it('drops a next page of the read it left, and goes on from its new first page', async () => {
      const oldPage: TAnswer = Promise.withResolvers();
      const { result } = await comeBackWithAPageOnItsWay(oldPage);

      await act(async () => oldPage.resolve(page(['x', 'y'], 'old-5')));
      expect(result.current.uris).toEqual(['c', 'd']);
      expect(result.current.loadingMore).toBe(false);

      mocks.fetchSearchPage.mockResolvedValueOnce(page(['e'], null));
      await act(() => result.current.loadMore());
      expect(mocks.fetchSearchPage).toHaveBeenLastCalledWith({
        query: query(['music']),
        cursor: { source: 'pinakes', cursor: 'new-2' },
        limit: 10,
      });
      expect(result.current.uris).toEqual(['c', 'd', 'e']);
    });

    it('drops it also before the new first page is read, after a filter changed and changed back at once', async () => {
      const oldPage: TAnswer = Promise.withResolvers();
      const newFirstPage: TAnswer = Promise.withResolvers();
      mocks.fetchSearchPage
        .mockResolvedValueOnce(page(['a', 'b'], 'old-2'))
        .mockReturnValueOnce(oldPage.promise)
        .mockReturnValueOnce(newFirstPage.promise);
      const { result, rerender } = renderHook(({ tags }) => useResourceSearch(query(tags)), {
        initialProps: { tags: ['music'] },
      });
      await waitFor(() => expect(result.current.uris).toEqual(['a', 'b']));
      act(() => void result.current.loadMore());
      await waitFor(() => expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(2));
      // Video is never asked: music is back before the search is still
      rerender({ tags: ['video'] });
      rerender({ tags: ['music'] });
      await waitFor(() => expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(3));
      // The rows read so far stay until the new first page, without the next page's spinner: that read was left
      expect(result.current).toMatchObject({ uris: ['a', 'b'], loadingMore: false });

      await act(async () => oldPage.resolve(page(['x', 'y'], 'old-3')));
      expect(result.current).toMatchObject({ uris: ['a', 'b'], loadingMore: false });
      // Nothing to go on from before the new first page: not the cursor of the read it left
      await act(() => result.current.loadMore());
      expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(3);

      await act(async () => newFirstPage.resolve(page(['c', 'd'], 'new-2')));
      expect(result.current).toMatchObject({ uris: ['c', 'd'], loadingMore: false, hasMore: true });
    });

    it('keeps the next page it is reading while one of the read it left comes back', async () => {
      const oldPage: TAnswer = Promise.withResolvers();
      const newPage: TAnswer = Promise.withResolvers();
      const { result } = await comeBackWithAPageOnItsWay(oldPage);
      mocks.fetchSearchPage.mockReturnValueOnce(newPage.promise);
      act(() => void result.current.loadMore());
      await waitFor(() => expect(result.current.loadingMore).toBe(true));
      const asked = mocks.fetchSearchPage.mock.calls.length;

      await act(async () => oldPage.resolve(page(['x', 'y'], 'old-5')));
      // Still the one read: a second press asks nothing
      await act(() => result.current.loadMore());
      expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(asked);
      expect(result.current).toMatchObject({ uris: ['c', 'd'], loadingMore: true });

      await act(async () => newPage.resolve(page(['e'], null)));
      expect(result.current).toMatchObject({ uris: ['c', 'd', 'e'], loadingMore: false, hasMore: false });
    });

    it('does not start over for a next page refused to the read it left', async () => {
      const oldPage: TAnswer = Promise.withResolvers();
      const { result } = await comeBackWithAPageOnItsWay(oldPage);
      const asked = mocks.fetchSearchPage.mock.calls.length;

      await act(async () => oldPage.reject(appError(400)));
      await act(async () => {});
      expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(asked);
      expect(result.current).toMatchObject({ uris: ['c', 'd'], loading: false, error: null, hasMore: true });
    });

    it('drops a first page of the read it left', async () => {
      const oldPage: TAnswer = Promise.withResolvers();
      const newPage: TAnswer = Promise.withResolvers();
      mocks.fetchSearchPage
        .mockReturnValueOnce(oldPage.promise)
        .mockResolvedValueOnce(page(['video'], null))
        .mockReturnValueOnce(newPage.promise);
      const { result, rerender } = renderHook(({ tags }) => useResourceSearch(query(tags)), {
        initialProps: { tags: ['music'] },
      });
      await waitFor(() => expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(1));
      rerender({ tags: ['video'] });
      await waitFor(() => expect(result.current.uris).toEqual(['video']));
      rerender({ tags: ['music'] });
      await waitFor(() => expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(3));

      await act(async () => oldPage.resolve(page(['x', 'y'], 'old-2')));
      expect(result.current).toMatchObject({ uris: [], loading: true });

      await act(async () => newPage.resolve(page(['c', 'd'], 'new-2')));
      expect(result.current).toMatchObject({ uris: ['c', 'd'], loading: false });
    });
  });

  it('reads nothing without a query', () => {
    const { result } = renderHook(() => useResourceSearch(null));

    expect(mocks.fetchSearchPage).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ uris: [], loading: false, hasMore: false });
  });

  it('carries returned cards across the first page and loadMore', async () => {
    const cardA = { id: '1', uri: 'https://example.com/a' };
    const cardB = { id: '2', uri: 'https://example.com/b' };
    mocks.fetchSearchPage
      .mockResolvedValueOnce(page(['https://example.com/a'], 'c2', { cardsByUri: { 'https://example.com/a': cardA } }))
      .mockResolvedValueOnce(page(['https://example.com/b'], null, { cardsByUri: { 'https://example.com/b': cardB } }));

    const { result } = renderHook(() => useResourceSearch(query(['music'])));

    await waitFor(() => expect(result.current.cardsByUri).toEqual({ 'https://example.com/a': cardA }));
    await act(() => result.current.loadMore());
    expect(result.current.cardsByUri).toEqual({
      'https://example.com/a': cardA,
      'https://example.com/b': cardB,
    });
  });

  it('starts over with Try again of another search on the page only when Pinakes did not answer it', async () => {
    const answers: Record<string, unknown> = {
      failed: appError(503),
      streamed: page(['b'], null, { source: 'nexus' }),
      answered: page(['c'], null),
    };
    mocks.fetchSearchPage.mockImplementation(async ({ query: { input } }: { query: TResourceQuery }) => {
      const answer = input.kind === 'tags' ? answers[input.tags[0]] : null;
      if (answer instanceof AppError) throw answer;
      return answer;
    });
    const [list, streamed, answered] = ['failed', 'streamed', 'answered'].map((tag) => {
      const q = query([tag]);
      return renderHook(() => useResourceSearch(q)).result;
    });
    await waitFor(() =>
      expect([list, streamed, answered].map((read) => read.current.loading)).toEqual([false, false, false]),
    );
    expect(list.current.error).toBe(notAvailable);

    mocks.fetchSearchPage.mockClear();
    answers.failed = page(['a'], null);
    answers.streamed = page(['b2'], null);
    act(() => list.current.retry());

    await waitFor(() => expect(list.current.uris).toEqual(['a']));
    await waitFor(() => expect(streamed.current.uris).toEqual(['b2']));
    expect(answered.current).toMatchObject({ uris: ['c'], loading: false });
    // Each once, past the cache
    expect(
      mocks.fetchSearchPage.mock.calls.map(([{ query: asked, fresh }]) => [asked.input.tags[0], fresh]).sort(),
    ).toEqual([
      ['failed', true],
      ['streamed', true],
    ]);
  });
});
