'use client';

import Link from 'next/link';
import { UsersRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { APP_ROUTES, SETTINGS_ROUTES } from '@/app/routes';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import { useLocalIndexOwnMissing } from '@/hooks/useLocalIndexFacts/useLocalIndexFacts';
import { IllustratedEmptyState } from '@/molecules/IllustratedEmptyState/IllustratedEmptyState';

/**
 * What Home shows once the local index has read the network and found no posts in it. As for a new account, the feed
 * is built from whom the user follows, so the way forward is to follow someone; unless the account's own data could not
 * be read, when whom they follow is unknown and the page says why instead.
 */
export function NetworkEmpty() {
  const t = useTranslations('NetworkEmpty');
  const ownMissing = useLocalIndexOwnMissing();
  if (ownMissing !== null) {
    return (
      <IllustratedEmptyState
        imageSrc="/images/posts-replies-empty-state.webp"
        imageAlt=""
        icon={UsersRound}
        title={t('ownTitle')}
        subtitle={t('ownBody', { reason: ownMissing })}
        dataCy="network-empty-own"
      >
        <Button asChild variant={ButtonVariant.SECONDARY}>
          <Link href={SETTINGS_ROUTES.NETWORK}>{t('networkDetails')}</Link>
        </Button>
      </IllustratedEmptyState>
    );
  }
  return (
    <IllustratedEmptyState
      imageSrc="/images/posts-replies-empty-state.webp"
      imageAlt=""
      icon={UsersRound}
      title={t('title')}
      subtitle={t('subtitle')}
      dataCy="network-empty"
    >
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button asChild>
          <Link href={APP_ROUTES.SEARCH}>{t('findPeople')}</Link>
        </Button>
        <Button asChild variant={ButtonVariant.SECONDARY}>
          <Link href={APP_ROUTES.WHO_TO_FOLLOW}>{t('whoToFollow')}</Link>
        </Button>
      </div>
    </IllustratedEmptyState>
  );
}
