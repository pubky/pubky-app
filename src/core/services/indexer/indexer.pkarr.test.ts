import { HomeserverUnreachableError, RateLimitedError } from '@synonymdev/pubky-indexer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { relayStates, resetRelayPaces, resolveSignedHomeserver } from './indexer.pkarr';

const Z32_ALPHABET = 'ybndrfg8ejkmcpqxot1uwisza345h769';

function z32(bytes: Uint8Array): string {
  let out = '';
  let bits = 0;
  let value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += Z32_ALPHABET[(value >> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  return bits > 0 ? out + Z32_ALPHABET[(value << (5 - bits)) & 31] : out;
}

const name = (labels: readonly string[]) =>
  labels.flatMap((label) => [label.length, ...new TextEncoder().encode(label)]).concat(0);

/** A DNS answer packet of the records, each `[labels, type, rdata]`. */
function dnsPacket(records: ReadonlyArray<[string[], number, number[]]>): Uint8Array<ArrayBuffer> {
  const out = [0, 0, 0x84, 0, 0, 0, 0, records.length, 0, 0, 0, 0];
  for (const [labels, type, rdata] of records) {
    out.push(...name(labels), type >> 8, type & 0xff, 0, 1, 0, 0, 0x0e, 0x10, rdata.length >> 8, rdata.length & 0xff);
    out.push(...rdata);
  }
  return new Uint8Array(out);
}

const httpsTo = (target: string): number[] => [0, 0, ...name([target])];

async function user() {
  const keys = (await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])) as CryptoKeyPair;
  const key = z32(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey)));
  /** The relay's answer for a packet signed at `signedAt`, its signature broken with `forged`. */
  const signed = async (packet: Uint8Array<ArrayBuffer>, signedAt: number, forged = false) => {
    const prefix = new TextEncoder().encode(`3:seqi${signedAt}e1:v${packet.length}:`);
    const signature = new Uint8Array(
      await crypto.subtle.sign('Ed25519', keys.privateKey, new Uint8Array([...prefix, ...packet])),
    );
    if (forged) signature[0] ^= 1;
    const time = new Uint8Array(8);
    new DataView(time.buffer).setBigUint64(0, BigInt(signedAt));
    return new Uint8Array([...signature, ...time, ...packet]);
  };
  const naming = (homeserver: string, signedAt: number) =>
    signed(dnsPacket([[['_pubky', key], 65, httpsTo(homeserver)]]), signedAt);
  return { key, signed, naming };
}

const HS1 = z32(new Uint8Array(32).fill(1));
const HS2 = z32(new Uint8Array(32).fill(2));

/** Each relay answers with its bytes, a status, or throws. */
function relays(answers: Record<string, Uint8Array<ArrayBuffer> | number | Error>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const answer = answers[new URL(String(input)).origin];
    if (answer instanceof Error) throw answer;
    if (typeof answer === 'number') return new Response(null, { status: answer });
    return new Response(answer, { status: 200 });
  });
}

const A = 'https://a.relay';
const B = 'https://b.relay';

describe('resolveSignedHomeserver', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetRelayPaces();
  });

  it('answers the homeserver of the newest packet the relays hold, with its signing time', async () => {
    const bob = await user();
    relays({ [A]: await bob.naming(HS1, 1_000), [B]: await bob.naming(HS2, 2_000) });

    await expect(resolveSignedHomeserver(bob.key, [A, B])).resolves.toEqual({ homeserver: HS2, signedAt: 2_000 });
  });

  it('misses when every relay answers 404, and leaves the miss unproven when one did not answer', async () => {
    const bob = await user();
    relays({ [A]: 404, [B]: 404 });
    await expect(resolveSignedHomeserver(bob.key, [A, B])).resolves.toBeNull();

    vi.restoreAllMocks();
    relays({ [A]: 404, [B]: new TypeError('network') });
    await expect(resolveSignedHomeserver(bob.key, [A, B])).rejects.toBeInstanceOf(RateLimitedError);
  });

  it('skips a relay that refused until its gap passes, taking the packets of the others meanwhile as partial', async () => {
    const bob = await user();
    let at = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => at);
    relays({ [A]: 429, [B]: await bob.naming(HS1, 7) });
    // A packet signed later may sit on the relay that refused: the answer says it is partial.
    await expect(resolveSignedHomeserver(bob.key, [A, B])).resolves.toEqual({
      homeserver: HS1,
      signedAt: 7,
      partial: true,
    });
    expect(relayStates([A, B], at)).toEqual([
      { relay: A, refusing: true, nextAt: at + 1000 },
      { relay: B, refusing: false, nextAt: null },
    ]);

    const asked = relays({ [A]: await bob.naming(HS2, 9), [B]: await bob.naming(HS1, 7) });
    asked.mockClear();
    // The paced relay may hold a packet signed later too: the answer of the others is partial, kept for minutes.
    await expect(resolveSignedHomeserver(bob.key, [A, B])).resolves.toEqual({
      homeserver: HS1,
      signedAt: 7,
      partial: true,
    });
    expect(asked.mock.calls.map(([input]) => new URL(String(input)).origin)).toEqual([B]);

    at += 1000;
    await expect(resolveSignedHomeserver(bob.key, [A, B])).resolves.toEqual({ homeserver: HS2, signedAt: 9 });
  });

  it('says when to ask again for a miss a skipped relay leaves unproven, and doubles the gap per refusal', async () => {
    const bob = await user();
    let at = 5_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => at);
    relays({ [A]: new TypeError('network'), [B]: 404 });
    await expect(resolveSignedHomeserver(bob.key, [A, B])).rejects.toMatchObject({ retryAfterMs: 1000 });
    await expect(resolveSignedHomeserver(bob.key, [A, B])).rejects.toMatchObject({ retryAfterMs: 1000 });

    at += 1000;
    await expect(resolveSignedHomeserver(bob.key, [A, B])).rejects.toMatchObject({ retryAfterMs: 2000 });

    at += 60_000;
    vi.restoreAllMocks();
    vi.spyOn(Date, 'now').mockImplementation(() => at);
    relays({ [A]: 404, [B]: 404 });
    await expect(resolveSignedHomeserver(bob.key, [A, B])).resolves.toBeNull();
    expect(relayStates([A], at)).toEqual([{ relay: A, refusing: false, nextAt: null }]);
  });

  it('honors a retry-after the relay states', async () => {
    const bob = await user();
    const at = 9_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(at);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, { status: 429, headers: { 'retry-after': '5' } }),
    );

    await expect(resolveSignedHomeserver(bob.key, [A])).rejects.toMatchObject({ retryAfterMs: 5000 });
  });

  it('takes the answer of one relay while the other fails, as partial', async () => {
    const bob = await user();
    relays({ [A]: 500, [B]: await bob.naming(HS1, 7) });

    await expect(resolveSignedHomeserver(bob.key, [A, B])).resolves.toEqual({
      homeserver: HS1,
      signedAt: 7,
      partial: true,
    });
  });

  it('fails on a packet whose signature does not verify', async () => {
    const bob = await user();
    const packet = dnsPacket([[['_pubky', bob.key], 65, httpsTo(HS1)]]);
    relays({ [A]: await bob.signed(packet, 9, true) });

    await expect(resolveSignedHomeserver(bob.key, [A])).rejects.toBeInstanceOf(HomeserverUnreachableError);
    // The relay answered: a bad packet is no refusal, and it stays asked.
    expect(relayStates([A])).toEqual([{ relay: A, refusing: false, nextAt: null }]);
  });

  it('misses for a signed packet that names no homeserver, and for a key that is none, asking nothing', async () => {
    const bob = await user();
    const fetched = relays({ [A]: await bob.signed(dnsPacket([[['_other', bob.key], 65, httpsTo(HS1)]]), 3) });

    await expect(resolveSignedHomeserver(bob.key, [A])).resolves.toBeNull();
    await expect(resolveSignedHomeserver('not-a-key', [A])).resolves.toBeNull();
    expect(fetched.mock.calls).toHaveLength(1);
  });

  it('reads the first _pubky SVCB or HTTPS record, past other records, through a compressed name', async () => {
    const bob = await user();
    const text = dnsPacket([[['_pubky', bob.key], 16, [1, 120]]]);
    // A second answer whose owner name points back at the first one's, at offset 12.
    const rdata = httpsTo(HS1);
    const second = [0xc0, 12, 0, 65, 0, 1, 0, 0, 0x0e, 0x10, 0, rdata.length, ...rdata];
    const packet = new Uint8Array([...text.slice(0, 7), 2, ...text.slice(8), ...second]);
    relays({ [A]: await bob.signed(packet, 4) });

    await expect(resolveSignedHomeserver(bob.key, [A])).resolves.toEqual({ homeserver: HS1, signedAt: 4 });
  });

  it('reads an SVCB record as the SDK does', async () => {
    const bob = await user();
    relays({ [A]: await bob.signed(dnsPacket([[['_pubky', bob.key], 64, httpsTo(HS2)]]), 5) });

    await expect(resolveSignedHomeserver(bob.key, [A])).resolves.toEqual({ homeserver: HS2, signedAt: 5 });
  });

  it('asks no relay in a browser whose WebCrypto lacks Ed25519, which it probes once', async () => {
    const bob = await user();
    vi.resetModules();
    const probe = vi
      .spyOn(crypto.subtle, 'importKey')
      .mockRejectedValue(new DOMException('Ed25519 is not supported', 'NotSupportedError'));
    const asked = relays({ [A]: await bob.naming(HS1, 1) });
    const fresh = await import('./indexer.pkarr');

    await expect(fresh.resolveSignedHomeserver(bob.key, [A])).rejects.toMatchObject({ homeserver: bob.key });
    await expect(fresh.resolveSignedHomeserver(bob.key, [A])).rejects.toMatchObject({ homeserver: bob.key });
    await expect(fresh.canVerifyPackets()).resolves.toBe(false);
    expect(probe).toHaveBeenCalledOnce();
    expect(asked).not.toHaveBeenCalled();
  });
});
