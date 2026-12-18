'use client';

import { Bell, BellRing } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { NotificationSettings } from '@/organisms/Settings/NotificationSettings/NotificationSettings';
import { WebPushSettings } from '@/organisms/Settings/WebPushSettings/WebPushSettings';

export function Notifications() {
  const ui = useTranslations('Notifications');
  const pushUi = useTranslations('WebPushSettings');
  return (
    <>
      <SettingsSectionCard
        icon={Bell}
        title={ui('platformNotifications')}
        description={ui('pleaseSelectWhichNotificationsYouWantToReceive')}
      >
        <NotificationSettings />
      </SettingsSectionCard>
      <SettingsSectionCard icon={BellRing} title={pushUi('title')} description={pushUi('description')}>
        <WebPushSettings />
      </SettingsSectionCard>
    </>
  );
}
