import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { isAppError } from '@/libs/error/error.utils';
import { Logger } from '@/libs/logger/logger';
import { mergeResourceInstances } from '@/pipes/resource/resource.events';
import type { TResourceQuery } from '@/pipes/resource/resource.search';
import eventsFixture from '@/services/pinakes/fixtures/search.events.json';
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
      cardsByUri: {
        'https://example.com/book': card('isbn:1', ['https://example.com/book']),
        'https://example.com/song': card('https://example.com/song'),
      },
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

  it.each([
    ['a row without `refs`', { items: [card('https://example.com/a'), { id: 'b', uri: 'https://example.com/b' }] }],
    ['a row that is no card', { items: [null] }],
    ['tags that are no list', { items: [card('https://example.com/a')], facets: { tags: {} } }],
    ['a row without a link', { items: [card('https://example.com/a'), { id: 'b', refs: [] }] }],
    ['a row whose link is no text', { items: [{ ...card('https://example.com/a'), uri: 1, refs: [] }] }],
    ['types that are no list', { items: [card('https://example.com/a')], facets: { type: {} } }],
    [
      'a type without its path',
      { items: [card('https://example.com/a')], facets: { type: [{ type: 'Book', count: 1 }] } },
    ],
    ['a tag without its label', { items: [card('https://example.com/a')], facets: { tags: [{ count: 1 }] } }],
    [
      'a service without its host',
      { items: [card('https://example.com/a')], facets: { host: [{ site: 'X', count: 1 }] } },
    ],
    ['categories that are no list', { items: [card('https://example.com/a')], facets: { category: 'amenity/cafe' } }],
    ['facets that are no object', { items: [card('https://example.com/a')], facets: 'type' }],
  ])(
    'takes a page Pinakes answered with %s as a failed read: reported once, then the stream or the failure',
    async (_name, body) => {
      const report = vi.spyOn(Logger, 'error').mockImplementation(() => {});
      mocks.search.mockResolvedValue({ cursor: null, reach_truncated: false, ...body });
      mocks.stream.mockResolvedValue({ uris: ['https://example.com/latest'], reachedEnd: true });

      // The stream stands in where it can carry the query, as for any failed first page
      await expect(
        ResourceController.fetchSearchPage({ query: recentTags(), limit: 10, facets: true }),
      ).resolves.toMatchObject({ source: 'nexus', uris: ['https://example.com/latest'] });
      expect(report).toHaveBeenCalledTimes(1);
      expect(report).toHaveBeenCalledWith(
        '[pinakes:searchResources]',
        'Failed to search external resources',
        undefined,
      );

      // Where it cannot, the list gets the search's own failure (and its Try again), not a thrown TypeError
      const failed = ResourceController.fetchSearchPage({
        query: recentTags({ sort: 'activity' }),
        limit: 10,
        facets: true,
      });
      await expect(failed).rejects.toSatisfy(isAppError);
      await expect(failed).rejects.toMatchObject({
        service: ErrorService.Pinakes,
        operation: 'searchResources',
        code: ServerErrorCode.UNKNOWN_ERROR,
        message: 'Failed to search external resources',
      });
      report.mockRestore();
    },
  );

  const event = (extra: object = {}) => ({ ...card('https://example.com/concert'), name: 'Concert', ...extra });
  const feedDate = (occurrence: object) =>
    event({ occurrence: { feed_id: 'feed', feed_uri: 'https://example.com/feed.ics', uid: 'u1', ...occurrence } });

  it.each([
    ['a row that is no card', [event(), { id: 'b', refs: ['https://example.com/b'] }]],
    ['a name that is no text', [event({ name: 5 })]],
    ['a start that is no text', [event({ start: { at: 'noon' } })]],
    ['a link people wrote that is no text', [event({ refs: ['https://example.com/concert', 5] })]],
    ['a type path that is no list', [event({ type_path: 'Event' })]],
    ['a group without its id', [event({ group: { size: 2 } })]],
    ['a calendar’s date without its calendar’s link', [feedDate({ feed_uri: undefined })]],
    ['a calendar’s date whose lifecycle is no text', [feedDate({ status: 1 })]],
    ['a site that is no text', [event({ site: 5 })]],
    ['a description that is no text', [event({ description: 5 })]],
    ['a point whose latitude is text', [event({ point: { lat: '47.37', lon: 8.54 } })]],
  ])(
    'takes a page asked with its cards that has %s as a failed read: the list of events and the map read them',
    async (_name, items) => {
      const report = vi.spyOn(Logger, 'error').mockImplementation(() => {});
      mocks.search.mockResolvedValue({ items, cursor: null, reach_truncated: false });
      mocks.stream.mockResolvedValue({ uris: ['https://example.com/latest'], reachedEnd: true });

      await expect(
        ResourceController.fetchSearchPage({ query: recentTags({ sort: 'activity' }), limit: 10, withCards: true }),
      ).rejects.toMatchObject({
        service: ErrorService.Pinakes,
        operation: 'searchResources',
        message: 'Failed to search external resources',
      });
      expect(report).toHaveBeenCalledTimes(1);
      report.mockRestore();
    },
  );

  it('reads a row’s card only for a page asked with its cards: a list of links shows the same page', async () => {
    mocks.search.mockResolvedValue({ items: [event({ name: 5 })], cursor: null, reach_truncated: false });

    await expect(
      ResourceController.fetchSearchPage({ query: recentTags({ sort: 'activity' }), limit: 10 }),
    ).resolves.toMatchObject({ source: 'pinakes', uris: ['https://example.com/concert'] });
  });

  it('gives a page asked with its cards whose rows are as specified, a calendar’s dates too', async () => {
    const items = [
      event({ start: '2026-11-15T19:00:00Z', end: null, group: { id: 'g', size: 2 } }),
      feedDate({ recurrence_id: null, status: 'cancelled' }),
    ];
    mocks.search.mockResolvedValue({ items, cursor: null, reach_truncated: false });

    await expect(
      ResourceController.fetchSearchPage({ query: recentTags({ sort: 'activity' }), limit: 10, withCards: true }),
    ).resolves.toMatchObject({ source: 'pinakes', cards: items });
  });

  it('drops a row’s other spellings that are no list of texts, so the list merging a calendar’s dates shows every row', async () => {
    const items = eventsFixture.items.map((item) =>
      item.uri === 'https://luma.com/example-meetup' ? { ...item, aliases: {} } : item,
    );
    mocks.search.mockResolvedValue({ items, cursor: null, reach_truncated: false });

    const page = await ResourceController.fetchSearchPage({ query: recentTags(), limit: 10, withCards: true });

    expect(page.cards).toHaveLength(items.length);
    expect(mergeResourceInstances([], page.cards ?? []).map((row) => row.uri)).toEqual(items.map((item) => item.uri));
    expect(page.cards?.find((row) => row.uri === 'https://luma.com/example-meetup')).toMatchObject({
      aliases: undefined,
    });
  });

  it.each([
    ['stream', { type: 1 }],
    ['episodes', {}],
    ['tz', 5],
    ['all_day', 'yes'],
    ['venue', { name: {} }, {}],
    ['address', 'Zurich'],
    ['organizer', 5],
    ['attendance', 5],
    ['event_status', 42],
    ['category', 5],
    ['facts', 'none'],
  ])(
    'gives a calendar’s date with a malformed `%s` without it, the same date of the same calendar',
    async (name, value, kept?: object) => {
      const date = feedDate({ recurrence_id: '20261115T190000Z', status: 'cancelled' });
      const others = {
        start: '2026-11-15T19:00:00Z',
        stream: { url: 'https://example.com/a.mp3', type: 'audio/mpeg', preview: false },
        tz: 'Europe/Zurich',
        all_day: false,
        venue: { name: 'Kaufleuten' },
        address: { street: 'Pelikanplatz', city: 'Zurich' },
        organizer: { name: 'Alice Example', url: 'https://example.com/alice' },
        attendance: 'offline',
        event_status: 'cancelled',
        category: 'music',
        facts: { performer: 'Alice Example' },
      };
      const row = { ...date, ...others, [name]: value };
      mocks.search.mockResolvedValue({ items: [row], cursor: null, reach_truncated: false });

      const page = await ResourceController.fetchSearchPage({ query: recentTags(), limit: 10, withCards: true });

      // Every other field read of a row stays, its links and its instance too
      expect(page.cards).toEqual([{ ...date, ...others, [name]: kept }]);
      expect(page.calendars).toEqual(['https://example.com/feed.ics', 'https://example.com/concert']);
    },
  );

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

  it('returns each search row card keyed by its row URI', async () => {
    const byRef = card('isbn:9780262033848', ['https://openlibrary.org/books/OL1M']);
    const direct = card('https://example.com/a', []);
    mocks.search.mockResolvedValue({ items: [byRef, direct], cursor: null, reach_truncated: false });

    const result = await ResourceController.fetchSearchPage({ query: recentTags(), limit: 10 });

    expect(result.uris).toEqual(['https://openlibrary.org/books/OL1M', 'https://example.com/a']);
    expect(result.cardsByUri).toEqual({
      'https://openlibrary.org/books/OL1M': byRef,
      'https://example.com/a': direct,
    });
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

  it('gives nothing for a cached page whose facets are not as specified', () => {
    const query = recentTags({ hosts: ['open.spotify.com'], extraFacets: ['host'] });
    mocks.cachedFacets.mockReturnValue({ host: {} });
    expect(ResourceController.getCachedHostFacets(query, 1)).toBeUndefined();
    mocks.cachedFacets.mockReturnValue({ host: [{ host: 'open.spotify.com', count: 'many' }] });
    expect(ResourceController.getCachedHostFacets(query, 1)).toBeUndefined();
    mocks.cachedFacets.mockReturnValue({ host: [{ host: 'open.spotify.com', site: null, count: 3 }], type: {} });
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

  it('leaves out a row without a link to show, which takes none of the six places', async () => {
    mocks.search.mockResolvedValue({
      items: [
        place('self'),
        { id: 'no-link', refs: [], point: { lat: 47.37, lon: 8.54 } },
        { id: 'no-refs', uri: 'https://www.openstreetmap.org/node/no-refs', point: { lat: 47.37, lon: 8.54 } },
        { ...place('blank'), uri: ' ', refs: [] },
        null,
        ...['a', 'b', 'c', 'd', 'e', 'f'].map((id) => place(id)),
      ],
      cursor: null,
      reach_truncated: false,
    });

    await expect(ResourceController.fetchNearbyPlaces({ point, self: { id: 'self' } })).resolves.toEqual(
      ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => `https://www.openstreetmap.org/node/${id}`),
    );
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
