import { HomeserverUnreachableError, type ResolvedHomeserver } from '@/libs/indexer';

// A user's homeserver read straight from the PKARR relays, with the time its packet was signed: what tells the current
// homeserver from one a stale packet names. A relay answers `GET /<key>` with the signed packet, 404 when it holds
// none: 64 bytes of Ed25519 signature, the 8-byte big-endian timestamp in microseconds, then the DNS packet, signed as
// the BEP 44 mutable item `3:seqi<timestamp>e1:v<length>:<packet>`. The homeserver is the target of the packet's first
// `_pubky` SVCB or HTTPS record, as the SDK reads it.

const Z32_ALPHABET = 'ybndrfg8ejkmcpqxot1uwisza345h769';
const Z32_KEY = /^[ybndrfg8ejkmcpqxot1uwisza345h769]{52}$/;
const SIGNATURE_BYTES = 64;
const HEADER_BYTES = SIGNATURE_BYTES + 8;
/** A packet is at most 1000 bytes of DNS. */
const MAX_PAYLOAD_BYTES = HEADER_BYTES + 1000;
const SVCB = 64;
const HTTPS = 65;
/** Below the indexer's 10 s lookup deadline, so one slow relay leaves time for the others' answers to count. */
const RELAY_TIMEOUT_MS = 8_000;
/** The public key of RFC 8032's first Ed25519 test vector: a valid key to probe the algorithm with. */
const PROBE_KEY = Uint8Array.from([
  0xd7, 0x5a, 0x98, 0x01, 0x82, 0xb1, 0x0a, 0xb7, 0xd5, 0x4b, 0xfe, 0xd3, 0xc9, 0x64, 0x07, 0x3a, 0x0e, 0xe1, 0x72,
  0xf3, 0xda, 0xa6, 0x23, 0x25, 0xaf, 0x02, 0x1a, 0x68, 0xf7, 0x07, 0x51, 0x1a,
]);

let verifies: Promise<boolean> | null = null;

/**
 * Whether this browser's WebCrypto verifies Ed25519 (Chrome 137, Safari 17, Firefox 129 on, in a secure context),
 * asked once. Without it no packet can be checked, so no lookup ever succeeds.
 */
export function canVerifyPackets(): Promise<boolean> {
  verifies ??= (async () => {
    try {
      await crypto.subtle.importKey('raw', PROBE_KEY, { name: 'Ed25519' }, false, ['verify']);
      return true;
    } catch {
      return false;
    }
  })();
  return verifies;
}

/** The 32 bytes of a z-base-32 public key, `null` for a string that is none. */
function keyBytes(key: string): Uint8Array<ArrayBuffer> | null {
  if (!Z32_KEY.test(key)) return null;
  const out = new Uint8Array(32);
  let bits = 0;
  let value = 0;
  let at = 0;
  for (const char of key) {
    value = (value << 5) | Z32_ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8 && at < out.length) {
      out[at] = (value >> (bits - 8)) & 0xff;
      at += 1;
      bits -= 8;
    }
    value &= (1 << bits) - 1;
  }
  return out;
}

/** A name at `offset`, following compression pointers, and the offset after it where it sits. */
function readName(bytes: Uint8Array, offset: number): { labels: string[]; next: number } {
  const labels: string[] = [];
  let at = offset;
  let next: number | null = null;
  for (let jumps = 0; jumps < 64; jumps += 1) {
    if (at >= bytes.length) throw new RangeError('name past the packet');
    const length = bytes[at];
    if (length === 0) return { labels, next: next ?? at + 1 };
    if ((length & 0xc0) === 0xc0) {
      if (at + 1 >= bytes.length) throw new RangeError('pointer past the packet');
      next ??= at + 2;
      at = ((length & 0x3f) << 8) | bytes[at + 1];
      continue;
    }
    if (at + 1 + length > bytes.length) throw new RangeError('label past the packet');
    labels.push(new TextDecoder().decode(bytes.subarray(at + 1, at + 1 + length)));
    at += 1 + length;
  }
  throw new RangeError('name loops');
}

/** The target of the first `_pubky` SVCB or HTTPS record of `user`'s DNS packet when it is a key, else `null`. */
export function homeserverIn(packet: Uint8Array, user: string): string | null {
  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  const count = (at: number) => view.getUint16(at);
  let at = 12;
  for (let question = 0; question < count(4); question += 1) at = readName(packet, at).next + 4;
  const records = count(6) + count(8) + count(10);
  for (let record = 0; record < records; record += 1) {
    const { labels, next } = readName(packet, at);
    const type = count(next);
    const data = next + 10;
    at = data + count(next + 8);
    const named = labels.length === 2 && labels[0].toLowerCase() === '_pubky' && labels[1].toLowerCase() === user;
    if (!named || (type !== SVCB && type !== HTTPS)) continue;
    const target = readName(packet, data + 2)
      .labels.join('.')
      .toLowerCase();
    return Z32_KEY.test(target) ? target : null;
  }
  return null;
}

/** What one relay holds for the user: the packet's homeserver and time, `null` for a 404. Throws for anything else. */
async function askRelay(relay: string, user: string, key: Uint8Array<ArrayBuffer>) {
  const response = await fetch(`${relay.replace(/\/+$/, '')}/${user}`, {
    cache: 'no-cache',
    signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`relay answered ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length < HEADER_BYTES + 12 || bytes.length > MAX_PAYLOAD_BYTES) throw new Error('no signed packet');
  const signedAt = new DataView(bytes.buffer, bytes.byteOffset + SIGNATURE_BYTES, 8).getBigUint64(0);
  const packet = bytes.subarray(HEADER_BYTES);
  const signable = new Uint8Array([...new TextEncoder().encode(`3:seqi${signedAt}e1:v${packet.length}:`), ...packet]);
  const publicKey = await crypto.subtle.importKey('raw', key, { name: 'Ed25519' }, false, ['verify']);
  if (!(await crypto.subtle.verify('Ed25519', publicKey, bytes.subarray(0, SIGNATURE_BYTES), signable))) {
    throw new Error('signature does not verify');
  }
  let homeserver: string | null;
  try {
    homeserver = homeserverIn(packet, user);
  } catch {
    // Signed by the user and still no DNS: they publish no homeserver anyone can read.
    homeserver = null;
  }
  return { homeserver, signedAt: Number(signedAt) };
}

/**
 * The homeserver of the newest packet the relays hold for `user`, `null` when every relay answered and none names one
 * (a miss, as for a key that is none). Throws `HomeserverUnreachableError` when no relay answered with a packet and
 * some failed: a miss there is not proven.
 */
export async function resolveSignedHomeserver(
  user: string,
  relays: readonly string[],
): Promise<ResolvedHomeserver | null> {
  const key = keyBytes(user);
  if (key === null) return null;
  // Not a relay failing: asking them would only fail again.
  if (!(await canVerifyPackets())) {
    throw new HomeserverUnreachableError(user, { cause: new Error('this browser cannot verify Ed25519 signatures') });
  }
  const answers = await Promise.allSettled(relays.map((relay) => askRelay(relay, user, key)));
  let newest: { homeserver: string | null; signedAt: number } | null = null;
  let failed: unknown = null;
  for (const answer of answers) {
    if (answer.status === 'rejected') failed ??= answer.reason;
    else if (answer.value !== null && (newest === null || answer.value.signedAt > newest.signedAt)) {
      newest = answer.value;
    }
  }
  if (newest !== null)
    return newest.homeserver === null ? null : { homeserver: newest.homeserver, signedAt: newest.signedAt };
  if (failed !== null || relays.length === 0) throw new HomeserverUnreachableError(user, { cause: failed });
  return null;
}
