import { describe, expect, it, vi } from 'vitest';
import vectors from './__fixtures__/vectors.json';
import { base64UrlDecode, encodeEnvelope } from './envelope';
import {
  extractEnvelopeNonce,
  extractEpkFromAuthorizationUrl,
  openRefusalReport,
  readRefusalReport,
  reportAad,
  reportChannel,
} from './report';

const fromHex = (value: string) => new Uint8Array(Buffer.from(value, 'hex'));
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');

const nonce = fromHex(vectors.report.nonceHex);
const recipientSecret = fromHex(vectors.report.recipientSecretHex);
const epk = base64UrlDecode(vectors.report.epk);
const sealedBody = fromHex(vectors.report.bodyHex);
const rpId = vectors.report.rpId;

describe('passkey encrypted refusal report', () => {
  it('derives the shared report channel and AAD', async () => {
    expect(await reportChannel(nonce)).toBe(vectors.report.channel);
    expect(hex(reportAad(nonce, rpId))).toBe(vectors.report.aadHex);
  });

  it('decrypts the shared RFC 9180 HPKE refusal report vector', async () => {
    const reason = await openRefusalReport({
      body: sealedBody,
      nonce,
      rpId,
      epk,
      recipientSecret,
    });
    expect(reason).toBe(vectors.report.reason);
  });

  it('rejects tampered AAD, nonce, version, ciphertext, tag, or plaintext payloads', async () => {
    // Wrong rpId
    await expect(
      openRefusalReport({ body: sealedBody, nonce, rpId: 'evil.example', epk, recipientSecret }),
    ).resolves.toBeNull();

    // Wrong nonce
    const wrongNonce = new Uint8Array(nonce);
    wrongNonce[0] = (wrongNonce[0] + 1) % 256;
    await expect(
      openRefusalReport({ body: sealedBody, nonce: wrongNonce, rpId, epk, recipientSecret }),
    ).resolves.toBeNull();

    // Wrong recipient secret (mutate an unclamped byte, since X25519 clamps bits 0..2 of byte 0)
    const wrongSecret = new Uint8Array(recipientSecret);
    wrongSecret[1] = (wrongSecret[1] + 1) % 256;
    await expect(
      openRefusalReport({ body: sealedBody, nonce, rpId, epk, recipientSecret: wrongSecret }),
    ).resolves.toBeNull();

    // Wrong version byte
    const wrongVersion = new Uint8Array(sealedBody);
    wrongVersion[0] = 1;
    await expect(openRefusalReport({ body: wrongVersion, nonce, rpId, epk, recipientSecret })).resolves.toBeNull();

    // Tampered auth tag
    const tamperedTag = new Uint8Array(sealedBody);
    tamperedTag[tamperedTag.length - 1] = (tamperedTag[tamperedTag.length - 1] + 1) % 256;
    await expect(openRefusalReport({ body: tamperedTag, nonce, rpId, epk, recipientSecret })).resolves.toBeNull();

    // Legacy plaintext JSON report (must fail closed)
    const plaintextJson = new TextEncoder().encode(JSON.stringify({ v: 1, reason: 'client_id_mismatch' }));
    await expect(openRefusalReport({ body: plaintextJson, nonce, rpId, epk, recipientSecret })).resolves.toBeNull();
  });

  it('fetches, decrypts, and deletes the relay channel via readRefusalReport', async () => {
    const authorizationUrl = `pubkyauth://signin_grant?relay=${encodeURIComponent(vectors.report.relay)}&cid=${rpId}&epk=${vectors.report.epk}`;
    const envelope = encodeEnvelope({ exp: vectors.envelope.input.exp, nonce, url: authorizationUrl });
    expect(extractEnvelopeNonce(envelope)).toEqual(nonce);
    expect(extractEpkFromAuthorizationUrl(authorizationUrl)).toEqual(epk);

    const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 200 });
      return new Response(sealedBody.slice(), { status: 200 });
    });

    const reason = await readRefusalReport({
      envelope,
      relay: vectors.report.relay,
      rpId,
      authorizationUrl,
      recipientSecret,
      fetchImpl,
    });
    expect(reason).toBe('client_id_mismatch');
    expect(fetchImpl).toHaveBeenCalledWith(vectors.report.url, expect.objectContaining({ method: 'GET' }));
    expect(fetchImpl).toHaveBeenCalledWith(vectors.report.url, expect.objectContaining({ method: 'DELETE' }));
  });

  it('returns null without deleting when relay returns plaintext or an error', async () => {
    const authorizationUrl = `pubkyauth://signin_grant?relay=${encodeURIComponent(vectors.report.relay)}&cid=${rpId}&epk=${vectors.report.epk}`;
    const envelope = encodeEnvelope({ exp: vectors.envelope.input.exp, nonce, url: authorizationUrl });
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response('{"v":1,"reason":"expired"}', { status: 200 }));

    const reason = await readRefusalReport({
      envelope,
      relay: vectors.report.relay,
      rpId,
      authorizationUrl,
      recipientSecret,
      fetchImpl,
    });
    expect(reason).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('returns null without fetching when the caller signal is already aborted', async () => {
    const authorizationUrl = `pubkyauth://signin_grant?relay=${encodeURIComponent(vectors.report.relay)}&cid=${rpId}&epk=${vectors.report.epk}`;
    const envelope = encodeEnvelope({ exp: vectors.envelope.input.exp, nonce, url: authorizationUrl });
    const fetchImpl = vi.fn<typeof fetch>();
    const controller = new AbortController();
    controller.abort();

    const reason = await readRefusalReport({
      envelope,
      relay: vectors.report.relay,
      rpId,
      authorizationUrl,
      recipientSecret,
      signal: controller.signal,
      fetchImpl,
    });
    expect(reason).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
