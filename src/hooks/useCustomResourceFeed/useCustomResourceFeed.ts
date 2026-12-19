'use client';

import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { APP_ROUTES } from '@/app/routes';
import { isPinakesConfigured } from '@/config/pinakes';
import { useResourceSearch } from '@/hooks/useResourceSearch/useResourceSearch';
import { RESOURCE_SEARCH_PARAMS } from '@/hooks/useResourceSearchFilters/useResourceSearchFilters';
import type { TResourceFeedSearch } from '@/hooks/useSearchResourceQuery/useSearchResourceQuery';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import { getResourceTypesKind, getResourceTypesQuery } from '@/pipes/resource/resource.search';
import { useCustomResourceFeedStore } from '@/stores/customResourceFeed/customResourceFeed.store';
import {
  getKeptFeedFilters,
  hasUnlistedType,
  mergeFeedResourceParams,
  toFeedResourceParams,
  toKeptFeedQuery,
  toKindAndTypes,
} from './useCustomResourceFeed.utils';

/** Puts `search` in the address bar in place of the current entry (as `useResourceSearchFilters` does). */
function replaceSearch(search: string) {
  const { pathname, hash } = window.location;
  window.history.replaceState(null, '', `${pathname}${search ? `?${search}` : ''}${hash}`);
}

/** Whether `params` holds every parameter of `search`, as values: Next may spell them otherwise. */
const holdsParams = (params: Pick<URLSearchParams, 'get'>, search: string) =>
  [...new URLSearchParams(search)].every(([name, value]) => params.get(name) === value);

/**
 * A feed of external resources as a feed search (`TResourceFeedSearch`): its tags, reach and sort, its
 * types where the Kind filter cannot hold them (types of several kinds, another client's), its
 * sub-kinds, which are searched as saved, and the types a feed of More kinds leaves out, as saved. Types
 * the app's own lists do not have are both: the feed's own while no Kind is picked, and sub-kinds once
 * the page picks them under their kind (`useSeedCustomResourceFeed`). A feed that saved any type or
 * filter needs the index (`needsIndex`): only Pinakes applies them.
 */
export function toCustomResourceFeedSearch(feed: FeedModelSchema): TResourceFeedSearch {
  const kind = toKindAndTypes(feed.resource_types);
  const types = feed.resource_types?.length && !kind ? feed.resource_types : null;
  const subKinds = kind?.types.length ? kind.types : types;
  const excluded = !feed.resource_types?.length ? feed.resource_filters?.exclude_types : undefined;
  return {
    tags: feed.tags,
    // A `wot` reach with profile tags is Tagged as, which the resource search has none for
    reach: feed.reach === 'wot' && feed.domain_tags.length > 0 ? 'all' : feed.reach,
    sort: feed.sort,
    ...(types ? { types } : {}),
    ...(subKinds ? { subKinds } : {}),
    ...(excluded ? { excludeTypes: excluded.split(',') } : {}),
    ...(feed.resource_types?.length || feed.resource_filters ? { needsIndex: true } : {}),
  };
}

/**
 * Whether a navigation on a ready feed's own page dropped its saved types and filters from the URL: a
 * press on the feed's own tab opens its bare path, and Next keeps the page mounted. The panel keeps a
 * saved one it clears as an empty parameter (`savedParams`), so none of them left is never the viewer's
 * doing: the feed was opened again. Not under a post opened over the feed, whose URL is the post's.
 */
function useIsFeedSearchDropped(feedId: string | undefined): boolean {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const readyFeedId = useCustomResourceFeedStore((state) => state.readyFeedId);
  const savedParams = useCustomResourceFeedStore((state) => state.savedParams);
  return (
    feedId !== undefined &&
    readyFeedId === feedId &&
    pathname === `${APP_ROUTES.FEED}/${feedId}` &&
    savedParams.length > 0 &&
    !savedParams.some((name) => searchParams.has(name))
  );
}

/**
 * A custom feed of external resources (`customFeed`: the row its caller reads, `useCustomFeed`, so the
 * table is read once for it), as a feed search, and whether its page's URL holds its saved types and
 * filters yet (`isReady`): until then nothing is searched, so a feed opens with the filters it was
 * saved with and never reads the index without them; not either once a navigation dropped them, until
 * they are written again (`useSeedCustomResourceFeed`). `null` on a post feed, and without a row.
 *
 * The feed's own types (the ones no Kind stands for) are what it lists while its page picks no Kind;
 * not once All kinds is picked there. The URL tells the two apart: a feed no Kind stands for has no
 * Kind parameter, and a Kind the feed opened under stays as an empty one when All kinds is picked
 * (a sub-kind the index placed under its kind, `kind=`), which lists every kind.
 */
export function useCustomResourceFeed(customFeed: FeedModelSchema | undefined): {
  feed: TResourceFeedSearch | null;
  isReady: boolean;
} {
  const pathname = usePathname();
  const seeded = useCustomResourceFeedStore((state) => state.readyFeedId);
  const isDropped = useIsFeedSearchDropped(customFeed?.id);
  const source = useCustomResourceFeedStore((state) => state.readyFeedSource);
  const activeSearch = useCustomResourceFeedStore((state) => state.activeSearch);
  const searchParams = useSearchParams();
  if (customFeed?.target !== 'resources') return { feed: null, isReady: false };
  const isReady = seeded === customFeed.id && !isDropped;
  const isOnFeedPage = pathname === `${APP_ROUTES.FEED}/${customFeed.id}`;
  const retainedSearch = isReady && !isOnFeedPage ? activeSearch : null;
  const effectiveParams = retainedSearch !== null ? new URLSearchParams(retainedSearch) : searchParams;
  const isEveryKindPicked = effectiveParams.get(RESOURCE_SEARCH_PARAMS.kind) === '';
  const { types, ...search } = toCustomResourceFeedSearch(customFeed);
  // What the feed saved that the panel has no control for, while the page's Kind and Type are the
  // feed's; only Pinakes applies any of it
  const kept =
    isReady && source && isPinakesConfigured()
      ? toKeptFeedQuery(
          getKeptFeedFilters(
            customFeed.resource_types,
            customFeed.resource_filters,
            new URLSearchParams(source.search),
            effectiveParams,
          ),
          new Date(),
        )
      : {};
  return {
    feed: {
      ...search,
      ...(types && !isEveryKindPicked ? { types } : {}),
      ...(Object.keys(kept).length > 0 ? { kept } : {}),
      ...(retainedSearch !== null ? { retainedSearch } : {}),
    },
    isReady,
  };
}

/**
 * The kind the index gives types the app's own lists do not have (a sub-kind the Type filter found in
 * the index, `BusinessEvent` under Events): its type paths say it (`getResourceTypesQuery`,
 * `getResourceTypesKind`; one small read). Asked only for such types, with Pinakes, while `enabled`:
 * types the lists have, in one kind or in several, ask nothing. `kind` is `null` when the index cannot
 * say (the read failed, it has no link of them, they are of several kinds).
 */
export function useResourceTypesKind(
  types: readonly string[] | null | undefined,
  enabled = true,
): { kind: string | null; isReading: boolean } {
  const unlisted =
    enabled && isPinakesConfigured() && types?.length && !toKindAndTypes(types) && hasUnlistedType(types)
      ? types
      : null;
  const index = useResourceSearch(unlisted ? getResourceTypesQuery(unlisted) : null, { limit: 1, facets: true });
  return {
    kind: unlisted && index.typeFacets ? (getResourceTypesKind(unlisted, index.typeFacets)?.id ?? null) : null,
    isReading: unlisted !== null && index.loading,
  };
}

/**
 * Puts a custom feed's saved types and filters in its page's URL once it opens, under what the URL
 * already sets (a shared link's filters win, and one it holds as empty stays cleared), then marks it
 * ready (`useCustomResourceFeed`) with the parameters the feed saved, which the panel then keeps as
 * empty when cleared, and with its own sort, reach, types and filters as stored, which a feed created
 * on its page starts with (`TReadyFeedSource`). Leaving the page forgets it, so the feed opens as
 * saved the next time; so does a navigation on its page that drops them from the URL (a press on the
 * feed's own tab, `useIsFeedSearchDropped`): they are written again, and nothing is searched until
 * they are. Nothing is written while a post is open over the feed (its page stays mounted under the
 * post's URL): the feed is seeded once the viewer is back on its page. Without Pinakes the URL is
 * left as it is and the feed is ready at once: none of them applies there.
 *
 * Types the app's own lists do not have (a sub-kind the Type filter found in the index, `BusinessEvent`
 * under Events) are first asked of the index (`useResourceTypesKind`): its type paths say their kind,
 * so the feed opens under the Kind it was saved on, with that kind's filters and order. When the index
 * cannot say (the read failed, it has no link of them, they are of several kinds) they stay the feed's
 * own types under no Kind, and a filter of a kind's own is not shown on the panel: the feed keeps and
 * applies it (`getKeptFeedFilters`). A feed whose every type the lists have, in one kind or in several
 * (another client's), asks nothing and is ready without a read.
 */
export function useSeedCustomResourceFeed(feed: FeedModelSchema): void {
  const searchParams = useSearchParams();
  const liveSearch = searchParams.toString();
  const id = useCustomResourceFeedStore((state) => state.readyFeedId);
  const pending = useCustomResourceFeedStore((state) => state.pending);
  const write = useCustomResourceFeedStore((state) => state.write);
  const ready = useCustomResourceFeedStore((state) => state.ready);
  const setActiveSearch = useCustomResourceFeedStore((state) => state.setActiveSearch);
  const reset = useCustomResourceFeedStore((state) => state.reset);
  const resourceTypes = feed.resource_types;
  const resourceFilters = feed.resource_filters;
  const sort = feed.sort;
  const reach = feed.reach;
  const { kind: indexKind, isReading: isReadingKind } = useResourceTypesKind(resourceTypes);
  const isDropped = useIsFeedSearchDropped(feed.id);
  // A post opened over the feed keeps its page mounted under the post's URL, which takes none of them
  const isOnFeedPage = usePathname() === `${APP_ROUTES.FEED}/${feed.id}`;

  useEffect(() => {
    const stored = { reach, types: resourceTypes ?? null, filters: resourceFilters ?? null };
    // A navigation on the page dropped what was seeded: the feed is opened again. Forgotten first, so
    // nothing reads the bare URL as the feed while it is seeded again (this effect then runs as on opening)
    if (id === feed.id && isDropped) {
      reset();
      return;
    }
    if (id === feed.id || pending?.feedId === feed.id) return;
    // Without Pinakes none of them applies (`useSearchResourceQuery` reads none): none is written, ready at once
    if (!isPinakesConfigured()) {
      ready(feed.id, [], sort, { ...stored, search: '' }, liveSearch);
      return;
    }
    // Nothing is written until the index said the kind of the types it is asked for, nor while a post
    // is open over the feed: it is seeded when the viewer is back on its page
    if (isReadingKind || !isOnFeedPage) return;
    const saved = toFeedResourceParams(resourceTypes, resourceFilters, indexKind, sort);
    const merged = mergeFeedResourceParams(saved, new URLSearchParams(window.location.search));
    const next = new URLSearchParams(window.location.search);
    for (const [name, value] of merged) next.set(name, value);
    const target = next.toString();
    if (target !== new URLSearchParams(window.location.search).toString()) replaceSearch(target);
    // Ready at once only when Next already reports them (a link with every one, a remount)
    const written = merged.toString();
    if (holdsParams(searchParams, written)) {
      ready(feed.id, [...saved.keys()], sort, { ...stored, search: saved.toString() }, liveSearch);
    } else write(feed.id, written, [...saved.keys()]);
  }, [
    id,
    isDropped,
    pending,
    feed.id,
    resourceTypes,
    resourceFilters,
    sort,
    reach,
    isReadingKind,
    isOnFeedPage,
    indexKind,
    searchParams,
    liveSearch,
    write,
    ready,
    reset,
  ]);

  // Ready once the page's URL reads as this feed's filters were written: the panel and the list then
  // search the same filters
  const isWritten = pending?.feedId === feed.id && holdsParams(searchParams, pending.search);
  useEffect(() => {
    if (id !== feed.id && isWritten) {
      const saved = toFeedResourceParams(resourceTypes, resourceFilters, indexKind, sort);
      const stored = { reach, types: resourceTypes ?? null, filters: resourceFilters ?? null };
      ready(feed.id, [...saved.keys()], sort, { ...stored, search: saved.toString() }, liveSearch);
    }
  }, [id, isWritten, feed.id, resourceTypes, resourceFilters, sort, reach, indexKind, liveSearch, ready]);

  useEffect(() => {
    if (id === feed.id && isOnFeedPage && !isDropped) {
      setActiveSearch(liveSearch);
    }
  }, [id, feed.id, isOnFeedPage, isDropped, liveSearch, setActiveSearch]);

  useEffect(() => reset, [feed.id, reset]);
}
