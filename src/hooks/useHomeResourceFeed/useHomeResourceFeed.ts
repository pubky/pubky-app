'use client';

import type { TResourceFeedSearch } from '@/hooks/useSearchResourceQuery/useSearchResourceQuery';
import { useSelectedReachFilter } from '@/hooks/useSelectedReachFilter/useSelectedReachFilter';
import { useHomeStore } from '@/stores/home/home.store';
import { REACH, SORT } from '@/stores/home/home.types';

/**
 * Home's External resources as a feed search (`TResourceFeedSearch`): every resource in the Home
 * reach. When Reach is All, it defaults to Popular (`total_engagement` / `activity`) instead of
 * Home's post-timeline `timeline` (`recent`), so unreferenced catalogue items are included and all
 * filters work against Pinakes. Narrower reaches keep the Home sort as their default. The reach is
 * the one the filter and the Home tab show (`useSelectedReachFilter` with `resources`): a reach the
 * resource search has no counterpart for (Tagged as, whatever reach is under it, Me, ...) is All.
 */
export function useHomeResourceFeed(): TResourceFeedSearch {
  const reach = useSelectedReachFilter({ resources: true });
  const storeSort = useHomeStore((state) => state.sort);
  const sort = reach === REACH.ALL ? SORT.ENGAGEMENT : storeSort;
  return { tags: [], reach, sort };
}
