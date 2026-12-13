'use client';

import { useEffect } from 'react';
import { TIMELINE_FEED_VARIANT } from '@/config/feed';
import { isPinakesConfigured } from '@/config/pinakes';
import { useFeedLayoutResolution } from '@/hooks/useFeedLayoutResolution/useFeedLayoutResolution';
import { useResourceSearchFilters } from '@/hooks/useResourceSearchFilters/useResourceSearchFilters';
import { useSearchCriteria } from '@/hooks/useSearchCriteria/useSearchCriteria';
import { useHomeStore } from '@/stores/home/home.store';
import { CONTENT } from '@/stores/home/home.types';
import { useSearchStore } from '@/stores/search/search.store';

/**
 * Whether `/search` lists a search's external resources itself under the Visual layout, which has no
 * External resources tab (its feed shows posts): while the URL carries the tab's filters, and for that
 * same search once the last of them is reset, as the tab stays in another layout. The one condition
 * of the page (`Search`) and of its filter panel (`SearchFeedFilters`), so the two cannot disagree.
 *
 * The filters open the tab in the Home store (`useResourceFiltersTab`) and no feed is mounted under
 * the list to turn it into All, so the Content stays External resources while the list does. That
 * Content alone does not say whose it is (it is stored, and shared with Home), so the search the
 * filters came with is kept for the session (`visualResourceSearch` of the search store, never
 * stored), and only while its list is shown: another search, another Content, another layout, the
 * page going away or a reload forgets it, and the feed shows the posts and turns the Content into All.
 *
 * @param options.forgetOnUnmount - For the page (`Search`): leaving it ends its search, so the same
 * search opened again later (a tag pressed on a post) is a search of its own. Not for the panel, which
 * mounts and unmounts on its own (a drawer)
 */
export function useVisualResourceSearch({ forgetOnUnmount = false }: { forgetOnUnmount?: boolean } = {}): boolean {
  const search = JSON.stringify(useSearchCriteria());
  const { hasFilters } = useResourceSearchFilters();
  const content = useHomeStore((state) => state.content);
  const { isVisualActive } = useFeedLayoutResolution(TIMELINE_FEED_VARIANT.SEARCH);
  const kept = useSearchStore((state) => state.visualResourceSearch);
  const setKept = useSearchStore((state) => state.setVisualResourceSearch);
  const isListed =
    isVisualActive && isPinakesConfigured() && (hasFilters || (content === CONTENT.RESOURCES && kept === search));
  // Only a search that came with filters is kept, and only for as long as its list is shown
  const next = isListed ? search : null;
  useEffect(() => {
    if (useSearchStore.getState().visualResourceSearch !== next) setKept(next);
  }, [next, setKept]);
  useEffect(() => {
    if (!forgetOnUnmount) return;
    return () => setKept(null);
  }, [forgetOnUnmount, setKept]);
  return isListed;
}
