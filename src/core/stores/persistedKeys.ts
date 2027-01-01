export const AUTH_PERSIST_KEY = 'auth-store-v3';
export const AUTH_STORE_VERSION = 3;
export const PREVIOUS_AUTH_PERSIST_KEY = 'auth-store-v2';
export const PREVIOUS_AUTH_MIGRATION_KEY = 'auth-store-v2-migrated';
export const LEGACY_AUTH_PERSIST_KEY = 'auth-store';
// Deliberately survives the logout sweep: an old tab must never revive legacy auth.
export const AUTH_MIGRATION_KEY = 'auth-store-v3-migrated';
export const ONBOARDING_PERSIST_KEY = 'onboarding-storage';
export const NOTIFICATION_PERSIST_KEY = 'notification-store';
export const SEARCH_PERSIST_KEY = 'search-store';
export const HOME_PERSIST_KEY = 'home-store';
export const HOT_PERSIST_KEY = 'hot-store';
export const SETTINGS_PERSIST_KEY = 'settings-storage';
export const MIGRATION_STORE_KEY = 'migration-store';
export const LOCKS_AUTH_PERSIST_KEY = 'locks-auth-store';
// Device appearance, like the `pubky-theme` next-themes key: deliberately survives logout.
export const APPEARANCE_PERSIST_KEY = 'pubky-appearance';
// Device post-translation target language: deliberately survives logout alongside appearance/locale.
export const TRANSLATION_PERSIST_KEY = 'pubky-translation';

// List of all persisted store keys (Local storage keys)
// EX: MIGRATION_STORE_KEY won't be included in this list because it's not a persisted store key.
export const PERSISTED_STORE_KEYS = [
  AUTH_PERSIST_KEY,
  ONBOARDING_PERSIST_KEY,
  NOTIFICATION_PERSIST_KEY,
  SEARCH_PERSIST_KEY,
  HOME_PERSIST_KEY,
  HOT_PERSIST_KEY,
  SETTINGS_PERSIST_KEY,
  LOCKS_AUTH_PERSIST_KEY,
] as const;
