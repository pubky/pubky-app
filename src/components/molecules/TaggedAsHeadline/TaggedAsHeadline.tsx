'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { Typography } from '@/atoms/Typography/Typography';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useHomeStore } from '@/stores/home/home.store';

export function TaggedAsHeadline() {
  const format = useFormatter();
  const t = useTranslations('TaggedAsHeadline');
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);
  const taggedAsActive = useHomeStore((state) => state.taggedAsActive);
  const profileTags = useHomeStore((state) => state.profileTags);

  if (!currentUserPubky || !taggedAsActive || profileTags.length === 0) {
    return null;
  }

  const formattedTags = format.list(
    profileTags.map((tag) => `‘${tag}’`),
    { style: 'long', type: 'disjunction' },
  );

  return (
    <Typography size="lg" className="font-medium text-muted-foreground" data-testid="tagged-as-headline">
      {t('headline', { tags: formattedTags })}
    </Typography>
  );
}
