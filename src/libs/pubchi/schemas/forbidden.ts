/**
 * Vendored from @pubky/pubchi-schemas (pubky-ai-bot-pubchi).
 * Same rules as the service at `cbca398` (packages/pubchi-schemas/src/forbidden.ts).
 * A difference here lets the App save text the service then drops.
 */

import { validateMnemonic, wordlists } from 'bip39';
import { err, type ErrorCode, ok, type ParseResult } from './codes';

const CATEGORIES: Array<{ code: ErrorCode; keys: readonly string[] }> = [
  {
    code: 'FORBIDDEN_SECRET',
    keys: [
      'mnemonic',
      'recovery_phrase',
      'recovery_file',
      'secret_key',
      'private_key',
      'root_key',
      'bot_key',
      'session',
      'session_cookie',
      'session_secret',
      'auth_token',
      'authtoken',
      'signup_token',
      'api_key',
      'password',
      'oauth_token',
      'credential',
      'credentials',
      'secret',
      'bearer',
      'key_material',
    ],
  },
  {
    code: 'FORBIDDEN_PRIVATE',
    keys: [
      'direct_message',
      'direct_messages',
      'dm',
      'unlisted_post',
      'private_post',
      'private_file',
      'private_files',
      'clipboard',
      'clipboard_content',
    ],
  },
  {
    code: 'FORBIDDEN_FINANCIAL',
    keys: [
      'payment_receipt',
      'invoice',
      'preimage',
      'wallet_address',
      'balance',
      'balances',
      'financial_note',
      'financial_notes',
    ],
  },
  {
    code: 'FORBIDDEN_SENSITIVE',
    keys: ['health', 'legal', 'employment', 'exact_location', 'intimate', 'medical', 'intimate_note'],
  },
  {
    code: 'FORBIDDEN_SURVEILLANCE',
    keys: [
      'browsing_history',
      'keystrokes',
      'raw_analytics',
      'device_id',
      'device_identifier',
      'ip_address',
      'contact_book',
      'contacts',
    ],
  },
  {
    code: 'FORBIDDEN_INTERNAL',
    keys: [
      'system_prompt',
      'deployment_topology',
      'database_url',
      'internal_log',
      'internal_logs',
      'raw_provider_prompt',
      'provider_prompt',
    ],
  },
  {
    code: 'FORBIDDEN_ARBITRARY',
    keys: ['remember', 'remember_this', 'extra', 'custom_fields', 'freeform'],
  },
];

const KEY_TO_CODE = new Map<string, ErrorCode>();
for (const cat of CATEGORIES) {
  for (const key of cat.keys) KEY_TO_CODE.set(key, cat.code);
}

function normalizeKey(key: string): string {
  return key
    .replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`)
    .replace(/_+/g, '_')
    .toLowerCase();
}

export const MAX_JSON_DEPTH = 64;

export function scanForbidden(value: unknown): ParseResult<void> {
  const code = walk(value, 0);
  return code ? err(code) : ok(undefined);
}

const SECRET_VALUE_PATTERNS = [
  /^(?:bearer|authtoken|signup[_-]?token)\s+\S+$/i,
  /^(?:sk|pk|api)[_-][A-Za-z0-9_-]{16,}$/,
] as const;

let recoveryLanguages: Array<{ list: string[]; words: Set<string> }> | undefined;

/** Built on first use, because most pages load this module and never scan a text. */
function getRecoveryLanguages() {
  // `EN` and `JA` are second names for lists that are here already.
  recoveryLanguages ??= [...new Set(Object.values(wordlists))]
    .filter((list): list is string[] => Array.isArray(list) && list.length === 2048)
    .map((list) => ({ list, words: new Set(list) }));
  return recoveryLanguages;
}

const BIP39_LENGTHS = [12, 15, 18, 21, 24];

function normalizeSecretScan(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .trim();
}

/**
 * Same rule as the service: a text made only of recovery words, or a valid recovery phrase anywhere inside it.
 * Counting words is not enough. It refused ordinary twelve-word sentences and missed phrases inside longer text.
 */
export function containsRecoveryPhrase(normalized: string): boolean {
  const tokens = normalized
    .toLowerCase()
    .split(/[\s,;:|/]+/)
    .filter(Boolean);
  if (tokens.length < 12) return false;
  return getRecoveryLanguages().some(({ list, words }) => {
    if (BIP39_LENGTHS.includes(tokens.length) && tokens.every((token) => words.has(token))) return true;
    return BIP39_LENGTHS.some((length) =>
      tokens.some((_, start) => {
        const candidate = tokens.slice(start, start + length);
        return (
          candidate.length === length &&
          candidate.every((token) => words.has(token)) &&
          validateMnemonic(candidate.join(' '), list)
        );
      }),
    );
  });
}

export function scanForbiddenPublicState(value: unknown): ParseResult<void> {
  const forbidden = scanForbidden(value);
  if (!forbidden.ok) return forbidden;
  return hasSecretLookingValue(value, 0) ? err('FORBIDDEN_SECRET') : ok(undefined);
}

export function validatePublicRootReferences(value: unknown): ParseResult<void> {
  return containsPrivatePubkyUri(value, 0) ? err('URI_FORBIDDEN') : ok(undefined);
}

function containsPrivatePubkyUri(value: unknown, depth: number): boolean {
  if (depth > MAX_JSON_DEPTH) return true;
  if (typeof value === 'string') return /pubky:\/\/[^/]+\/priv\//.test(value);
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((item) => containsPrivatePubkyUri(item, depth + 1));
  return Object.values(value as Record<string, unknown>).some((child) => containsPrivatePubkyUri(child, depth + 1));
}

function hasSecretLookingValue(value: unknown, depth: number): boolean {
  if (depth > MAX_JSON_DEPTH) return true;
  if (typeof value === 'string') {
    const normalized = normalizeSecretScan(value);
    return SECRET_VALUE_PATTERNS.some((pattern) => pattern.test(normalized)) || containsRecoveryPhrase(normalized);
  }
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((item) => hasSecretLookingValue(item, depth + 1));
  return Object.values(value as Record<string, unknown>).some((child) => hasSecretLookingValue(child, depth + 1));
}

function walk(value: unknown, depth: number): ErrorCode | undefined {
  if (depth > MAX_JSON_DEPTH) return 'SCHEMA_INVALID';
  if (value === null || typeof value !== 'object') return undefined;
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = walk(item, depth + 1);
      if (hit) return hit;
    }
    return undefined;
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const mapped = KEY_TO_CODE.get(normalizeKey(key));
    if (mapped) return mapped;
    const nested = walk(child, depth + 1);
    if (nested) return nested;
  }
  return undefined;
}
