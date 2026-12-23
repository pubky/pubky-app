import type { Capabilities } from '@synonymdev/pubky';
import { LOCKS_GUARDED_CONTENT_PATH } from '@/config/locks';
import { PUBCHI_HOMESERVER_DIRECTORY, PUBCHI_PRIVATE_DIRECTORY } from '@/libs/pubchi/capabilities';

export { getAuthClientId } from '@/libs/runtime-config/runtime-config';

/**
 * The 0.x public tree. Kept after the social v1 migration: deleting a migrated object still
 * reaches its 0.x copy, and the migrator lists the tree under this scope (`MIGRATION_CAPS`).
 */
export const APP_CAPABILITIES = '/pub/pubky.app/:rw' satisfies Capabilities;

/**
 * The social v1 trees and the app's own private namespace (settings, notification read cursor, Locks reader files),
 * requested beside `APP_CAPABILITIES` by every grant. Explicit, not inherited from the Locks
 * `/priv/social/:rw` entry: the migration grant is checked against `MIGRATION_CAPS` entry by entry.
 */
export const SOCIAL_V1_APP_CAPABILITIES = [
  '/pub/social/v1/:rw',
  '/priv/social/v1/:rw',
  '/priv/app.pubky/v1/:rw',
] as const satisfies readonly Capabilities[];

/** Pubchi upgrades add these namespaces to the existing App grant. */
export const PUBCHI_CAPABILITIES = [
  `${PUBCHI_HOMESERVER_DIRECTORY}:rw`,
  `${PUBCHI_PRIVATE_DIRECTORY}:rw`,
] as const satisfies readonly Capabilities[];

export const SOCIAL_V1_POSTS_DIRECTORY = '/pub/social/v1/posts/';
export const SOCIAL_V1_TAGS_DIRECTORY = '/pub/social/v1/tags/';

/** Social writes described by the Pubchi bot contract. */
export const PUBCHI_BOT_WRITE_CAPABILITIES = [
  `${SOCIAL_V1_POSTS_DIRECTORY}:w`,
  `${SOCIAL_V1_TAGS_DIRECTORY}:w`,
] as const satisfies readonly Capabilities[];

/**
 * Additional scopes requested when Locks is used and current permissions are insufficient.
 * `/priv/social/:rw` covers the Locks reader files of builds before #3206: read until they are copied, and
 * deleted with the rest of `/priv/social/` by account deletion and by #3207.
 */
export const LOCKS_CAPABILITIES = [
  '/priv/social/:rw',
  `${LOCKS_GUARDED_CONTENT_PATH}:r`,
] as const satisfies readonly Capabilities[];

/**
 * What the copy of the Locks reader files of builds before #3206 needs: read the old root, write the app's
 * namespace. Without it a listing the grant refuses would fail on every page load with a lock, so the copy does not start.
 */
export const LOCKS_READER_COPY_CAPABILITIES = [
  '/priv/social/:r',
  '/priv/app.pubky/v1/:rw',
] as const satisfies readonly Capabilities[];

/** Shared App/Shop storage. Encryption-key permissions are a separate feature. */
export const SHOP_CAPABILITIES = [
  APP_CAPABILITIES,
  '/pub/paykit/:rw',
  '/priv/pubky.app/:rw',
  '/pub/chat/v0/:rw',
  '/priv/chat/v0/:rw',
] as const satisfies readonly Capabilities[];

/**
 * The day Pubky App stops keeping a key it created in the browser before #3142. The backup prompts show it, and the
 * follow-up cleanup that ships on this day deletes any such key still stored. One month after the production release.
 */
export const BROWSER_KEY_DELETION_DATE = Date.parse('2027-01-11T00:00:00Z');
