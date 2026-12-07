'use client';

import { SunMoon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { AppearanceSettings } from '@/organisms/Settings/AppearanceSettings/AppearanceSettings';

export function Appearance() {
  const ui = useTranslations('Appearance');
  return (
    <SettingsSectionCard
      icon={SunMoon}
      title={ui('appearance')}
      description={ui('chooseHowPubkyLooksOnThisDeviceYour')}
    >
      <AppearanceSettings />
    </SettingsSectionCard>
  );
}
