'use client';

import { Globe } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { LanguageSelector } from '@/organisms/Settings/LanguageSelector/LanguageSelector';

export default function LanguageSettingsPage() {
  const t = useTranslations('Language');
  return (
    <SettingsSectionCard icon={Globe} title={t('title')} description={t('description')}>
      <LanguageSelector />
    </SettingsSectionCard>
  );
}
