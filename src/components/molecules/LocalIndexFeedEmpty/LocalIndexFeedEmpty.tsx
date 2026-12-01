'use client';

import { UserRound } from 'lucide-react';
import { Button } from '@/atoms/Button/Button';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { IllustratedEmptyState } from '../IllustratedEmptyState/IllustratedEmptyState';

/**
 * LocalIndexFeedEmpty
 *
 * What a feed answered by the local index shows a visitor, whose index has no network, instead of looking empty: a
 * prompt to join.
 */
export function LocalIndexFeedEmpty() {
  const { requireAuth } = useRequireAuth();

  return (
    <IllustratedEmptyState
      imageSrc="/images/posts-replies-empty-state.webp"
      imageAlt="Feed - Sign in to see your network"
      icon={UserRound}
      title={'Sign in to see your feed'}
      subtitle={'This app builds feeds from the people you follow. Shared posts and profiles open without an account.'}
      dataCy="local-index-signed-out"
    >
      <Button onClick={() => requireAuth(() => undefined)}>{'Join Pubky'}</Button>
    </IllustratedEmptyState>
  );
}
