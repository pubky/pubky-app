import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customFeedFormDefaults, withPageResourceFilters } from '@/hooks/useCustomFeedForm/useCustomFeedForm.types';
import { pickResourceKind, useResourceSearchFilters } from '@/hooks/useResourceSearchFilters/useResourceSearchFilters';
import { useSearchResourceQuery } from '@/hooks/useSearchResourceQuery/useSearchResourceQuery';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import {
  buildResourceSearchParams,
  getResourceEventRange,
  getResourceTypesQuery,
  type TResourceQuery,
} from '@/pipes/resource/resource.search';
import type { TPinakesTypeFacet } from '@/services/pinakes/pinakes.types';
import { useCustomResourceFeedStore } from '@/stores/customResourceFeed/customResourceFeed.store';
import { useCustomResourceFeed, useSeedCustomResourceFeed } from './useCustomResourceFeed';

// The URL Next reports: the address bar's once Next has taken a `history.replaceState` in (`reportUrl`)
const nav = vi.hoisted(() => ({ search: '', pathname: '/' }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => nav.pathname,
}));
// The feed's row is the caller's: the hooks never read the table for it again
const readFeedRow = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/useCustomFeed/useCustomFeed', () => ({ useCustomFeed: readFeedRow }));
// The feed's search as the list sends it to Pinakes; the index's types are not read (Pinakes failed)
// unless a case answers them (`index.read`)
const NOT_READ = { typeFacets: null as TPinakesTypeFacet[] | null, loading: false };
const index = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/hooks/useResourceSearch/useResourceSearch', () => ({
  useResourceSearch: (query: TResourceQuery | null, options?: object) => index.read(query, options),
}));
beforeEach(() => {
  index.read.mockReset().mockReturnValue(NOT_READ);
});
vi.mock('@/hooks/usePinakesCard/usePinakesCard', () => ({ usePinakesCard: () => ({ data: undefined }) }));
// Whether a Pinakes is configured; on unless a case turns it off
const pinakes = vi.hoisted(() => ({ configured: true }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => pinakes.configured,
}));
vi.mock('@/hooks/useSearchCriteria/useSearchCriteria', () => ({ useSearchCriteria: () => ({ mode: 'none' }) }));
vi.mock('@/hooks/useSearchReach/useSearchReach', () => ({ useSearchReach: () => ({ reach: 'all' }) }));

const FEED: FeedModelSchema = {
  id: 'feed-1',
  name: 'Zürich this week',
  tags: ['concert'],
  domain_tags: [],
  reach: 'following',
  sort: 'recent',
  content: null,
  layout: 'columns',
  target: 'resources',
  resource_types: ['Event'],
  resource_filters: { when: 'week', near: '47.37,8.54', radius: '25', place: 'Zürich Altstadt' },
  created_at: 0,
  updated_at: 0,
};
const RECIPES: FeedModelSchema = {
  ...FEED,
  id: 'feed-2',
  resource_types: ['Recipe'],
  resource_filters: { ingredients: 'crème fraîche,eggs,flour' },
};

/** Opens `path` as the page's URL, as Next reports it. */
const open = (path: string) => {
  window.history.replaceState(null, '', path);
  nav.search = window.location.search;
  nav.pathname = window.location.pathname;
};
/** Next takes the address bar in, as it does a `history.replaceState`. */
const reportUrl = () => {
  nav.search = window.location.search;
};
const addressBar = () => new URLSearchParams(window.location.search);

/** The feed's page: the list seeds the URL, the panel reads whether it is ready. */
const renderPage = (feed: FeedModelSchema = FEED) =>
  renderHook(() => {
    useSeedCustomResourceFeed(feed);
    return useCustomResourceFeed(feed);
  });

/** The feed's page as the viewer uses it: the list, the panel's filters and the search Pinakes gets. */
const renderFeedPage = (feed: FeedModelSchema = FEED) =>
  renderHook(() => {
    useSeedCustomResourceFeed(feed);
    const { feed: search, isReady } = useCustomResourceFeed(feed);
    return {
      isReady,
      filters: useResourceSearchFilters(search?.retainedSearch),
      query: useSearchResourceQuery({ feed: search ?? undefined }).query,
    };
  });

describe('useSeedCustomResourceFeed and useCustomResourceFeed', () => {
  afterEach(() => {
    vi.useRealTimers();
    open('/');
  });

  it('opens a feed with its saved types and filters in the URL, and is ready once Next reports them', () => {
    open('/feed/feed-1');
    const { result, rerender } = renderPage();

    expect(window.location.search).toBe(
      '?kind=event&sort=recent&when=week&near=47.37%2C8.54&place=Z%C3%BCrich+Altstadt&radius=25',
    );
    // Written, but not yet the URL Next reports: nothing is searched
    rerender();
    expect(result.current.isReady).toBe(false);

    reportUrl();
    rerender();
    expect(result.current).toEqual({
      // Its saved type and filters are what it lists: only Pinakes applies them (`needsIndex`)
      feed: { tags: ['concert'], reach: 'following', sort: 'recent', needsIndex: true },
      isReady: true,
    });
  });

  it('is ready with the feed’s own sort and reach, which a feed created on its page starts with', () => {
    const popular: FeedModelSchema = { ...FEED, sort: 'popularity' };
    open('/feed/feed-1');
    const { rerender } = renderPage(popular);
    expect(useCustomResourceFeedStore.getState().readyFeedSort).toBeNull();

    reportUrl();
    rerender();
    expect(useCustomResourceFeedStore.getState()).toMatchObject({
      readyFeedId: 'feed-1',
      readyFeedSort: 'popularity',
      readyFeedSource: { reach: 'following' },
    });
  });

  it('is ready however Next spells the URL it reports', () => {
    open('/feed/feed-1');
    const { result, rerender } = renderPage();

    nav.search = '?place=Z%C3%BCrich%20Altstadt&radius=25&near=47.37,8.54&when=week&sort=recent&kind=event';
    rerender();
    expect(result.current.isReady).toBe(true);
  });

  it('seeds a list of ingredients, and is ready once Next reports it', () => {
    open('/feed/feed-2');
    const { result, rerender } = renderPage(RECIPES);

    expect(addressBar().get('kind')).toBe('recipe');
    expect(addressBar().get('ingredient')).toBe('crème fraîche,eggs,flour');
    expect(result.current.isReady).toBe(false);

    reportUrl();
    rerender();
    expect(result.current.isReady).toBe(true);
  });

  it('keeps a shared link’s filters over the saved ones', () => {
    open('/feed/feed-1?when=today&x=1');
    const { result, rerender } = renderPage();

    const params = addressBar();
    expect(params.get('when')).toBe('today');
    expect(params.get('near')).toBe('47.37,8.54');
    expect(params.get('place')).toBe('Zürich Altstadt');
    expect(params.get('x')).toBe('1');
    expect(result.current.isReady).toBe(false);

    reportUrl();
    rerender();
    expect(result.current.isReady).toBe(true);
    expect(addressBar().get('when')).toBe('today');
  });

  it('waits only for the filters, whatever else the URL repeats', () => {
    open('/feed/feed-1?x=a&x=b');
    const { result, rerender } = renderPage();
    expect(result.current.isReady).toBe(false);

    reportUrl();
    rerender();
    expect(result.current.isReady).toBe(true);
    expect(addressBar().getAll('x')).toEqual(['a', 'b']);
  });

  it('is ready at once when the URL already holds every saved filter', () => {
    open('/feed/feed-1?kind=event&sort=recent&when=week&near=47.37,8.54&radius=25&place=Z%C3%BCrich%20Altstadt');
    const { result } = renderPage();

    expect(result.current.isReady).toBe(true);
  });

  it('leaves the filters the viewer cleared cleared, and seeds them again when the feed opens again', () => {
    open('/feed/feed-1');
    const page = renderFeedPage();
    reportUrl();
    page.rerender();
    expect(page.result.current.isReady).toBe(true);

    // The panel keeps each saved one it clears as an empty parameter
    act(() => page.result.current.filters.clearFilters());
    reportUrl();
    page.rerender();
    expect(window.location.search).toBe('?kind=&sort=&when=&near=&place=&radius=');
    expect(page.result.current.isReady).toBe(true);

    page.unmount();
    open('/feed/feed-1');
    renderPage();
    expect(addressBar().get('when')).toBe('week');
  });

  it('seeds the saved filters again when a navigation on the same feed drops them (a press on its own tab)', () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 12, 10), toFake: ['Date'] });
    open('/feed/feed-1');
    const page = renderFeedPage();
    reportUrl();
    page.rerender();
    expect(page.result.current.isReady).toBe(true);
    // A filter the viewer cleared, kept as empty
    act(() => page.result.current.filters.setFilters({ when: 'upcoming' }));
    reportUrl();
    page.rerender();
    expect(addressBar().get('when')).toBe('');

    // The feed's own tab links to its bare path: Next keeps the page mounted and reports no search
    act(() => open('/feed/feed-1'));
    page.rerender();
    // The feed opened again: its saved filters are written again, and nothing is searched without them
    expect(window.location.search).toBe(
      '?kind=event&sort=recent&when=week&near=47.37%2C8.54&place=Z%C3%BCrich+Altstadt&radius=25',
    );
    expect(page.result.current.isReady).toBe(false);

    reportUrl();
    page.rerender();
    expect(page.result.current.isReady).toBe(true);
    expect(useCustomResourceFeedStore.getState()).toMatchObject({
      readyFeedId: 'feed-1',
      savedParams: ['kind', 'when', 'near', 'radius', 'place', 'sort'],
    });
    expect(page.result.current.query).toMatchObject({
      types: ['Event'],
      ...getResourceEventRange('week', new Date()),
      near: { lat: 47.37, lon: 8.54 },
      radiusKm: 25,
    });
  });

  it('leaves the URL of a post opened over the feed alone and keeps the last active feed filters', () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 12, 10), toFake: ['Date'] });
    open('/feed/feed-1');
    const page = renderFeedPage();
    reportUrl();
    page.rerender();
    expect(page.result.current.isReady).toBe(true);

    // Edit a filter on the panel before opening the post overlay
    act(() => page.result.current.filters.setFilters({ when: 'today' }));
    reportUrl();
    page.rerender();
    const expectedQuery = {
      types: ['Event'],
      ...getResourceEventRange('today', new Date()),
      near: { lat: 47.37, lon: 8.54 },
      radiusKm: 25,
    };
    expect(page.result.current.query).toMatchObject(expectedQuery);

    act(() => open('/post/author/post-1'));
    page.rerender();
    expect(window.location.pathname + window.location.search).toBe('/post/author/post-1');
    expect(page.result.current.isReady).toBe(true);
    expect(page.result.current.query).toMatchObject(expectedQuery);
    expect(page.result.current.filters.filters).toMatchObject({
      kind: 'event',
      when: 'today',
      near: { lat: 47.37, lon: 8.54 },
      radius: 25,
    });
  });

  it('keeps a saved filter the viewer set back to its default cleared on a reload, and a value set again', () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 12, 10), toFake: ['Date'] });
    open('/feed/feed-1');
    const page = renderFeedPage();
    reportUrl();
    page.rerender();
    expect(page.result.current.isReady).toBe(true);

    // When: Upcoming, the default, stays in the URL as empty
    act(() => page.result.current.filters.setFilters({ when: 'upcoming', dateFrom: null, dateTo: null }));
    expect(window.location.search).toBe(
      '?kind=event&sort=recent&when=&near=47.37%2C8.54&place=Z%C3%BCrich+Altstadt&radius=25',
    );

    // A reload (Back, a copied link) opens the same URL: the saved This week does not come back
    reportUrl();
    page.unmount();
    const reloaded = renderFeedPage();
    expect(addressBar().get('when')).toBe('');
    expect(reloaded.result.current.isReady).toBe(true);
    expect(reloaded.result.current.filters.filters.when).toBeNull();
    expect(reloaded.result.current.query).toMatchObject({ types: ['Event'], from: 'now', near: { lat: 47.37 } });
    expect(reloaded.result.current.query).not.toHaveProperty('to');

    act(() => reloaded.result.current.filters.setFilters({ when: 'today' }));
    expect(addressBar().get('when')).toBe('today');
    reportUrl();
    reloaded.unmount();
    expect(renderFeedPage().result.current.query).toMatchObject(getResourceEventRange('today', new Date()));
  });

  it('keeps All kinds after a reload when the viewer cleared the saved kind, with none of its filters', () => {
    open('/feed/feed-1');
    const page = renderFeedPage();
    reportUrl();
    page.rerender();

    const { filters, setFilters } = page.result.current.filters;
    act(() => setFilters(pickResourceKind(filters, null)));
    // The saved 25 km is cleared with the point, as the rest of Where; the order stays, the feed's own
    const cleared = '?kind=&sort=recent&when=&near=&place=&radius=';
    expect(window.location.search).toBe(cleared);

    reportUrl();
    page.unmount();
    const reloaded = renderFeedPage();
    expect(window.location.search).toBe(cleared);
    expect(reloaded.result.current.isReady).toBe(true);
    expect(reloaded.result.current.filters.filters).toMatchObject({ kind: null, when: null, near: null });
    for (const name of ['types', 'from', 'to', 'near']) expect(reloaded.result.current.query).not.toHaveProperty(name);

    // Picked again, the kind replaces the empty one; its cleared filters stay cleared
    act(() => reloaded.result.current.filters.setFilters({ kind: 'event' }));
    reportUrl();
    reloaded.unmount();
    const again = renderFeedPage();
    expect(window.location.search).toBe('?kind=event&sort=recent&when=&near=&place=&radius=');
    expect(again.result.current.query).toMatchObject({ types: ['Event'], from: 'now' });
    expect(again.result.current.query).not.toHaveProperty('near');
  });

  it('keeps the saved filters a link of another kind left out cleared once the feed’s kind is picked again', () => {
    open('/feed/feed-1?kind=place');
    const page = renderFeedPage();
    expect(window.location.search).toBe(
      '?kind=place&sort=recent&when=&near=47.37%2C8.54&place=Z%C3%BCrich+Altstadt&radius=25',
    );
    reportUrl();
    page.rerender();

    const { filters, setFilters } = page.result.current.filters;
    act(() => setFilters(pickResourceKind(filters, 'event')));
    reportUrl();
    page.unmount();
    const reloaded = renderFeedPage();
    expect(addressBar().get('kind')).toBe('event');
    expect(addressBar().get('when')).toBe('');
    expect(reloaded.result.current.filters.filters.when).toBeNull();
  });

  it('deletes a filter at its default off a custom feed’s page (Search, Home): no empty parameter', () => {
    open('/home?kind=event&when=month');
    const { result } = renderHook(() => useResourceSearchFilters());

    act(() => result.current.setFilters({ when: 'upcoming' }));
    expect(window.location.search).toBe('?kind=event');
    act(() => result.current.setFilters(pickResourceKind(result.current.filters, null)));
    expect(window.location.search).toBe('');
  });

  it('waits for the next feed’s own filters when the page moves to another feed', () => {
    // A feed with nothing saved is ready at once, with an empty URL
    const plain: FeedModelSchema = { ...RECIPES, resource_types: null, resource_filters: null };
    open('/feed/feed-2');
    const { result, rerender } = renderHook(
      ({ feed }) => {
        useSeedCustomResourceFeed(feed);
        return useCustomResourceFeed(feed);
      },
      { initialProps: { feed: plain } },
    );
    expect(result.current.isReady).toBe(true);
    open('/feed/feed-1');
    rerender({ feed: FEED });
    expect(addressBar().get('place')).toBe('Zürich Altstadt');
    expect(result.current.isReady).toBe(false);

    reportUrl();
    rerender({ feed: FEED });
    expect(result.current.isReady).toBe(true);
  });

  it('waits for Next when the page mounts again over a URL it already wrote (Strict Mode)', () => {
    open('/feed/feed-1');
    const first = renderPage();
    expect(first.result.current.isReady).toBe(false);
    first.unmount();

    const { result, rerender } = renderPage();
    expect(addressBar().get('place')).toBe('Zürich Altstadt');
    expect(result.current.isReady).toBe(false);

    reportUrl();
    rerender();
    expect(result.current.isReady).toBe(true);
  });

  it('sends Pinakes the saved filters once Next reports them: this week near Zürich, as saved', () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 12, 10), toFake: ['Date'] });
    const zurich: FeedModelSchema = { ...FEED, resource_filters: { ...FEED.resource_filters, radius: '50' } };
    open('/feed/feed-1');
    const { result, rerender } = renderHook(() => {
      useSeedCustomResourceFeed(zurich);
      const { feed, isReady } = useCustomResourceFeed(zurich);
      return { isReady, query: useSearchResourceQuery({ feed: feed ?? undefined }).query };
    });
    expect(result.current.isReady).toBe(false);

    reportUrl();
    rerender();
    expect(result.current.isReady).toBe(true);
    expect(result.current.query).toEqual({
      input: { kind: 'tags', tags: ['concert'] },
      // In the feed's own sort: it saved no order in its place
      sort: 'recent',
      reach: 'all',
      viewer: null,
      collapse: true,
      types: ['Event'],
      ...getResourceEventRange('week', new Date()),
      near: { lat: 47.37, lon: 8.54 },
      radiusKm: 50,
    });
  });

  describe('the order a feed was saved with, under a kind that has an order of its own', () => {
    /** A feed saved from a page's URL as the form saves it, opened again: the search Pinakes gets. */
    const reopen = (id: string, search: string, sort: FeedModelSchema['sort'] = 'recent') => {
      const saved = withPageResourceFilters({ ...customFeedFormDefaults, sort }, new URLSearchParams(search));
      const feed: FeedModelSchema = {
        ...FEED,
        id,
        sort: saved.sort,
        resource_types: saved.resource_types.split(','),
        resource_filters: saved.resource_filters,
      };
      open(`/feed/${id}`);
      const page = renderFeedPage(feed);
      reportUrl();
      page.rerender();
      expect(page.result.current.isReady).toBe(true);
      return { feed, query: page.result.current.query, page };
    };

    it('opens Events in Recent when Recent was picked on the page, not in the kind’s Upcoming', () => {
      const { feed, query } = reopen('feed-7', 'kind=event&sort=recent');

      expect(feed).toMatchObject({ sort: 'recent', resource_types: ['Event'], resource_filters: null });
      expect(addressBar().toString()).toBe('kind=event&sort=recent');
      expect(query).toMatchObject({ sort: 'recent', types: ['Event'] });
    });

    it('opens Places around a point in Popular when Popular was picked, not in Nearest', () => {
      const { feed, query } = reopen('feed-8', 'kind=place&near=47.37,8.54&sort=popular');

      expect(feed).toMatchObject({ sort: 'popularity', resource_filters: { near: '47.37,8.54' } });
      expect(feed.resource_filters).not.toHaveProperty('sort');
      expect(addressBar().get('sort')).toBe('popular');
      expect(query).toMatchObject({ sort: 'activity', near: { lat: 47.37, lon: 8.54 } });
    });

    it('saves the kind’s own order when the page lists in it, so the feed opens in it again', () => {
      // Events without an order picked list soonest first; Places around a point, the nearest first
      const events = reopen('feed-9', 'kind=event', 'popularity');
      expect(events.feed).toMatchObject({ sort: 'popularity', resource_filters: { sort: 'upcoming' } });
      expect(events.query).toMatchObject({ sort: 'upcoming' });
      events.page.unmount();

      const places = reopen('feed-10', 'kind=place&near=47.37,8.54');
      expect(places.feed.resource_filters).toEqual({ near: '47.37,8.54', sort: 'nearest' });
      expect(places.query).toMatchObject({ sort: 'distance' });
    });

    it('keeps the order picked on the feed’s page over the saved one, and saves it from there', () => {
      const { feed, page } = reopen('feed-11', 'kind=event&sort=recent');
      // Upcoming, the kind's own order, picked on the panel: kept in the URL as an empty order
      act(() => page.result.current.filters.setFilters({ sort: null }));
      reportUrl();
      page.rerender();
      expect(addressBar().get('sort')).toBe('');
      expect(page.result.current.query).toMatchObject({ sort: 'upcoming' });

      const edited = withPageResourceFilters(
        { ...customFeedFormDefaults, sort: feed.sort, resource_types: 'Event' },
        new URLSearchParams(window.location.search),
      );
      expect(edited).toMatchObject({ sort: 'recent', resource_filters: { sort: 'upcoming' } });
    });
  });

  it('sends a feed’s saved sub-kinds as saved, never the whole kind, when the index’s types are not read', () => {
    const albums: FeedModelSchema = { ...FEED, id: 'feed-3', resource_types: ['MusicAlbum'], resource_filters: null };
    open('/feed/feed-3');
    const { result, rerender } = renderHook(() => {
      useSeedCustomResourceFeed(albums);
      const { feed, isReady } = useCustomResourceFeed(albums);
      return { isReady, search: useSearchResourceQuery({ feed: feed ?? undefined }) };
    });
    expect(addressBar().toString()).toBe('kind=music&type=MusicAlbum');

    reportUrl();
    rerender();
    expect(result.current.isReady).toBe(true);
    expect(result.current.search).toMatchObject({ kindsFailed: false, query: { types: ['MusicAlbum'] } });
  });

  describe('a sub-kind only the index lists (the Type filter offers every type it finds)', () => {
    // Saved on Events with the Type Business events and This week, as the form saves a page
    const page = withPageResourceFilters(
      customFeedFormDefaults,
      new URLSearchParams('kind=event&type=BusinessEvent&when=week'),
    );
    const business: FeedModelSchema = {
      ...FEED,
      id: 'feed-5',
      resource_types: page.resource_types.split(','),
      resource_filters: page.resource_filters,
    };
    /** What the index answers when asked for the feed's types: each with its path. */
    const answerTypes = (answer: typeof NOT_READ) =>
      index.read.mockImplementation((query: TResourceQuery | null) =>
        JSON.stringify(query) === JSON.stringify(getResourceTypesQuery(['BusinessEvent'])) ? answer : NOT_READ,
      );
    const renderBusiness = () => {
      open('/feed/feed-5');
      return renderHook(() => {
        useSeedCustomResourceFeed(business);
        const { feed, isReady } = useCustomResourceFeed(business);
        return { isReady, feed, query: useSearchResourceQuery({ feed: feed ?? undefined }).query };
      });
    };

    it('opens under the kind it was saved on, with the filters and the order it showed', () => {
      vi.useFakeTimers({ now: new Date(2026, 10, 12, 10), toFake: ['Date'] });
      expect(business).toMatchObject({ resource_types: ['BusinessEvent'], resource_filters: { when: 'week' } });
      // The index is asked for the type first: nothing is written or searched meanwhile
      answerTypes({ typeFacets: null, loading: true });
      const { result, rerender } = renderBusiness();
      expect(index.read).toHaveBeenCalledWith(getResourceTypesQuery(['BusinessEvent']), { limit: 1, facets: true });
      expect(window.location.search).toBe('');
      expect(result.current.isReady).toBe(false);

      answerTypes({
        typeFacets: [{ type: 'BusinessEvent', type_path: ['Thing', 'Event', 'BusinessEvent'], count: 3 }],
        loading: false,
      });
      rerender();
      expect(addressBar().toString()).toBe('kind=event&type=BusinessEvent&sort=upcoming&when=week');
      expect(result.current.isReady).toBe(false);

      reportUrl();
      rerender();
      expect(result.current.isReady).toBe(true);
      expect(useCustomResourceFeedStore.getState().savedParams).toEqual(['kind', 'type', 'when', 'sort']);
      expect(result.current.query).toEqual({
        input: { kind: 'tags', tags: ['concert'] },
        // Events list soonest first, as the page it was saved on did
        sort: 'upcoming',
        reach: 'all',
        viewer: null,
        collapse: true,
        // As saved, without waiting for this search's own types
        types: ['BusinessEvent'],
        ...getResourceEventRange('week', new Date()),
      });
    });

    it('writes nothing on a post opened over the feed while the type is read, and seeds on return', () => {
      const located: FeedModelSchema = {
        ...business,
        resource_filters: { ...business.resource_filters, near: '47.37,8.54', radius: '25' },
      };
      answerTypes({ typeFacets: null, loading: true });
      open('/feed/feed-5');
      const { result, rerender } = renderHook(() => {
        useSeedCustomResourceFeed(located);
        return useCustomResourceFeed(located);
      });
      // A post opened over the feed (the dock's Back) before the index answered: the feed stays mounted
      act(() => open('/post/author/post-1'));
      answerTypes({
        typeFacets: [{ type: 'BusinessEvent', type_path: ['Thing', 'Event', 'BusinessEvent'], count: 3 }],
        loading: false,
      });
      rerender();
      expect(window.location.pathname + window.location.search).toBe('/post/author/post-1');
      expect(result.current.isReady).toBe(false);

      // Back on the feed, it is seeded as on opening
      act(() => open('/feed/feed-5'));
      rerender();
      expect(addressBar().get('near')).toBe('47.37,8.54');
      reportUrl();
      rerender();
      expect(result.current.isReady).toBe(true);
    });

    it('lists every kind once All kinds is picked on the panel, not the saved type again', () => {
      answerTypes({
        typeFacets: [{ type: 'BusinessEvent', type_path: ['Thing', 'Event', 'BusinessEvent'], count: 3 }],
        loading: false,
      });
      open('/feed/feed-5');
      const page = renderHook(() => {
        useSeedCustomResourceFeed(business);
        const { feed, isReady } = useCustomResourceFeed(business);
        return {
          isReady,
          feed,
          filters: useResourceSearchFilters(),
          query: useSearchResourceQuery({ feed: feed ?? undefined }).query,
        };
      });
      reportUrl();
      page.rerender();
      expect(page.result.current.query).toMatchObject({ types: ['BusinessEvent'] });

      const { filters, setFilters } = page.result.current.filters;
      act(() => setFilters(pickResourceKind(filters, null)));
      reportUrl();
      page.rerender();
      // The Kind the feed opened under is kept as empty: All kinds was picked, it is not a feed no Kind stands for
      expect(addressBar().get('kind')).toBe('');
      expect(page.result.current.isReady).toBe(true);
      expect(page.result.current.feed).not.toHaveProperty('types');
      expect(page.result.current.query).not.toHaveProperty('types');
      expect(page.result.current.query).toMatchObject({ input: { kind: 'tags', tags: ['concert'] } });

      // Saved from there, the feed is one of every type
      const edited = withPageResourceFilters(
        {
          ...customFeedFormDefaults,
          resource_types: 'BusinessEvent',
          resource_filters: business.resource_filters ?? null,
        },
        new URLSearchParams(window.location.search),
      );
      expect(edited.resource_types).toBe('all');
    });

    it('is no longer the seeded feed while its kind is read again after a navigation dropped its filters', () => {
      const placed = {
        typeFacets: [{ type: 'BusinessEvent', type_path: ['Thing', 'Event', 'BusinessEvent'], count: 3 }],
        loading: false,
      };
      answerTypes(placed);
      const { result, rerender } = renderBusiness();
      reportUrl();
      rerender();
      expect(result.current.isReady).toBe(true);

      // The feed's own tab is pressed while the index is asked again: nothing may read the bare URL as the feed
      answerTypes({ typeFacets: null, loading: true });
      act(() => open('/feed/feed-5'));
      rerender();
      expect(window.location.search).toBe('');
      expect(useCustomResourceFeedStore.getState()).toMatchObject({ readyFeedId: null, savedParams: [] });
      expect(result.current.isReady).toBe(false);

      answerTypes(placed);
      rerender();
      reportUrl();
      rerender();
      expect(addressBar().toString()).toBe('kind=event&type=BusinessEvent&sort=upcoming&when=week');
      expect(result.current.isReady).toBe(true);
    });

    it('stays the feed’s own types under no Kind when the index cannot say their kind', () => {
      // The read failed, or the index has no link of the type any more
      const { result, rerender } = renderBusiness();
      expect(addressBar().toString()).toBe('sort=upcoming&when=week');

      reportUrl();
      rerender();
      expect(result.current.isReady).toBe(true);
      expect(result.current.feed).toMatchObject({ types: ['BusinessEvent'], subKinds: ['BusinessEvent'] });
      // No Kind's panel shows its When and order, so the feed keeps them itself: This week, soonest first
      expect(result.current.query).toMatchObject({ types: ['BusinessEvent'], sort: 'upcoming' });
      expect(result.current.query).toHaveProperty('to');
    });

    it('asks the index for no type the app’s own lists place, and for none without Pinakes', () => {
      open('/feed/feed-1');
      const listed = renderPage();
      expect(index.read.mock.calls.every(([query]) => query === null)).toBe(true);
      listed.unmount();

      // Nor for types the lists place in several kinds (another client's feed): the index has no kind
      // to add, so the feed is ready at once, however long a read would take
      const severalKinds: FeedModelSchema = {
        ...FEED,
        id: 'feed-6',
        resource_types: ['MusicRecording', 'Event'],
        resource_filters: null,
      };
      index.read.mockImplementation((query: TResourceQuery | null) =>
        query ? { typeFacets: null, loading: true } : NOT_READ,
      );
      open('/feed/feed-6');
      const several = renderPage(severalKinds);
      expect(index.read.mock.calls.every(([query]) => query === null)).toBe(true);
      expect(several.result.current).toMatchObject({ isReady: true, feed: { types: ['MusicRecording', 'Event'] } });
      expect(window.location.search).toBe('');
      several.unmount();
      index.read.mockReset().mockReturnValue(NOT_READ);

      pinakes.configured = false;
      try {
        index.read.mockClear();
        const { result } = renderBusiness();
        expect(index.read.mock.calls.every(([query]) => query === null)).toBe(true);
        expect(result.current.isReady).toBe(true);
        expect(window.location.search).toBe('');
      } finally {
        pinakes.configured = true;
      }
    });
  });

  it('opens a feed of More kinds as More kinds, and searches the types it saved to leave out', () => {
    const more: FeedModelSchema = {
      ...FEED,
      id: 'feed-4',
      resource_types: null,
      resource_filters: { exclude_types: 'Article,Event' },
    };
    open('/feed/feed-4');
    const { result, rerender } = renderHook(() => {
      useSeedCustomResourceFeed(more);
      const { feed, isReady } = useCustomResourceFeed(more);
      return { isReady, feed, search: useSearchResourceQuery({ feed: feed ?? undefined }) };
    });
    expect(addressBar().toString()).toBe('kind=more');
    expect(result.current.feed).toMatchObject({ excludeTypes: ['Article', 'Event'] });

    reportUrl();
    rerender();
    expect(result.current.isReady).toBe(true);
    // Never waits on the index's types (not read here)
    expect(result.current.search).toMatchObject({ isPending: false, kindsFailed: false });
    expect(result.current.search.query).toMatchObject({ excludeTypes: ['Article', 'Event'] });
    expect(result.current.search.query).not.toHaveProperty('types');
  });

  describe('what a feed saved that its page’s panel has no control for', () => {
    /** The feed's page, ready: what the panel shows and the request Pinakes gets. */
    const openPage = (feed: FeedModelSchema) => {
      open(`/feed/${feed.id}`);
      const page = renderFeedPage(feed);
      reportUrl();
      page.rerender();
      expect(page.result.current.isReady).toBe(true);
      const request = () => {
        const { query } = page.result.current;
        return query ? buildResourceSearchParams(query, { limit: 20 }) : null;
      };
      return { page, request };
    };

    it('leaves out the types a feed excludes beside the types it lists', () => {
      // Events but concerts: the data model keeps both
      const feed: FeedModelSchema = {
        ...FEED,
        id: 'feed-12',
        resource_types: ['Event'],
        resource_filters: { exclude_types: 'MusicEvent,TheaterEvent' },
      };
      const { page, request } = openPage(feed);

      expect(page.result.current.query).toMatchObject({
        types: ['Event'],
        excludeTypes: ['MusicEvent', 'TheaterEvent'],
      });
      expect(request()).toMatchObject({ type: 'Event', exclude_type: 'MusicEvent,TheaterEvent' });

      // Another Kind picked on the panel is the viewer's own search: nothing of the feed's is left out of it
      const { filters, setFilters } = page.result.current.filters;
      act(() => setFilters(pickResourceKind(filters, 'place')));
      reportUrl();
      page.rerender();
      expect(page.result.current.query).toMatchObject({ types: ['Place'] });
      expect(page.result.current.query).not.toHaveProperty('excludeTypes');
    });

    it('searches a service a feed of every type saved, which no Kind offers a control for', () => {
      const feed: FeedModelSchema = {
        ...FEED,
        id: 'feed-13',
        resource_types: null,
        resource_filters: { host: 'open.spotify.com' },
      };
      const { page, request } = openPage(feed);

      expect(addressBar().toString()).toBe('service=open.spotify.com');
      expect(request()).toMatchObject({ host: 'open.spotify.com', tags: 'concert' });
      expect(request()).not.toHaveProperty('type');

      // A Kind picked on the panel starts the viewer's own search: the service goes with the feed's
      const { filters, setFilters } = page.result.current.filters;
      act(() => setFilters(pickResourceKind(filters, 'music')));
      reportUrl();
      page.rerender();
      expect(request()).not.toHaveProperty('host');
    });

    it('searches an identifier in a namespace the kind’s Identifier box does not take', () => {
      const feed: FeedModelSchema = {
        ...FEED,
        id: 'feed-14',
        resource_types: ['Movie'],
        resource_filters: { key: 'imdb:tt0111161' },
      };
      const { request } = openPage(feed);

      expect(addressBar().toString()).toBe('kind=video&type=Movie&id=imdb%3Att0111161');
      expect(request()).toMatchObject({ type: 'Movie', key: 'imdb:tt0111161' });
    });

    it('lists past events by their start when the feed saved that order, which the panel offers for coming ones', () => {
      vi.useFakeTimers({ now: new Date(2026, 10, 12, 10), toFake: ['Date'] });
      const feed: FeedModelSchema = {
        ...FEED,
        id: 'feed-15',
        resource_types: ['Event'],
        resource_filters: { when: 'past', sort: 'upcoming' },
      };
      const { page, request } = openPage(feed);

      expect(addressBar().toString()).toBe('kind=event&sort=upcoming&when=past');
      expect(page.result.current.query).toMatchObject({ sort: 'upcoming', types: ['Event'] });
      expect(request()).toMatchObject({ sort: 'start', type: 'Event', ...getResourceEventRange('past', new Date()) });
      expect(request()?.from).not.toBe('now');

      // Another order picked on the panel replaces it
      act(() => page.result.current.filters.setFilters({ sort: 'recent' }));
      reportUrl();
      page.rerender();
      expect(request()).toMatchObject({ sort: 'recent' });
    });

    it('applies a kind’s own filters of a type the index cannot place, as saved', () => {
      vi.useFakeTimers({ now: new Date(2026, 10, 12, 10), toFake: ['Date'] });
      // Saved on Events (This week, soonest first); the index no longer says the type's kind
      const feed: FeedModelSchema = {
        ...FEED,
        id: 'feed-16',
        resource_types: ['BusinessEvent'],
        resource_filters: { when: 'week', sort: 'upcoming' },
      };
      const { page } = openPage(feed);

      expect(addressBar().toString()).toBe('sort=upcoming&when=week');
      expect(page.result.current.query).toMatchObject({
        types: ['BusinessEvent'],
        sort: 'upcoming',
        ...getResourceEventRange('week', new Date()),
      });
    });

    it('keeps none of them without Pinakes: the feed has no source there', () => {
      pinakes.configured = false;
      try {
        const feed: FeedModelSchema = {
          ...FEED,
          id: 'feed-17',
          resource_types: null,
          resource_filters: { host: 'a.example.org' },
        };
        open('/feed/feed-17');
        const { result } = renderHook(() => useCustomResourceFeed(feed));
        expect(result.current.feed).not.toHaveProperty('kept');
      } finally {
        pinakes.configured = true;
      }
    });

    it('saves them with the feed from its page, whatever else changes there', () => {
      const save = (values: Partial<typeof customFeedFormDefaults>, search: string) =>
        withPageResourceFilters({ ...customFeedFormDefaults, ...values }, new URLSearchParams(search)).resource_filters;

      // A service on a feed of every type: a rename, and with Every link picked
      const service = { resource_filters: { host: 'open.spotify.com' } };
      expect(save(service, 'service=open.spotify.com')).toEqual({ host: 'open.spotify.com' });
      expect(save(service, 'service=open.spotify.com&rows=links')).toEqual({ host: 'open.spotify.com', rows: 'links' });
      // Cleared through a link, or under a Kind picked on the page: gone
      expect(save(service, 'service=')).toBeNull();
      expect(save(service, 'kind=book&service=open.spotify.com')).toBeNull();

      const movie = { resource_types: 'Movie', resource_filters: { key: 'imdb:tt0111161' } };
      expect(save(movie, 'kind=video&type=Movie&id=imdb%3Att0111161&service=www.imdb.com')).toEqual({
        key: 'imdb:tt0111161',
        host: 'www.imdb.com',
      });

      const past = { resource_types: 'Event', resource_filters: { when: 'past', sort: 'upcoming' } };
      expect(save(past, 'kind=event&sort=upcoming&when=past')).toEqual({ when: 'past', sort: 'upcoming' });
      expect(save(past, 'kind=event&sort=recent&when=past')).toEqual({ when: 'past' });
    });

    it('saves the excluded types with the feed while its page lists the feed’s types, and not with others', () => {
      const stored = { when: 'week', exclude_types: 'MusicEvent' };
      const values = { ...customFeedFormDefaults, resource_types: 'Event', resource_filters: stored };
      const save = (search: string) => withPageResourceFilters(values, new URLSearchParams(search)).resource_filters;

      // As opened, and with another When picked: still events but concerts
      expect(save('kind=event&sort=recent&when=week')).toEqual(stored);
      expect(save('kind=event&sort=recent&when=today')).toEqual({ when: 'today', exclude_types: 'MusicEvent' });
      // A Type or another Kind picked: the feed lists other types now
      expect(save('kind=event&type=BusinessEvent&sort=recent&when=week')).toEqual({ when: 'week' });
      expect(save('kind=place&sort=recent')).toBeNull();
    });
  });

  it('needs the index for a feed that saved types or filters, never for one of tags alone', () => {
    expect(renderPage({ ...FEED, resource_types: null, resource_filters: null }).result.current.feed).toEqual({
      tags: ['concert'],
      reach: 'following',
      sort: 'recent',
    });

    expect(renderPage({ ...FEED, resource_types: null }).result.current.feed).toMatchObject({ needsIndex: true });
  });

  it('has no source without Pinakes for a feed that saved a type: not a list of every resource', () => {
    pinakes.configured = false;
    try {
      open('/feed/feed-1');
      const { result, rerender } = renderHook(() => {
        useSeedCustomResourceFeed(FEED);
        const { feed } = useCustomResourceFeed(FEED);
        return useSearchResourceQuery({ feed: feed ?? undefined });
      });
      reportUrl();
      rerender();

      expect(result.current).toMatchObject({ query: null, kindsFailed: true, kindsUnavailable: true });
    } finally {
      pinakes.configured = true;
    }
  });

  it('writes no filter into the URL without Pinakes, where none applies, and is ready at once', () => {
    pinakes.configured = false;
    try {
      open('/feed/feed-1?x=a');
      const { result, rerender } = renderPage();

      expect(result.current.isReady).toBe(true);
      expect(window.location.search).toBe('?x=a');
      // The panel keeps no cleared filter as an empty parameter either: none was seeded
      expect(useCustomResourceFeedStore.getState()).toMatchObject({ pending: null, savedParams: [] });

      rerender();
      expect(result.current.isReady).toBe(true);
      expect(window.location.search).toBe('?x=a');
    } finally {
      pinakes.configured = true;
    }
  });

  it('is no feed search on a post feed', () => {
    const { result } = renderHook(() => useCustomResourceFeed({ ...FEED, target: undefined }));

    expect(result.current).toEqual({ feed: null, isReady: false });
  });

  it('takes the feed row its caller already holds: the table is not read for it again', () => {
    open('/feed/feed-1');
    const { result } = renderPage();

    expect(result.current.feed).toMatchObject({ tags: ['concert'], reach: 'following' });
    expect(renderHook(() => useCustomResourceFeed(undefined)).result.current).toEqual({ feed: null, isReady: false });
    expect(readFeedRow).not.toHaveBeenCalled();
  });
});
