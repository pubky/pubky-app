'use client';

import { getModerationId } from '@/config/moderation';
import { useLocalIndexFirstRead, useLocalUserFacts } from '@/hooks/useLocalIndexFacts/useLocalIndexFacts';
import { useSettingsActions } from '@/hooks/useSettingsActions/useSettingsActions';
import { SettingsSwitchGroup } from '@/molecules/Settings/SettingsSwitchGroup/SettingsSwitchGroup';
import { SettingsSwitchItem } from '@/molecules/Settings/SettingsSwitchItem/SettingsSwitchItem';
import { PulseConsentSettings } from '@/organisms/PulseConsent/PulseConsent';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { PRIVACY_SETTINGS } from './PrivacySettings.constants';
import type { PrivacyType } from './PrivacySettings.types';

export function PrivacySettings() {
  const { privacy } = useSettingsStore();
  const actions = useSettingsActions();

  const privacyTypes = Object.keys(PRIVACY_SETTINGS) as PrivacyType[];
  // The local index reads moderation labels only while the moderation account is in the network, as a follow
  const moderationId = getModerationId() ?? null;
  const moderatorFacts = useLocalUserFacts(moderationId);
  const firstRead = useLocalIndexFirstRead();
  const moderationOutside = !firstRead && moderatorFacts !== null && moderatorFacts.membership !== 'member';

  return (
    <SettingsSwitchGroup>
      <PulseConsentSettings />
      {privacyTypes.map((type) => {
        const { label, action, disabled } = PRIVACY_SETTINGS[type];
        return (
          <SettingsSwitchItem
            key={type}
            id={`privacy-switch-${type}`}
            label={label}
            description={
              type === 'blurCensored' && moderationOutside
                ? 'Moderation labels come from the moderation account. It is not in your network, so nothing is blurred. Follow it to read them.'
                : undefined
            }
            checked={privacy[type]}
            onChange={actions[action]}
            disabled={disabled}
          />
        );
      })}
    </SettingsSwitchGroup>
  );
}
