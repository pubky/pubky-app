import { Bell, Bot, CircleHelp, Globe, MegaphoneOff, Shield, SunMoon, UserRound } from 'lucide-react';
import { SETTINGS_ROUTES } from '@/app/routes';
import { isPubchiEnabled } from '@/libs/pubchi/flags';
import type { SettingsMenuItem } from '../SettingsMenu/SettingsMenu.types';

const PUBCHI_MOBILE_ITEM: SettingsMenuItem = {
  icon: Bot,
  id: 'pubchi',
  path: SETTINGS_ROUTES.PUBCHI,
};

export const SETTINGS_MOBILE_ITEMS: SettingsMenuItem[] = [
  {
    icon: UserRound,
    id: 'account',
    path: SETTINGS_ROUTES.ACCOUNT,
  },
  {
    icon: Bell,
    id: 'notifications',
    path: SETTINGS_ROUTES.NOTIFICATIONS,
  },
  {
    icon: SunMoon,
    id: 'appearance',
    path: SETTINGS_ROUTES.APPEARANCE,
  },
  {
    icon: Globe,
    id: 'language',
    path: SETTINGS_ROUTES.LANGUAGE,
  },
  {
    icon: Shield,
    id: 'privacySafety',
    path: SETTINGS_ROUTES.PRIVACY_SAFETY,
  },
  {
    icon: MegaphoneOff,
    id: 'mutedUsers',
    path: SETTINGS_ROUTES.MUTED_USERS,
  },
  {
    icon: CircleHelp,
    id: 'help',
    path: SETTINGS_ROUTES.HELP,
  },
];

export function getSettingsMobileItems(): SettingsMenuItem[] {
  if (!isPubchiEnabled()) return SETTINGS_MOBILE_ITEMS;
  const helpIndex = SETTINGS_MOBILE_ITEMS.findIndex((item) => item.id === 'help');
  return [...SETTINGS_MOBILE_ITEMS.slice(0, helpIndex), PUBCHI_MOBILE_ITEM, ...SETTINGS_MOBILE_ITEMS.slice(helpIndex)];
}
