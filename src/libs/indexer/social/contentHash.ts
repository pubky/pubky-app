import { createMediaHasher } from 'pubky-social-specs';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Crockford base32 of the bytes of a binary string, unpadded, as the specs spell an id. */
function crockford(binary: string): string {
  let out = '';
  let held = 0;
  let bits = 0;
  for (let i = 0; i < binary.length; i += 1) {
    held = (held << 8) | binary.charCodeAt(i);
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += CROCKFORD[(held >> bits) & 31];
    }
    held &= (1 << bits) - 1;
  }
  return bits > 0 ? out + CROCKFORD[(held << (5 - bits)) & 31] : out;
}

/**
 * Whether `bytes` are the file an event wrote. Its hash is the base64 BLAKE3 digest of the file, whole from the event
 * stream or its first 16 bytes from a saved index. The specs hash with BLAKE3 for media ids, which are those first 16
 * bytes in Crockford base32, so both sides compare as that id: 128 bits of the digest.
 */
export function matchesContentHash(bytes: Uint8Array, hash: string): boolean {
  let digest: string;
  try {
    digest = atob(hash);
  } catch {
    return false;
  }
  if (digest.length !== 16 && digest.length !== 32) return false;
  const hasher = createMediaHasher();
  hasher.update(bytes);
  return hasher.id() === crockford(digest.slice(0, 16));
}
