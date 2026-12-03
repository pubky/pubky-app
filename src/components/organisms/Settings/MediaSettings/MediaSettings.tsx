'use client';

import { useSettingsActions } from '@/hooks/useSettingsActions/useSettingsActions';
import { SettingsSwitchGroup } from '@/molecules/Settings/SettingsSwitchGroup/SettingsSwitchGroup';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { MediaLanguageList } from './MediaLanguageList';

/** Links and media: the languages Wikipedia and other wikis open in (`MediaLanguageList`). */
export function MediaSettings() {
  const { media } = useSettingsStore();
  const { setLanguages } = useSettingsActions();

  return (
    <SettingsSwitchGroup>
      <MediaLanguageList languages={media.languages ?? []} onChange={setLanguages} />
    </SettingsSwitchGroup>
  );
}
