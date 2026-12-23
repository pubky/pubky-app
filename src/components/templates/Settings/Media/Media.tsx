'use client';

import { Music } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { isPinakesConfigured } from '@/config/pinakes';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { MediaSettings } from '@/organisms/Settings/MediaSettings/MediaSettings';

export function Media() {
  const ui = useTranslations('Media');
  // These settings act on external resource cards, which need Pinakes.
  const isAvailable = isPinakesConfigured();

  return (
    <SettingsSectionCard
      icon={Music}
      title={ui('linksAndMedia')}
      description={
        isAvailable ? ui('chooseHowTheLinksPeopleShareShowOnPubky') : ui('linkCardsAreNotAvailableHereSoThere')
      }
      wrapChildren={isAvailable}
    >
      {isAvailable && <MediaSettings />}
    </SettingsSectionCard>
  );
}
