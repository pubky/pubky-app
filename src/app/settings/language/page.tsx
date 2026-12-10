'use client';

import { Globe } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { LanguagePicker } from '@/molecules/LanguagePicker/LanguagePicker';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';

export default function LanguageSettingsPage() {
  const t = useTranslations('Language');
  return (
    <SettingsSectionCard icon={Globe} title={t('title')} description={t('description')}>
      <LanguagePicker />
    </SettingsSectionCard>
  );
}
