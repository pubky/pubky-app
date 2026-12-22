/**
 * Copied from `@pubky/pubchi-schemas` in pubky/pubky-ai-bot, last compared with its `cbca398`.
 * Do not redefine these contracts.
 */

import { PublicKey } from '@synonymdev/pubky';

/** z-base32 pubky id (52 chars). No `pubky` prefix. */
export const PUBKY_ID_RE = /^[ybndrfg8ejkmcpqxot1uwisza345h769]{52}$/;

export function isPubkyId(value: string): boolean {
  if (!PUBKY_ID_RE.test(value)) return false;
  try {
    const pk = PublicKey.from(value);
    return pk.z32() === value && pk.toUint8Array().length === 32;
  } catch {
    return false;
  }
}

export function pubkyPublicBytes(id: string): Uint8Array {
  return PublicKey.from(id).toUint8Array();
}
