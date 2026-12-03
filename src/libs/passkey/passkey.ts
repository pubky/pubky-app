import {
  arePasskeyDebugFlagsEnabled,
  getPasskeyRpId,
  isPasskeyClientIdUsable,
  PASSKEY_CEREMONY_TIMEOUT_MS,
  PASSKEY_DISABLE_QUERY,
  PASSKEY_ENVELOPE_LIFETIME_S,
  PASSKEY_IMMEDIATE_QUERY,
  PASSKEY_LEGACY_DISABLE_STORAGE_KEY,
  PASSKEY_ROUTE_QUERY,
  PASSKEY_STATE_STORAGE_KEY,
} from '@/config/passkey';
import { isAndroidDevice, isIosDevice } from '@/libs/pwa/platform';
import { base64UrlEncode, encodeEnvelope, ENVELOPE_NONCE_LENGTH, randomBytes } from './envelope';
import { postMailbox, sealMailbox } from './mailbox';

/**
 * How the envelope reaches Ring:
 * - `challenge`: Android. Credential Manager passes the full request JSON, including the challenge.
 * - `mailbox`: iOS 18+. The envelope waits on the relay under a key derived from the PRF input.
 * - `allowCredentials`: iOS 17 experiment. The envelope is sent as a credential ID. Undocumented.
 */
export type PasskeyRoute = 'challenge' | 'mailbox' | 'allowCredentials';

export interface PasskeyAssertion {
  /** z-base-32 pubky Ring returned as the WebAuthn userHandle. */
  pubky: string;
  credentialId: string;
}

export class PasskeyCeremonyError extends Error {
  constructor(
    readonly reason: 'unsupported' | 'cancelled' | 'mailbox' | 'no-user-handle' | 'timeout' | 'failed',
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'PasskeyCeremonyError';
  }
}

const readFlag = (name: string): string | null => {
  try {
    return new URLSearchParams(window.location.search).get(name);
  } catch {
    return null;
  }
};

const isFlagOff = (name: string): boolean => {
  const value = readFlag(name);
  return value === '0' || value === 'false';
};

/**
 * The `PublicKeyCredential.getClientCapabilities()` keys this flow reads. A missing key means the
 * browser did not say, which is treated as "maybe": only an explicit `false` turns something off.
 */
export type PasskeyClientCapabilities = Partial<
  Record<
    'immediateGet' | 'passkeyPlatformAuthenticator' | 'userVerifyingPlatformAuthenticator' | 'extension:prf',
    boolean
  >
>;

type PublicKeyCredentialWithCapabilities = typeof PublicKeyCredential & {
  getClientCapabilities?: () => Promise<Record<string, boolean | undefined>>;
};

/** Resolves to `{}` where `getClientCapabilities` is missing or throws. */
export async function readPasskeyClientCapabilities(): Promise<PasskeyClientCapabilities> {
  if (typeof window === 'undefined' || typeof window.PublicKeyCredential === 'undefined') return {};
  const credential = window.PublicKeyCredential as PublicKeyCredentialWithCapabilities;
  if (typeof credential.getClientCapabilities !== 'function') return {};
  try {
    return (await credential.getClientCapabilities()) ?? {};
  } catch {
    return {};
  }
}

export function defaultPasskeyRoute(): PasskeyRoute {
  if (!isIosDevice()) return 'challenge';
  if (arePasskeyDebugFlagsEnabled() && readFlag(PASSKEY_ROUTE_QUERY) === 'allowCredentials') {
    return 'allowCredentials';
  }
  return 'mailbox';
}

/**
 * Whether the current mobile browser can invoke Pubky Ring as an OS passkey provider:
 * - Android: Credential Manager works across Chrome, Brave, Firefox, Opera, and Samsung Internet
 *   (decoupled from `isAndroidIntentDevice`, which excludes Firefox for `intent://` deep links).
 * - iOS / iPadOS: WebAuthn invokes ASAuthorizationController (Safari and iOS WebKit browsers).
 *
 * Desktop browsers return false so they keep the QR code sign-in flow.
 */
export function isPasskeyCapableBrowser(): boolean {
  return isIosDevice() || isAndroidDevice();
}

/**
 * Per-device passkey readiness state persisted under `PASSKEY_STATE_STORAGE_KEY`:
 * - `'unset'` (key absent): show the direct Ring deep link (identical to pre-passkey UX) and
 *   attach `pkh=1` on capable devices so Ring can report readiness after sign-in.
 * - `'ready'`: Ring confirmed it is enabled as a passkey provider; try passkey first. Kept across
 *   sheet cancels, misses, and dismissed toasts; cleared back to `'unset'` only when the user taps
 *   the fallback toast's open-Ring action (so the deep link carries `pkh=1` and re-confirms state)
 *   or on a genuine Ring capability refusal (`browser_not_allowed` / `ios_too_old`).
 * - `'disabled'`: explicit developer/user override; disables both passkey sign-in and `pkh=1`.
 */
export type PasskeyReadinessState = 'unset' | 'ready' | 'disabled';

/**
 * Reads the per-browser passkey readiness state without throwing. Migrates the legacy
 * `pubky-ring-passkey-disabled=true` override into `pubky-ring-passkey-state=disabled`.
 */
export function readPasskeyState(): PasskeyReadinessState {
  if (typeof window === 'undefined') return 'unset';
  try {
    if (window.localStorage.getItem(PASSKEY_LEGACY_DISABLE_STORAGE_KEY) === 'true') {
      try {
        window.localStorage.setItem(PASSKEY_STATE_STORAGE_KEY, 'disabled');
        window.localStorage.removeItem(PASSKEY_LEGACY_DISABLE_STORAGE_KEY);
      } catch {
        // Storage may be read-only; still honour the legacy override.
      }
      return 'disabled';
    }
    const value = window.localStorage.getItem(PASSKEY_STATE_STORAGE_KEY);
    if (value === 'ready' || value === 'disabled') return value;
    return 'unset';
  } catch {
    return 'unset';
  }
}

/** Writes the per-browser passkey readiness state without throwing and cleans up the legacy key. */
export function writePasskeyState(state: PasskeyReadinessState): void {
  if (typeof window === 'undefined') return;
  try {
    if (state === 'unset') {
      window.localStorage.removeItem(PASSKEY_STATE_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PASSKEY_STATE_STORAGE_KEY, state);
    }
    window.localStorage.removeItem(PASSKEY_LEGACY_DISABLE_STORAGE_KEY);
  } catch {
    // Storage can be unavailable in private modes; leave state unchanged.
  }
}

/**
 * Resets a previously `ready` state back to `unset` when the user chooses the deep-link fallback
 * action (or on a genuine Ring capability refusal) so the deep link includes `pkh=1` and Ring
 * re-confirms readiness. Never writes `disabled` and never overwrites an explicit `disabled` override.
 */
export function resetPasskeyReadyState(): void {
  if (readPasskeyState() === 'ready') {
    writePasskeyState('unset');
  }
}

/**
 * Mobile browsers with WebAuthn in a secure context, on a host whose client ID Ring accepts,
 * unless turned off with `?ringPasskey=0` or the `disabled` localStorage override. Client
 * capabilities, where the browser reports them, can only rule the passkey out:
 * - no platform passkey support at all (both platform authenticator capabilities `false`);
 * - on the iOS mailbox route, no PRF extension, which that route needs to reach Ring.
 */
export function isPasskeySignInSupported(capabilities: PasskeyClientCapabilities = {}): boolean {
  if (typeof window === 'undefined' || !window.isSecureContext) return false;
  if (!isPasskeyClientIdUsable()) return false;
  if (typeof window.PublicKeyCredential === 'undefined' || !navigator.credentials?.get) return false;
  if (isFlagOff(PASSKEY_DISABLE_QUERY)) return false;
  if (readPasskeyState() === 'disabled') return false;
  if (
    capabilities.passkeyPlatformAuthenticator === false &&
    capabilities.userVerifyingPlatformAuthenticator === false
  ) {
    return false;
  }
  if (!isPasskeyCapableBrowser()) return false;
  if (defaultPasskeyRoute() === 'mailbox' && capabilities['extension:prf'] === false) return false;
  return true;
}

/** True when this browser supports passkeys and Ring is confirmed ready on this device. */
export function shouldUsePasskeySignIn(capabilities: PasskeyClientCapabilities = {}): boolean {
  return isPasskeySignInSupported(capabilities) && readPasskeyState() === 'ready';
}

/**
 * True when this browser supports passkeys and readiness is still `unset`, so the same-device
 * Ring sign-in deep link should carry `pkh=1` to ask Ring whether it is passkey-ready.
 */
export function shouldRequestPasskeyHint(capabilities: PasskeyClientCapabilities = {}): boolean {
  return isPasskeySignInSupported(capabilities) && readPasskeyState() === 'unset';
}

/**
 * Immediate UI mode (`uiMode: 'immediate'`, Chrome 149+) rejects at once when no passkey is
 * available on the device, instead of opening an empty sheet. It is used only where:
 * - the browser reports `immediateGet: true`; browsers that do not know `uiMode` ignore it and
 *   open the normal modal sheet, and the origin-trial `mediation: 'immediate'` spelling is not
 *   used because an unknown `mediation` value throws a TypeError;
 * - the request goes in the challenge (Android): immediate mode refuses a non-empty allow list,
 *   and iOS lists Ring only for registered rpIds, so the working iOS routes keep the normal sheet;
 * - `?ringImmediate=0` is not set.
 */
export function shouldUsePasskeyImmediateMode(
  capabilities: PasskeyClientCapabilities,
  route: PasskeyRoute = defaultPasskeyRoute(),
): boolean {
  if (capabilities.immediateGet !== true) return false;
  if (route !== 'challenge' || isIosDevice()) return false;
  if (arePasskeyDebugFlagsEnabled() && isFlagOff(PASSKEY_IMMEDIATE_QUERY)) return false;
  return true;
}

export interface PasskeyRequest {
  options: CredentialRequestOptions & { uiMode?: 'immediate' };
  envelope: Uint8Array<ArrayBuffer>;
  mailbox?: { channel: string; body: Uint8Array<ArrayBuffer> };
}

export async function buildPasskeyRequest({
  authorizationUrl,
  rpId = getPasskeyRpId(),
  route = defaultPasskeyRoute(),
  nowSeconds = Math.floor(Date.now() / 1000),
  immediate = false,
  signal,
}: {
  authorizationUrl: string;
  rpId?: string;
  route?: PasskeyRoute;
  nowSeconds?: number;
  /** Only honoured on the challenge route; see `shouldUsePasskeyImmediateMode`. */
  immediate?: boolean;
  signal?: AbortSignal;
}): Promise<PasskeyRequest> {
  const envelope = encodeEnvelope({
    exp: nowSeconds + PASSKEY_ENVELOPE_LIFETIME_S,
    nonce: randomBytes(ENVELOPE_NONCE_LENGTH),
    url: authorizationUrl,
  }) as Uint8Array<ArrayBuffer>;
  const prfInput = route === 'mailbox' ? randomBytes(32) : undefined;
  const mailbox = prfInput ? await sealMailbox({ prfInput, envelope, rpId }) : undefined;
  const publicKey: PublicKeyCredentialRequestOptions & { hints?: string[] } = {
    challenge: envelope,
    rpId,
    allowCredentials: route === 'allowCredentials' ? [{ type: 'public-key', id: envelope }] : [],
    userVerification: 'preferred',
    timeout: PASSKEY_CEREMONY_TIMEOUT_MS,
    // Keep the request on this phone: a cross-device (hybrid QR) passkey cannot be Ring here.
    hints: ['client-device'],
    ...(prfInput ? { extensions: { prf: { eval: { first: prfInput } } } as AuthenticationExtensionsClientInputs } : {}),
  };
  return {
    options: {
      publicKey,
      ...(immediate && route === 'challenge' ? { uiMode: 'immediate' as const } : {}),
      ...(signal ? { signal } : {}),
    },
    envelope,
    mailbox,
  };
}

/**
 * Builds the request and, on the mailbox route, leaves the sealed envelope on the relay.
 * `capabilities` come from `readPasskeyClientCapabilities` and decide support and immediate mode.
 */
export async function preparePasskeyRequest({
  authorizationUrl,
  relay,
  route = defaultPasskeyRoute(),
  capabilities = {},
  signal,
}: {
  authorizationUrl: string;
  relay: string;
  route?: PasskeyRoute;
  capabilities?: PasskeyClientCapabilities;
  signal?: AbortSignal;
}): Promise<PasskeyRequest> {
  if (!isPasskeySignInSupported(capabilities)) {
    throw new PasskeyCeremonyError('unsupported', 'Passkey sign-in is not supported');
  }
  const immediate = shouldUsePasskeyImmediateMode(capabilities, route);
  const request = await buildPasskeyRequest({ authorizationUrl, route, immediate, signal });
  if (request.mailbox) {
    try {
      await postMailbox({ relay, ...request.mailbox, signal });
    } catch (error) {
      throw new PasskeyCeremonyError('mailbox', 'Could not reach the relay', error);
    }
  }
  return request;
}

const getErrorName = (error: unknown): string => {
  if (typeof error === 'object' && error !== null && 'name' in error && typeof error.name === 'string') {
    return error.name;
  }
  return '';
};

const getErrorMessage = (error: unknown): string => {
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return 'Passkey request failed';
};

/**
 * Runs the WebAuthn ceremony that hands the Pubky grant request to Ring. Ring posts the signed
 * approval to the relay before it returns, so the caller's `awaitApproval` delivers the session.
 * The assertion itself is not a credential: callers only use its userHandle to check that the
 * approving pubky is the one the user picked in the OS sheet.
 *
 * `navigator.credentials.get` is called before this function's first `await`, so a click handler
 * that already holds a prepared `PasskeyRequest` (such as an iOS second-tap retry) keeps its user
 * activation; callers that perform async setup beforehand may lose transient activation on Safari.
 */
export async function getPasskeyAssertion(request: PasskeyRequest): Promise<PasskeyAssertion> {
  let credential: Credential | null;
  try {
    credential = await navigator.credentials.get(request.options);
  } catch (error) {
    const name = getErrorName(error);
    throw new PasskeyCeremonyError(
      name === 'NotAllowedError' || name === 'AbortError' ? 'cancelled' : 'failed',
      getErrorMessage(error),
      error,
    );
  }
  const assertion = credential as PublicKeyCredential | null;
  const response = assertion?.response as AuthenticatorAssertionResponse | undefined;
  const userHandle = response?.userHandle;
  if (!assertion || !userHandle || userHandle.byteLength === 0) {
    throw new PasskeyCeremonyError('no-user-handle', 'The passkey did not identify a pubky');
  }
  return {
    pubky: new TextDecoder().decode(userHandle),
    credentialId: base64UrlEncode(new Uint8Array(assertion.rawId)),
  };
}
