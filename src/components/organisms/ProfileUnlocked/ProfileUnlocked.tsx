'use client';

import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Typography } from '@/atoms/Typography/Typography';
import { useSessionNeedsUpgrade } from '@/hooks/useSessionNeedsUpgrade/useSessionNeedsUpgrade';
import { LocksPermissionNotice } from '@/organisms/LocksPermissionNotice/LocksPermissionNotice';
import { useUnlockedListContext } from '@/providers/UnlockedListProvider/UnlockedListProvider';
import { ProfileUnlockedSkeleton } from './ProfileUnlocked.skeleton';
import { ProfileUnlockedItem } from './ProfileUnlockedItem';

/**
 * The signed-in user's unlocked content, newest unlock first. Reads the list from
 * `UnlockedListProvider` so the sidebar count and this screen share one enumeration.
 */
export function ProfileUnlocked() {
  const ui = useTranslations('ProfileUnlocked');
  const { items, isLoading, isError } = useUnlockedListContext();
  const needsUpgrade = useSessionNeedsUpgrade();

  // Before the skeleton: this session cannot read `/priv` at all, so waiting on that read would only
  // show a spinner on its way to the same notice.
  if (needsUpgrade) return <LocksPermissionNotice className="w-full items-center text-center" />;

  if (isLoading) return <ProfileUnlockedSkeleton />;

  if (items.length === 0) {
    return (
      <Container overrideDefaults data-cy="profile-unlocked-empty" className="w-full">
        <Typography overrideDefaults className="text-center text-base font-medium text-muted-foreground">
          {isError ? ui('couldnTLoadYourUnlockedContentTryAgain') : ui('youHavenTUnlockedAnyContentYet')}
        </Typography>
      </Container>
    );
  }

  return (
    <Container data-cy="profile-unlocked" className="gap-4">
      <Container overrideDefaults className="flex items-center gap-1.5 text-brand">
        <Check className="size-4 shrink-0" aria-hidden />
        <Typography overrideDefaults as="span" className="text-xs leading-4 font-medium tracking-[1.2px] uppercase">
          {ui('unlocked')}
        </Typography>
      </Container>

      {items.map((item) => (
        <ProfileUnlockedItem key={item.lockId} post={item.post} announcementPostId={item.announcementPostId} />
      ))}
    </Container>
  );
}
