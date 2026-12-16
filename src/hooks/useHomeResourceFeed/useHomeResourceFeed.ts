'use client';

import type { TResourceFeedSearch } from '@/hooks/useSearchResourceQuery/useSearchResourceQuery';
import { useSelectedReachFilter } from '@/hooks/useSelectedReachFilter/useSelectedReachFilter';
import { useHomeStore } from '@/stores/home/home.store';

/**
 * Home's External resources as a feed search (`TResourceFeedSearch`): every resource in the Home
 * reach, the Home sort the order without one picked. The reach is the one the filter and the Home tab
 * show (`useSelectedReachFilter` with `resources`): a reach the resource search has no counterpart for
 * (Tagged as, whatever reach is under it, Me, ...) is All.
 */
export function useHomeResourceFeed(): TResourceFeedSearch {
  const reach = useSelectedReachFilter({ resources: true });
  const sort = useHomeStore((state) => state.sort);
  return { tags: [], reach, sort };
}
