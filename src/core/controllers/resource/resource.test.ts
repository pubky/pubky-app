import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { isAppError } from '@/libs/error/error.utils';
import { Logger } from '@/libs/logger/logger';
import type { TResourceQuery } from '@/pipes/resource/resource.search';
import { useAuthStore } from '@/stores/auth/auth.store';
import { ResourceController } from './resource';

const mocks = vi.hoisted(() => ({ search: vi.fn(), stream: vi.fn(), cachedFacets: vi.fn() }));

vi.mock('@/application/pinakes/pinakes', () => ({
  PinakesApplication: { searchResources: mocks.search, getCachedSearchFacets: mocks.cachedFacets },
}));
vi.mock('@/application/resource/resource', () => ({ ResourceApplication: { fetchStream: mocks.stream } }));

const card = (uri: string, refs: string[] = [uri]) => ({
  id: uri,
  uri,
  refs,
  status: 'ok',
  type_path: [],
  also_on: [],
  open_in: [],
  collections: 0,
});
const recentTags = (overrides: Partial<TResourceQuery> = {}): TResourceQuery => ({
  input: { kind: 'tags', tags: ['music'] },
  sort: 'recent',
  reach: 'all',
  viewer: null,
  collapse: true,
  ...overrides,
});
const failure = () =>
  Err.server(ServerErrorCode.SERVICE_UNAVAILABLE, 'Pinakes is down', {
    service: ErrorService.Pinakes,
    operation: 'search',
  });

describe('ResourceController.fetchPlaces', () => {
  const place = (id: string, extra: object = {}) => ({ ...card(`https://example.com/${id}`), id, ...extra });

  beforeEach(() => {
    mocks.search.mockReset();
  });

  it('searches Pinakes’ places by the name: a text, Place only, by relevance, from everyone, one row per place', async () => {
    mocks.search.mockResolvedValue({ items: [], cursor: null, reach_truncated: false });

    await expect(ResourceController.fetchPlaces('Zürich', 5)).resolves.toEqual([]);

    expect(mocks.search).toHaveBeenCalledTimes(1);
    expect(mocks.search).toHaveBeenCalledWith(
      {
        input: { kind: 'text', text: 'Zürich' },
        types: ['Place'],
        sort: 'relevance',
        reach: 'all',
        viewer: null,
        collapse: true,
      },
      { limit: 5 },
    );
  });

  it('gives each place its point, in Pinakes’ order, leaving out a card without one', async () => {
    mocks.search.mockResolvedValue({
      items: [
        place('zh', { name: 'Zürich', point: { lat: 47.37444, lon: 8.54111 } }),
        place('nowhere', { name: 'Zürich (disambiguation)' }),
        place('null-point', { name: 'Zürich HB', point: null }),
        place('zrh', { name: 'Zürich Airport', point: { lat: 47.45806, lon: 8.54806 } }),
      ],
      cursor: 'more',
      reach_truncated: false,
    });

    await expect(ResourceController.fetchPlaces('zurich', 5)).resolves.toEqual([
      { id: 'zh', name: 'Zürich', point: { lat: 47.37444, lon: 8.54111 } },
      { id: 'zrh', name: 'Zürich Airport', point: { lat: 47.45806, lon: 8.54806 } },
    ]);
  });

  it.each([
    ['no name', {}],
    ['an empty name', { name: '' }],
  ])('names a place with %s by its link', async (_, extra) => {
    mocks.search.mockResolvedValue({
      items: [place('osm', { ...extra, point: { lat: 1, lon: 2 } })],
      cursor: null,
      reach_truncated: false,
    });

    await expect(ResourceController.fetchPlaces('osm', 5)).resolves.toEqual([
      { id: 'osm', name: 'https://example.com/osm', point: { lat: 1, lon: 2 } },
    ]);
  });

  it('offers no place without Pinakes, and lets its failure through', async () => {
    mocks.search.mockResolvedValue(null);
    await expect(ResourceController.fetchPlaces('zurich', 5)).resolves.toEqual([]);

    const error = failure();
    mocks.search.mockRejectedValue(error);
    await expect(ResourceController.fetchPlaces('zurich', 5)).rejects.toBe(error);
  });
});

describe('ResourceController.fetchSearchPage', () => {
  beforeEach(() => {
    mocks.search.mockReset();
    mocks.stream.mockReset();
    useAuthStore.setState({ currentUserPubky: 'viewer' });
  });

  it('reads the page from Pinakes, with its rows’ links, next cursor and facets rolled up', async () => {
    mocks.search.mockResolvedValue({
      items: [card('isbn:1', ['https://example.com/book']), card('https://example.com/song')],
      cursor: 'c2',
      reach_truncated: false,
      facets: {
        type: [{ type: 'Book', type_path: ['Thing', 'CreativeWork', 'Book'], count: 3 }],
        tags: [
          { label: 'music', count: 9 },
          { label: 'track', count: 4 },
        ],
      },
    });
    const query = recentTags({ sort: 'activity' });

    const page = await ResourceController.fetchSearchPage({ query, limit: 10, facets: true });

    expect(mocks.search).toHaveBeenCalledWith(query, { limit: 10, cursor: undefined, facets: true, fresh: false });
    expect(page).toEqual({
      source: 'pinakes',
      uris: ['https://example.com/book', 'https://example.com/song'],
      next: { source: 'pinakes', cursor: 'c2' },
      typeFacets: [{ type: 'Book', type_path: ['Thing', 'CreativeWork', 'Book'], count: 3 }],
      relatedTags: ['track'],
      reachTruncated: false,
    });
    expect(mocks.stream).not.toHaveBeenCalled();
  });

  it('lists a catalogue card row (`refs: []`) by its own link and passes Pinakes’ tag facet, labels counted, through', async () => {
    // Pinakes' search row for a catalogue card: no refs, its catalogue's labels; `facet=tags` counts them as tags
    const catalogueCard = {
      ...card('https://en.wikipedia.org/wiki/Douglas_Adams'),
      refs: [],
      labels: ['science-fiction', 'humourist'],
    };
    mocks.search.mockResolvedValue({
      items: [catalogueCard],
      cursor: null,
      reach_truncated: false,
      facets: {
        tags: [
          { label: 'science-fiction', count: 1 },
          { label: 'humourist', count: 1 },
        ],
      },
    });

    const page = await ResourceController.fetchSearchPage({
      query: recentTags({ sort: 'activity' }),
      limit: 10,
      facets: true,
    });

    expect(page.uris).toEqual(['https://en.wikipedia.org/wiki/Douglas_Adams']);
    expect(page.relatedTags).toEqual(['science-fiction', 'humourist']);
  });

  it('gives the rows’ own cards when asked, every one of a page: a calendar’s occurrences share one link', async () => {
    const occurrence = (uid: string) => ({
      ...card('https://example.com/feed.ics'),
      start: `2026-11-${uid}T00:00:00Z`,
      occurrence: { feed_id: 'feed', feed_uri: 'https://example.com/feed.ics', uid, status: 'scheduled' },
    });
    const items = [occurrence('15'), card('https://example.com/concert'), occurrence('18')];
    mocks.search.mockResolvedValue({ items, cursor: null, reach_truncated: false });

    const page = await ResourceController.fetchSearchPage({ query: recentTags(), limit: 10, withCards: true });

    expect(page.cards).toEqual(items);
    expect(page.uris).toHaveLength(3);
  });

  it('falls back to the resource stream for a first page the stream can answer as asked', async () => {
    mocks.search.mockRejectedValue(failure());
    mocks.stream.mockResolvedValue({ uris: ['https://example.com/a'], reachedEnd: false });

    const page = await ResourceController.fetchSearchPage({ query: recentTags(), limit: 10 });

    expect(mocks.stream).toHaveBeenCalledWith({ tags: ['music'], viewerId: 'viewer', skip: 0, limit: 10 });
    expect(page).toEqual({ source: 'nexus', uris: ['https://example.com/a'], next: { source: 'nexus', skip: 1 } });

    // and keeps paging the stream from there
    mocks.stream.mockResolvedValue({ uris: ['https://example.com/b'], reachedEnd: true });
    await expect(
      ResourceController.fetchSearchPage({ query: recentTags(), cursor: { source: 'nexus', skip: 1 }, limit: 10 }),
    ).resolves.toEqual({ source: 'nexus', uris: ['https://example.com/b'], next: null });
    expect(mocks.search).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Popular', recentTags({ sort: 'activity' })],
    ['a reach', recentTags({ reach: 'following', viewer: 'viewer' })],
    ['a type', recentTags({ types: ['MusicRecording'] })],
    ['a text', recentTags({ input: { kind: 'text', text: 'daft punk' } })],
  ])('keeps the failure for a query the stream cannot carry (%s), never an unfiltered list', async (_, query) => {
    mocks.search.mockRejectedValue(failure());

    await expect(ResourceController.fetchSearchPage({ query, limit: 10 })).rejects.toThrow('Pinakes is down');
    expect(mocks.stream).not.toHaveBeenCalled();
  });

  it('answers a preview from the stream in its own order when Pinakes fails, where it can carry the rest', async () => {
    mocks.search.mockRejectedValue(failure());
    mocks.stream.mockResolvedValue({ uris: ['https://example.com/a'], reachedEnd: true });

    const page = await ResourceController.fetchSearchPage({
      query: recentTags({ sort: 'activity' }),
      limit: 4,
      latestOnFailure: true,
    });

    expect(mocks.stream).toHaveBeenCalledWith({ tags: ['music'], viewerId: 'viewer', skip: 0, limit: 4 });
    expect(page).toEqual({ source: 'nexus', uris: ['https://example.com/a'], next: null });
  });

  it.each([
    ['a reach', recentTags({ sort: 'activity', reach: 'following', viewer: 'viewer' })],
    ['a text', recentTags({ sort: 'relevance', input: { kind: 'text', text: 'daft punk' } })],
    ['every tag', recentTags({ sort: 'activity', input: { kind: 'tags', tags: ['music', 'live'], match: 'all' } })],
  ])('keeps a preview’s failure for what the stream cannot carry in any order (%s)', async (_, query) => {
    mocks.search.mockRejectedValue(failure());

    await expect(ResourceController.fetchSearchPage({ query, limit: 4, latestOnFailure: true })).rejects.toThrow(
      'Pinakes is down',
    );
    expect(mocks.stream).not.toHaveBeenCalled();
  });

  it('reports a failure that is no AppError (a Pinakes body without `items`) before the stream stands in', async () => {
    const report = vi.spyOn(Logger, 'error').mockImplementation(() => {});
    const broken = new TypeError("Cannot read properties of undefined (reading 'map')");
    mocks.search.mockRejectedValue(broken);
    mocks.stream.mockResolvedValue({ uris: ['https://example.com/a'], reachedEnd: true });

    // Reported by the factory that normalises it, then answered by the stream where it can
    await expect(ResourceController.fetchSearchPage({ query: recentTags(), limit: 10 })).resolves.toMatchObject({
      source: 'nexus',
    });
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith('[pinakes:searchResources]', 'Failed to search external resources', undefined);

    // and thrown as an AppError where it cannot
    const failed = ResourceController.fetchSearchPage({ query: recentTags({ sort: 'activity' }), limit: 10 });
    await expect(failed).rejects.toMatchObject({
      service: ErrorService.Pinakes,
      operation: 'searchResources',
      code: ServerErrorCode.UNKNOWN_ERROR,
      cause: broken,
    });
    await expect(failed).rejects.toSatisfy(isAppError);
    report.mockRestore();
  });

  it('gives the list a fixed sentence for a failure that is no AppError, never the thrown message', async () => {
    const report = vi.spyOn(Logger, 'error').mockImplementation(() => {});
    mocks.search.mockRejectedValue(new TypeError("Cannot read properties of undefined (reading 'map')"));

    // The list shows an AppError's message as it is (`useResourceSearch`)
    const failed = ResourceController.fetchSearchPage({ query: recentTags({ sort: 'activity' }), limit: 10 });
    await expect(failed).rejects.toHaveProperty('message', 'Failed to search external resources');
    report.mockRestore();
  });

  it('reports an AppError once, where it was thrown', async () => {
    const error = failure();
    const report = vi.spyOn(Logger, 'error').mockImplementation(() => {});
    mocks.search.mockRejectedValue(error);

    await expect(
      ResourceController.fetchSearchPage({ query: recentTags({ sort: 'activity' }), limit: 10 }),
    ).rejects.toBe(error);
    expect(report).not.toHaveBeenCalled();
    report.mockRestore();
  });

  it('keeps the failure of a later Pinakes page', async () => {
    mocks.search.mockRejectedValue(failure());

    await expect(
      ResourceController.fetchSearchPage({
        query: recentTags(),
        cursor: { source: 'pinakes', cursor: 'c2' },
        limit: 10,
      }),
    ).rejects.toThrow('Pinakes is down');
    expect(mocks.stream).not.toHaveBeenCalled();
  });

  it('ends the list when Pinakes no longer serves a later page, without the stream taking over', async () => {
    mocks.search.mockResolvedValue(null);

    await expect(
      ResourceController.fetchSearchPage({
        query: recentTags(),
        cursor: { source: 'pinakes', cursor: 'c2' },
        limit: 10,
      }),
    ).resolves.toEqual({ source: 'pinakes', uris: [], next: null });
    expect(mocks.stream).not.toHaveBeenCalled();
  });

  it('asks Pinakes past its cache when told', async () => {
    mocks.search.mockResolvedValue({ items: [], cursor: null, reach_truncated: false });
    const query = recentTags({ sort: 'activity' });

    await ResourceController.fetchSearchPage({ query, limit: 10, fresh: true });

    expect(mocks.search).toHaveBeenCalledWith(query, { limit: 10, cursor: undefined, facets: false, fresh: true });
  });

  it('asks no source for tags that hold a link with a username or password', async () => {
    // What `PinakesService.search` answers for them
    mocks.search.mockResolvedValue(null);

    await expect(
      ResourceController.fetchSearchPage({
        query: recentTags({ input: { kind: 'tags', tags: ['https://alice:hunter2@example.com/private'] } }),
        limit: 10,
      }),
    ).resolves.toEqual({ source: 'unavailable', uris: [], next: null });
    expect(mocks.stream).not.toHaveBeenCalled();
  });

  it('without Pinakes, answers from the stream when it can and says so when it cannot', async () => {
    mocks.search.mockResolvedValue(null);
    mocks.stream.mockResolvedValue({ uris: [], reachedEnd: true });

    await expect(ResourceController.fetchSearchPage({ query: recentTags(), limit: 10 })).resolves.toMatchObject({
      source: 'nexus',
    });
    await expect(
      ResourceController.fetchSearchPage({ query: recentTags({ sort: 'trending' }), limit: 10 }),
    ).resolves.toEqual({ source: 'unavailable', uris: [], next: null });
  });
});

describe('ResourceController.getCachedHostFacets', () => {
  it('gives the services a first page already read counted, and nothing for one not read', () => {
    const query = recentTags({ hosts: ['open.spotify.com'], extraFacets: ['host'] });
    const host = [{ host: 'open.spotify.com', site: 'Spotify', count: 3 }];
    mocks.cachedFacets.mockReturnValue({ host });
    expect(ResourceController.getCachedHostFacets(query, 1)).toBe(host);
    expect(mocks.cachedFacets).toHaveBeenCalledWith(query, 1);

    mocks.cachedFacets.mockReturnValue({ type: [] });
    expect(ResourceController.getCachedHostFacets(query, 1)).toBeUndefined();
    mocks.cachedFacets.mockReturnValue(undefined);
    expect(ResourceController.getCachedHostFacets(query, 1)).toBeUndefined();
  });
});

describe('ResourceController.fetchNearbyPlaces', () => {
  const point = { lat: 47.3708689, lon: 8.5418241 };
  const place = (id: string, extra: object = {}) => ({
    ...card(`https://www.openstreetmap.org/node/${id}`),
    id,
    point: { lat: 47.37, lon: 8.54 },
    ...extra,
  });

  beforeEach(() => mocks.search.mockReset());

  it('asks for the 7 nearest places around the point and gives the links of 6, without the place itself', async () => {
    mocks.search.mockResolvedValue({
      items: ['self', 'a', 'b', 'c', 'd', 'e', 'f'].map((id) => place(id)),
      cursor: 'more',
      reach_truncated: false,
    });

    const uris = await ResourceController.fetchNearbyPlaces({ point, self: { id: 'self' } });

    const [query, options] = mocks.search.mock.calls[0];
    expect(query).toMatchObject({ types: ['Place'], sort: 'distance', near: point, radiusKm: 2, viewer: null });
    expect(options).toEqual({ limit: 7 });
    expect(uris).toEqual(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => `https://www.openstreetmap.org/node/${id}`));
  });

  it('gives each place by the link people wrote for it, and none without Pinakes', async () => {
    mocks.search.mockResolvedValue({
      items: [place('a', { uri: 'osm:node/1', refs: ['https://www.openstreetmap.org/node/1'] })],
      reach_truncated: false,
    });
    await expect(ResourceController.fetchNearbyPlaces({ point, self: { id: 'self' } })).resolves.toEqual([
      'https://www.openstreetmap.org/node/1',
    ]);

    mocks.search.mockResolvedValue(null);
    await expect(ResourceController.fetchNearbyPlaces({ point, self: { id: 'self' } })).resolves.toEqual([]);
  });
});
