'use client';

import { useEffect, useRef, useState } from 'react';
import { PINAKES_SEARCH_DEBOUNCE_MS, PINAKES_SEARCH_PAGE_SIZE } from '@/config/pinakes';
import { ResourceController, type TResourceSearchCursor } from '@/controllers/resource/resource';
import { isAppError } from '@/libs/error/error.utils';
import { HttpStatusCode } from '@/libs/http/http.types';
import { Logger } from '@/libs/logger/logger';
import { mergeResourceInstances } from '@/pipes/resource/resource.events';
import type { TResourceQuery } from '@/pipes/resource/resource.search';
import type {
  TPinakesCard,
  TPinakesCategoryFacet,
  TPinakesHostFacet,
  TPinakesTypeFacet,
} from '@/services/pinakes/pinakes.types';

export interface UseResourceSearchOptions {
  /** Rows one page asks for. */
  limit?: number;
  /**
   * When Pinakes fails, take the stream's own order (the latest tagged first) where it can carry the
   * rest of the query: for a preview, whose order nobody picked.
   */
  latestOnFailure?: boolean;
  /** Also read the type counts and related tags of the whole result (the External resources tab). */
  facets?: boolean;
  /** Also keep the rows' own cards (`cards`): for a list of events, a map of places. */
  cards?: boolean;
}

export interface UseResourceSearchResult {
  /** The rows' links read so far, in order, each once. */
  uris: string[];
  /**
   * With `cards`: the rows' own cards read so far, in order, every instance once
   * (`mergeResourceInstances`): a calendar's occurrences share one link and stay rows of their own.
   * None from the stream standing in for Pinakes.
   */
  cards: TPinakesCard[];
  /** The types of the whole result with their paths and counts, with `facets`, once the first page is read. */
  typeFacets: TPinakesTypeFacet[] | null;
  /** Tags the results also carry, with `facets`. */
  relatedTags: string[];
  /** The services and categories of the whole result, with `facets` and the query's `extraFacets`. */
  hostFacets: TPinakesHostFacet[] | null;
  categoryFacets: TPinakesCategoryFacet[] | null;
  /** `nexus` when Pinakes failed and the resource stream answered instead. */
  source: 'pinakes' | 'nexus' | null;
  /** No source can answer the query (Pinakes not configured, the stream cannot stand in): no retry helps. */
  unavailable: boolean;
  /** Pinakes searched part of a large network only, on the first page. */
  reachTruncated: boolean;
  /** The first page is being read (or the query is settling). */
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  hasMore: boolean;
  loadMore: () => Promise<void>;
  /** Reads the query again from its first page, after an error. */
  retry: () => void;
}

/** Shown when no source can answer the query (Pinakes is not configured and the stream cannot stand in). */
export const RESOURCE_SEARCH_UNAVAILABLE = 'Searching external resources is not available right now.';

type TLoaded = {
  key: string;
  uris: string[];
  cards: TPinakesCard[];
  typeFacets: TPinakesTypeFacet[] | null;
  relatedTags: string[];
  hostFacets: TPinakesHostFacet[] | null;
  categoryFacets: TPinakesCategoryFacet[] | null;
  source: 'pinakes' | 'nexus' | null;
  unavailable: boolean;
  reachTruncated: boolean;
  hasMore: boolean;
  error: string | null;
  loading: boolean;
  loadingMore: boolean;
};

const initialState = (key: string, isEnabled: boolean): TLoaded => ({
  key,
  uris: [],
  cards: [],
  typeFacets: null,
  relatedTags: [],
  hostFacets: null,
  categoryFacets: null,
  source: null,
  unavailable: false,
  reachTruncated: false,
  hasMore: isEnabled,
  error: null,
  loading: isEnabled,
  loadingMore: false,
});

function errorMessage(error: unknown): string {
  // AppErrors are logged by their factory.
  if (isAppError(error)) return error.message;
  Logger.error('Failed to search external resources:', error);
  return 'An unknown error occurred.';
}

/** Pinakes refused the page (an expired or foreign cursor): the search starts over once. */
const isRefused = (error: unknown) => isAppError(error) && error.context?.statusCode === HttpStatusCode.BAD_REQUEST;

/**
 * A resource search, page by page: Pinakes ranks and filters (`ResourceController.fetchSearchPage`,
 * which falls back to Nexus' resource stream only for a query the stream can carry). The query is
 * asked once it has been still for `PINAKES_SEARCH_DEBOUNCE_MS`, so flipping filters spends little of
 * Pinakes' per-minute budget. Each link shows once. A next page Pinakes refuses starts the search
 * over from its first page, once; then the error stands, with `retry`. A search started over reads
 * past the cache, and only that one: the next query is answered from the cache again. Kept per read
 * of a query: a page that comes back for another query is dropped, and so is one of an earlier read
 * of this query (left and come back to, or started over), which would skip the pages in between.
 *
 * @param query - The search; `null` reads nothing
 */
export function useResourceSearch(
  query: TResourceQuery | null,
  {
    limit = PINAKES_SEARCH_PAGE_SIZE,
    facets = false,
    latestOnFailure = false,
    cards = false,
  }: UseResourceSearchOptions = {},
): UseResourceSearchResult {
  const [restarts, setRestarts] = useState({ queryKey: '', count: 0 });
  const isEnabled = query !== null;
  const queryKey = JSON.stringify([query, limit, facets, cards]);
  const withCards = cards ? { withCards: true } : {};
  // How often this query was started over: another query starts at 0 again, from the cache
  const attempt = restarts.queryKey === queryKey ? restarts.count : 0;
  const key = JSON.stringify([queryKey, attempt]);
  const [state, setState] = useState<TLoaded>(() => initialState(key, isEnabled));
  // The read going on now (one per effect run, ended by its cleanup: a query that comes back is a new
  // one), whether a next page is on its way, where it starts, and whether this query already started
  // over after a refused page. Set with each page, before any later read.
  const currentRun = useRef<{ key: string } | null>(null);
  const isLoadingMore = useRef(false);
  const next = useRef<TResourceSearchCursor | null>(null);
  const hasRestarted = useRef(false);
  const restartedFor = useRef(queryKey);

  useEffect(() => {
    // Another query may start over once again, and none is remembered as started over once it is left
    if (restartedFor.current !== queryKey) {
      restartedFor.current = queryKey;
      hasRestarted.current = false;
      setRestarts((prev) => (prev.count === 0 ? prev : { queryKey, count: 0 }));
    }
    isLoadingMore.current = false;
    next.current = null;
    if (query === null) return;
    const run = { key };
    currentRun.current = run;
    const timer = setTimeout(() => {
      // A search started over (after a refused cursor, or Try again) reads past the cache
      const fresh = attempt > 0;
      ResourceController.fetchSearchPage({
        query,
        limit,
        facets,
        ...withCards,
        ...(fresh ? { fresh } : {}),
        ...(latestOnFailure ? { latestOnFailure } : {}),
      }).then(
        (page) => {
          if (currentRun.current !== run) return;
          next.current = page.next;
          setState({
            ...initialState(key, true),
            uris: [...new Set(page.uris)],
            cards: mergeResourceInstances([], page.cards ?? []),
            typeFacets: page.typeFacets ?? null,
            relatedTags: page.relatedTags ?? [],
            hostFacets: page.hostFacets ?? null,
            categoryFacets: page.categoryFacets ?? null,
            source: page.source === 'unavailable' ? null : page.source,
            unavailable: page.source === 'unavailable',
            reachTruncated: page.reachTruncated ?? false,
            hasMore: page.next !== null,
            error: page.source === 'unavailable' ? RESOURCE_SEARCH_UNAVAILABLE : null,
            loading: false,
          });
        },
        (error: unknown) => {
          if (currentRun.current !== run) return;
          setState({ ...initialState(key, true), error: errorMessage(error), hasMore: false, loading: false });
        },
      );
    }, PINAKES_SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      currentRun.current = null;
    };
    // `key` spells the query, `limit`, `facets`, `cards` and the attempt: an equal query object reads nothing again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const current = state.key === key ? state : initialState(key, isEnabled);

  async function loadMore() {
    const run = currentRun.current;
    const cursor = next.current;
    if (query === null || current.loading || !current.hasMore || !cursor || isLoadingMore.current) return;
    // Asked from another query's render: its page would move this read's cursor
    if (run?.key !== key) return;
    const readKey = key;
    isLoadingMore.current = true;
    setState((prev) => (prev.key === readKey ? { ...prev, loadingMore: true } : prev));
    try {
      const page = await ResourceController.fetchSearchPage({ query, cursor, limit, ...withCards });
      if (currentRun.current !== run) return;
      next.current = page.next;
      setState((prev) =>
        prev.key === readKey
          ? {
              ...prev,
              uris: [...new Set([...prev.uris, ...page.uris])],
              cards: mergeResourceInstances(prev.cards, page.cards ?? []),
              hasMore: page.next !== null,
              error: null,
              loadingMore: false,
            }
          : prev,
      );
    } catch (error) {
      if (currentRun.current !== run) return;
      if (isRefused(error) && !hasRestarted.current) {
        hasRestarted.current = true;
        startOver();
        return;
      }
      const message = errorMessage(error);
      setState((prev) =>
        prev.key === readKey ? { ...prev, error: message, hasMore: false, loadingMore: false } : prev,
      );
    } finally {
      if (currentRun.current === run) isLoadingMore.current = false;
    }
  }

  /** Reads this query again from its first page, past the cache. */
  function startOver() {
    setRestarts((prev) => ({ queryKey, count: (prev.queryKey === queryKey ? prev.count : 0) + 1 }));
  }

  function retry() {
    hasRestarted.current = false;
    startOver();
  }

  return {
    uris: current.uris,
    cards: current.cards,
    typeFacets: current.typeFacets,
    relatedTags: current.relatedTags,
    hostFacets: current.hostFacets,
    categoryFacets: current.categoryFacets,
    source: current.source,
    unavailable: current.unavailable,
    reachTruncated: current.reachTruncated,
    loading: current.loading,
    loadingMore: current.loadingMore,
    error: current.error,
    hasMore: current.hasMore,
    loadMore,
    retry,
  };
}
