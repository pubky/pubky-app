import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SearchCriteria } from '@/hooks/useSearchCriteria/useSearchCriteria';
import { CONTENT, type ContentType } from '@/stores/home/home.types';
import { useSearchStore } from '@/stores/search/search.store';
import { useVisualResourceSearch } from './useVisualResourceSearch';

const mocks = vi.hoisted(() => ({
  criteria: { mode: 'tags', tags: ['bitcoin'] } as SearchCriteria,
  hasFilters: false,
  isVisualActive: true,
  pinakes: true,
  home: { content: 'all' as ContentType },
}));

vi.mock('@/hooks/useSearchCriteria/useSearchCriteria', () => ({ useSearchCriteria: () => mocks.criteria }));
vi.mock('@/hooks/useResourceSearchFilters/useResourceSearchFilters', () => ({
  useResourceSearchFilters: () => ({ hasFilters: mocks.hasFilters }),
}));
vi.mock('@/hooks/useFeedLayoutResolution/useFeedLayoutResolution', () => ({
  useFeedLayoutResolution: () => ({ isVisualActive: mocks.isVisualActive }),
}));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => mocks.pinakes,
}));
vi.mock('@/stores/home/home.store', () => ({
  useHomeStore: (selector: (state: typeof mocks.home) => unknown) => selector(mocks.home),
}));

const BITCOIN: SearchCriteria = { mode: 'tags', tags: ['bitcoin'] };
const NOSTR: SearchCriteria = { mode: 'content', query: 'nostr' };
const kept = () => useSearchStore.getState().visualResourceSearch;

/** A search opened under Visual with a filter, which opened the tab, then its last filter reset. */
function keepAList(options?: Parameters<typeof useVisualResourceSearch>[0]) {
  mocks.hasFilters = true;
  mocks.home.content = CONTENT.RESOURCES;
  const view = renderHook(() => useVisualResourceSearch(options));
  mocks.hasFilters = false;
  view.rerender();
  return view;
}

describe('useVisualResourceSearch', () => {
  beforeEach(() => {
    mocks.criteria = BITCOIN;
    mocks.hasFilters = false;
    mocks.isVisualActive = true;
    mocks.pinakes = true;
    mocks.home.content = CONTENT.ALL;
    useSearchStore.getState().reset();
  });

  it('lists a search whose URL carries External resources filters, whatever the Content, and keeps that search', () => {
    mocks.hasFilters = true;
    const { result } = renderHook(() => useVisualResourceSearch());

    expect(result.current).toBe(true);
    expect(kept()).toBe(JSON.stringify(BITCOIN));
  });

  it('goes on listing that search when its last filter is reset, until another Content is picked', () => {
    const { result, rerender } = keepAList();
    expect(result.current).toBe(true);
    expect(kept()).toBe(JSON.stringify(BITCOIN));

    mocks.home.content = CONTENT.IMAGES;
    rerender();
    expect(result.current).toBe(false);
    expect(kept()).toBeNull();

    // Back on External resources by another way (a layout that has the tab): not that list again
    mocks.home.content = CONTENT.RESOURCES;
    rerender();
    expect(result.current).toBe(false);
  });

  it.each([
    ['a tag search', BITCOIN],
    ['a full-text search', NOSTR],
  ])('lists nothing for %s with no filter, whatever External resources Content is stored', (_name, criteria) => {
    mocks.criteria = criteria;
    mocks.home.content = CONTENT.RESOURCES;
    const { result } = renderHook(() => useVisualResourceSearch());

    expect(result.current).toBe(false);
    expect(kept()).toBeNull();
  });

  it('forgets the list with another search, and does not list the first one come back to', () => {
    const { result, rerender } = keepAList();

    mocks.criteria = NOSTR;
    rerender();
    expect(result.current).toBe(false);
    expect(kept()).toBeNull();

    mocks.criteria = BITCOIN;
    rerender();
    expect(result.current).toBe(false);
  });

  it('forgets the list when the Visual layout is left', () => {
    const { result, rerender } = keepAList();

    mocks.isVisualActive = false;
    rerender();
    expect(result.current).toBe(false);
    expect(kept()).toBeNull();

    mocks.isVisualActive = true;
    rerender();
    expect(result.current).toBe(false);
  });

  it('forgets the list when the page goes away, not when a panel does', () => {
    const page = keepAList({ forgetOnUnmount: true });
    // A drawer opened and closed: the page's list stays
    const panel = renderHook(() => useVisualResourceSearch());
    panel.unmount();
    page.rerender();
    expect(page.result.current).toBe(true);
    expect(kept()).toBe(JSON.stringify(BITCOIN));

    page.unmount();
    expect(kept()).toBeNull();
    // The same search opened again, the Content still External resources: a search of its own
    expect(renderHook(() => useVisualResourceSearch({ forgetOnUnmount: true })).result.current).toBe(false);
  });

  it('gives the page and its filter panel one answer', () => {
    const page = keepAList();
    // Mounted later, as a drawer is: the same search, kept
    const panel = renderHook(() => useVisualResourceSearch());
    expect([page.result.current, panel.result.current]).toEqual([true, true]);

    mocks.criteria = NOSTR;
    page.rerender();
    panel.rerender();
    expect([page.result.current, panel.result.current]).toEqual([false, false]);
  });

  it('lists nothing without Pinakes, nor outside the Visual layout, whose feed has the tab', () => {
    mocks.hasFilters = true;
    mocks.home.content = CONTENT.RESOURCES;
    mocks.pinakes = false;
    expect(renderHook(() => useVisualResourceSearch()).result.current).toBe(false);

    mocks.pinakes = true;
    mocks.isVisualActive = false;
    expect(renderHook(() => useVisualResourceSearch()).result.current).toBe(false);
    expect(kept()).toBeNull();
  });

  it('keeps the search for the session only: a reload starts without one', () => {
    keepAList();
    expect(kept()).not.toBeNull();

    const stored = useSearchStore.persist.getOptions().partialize?.(useSearchStore.getState());
    expect(stored).not.toHaveProperty('visualResourceSearch');
  });
});
