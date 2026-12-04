'use client';

import { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { TIMELINE_FEED_VARIANT } from '@/config/feed';
import { isPinakesConfigured } from '@/config/pinakes';
import { useFeedLayoutResolution } from '@/hooks/useFeedLayoutResolution/useFeedLayoutResolution';
import {
  hasResourceFeedFilters,
  useResourceSearchFilters,
} from '@/hooks/useResourceSearchFilters/useResourceSearchFilters';
import { useHomeStore } from '@/stores/home/home.store';
import { CONTENT } from '@/stores/home/home.types';

/**
 * A page whose External resources tab keeps its filters in the URL (Search, Home): a URL shared with
 * them opens that tab, and leaving the tab for another Content drops them, so a reload stays where
 * the viewer went. With `feed` (Home), only the filters a feed applies open it: Search's own (shared
 * by, in a collection, related tags, tag match) do nothing there. Without Pinakes no filter can apply
 * (`useSearchResourceQuery` reads none), so a URL that carries some opens nothing.
 *
 * The Visual layout has no External resources tab: its feed turns the tab into All
 * (`useSyncInteractiveVisualContent`). That is not the viewer leaving, so the filters stay (Search
 * lists them in columns then) and open the tab again in a layout that has it; a post type picked
 * under Visual drops them.
 */
export function useResourceFiltersTab({ feed = false }: { feed?: boolean } = {}): void {
  const content = useHomeStore((state) => state.content);
  const setContent = useHomeStore((state) => state.setContent);
  const searchParams = useSearchParams();
  const { hasFilters: hasSearchFilters, clearFilters } = useResourceSearchFilters();
  const hasFilters = isPinakesConfigured() && (feed ? hasResourceFeedFilters(searchParams) : hasSearchFilters);
  const { isVisualActive } = useFeedLayoutResolution(feed ? TIMELINE_FEED_VARIANT.HOME : TIMELINE_FEED_VARIANT.SEARCH);
  const previousContent = useRef(content);
  // Also when the layout changes: filters kept under Visual open the tab once it is there
  useEffect(() => {
    if (hasFilters) setContent(CONTENT.RESOURCES);
  }, [hasFilters, setContent, isVisualActive]);
  useEffect(() => {
    const previous = previousContent.current;
    previousContent.current = content;
    if (!hasFilters || content === previous || content === CONTENT.RESOURCES) return;
    // Under Visual the tab reads as All, so only a post type picked there leaves it
    if (isVisualActive ? content !== CONTENT.ALL : previous === CONTENT.RESOURCES) clearFilters();
  }, [content, hasFilters, clearFilters, isVisualActive]);
}
