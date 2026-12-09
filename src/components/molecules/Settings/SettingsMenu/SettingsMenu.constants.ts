import { Bell, CircleHelp, Globe, Lock, MegaphoneOff, Shield, SunMoon, UserRound } from 'lucide-react';
import { SETTINGS_ROUTES } from '@/app/routes';
import { isLocksConfigured } from '@/config/network';
import type { SettingsMenuItem } from './SettingsMenu.types';

export const SETTINGS_MENU_ITEMS: SettingsMenuItem[] = [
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
    icon: Lock,
    id: 'locks',
    path: SETTINGS_ROUTES.LOCKS,
    requiresLocks: true,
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

/** The Locks item shows only where the deployment configures Locks. */
export const isSettingsMenuItemShown = (item: SettingsMenuItem): boolean => !item.requiresLocks || isLocksConfigured();
