'use client';

import { MegaphoneOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useIsMobile } from '@/hooks/useIsMobile/useIsMobile';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { MutedUsersList } from '@/organisms/Settings/MutedUsersList/MutedUsersList';

export function MutedUsers() {
  const ui = useTranslations('MutedUsers');
  const isMobile = useIsMobile();
  return (
    <SettingsSectionCard
      icon={MegaphoneOff}
      wrapChildren={!isMobile}
      title={ui('mutedUsers')}
      description={ui('hereIsAnOverviewOfAllUsersYou')}
    >
      <MutedUsersList />
    </SettingsSectionCard>
  );
}
