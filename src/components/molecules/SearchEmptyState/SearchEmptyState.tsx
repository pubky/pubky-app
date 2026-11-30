'use client';

/**
 * Search Empty State Component
 *
 * Displayed when no tags are provided in the URL.
 * Guides the user on how to search for posts.
 */
import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { IllustratedEmptyState } from '../IllustratedEmptyState/IllustratedEmptyState';

export function SearchEmptyState() {
  const ui = useTranslations('SearchEmptyState');
  return (
    <IllustratedEmptyState
      imageSrc="/images/tagged-empty-state.webp"
      imageAlt={'Search - Empty state'}
      icon={Search}
      title={ui('searchForPostsByTags')}
      subtitle={
        <>
          {ui('useTheSearchBarOrClickOnA')}
          <br />
          {ui('youCanSearchForMultipleTagsSeparatedBy')}
        </>
      }
    />
  );
}
