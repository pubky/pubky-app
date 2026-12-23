/**
 * Copied from `@pubky/pubchi-schemas` in pubky/pubky-ai-bot, last compared with its `cbca398`.
 * Do not redefine these contracts.
 *
 * Browser-safe adaptation: verification uses Web Crypto instead of `node:crypto`. The SPKI prefix is that of
 * the original package. Signing is in `../device-key.ts`.
 */

import { asCryptoBytes } from './canonical';
import { pubkyPublicBytes } from './pubky';

const SPKI_PREFIX = Uint8Array.from([0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00]);

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

export async function verifyEd25519(
  publicKey: Uint8Array,
  message: Uint8Array,
  signature: Uint8Array,
): Promise<boolean> {
  if (publicKey.length !== 32 || signature.length !== 64) return false;
  try {
    const key = await crypto.subtle.importKey(
      'spki',
      asCryptoBytes(concatBytes(SPKI_PREFIX, publicKey)),
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    return await crypto.subtle.verify({ name: 'Ed25519' }, key, asCryptoBytes(signature), asCryptoBytes(message));
  } catch {
    return false;
  }
}

// exported for tests: the service verifies, the App only signs
export async function verifyPubkySignature(
  asker: string,
  message: Uint8Array,
  signature: Uint8Array,
): Promise<boolean> {
  try {
    return await verifyEd25519(pubkyPublicBytes(asker), message, signature);
  } catch {
    return false;
  }
}
