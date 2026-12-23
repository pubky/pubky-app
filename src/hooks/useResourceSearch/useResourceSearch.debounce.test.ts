import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PINAKES_SEARCH_DEBOUNCE_MS } from '@/config/pinakes';
import { AppError } from '@/libs/error/error';
import { ClientErrorCode, ServerErrorCode } from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import type { TResourceQuery } from '@/pipes/resource/resource.search';
import english from '../../../messages/en-US.json';
import { useResourceSearch } from './useResourceSearch';

// The schedule itself, with the real `PINAKES_SEARCH_DEBOUNCE_MS` (the hook's other tests set it to 0)
const mocks = vi.hoisted(() => ({ fetchSearchPage: vi.fn() }));
vi.mock('@/controllers/resource/resource', () => ({ ResourceController: { fetchSearchPage: mocks.fetchSearchPage } }));

const query = (tags: string[]): TResourceQuery => ({
  input: { kind: 'tags', tags },
  sort: 'activity',
  reach: 'all',
  viewer: null,
  collapse: true,
});
const page = (uris: string[], cursor: string | null) => ({
  source: 'pinakes',
  uris,
  next: cursor ? { source: 'pinakes', cursor } : null,
});
const refused = () =>
  new AppError({
    category: ErrorCategory.Client,
    code: ClientErrorCode.BAD_REQUEST,
    message: 'Pinakes answered 400',
    service: ErrorService.Pinakes,
    operation: 'search',
    context: { statusCode: 400 },
  });
const failed = () =>
  new AppError({
    category: ErrorCategory.Server,
    code: ServerErrorCode.SERVICE_UNAVAILABLE,
    message: 'Pinakes answered 503',
    service: ErrorService.Pinakes,
    operation: 'search',
    context: { statusCode: 503 },
  });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('useResourceSearch: the debounce', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.fetchSearchPage.mockReset();
    mocks.fetchSearchPage.mockResolvedValue(page(['a'], null));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks a query once it has been still for the debounce, not before', async () => {
    const { result } = renderHook(() => useResourceSearch(query(['music'])));
    expect(result.current.loading).toBe(true);

    await wait(PINAKES_SEARCH_DEBOUNCE_MS - 1);
    expect(mocks.fetchSearchPage).not.toHaveBeenCalled();

    await wait(1);
    expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(1);
    expect(mocks.fetchSearchPage).toHaveBeenCalledWith({ query: query(['music']), limit: 10, facets: false });
    expect(result.current).toMatchObject({ uris: ['a'], loading: false });
  });

  it('asks only the query that stays: each change starts the wait over', async () => {
    const { rerender } = renderHook(({ tags }) => useResourceSearch(query(tags)), {
      initialProps: { tags: ['music'] },
    });
    await wait(PINAKES_SEARCH_DEBOUNCE_MS - 1);
    rerender({ tags: ['music', 'jazz'] });
    await wait(PINAKES_SEARCH_DEBOUNCE_MS - 1);
    rerender({ tags: ['jazz'] });
    await wait(PINAKES_SEARCH_DEBOUNCE_MS - 1);
    expect(mocks.fetchSearchPage).not.toHaveBeenCalled();

    await wait(1);
    expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(1);
    expect(mocks.fetchSearchPage).toHaveBeenCalledWith({ query: query(['jazz']), limit: 10, facets: false });
  });

  it('asks nothing once the list is gone or the query is', async () => {
    const { rerender, unmount } = renderHook(({ tags }) => useResourceSearch(tags ? query(tags) : null), {
      initialProps: { tags: ['music'] as string[] | null },
    });
    rerender({ tags: null });
    await wait(PINAKES_SEARCH_DEBOUNCE_MS * 2);
    expect(mocks.fetchSearchPage).not.toHaveBeenCalled();

    rerender({ tags: ['jazz'] });
    unmount();
    await wait(PINAKES_SEARCH_DEBOUNCE_MS * 2);
    expect(mocks.fetchSearchPage).not.toHaveBeenCalled();
  });

  it('starts a search over after a refused next page the debounce later, not at once, past the cache', async () => {
    mocks.fetchSearchPage
      .mockReset()
      .mockResolvedValueOnce(page(['a'], 'stale'))
      .mockRejectedValueOnce(refused())
      .mockResolvedValue(page(['a', 'b'], null));
    const { result } = renderHook(() => useResourceSearch(query(['music'])));
    await wait(PINAKES_SEARCH_DEBOUNCE_MS);

    await act(() => result.current.loadMore());
    expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(2);
    expect(result.current.loading).toBe(true);
    await wait(PINAKES_SEARCH_DEBOUNCE_MS - 1);
    expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(2);

    await wait(1);
    expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(3);
    expect(mocks.fetchSearchPage).toHaveBeenLastCalledWith({
      query: query(['music']),
      limit: 10,
      facets: false,
      fresh: true,
    });
    expect(result.current).toMatchObject({ uris: ['a', 'b'], loading: false, error: null });
  });

  it('reads a failed first page again the debounce after Try again', async () => {
    mocks.fetchSearchPage
      .mockReset()
      .mockRejectedValueOnce(failed())
      .mockResolvedValue(page(['a'], null));
    const { result } = renderHook(() => useResourceSearch(query(['music'])));
    await wait(PINAKES_SEARCH_DEBOUNCE_MS);
    expect(result.current.error).toBe(english.useResourceSearch.searchingExternalResourcesIsNotAvailable);

    act(() => result.current.retry());
    await wait(PINAKES_SEARCH_DEBOUNCE_MS - 1);
    expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(1);
    await wait(1);
    expect(mocks.fetchSearchPage).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({ uris: ['a'], error: null });
  });
});
