'use client';

import { Bell } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { IllustratedEmptyState } from '../IllustratedEmptyState/IllustratedEmptyState';

export function NotificationsEmpty() {
  const ui = useTranslations('NotificationsEmpty');
  return (
    <IllustratedEmptyState
      imageSrc="/images/notifications-empty-state.webp"
      imageAlt={'Notifications - Empty state'}
      icon={Bell}
      title={ui('noNotificationsYet')}
      subtitle={ui('tagsFollowsRepostsAndAccountInformationWillBe')}
    />
  );
}
