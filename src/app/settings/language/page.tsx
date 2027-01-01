'use client';

import { Globe, Languages } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { LanguagePicker } from '@/molecules/LanguagePicker/LanguagePicker';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { TranslationSettings } from '@/organisms/Settings/TranslationSettings/TranslationSettings';

export default function LanguageSettingsPage() {
  const t = useTranslations('Language');
  const tTranslation = useTranslations('PostTranslation');
  return (
    <Container overrideDefaults className="flex w-full flex-col gap-6">
      <SettingsSectionCard icon={Globe} title={t('title')} description={t('description')}>
        <LanguagePicker />
      </SettingsSectionCard>
      <SettingsSectionCard
        icon={Languages}
        title={tTranslation('settingsTitle')}
        description={tTranslation('settingsDescription')}
      >
        <TranslationSettings />
      </SettingsSectionCard>
    </Container>
  );
}
