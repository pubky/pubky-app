import { Bell, CircleHelp, Globe, MegaphoneOff, Network, Shield, SunMoon, UserRound } from 'lucide-react';
import { SETTINGS_ROUTES } from '@/app/routes';
import type { SettingsMenuItem } from '../SettingsMenu/SettingsMenu.types';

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
    icon: Network,
    id: 'network',
    path: SETTINGS_ROUTES.NETWORK,
    localIndexOnly: true,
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
