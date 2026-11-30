'use client';

import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { IllustratedEmptyState } from '../IllustratedEmptyState/IllustratedEmptyState';

/**
 * FilterPostsEmpty
 *
 * Shown on the profile Posts tab when an active "Filter posts" query matches
 * nothing. Copy and artwork are placeholders pending design confirmation —
 * issue #2234 and its Figma frame document no no-results state.
 */
export function FilterPostsEmpty() {
  const ui = useTranslations('FilterPostsEmpty');
  return (
    <IllustratedEmptyState
      imageSrc="/images/tagged-empty-state.webp"
      imageAlt={'Filter posts - Empty state'}
      icon={Search}
      dataCy="profile-filter-posts-empty"
      title={ui('noPostsMatchYourSearch')}
      subtitle={ui('tryADifferentSearchTerm')}
    />
  );
}
