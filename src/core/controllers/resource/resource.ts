import { PinakesApplication } from '@/application/pinakes/pinakes';
import { ResourceApplication, type TResourceStreamPage } from '@/application/resource/resource';
import { PostStreamApplication } from '@/application/stream/posts/post';
import { captureViewerSession } from '@/controllers/tag/tag-cache.utils';
import { ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { isAppError } from '@/libs/error/error.utils';
import { readResourceSearchCard } from '@/pipes/resource/resource.cards';
import {
  getCalendarLinks,
  getResourceSearchRow,
  isResourceSearchCard,
  type TResourceSearchRow,
  withKnownCalendars,
} from '@/pipes/resource/resource.events';
import { getNearbyPlacesQuery, pickNearbyPlaces, RESOURCE_NEARBY_LIMIT } from '@/pipes/resource/resource.places';
import {
  areResourceSearchFacetsReadable,
  getRelatedResourceTags,
  getResourceSearchRowUri,
  isNexusRepresentable,
  isResourceSearchRowUri,
  type TResourceQuery,
  type TResourceSearchFacets,
} from '@/pipes/resource/resource.search';
import type { TResourceCounts } from '@/services/nexus/resource/resource.types';
import type {
  TPinakesCard,
  TPinakesCategoryFacet,
  TPinakesHostFacet,
  TPinakesPoint,
  TPinakesTypeFacet,
} from '@/services/pinakes/pinakes.types';
import { useAuthStore } from '@/stores/auth/auth.store';

/** Where the next page of a resource search starts: a Pinakes cursor, or an offset in Nexus' stream. */
export type TResourceSearchCursor = { source: 'pinakes'; cursor: string } | { source: 'nexus'; skip: number };

/** One page of a resource search. */
export type TResourceSearchPage = {
  /**
   * `pinakes`, or `nexus` when Pinakes failed and the resource stream answered the same query;
   * `unavailable` when Pinakes is not configured and the stream cannot answer the query.
   */
  source: 'pinakes' | 'nexus' | 'unavailable';
  /**
   * The rows' links, in order (the first web link people wrote for each, else its own; a calendar's
   * date its own first, `getResourceSearchRow`).
   */
  uris: string[];
  /**
   * Each row's returned Pinakes card keyed by its row URI, so search rows skip `by-uri` reads; none
   * for a row whose card is not its link's or not as specified (`getResourceSearchRow`), which reads
   * its own.
   */
  cardsByUri?: Record<string, TPinakesCard>;
  next: TResourceSearchCursor | null;
  /** Pinakes' type facet as it came (each type, its path and links), on a page asked with `facets`. */
  typeFacets?: TPinakesTypeFacet[];
  /** Tags the rows also carry, to narrow by, on a page asked with `facets`. */
  relatedTags?: string[];
  /** The services (hosts) and categories of the whole result, on a page asked with `facets` and the query's `extraFacets`. */
  hostFacets?: TPinakesHostFacet[];
  categoryFacets?: TPinakesCategoryFacet[];
  /** Pinakes searched part of a large network only (Following or Friends). */
  reachTruncated?: boolean;
  /**
   * The rows' own cards, on a Pinakes page asked `withCards`: every row of the page, in order. A
   * calendar's occurrences are rows that share one id and one link, so `uris` cannot tell them
   * apart; a list of events or a map of places reads the rows here. Each is as specified
   * (`readResourceSearchCard`): a malformed field that is no part of the card is left out, the row kept.
   */
  cards?: TPinakesCard[];
  /** The links of every calendar a row is a date of (`getCalendarLinks`), where there are any. */
  calendars?: string[];
};

/** A place Pinakes knows, with its point: what a search's Where can be around. */
export type TResourcePlace = { id: string; name: string; point: TPinakesPoint };

/**
 * External resources on Nexus: the counts on a link and the posts replying to it, for the resource
 * page and the cards' action rows. Network only: no IndexedDB table holds links; the replies are
 * posts and are stored as posts.
 */
export class ResourceController {
  private constructor() {}

  /** The link's counts and Nexus id, `null` when Nexus does not know the link. */
  static fetchCounts({ uri }: { uri: string }): Promise<TResourceCounts | null> {
    return ResourceApplication.fetchCounts({ uri });
  }

  /** Every later change of the link's counts (another card's read, a refetch); returns the unsubscribe. */
  static subscribeCounts(uri: string, listener: (counts: TResourceCounts | null) => void): () => void {
    return ResourceApplication.subscribeCounts(uri, listener);
  }

  /** The counts already read for the link, without a request; `undefined` when none was read. */
  static getCachedCounts(uri: string): TResourceCounts | null | undefined {
    return ResourceApplication.getCachedCounts(uri);
  }

  /**
   * A page of the posts replying to the resource, newest first, stored locally for the viewer
   * signed in now; `null` for a page that comes back after the viewer changed.
   */
  static fetchReplies({
    resourceId,
    skip,
    limit,
  }: {
    resourceId: string;
    skip: number;
    limit: number;
  }): Promise<{ replyIds: string[]; fetched: number; reachedEnd: boolean } | null> {
    const viewerId = useAuthStore.getState().currentUserPubky;
    const isCurrent = captureViewerSession();
    return PostStreamApplication.fetchResourceReplies({ resourceId, viewerId, skip, limit, isCurrent });
  }

  /**
   * A page of the external resources people tagged, the latest tagged first; with `tags`, those
   * tagged with any of them. Network only, for the viewer signed in now.
   */
  private static fetchStream({
    tags,
    skip,
    limit,
  }: {
    tags: readonly string[];
    skip: number;
    limit: number;
  }): Promise<TResourceStreamPage> {
    const viewerId = useAuthStore.getState().currentUserPubky;
    return ResourceApplication.fetchStream({ tags, viewerId, skip, limit });
  }

  /**
   * A page of a resource search: Pinakes ranks and filters (and counts the types and tags with
   * `facets`), each row's card reads its own tags from Nexus. When Pinakes fails on the first page,
   * or is not configured, Nexus' resource stream answers the query if it can carry it (any of some
   * tags, Recent, everyone: `isNexusRepresentable`); otherwise the failure stands, never an
   * unfiltered list. With `latestOnFailure` (a preview, whose order nobody picked) the stream also
   * answers a query it can carry but for its order, in its own: the latest tagged first.
   *
   * @throws AppError when Pinakes fails and the stream cannot stand in, or the stream fails
   */
  static async fetchSearchPage({
    query,
    cursor = null,
    limit,
    latestOnFailure = false,
    facets = false,
    fresh = false,
    withCards = false,
  }: {
    query: TResourceQuery;
    cursor?: TResourceSearchCursor | null;
    limit: number;
    /** Let the stream answer in its own order (Recent) when Pinakes fails. */
    latestOnFailure?: boolean;
    facets?: TResourceSearchFacets;
    /** Also give the rows' own cards (`cards`): for a list of events, a map of places. */
    withCards?: boolean;
    /** Ask Pinakes again whatever its cache holds (a search started over). */
    fresh?: boolean;
  }): Promise<TResourceSearchPage> {
    if (cursor?.source === 'nexus') return this.fetchStreamPage(query, cursor.skip, limit);
    const canStreamAnswer = isNexusRepresentable(latestOnFailure ? { ...query, sort: 'recent' } : query);
    const searched = query.input.kind === 'tags' ? query.input.tags : [];
    const searchFailure = (cause?: unknown) =>
      Err.server(ServerErrorCode.UNKNOWN_ERROR, 'Failed to search external resources', {
        service: ErrorService.Pinakes,
        operation: 'searchResources',
        cause,
      });
    const asksFacets = facets === true || typeof facets === 'string' || (Array.isArray(facets) && facets.length > 0);
    const wantsFacet = (name: 'type' | 'tags' | 'host' | 'category') =>
      facets === true
        ? name === 'type' || name === 'tags' || Boolean(query.extraFacets?.includes(name as 'host' | 'category'))
        : facets === name || (Array.isArray(facets) && facets.includes(name));
    let page: Awaited<ReturnType<typeof PinakesApplication.searchResources>>;
    let rows: TResourceSearchRow[] = [];
    let cards: (TPinakesCard | null)[] = [];
    let relatedTags: string[] = [];
    try {
      page = await PinakesApplication.searchResources(query, { limit, cursor: cursor?.cursor, facets, fresh });
      // Each row, tag and facet is read here: a page with one that is not as specified (a row without
      // `refs` or a link, `facets: { type: {} }`, with `withCards` a row's card the list of events and
      // the map read, `readResourceSearchCard`) is a failed read too, never an error past this handler.
      // Without `withCards` a row with a link whose card is not as specified stays, without that card
      rows = page ? page.items.map(getResourceSearchRow) : [];
      cards = page && withCards ? page.items.map(readResourceSearchCard) : [];
      if (
        !rows.every((row) => isResourceSearchRowUri(row.uri)) ||
        cards.includes(null) ||
        (page && asksFacets && !areResourceSearchFacetsReadable(page.facets))
      ) {
        throw searchFailure();
      }
      relatedTags = page && wantsFacet('tags') ? getRelatedResourceTags(page.facets?.tags ?? [], searched) : [];
    } catch (error) {
      // An AppError was reported by its factory; anything else (a body that is no search page, a row
      // that is no card) is reported here, once, before the stream may stand in. Its own message is
      // for the report (it is the cause): the list shows this fixed one. A later page keeps its own source.
      const failure = isAppError(error) ? error : searchFailure(error);
      if (cursor || !canStreamAnswer) throw failure;
      return this.fetchStreamPage(query, 0, limit);
    }
    if (!page) {
      // A later page Pinakes no longer serves ends the list; the stream never takes over midway
      if (cursor) return { source: 'pinakes', uris: [], next: null };
      return canStreamAnswer ? this.fetchStreamPage(query, 0, limit) : { source: 'unavailable', uris: [], next: null };
    }
    const cardsByUri: Record<string, TPinakesCard> = {};
    for (const { uri, card } of rows) {
      if (!card) continue;
      // Two rows of one link (a date's page and its calendar's row of it): the first, with what both know
      cardsByUri[uri] = Object.hasOwn(cardsByUri, uri) ? withKnownCalendars(cardsByUri[uri], [card]) : card;
    }
    // Checked here: without `withCards` a row whose card is not as specified stays
    const calendars = getCalendarLinks(page.items.filter((item) => item.occurrence && isResourceSearchCard(item)));
    return {
      source: 'pinakes',
      uris: rows.map((row) => row.uri),
      cardsByUri,
      ...(calendars.length > 0 && { calendars }),
      next: page.cursor ? { source: 'pinakes', cursor: page.cursor } : null,
      reachTruncated: page.reach_truncated,
      ...(withCards ? { cards: cards.filter((card) => card !== null) } : {}),
      ...(asksFacets
        ? {
            ...(wantsFacet('type') ? { typeFacets: page.facets?.type ?? [] } : {}),
            ...(wantsFacet('tags') ? { relatedTags } : {}),
            ...(wantsFacet('host') ? { hostFacets: page.facets?.host ?? [] } : {}),
            ...(wantsFacet('category') ? { categoryFacets: page.facets?.category ?? [] } : {}),
          }
        : {}),
    };
  }

  /**
   * The services a search's first page with `facets` already counted (`hostFacets` of
   * `fetchSearchPage`), without a request; `undefined` when Pinakes has not answered that page, or
   * answered it with facets that are not as specified (a page `fetchSearchPage` refuses stays cached).
   */
  static getCachedHostFacets(query: TResourceQuery, limit: number): TPinakesHostFacet[] | undefined {
    const facets = PinakesApplication.getCachedSearchFacets(query, limit);
    if (!areResourceSearchFacetsReadable(facets)) return undefined;
    return facets?.host ?? undefined;
  }

  private static async fetchStreamPage(
    query: TResourceQuery,
    skip: number,
    limit: number,
  ): Promise<TResourceSearchPage> {
    const tags = query.input.kind === 'tags' ? query.input.tags : [];
    const page = await this.fetchStream({ tags, skip, limit });
    return {
      source: 'nexus',
      uris: page.uris,
      next: page.reachedEnd ? null : { source: 'nexus', skip: skip + page.uris.length },
    };
  }

  /**
   * The places around a place, nearest first, as links to show as cards (each the first web link
   * people wrote for it, as a search row's): at most `RESOURCE_NEARBY_SHOWN`, never the place
   * itself, never a row without a link to show (`pickNearbyPlaces`). One more row is asked than is
   * shown, since the place itself is the nearest. `[]` when Pinakes is not configured.
   *
   * @param params.point - The place's point
   * @param params.self - The place's own card: its id, and its group (the same place elsewhere)
   * @throws AppError when Pinakes fails
   */
  static async fetchNearbyPlaces({
    point,
    self,
  }: {
    point: TPinakesPoint;
    self: Pick<TPinakesCard, 'id'> & Partial<Pick<TPinakesCard, 'group'>>;
  }): Promise<string[]> {
    const page = await PinakesApplication.searchResources(getNearbyPlacesQuery(point), {
      limit: RESOURCE_NEARBY_LIMIT,
    });
    return pickNearbyPlaces(page?.items ?? [], self).map(getResourceSearchRowUri);
  }

  /**
   * The places Pinakes knows by this name, best match first, each with its point on the map (one
   * without a point is left out): what the search's Where offers for a place typed by name.
   * `[]` when Pinakes is not configured.
   *
   * @throws AppError when Pinakes fails
   */
  static async fetchPlaces(name: string, limit: number): Promise<TResourcePlace[]> {
    const page = await PinakesApplication.searchResources(
      {
        input: { kind: 'text', text: name },
        types: ['Place'],
        sort: 'relevance',
        reach: 'all',
        viewer: null,
        collapse: true,
      },
      { limit },
    );
    return (page?.items ?? []).flatMap((card) =>
      card.point ? [{ id: card.id, name: card.name || card.uri, point: card.point }] : [],
    );
  }
}
