'use client';

import { Bell } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { NotificationSettings } from '@/organisms/Settings/NotificationSettings/NotificationSettings';

export function Notifications() {
  const ui = useTranslations('Notifications');
  return (
    <SettingsSectionCard
      icon={Bell}
      title={ui('platformNotifications')}
      description={ui('pleaseSelectWhichNotificationsYouWantToReceive')}
    >
      <NotificationSettings />
    </SettingsSectionCard>
  );
}
