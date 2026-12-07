'use client';

import { Shield } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { PrivacySettings } from '@/organisms/Settings/PrivacySettings/PrivacySettings';

export function Privacy() {
  const ui = useTranslations('Privacy');
  return (
    <SettingsSectionCard
      icon={Shield}
      title={ui('privacyAndSafety')}
      description={ui('privacyIsNotACrimeManageYourVisibility')}
    >
      <PrivacySettings />
    </SettingsSectionCard>
  );
}
