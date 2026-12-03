'use client';

import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { IllustratedEmptyState } from '../IllustratedEmptyState/IllustratedEmptyState';

interface SearchResultsEmptyProps {
  isCollections: boolean;
  /** External resources, which a reach does not narrow. */
  isResources?: boolean;
  /** Offered while a narrower reach than All is selected. */
  onSearchAll?: () => void;
}

/**
 * SearchResultsEmpty
 *
 * Shown when a settled search returns no posts (or collections, or external resources) for the current criteria.
 */
export function SearchResultsEmpty({ isCollections, isResources = false, onSearchAll }: SearchResultsEmptyProps) {
  const ui = useTranslations('SearchResultsEmpty');
  return (
    <IllustratedEmptyState
      imageSrc="/images/tagged-empty-state.webp"
      imageAlt=""
      icon={Search}
      title={
        isResources
          ? ui('noExternalResourcesMatchYourSearch')
          : isCollections
            ? ui('noCollectionsMatchYourSearch')
            : ui('noPostsMatchYourSearch')
      }
      subtitle={onSearchAll ? ui('trySearchingInAll') : ui('tryDifferentSearchTermsOrFilters')}
    >
      {onSearchAll && <Button onClick={onSearchAll}>{ui('searchInAll')}</Button>}
    </IllustratedEmptyState>
  );
}
