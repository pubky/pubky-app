import { afterEach, describe, expect, it, vi } from 'vitest';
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

const deployEnv = vi.hoisted(() => ({ value: 'staging' as 'production' | 'staging' }));
vi.mock('@/config/network', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/network')>()),
  getDeployEnv: () => deployEnv.value,
}));

const fromHex = (value: string) => new Uint8Array(Buffer.from(value, 'hex'));
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');

const nonce = fromHex(vectors.report.nonceHex);
const recipientSecret = fromHex(vectors.report.recipientSecretHex);
const epk = base64UrlDecode(vectors.report.epk);
const sealedBody = fromHex(vectors.report.bodyHex);
const rpId = vectors.report.rpId;

describe('passkey encrypted refusal report', () => {
  afterEach(() => {
    deployEnv.value = 'staging';
    vi.useRealTimers();
  });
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
    expect(fetchImpl).toHaveBeenCalledWith(
      vectors.report.url,
      expect.objectContaining({ method: 'GET', redirect: 'error', signal: expect.any(AbortSignal) }),
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      vectors.report.url,
      expect.objectContaining({ method: 'DELETE', redirect: 'error', signal: expect.any(AbortSignal) }),
    );
  });

  it('rejects redirected responses on GET without deleting', async () => {
    const authorizationUrl = `pubkyauth://signin_grant?relay=${encodeURIComponent(vectors.report.relay)}&cid=${rpId}&epk=${vectors.report.epk}`;
    const envelope = encodeEnvelope({ exp: vectors.envelope.input.exp, nonce, url: authorizationUrl });
    const redirected = new Response(sealedBody.slice(), { status: 200 });
    Object.defineProperty(redirected, 'redirected', { value: true });
    const fetchImpl = vi.fn<typeof fetch>(async () => redirected);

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

  it.each([
    'http://relay.example.com/inbox',
    'https://user:pass@relay.example.com/inbox',
    'https://@relay.example.com/inbox',
    'https://relay.example.com/inbox?x=1',
    'https://relay.example.com/inbox?',
    'https://relay.example.com/inbox#frag',
    'https://relay.example.com/inbox#',
    'ftp://relay.example.com/inbox',
    '',
  ])('rejects invalid relay URL %s without fetching', async (relay) => {
    const authorizationUrl = `pubkyauth://signin_grant?relay=${encodeURIComponent(vectors.report.relay)}&cid=${rpId}&epk=${vectors.report.epk}`;
    const envelope = encodeEnvelope({ exp: vectors.envelope.input.exp, nonce, url: authorizationUrl });
    const fetchImpl = vi.fn<typeof fetch>();

    const reason = await readRefusalReport({
      envelope,
      relay,
      rpId,
      authorizationUrl,
      recipientSecret,
      fetchImpl,
    });
    expect(reason).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('allows http://localhost relay only outside production on readRefusalReport', async () => {
    const localhostRelay = 'http://localhost:8787/inbox';
    const authorizationUrl = `pubkyauth://signin_grant?relay=${encodeURIComponent(localhostRelay)}&cid=${rpId}&epk=${vectors.report.epk}`;
    const envelope = encodeEnvelope({ exp: vectors.envelope.input.exp, nonce, url: authorizationUrl });
    const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 200 });
      return new Response(sealedBody.slice(), { status: 200 });
    });

    deployEnv.value = 'production';
    await expect(
      readRefusalReport({
        envelope,
        relay: localhostRelay,
        rpId,
        authorizationUrl,
        recipientSecret,
        fetchImpl,
      }),
    ).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();

    deployEnv.value = 'staging';
    await expect(
      readRefusalReport({
        envelope,
        relay: localhostRelay,
        rpId,
        authorizationUrl,
        recipientSecret,
        fetchImpl,
      }),
    ).resolves.toBe('client_id_mismatch');
    expect(fetchImpl).toHaveBeenCalledWith(
      `${localhostRelay}/${vectors.report.channel}`,
      expect.objectContaining({ method: 'GET', redirect: 'error' }),
    );
  });

  it('rejects oversized Content-Length and oversized chunked streaming bodies without deleting', async () => {
    const authorizationUrl = `pubkyauth://signin_grant?relay=${encodeURIComponent(vectors.report.relay)}&cid=${rpId}&epk=${vectors.report.epk}`;
    const envelope = encodeEnvelope({ exp: vectors.envelope.input.exp, nonce, url: authorizationUrl });

    const fetchHugeHeader = vi.fn<typeof fetch>(
      async () => new Response(sealedBody.slice(), { status: 200, headers: { 'content-length': '2048' } }),
    );
    await expect(
      readRefusalReport({
        envelope,
        relay: vectors.report.relay,
        rpId,
        authorizationUrl,
        recipientSecret,
        fetchImpl: fetchHugeHeader,
      }),
    ).resolves.toBeNull();
    expect(fetchHugeHeader).toHaveBeenCalledTimes(1);

    let chunksPulled = 0;
    let streamCancelled = false;
    const oversizedStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksPulled += 1;
        if (chunksPulled <= 20) {
          controller.enqueue(new Uint8Array(600));
        } else {
          controller.close();
        }
      },
      cancel() {
        streamCancelled = true;
      },
    });
    const fetchOversizedChunked = vi.fn<typeof fetch>(async () => new Response(oversizedStream, { status: 200 }));
    await expect(
      readRefusalReport({
        envelope,
        relay: vectors.report.relay,
        rpId,
        authorizationUrl,
        recipientSecret,
        fetchImpl: fetchOversizedChunked,
      }),
    ).resolves.toBeNull();
    expect(streamCancelled).toBe(true);
    expect(chunksPulled).toBeLessThan(5);
    expect(fetchOversizedChunked).toHaveBeenCalledTimes(1);

    const fetchNullBody = vi.fn<typeof fetch>(async () => new Response(null, { status: 200 }));
    await expect(
      readRefusalReport({
        envelope,
        relay: vectors.report.relay,
        rpId,
        authorizationUrl,
        recipientSecret,
        fetchImpl: fetchNullBody,
      }),
    ).resolves.toBeNull();
    expect(fetchNullBody).toHaveBeenCalledTimes(1);
  });

  it('bounds the best-effort DELETE request with a timeout AbortController', async () => {
    vi.useFakeTimers();
    const authorizationUrl = `pubkyauth://signin_grant?relay=${encodeURIComponent(vectors.report.relay)}&cid=${rpId}&epk=${vectors.report.epk}`;
    const envelope = encodeEnvelope({ exp: vectors.envelope.input.exp, nonce, url: authorizationUrl });

    let deleteSignal: AbortSignal | undefined;
    const fetchImpl = vi.fn<typeof fetch>((_url, init) => {
      if (init?.method === 'DELETE') {
        deleteSignal = init.signal ?? undefined;
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('The operation was aborted.', 'AbortError')),
            { once: true },
          );
        });
      }
      return Promise.resolve(new Response(sealedBody.slice(), { status: 200 }));
    });

    const reason = await readRefusalReport({
      envelope,
      relay: vectors.report.relay,
      rpId,
      authorizationUrl,
      recipientSecret,
      timeoutMs: 500,
      fetchImpl,
    });

    expect(reason).toBe('client_id_mismatch');
    expect(deleteSignal).toBeDefined();
    expect(deleteSignal?.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(500);
    expect(deleteSignal?.aborted).toBe(true);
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
