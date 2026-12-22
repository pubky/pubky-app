import { HomeserverUnreachableError, RateLimitedError, type ResolvedHomeserver } from '@synonymdev/pubky-indexer';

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

/** The first gap between a refused relay's requests, doubled by each refusal of one sent after the last, up to the max. */
const PACE_FIRST_MS = 1000;
const PACE_MAX_MS = 8 * 1000;
/** A relay's token bucket refills within a minute: past it without a refusal, the pace ends. */
const PACE_CALM_MS = 60 * 1000;

let verifies: Promise<boolean> | null = null;

/** A relay that refused: asked again no sooner than `next`, then once per `spacing`. */
interface Pace {
  next: number;
  spacing: number;
  refusedAt: number;
}

const paces = new Map<string, Pace>();

/** What a relay told this tab lately: `refusing` while it is paced after refusing or not answering. */
export interface RelayState {
  relay: string;
  refusing: boolean;
  /** When it is asked again (ms), while refusing. */
  nextAt: number | null;
}

function paceOf(relay: string, now: number): Pace | null {
  const pace = paces.get(relay);
  if (pace === undefined) return null;
  if (now - pace.refusedAt >= PACE_CALM_MS) {
    paces.delete(relay);
    return null;
  }
  return pace;
}

/**
 * The relays this tab paces now, each with when it is asked next. A relay leaves once it went a minute without
 * refusing.
 */
export function relayStates(relays: readonly string[], now = Date.now()): RelayState[] {
  return relays.map((relay) => {
    const pace = paceOf(relay, now);
    return { relay, refusing: pace !== null, nextAt: pace === null ? null : Math.max(pace.next, now) };
  });
}

/**
 * The relay refused, or no answer came, which is how a browser shows a 429 sent without CORS headers: it is asked again
 * after `retryAfterMs` when it said, else after its gap, then one request per gap. A refusal of a request sent before
 * the last one counts once with it.
 */
function refused(relay: string, sentAt: number, now: number, retryAfterMs: number | undefined) {
  const known = paceOf(relay, now);
  if (known !== null && sentAt <= known.refusedAt) return;
  const spacing = known === null ? PACE_FIRST_MS : Math.min(known.spacing * 2, PACE_MAX_MS);
  paces.set(relay, { spacing, refusedAt: now, next: now + Math.max(retryAfterMs ?? 0, spacing) });
}

/** Whether the relay may be asked now; asking it while paced moves its next turn a gap on. */
function take(relay: string, now: number): boolean {
  const pace = paceOf(relay, now);
  if (pace === null) return true;
  if (pace.next > now) return false;
  pace.next = now + pace.spacing;
  return true;
}

/** Forgets every relay's pace, for tests. */
export function resetRelayPaces(): void {
  paces.clear();
}

/** A relay that answered with a status other than a packet or a 404. */
class RelayStatusError extends Error {
  constructor(
    readonly status: number,
    readonly retryAfterMs: number | undefined,
  ) {
    super(`relay answered ${status}`);
  }
}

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
  if (!response.ok) {
    const seconds = Number(response.headers.get('retry-after') ?? Number.NaN);
    throw new RelayStatusError(response.status, Number.isFinite(seconds) ? seconds * 1000 : undefined);
  }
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

/** Whether a relay's failure says nothing of the user, only that the relay did not take the request. */
const isRefusal = (error: unknown): boolean =>
  error instanceof RelayStatusError
    ? error.status === 429 || error.status >= 500
    : error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError');

/**
 * The homeserver of the newest packet the relays hold for `user`, `null` when every relay answered and none names one
 * (a miss, as for a key that is none). Every relay is asked, so a packet only one of them holds yet still wins, except a
 * relay paced after refusing: skipping it keeps its limit, and the packets of the others are taken meanwhile. The
 * answer is `partial` when a relay asked failed or did not answer, or was skipped while paced, as a newer packet there
 * could replace it: the index keeps it for minutes, not hours, which still spaces its lookups many syncs apart. Without
 * a packet, a relay that refused, did not answer or was skipped leaves the miss unproven: `RateLimitedError` with the
 * wait until the first of them is asked again. `HomeserverUnreachableError` when relays failed otherwise.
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
  const sentAt = Date.now();
  const asked = relays.filter((relay) => take(relay, sentAt));
  const answers = await Promise.allSettled(asked.map((relay) => askRelay(relay, user, key)));
  let newest: { homeserver: string | null; signedAt: number } | null = null;
  let failed: unknown = null;
  let refusal: unknown = null;
  for (const [i, answer] of answers.entries()) {
    if (answer.status === 'fulfilled') {
      if (answer.value !== null && (newest === null || answer.value.signedAt > newest.signedAt)) newest = answer.value;
    } else if (!isRefusal(answer.reason)) {
      failed ??= answer.reason;
    } else {
      refusal ??= answer.reason;
      const retryAfterMs = answer.reason instanceof RelayStatusError ? answer.reason.retryAfterMs : undefined;
      refused(asked[i], sentAt, Date.now(), retryAfterMs);
    }
  }
  if (newest !== null) {
    if (newest.homeserver === null) return null;
    const partial = asked.length < relays.length || answers.some(({ status }) => status === 'rejected');
    return { homeserver: newest.homeserver, signedAt: newest.signedAt, ...(partial ? { partial } : {}) };
  }
  const now = Date.now();
  const waiting = relayStates(relays, now).flatMap(({ refusing, nextAt }) =>
    refusing && nextAt !== null ? [nextAt] : [],
  );
  if (refusal !== null || asked.length < relays.length) {
    const retryAfterMs = waiting.length === 0 ? undefined : Math.max(0, Math.min(...waiting) - now);
    throw new RateLimitedError(user, retryAfterMs, {
      cause: refusal ?? new Error('every relay that may hold it is paced'),
    });
  }
  if (failed !== null || relays.length === 0) throw new HomeserverUnreachableError(user, { cause: failed });
  return null;
}
