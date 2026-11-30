'use client';

import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { IllustratedEmptyState } from '../IllustratedEmptyState/IllustratedEmptyState';

interface SearchResultsEmptyProps {
  isCollections: boolean;
  /** Offered while a narrower reach than All is selected. */
  onSearchAll?: () => void;
}

/**
 * SearchResultsEmpty
 *
 * Shown when a settled search returns no posts (or collections) for the current criteria.
 */
export function SearchResultsEmpty({ isCollections, onSearchAll }: SearchResultsEmptyProps) {
  const ui = useTranslations('SearchResultsEmpty');
  return (
    <IllustratedEmptyState
      imageSrc="/images/tagged-empty-state.webp"
      imageAlt="Search results - Empty state"
      icon={Search}
      title={isCollections ? ui('noCollectionsMatchYourSearch') : ui('noPostsMatchYourSearch')}
      subtitle={onSearchAll ? ui('trySearchingInAll') : ui('tryDifferentSearchTermsOrFilters')}
    >
      {onSearchAll && <Button onClick={onSearchAll}>{ui('searchInAll')}</Button>}
    </IllustratedEmptyState>
  );
}
