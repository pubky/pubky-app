'use client';

import Link from 'next/link';
import { UsersRound } from 'lucide-react';
import { APP_ROUTES, SETTINGS_ROUTES } from '@/app/routes';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import { useLocalIndexOwnMissing } from '@/hooks/useLocalIndexFacts/useLocalIndexFacts';
import { IllustratedEmptyState } from '@/molecules/IllustratedEmptyState/IllustratedEmptyState';
import { ownDataLine } from '@/services/indexer/capabilities.copy';

/**
 * What Home shows once the local index has read the network and found no posts in it. As for a new account, the feed
 * is built from whom the user follows, so the way forward is to follow someone; unless the account's own data could not
 * be read, when whom they follow is unknown and the page says why instead.
 */
export function NetworkEmpty() {
  const ownMissing = useLocalIndexOwnMissing();
  if (ownMissing !== null) {
    return (
      <IllustratedEmptyState
        imageSrc="/images/posts-replies-empty-state.webp"
        imageAlt="Home - Your data could not be read"
        icon={UsersRound}
        title={'Your data could not be read'}
        subtitle={`${ownDataLine(ownMissing)} Home shows posts from the people you follow once your follows can be read.`}
        dataCy="network-empty-own"
      >
        <Button asChild variant={ButtonVariant.SECONDARY}>
          <Link href={SETTINGS_ROUTES.NETWORK}>{'Network details'}</Link>
        </Button>
      </IllustratedEmptyState>
    );
  }
  return (
    <IllustratedEmptyState
      imageSrc="/images/posts-replies-empty-state.webp"
      imageAlt="Home - Nothing from your network yet"
      icon={UsersRound}
      title={'Nothing from your network yet'}
      subtitle={
        'Home shows posts from the people you follow and the people they follow. Follow someone to start: paste their pubky in search, or open a profile link they shared.'
      }
      dataCy="network-empty"
    >
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button asChild>
          <Link href={APP_ROUTES.SEARCH}>{'Find people'}</Link>
        </Button>
        <Button asChild variant={ButtonVariant.SECONDARY}>
          <Link href={APP_ROUTES.WHO_TO_FOLLOW}>{'Who to follow'}</Link>
        </Button>
      </div>
    </IllustratedEmptyState>
  );
}
