// A content hash is the base64 of 32 bytes; its first 16 bytes still tell two contents apart.
const FULL_HASH = /^[A-Za-z0-9+/]{43}=$/;
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** The hash cut to its first 16 bytes, re-encoded; any value that is not a 32-byte base64 hash stays as it is. */
export function shortHash(hash: string): string {
  if (!FULL_HASH.test(hash)) return hash;
  // 16 bytes are 21 whole characters and the top 2 bits of the 22nd, as their own base64 spells them.
  return `${hash.slice(0, 21)}${BASE64[BASE64.indexOf(hash[21]) & 0b110000]}==`;
}
