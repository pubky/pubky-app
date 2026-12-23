import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { omit } from 'lodash-es';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PINAKES_REQUEST_TIMEOUT_MS } from '@/config/pinakes';
import { ClientErrorCode, NetworkErrorCode, RateLimitErrorCode, ServerErrorCode } from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { Logger } from '@/libs/logger/logger';
import { clearAllQueryClients } from '@/libs/query-client/query-client.factory';
import { asOpaque } from '@/test-utils/type-assertions';
import articleFixture from './fixtures/by-uri.article.json';
import bookFixture from './fixtures/by-uri.book.json';
import eventFixture from './fixtures/by-uri.event.json';
import instagramBlockedFixture from './fixtures/by-uri.instagram-blocked.json';
import mbArtistSparseEnrichedFixture from './fixtures/by-uri.mb-artist-sparse.enriched.json';
import mbArtistSparseFixture from './fixtures/by-uri.mb-artist-sparse.json';
import mbGroupEnrichedFixture from './fixtures/by-uri.mb-group.enriched.json';
import mbGroupFixture from './fixtures/by-uri.mb-group.json';
import mbRecordingEnrichedFixture from './fixtures/by-uri.mb-recording.enriched.json';
import mbRecordingFixture from './fixtures/by-uri.mb-recording.json';
import mbReleaseGroupEnrichedFixture from './fixtures/by-uri.mb-release-group.enriched.json';
import mbReleaseGroupFixture from './fixtures/by-uri.mb-release-group.json';
import missingFixture from './fixtures/by-uri.missing.json';
import movieFixture from './fixtures/by-uri.movie.json';
import musicRecordingFixture from './fixtures/by-uri.music-recording.json';
import natureArticleFixture from './fixtures/by-uri.nature-article.json';
import placeFixture from './fixtures/by-uri.place.json';
import placeCafeFixture from './fixtures/by-uri.place-cafe.json';
import podcastFixture from './fixtures/by-uri.podcast.json';
import pubkyFixture from './fixtures/by-uri.pubky.json';
import scholarlyArticleFixture from './fixtures/by-uri.scholarly-article.json';
import unreachableFixture from './fixtures/by-uri.unreachable.json';
import videoFixture from './fixtures/by-uri.video.json';
import groupFixture from './fixtures/group.video.json';
import occurrencesFixture from './fixtures/occurrences.holidays.json';
import eventsFixture from './fixtures/search.events.json';
import nearbyFixture from './fixtures/search.places-nearby.json';
import relatedBecauseFixture from './fixtures/search.related.because.json';
import relatedFixture from './fixtures/search.related.json';
import typeFacetFixture from './fixtures/search.type-facet.json';
import { isPinakesBusy, PinakesService } from './pinakes';
import { PINAKES_UNSETTLED_CARD_STALE_TIME_MS, pinakesQueryClient } from './pinakes.query-client';
import {
  PinakesStatus,
  type TPinakesGroupDetail,
  type TPinakesOccurrencePage,
  type TPinakesResourceDetail,
  type TPinakesSearchResponse,
} from './pinakes.types';

const mocks = vi.hoisted(() => ({
  pinakesUrl: 'https://pinakes.example' as string | undefined,
}));

vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  getPinakesUrl: () => mocks.pinakesUrl,
}));

const mockFetch = vi.fn();
global.fetch = asOpaque<typeof global.fetch>(mockFetch);

// The captured responses, typed: a field the hand-written types get wrong fails the typecheck.
const RESOURCE_FIXTURES: Record<string, TPinakesResourceDetail> = {
  video: videoFixture,
  article: articleFixture,
  place: placeFixture,
  'place-cafe': placeCafeFixture,
  event: eventFixture,
  book: bookFixture,
  'scholarly-article': scholarlyArticleFixture,
  'nature-article': natureArticleFixture,
  podcast: podcastFixture,
  movie: movieFixture,
  'music-recording': musicRecordingFixture,
  pubky: pubkyFixture,
  missing: missingFixture,
  unreachable: unreachableFixture,
  'mb-release-group': mbReleaseGroupFixture,
  'mb-artist-sparse': mbArtistSparseFixture,
  'mb-recording': mbRecordingFixture,
  'mb-group': mbGroupFixture,
  'instagram-blocked': instagramBlockedFixture,
};
// Stable captures with only the enrichment fields of the Pinakes contract added (fixtures README).
const ENRICHED_FIXTURES: Record<string, TPinakesResourceDetail> = {
  'mb-release-group': mbReleaseGroupEnrichedFixture,
  'mb-artist-sparse': mbArtistSparseEnrichedFixture,
  'mb-recording': mbRecordingEnrichedFixture,
  'mb-group': mbGroupEnrichedFixture,
};
const GROUP_FIXTURE: TPinakesGroupDetail = groupFixture;
const RELATED_FIXTURE: TPinakesSearchResponse = relatedFixture;
const RELATED_BECAUSE_FIXTURE: TPinakesSearchResponse = relatedBecauseFixture;
const TYPE_FACET_FIXTURE: TPinakesSearchResponse = typeFacetFixture;
const EVENTS_FIXTURE: TPinakesSearchResponse = eventsFixture;
const NEARBY_FIXTURE: TPinakesSearchResponse = nearbyFixture;
const OCCURRENCES_FIXTURE: TPinakesOccurrencePage = occurrencesFixture;

/** The captured body as served, byte for byte. */
function capturedBody(name: string): string {
  return readFileSync(join(__dirname, 'fixtures', `${name}.json`), 'utf8');
}

function capturedResponse(name: string, status = 200): Response {
  return new Response(capturedBody(name), { status, headers: { 'Content-Type': 'application/json' } });
}

function requestedUrl(call = 0): URL {
  return new URL(String(mockFetch.mock.calls[call][0]));
}

beforeEach(() => {
  pinakesQueryClient.clear();
  mocks.pinakesUrl = 'https://pinakes.example';
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe('constructed fixtures', () => {
  it('say on each related row why it is listed', () => {
    for (const card of RELATED_BECAUSE_FIXTURE.items) {
      expect(card.because?.shared).toBeGreaterThan(0);
      expect(card.because?.taggers.length).toBeGreaterThan(0);
      expect(card.because?.taggers.length).toBeLessThanOrEqual(3);
    }
  });
});

describe('captured fixtures', () => {
  it('carry the ok, missing and unreachable statuses', () => {
    const statuses = new Set(Object.values(RESOURCE_FIXTURES).map((card) => card.status));

    expect(statuses).toEqual(new Set([PinakesStatus.OK, PinakesStatus.MISSING, PinakesStatus.UNREACHABLE]));
  });

  it('include a pubky:// card with a pubky:// image and a client that opens it', () => {
    expect(pubkyFixture.uri).toMatch(/^pubky:\/\//);
    expect(pubkyFixture.image).toMatch(/^pubky:\/\//);
    expect(pubkyFixture.open_in).toEqual([{ client: 'Loopky', url: expect.stringMatching(/^https:\/\//) }]);
  });

  it.each(Object.keys(ENRICHED_FIXTURES))('add only image, description and credits to the %s capture', (name) => {
    const enrichment = ['image', 'description', 'credits'];

    expect(omit(ENRICHED_FIXTURES[name], enrichment)).toStrictEqual(omit(RESOURCE_FIXTURES[name], enrichment));
    expect(ENRICHED_FIXTURES[name].credits).toEqual(expect.any(Array));
  });

  it('place every card type in the schema.org tree, root first', () => {
    for (const card of [...Object.values(RESOURCE_FIXTURES), ...GROUP_FIXTURE.members, ...RELATED_FIXTURE.items]) {
      expect(card.type_path[0]).toBe('Thing');
      if (card.type) expect(card.type_path.at(-1)).toBe(card.type);
    }
    for (const facet of TYPE_FACET_FIXTURE.facets?.type ?? []) {
      expect(facet.type_path.at(-1)).toBe(facet.type);
    }
  });
});

describe('captured place and event fixtures', () => {
  it('list a calendar’s occurrences as rows with the feed’s id and link, told apart by their instance', () => {
    const occurrences = EVENTS_FIXTURE.items.filter((card) => card.occurrence);
    expect(occurrences.length).toBeGreaterThan(1);
    expect(new Set(occurrences.map((card) => card.id)).size).toBe(1);
    expect(new Set(occurrences.map((card) => card.uri)).size).toBe(1);
    expect(new Set(occurrences.map((card) => card.occurrence?.uid)).size).toBe(occurrences.length);
    expect(occurrences.every((card) => card.occurrence?.feed_id === card.id)).toBe(true);
  });

  it('give an occurrence its own lifecycle status, apart from the card’s read status', () => {
    for (const card of OCCURRENCES_FIXTURE.items) {
      expect(card.status).toBe(PinakesStatus.OK);
      expect(card.occurrence?.status).toBe('scheduled');
    }
    expect(OCCURRENCES_FIXTURE.cursor).toEqual(expect.any(String));
  });

  it('list the places around a point with their points, the place itself among them', () => {
    expect(NEARBY_FIXTURE.items).toHaveLength(7);
    expect(NEARBY_FIXTURE.items.every((card) => card.point)).toBe(true);
    expect(NEARBY_FIXTURE.items.map((card) => card.id)).toContain(placeCafeFixture.id);
  });
});

describe('PinakesService.fetchOccurrences', () => {
  it('asks the resource’s occurrences from an RFC 3339 time on, with the limit and the cursor', async () => {
    mockFetch.mockResolvedValue(capturedResponse('occurrences.holidays'));

    await expect(
      PinakesService.fetchOccurrences('2950248974677c9ca34f1f67b8a2da80', {
        from: '2026-11-13T00:00:00Z',
        limit: 3,
        cursor: 'next page',
      }),
    ).resolves.toEqual(occurrencesFixture);

    const url = requestedUrl();
    expect(url.pathname).toBe('/v1/resources/2950248974677c9ca34f1f67b8a2da80/occurrences');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      from: '2026-11-13T00:00:00Z',
      limit: '3',
      cursor: 'next page',
    });
  });

  it('encodes the ID as one path segment and sends no cursor without one', async () => {
    mockFetch.mockResolvedValue(capturedResponse('occurrences.holidays'));

    await PinakesService.fetchOccurrences('a/b', { from: '2026-11-13T00:00:00Z', limit: 3 });

    expect(requestedUrl().pathname).toBe('/v1/resources/a%2Fb/occurrences');
    expect(requestedUrl().searchParams.has('cursor')).toBe(false);
  });

  it.each(['now', 'now+7d', '2026-11-13', '1794528000000', ''])(
    'never sends a start Pinakes refuses on this route (%s): it fails before any request',
    async (from) => {
      const error = await PinakesService.fetchOccurrences('id', { from, limit: 3 }).catch((e: unknown) => e);

      expect(error).toMatchObject({ category: ErrorCategory.Validation });
      expect(mockFetch).not.toHaveBeenCalled();
    },
  );

  it('answers an unknown resource (404) as nothing, and nothing without Pinakes', async () => {
    mockFetch.mockResolvedValue(new Response(null, { status: 404 }));
    await expect(
      PinakesService.fetchOccurrences('gone', { from: '2026-11-13T00:00:00Z', limit: 3 }),
    ).resolves.toBeNull();

    mocks.pinakesUrl = undefined;
    mockFetch.mockClear();
    await expect(PinakesService.fetchOccurrences('id', { from: '2026-11-13T00:00:00Z', limit: 3 })).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('fails with the status when Pinakes refuses the page (an expired cursor), without asking again', async () => {
    mockFetch.mockResolvedValue(new Response('{"error":"invalid cursor"}', { status: 400 }));

    const error = await PinakesService.fetchOccurrences('id', {
      from: '2026-11-13T00:00:00Z',
      limit: 3,
      cursor: 'stale',
    }).catch((e: unknown) => e);

    expect(error).toMatchObject({ context: expect.objectContaining({ statusCode: 400 }) });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  describe('a first page read again in the same window (a list started over)', () => {
    const FEED = '2950248974677c9ca34f1f67b8a2da80';
    // The same minute: the same `from`, so the same request as the page the cache holds
    const window = { from: '2026-11-13T17:05:00Z', limit: 5 };
    const page = (cursor: string) =>
      new Response(JSON.stringify({ ...OCCURRENCES_FIXTURE, cursor }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    it('answers a plain read from the cache: the page with the cursor it had', async () => {
      mockFetch.mockResolvedValueOnce(page('expired')).mockResolvedValueOnce(page('new'));

      await expect(PinakesService.fetchOccurrences(FEED, window)).resolves.toMatchObject({ cursor: 'expired' });
      await expect(PinakesService.fetchOccurrences(FEED, window)).resolves.toMatchObject({ cursor: 'expired' });

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('asks Pinakes again when fresh, for a new cursor, and keeps that page for the next plain read', async () => {
      mockFetch.mockResolvedValueOnce(page('expired')).mockResolvedValueOnce(page('new'));
      await expect(PinakesService.fetchOccurrences(FEED, window)).resolves.toMatchObject({ cursor: 'expired' });

      await expect(PinakesService.fetchOccurrences(FEED, window, { fresh: true })).resolves.toMatchObject({
        cursor: 'new',
      });

      expect(mockFetch).toHaveBeenCalledTimes(2);
      // The same request both times: `fresh` is the app's own, never a parameter Pinakes is sent
      expect(String(mockFetch.mock.calls[1][0])).toBe(String(mockFetch.mock.calls[0][0]));
      expect(Object.fromEntries(requestedUrl(1).searchParams)).toEqual({ from: window.from, limit: '5' });
      await expect(PinakesService.fetchOccurrences(FEED, window)).resolves.toMatchObject({ cursor: 'new' });
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });
});

describe('PinakesService.fetchCardByUri', () => {
  it.each(Object.keys(RESOURCE_FIXTURES))('returns the %s card as Pinakes serves it', async (name) => {
    mockFetch.mockResolvedValue(capturedResponse(`by-uri.${name}`));

    await expect(PinakesService.fetchCardByUri('https://example.com/a')).resolves.toEqual(RESOURCE_FIXTURES[name]);
  });

  it('asks by-uri with the link as one encoded query parameter', async () => {
    mockFetch.mockResolvedValue(capturedResponse('by-uri.video'));
    const uri = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1#x';

    await PinakesService.fetchCardByUri(uri);

    const url = requestedUrl();
    expect(url.origin + url.pathname).toBe('https://pinakes.example/v1/resources/by-uri');
    expect(url.searchParams.get('uri')).toBe(uri);
    expect([...url.searchParams.keys()]).toEqual(['uri']);
    expect(mockFetch.mock.calls[0][1]).toEqual({ method: 'GET', signal: expect.any(AbortSignal) });
  });

  it('keeps a path prefix of the configured origin and drops its trailing slash', async () => {
    mocks.pinakesUrl = 'https://example.org/pinakes/';
    mockFetch.mockResolvedValue(capturedResponse('by-uri.video'));

    await PinakesService.fetchCardByUri('isbn:9780140328721');

    expect(requestedUrl().pathname).toBe('/pinakes/v1/resources/by-uri');
  });

  it('answers an unknown link (404) as no card, without an error', async () => {
    mockFetch.mockResolvedValue(capturedResponse('by-uri.not-found', 404));

    await expect(PinakesService.fetchCardByUri('https://example.com/unknown')).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('makes no request when Pinakes is not configured', async () => {
    mocks.pinakesUrl = undefined;

    await expect(PinakesService.fetchCardByUri('https://example.com/a')).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('makes no request for a link longer than Pinakes accepts', async () => {
    await expect(PinakesService.fetchCardByUri(`https://example.com/${'é'.repeat(1020)}`)).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('serves a second read of the same link from the cache, and shares one in flight', async () => {
    mockFetch.mockImplementation(() => Promise.resolve(capturedResponse('by-uri.video')));

    await Promise.all([
      PinakesService.fetchCardByUri('https://example.com/a'),
      PinakesService.fetchCardByUri('https://example.com/a'),
    ]);
    await PinakesService.fetchCardByUri('https://example.com/a');

    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('throws a Pinakes client error for a 400, without retrying', async () => {
    mockFetch.mockResolvedValue(
      new Response('{"error":"invalid uri"}', { status: 400, headers: { 'Content-Type': 'application/json' } }),
    );

    // A link that does not parse is never sent (see 'with credentials'); one Pinakes refuses is.
    await expect(PinakesService.fetchCardByUri('urn:x-test:refused')).rejects.toMatchObject({
      code: ClientErrorCode.BAD_REQUEST,
      service: ErrorService.Pinakes,
      context: { endpoint: 'https://pinakes.example/v1/resources/by-uri', statusCode: 400 },
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('retries a 500 once, as Pinakes advises, then throws', async () => {
    vi.useFakeTimers();
    mockFetch.mockImplementation(() => Promise.resolve(new Response('{"error":"internal"}', { status: 500 })));

    const result = PinakesService.fetchCardByUri('https://example.com/a');
    const assertion = expect(result).rejects.toMatchObject({ code: ServerErrorCode.INTERNAL_ERROR });
    await vi.runAllTimersAsync();
    await assertion;

    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('falls back at once on a 429 instead of waiting out Retry-After', async () => {
    mockFetch.mockResolvedValue(
      new Response('{"error":"rate limited"}', { status: 429, headers: { 'Retry-After': '60' } }),
    );

    await expect(PinakesService.fetchCardByUri('https://example.com/a')).rejects.toMatchObject({
      code: RateLimitErrorCode.RATE_LIMITED,
      service: ErrorService.Pinakes,
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('retries a connection failure once, then throws a Network error', async () => {
    vi.useFakeTimers();
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

    const result = PinakesService.fetchCardByUri('https://example.com/a');
    const assertion = expect(result).rejects.toMatchObject({
      category: ErrorCategory.Network,
      service: ErrorService.Pinakes,
    });
    await vi.runAllTimersAsync();
    await assertion;

    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('ends a stalled request at the deadline, retries once, then throws a Network error', async () => {
    vi.useFakeTimers();
    // Node's AbortSignal.timeout runs on internal timers the fake clock cannot advance: the same
    // signal, on the faked setTimeout.
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const abort = new AbortController();
      setTimeout(() => abort.abort(new DOMException('signal timed out', 'TimeoutError')), ms);
      return abort.signal;
    });
    mockFetch.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );

    const result = PinakesService.fetchCardByUri('https://example.com/a');
    const assertion = expect(result).rejects.toMatchObject({
      code: NetworkErrorCode.CONNECTION_FAILED,
      service: ErrorService.Pinakes,
    });
    await vi.advanceTimersByTimeAsync(PINAKES_REQUEST_TIMEOUT_MS - 1);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    await vi.runAllTimersAsync();
    await assertion;

    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('reads an unknown link again after 30 s, a known one only after five minutes', async () => {
    vi.useFakeTimers();
    mockFetch.mockImplementation(() => Promise.resolve(capturedResponse('by-uri.not-found', 404)));
    await PinakesService.fetchCardByUri('https://example.com/new');
    mockFetch.mockImplementation(() => Promise.resolve(capturedResponse('by-uri.video')));
    await PinakesService.fetchCardByUri('https://example.com/known');

    vi.advanceTimersByTime(PINAKES_UNSETTLED_CARD_STALE_TIME_MS + 1);
    await PinakesService.fetchCardByUri('https://example.com/new');
    await PinakesService.fetchCardByUri('https://example.com/known');

    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(requestedUrl(2).searchParams.get('uri')).toBe('https://example.com/new');
  });

  it('keeps the linked URI out of the error context', async () => {
    mockFetch.mockResolvedValue(new Response('{"error":"bad"}', { status: 400 }));

    const error = await PinakesService.fetchCardByUri('https://example.com/private?token=secret').catch((e) => e);

    expect(JSON.stringify(error.context)).not.toContain('secret');
  });

  it.each([
    ['a failed connection', () => new TypeError('Failed to fetch')],
    ['an aborted request', () => new DOMException('The operation was aborted.', 'AbortError')],
  ])('keeps the link out of the error context and the console report of %s', async (_case, rejection) => {
    vi.useFakeTimers();
    const report = vi.spyOn(Logger, 'error').mockImplementation(() => {});
    mockFetch.mockImplementation(() => Promise.reject(rejection()));

    const result = PinakesService.fetchCardByUri('https://example.org/private?token=secret').catch((e) => e);
    await vi.runAllTimersAsync();
    const error = await result;

    expect(error.service).toBe(ErrorService.Pinakes);
    expect(error.context.url).toBe('https://pinakes.example/v1/resources/by-uri');
    expect(JSON.stringify(error.context)).not.toContain('uri=');
    expect(report).toHaveBeenCalled();
    expect(JSON.stringify(report.mock.calls)).not.toMatch(/uri=|example\.org|secret/);
    // The link itself was asked for.
    expect(requestedUrl().searchParams.get('uri')).toBe('https://example.org/private?token=secret');
  });
});

describe('PinakesService.fetchCardByUri recheck', () => {
  it('asks again past the cache when fresh, and keeps the answer for the next plain read', async () => {
    mockFetch.mockImplementation(() => Promise.resolve(capturedResponse('by-uri.not-found', 404)));
    await expect(PinakesService.fetchCardByUri('https://example.com/soon')).resolves.toBeNull();
    mockFetch.mockImplementation(() => Promise.resolve(capturedResponse('by-uri.video')));

    await expect(PinakesService.fetchCardByUri('https://example.com/soon', { fresh: true })).resolves.toEqual(
      videoFixture,
    );
    await expect(PinakesService.fetchCardByUri('https://example.com/soon')).resolves.toEqual(videoFixture);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});

describe('PinakesService.fetchCardByUri with a longest age', () => {
  it('answers a read no older than that from the cache, and asks again for an older one', async () => {
    vi.useFakeTimers();
    mockFetch.mockImplementation(() => Promise.resolve(capturedResponse('by-uri.video')));
    await PinakesService.fetchCardByUri(videoFixture.uri);

    // Just read: nothing newer to ask for
    await PinakesService.fetchCardByUri(videoFixture.uri, { maxAge: 30_000 });
    await vi.advanceTimersByTimeAsync(29_000);
    await PinakesService.fetchCardByUri(videoFixture.uri, { maxAge: 30_000 });
    expect(mockFetch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(2_000);
    await PinakesService.fetchCardByUri(videoFixture.uri, { maxAge: 30_000 });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    // The card it read is the link's card for every other read, for its five minutes
    await PinakesService.fetchCardByUri(videoFixture.uri);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});

describe('PinakesService.fetchCardByUri with a longest age above the cache’s own', () => {
  it('never keeps a link Pinakes did not know longer than its 30 s', async () => {
    vi.useFakeTimers();
    mockFetch.mockImplementation(() => Promise.resolve(capturedResponse('by-uri.not-found', 404)));
    await PinakesService.fetchCardByUri('https://example.com/new');

    await vi.advanceTimersByTimeAsync(PINAKES_UNSETTLED_CARD_STALE_TIME_MS + 1);
    await PinakesService.fetchCardByUri('https://example.com/new', { maxAge: 10 * 60 * 1000 });

    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});

describe('PinakesService.resolveCard', () => {
  const URI = 'https://www.fedlex.admin.ch/eli/cc/2022/151/de';
  const json = (body: unknown, status: number) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  it('posts the link to /v1/resolve and returns the card read (200)', async () => {
    mockFetch.mockResolvedValue(json(videoFixture, 200));

    await expect(PinakesService.resolveCard(URI)).resolves.toEqual(videoFixture);
    expect(mockFetch.mock.calls[0][0]).toBe('https://pinakes.example/v1/resolve');
    expect(mockFetch.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uri: URI }),
    });
  });

  it('returns the pending card of a link still being read (202)', async () => {
    const pending = { ...videoFixture, status: PinakesStatus.PENDING, name: null };
    mockFetch.mockResolvedValue(json(pending, 202));

    await expect(PinakesService.resolveCard(URI)).resolves.toEqual(pending);
  });

  it.each([400, 404, 405])('answers no card, quietly, on a %i (a refusal or no route)', async (status) => {
    const report = vi.spyOn(Logger, 'error').mockImplementation(() => {});
    mockFetch.mockResolvedValue(json({ error: 'no' }, status));

    await expect(PinakesService.resolveCard(URI)).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(report).not.toHaveBeenCalled();
  });

  it.each([429, 503])(
    'answers busy, quietly, with its Retry-After on a %i (a budget used up for now)',
    async (status) => {
      const report = vi.spyOn(Logger, 'error').mockImplementation(() => {});
      mockFetch.mockResolvedValue(
        new Response('{"error":"busy"}', {
          status,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '42' },
        }),
      );

      await expect(PinakesService.resolveCard(URI)).resolves.toEqual({ busy: true, retryAfterMs: 42_000 });
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(report).not.toHaveBeenCalled();
    },
  );

  it('answers busy with no Retry-After when Pinakes names none', async () => {
    mockFetch.mockResolvedValue(json({ error: 'busy' }, 429));

    await expect(PinakesService.resolveCard(URI)).resolves.toEqual({ busy: true, retryAfterMs: null });
  });

  it.each([500, 502])('answers busy on a %i, and reports it', async (status) => {
    const report = vi.spyOn(Logger, 'error').mockImplementation(() => {});
    mockFetch.mockResolvedValue(json({ error: 'no' }, status));

    await expect(PinakesService.resolveCard(URI)).resolves.toEqual({ busy: true, retryAfterMs: null });
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0][0]).toBe(`[${ErrorService.Pinakes}:resolveCard]`);
  });

  it('answers busy when the request fails', async () => {
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(PinakesService.resolveCard(URI)).resolves.toEqual({ busy: true, retryAfterMs: null });
  });

  it('answers no card for a malformed answer', async () => {
    vi.spyOn(Logger, 'error').mockImplementation(() => {});
    mockFetch.mockResolvedValue(
      new Response('not json', { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );

    await expect(PinakesService.resolveCard(URI)).resolves.toBeNull();
  });

  it('makes no request when Pinakes is not configured', async () => {
    mocks.pinakesUrl = undefined;

    await expect(PinakesService.resolveCard(URI)).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it.each(['https://alice:secret@example.com/draft', 'https://alice@example.com/draft', 'not a link'])(
    'never sends %s, a link with credentials or one that does not parse',
    async (uri) => {
      await expect(PinakesService.resolveCard(uri)).resolves.toBeNull();
      expect(mockFetch).not.toHaveBeenCalled();
    },
  );
});

describe('PinakesService.fetchCardByUri with credentials', () => {
  it.each([
    'https://alice@example.invalid/a',
    'https://alice:secret@example.invalid/a',
    'https://:secret@example.invalid/a',
    'https://alice%40home:s%3Acret@example.invalid/a',
    'not a link',
    'https://example.invalid/?u=https://alice:secret@other.invalid/',
    'https://outer.invalid/https://a&b:secret@example.invalid',
  ])('never sends %s, a link with a username or password or one that does not parse', async (uri) => {
    await expect(PinakesService.fetchCardByUri(uri)).resolves.toBeNull();
    await expect(PinakesService.resolveCard(uri)).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it.each([
    'https://example.invalid/@alice',
    'https://example.invalid/a?by=alice@example.invalid',
    'isbn:9780140328721',
    'geo:52.5,13.4',
    'doi:10.1038/nature12373',
    'btc:block/00000000000000000000a1b2c3d4e5f60718293a4b5c6d7e8f9012345678ab',
    'pubky://b6ckahqgnadg3pto8g77kityum1bkmdqdgngryzekmixyqn4d8no/pub/example/a',
    'https://twitter.com/intent/tweet?url=https://example.invalid&text=hi%20@bob',
  ])('still reads %s', async (uri) => {
    mockFetch.mockResolvedValue(capturedResponse('by-uri.video'));

    await PinakesService.fetchCardByUri(uri);
    expect(requestedUrl().searchParams.get('uri')).toBe(uri);
  });
});

describe('PinakesService.seedCardByUri', () => {
  it('serves the seeded card to the link’s next card read without a request', async () => {
    PinakesService.seedCardByUri('https://example.com/seeded', videoFixture);

    await expect(PinakesService.fetchCardByUri('https://example.com/seeded')).resolves.toBe(videoFixture);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('PinakesService.fetchCardById', () => {
  it('reads one card by its ID, as one path segment', async () => {
    mockFetch.mockResolvedValue(capturedResponse('by-uri.video'));

    await expect(PinakesService.fetchCardById('a/b')).resolves.toEqual(videoFixture);
    expect(requestedUrl().pathname).toBe('/v1/resources/a%2Fb');
  });
});

describe('PinakesService.fetchRelated', () => {
  it('returns the related cards Pinakes ranked', async () => {
    mockFetch.mockResolvedValue(capturedResponse('search.related'));

    await expect(PinakesService.fetchRelated(videoFixture.id, 5)).resolves.toEqual(RELATED_FIXTURE.items);

    const url = requestedUrl();
    expect(url.pathname).toBe('/v1/search');
    expect(url.searchParams.get('related')).toBe(videoFixture.id);
    expect(url.searchParams.get('limit')).toBe('5');
  });

  it('returns no cards when none are related', async () => {
    mockFetch.mockResolvedValue(new Response('{"items":[],"cursor":null,"reach_truncated":false}', { status: 200 }));

    await expect(PinakesService.fetchRelated('00000000000000000000000000000000', 5)).resolves.toEqual([]);
  });

  it('makes no request when Pinakes is not configured', async () => {
    mocks.pinakesUrl = undefined;

    await expect(PinakesService.fetchRelated(videoFixture.id, 5)).resolves.toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('PinakesService.search', () => {
  const PAGE: TPinakesSearchResponse = {
    items: [],
    cursor: 'next',
    reach_truncated: false,
    facets: {
      type: [{ type: 'MusicRecording', type_path: ['Thing', 'CreativeWork', 'MusicRecording'], count: 55 }],
      tags: [{ label: 'track', count: 29 }],
    },
  };

  it('asks for one page with exactly the parameters it is given', async () => {
    mockFetch.mockResolvedValue(new Response(JSON.stringify(PAGE), { status: 200 }));

    await expect(
      PinakesService.search({ tags: 'music', sort: 'activity', facet: 'type,tags', limit: '10' }),
    ).resolves.toEqual(PAGE);

    const url = requestedUrl();
    expect(url.pathname).toBe('/v1/search');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      tags: 'music',
      sort: 'activity',
      facet: 'type,tags',
      limit: '10',
    });
  });

  it('answers a page asked again from the cache, and nothing without Pinakes or its search', async () => {
    mockFetch.mockImplementation(async () => new Response(JSON.stringify(PAGE), { status: 200 }));
    await PinakesService.search({ tags: 'jazz', limit: '10' });
    await PinakesService.search({ tags: 'jazz', limit: '10' });
    expect(mockFetch).toHaveBeenCalledTimes(1);

    mockFetch.mockResolvedValue(new Response(null, { status: 404 }));
    await expect(PinakesService.search({ tags: 'nothing', limit: '10' })).resolves.toBeNull();

    mocks.pinakesUrl = undefined;
    mockFetch.mockClear();
    await expect(PinakesService.search({ tags: 'music', limit: '10' })).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it.each([
    ['q', 'https://alice:hunter2@example.invalid/private/report'],
    ['q', 'see https://alice@example.invalid'],
    ['q', 'listen https://alice:p w@example.invalid'],
    ['q', 'go https://a b: p@x.invalid'],
    ['q', 'go https://a b:@x.invalid'],
    ['q', 'go https://a b:p@x.invalid'],
    ['q', 'go https://a b: p@x.invalid thanks @alice'],
    ['q', 'listen https://my user:p w@x.invalid thanks @bob'],
    ['q', 'https://my user@x.invalid thanks @alice'],
    ['key', 'doi:10.1000/https://alice:hunter2@example.invalid'],
    ['tags', 'music,https://alice:hunter2@example.invalid'],
    ['category', 'amenity/https://alice:hunter2@example.invalid'],
  ])('never sends a search whose %s holds a link with a username or password (%s)', async (name, value) => {
    mockFetch.mockResolvedValue(new Response(JSON.stringify(PAGE), { status: 200 }));

    await expect(PinakesService.search({ [name]: value, sort: 'activity', limit: '10' })).resolves.toBeNull();
    await expect(PinakesService.search({ [name]: value, limit: '10' }, { fresh: true })).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it.each([
    ['q', 'alice@example.invalid'],
    ['q', 'https://example.invalid/@alice'],
    ['q', 'https://example.invalid thanks @alice'],
    ['q', 'go https://example.invalid thanks @alice'],
    ['q', 'https://example.invalid at 10:30 @alice'],
    ['q', 'link https://example.invalid re: @alice'],
    ['tags', 'music,@alice'],
    ['key', 'doi:10.1038/nature12373'],
  ])('sends a search whose %s holds no such link (%s)', async (name, value) => {
    mockFetch.mockResolvedValue(new Response(JSON.stringify(PAGE), { status: 200 }));

    await expect(PinakesService.search({ [name]: value, limit: '10' })).resolves.toEqual(PAGE);
    expect(requestedUrl().searchParams.get(name)).toBe(value);
  });

  it('fails as an AppError with the status when Pinakes refuses the query, without asking again', async () => {
    mockFetch.mockResolvedValue(new Response('{"error":"invalid cursor"}', { status: 400 }));

    const error = await PinakesService.search({ cursor: 'garbage', limit: '10' }).catch((e: unknown) => e);

    expect(error).toMatchObject({ context: expect.objectContaining({ statusCode: 400 }) });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe('PinakesService.fetchGroup', () => {
  it('returns every member card of the group', async () => {
    mockFetch.mockResolvedValue(capturedResponse('group.video'));

    const group = await PinakesService.fetchGroup(groupFixture.id);

    expect(group).toEqual(GROUP_FIXTURE);
    expect(group?.members).toHaveLength(videoFixture.group.size);
    expect(requestedUrl().pathname).toBe(`/v1/groups/${groupFixture.id}`);
  });

  it('answers a group that no longer exists (404) as null', async () => {
    mockFetch.mockResolvedValue(new Response('{"error":"group not found"}', { status: 404 }));

    await expect(PinakesService.fetchGroup('00000000000000000000000000000000')).resolves.toBeNull();
  });

  it('encodes the ID as one path segment', async () => {
    mockFetch.mockResolvedValue(new Response('{"error":"invalid or disabled group"}', { status: 400 }));

    await expect(PinakesService.fetchGroup('../search')).rejects.toMatchObject({ code: ClientErrorCode.BAD_REQUEST });
    expect(requestedUrl().pathname).toBe('/v1/groups/..%2Fsearch');
  });

  it('makes no request when Pinakes is not configured', async () => {
    mocks.pinakesUrl = undefined;

    await expect(PinakesService.fetchGroup(groupFixture.id)).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('PinakesService.fetchGroup for a card that says more than the cached group', () => {
  const { id, members } = GROUP_FIXTURE;
  const [first, second] = members;
  const size = members.length;
  const answer = (cards: unknown[]) =>
    mockFetch.mockImplementation(async () => new Response(JSON.stringify({ ...GROUP_FIXTURE, members: cards })));

  it('gives the cached group where it has the card and as many members', async () => {
    answer(members);
    await PinakesService.fetchGroup(id);

    await expect(PinakesService.fetchGroup(id, { size, member: second.id })).resolves.toEqual(GROUP_FIXTURE);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('asks once past the cache for all cards of a group short of members, and keeps that answer for every reader', async () => {
    answer(members.slice(0, -1));
    await PinakesService.fetchGroup(id);
    answer(members);

    const cards = [first, second].map((card) => PinakesService.fetchGroup(id, { size, member: card.id }));
    await expect(Promise.all(cards)).resolves.toEqual([GROUP_FIXTURE, GROUP_FIXTURE]);
    expect(PinakesService.getCachedGroup(id)).toEqual(GROUP_FIXTURE);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('does not ask again while Pinakes still says otherwise, but does for a size said later', async () => {
    answer(members);
    await PinakesService.fetchGroup(id);
    for (const member of [first.id, second.id, first.id]) {
      await expect(PinakesService.fetchGroup(id, { size: size + 1, member })).resolves.toEqual(GROUP_FIXTURE);
    }
    expect(mockFetch).toHaveBeenCalledTimes(2);

    await PinakesService.fetchGroup(id, { size: size + 2, member: first.id });
    await PinakesService.fetchGroup(id, { size, member: 'a card it does not list' });
    await PinakesService.fetchGroup(id, { size, member: 'a card it does not list' });
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it('asks once where nothing was cached, whatever the answer', async () => {
    answer(members);
    await expect(PinakesService.fetchGroup(id, { size: size + 1, member: first.id })).resolves.toEqual(GROUP_FIXTURE);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('keeps the cached group where the new read fails', async () => {
    answer(members);
    await PinakesService.fetchGroup(id);
    mockFetch.mockImplementation(async () => new Response(null, { status: 429 }));

    await expect(PinakesService.fetchGroup(id, { size: size + 1, member: first.id })).resolves.toEqual(GROUP_FIXTURE);
    expect(PinakesService.getCachedGroup(id)).toEqual(GROUP_FIXTURE);
  });
});

describe('PinakesService.holdCalendarLinks', () => {
  /** What a card shown now knows. */
  const getNamed = (id: string, of: readonly string[]) => PinakesService.holdCalendarLinks().pick(id, of);
  const CALENDAR = 'https://cal.example/zurich@group';
  const REF = 'https://cal.example/zurich';
  const EVENT = 'https://meet.example/1';
  const date = { id: 'date', refs: [REF], occurrence: { feed_id: 'calendar', feed_uri: CALENDAR, uid: '1' } };
  const links = [EVENT, 'https://cal.example/zurich%40group', REF];
  const answer = (body: unknown) =>
    mockFetch.mockResolvedValue(
      new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }),
    );

  const READS: [string, string, () => Promise<unknown>][] = [
    ['a search', 'items', () => PinakesService.search({ tags: 'zurich' })],
    ['related links', 'items', () => PinakesService.fetchRelated('any', 5)],
    [
      'a calendar’s dates',
      'items',
      () => PinakesService.fetchOccurrences('calendar', { from: '2026-12-01T00:00:00Z', limit: 5 }),
    ],
    ['a group', 'members', () => PinakesService.fetchGroup('any')],
    ['a group read past the cache', 'members', () => PinakesService.fetchGroup('any', { size: 9, member: 'event' })],
  ];

  it.each(READS)(
    'tells the links %s named as a calendar’s, in any spelling, until the reads are dropped',
    async (_name, key, read) => {
      const listener = vi.fn();
      const unsubscribe = PinakesService.holdCalendarLinks().subscribe(listener);
      expect(getNamed('event', links)).toEqual([]);

      answer({ [key]: [{ id: 'event' }, null, { occurrence: { feed_id: 1 } }, date], cursor: null });
      await read();
      expect(getNamed('event', links)).toEqual(links.slice(1));
      expect(listener).toHaveBeenCalled();
      // The calendar's own page keeps them
      expect(getNamed('calendar', links)).toEqual([]);

      listener.mockClear();
      pinakesQueryClient.clear();
      expect(getNamed('event', links)).toEqual([]);
      // And the listener goes on after that
      answer({ [key]: [date], cursor: null });
      listener.mockClear();
      await read();
      expect(listener).toHaveBeenCalled();
      unsubscribe();
    },
  );

  it.each(
    READS.flatMap(([name, key, read]) => [
      [name, 'its request', key, read, false] as const,
      [name, 'its body', key, read, true] as const,
    ]),
  )(
    'keeps nothing of %s whose reads were dropped (another account) before %s was in',
    async (_name, _by, key, read, inBody) => {
      let release: (body: string) => void = () => {};
      const text = new Promise<string>((resolve) => (release = resolve));
      // Its body is read either way: the request itself goes on after the read is cancelled
      const body = new ReadableStream({
        start: async (controller) => {
          controller.enqueue(new TextEncoder().encode(await text));
          controller.close();
        },
      });
      const response = () => new Response(body, { headers: { 'Content-Type': 'application/json' } });
      if (key === 'members') {
        // Cached before, without that calendar: the read past the cache is the one dropped
        mockFetch.mockResolvedValueOnce(
          new Response(JSON.stringify({ id: 'any', members: [] }), { headers: { 'Content-Type': 'application/json' } }),
        );
        await PinakesService.fetchGroup('any');
        if (read === READS[3][2]) pinakesQueryClient.clear();
      }
      mockFetch.mockImplementation(async () => {
        if (!inBody) await text;
        return response();
      });
      const answered = read().catch(() => null);
      await new Promise((resolve) => setTimeout(resolve, 5));

      clearAllQueryClients();
      await answered;
      release(JSON.stringify({ [key]: [date], cursor: null }));
      await new Promise((resolve) => setTimeout(resolve, 5));

      expect(getNamed('event', links)).toEqual([]);
      expect(pinakesQueryClient.getQueryCache().getAll()).toEqual([]);
    },
  );

  it('keeps for a card shown before the reads were dropped what it knew then, with what is named since', async () => {
    const OTHER = 'https://cal.example/other';
    const before = PinakesService.holdCalendarLinks();
    const unsubscribe = before.subscribe(() => {});
    answer({ id: 'any', members: [date] });
    await PinakesService.fetchGroup('any');

    clearAllQueryClients();
    const after = PinakesService.holdCalendarLinks();
    expect(before.pick('event', [...links, OTHER])).toEqual(links.slice(1));
    expect(after.pick('event', [...links, OTHER])).toEqual([]);

    // The same link, named by the calendar's own dates too, and another one
    answer({
      id: 'any',
      members: [{ ...date, refs: [OTHER], occurrence: { feed_id: 'event', feed_uri: CALENDAR, uid: '1' } }],
    });
    await PinakesService.fetchGroup('any');
    expect(before.pick('event', [...links, OTHER])).toEqual(links.slice(1));
    expect(before.pick('another event', [...links, OTHER])).toEqual([...links.slice(1), OTHER]);
    expect(after.pick('event', [...links, OTHER])).toEqual([]);
    unsubscribe();
  });

  it('keeps a calendar’s links that a later answer names no more, and says nothing where it names no new one', async () => {
    answer({ id: 'any', members: [date] });
    await PinakesService.fetchGroup('any');
    const listener = vi.fn();
    const unsubscribe = PinakesService.holdCalendarLinks().subscribe(listener);
    answer({ id: 'other', members: [date, { ...date, refs: null }] });
    await PinakesService.fetchGroup('other');
    answer({ id: 'third', members: [] });
    await PinakesService.fetchGroup('third');
    expect(listener).not.toHaveBeenCalled();
    expect(getNamed('event', links)).toEqual(links.slice(1));
    unsubscribe();
  });
});

describe('PinakesService.getCachedGroup', () => {
  it('gives a group another reader already read, without asking Pinakes', async () => {
    expect(PinakesService.getCachedGroup(groupFixture.id)).toBeUndefined();
    mockFetch.mockResolvedValue(capturedResponse('group.video'));
    await PinakesService.fetchGroup(groupFixture.id);
    mockFetch.mockClear();

    expect(PinakesService.getCachedGroup(groupFixture.id)).toEqual(GROUP_FIXTURE);
    expect(PinakesService.getCachedGroup('00000000000000000000000000000000')).toBeUndefined();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('reads for the server’s image route', () => {
  it('reads a card past the shared cache every time and keeps it nowhere', async () => {
    mockFetch.mockImplementation(async () => capturedResponse('by-uri.music-recording'));

    await PinakesService.readCardForImage(musicRecordingFixture.uri);
    await PinakesService.readCardForImage(musicRecordingFixture.uri);

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(requestedUrl().pathname).toBe('/v1/resources/by-uri');
    expect(pinakesQueryClient.getQueryCache().getAll()).toHaveLength(0);
  });

  it('reads a group and a show’s episodes by title, past the shared cache', async () => {
    mockFetch.mockImplementationOnce(async () => capturedResponse('group.video'));
    await expect(PinakesService.readGroupForImage(groupFixture.id)).resolves.toEqual(GROUP_FIXTURE);
    expect(requestedUrl().pathname).toBe(`/v1/groups/${groupFixture.id}`);

    mockFetch.mockImplementationOnce(async () => new Response(JSON.stringify({ items: [] }), { status: 200 }));
    await PinakesService.readEpisodesForImage('show', '12: Old');
    expect(requestedUrl(1).pathname).toBe('/v1/resources/show/episodes');
    expect(requestedUrl(1).searchParams.get('q')).toBe('12: Old');
    expect(PinakesService.getCachedGroup(groupFixture.id)).toBeUndefined();
  });

  it('answers busy with its Retry-After for a 429 without building an error, so nothing is reported', async () => {
    const reported = vi.spyOn(Logger, 'error');
    mockFetch.mockImplementation(async () => new Response(null, { status: 429, headers: { 'retry-after': '60' } }));

    await expect(PinakesService.readCardForImage(musicRecordingFixture.uri)).resolves.toEqual({
      busy: true,
      retryAfterMs: 60_000,
    });
    const group = await PinakesService.readGroupForImage(groupFixture.id);
    expect(isPinakesBusy(group)).toBe(true);

    expect(reported).not.toHaveBeenCalled();
  });

  it('answers busy for a server error without building an error, so nothing is reported', async () => {
    const reported = vi.spyOn(Logger, 'error');
    mockFetch.mockImplementation(async () => new Response(null, { status: 503 }));

    await expect(PinakesService.readCardForImage(musicRecordingFixture.uri)).resolves.toEqual({
      busy: true,
      retryAfterMs: null,
    });
    expect(reported).not.toHaveBeenCalled();
  });

  it('answers a link Pinakes refuses (400) as no card, reporting nothing', async () => {
    const reported = vi.spyOn(Logger, 'error');
    mockFetch.mockImplementation(async () => new Response('{"error":"bad uri"}', { status: 400 }));

    await expect(PinakesService.readCardForImage(musicRecordingFixture.uri)).resolves.toBeNull();
    expect(reported).not.toHaveBeenCalled();
  });

  it('keeps the link out of the error context and the console report of a failed connection', async () => {
    const report = vi.spyOn(Logger, 'error').mockImplementation(() => {});
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

    const error = await PinakesService.readCardForImage('https://example.org/private?token=secret').catch((e) => e);

    expect(error.context.url).toBe('https://pinakes.example/v1/resources/by-uri');
    expect(report).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(report.mock.calls)).not.toMatch(/uri=|example\.org|secret/);
  });

  it('reads nothing without a Pinakes, or for a link it never reads', async () => {
    await expect(PinakesService.readCardForImage('https://user:pass@a.example/')).resolves.toBeNull();
    mocks.pinakesUrl = undefined;
    await expect(PinakesService.readCardForImage(musicRecordingFixture.uri)).resolves.toBeNull();
    await expect(PinakesService.readGroupForImage(groupFixture.id)).resolves.toBeNull();
    await expect(PinakesService.readEpisodesForImage('show', 'x')).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
