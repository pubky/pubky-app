import { hashKey, type Query } from '@tanstack/react-query';
import {
  getPinakesUrl,
  PINAKES_REQUEST_TIMEOUT_MS,
  PINAKES_SEARCH_STALE_MS,
  PINAKES_URI_MAX_BYTES,
} from '@/config/pinakes';
import { ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpResponseToError, safeFetch } from '@/libs/error/error.http';
import { ErrorService } from '@/libs/error/error.types';
import { HttpMethod, HttpStatusCode } from '@/libs/http/http.types';
import { parseResponseOrThrow, parseRetryAfterHeader } from '@/libs/http/response.utils';
import {
  isWholeGroup,
  joinNamedCalendars,
  pickCalendarLinks,
  type TNamedCalendarLinks,
  withNamedCalendars,
} from '@/pipes/resource/resource.events';
import { hasCredentialLink, isResolvableLink } from '@/pipes/resource/resource.search';
import { pinakesCardStaleTime, pinakesQueryClient } from './pinakes.query-client';
import type {
  TPinakesCard,
  TPinakesEpisodePage,
  TPinakesGroupDetail,
  TPinakesGroupExpectation,
  TPinakesOccurrencePage,
  TPinakesResourceDetail,
  TPinakesSearchResponse,
} from './pinakes.types';

const BY_URI_PATH = '/v1/resources/by-uri';
const SEARCH_PATH = '/v1/search';
/** The search parameters that carry text someone wrote (the box, a tag, the URL): none is sent with credentials. */
const SEARCH_TEXT_PARAMS = ['q', 'key', 'tags', 'category'] as const;
const GROUPS_PATH = '/v1/groups';
const RESOLVE_PATH = '/v1/resolve';
const RESOURCES_PATH = '/v1/resources';
/**
 * A time as RFC 3339 (`2026-11-13T00:00:00Z`): the only spelling the occurrences route reads for
 * its window. Search's relative `now` and Unix milliseconds are a 400 there.
 */
const RFC_3339 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
/** `POST /v1/resolve` answers 202 with a `pending` card while the link is still read. */
const ACCEPTED = 202;
/**
 * What `POST /v1/resolve` answers when it will not read a link now: 400 (a link it does not read),
 * 404 or 405 (a Pinakes without the route), 429 (its own per-minute budget), 503 (the hourly
 * new-link budget).
 */
const QUIET_RESOLVE_STATUSES: ReadonlySet<number> = new Set([400, 404, 405, 429, 503]);

/**
 * What the image route's reads (`readCardForImage`, `readGroupForImage`, `readEpisodesForImage`)
 * answer when Pinakes says it is busy (429) or fails (5xx): an expected answer for a server reading on
 * behalf of many viewers, so it is no error and nothing is reported. `retryAfterMs`: its `Retry-After`.
 */
export type TPinakesBusy = { busy: true; retryAfterMs: number | null };

/** Whether an image route read answered that Pinakes is busy (`TPinakesBusy`). */
export function isPinakesBusy(value: unknown): value is TPinakesBusy {
  return typeof value === 'object' && value !== null && 'busy' in value && value.busy === true;
}

/**
 * Pinakes service: read-only reads of the public Pinakes API (`PUBKY_RUNTIME_PINAKES_URL`),
 * which reads the external links people reference on Pubky into typed cards.
 *
 * Every read goes through `pinakesQueryClient` (cache, in-flight dedupe, retry). With no Pinakes
 * origin configured every read answers "nothing" without a request, so the feature is off.
 * Nothing is persisted to IndexedDB: a card is enrichment of a link, like its Open Graph preview.
 */
export class PinakesService {
  private constructor() {}

  /**
   * One link's card by its URI (`GET /v1/resources/by-uri`).
   *
   * @param uri - The link as referenced; Pinakes normalises it and answers an alias with its root
   * @param options.fresh - Ask Pinakes again whatever the cache holds
   * @param options.maxAge - Answer from the cache only a card read within this many milliseconds,
   * when that is less than the cache's own time (five minutes; 30 s for a link not known yet)
   * @returns The card, or `null` when Pinakes does not know the link (404, nothing is fetched there),
   * the link is too long to be known, or Pinakes is not configured. A link that carries credentials
   * (`user:password@`) or does not parse is never sent, as in `resolveCard`.
   * @throws AppError when Pinakes fails or answers with anything else
   */
  static async fetchCardByUri(
    uri: string,
    { fresh = false, maxAge }: { fresh?: boolean; maxAge?: number } = {},
  ): Promise<TPinakesResourceDetail | null> {
    const base = getPinakesBaseUrl();
    if (!base || new TextEncoder().encode(uri).length > PINAKES_URI_MAX_BYTES || !isResolvableLink(uri)) {
      return null;
    }

    return pinakesQueryClient.fetchQuery({
      queryKey: byUriKey(uri),
      // `fresh`: a re-read of a link Pinakes did not know yet asks again, whatever the cache holds.
      // `maxAge`: a card read longer ago than that (milliseconds) is asked again; it only ever
      // shortens the time the cache keeps a card.
      staleTime: fresh
        ? 0
        : maxAge === undefined
          ? pinakesCardStaleTime
          : (query) => Math.min(maxAge, pinakesCardStaleTime(query)),
      queryFn: () =>
        fetchPinakesOrNull<TPinakesResourceDetail>({
          url: `${base}${BY_URI_PATH}?${new URLSearchParams({ uri })}`,
          endpoint: `${base}${BY_URI_PATH}`,
          operation: 'fetchCardByUri',
        }),
    });
  }

  /**
   * One card by its Pinakes ID (`GET /v1/resources/{id}`), never from the cache: what a link that
   * was read on demand (`resolveCard`, answered `pending`) is read again by.
   *
   * @returns The card, or `null` when the ID is unknown or Pinakes is not configured
   * @throws AppError when Pinakes fails
   */
  static async fetchCardById(id: string): Promise<TPinakesResourceDetail | null> {
    const base = getPinakesBaseUrl();
    if (!base) return null;
    return fetchPinakesOrNull<TPinakesResourceDetail>({
      url: `${base}${RESOURCES_PATH}/${encodeURIComponent(id)}`,
      endpoint: `${base}${RESOURCES_PATH}/{id}`,
      operation: 'fetchCardById',
    });
  }

  /**
   * One page of a podcast show's episodes (`GET /v1/resources/{id}/episodes`), newest first: the
   * episodes Pinakes keeps from the show's feed, or those whose title matches `q`.
   *
   * @param id - Pinakes resource ID of the show (`card.id`)
   * @param options.limit - Episodes to ask for (1-20)
   * @param options.offset - Where the page starts: the page before's `next_offset`; the first page without
   * @param options.q - Words the episode titles are searched for (case-insensitive); none lists all
   * @returns The page, or `null` when Pinakes does not know the resource (404) or is not configured
   * @throws AppError when Pinakes fails or refuses the page
   */
  static async fetchEpisodes(
    id: string,
    { limit, offset, q }: { limit: number; offset?: number | null; q?: string | null },
  ): Promise<TPinakesEpisodePage | null> {
    const base = getPinakesBaseUrl();
    if (!base) return null;

    const endpoint = `${base}${RESOURCES_PATH}/${encodeURIComponent(id)}/episodes`;
    const query = new URLSearchParams({
      limit: String(limit),
      ...(q ? { q } : {}),
      ...(offset ? { offset: String(offset) } : {}),
    }).toString();
    return pinakesQueryClient.fetchQuery({
      queryKey: ['pinakes', 'episodes', id, query],
      queryFn: () =>
        fetchPinakesOrNull<TPinakesEpisodePage>({
          url: `${endpoint}?${query}`,
          endpoint: `${base}${RESOURCES_PATH}/{id}/episodes`,
          operation: 'fetchEpisodes',
        }),
    });
  }

  /**
   * Asks Pinakes to read a link now (`POST /v1/resolve`): the card within about 3 s (200), else a
   * `pending` card with its ID to read again (202). Pinakes keeps such a card for a few days unless
   * someone references the link; it is no reference and is not listed by search. Its own budget
   * (`previews_per_minute`, `previews_per_uri_per_minute`, new links per hour) is small and counted
   * per client, so no retry here.
   *
   * A card is optional: every refusal answers quietly (see `QUIET_RESOLVE_STATUSES`; any other
   * failure is reported), and the caller keeps the link's own preview. A 429 or 503 (a budget used up
   * for now), any other server error and a failed connection answer `TPinakesBusy` (with its
   * `Retry-After`, if any), so a caller can stop asking for a while instead of asking for every link;
   * any other refusal answers `null`. A link that carries credentials (`user:password@`) or does not
   * parse is never sent.
   *
   * @returns The card (`pending` while still read), `TPinakesBusy`, or `null`
   */
  static async resolveCard(uri: string): Promise<TPinakesResourceDetail | TPinakesBusy | null> {
    const base = getPinakesBaseUrl();
    if (!base || new TextEncoder().encode(uri).length > PINAKES_URI_MAX_BYTES || !isResolvableLink(uri)) {
      return null;
    }
    const endpoint = `${base}${RESOLVE_PATH}`;
    let response: Response;
    try {
      response = await safeFetch(
        endpoint,
        {
          method: HttpMethod.POST,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uri }),
          signal: AbortSignal.timeout(PINAKES_REQUEST_TIMEOUT_MS),
        },
        ErrorService.Pinakes,
        'resolveCard',
        endpoint,
      );
    } catch {
      // A failed connection or a timeout (reported by `safeFetch`, dropped by the `pinakes-transport`
      // Sentry rule): Pinakes may answer later.
      return { busy: true, retryAfterMs: null };
    }
    try {
      if (response.status !== HttpStatusCode.OK && response.status !== ACCEPTED) {
        // Refusals Pinakes documents for this route stay quiet; anything else is reported.
        if (!QUIET_RESOLVE_STATUSES.has(response.status)) {
          httpResponseToError(response, ErrorService.Pinakes, 'resolveCard', endpoint);
        }
        response.body?.cancel().catch(() => {});
        if (response.status === HttpStatusCode.TOO_MANY_REQUESTS || response.status >= 500) {
          const seconds = parseRetryAfterHeader(response.headers.get('retry-after'));
          return { busy: true, retryAfterMs: seconds === undefined ? null : seconds * 1000 };
        }
        return null;
      }
      return await parseResponseOrThrow<TPinakesResourceDetail>(
        response,
        ErrorService.Pinakes,
        'resolveCard',
        endpoint,
      );
    } catch {
      // A malformed body was already reported as an AppError; the link keeps its own preview.
      return null;
    }
  }

  /**
   * Puts a card read on demand into the cache of `fetchCardByUri`, so the link's next card read
   * (the post that was being written, once published) shows it at once.
   */
  static seedCardByUri(uri: string, card: TPinakesResourceDetail): void {
    pinakesQueryClient.setQueryData(byUriKey(uri), card);
  }

  /**
   * One page of a resource search (`GET /v1/search`): the rows, the cursor of the next page and,
   * when asked for, the type and tag facets of the whole filtered set. A page is kept briefly, so
   * views of the same page share one request of Pinakes' per-minute budget.
   *
   * @param params - The query parameters (`buildResourceSearchParams`)
   * @param options.fresh - Ask Pinakes again whatever the cache holds
   * @returns The page, or `null` when Pinakes is not configured or does not serve search (404). A
   * search whose text (`q`, `key`, `tags`, `category`) holds a link that carries credentials
   * (`user:password@`) is never sent, as in `fetchCardByUri`.
   * @throws AppError when Pinakes fails or refuses the query (an expired cursor is a 400)
   */
  static async search(
    params: Record<string, string>,
    { fresh = false }: { fresh?: boolean } = {},
  ): Promise<TPinakesSearchResponse | null> {
    const base = getPinakesBaseUrl();
    if (!base || SEARCH_TEXT_PARAMS.some((name) => Object.hasOwn(params, name) && hasCredentialLink(params[name]))) {
      return null;
    }

    const query = new URLSearchParams(params).toString();
    return pinakesQueryClient.fetchQuery({
      queryKey: searchKey(params),
      // `fresh`: a search started over (its cursor was refused) asks again, whatever the cache holds
      staleTime: fresh ? 0 : PINAKES_SEARCH_STALE_MS,
      // A refused query is answered the same way again: the caller decides (restart, error state)
      retry: false,
      queryFn: async ({ signal }) => {
        const page = await fetchPinakesOrNull<TPinakesSearchResponse>({
          url: `${base}${SEARCH_PATH}?${query}`,
          endpoint: `${base}${SEARCH_PATH}`,
          operation: 'search',
        });
        keepCalendarLinks(page?.items, signal);
        return page;
      },
    });
  }

  /**
   * What the people who tagged a resource also referenced (`GET /v1/search?related=<id>`), ranked
   * by how many of them did. A resource in a group stands for the group, whose members are never
   * listed.
   *
   * @param id - Pinakes resource ID
   * @param limit - Results to ask for (1-500)
   * @returns The related cards, `[]` when there are none or Pinakes is not configured
   * @throws AppError when Pinakes fails
   */
  static async fetchRelated(id: string, limit: number): Promise<TPinakesCard[]> {
    const base = getPinakesBaseUrl();
    if (!base) return [];

    const response = await pinakesQueryClient.fetchQuery({
      queryKey: ['pinakes', 'related', id, limit],
      queryFn: async ({ signal }) => {
        const page = await fetchPinakesOrNull<TPinakesSearchResponse>({
          url: `${base}${SEARCH_PATH}?${new URLSearchParams({ related: id, limit: String(limit) })}`,
          endpoint: `${base}${SEARCH_PATH}`,
          operation: 'fetchRelated',
        });
        keepCalendarLinks(page?.items, signal);
        return page;
      },
    });
    return response?.items ?? [];
  }

  /**
   * One page of a calendar's dates (`GET /v1/resources/{id}/occurrences`): one card per instance
   * from `from` on, by start, each with its `occurrence` key and lifecycle status. A resource that
   * is no calendar has none (`items: []`).
   *
   * @param id - Pinakes resource ID of the feed (`card.id`, an occurrence's `feed_id`)
   * @param options.from - Inclusive start of the window, RFC 3339 (never `now`: this route refuses it)
   * @param options.limit - Instances to ask for (1-500)
   * @param options.cursor - The next page's cursor, from the page before
   * @param cache.fresh - Ask Pinakes again whatever the cache holds (a list started over). The
   * app's own: never a parameter of the request
   * @param cache.keepUntil - Keep the page until this time (epoch milliseconds) instead of the cache's
   * own five minutes: a list whose window ends then (a series' dates, read per hour). The app's own too
   * @returns The page, or `null` when Pinakes does not know the resource (404) or is not configured
   * @throws AppError when `from` is not RFC 3339 (nothing is sent), when Pinakes fails, or when it
   * refuses the page (an expired cursor is a 400)
   */
  static async fetchOccurrences(
    id: string,
    { from, limit, cursor }: { from: string; limit: number; cursor?: string | null },
    { fresh = false, keepUntil }: { fresh?: boolean; keepUntil?: number } = {},
  ): Promise<TPinakesOccurrencePage | null> {
    if (!RFC_3339.test(from)) {
      throw Err.validation(ValidationErrorCode.FORMAT_ERROR, 'The start of the dates to list is not an RFC 3339 time', {
        service: ErrorService.Pinakes,
        operation: 'fetchOccurrences',
      });
    }
    const base = getPinakesBaseUrl();
    if (!base) return null;

    const endpoint = `${base}${RESOURCES_PATH}/${encodeURIComponent(id)}/occurrences`;
    const query = new URLSearchParams({ from, limit: String(limit), ...(cursor ? { cursor } : {}) }).toString();
    return pinakesQueryClient.fetchQuery({
      queryKey: ['pinakes', 'occurrences', id, query],
      // `fresh`: a list started over (its cursor was refused) asks again within the same window,
      // where the cache holds the first page with the cursor that was refused
      ...(fresh ? { staleTime: 0 } : {}),
      // `keepUntil`: kept, and not collected, until the list's window ends
      ...(!fresh && keepUntil !== undefined ? keptUntil<TPinakesOccurrencePage | null>(keepUntil) : {}),
      // A refused cursor is answered the same way again: the caller starts over
      retry: false,
      queryFn: async ({ signal }) => {
        const page = await fetchPinakesOrNull<TPinakesOccurrencePage>({
          url: `${endpoint}?${query}`,
          endpoint: `${base}${RESOURCES_PATH}/{id}/occurrences`,
          operation: 'fetchOccurrences',
        });
        keepCalendarLinks(page?.items, signal);
        return page;
      },
    });
  }

  /**
   * A group's members, every member's own card (`GET /v1/groups/{id}`).
   *
   * With `expects`, a cached group without what the card says of it (`isWholeGroup`: read before the card, or another
   * member, joined it) is asked for again, past the cache. Once for what is missing while that answer is cached, so a
   * Pinakes that still says otherwise is not asked by every card of the group. Where that read fails, the cached
   * group stands.
   *
   * @param id - Group ID, from a card's `group.id`
   * @param expects - What the card says of the group
   * @returns The group, or `null` when it no longer exists (404) or Pinakes is not configured
   * @throws AppError when Pinakes fails
   */
  static async fetchGroup(id: string, expects?: TPinakesGroupExpectation): Promise<TPinakesGroupDetail | null> {
    const base = getPinakesBaseUrl();
    if (!base) return null;

    const endpoint = `${base}${GROUPS_PATH}/${encodeURIComponent(id)}`;
    let isAsked = false;
    const read = (options: { staleTime?: number } = {}) =>
      pinakesQueryClient.fetchQuery({
        queryKey: groupKey(id),
        ...options,
        queryFn: async ({ signal }) => {
          isAsked = true;
          const group = await fetchPinakesOrNull<TPinakesGroupDetail>({
            url: endpoint,
            endpoint,
            operation: 'fetchGroup',
          });
          keepCalendarLinks(group?.members, signal);
          return group;
        },
      });
    const group = await read().catch((error: unknown) => {
      const cached = expects && PinakesService.getCachedGroup(id);
      if (cached) return cached;
      throw error;
    });
    if (!expects || isAsked || (group && isWholeGroup(group, expects))) return group;
    // The members short of the card's number, the same for every card of the group; else the card itself
    const missing = group && group.members.length >= expects.size ? expects.member : null;
    return pinakesQueryClient
      .fetchQuery({
        queryKey: [...groupKey(id), 'expects', expects.size, missing],
        // The group's read has its own retries
        retry: false,
        queryFn: () => read({ staleTime: 0 }),
      })
      .catch(() => group);
  }

  /**
   * One link's card for the server's image route (`GET /v1/resources/by-uri`): one read past the
   * shared cache, kept nowhere (the route keeps its own bounded cache, `ImageApplication`).
   *
   * @returns The card; `null` when Pinakes does not know the link, it is too long or carries
   *   credentials, or Pinakes is not configured; `TPinakesBusy` when Pinakes answers 429 or 5xx
   * @throws AppError when Pinakes fails otherwise
   */
  static async readCardForImage(uri: string): Promise<TPinakesResourceDetail | null | TPinakesBusy> {
    const base = getPinakesBaseUrl();
    if (!base || new TextEncoder().encode(uri).length > PINAKES_URI_MAX_BYTES || !isResolvableLink(uri)) {
      return null;
    }
    return fetchPinakesQuietly<TPinakesResourceDetail>({
      url: `${base}${BY_URI_PATH}?${new URLSearchParams({ uri })}`,
      endpoint: `${base}${BY_URI_PATH}`,
      operation: 'readCardForImage',
    });
  }

  /**
   * A group's members for the server's image route (`GET /v1/groups/{id}`), as `readCardForImage`.
   *
   * @returns The group, `null` when it no longer exists or Pinakes is not configured, or `TPinakesBusy`
   * @throws AppError when Pinakes fails otherwise
   */
  static async readGroupForImage(id: string): Promise<TPinakesGroupDetail | null | TPinakesBusy> {
    const base = getPinakesBaseUrl();
    if (!base) return null;
    const endpoint = `${base}${GROUPS_PATH}/${encodeURIComponent(id)}`;
    return fetchPinakesQuietly<TPinakesGroupDetail>({ url: endpoint, endpoint, operation: 'readGroupForImage' });
  }

  /**
   * A show's episodes whose title matches `q` for the server's image route
   * (`GET /v1/resources/{id}/episodes`, the page a show's episode list reads), as `readCardForImage`.
   *
   * @returns The page, `null` when Pinakes does not know the show or is not configured, or `TPinakesBusy`
   * @throws AppError when Pinakes fails otherwise
   */
  static async readEpisodesForImage(id: string, q: string): Promise<TPinakesEpisodePage | null | TPinakesBusy> {
    const base = getPinakesBaseUrl();
    if (!base) return null;
    const endpoint = `${base}${RESOURCES_PATH}/${encodeURIComponent(id)}/episodes`;
    return fetchPinakesQuietly<TPinakesEpisodePage>({
      url: `${endpoint}?${new URLSearchParams({ limit: String(EPISODES_FOR_IMAGE_LIMIT), q })}`,
      endpoint: `${base}${RESOURCES_PATH}/{id}/episodes`,
      operation: 'readEpisodesForImage',
    });
  }

  /**
   * A group another reader already read (`fetchGroup`, the resource page), without asking Pinakes:
   * `undefined` when it was not read, `null` when Pinakes answered that it no longer exists.
   */
  static getCachedGroup(id: string): TPinakesGroupDetail | null | undefined {
    return pinakesQueryClient.getQueryData<TPinakesGroupDetail | null>(groupKey(id));
  }

  /**
   * The links any answer names as a calendar's, whichever event, list or card it was read for, also where a later
   * answer names them no more: what is known now, and what is named while the caller follows them. The shared list
   * goes with the cached reads (another account), and a holder made after that knows nothing of it. One made before
   * keeps what it knew: the card it is for stays shown, or is still read, and its other links may come only then.
   */
  static holdCalendarLinks(): TCalendarLinksHold {
    let held: TNamedCalendarLinks = {};
    let last: TNamedCalendarLinks | undefined;
    const read = () => {
      const named = pinakesQueryClient.getQueryData<TNamedCalendarLinks>(CALENDAR_LINKS_KEY);
      if (named && named !== last) held = joinNamedCalendars(held, named);
      last = named;
      return held;
    };
    read();
    return {
      pick: (id, links) => pickCalendarLinks(links, read(), id),
      // The cache itself, not an observer of the query: that one is gone once the cache is cleared
      subscribe: (listener) =>
        pinakesQueryClient.getQueryCache().subscribe(({ query }) => {
          if (query.queryHash !== CALENDAR_LINKS_HASH) return;
          read();
          listener();
        }),
    };
  }
}

/** The calendars' links known to one card (`PinakesService.holdCalendarLinks`). */
export interface TCalendarLinksHold {
  /**
   * The ones among an event's `links` that are a calendar's (`pickCalendarLinks`).
   *
   * @param id - The event's Pinakes resource ID, whose own dates do not count; none for a feed's date
   */
  pick: (id: string | undefined, links: readonly string[]) => string[];
  /** Follows the answers, and calls `listener` each time one names a calendar not known before. */
  subscribe: (listener: () => void) => () => void;
}

/** The links named as a calendar's by any answer (`TNamedCalendarLinks`). */
const CALENDAR_LINKS_KEY = ['pinakes', 'calendar-links'] as const;
const CALENDAR_LINKS_HASH = hashKey(CALENDAR_LINKS_KEY);

/**
 * Keeps the calendars an answer's rows are dates of; `rows` is what the answer has there, unchecked. Nothing of a read
 * cancelled meanwhile (`signal`): its request goes on, but the answers it belongs to are dropped (another account).
 */
function keepCalendarLinks(rows: unknown, signal: AbortSignal): void {
  if (signal.aborted || !Array.isArray(rows)) return;
  const known = pinakesQueryClient.getQueryData<TNamedCalendarLinks>(CALENDAR_LINKS_KEY) ?? {};
  const named = withNamedCalendars(known, rows);
  if (named === known) return;
  pinakesQueryClient.setQueryDefaults(CALENDAR_LINKS_KEY, { gcTime: Infinity });
  pinakesQueryClient.setQueryData<TNamedCalendarLinks>(CALENDAR_LINKS_KEY, named);
}

/** The configured origin without trailing slashes, so a base with a path prefix keeps it. */
function getPinakesBaseUrl(): string | null {
  const base = getPinakesUrl();
  return base ? base.replace(/\/+$/, '') : null;
}

/**
 * The cache times of a read kept until `until` (epoch milliseconds): fresh until then, measured from
 * when the read was made (as the by-uri read's `staleTime`), collected then (a later window has a key
 * of its own).
 */
function keptUntil<T>(until: number): { staleTime: (query: Query<T>) => number; gcTime: number } {
  return {
    staleTime: (query) => Math.max(0, until - query.state.dataUpdatedAt),
    gcTime: Math.max(0, until - Date.now()),
  };
}

/** The cache key of a group's read. */
function groupKey(id: string): readonly unknown[] {
  return ['pinakes', 'group', id];
}

/** The cache key of a search page read. */
function searchKey(params: Record<string, string>): readonly unknown[] {
  return ['pinakes', 'search', new URLSearchParams(params).toString()];
}

/** The cache key of a link's card read. */
function byUriKey(uri: string): readonly unknown[] {
  return ['pinakes', 'by-uri', uri];
}

/** Episodes one image route read asks for: the most Pinakes' episodes route gives at once. */
const EPISODES_FOR_IMAGE_LIMIT = 20;

/**
 * `fetchPinakesOrNull` for the server's image route, whose reads a caller chooses: a 429 or a server
 * error is `TPinakesBusy` and any other client error `null`, all answered before any AppError is built,
 * so they report nothing (`docs/sentry.md`). A failed connection or timeout is dropped by the
 * `pinakes-transport` rule; only a malformed answer is reported.
 */
async function fetchPinakesQuietly<T>(request: {
  url: string;
  endpoint: string;
  operation: string;
}): Promise<T | null | TPinakesBusy> {
  const response = await safeFetch(
    request.url,
    { method: HttpMethod.GET, signal: AbortSignal.timeout(PINAKES_REQUEST_TIMEOUT_MS) },
    ErrorService.Pinakes,
    request.operation,
    request.endpoint,
  );
  // Busy (429) or failing (5xx): the route answers busy and pauses its reads, reporting nothing.
  if (response.status === HttpStatusCode.TOO_MANY_REQUESTS || response.status >= 500) {
    response.body?.cancel().catch(() => {});
    const seconds = parseRetryAfterHeader(response.headers.get('retry-after'));
    return { busy: true, retryAfterMs: seconds === undefined ? null : seconds * 1000 };
  }
  // A request Pinakes will not answer (a link it refuses, 400): no card, as a 404. A caller of this
  // route chooses the link, so it is no app error and nothing is reported.
  if (response.status >= 400 && response.status < 500) {
    response.body?.cancel().catch(() => {});
    return null;
  }
  return answerOrNull<T>(response, request);
}

/**
 * One GET with no retry of its own, ended after `PINAKES_REQUEST_TIMEOUT_MS`. A 404 is an answer
 * ("Pinakes does not know it"), not a failure, so it returns `null` without creating an AppError.
 * A timeout or connection failure is a Network AppError the `pinakes-transport` Sentry drop rule
 * keeps out of telemetry.
 *
 * `endpoint` is the request without its query string: it goes into error context, of an HTTP answer
 * and of a failed connection or timeout alike (`safeFetch`'s `reportUrl`), and a `by-uri` query
 * carries a link from someone's post.
 */
async function fetchPinakesOrNull<T>({
  url,
  endpoint,
  operation,
}: {
  url: string;
  endpoint: string;
  operation: string;
}): Promise<T | null> {
  const response = await safeFetch(
    url,
    { method: HttpMethod.GET, signal: AbortSignal.timeout(PINAKES_REQUEST_TIMEOUT_MS) },
    ErrorService.Pinakes,
    operation,
    endpoint,
  );
  return answerOrNull<T>(response, { endpoint, operation });
}

/** A read's answer: `null` for 404, the parsed body for a success, an AppError for anything else. */
async function answerOrNull<T>(
  response: Response,
  { endpoint, operation }: { endpoint: string; operation: string },
): Promise<T | null> {
  if (response.status === HttpStatusCode.NOT_FOUND) {
    response.body?.cancel().catch(() => {});
    return null;
  }
  if (!response.ok) {
    throw httpResponseToError(response, ErrorService.Pinakes, operation, endpoint);
  }
  return parseResponseOrThrow<T>(response, ErrorService.Pinakes, operation, endpoint);
}
