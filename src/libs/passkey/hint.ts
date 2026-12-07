import {
  arePasskeyDebugFlagsEnabled,
  PASSKEY_HINT_LAUNCHED_STORAGE_KEY,
  PASSKEY_HINT_LAUNCHED_TTL_MS,
  PASSKEY_HINT_QUERY_PARAM,
  PASSKEY_HINT_QUERY_VALUE,
  PASSKEY_HINT_READ_TIMEOUT_MS,
  PASSKEY_HINT_RETRY_DELAY_MS,
} from '@/config/passkey';
import { base64UrlDecode, base64UrlEncode } from './envelope';
import {
  isPasskeySignInSupported,
  readPasskeyClientCapabilities,
  readPasskeyState,
  writePasskeyState,
} from './passkey';

/**
 * Encrypted passkey-ready hint (`pkh=1`) reader (pubky-ring docs/passkey-ready-hint.md).
 *
 * Security note: this hint is strictly a UX ordering signal deciding whether the sign-in screen
 * shows the passkey button or the direct deep-link button first. It MUST NEVER relax consent,
 * grant scope checks, user verification, RP/origin validation, or the refusal-report path.
 * Never log or report the secret, channel, hint URL, or boolean value.
 */
const HINT_DOMAIN = 'pubky-ring-passkey-hint-v1';
const HINT_VERSION = 1;
const HINT_SECRET_LENGTH = 32;
export const PASSKEY_HINT_BODY_LENGTH = 31;
const MAX_HINT_RESPONSE_BYTES = 1_024;
const MAX_HINT_READ_ATTEMPTS = 8;
const MAX_LAUNCHED_HINT_ENTRIES = 20;

const encoder = new TextEncoder();
const HINT_CHANNEL_PREFIX = encoder.encode(`${HINT_DOMAIN}/channel`);
const HINT_KEY_INFO = encoder.encode(`${HINT_DOMAIN}/key`);
const HINT_AAD = encoder.encode(`${HINT_DOMAIN}/aad`);

const SIGNIN_LINK_RE = /^pubkyauth:\/\/(?:(?:signin_grant|signin)(?:\/[^\s?#]*)?|\/)\?[^\s#]+$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const BASE64URL_32_BYTES_RE = /^[A-Za-z0-9_-]{43}$/;
const LOCALHOST_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

const stripTrailingSlashes = (value: string): string => value.replace(/\/+$/, '');

const toArrayBufferView = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return copy;
};

const isAllowedHintRelayUrl = (relay: string): boolean => {
  if (!relay || CONTROL_CHAR_RE.test(relay) || /\s/.test(relay)) return false;
  try {
    const parsed = new URL(relay);
    if (parsed.username !== '' || parsed.password !== '' || parsed.search !== '' || parsed.hash !== '') {
      return false;
    }
    if (parsed.protocol === 'https:') return true;
    return (
      arePasskeyDebugFlagsEnabled() &&
      parsed.protocol === 'http:' &&
      LOCALHOST_HOSTNAMES.has(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
};

/**
 * Parses a canonical `pubkyauth://` sign-in URL's query strictly: rejects control characters,
 * whitespace, fragments, invalid percent-encoding, empty segments, and duplicate keys
 * (case-insensitively), matching Pubky Ring's parser.
 */
const parseSignInQueryStrict = (url: string): Map<string, string> | null => {
  if (!url || CONTROL_CHAR_RE.test(url) || !SIGNIN_LINK_RE.test(url)) return null;
  const queryStart = url.indexOf('?');
  if (queryStart === -1) return null;
  const query = url.slice(queryStart + 1);
  const params = new Map<string, string>();
  for (const segment of query.split('&')) {
    if (!segment) return null;
    const eq = segment.indexOf('=');
    const rawKey = eq === -1 ? segment : segment.slice(0, eq);
    const rawValue = eq === -1 ? '' : segment.slice(eq + 1);
    if (!rawKey) return null;
    let key: string;
    let value: string;
    try {
      key = decodeURIComponent(rawKey).toLowerCase();
      value = decodeURIComponent(rawValue);
    } catch {
      return null;
    }
    if (params.has(key)) return null;
    params.set(key, value);
  }
  return params;
};

/**
 * Appends `pkh=1` verbatim to a canonical `pubkyauth://` sign-in deep link without re-encoding
 * existing parameters. Leaves non-sign-in, malformed, or already-flagged URLs untouched.
 */
export function appendPasskeyHintFlag(url: string): string {
  const params = parseSignInQueryStrict(url);
  if (!params || params.has(PASSKEY_HINT_QUERY_PARAM)) return url;
  return `${url}&${PASSKEY_HINT_QUERY_PARAM}=${PASSKEY_HINT_QUERY_VALUE}`;
}

const readLaunchedHintMap = (now: number): Record<string, number> => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PASSKEY_HINT_LAUNCHED_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const live: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > now) {
        live[key] = value;
      }
    }
    return live;
  } catch {
    return {};
  }
};

const writeLaunchedHintMap = (entries: Record<string, number>): void => {
  if (typeof window === 'undefined') return;
  try {
    const pairs = Object.entries(entries)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_LAUNCHED_HINT_ENTRIES);
    if (pairs.length === 0) {
      window.localStorage.removeItem(PASSKEY_HINT_LAUNCHED_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PASSKEY_HINT_LAUNCHED_STORAGE_KEY, JSON.stringify(Object.fromEntries(pairs)));
    }
  } catch {
    // Storage can be unavailable in private modes; in-memory tracking still covers the live tab.
  }
};

/**
 * Synchronously records that a same-device Ring sign-in deep link carrying `pkh=1` was launched
 * for `flowId`, so a reloaded tab or cross-tab orphan adoption still probes the ready hint when
 * Ring approves. Stores only the random non-secret `flowId` and expiry timestamp. Never throws.
 */
export function recordPasskeyHintLaunched(flowId: string, now = Date.now()): void {
  if (!flowId) return;
  const entries = readLaunchedHintMap(now);
  entries[flowId] = now + PASSKEY_HINT_LAUNCHED_TTL_MS;
  writeLaunchedHintMap(entries);
}

/**
 * Checks whether `pkh=1` was previously launched for `flowId` within the retention window, removing
 * that entry (and any expired entries) from `localStorage`. Never throws.
 */
export function consumePasskeyHintLaunched(flowId: string, now = Date.now()): boolean {
  if (!flowId) return false;
  const entries = readLaunchedHintMap(now);
  const found = Object.hasOwn(entries, flowId);
  if (found) {
    delete entries[flowId];
  }
  writeLaunchedHintMap(entries);
  return found;
}

/**
 * Extracts the 32-byte relay secret from a sign-in authorization URL, confirming both that
 * `expectedRelay` is an allowed relay URL and that the URL's `relay` parameter names that exact
 * validated relay (ignoring trailing slashes).
 */
export function extractPasskeyHintSecret(authorizationUrl: string, expectedRelay: string): Uint8Array | null {
  if (!isAllowedHintRelayUrl(expectedRelay)) return null;
  const params = parseSignInQueryStrict(authorizationUrl);
  if (!params) return null;
  const urlRelay = params.get('relay');
  if (!urlRelay || stripTrailingSlashes(urlRelay) !== stripTrailingSlashes(expectedRelay)) return null;
  const rawSecret = params.get('secret');
  if (!rawSecret || !BASE64URL_32_BYTES_RE.test(rawSecret)) return null;
  try {
    const decoded = base64UrlDecode(rawSecret);
    if (decoded.length !== HINT_SECRET_LENGTH || base64UrlEncode(decoded) !== rawSecret) return null;
    return decoded;
  } catch {
    return null;
  }
}

/**
 * Derives the relay channel ID for the passkey-ready hint:
 * `base64url(SHA-256("pubky-ring-passkey-hint-v1/channel" || secret))`.
 */
export async function passkeyReadyHintChannel(secret: Uint8Array): Promise<string> {
  const input = new Uint8Array(HINT_CHANNEL_PREFIX.length + secret.length);
  input.set(HINT_CHANNEL_PREFIX, 0);
  input.set(secret, HINT_CHANNEL_PREFIX.length);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', input));
  return base64UrlEncode(digest);
}

/**
 * Decrypts and validates the fixed 31-byte passkey-ready hint body:
 * `0x01 || nonce(12) || AES-256-GCM(key, nonce, [0x01, ready], aad)`.
 * Fails closed (`null`) on wrong length, wrong version, tampered ciphertext/tag/AAD, or invalid payload.
 */
export async function openPasskeyReadyHint(secret: Uint8Array, body: Uint8Array): Promise<boolean | null> {
  if (secret.length !== HINT_SECRET_LENGTH || body.length !== PASSKEY_HINT_BODY_LENGTH || body[0] !== HINT_VERSION) {
    return null;
  }
  try {
    const iv = body.slice(1, 13);
    const ciphertextWithTag = body.slice(13);
    const ikm = await crypto.subtle.importKey('raw', toArrayBufferView(secret), 'HKDF', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: new Uint8Array(0),
        info: HINT_KEY_INFO,
      },
      ikm,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt'],
    );
    const plaintext = new Uint8Array(
      await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv,
          additionalData: HINT_AAD,
        },
        key,
        ciphertextWithTag,
      ),
    );
    if (plaintext.length !== 2 || plaintext[0] !== HINT_VERSION || (plaintext[1] !== 0x00 && plaintext[1] !== 0x01)) {
      return null;
    }
    return plaintext[1] === 0x01;
  } catch {
    return null;
  }
}

const waitForRetry = (delayMs: number, signal: AbortSignal): Promise<boolean> =>
  new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(!signal.aborted);
    }, delayMs);
    signal.addEventListener('abort', onAbort, { once: true });
  });

const deleteHintBestEffort = (url: string, timeoutMs: number, fetchImpl: typeof fetch): void => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  void Promise.resolve()
    .then(() => fetchImpl(url, { method: 'DELETE', redirect: 'error', signal: controller.signal }))
    .catch(() => undefined)
    .finally(() => clearTimeout(timer));
};

/**
 * Performs a bounded, best-effort GET of the hint channel (`redirect: 'error'`), retrying briefly
 * on HTTP 404 within the single overall timeout budget in case Ring's POST lands shortly after the
 * main auth response, decrypts the 31-byte body, and sends a best-effort DELETE when a valid hint
 * was decrypted. Never throws and never logs sensitive material.
 */
export async function readPasskeyReadyHint({
  secret,
  relay,
  timeoutMs = PASSKEY_HINT_READ_TIMEOUT_MS,
  retryDelayMs = PASSKEY_HINT_RETRY_DELAY_MS,
  signal,
  fetchImpl = fetch,
}: {
  secret: Uint8Array;
  relay: string;
  timeoutMs?: number;
  retryDelayMs?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<boolean | null> {
  if (signal?.aborted || timeoutMs <= 0) return null;
  if (secret.length !== HINT_SECRET_LENGTH || !isAllowedHintRelayUrl(relay)) return null;

  const channel = await passkeyReadyHintChannel(secret);
  const url = `${stripTrailingSlashes(relay)}/${channel}`;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const deadline = Date.now() + timeoutMs;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    for (let attempt = 0; attempt < MAX_HINT_READ_ATTEMPTS; attempt += 1) {
      if (controller.signal.aborted) return null;
      const response = await fetchImpl(url, {
        method: 'GET',
        redirect: 'error',
        signal: controller.signal,
      });
      if (response.redirected) return null;
      if (response.status === 404) {
        if (attempt + 1 >= MAX_HINT_READ_ATTEMPTS) return null;
        const remaining = deadline - Date.now();
        if (remaining <= 0) return null;
        const delay = Math.max(0, Math.min(retryDelayMs, remaining));
        // Stop instead of waiting right up to the deadline with no budget left for another GET.
        if (delay >= remaining) return null;
        const canContinue = await waitForRetry(delay, controller.signal);
        if (!canContinue) return null;
        continue;
      }
      if (!response.ok) return null;
      const contentLengthHeader = response.headers.get('content-length');
      if (contentLengthHeader !== null) {
        const contentLength = Number(contentLengthHeader);
        if (Number.isFinite(contentLength) && contentLength > MAX_HINT_RESPONSE_BYTES) return null;
      }
      const body = new Uint8Array(await response.arrayBuffer());
      const ready = await openPasskeyReadyHint(secret, body);
      if (ready !== null) {
        deleteHintBestEffort(url, timeoutMs, fetchImpl);
      }
      return ready;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Detached post-sign-in orchestrator: when this device supports passkeys and local readiness is
 * still `unset`, reads the encrypted hint using the session's validated relay and secret.
 * `true` transitions `unset` -> `ready`; `false`, missing, invalid, or failed results leave state
 * unchanged. Never throws or blocks sign-in.
 */
export async function probePasskeyReadyHint({
  authorizationUrl,
  relay,
  timeoutMs = PASSKEY_HINT_READ_TIMEOUT_MS,
  retryDelayMs = PASSKEY_HINT_RETRY_DELAY_MS,
  fetchImpl = fetch,
}: {
  authorizationUrl: string;
  relay: string;
  timeoutMs?: number;
  retryDelayMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<boolean | null> {
  try {
    if (readPasskeyState() !== 'unset' || !isPasskeySignInSupported()) return null;
    const capabilities = await readPasskeyClientCapabilities();
    if (readPasskeyState() !== 'unset' || !isPasskeySignInSupported(capabilities)) return null;
    const secret = extractPasskeyHintSecret(authorizationUrl, relay);
    if (!secret) return null;
    try {
      const ready = await readPasskeyReadyHint({ secret, relay, timeoutMs, retryDelayMs, fetchImpl });
      if (ready === true && readPasskeyState() === 'unset') {
        writePasskeyState('ready');
      }
      return ready;
    } finally {
      secret.fill(0);
    }
  } catch {
    return null;
  }
}
