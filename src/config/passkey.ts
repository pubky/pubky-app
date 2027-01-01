import { getAuthClientId } from '@/config/auth';
import { getDeployEnv } from '@/config/network';

/**
 * Passkey sign-in with Pubky Ring as the OS passkey provider. Design and decisions:
 * pubky-ring docs/passkey-provider/PLAN.md (section 14).
 */

/** How long Ring accepts the envelope. Ring refuses anything longer than 300 s. */
export const PASSKEY_ENVELOPE_LIFETIME_S = 120;

/** WebAuthn get() timeout. Covers the OS sheet, Ring's consent screen and the relay post. */
export const PASSKEY_CEREMONY_TIMEOUT_MS = 120_000;

/** Query parameter that forces the iOS 17 `allowCredentials` request route (non-production debug only). */
export const PASSKEY_ROUTE_QUERY = 'ringTransport';

/** Query parameter that turns passkey sign-in off and restores the deep link. */
export const PASSKEY_DISABLE_QUERY = 'ringPasskey';

/**
 * Per-browser localStorage key tracking Pubky Ring passkey readiness on this device:
 * - unset (key absent): show the Ring deep link directly and send `pkh=1` on capable devices so
 *   Ring can report passkey readiness after a same-device sign-in.
 * - `'ready'`: Ring confirmed it is enabled as a passkey provider; try passkey first. Stays
 *   `'ready'` across user cancels (`NotAllowedError`), passkey misses, and dismissed toasts so
 *   backing out of the OS sheet does not lose readiness. Resets back to unset only when the user
 *   explicitly taps the deep-link fallback action on the "Passkey not working?" toast (before
 *   building the deep link so `pkh=1` is appended and Ring re-confirms readiness on that trip), or
 *   when Ring reports a genuine capability refusal (`browser_not_allowed` / `ios_too_old`). Never
 *   auto-sets `'disabled'`.
 * - `'disabled'`: explicit developer/user override (also migrated from the legacy
 *   `pubky-ring-passkey-disabled` key); turns off both passkey sign-in and `pkh=1`.
 */
export const PASSKEY_STATE_STORAGE_KEY = 'pubky-ring-passkey-state';

/** Legacy localStorage key (`'true'`) replaced by `PASSKEY_STATE_STORAGE_KEY = 'disabled'`. */
export const PASSKEY_LEGACY_DISABLE_STORAGE_KEY = 'pubky-ring-passkey-disabled';

/** Capability flag appended to same-device Ring sign-in deep links while readiness is unset. */
export const PASSKEY_HINT_QUERY_PARAM = 'pkh';
export const PASSKEY_HINT_QUERY_VALUE = '1';

/**
 * Short-lived localStorage map of non-secret grant attempt UUIDs (`flowId -> expiresAtMs`) for
 * which a same-device Ring sign-in deep link carrying `pkh=1` was launched. Survives page reloads,
 * mobile OS tab eviction, and cross-tab orphan adoption from `PendingGrantStore` without ever
 * persisting relay secrets, channels, or URLs.
 */
export const PASSKEY_HINT_LAUNCHED_STORAGE_KEY = 'pubky-ring-passkey-hint-launched';

/**
 * Retention window for `PASSKEY_HINT_LAUNCHED_STORAGE_KEY` entries. Exceeds
 * `PENDING_GRANT_RESUME_WINDOW_MS` (3 minutes) so a resumed pending grant never loses its marker
 * before the grant itself expires.
 */
export const PASSKEY_HINT_LAUNCHED_TTL_MS = 5 * 60_000;

/** Bounded overall timeout for the detached post-sign-in passkey-ready hint GET (including 404 retries) and DELETE. */
export const PASSKEY_HINT_READ_TIMEOUT_MS = 2_000;

/** Delay between bounded GET retries when the hint returns 404 (Ring POST may land just after sign-in resolves). */
export const PASSKEY_HINT_RETRY_DELAY_MS = 250;

/** Query parameter that turns off immediate UI mode (`uiMode: 'immediate'`) for non-production device testing. */
export const PASSKEY_IMMEDIATE_QUERY = 'ringImmediate';

/**
 * Whether debug passkey query flags (`ringTransport`, `ringImmediate`) are honoured.
 * Disabled in production (`PUBKY_RUNTIME_ENV=production`) and fails closed if runtime config
 * cannot resolve; `ringPasskey=0` stays enabled everywhere because it only falls back to the deep link.
 */
export const arePasskeyDebugFlagsEnabled = (): boolean => {
  try {
    return getDeployEnv() !== 'production';
  } catch {
    return false;
  }
};

/** WebAuthn rpId for the passkey path: the page's own host. */
export const getPasskeyRpId = (): string => window.location.hostname;

/**
 * Ring refuses a `cid` that differs from the rpId (decision 4), so the passkey path is offered only
 * where the client ID is this host: pubky.app itself, or a deploy that sets the client ID to its host.
 */
export const isPasskeyClientIdUsable = (): boolean => getAuthClientId() === getPasskeyRpId();
