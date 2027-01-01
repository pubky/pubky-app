import { base64UrlDecode, base64UrlEncode, ENVELOPE_NONCE_LENGTH } from './envelope';
import {
  deleteRelayChannelBestEffort,
  isAllowedPasskeyRelayUrl,
  readBoundedResponseBody,
  stripTrailingSlashes,
} from './relay';

/**
 * Encrypted refusal report reader (RFC 9180 HPKE Base mode:
 * DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, AES-256-GCM).
 *
 * Security note: encrypting refusal reports to `epk` protects refusal reasons from the HTTP
 * relay and passive observers, and AAD binds each report to its envelope nonce and `rpId`.
 * However, because `epk` is public in the WebAuthn envelope, any party that saw the envelope
 * can still forge a valid encrypted refusal report. Callers MUST treat the returned reason
 * strictly as an untrusted UX hint (e.g. choosing toast wording) and NEVER as an
 * authentication or authorisation signal.
 */
const REPORT_DOMAIN = 'pubky-ring-webauthn-report-v1';
const REPORT_VERSION = 2;
const REPORT_READ_TIMEOUT_MS = 2_000;
const MAX_REPORT_BODY_BYTES = 1_024;
const ENVELOPE_MAGIC = 'PKYWA1';
const ENVELOPE_HEADER_LENGTH = 30;
const X25519_KEY_LENGTH = 32;
const GCM_TAG_LENGTH = 16;

// RFC 8410 PKCS#8 DER prefix for a raw 32-byte X25519 private key.
const X25519_PKCS8_PREFIX = new Uint8Array([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20,
]);

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

const HPKE_V1 = encoder.encode('HPKE-v1');
const KEM_SUITE_ID = new Uint8Array([...encoder.encode('KEM'), 0x00, 0x20]);
const HPKE_SUITE_ID = new Uint8Array([...encoder.encode('HPKE'), 0x00, 0x20, 0x00, 0x01, 0x00, 0x02]);
const REPORT_HPKE_INFO = encoder.encode(`${REPORT_DOMAIN}/hpke`);
const REPORT_AAD_PREFIX = encoder.encode(`${REPORT_DOMAIN}/aad`);

const PASSKEY_REFUSAL_REASONS = [
  'malformed',
  'expired',
  'lifetime',
  'replayed',
  'unsupported_link',
  'insecure_relay',
  'client_id_mismatch',
  'origin_mismatch',
  'browser_not_allowed',
  'unknown_pubky',
  'expected_signer_mismatch',
  'invalid_link',
  'secret_unavailable',
  'approval_failed',
  'no_pubkys',
  'not_pubky_request',
  'request_not_found',
  'ios_too_old',
] as const;

export type PasskeyRefusalReason = (typeof PASSKEY_REFUSAL_REASONS)[number];

const REASON_SET = new Set<string>(PASSKEY_REFUSAL_REASONS);

const concat = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

const i2osp2 = (value: number): Uint8Array<ArrayBuffer> => new Uint8Array([(value >> 8) & 0xff, value & 0xff]);

const hmacSha256 = async (key: Uint8Array, data: Uint8Array): Promise<Uint8Array<ArrayBuffer>> => {
  const effectiveKey = key.length === 0 ? new Uint8Array(32) : concat(key);
  const cryptoKey = await crypto.subtle.importKey('raw', effectiveKey, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, concat(data)));
};

const labeledExtract = (suiteId: Uint8Array, salt: Uint8Array, label: string, ikm: Uint8Array) =>
  hmacSha256(salt, concat(HPKE_V1, suiteId, encoder.encode(label), ikm));

const labeledExpand = async (
  suiteId: Uint8Array,
  prk: Uint8Array,
  label: string,
  info: Uint8Array,
  length: number,
): Promise<Uint8Array<ArrayBuffer>> => {
  const labeledInfo = concat(i2osp2(length), HPKE_V1, suiteId, encoder.encode(label), info);
  let out: Uint8Array<ArrayBuffer> = new Uint8Array(0);
  let prev: Uint8Array<ArrayBuffer> = new Uint8Array(0);
  let counter = 1;
  while (out.length < length) {
    prev = await hmacSha256(prk, concat(prev, labeledInfo, new Uint8Array([counter])));
    out = concat(out, prev);
    counter += 1;
  }
  return new Uint8Array(out.slice(0, length));
};

/** Exported for HPKE interop tests. */
export const reportChannel = async (nonce: Uint8Array): Promise<string> => {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', concat(encoder.encode(`${REPORT_DOMAIN}/channel`), nonce)),
  );
  return base64UrlEncode(digest);
};

/** Exported for HPKE interop tests. */
export const reportAad = (nonce: Uint8Array, rpId: string): Uint8Array<ArrayBuffer> =>
  concat(REPORT_AAD_PREFIX, new Uint8Array([0]), nonce, new Uint8Array([0]), encoder.encode(rpId));

/** Exported for HPKE interop tests. */
export const extractEnvelopeNonce = (envelope: Uint8Array): Uint8Array | null => {
  if (envelope.length < ENVELOPE_HEADER_LENGTH) return null;
  for (let i = 0; i < ENVELOPE_MAGIC.length; i += 1) {
    if (envelope[i] !== ENVELOPE_MAGIC.charCodeAt(i)) return null;
  }
  return envelope.slice(12, 12 + ENVELOPE_NONCE_LENGTH);
};

/** Exported for HPKE interop tests. */
export const extractEpkFromAuthorizationUrl = (authorizationUrl: string): Uint8Array | null => {
  try {
    const queryIdx = authorizationUrl.indexOf('?');
    if (queryIdx === -1) return null;
    const epk = new URLSearchParams(authorizationUrl.slice(queryIdx + 1)).get('epk');
    if (!epk) return null;
    const decoded = base64UrlDecode(epk);
    return decoded.length === X25519_KEY_LENGTH ? decoded : null;
  } catch {
    return null;
  }
};

/**
 * Decrypts and validates a v2 HPKE refusal report bound to `(nonce, rpId)`.
 * Fails closed (returns null) on plaintext, tampered ciphertext/AAD, wrong nonce/rpId,
 * unknown reason codes, or browsers without WebCrypto X25519 support.
 * Exported for HPKE interop tests.
 */
export async function openRefusalReport({
  body,
  nonce,
  rpId,
  epk,
  recipientSecret,
}: {
  body: Uint8Array;
  nonce: Uint8Array;
  rpId: string;
  epk: Uint8Array;
  recipientSecret: Uint8Array;
}): Promise<PasskeyRefusalReason | null> {
  if (
    body.length <= 1 + X25519_KEY_LENGTH + GCM_TAG_LENGTH ||
    body.length > MAX_REPORT_BODY_BYTES ||
    body[0] !== REPORT_VERSION ||
    nonce.length !== ENVELOPE_NONCE_LENGTH ||
    epk.length !== X25519_KEY_LENGTH ||
    recipientSecret.length !== X25519_KEY_LENGTH
  ) {
    return null;
  }
  try {
    const enc = body.slice(1, 1 + X25519_KEY_LENGTH);
    const ciphertext = body.slice(1 + X25519_KEY_LENGTH);

    const privateKey = await crypto.subtle.importKey(
      'pkcs8',
      concat(X25519_PKCS8_PREFIX, recipientSecret),
      { name: 'X25519' },
      false,
      ['deriveBits'],
    );
    const encPublicKey = await crypto.subtle.importKey('raw', concat(enc), { name: 'X25519' }, false, []);
    const dh = new Uint8Array(
      await crypto.subtle.deriveBits({ name: 'X25519', public: encPublicKey }, privateKey, 256),
    );
    if (dh.length !== X25519_KEY_LENGTH || dh.every((b) => b === 0)) return null;

    const kemContext = concat(enc, epk);
    const eaePrk = await labeledExtract(KEM_SUITE_ID, new Uint8Array(0), 'eae_prk', dh);
    const sharedSecret = await labeledExpand(KEM_SUITE_ID, eaePrk, 'shared_secret', kemContext, 32);

    const pskIdHash = await labeledExtract(HPKE_SUITE_ID, new Uint8Array(0), 'psk_id_hash', new Uint8Array(0));
    const infoHash = await labeledExtract(HPKE_SUITE_ID, new Uint8Array(0), 'info_hash', REPORT_HPKE_INFO);
    const ksContext = concat(new Uint8Array([0x00]), pskIdHash, infoHash);
    const secret = await labeledExtract(HPKE_SUITE_ID, sharedSecret, 'secret', new Uint8Array(0));
    const aesKeyBytes = await labeledExpand(HPKE_SUITE_ID, secret, 'key', ksContext, 32);
    const baseNonce = await labeledExpand(HPKE_SUITE_ID, secret, 'base_nonce', ksContext, 12);

    const aesKey = await crypto.subtle.importKey('raw', aesKeyBytes, 'AES-GCM', false, ['decrypt']);
    const plaintextBytes = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: baseNonce, additionalData: reportAad(nonce, rpId) },
      aesKey,
      concat(ciphertext),
    );
    const parsed = JSON.parse(decoder.decode(new Uint8Array(plaintextBytes))) as {
      v?: unknown;
      reason?: unknown;
      nonce?: unknown;
    };
    if (
      parsed.v !== REPORT_VERSION ||
      typeof parsed.reason !== 'string' ||
      !REASON_SET.has(parsed.reason) ||
      parsed.nonce !== base64UrlEncode(nonce)
    ) {
      return null;
    }
    return parsed.reason as PasskeyRefusalReason;
  } catch {
    return null;
  }
}

/**
 * Fetches and decrypts a best-effort refusal report from the request's relay.
 * Returns null on any failure; callers MUST treat the result strictly as a UX hint.
 */
export async function readRefusalReport({
  envelope,
  relay,
  rpId,
  authorizationUrl,
  recipientSecret,
  timeoutMs = REPORT_READ_TIMEOUT_MS,
  signal,
  fetchImpl = fetch,
}: {
  envelope: Uint8Array;
  relay: string;
  rpId: string;
  authorizationUrl: string;
  recipientSecret?: Uint8Array;
  timeoutMs?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<PasskeyRefusalReason | null> {
  if (signal?.aborted || timeoutMs <= 0) return null;
  if (!recipientSecret || recipientSecret.length !== X25519_KEY_LENGTH || !isAllowedPasskeyRelayUrl(relay)) {
    return null;
  }
  const nonce = extractEnvelopeNonce(envelope);
  const epk = extractEpkFromAuthorizationUrl(authorizationUrl);
  if (!nonce || !epk) return null;

  const channel = await reportChannel(nonce);
  const url = `${stripTrailingSlashes(relay)}/${channel}`;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { method: 'GET', redirect: 'error', signal: controller.signal });
    if (response.redirected || !response.ok) return null;
    const body = await readBoundedResponseBody(response, MAX_REPORT_BODY_BYTES);
    if (!body) return null;
    const reason = await openRefusalReport({ body, nonce, rpId, epk, recipientSecret });
    if (reason) {
      deleteRelayChannelBestEffort(url, timeoutMs, fetchImpl);
    }
    return reason;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}
