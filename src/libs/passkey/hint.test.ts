import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PASSKEY_HINT_LAUNCHED_STORAGE_KEY,
  PASSKEY_HINT_LAUNCHED_TTL_MS,
  PASSKEY_HINT_READ_TIMEOUT_MS,
  PASSKEY_HINT_RETRY_DELAY_MS,
  PASSKEY_STATE_STORAGE_KEY,
} from '@/config/passkey';
import { toAndroidAuthIntentUrl } from '@/libs/deeplink/deeplink';
import { Logger } from '@/libs/logger/logger';
import vectors from './__fixtures__/vectors.json';
import {
  appendPasskeyHintFlag,
  consumePasskeyHintLaunched,
  extractPasskeyHintSecret,
  openPasskeyReadyHint,
  PASSKEY_HINT_BODY_LENGTH,
  passkeyReadyHintChannel,
  probePasskeyReadyHint,
  readPasskeyReadyHint,
  recordPasskeyHintLaunched,
} from './hint';

const platformMocks = vi.hoisted(() => ({ ios: false, android: true }));
vi.mock('@/libs/pwa/platform', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/libs/pwa/platform')>()),
  isIosDevice: () => platformMocks.ios,
  isAndroidDevice: () => platformMocks.android,
}));

const authClientId = vi.hoisted(() => ({ value: 'localhost' }));
vi.mock('@/config/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/auth')>()),
  getAuthClientId: () => authClientId.value,
}));

const deployEnv = vi.hoisted(() => ({ value: 'staging' as 'production' | 'staging' }));
vi.mock('@/config/network', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/network')>()),
  getDeployEnv: () => deployEnv.value,
}));

const fromHex = (value: string) => new Uint8Array(Buffer.from(value, 'hex'));

const secret = fromHex(vectors.readyHint.secretHex);
const readyBody = fromHex(vectors.readyHint.ready.bodyHex);
const notReadyBody = fromHex(vectors.readyHint.notReady.bodyHex);
const hintRelay = vectors.readyHint.relay;
const validSignInUrl = `pubkyauth://signin_grant?caps=%2Fpub%2Fpubky.app%2F%3Arw&relay=${encodeURIComponent(hintRelay)}&secret=${vectors.readyHint.secretBase64Url}&cid=localhost&cpk=key`;

async function sealTestHint(keySecret: Uint8Array, plaintext: Uint8Array, nonce = new Uint8Array(12).fill(0x42)) {
  const ikm = await crypto.subtle.importKey('raw', new Uint8Array(keySecret), 'HKDF', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: new TextEncoder().encode(vectors.readyHint.keyInfo),
    },
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: new TextEncoder().encode(vectors.readyHint.aad) },
      key,
      new Uint8Array(plaintext),
    ),
  );
  const out = new Uint8Array(1 + nonce.length + ct.length);
  out[0] = 1;
  out.set(nonce, 1);
  out.set(ct, 13);
  return out;
}

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  platformMocks.ios = false;
  platformMocks.android = true;
  authClientId.value = 'localhost';
  deployEnv.value = 'staging';
});

describe('passkey-ready hint crypto (shared vectors)', () => {
  it('derives the exact channel shared with Pubky Ring', async () => {
    expect(await passkeyReadyHintChannel(secret)).toBe(vectors.readyHint.channel);
  });

  it('decrypts both ready (true) and notReady (false) vectors', async () => {
    expect(readyBody).toHaveLength(PASSKEY_HINT_BODY_LENGTH);
    expect(notReadyBody).toHaveLength(PASSKEY_HINT_BODY_LENGTH);
    await expect(openPasskeyReadyHint(secret, readyBody)).resolves.toBe(true);
    await expect(openPasskeyReadyHint(secret, notReadyBody)).resolves.toBe(false);
  });

  it.each([0, 1, 13, 30, 32, 64])('returns null for wrong-length body (%d bytes)', async (length) => {
    const body = new Uint8Array(length);
    if (length > 0) body[0] = 1;
    await expect(openPasskeyReadyHint(secret, body)).resolves.toBeNull();
  });

  it('returns null for tampered version, nonce, ciphertext, tag, wrong secret, or plaintext', async () => {
    const wrongVersion = readyBody.slice();
    wrongVersion[0] = 2;
    await expect(openPasskeyReadyHint(secret, wrongVersion)).resolves.toBeNull();

    const tamperedNonce = readyBody.slice();
    tamperedNonce[1] ^= 0x01;
    await expect(openPasskeyReadyHint(secret, tamperedNonce)).resolves.toBeNull();

    const tamperedCiphertext = readyBody.slice();
    tamperedCiphertext[14] ^= 0x01;
    await expect(openPasskeyReadyHint(secret, tamperedCiphertext)).resolves.toBeNull();

    const tamperedTag = readyBody.slice();
    tamperedTag[tamperedTag.length - 1] ^= 0x01;
    await expect(openPasskeyReadyHint(secret, tamperedTag)).resolves.toBeNull();

    const wrongSecret = secret.slice();
    wrongSecret[0] ^= 0x01;
    await expect(openPasskeyReadyHint(wrongSecret, readyBody)).resolves.toBeNull();

    await expect(openPasskeyReadyHint(secret.slice(0, 16), readyBody)).resolves.toBeNull();

    const plaintext = new TextEncoder().encode('{"passkeyReady":true}'.padEnd(PASSKEY_HINT_BODY_LENGTH, ' '));
    plaintext[0] = 1;
    await expect(openPasskeyReadyHint(secret, plaintext)).resolves.toBeNull();
  });

  it('returns null when decrypted plaintext has an invalid version or boolean byte', async () => {
    const badInnerVersion = await sealTestHint(secret, new Uint8Array([0x02, 0x01]));
    await expect(openPasskeyReadyHint(secret, badInnerVersion)).resolves.toBeNull();

    const badBoolByte = await sealTestHint(secret, new Uint8Array([0x01, 0x02]));
    await expect(openPasskeyReadyHint(secret, badBoolByte)).resolves.toBeNull();

    const shortPlaintext = await sealTestHint(secret, new Uint8Array([0x01]));
    await expect(openPasskeyReadyHint(secret, shortPlaintext)).resolves.toBeNull();
  });
});

describe('appendPasskeyHintFlag', () => {
  it.each([
    'pubkyauth://signin_grant?caps=%2Fpub%2Fpubky.app%2F%3Arw&relay=https%3A%2F%2Frelay.example%2Finbox&secret=abc',
    'pubkyauth://signin?caps=x&secret=abc',
    'pubkyauth:///?caps=x&secret=abc',
  ])('appends pkh=1 verbatim to canonical sign-in link %s', (url) => {
    const flagged = appendPasskeyHintFlag(url);
    expect(flagged).toBe(`${url}&pkh=1`);
  });

  it('stays compatible with Android intent URL wrapping', () => {
    const flagged = appendPasskeyHintFlag(validSignInUrl);
    expect(toAndroidAuthIntentUrl(flagged, 'ring')).toBe(
      `intent://${flagged.slice('pubkyauth://'.length)}#Intent;scheme=pubkyauth;package=to.pubky.ring;end`,
    );
  });

  it.each([
    ['signup_grant', 'pubkyauth://signup_grant?invite=abc&secret=def'],
    ['signup', 'pubkyauth://signup?invite=abc&secret=def'],
    ['already flagged', 'pubkyauth://signin_grant?secret=abc&pkh=1'],
    ['uppercase duplicate key', 'pubkyauth://signin_grant?secret=abc&PKH=0'],
    ['percent-encoded duplicate key', 'pubkyauth://signin_grant?secret=abc&%70kh=1'],
    ['fragment', 'pubkyauth://signin_grant?secret=abc#frag'],
    ['whitespace', 'pubkyauth://signin_grant?secret=a b'],
    ['control char', 'pubkyauth://signin_grant?secret=abc\r\n'],
    ['bad percent encoding', 'pubkyauth://signin_grant?secret=%ZZ'],
    ['empty query', 'pubkyauth://signin_grant?'],
    ['non-pubkyauth scheme', 'https://pubky.app/?secret=abc'],
  ])('leaves %s unchanged', (_label, url) => {
    expect(appendPasskeyHintFlag(url)).toBe(url);
  });
});

describe('extractPasskeyHintSecret', () => {
  it('extracts the 32-byte secret when the relay matches (ignoring trailing slashes)', () => {
    const extracted = extractPasskeyHintSecret(validSignInUrl, 'https://httprelay.staging.pubky.app/inbox');
    expect(extracted).toEqual(secret);
  });

  it('rejects mismatched, insecure, or malformed relays and secrets', () => {
    expect(extractPasskeyHintSecret(validSignInUrl, 'https://other-relay.example/inbox')).toBeNull();
    expect(
      extractPasskeyHintSecret(
        `pubkyauth://signin_grant?relay=${encodeURIComponent('http://relay.example/inbox')}&secret=${vectors.readyHint.secretBase64Url}`,
        'http://relay.example/inbox',
      ),
    ).toBeNull();
    expect(
      extractPasskeyHintSecret(
        `pubkyauth://signin_grant?relay=${encodeURIComponent('https://user:pass@relay.example/inbox')}&secret=${vectors.readyHint.secretBase64Url}`,
        'https://user:pass@relay.example/inbox',
      ),
    ).toBeNull();
    expect(
      extractPasskeyHintSecret(
        `pubkyauth://signin_grant?relay=${encodeURIComponent('https://relay.example/inbox?x=1')}&secret=${vectors.readyHint.secretBase64Url}`,
        'https://relay.example/inbox?x=1',
      ),
    ).toBeNull();
    expect(
      extractPasskeyHintSecret(
        `pubkyauth://signin_grant?relay=${encodeURIComponent(hintRelay)}&secret=short`,
        hintRelay,
      ),
    ).toBeNull();
    expect(
      extractPasskeyHintSecret(
        `pubkyauth://signin_grant?relay=${encodeURIComponent(hintRelay)}&secret=${vectors.readyHint.secretBase64Url}=`,
        hintRelay,
      ),
    ).toBeNull();
    expect(
      extractPasskeyHintSecret(
        `pubkyauth://signin_grant?relay=${encodeURIComponent(hintRelay)}&secret=${vectors.readyHint.secretBase64Url}&SECRET=${vectors.readyHint.secretBase64Url}`,
        hintRelay,
      ),
    ).toBeNull();

    deployEnv.value = 'production';
    expect(
      extractPasskeyHintSecret(
        `pubkyauth://signin_grant?relay=${encodeURIComponent('http://localhost:8787/inbox')}&secret=${vectors.readyHint.secretBase64Url}`,
        'http://localhost:8787/inbox',
      ),
    ).toBeNull();
  });
});

describe('readPasskeyReadyHint', () => {
  it.each([
    ['ready (true)', readyBody, true],
    ['notReady (false)', notReadyBody, false],
  ])('GETs with redirect:error, decrypts %s, and DELETEs the relay entry', async (_label, body, expected) => {
    const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 200 });
      return new Response(body.slice(), { status: 200 });
    });

    const result = await readPasskeyReadyHint({ secret, relay: hintRelay, fetchImpl });

    expect(result).toBe(expected);
    expect(fetchImpl).toHaveBeenCalledWith(
      vectors.readyHint.url,
      expect.objectContaining({ method: 'GET', redirect: 'error', signal: expect.any(AbortSignal) }),
    );
    await vi.waitFor(() =>
      expect(fetchImpl).toHaveBeenCalledWith(
        vectors.readyHint.url,
        expect.objectContaining({ method: 'DELETE', redirect: 'error', signal: expect.any(AbortSignal) }),
      ),
    );
  });

  it('returns null without deleting or retrying on redirected, non-404 error, oversized, or tampered responses', async () => {
    const redirected = new Response(readyBody.slice(), { status: 200 });
    Object.defineProperty(redirected, 'redirected', { value: true });
    const fetchRedirected = vi.fn<typeof fetch>(async () => redirected);
    await expect(readPasskeyReadyHint({ secret, relay: hintRelay, fetchImpl: fetchRedirected })).resolves.toBeNull();
    expect(fetchRedirected).toHaveBeenCalledTimes(1);

    const fetch500 = vi.fn<typeof fetch>(async () => new Response(null, { status: 500 }));
    await expect(readPasskeyReadyHint({ secret, relay: hintRelay, fetchImpl: fetch500 })).resolves.toBeNull();
    expect(fetch500).toHaveBeenCalledTimes(1);

    const tampered = readyBody.slice();
    tampered[tampered.length - 1] ^= 0xff;
    const fetchTampered = vi.fn<typeof fetch>(async () => new Response(tampered, { status: 200 }));
    await expect(readPasskeyReadyHint({ secret, relay: hintRelay, fetchImpl: fetchTampered })).resolves.toBeNull();
    expect(fetchTampered).toHaveBeenCalledTimes(1);

    const fetchHuge = vi.fn<typeof fetch>(
      async () => new Response(readyBody.slice(), { status: 200, headers: { 'content-length': '999999' } }),
    );
    await expect(readPasskeyReadyHint({ secret, relay: hintRelay, fetchImpl: fetchHuge })).resolves.toBeNull();
    expect(fetchHuge).toHaveBeenCalledTimes(1);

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
      readPasskeyReadyHint({ secret, relay: hintRelay, fetchImpl: fetchOversizedChunked }),
    ).resolves.toBeNull();
    expect(streamCancelled).toBe(true);
    expect(chunksPulled).toBeLessThan(5);
    expect(fetchOversizedChunked).toHaveBeenCalledTimes(1);

    const fetchNullBody = vi.fn<typeof fetch>(async () => new Response(null, { status: 200 }));
    await expect(readPasskeyReadyHint({ secret, relay: hintRelay, fetchImpl: fetchNullBody })).resolves.toBeNull();
    expect(fetchNullBody).toHaveBeenCalledTimes(1);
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
  ])('rejects invalid relay URL %s without fetching', async (relay) => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(readPasskeyReadyHint({ secret, relay, fetchImpl })).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('retries briefly on 404 when the hint lands after sign-in resolves, then decrypts and deletes it', async () => {
    expect(PASSKEY_HINT_READ_TIMEOUT_MS).toBe(2_000);
    expect(PASSKEY_HINT_RETRY_DELAY_MS).toBe(250);
    let getCount = 0;
    const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 200 });
      getCount += 1;
      if (getCount < 3) return new Response(null, { status: 404 });
      return new Response(readyBody.slice(), { status: 200 });
    });

    const result = await readPasskeyReadyHint({
      secret,
      relay: hintRelay,
      timeoutMs: 1_000,
      retryDelayMs: 10,
      fetchImpl,
    });

    expect(result).toBe(true);
    expect(getCount).toBe(3);
    await vi.waitFor(() =>
      expect(fetchImpl).toHaveBeenCalledWith(
        vectors.readyHint.url,
        expect.objectContaining({ method: 'DELETE', redirect: 'error', signal: expect.any(AbortSignal) }),
      ),
    );
  });

  it('caps 404 retries within the overall timeout budget and treats a final miss as null without deleting', async () => {
    const fetch404 = vi.fn<typeof fetch>(async () => new Response(null, { status: 404 }));

    const result = await readPasskeyReadyHint({
      secret,
      relay: hintRelay,
      timeoutMs: 300,
      retryDelayMs: 15,
      fetchImpl: fetch404,
    });

    expect(result).toBeNull();
    expect(fetch404.mock.calls.length).toBeGreaterThan(1);
    expect(fetch404.mock.calls.length).toBeLessThanOrEqual(8);
    expect(fetch404.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
  });

  it('stops retrying immediately when the caller signal aborts during 404 backoff', async () => {
    const caller = new AbortController();
    let resolveFirstFetch!: () => void;
    const firstFetchCalled = new Promise<void>((resolve) => {
      resolveFirstFetch = resolve;
    });
    const fetch404 = vi.fn<typeof fetch>(async () => {
      resolveFirstFetch();
      return new Response(null, { status: 404 });
    });

    const promise = readPasskeyReadyHint({
      secret,
      relay: hintRelay,
      timeoutMs: 2_000,
      retryDelayMs: 500,
      signal: caller.signal,
      fetchImpl: fetch404,
    });
    await firstFetchCalled;
    // Allow readPasskeyReadyHint to enter waitForRetry before aborting.
    await new Promise((resolve) => setTimeout(resolve, 10));
    caller.abort();

    await expect(promise).resolves.toBeNull();
    expect(fetch404).toHaveBeenCalledTimes(1);
  });

  it('aborts on timeout and returns null without throwing', async () => {
    let passedSignal: AbortSignal | undefined;
    const fetchImpl = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          passedSignal = init?.signal ?? undefined;
          init?.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('The operation was aborted.', 'AbortError')),
            { once: true },
          );
        }),
    );

    await expect(readPasskeyReadyHint({ secret, relay: hintRelay, timeoutMs: 40, fetchImpl })).resolves.toBeNull();
    expect(passedSignal?.aborted).toBe(true);
  });
});

describe('probePasskeyReadyHint', () => {
  const enablePasskeyEnvironment = () => {
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(window, 'PublicKeyCredential', {
      value: Object.assign(function PublicKeyCredential() {}, {
        getClientCapabilities: async () => ({ passkeyPlatformAuthenticator: true }),
      }),
      configurable: true,
    });
    Object.defineProperty(navigator, 'credentials', { value: { get: vi.fn() }, configurable: true });
  };

  beforeEach(() => {
    enablePasskeyEnvironment();
  });

  it('sets localStorage state to ready on true without logging sensitive data', async () => {
    const loggerSpies = [
      vi.spyOn(Logger, 'info').mockImplementation(() => undefined),
      vi.spyOn(Logger, 'warn').mockImplementation(() => undefined),
      vi.spyOn(Logger, 'error').mockImplementation(() => undefined),
      vi.spyOn(Logger, 'debug').mockImplementation(() => undefined),
      vi.spyOn(console, 'log').mockImplementation(() => undefined),
      vi.spyOn(console, 'info').mockImplementation(() => undefined),
      vi.spyOn(console, 'warn').mockImplementation(() => undefined),
      vi.spyOn(console, 'error').mockImplementation(() => undefined),
    ];
    const fetchImpl = vi.fn<typeof fetch>(async (_url, init) =>
      init?.method === 'DELETE'
        ? new Response(null, { status: 200 })
        : new Response(readyBody.slice(), { status: 200 }),
    );

    const result = await probePasskeyReadyHint({ authorizationUrl: validSignInUrl, relay: hintRelay, fetchImpl });

    expect(result).toBe(true);
    expect(window.localStorage.getItem(PASSKEY_STATE_STORAGE_KEY)).toBe('ready');
    for (const spy of loggerSpies) {
      expect(spy).not.toHaveBeenCalled();
    }
  });

  it('sets localStorage state to ready when Ring posts the hint after an initial 404', async () => {
    let getCount = 0;
    const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 200 });
      getCount += 1;
      return getCount === 1 ? new Response(null, { status: 404 }) : new Response(readyBody.slice(), { status: 200 });
    });

    const result = await probePasskeyReadyHint({
      authorizationUrl: validSignInUrl,
      relay: hintRelay,
      timeoutMs: 1_000,
      retryDelayMs: 10,
      fetchImpl,
    });

    expect(result).toBe(true);
    expect(getCount).toBe(2);
    expect(window.localStorage.getItem(PASSKEY_STATE_STORAGE_KEY)).toBe('ready');
  });

  it('keeps state unset on false, missing, invalid, or failed hint fetch', async () => {
    const fetchFalse = vi.fn<typeof fetch>(async (_url, init) =>
      init?.method === 'DELETE'
        ? new Response(null, { status: 200 })
        : new Response(notReadyBody.slice(), { status: 200 }),
    );
    await expect(
      probePasskeyReadyHint({ authorizationUrl: validSignInUrl, relay: hintRelay, fetchImpl: fetchFalse }),
    ).resolves.toBe(false);
    expect(window.localStorage.getItem(PASSKEY_STATE_STORAGE_KEY)).toBeNull();

    const fetchFail = vi.fn<typeof fetch>(async () => {
      throw new Error('network down');
    });
    await expect(
      probePasskeyReadyHint({ authorizationUrl: validSignInUrl, relay: hintRelay, fetchImpl: fetchFail }),
    ).resolves.toBeNull();
    expect(window.localStorage.getItem(PASSKEY_STATE_STORAGE_KEY)).toBeNull();
  });

  it('never overwrites disabled if set before or during the hint fetch', async () => {
    window.localStorage.setItem(PASSKEY_STATE_STORAGE_KEY, 'disabled');
    const fetchSkipped = vi.fn<typeof fetch>();
    await expect(
      probePasskeyReadyHint({ authorizationUrl: validSignInUrl, relay: hintRelay, fetchImpl: fetchSkipped }),
    ).resolves.toBeNull();
    expect(fetchSkipped).not.toHaveBeenCalled();

    window.localStorage.removeItem(PASSKEY_STATE_STORAGE_KEY);
    const fetchMidFlight = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method === 'GET') {
        window.localStorage.setItem(PASSKEY_STATE_STORAGE_KEY, 'disabled');
        return new Response(readyBody.slice(), { status: 200 });
      }
      return new Response(null, { status: 200 });
    });
    await probePasskeyReadyHint({ authorizationUrl: validSignInUrl, relay: hintRelay, fetchImpl: fetchMidFlight });
    expect(window.localStorage.getItem(PASSKEY_STATE_STORAGE_KEY)).toBe('disabled');
  });

  it('skips fetching when already ready, on desktop, or when capabilities rule passkeys out', async () => {
    const fetchImpl = vi.fn<typeof fetch>();

    window.localStorage.setItem(PASSKEY_STATE_STORAGE_KEY, 'ready');
    await expect(
      probePasskeyReadyHint({ authorizationUrl: validSignInUrl, relay: hintRelay, fetchImpl }),
    ).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();

    window.localStorage.removeItem(PASSKEY_STATE_STORAGE_KEY);
    platformMocks.android = false;
    await expect(
      probePasskeyReadyHint({ authorizationUrl: validSignInUrl, relay: hintRelay, fetchImpl }),
    ).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();

    platformMocks.ios = true;
    Object.defineProperty(window, 'PublicKeyCredential', {
      value: Object.assign(function PublicKeyCredential() {}, {
        getClientCapabilities: async () => ({ 'extension:prf': false }),
      }),
      configurable: true,
    });
    await expect(
      probePasskeyReadyHint({ authorizationUrl: validSignInUrl, relay: hintRelay, fetchImpl }),
    ).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('passkey hint launch markers', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('records and consumes a non-secret flowId marker once and cleans up storage', () => {
    recordPasskeyHintLaunched('flow-1', 1_000);
    expect(window.localStorage.getItem(PASSKEY_HINT_LAUNCHED_STORAGE_KEY)).toBe(
      JSON.stringify({ 'flow-1': 1_000 + PASSKEY_HINT_LAUNCHED_TTL_MS }),
    );

    expect(consumePasskeyHintLaunched('flow-1', 2_000)).toBe(true);
    expect(consumePasskeyHintLaunched('flow-1', 2_000)).toBe(false);
    expect(window.localStorage.getItem(PASSKEY_HINT_LAUNCHED_STORAGE_KEY)).toBeNull();
  });

  it('prunes expired markers and keeps unrelated live flowIds intact', () => {
    recordPasskeyHintLaunched('flow-old', 1_000);
    recordPasskeyHintLaunched('flow-live', 1_000 + PASSKEY_HINT_LAUNCHED_TTL_MS - 10);

    const checkAt = 1_000 + PASSKEY_HINT_LAUNCHED_TTL_MS;
    expect(consumePasskeyHintLaunched('flow-old', checkAt)).toBe(false);
    expect(consumePasskeyHintLaunched('flow-live', checkAt)).toBe(true);
  });

  it('caps retained entries and degrades gracefully on corrupt or throwing storage', () => {
    for (let i = 0; i < 25; i += 1) {
      recordPasskeyHintLaunched(`flow-${i}`, 1_000 + i);
    }
    const stored = JSON.parse(window.localStorage.getItem(PASSKEY_HINT_LAUNCHED_STORAGE_KEY) ?? '{}');
    expect(Object.keys(stored)).toHaveLength(20);
    expect(stored['flow-24']).toBeDefined();
    expect(stored['flow-0']).toBeUndefined();

    window.localStorage.setItem(PASSKEY_HINT_LAUNCHED_STORAGE_KEY, '{not-json');
    expect(consumePasskeyHintLaunched('flow-24', 2_000)).toBe(false);

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    expect(() => recordPasskeyHintLaunched('flow-new', 2_000)).not.toThrow();
  });
});
