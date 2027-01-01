import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PASSKEY_LEGACY_DISABLE_STORAGE_KEY, PASSKEY_STATE_STORAGE_KEY } from '@/config/passkey';
import vectors from './__fixtures__/vectors.json';
import { getAppleAppSiteAssociation, getPasskeyAssetLinks } from './association';
import { base64UrlDecode, base64UrlEncode, encodeEnvelope } from './envelope';
import {
  mailboxChannel,
  mailboxKeyBytes,
  PASSKEY_MAILBOX_TIMEOUT_MS,
  postMailbox,
  prfSalt,
  sealMailbox,
} from './mailbox';
import {
  buildPasskeyRequest,
  defaultPasskeyRoute,
  getPasskeyAssertion,
  isPasskeyCapableBrowser,
  isPasskeySignInSupported,
  PasskeyCeremonyError,
  preparePasskeyRequest,
  readPasskeyClientCapabilities,
  readPasskeyState,
  resetPasskeyReadyState,
  shouldUsePasskeyImmediateMode,
  writePasskeyState,
} from './passkey';

const platformMocks = vi.hoisted(() => ({ useReal: false, ios: false, android: true }));
vi.mock('@/libs/pwa/platform', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/libs/pwa/platform')>();
  return {
    ...actual,
    isIosDevice: vi.fn(() => (platformMocks.useReal ? actual.isIosDevice() : platformMocks.ios)),
    isAndroidDevice: vi.fn(() => (platformMocks.useReal ? actual.isAndroidDevice() : platformMocks.android)),
  };
});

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

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');
const fromHex = (value: string) => new Uint8Array(Buffer.from(value, 'hex'));
const RP_ID = vectors.mailbox.rpId;

describe('passkey envelope', () => {
  it('matches the vector shared with Pubky Ring', () => {
    const { input } = vectors.envelope;
    const encoded = encodeEnvelope({ ...input, nonce: fromHex(input.nonce) });
    expect(hex(encoded)).toBe(vectors.envelope.hex);
    expect(base64UrlEncode(encoded)).toBe(vectors.envelope.base64url);
    expect(hex(base64UrlDecode(vectors.envelope.base64url))).toBe(vectors.envelope.hex);
  });

  it('rejects a nonce of the wrong length', () => {
    expect(() => encodeEnvelope({ exp: 1, nonce: new Uint8Array(8), url: 'pubkyauth://x' })).toThrow();
  });
});

describe('passkey mailbox', () => {
  it('derives the salt, key and channel shared with Pubky Ring', async () => {
    const salt = await prfSalt(fromHex(vectors.mailbox.prfInputHex));
    expect(hex(salt)).toBe(vectors.mailbox.prfSaltHex);
    expect(hex(await mailboxKeyBytes(salt))).toBe(vectors.mailbox.keyHex);
    expect(await mailboxChannel(salt)).toBe(vectors.mailbox.channel);
  });

  it('seals the envelope exactly as Pubky Ring expects', async () => {
    const sealed = await sealMailbox({
      prfInput: fromHex(vectors.mailbox.prfInputHex),
      envelope: fromHex(vectors.envelope.hex),
      rpId: RP_ID,
      gcmNonce: fromHex(vectors.mailbox.gcmNonceHex),
    });
    expect(sealed.channel).toBe(vectors.mailbox.channel);
    expect(hex(sealed.body)).toBe(vectors.mailbox.bodyHex);
  });

  it('posts the sealed body to the relay and strips trailing slashes', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const body = new Uint8Array([1, 2, 3]);

    try {
      await postMailbox({ relay: 'https://relay.example.com/inbox///', channel: 'chan-1', body });
      expect(fetchMock).toHaveBeenCalledWith(
        'https://relay.example.com/inbox/chan-1',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body,
          redirect: 'error',
          signal: expect.any(AbortSignal),
        }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejects redirected relay responses on postMailbox', async () => {
    const redirected = new Response(null, { status: 200 });
    Object.defineProperty(redirected, 'redirected', { value: true });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(redirected));

    try {
      await expect(
        postMailbox({ relay: 'https://relay.example.com/inbox', channel: 'chan-1', body: new Uint8Array([1]) }),
      ).rejects.toThrow('Mailbox relay response was redirected');
    } finally {
      vi.unstubAllGlobals();
    }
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
    'https://relay.example.com/in box',
    'https://relay.example.com/inbox\r\n',
    '',
  ])('rejects invalid relay URL %s without calling fetch', async (relay) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    try {
      await expect(postMailbox({ relay, channel: 'chan-1', body: new Uint8Array([1]) })).rejects.toThrow(
        'Invalid mailbox relay URL',
      );
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('allows http://localhost relay only outside production on postMailbox', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    try {
      deployEnv.value = 'staging';
      await postMailbox({ relay: 'http://localhost:8787/inbox', channel: 'chan-1', body: new Uint8Array([1]) });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      fetchMock.mockClear();
      deployEnv.value = 'production';
      await expect(
        postMailbox({ relay: 'http://localhost:8787/inbox', channel: 'chan-1', body: new Uint8Array([1]) }),
      ).rejects.toThrow('Invalid mailbox relay URL');
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      deployEnv.value = 'staging';
      vi.unstubAllGlobals();
    }
  });

  it('throws on non-ok relay responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
    try {
      await expect(
        postMailbox({ relay: 'https://relay.example.com/inbox', channel: 'chan-1', body: new Uint8Array([1]) }),
      ).rejects.toThrow('Mailbox relay responded 503');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('aborts without calling fetch when the caller signal is already aborted', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    controller.abort();

    try {
      await expect(
        postMailbox({
          relay: 'https://relay.example.com/inbox',
          channel: 'chan-1',
          body: new Uint8Array([1]),
          signal: controller.signal,
        }),
      ).rejects.toThrow();
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('aborts an in-flight relay fetch when the caller signal aborts', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener(
              'abort',
              () => reject(new DOMException('The operation was aborted.', 'AbortError')),
              { once: true },
            );
          }),
      ),
    );
    const controller = new AbortController();

    try {
      const promise = postMailbox({
        relay: 'https://relay.example.com/inbox',
        channel: 'chan-1',
        body: new Uint8Array([1]),
        signal: controller.signal,
      });
      controller.abort();
      await expect(promise).rejects.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('times out a stalled relay fetch', async () => {
    vi.useFakeTimers();
    let passedSignal: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            passedSignal = init?.signal ?? undefined;
            init?.signal?.addEventListener(
              'abort',
              () => reject(new DOMException('The operation was aborted.', 'AbortError')),
              { once: true },
            );
          }),
      ),
    );

    try {
      const promise = postMailbox({
        relay: 'https://relay.example.com/inbox',
        channel: 'chan-1',
        body: new Uint8Array([1]),
      });
      const expectation = expect(promise).rejects.toThrow(
        `Mailbox relay request timed out after ${PASSKEY_MAILBOX_TIMEOUT_MS}ms`,
      );
      await vi.advanceTimersByTimeAsync(PASSKEY_MAILBOX_TIMEOUT_MS);
      await expectation;
      expect(passedSignal?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});

describe('buildPasskeyRequest', () => {
  const authorizationUrl = vectors.envelope.input.url;

  it('puts the envelope in the challenge with an empty allow list (Android)', async () => {
    const { options, envelope, mailbox } = await buildPasskeyRequest({
      authorizationUrl,
      rpId: RP_ID,
      route: 'challenge',
      nowSeconds: 1000,
    });
    const publicKey = options.publicKey!;
    expect(publicKey.rpId).toBe(RP_ID);
    expect(publicKey.challenge).toBe(envelope);
    expect(publicKey.allowCredentials).toEqual([]);
    expect(new TextDecoder().decode(envelope.subarray(0, 6))).toBe('PKYWA1');
    expect(new DataView(envelope.buffer).getUint32(8)).toBe(1120);
    expect(mailbox).toBeUndefined();
    expect(publicKey.extensions).toBeUndefined();
  });

  it('adds a mailbox and PRF extension only on the iOS mailbox route', async () => {
    const { mailbox, options } = await buildPasskeyRequest({ authorizationUrl, rpId: RP_ID, route: 'mailbox' });
    expect(mailbox?.channel).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const prf = (options.publicKey!.extensions as { prf: { eval: { first: Uint8Array } } }).prf;
    expect(prf.eval.first).toHaveLength(32);
  });

  it('sends the envelope as a credential ID without PRF on the allowCredentials route', async () => {
    const { options, envelope, mailbox } = await buildPasskeyRequest({
      authorizationUrl,
      rpId: RP_ID,
      route: 'allowCredentials',
    });
    expect(options.publicKey!.allowCredentials).toEqual([{ type: 'public-key', id: envelope }]);
    expect(options.publicKey!.extensions).toBeUndefined();
    expect(mailbox).toBeUndefined();
  });

  it('asks for immediate UI mode on the challenge route when told to', async () => {
    const { options } = await buildPasskeyRequest({
      authorizationUrl,
      rpId: RP_ID,
      route: 'challenge',
      immediate: true,
    });
    expect(options.uiMode).toBe('immediate');
    expect(options).not.toHaveProperty('mediation');
  });

  it('keeps the normal sheet by default and on routes immediate mode cannot serve', async () => {
    const normal = await buildPasskeyRequest({ authorizationUrl, rpId: RP_ID, route: 'challenge' });
    expect(normal.options).not.toHaveProperty('uiMode');
    const allowList = await buildPasskeyRequest({
      authorizationUrl,
      rpId: RP_ID,
      route: 'allowCredentials',
      immediate: true,
    });
    expect(allowList.options).not.toHaveProperty('uiMode');
    const mailbox = await buildPasskeyRequest({ authorizationUrl, rpId: RP_ID, route: 'mailbox', immediate: true });
    expect(mailbox.options).not.toHaveProperty('uiMode');
  });
});

describe('defaultPasskeyRoute', () => {
  afterEach(() => {
    platformMocks.ios = false;
    deployEnv.value = 'staging';
    window.history.replaceState(null, '', '/');
  });

  it('uses challenge on Android and mailbox on iOS by default', () => {
    expect(defaultPasskeyRoute()).toBe('challenge');
    platformMocks.ios = true;
    expect(defaultPasskeyRoute()).toBe('mailbox');
  });

  it('honours ringTransport=allowCredentials only in non-production', () => {
    platformMocks.ios = true;
    window.history.replaceState(null, '', '/?ringTransport=allowCredentials');

    deployEnv.value = 'staging';
    expect(defaultPasskeyRoute()).toBe('allowCredentials');

    deployEnv.value = 'production';
    expect(defaultPasskeyRoute()).toBe('mailbox');
  });
});

describe('shouldUsePasskeyImmediateMode', () => {
  afterEach(() => {
    platformMocks.ios = false;
    deployEnv.value = 'staging';
    window.history.replaceState(null, '', '/');
  });

  it('is on only when the browser reports immediateGet', () => {
    expect(shouldUsePasskeyImmediateMode({ immediateGet: true }, 'challenge')).toBe(true);
    expect(shouldUsePasskeyImmediateMode({ immediateGet: false }, 'challenge')).toBe(false);
    expect(shouldUsePasskeyImmediateMode({}, 'challenge')).toBe(false);
  });

  it('keeps the iOS routes on the normal sheet', () => {
    expect(shouldUsePasskeyImmediateMode({ immediateGet: true }, 'mailbox')).toBe(false);
    expect(shouldUsePasskeyImmediateMode({ immediateGet: true }, 'allowCredentials')).toBe(false);
    platformMocks.ios = true;
    expect(shouldUsePasskeyImmediateMode({ immediateGet: true }, 'challenge')).toBe(false);
    expect(shouldUsePasskeyImmediateMode({ immediateGet: true })).toBe(false);
  });

  it('honours ringImmediate=0 only in non-production', () => {
    window.history.replaceState(null, '', '/?ringImmediate=0');

    deployEnv.value = 'staging';
    expect(shouldUsePasskeyImmediateMode({ immediateGet: true }, 'challenge')).toBe(false);

    deployEnv.value = 'production';
    expect(shouldUsePasskeyImmediateMode({ immediateGet: true }, 'challenge')).toBe(true);
  });
});

describe('readPasskeyClientCapabilities', () => {
  const setPublicKeyCredential = (value: unknown) => {
    Object.defineProperty(window, 'PublicKeyCredential', { value, configurable: true });
  };

  afterEach(() => {
    setPublicKeyCredential(undefined);
  });

  it('returns what the browser reports', async () => {
    const capabilities = { immediateGet: true, passkeyPlatformAuthenticator: true };
    setPublicKeyCredential(
      Object.assign(function PublicKeyCredential() {}, { getClientCapabilities: async () => capabilities }),
    );
    await expect(readPasskeyClientCapabilities()).resolves.toEqual(capabilities);
  });

  it('returns nothing where WebAuthn or getClientCapabilities is missing, or it throws', async () => {
    setPublicKeyCredential(undefined);
    await expect(readPasskeyClientCapabilities()).resolves.toEqual({});
    setPublicKeyCredential(function PublicKeyCredential() {});
    await expect(readPasskeyClientCapabilities()).resolves.toEqual({});
    setPublicKeyCredential(
      Object.assign(function PublicKeyCredential() {}, {
        getClientCapabilities: async () => {
          throw new DOMException('nope', 'NotSupportedError');
        },
      }),
    );
    await expect(readPasskeyClientCapabilities()).resolves.toEqual({});
  });
});

describe('getPasskeyAssertion', () => {
  const originalCredentials = navigator.credentials;

  afterEach(() => {
    Object.defineProperty(navigator, 'credentials', { value: originalCredentials, configurable: true });
  });

  const mockGet = (impl: () => Promise<unknown>) => {
    Object.defineProperty(navigator, 'credentials', { value: { get: vi.fn(impl) }, configurable: true });
  };

  it('returns the pubky from the userHandle', async () => {
    mockGet(async () => ({
      rawId: new Uint8Array([1, 2, 3]).buffer,
      response: { userHandle: new TextEncoder().encode(vectors.credentialId.pubky).buffer },
    }));
    const request = await buildPasskeyRequest({ authorizationUrl: 'pubkyauth://x', rpId: RP_ID, route: 'challenge' });
    await expect(getPasskeyAssertion(request)).resolves.toEqual({
      pubky: vectors.credentialId.pubky,
      credentialId: 'AQID',
    });
  });

  it('reports a cancelled sheet', async () => {
    mockGet(async () => {
      throw new DOMException('cancelled', 'NotAllowedError');
    });
    const request = await buildPasskeyRequest({ authorizationUrl: 'pubkyauth://x', rpId: RP_ID, route: 'challenge' });
    await expect(getPasskeyAssertion(request)).rejects.toMatchObject({ reason: 'cancelled' });
  });

  it.each([
    ['cross-realm NotAllowedError', { name: 'NotAllowedError', message: 'User cancelled' }, 'cancelled'],
    ['cross-realm AbortError', { name: 'AbortError', message: 'Aborted' }, 'cancelled'],
    ['cross-realm SecurityError', { name: 'SecurityError', message: 'Invalid domain' }, 'failed'],
  ])('classifies %s without relying on same-realm DOMException instanceof', async (_label, thrown, expectedReason) => {
    mockGet(async () => {
      throw thrown;
    });
    const request = await buildPasskeyRequest({ authorizationUrl: 'pubkyauth://x', rpId: RP_ID, route: 'challenge' });
    await expect(getPasskeyAssertion(request)).rejects.toMatchObject({
      reason: expectedReason,
      message: thrown.message,
    });
  });

  it('refuses an assertion without a userHandle', async () => {
    mockGet(async () => ({ rawId: new ArrayBuffer(1), response: { userHandle: null } }));
    const request = await buildPasskeyRequest({ authorizationUrl: 'pubkyauth://x', rpId: RP_ID, route: 'challenge' });
    await expect(getPasskeyAssertion(request)).rejects.toBeInstanceOf(PasskeyCeremonyError);
  });
});

describe('isPasskeySignInSupported', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(window, 'PublicKeyCredential', {
      value: function PublicKeyCredential() {},
      configurable: true,
    });
    Object.defineProperty(navigator, 'credentials', { value: { get: vi.fn() }, configurable: true });
  });

  afterEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    authClientId.value = 'localhost';
  });

  it('is on for mobile browsers with WebAuthn', () => {
    expect(isPasskeySignInSupported()).toBe(true);
  });

  it('is off when the client ID is not this host, since Ring would refuse it', () => {
    authClientId.value = 'staging.pubky.app';
    expect(isPasskeySignInSupported()).toBe(false);
  });

  it('can be turned off with a query parameter or localStorage (including in production)', () => {
    deployEnv.value = 'production';
    window.history.replaceState(null, '', '/?ringPasskey=0');
    expect(isPasskeySignInSupported()).toBe(false);
    window.history.replaceState(null, '', '/');
    window.localStorage.setItem(PASSKEY_STATE_STORAGE_KEY, 'disabled');
    expect(isPasskeySignInSupported()).toBe(false);
    window.localStorage.clear();
    // Legacy disable key still disables and migrates to the unified state key.
    window.localStorage.setItem(PASSKEY_LEGACY_DISABLE_STORAGE_KEY, 'true');
    expect(isPasskeySignInSupported()).toBe(false);
    expect(window.localStorage.getItem(PASSKEY_STATE_STORAGE_KEY)).toBe('disabled');
    expect(window.localStorage.getItem(PASSKEY_LEGACY_DISABLE_STORAGE_KEY)).toBeNull();
    deployEnv.value = 'staging';
  });

  it('is off outside a secure context or without WebAuthn', () => {
    Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true });
    expect(isPasskeySignInSupported()).toBe(false);
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(window, 'PublicKeyCredential', { value: undefined, configurable: true });
    expect(isPasskeySignInSupported()).toBe(false);
  });

  it('stays on when the client capabilities are silent or positive', () => {
    expect(isPasskeySignInSupported({})).toBe(true);
    expect(isPasskeySignInSupported({ passkeyPlatformAuthenticator: true, immediateGet: false })).toBe(true);
    expect(isPasskeySignInSupported({ passkeyPlatformAuthenticator: false })).toBe(true);
  });

  it('is off when the client capabilities report no platform passkeys at all', () => {
    expect(
      isPasskeySignInSupported({ passkeyPlatformAuthenticator: false, userVerifyingPlatformAuthenticator: false }),
    ).toBe(false);
  });

  it('is off on the iOS mailbox route without the PRF extension', () => {
    platformMocks.ios = true;
    try {
      expect(isPasskeySignInSupported({ 'extension:prf': true })).toBe(true);
      expect(isPasskeySignInSupported({ 'extension:prf': false })).toBe(false);
    } finally {
      platformMocks.ios = false;
    }
  });
});

describe('passkey readiness state machine', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(window, 'PublicKeyCredential', {
      value: function PublicKeyCredential() {},
      configurable: true,
    });
    Object.defineProperty(navigator, 'credentials', { value: { get: vi.fn() }, configurable: true });
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
  });

  it('defaults to unset on a supported device', () => {
    expect(readPasskeyState()).toBe('unset');
    expect(isPasskeySignInSupported()).toBe(true);
  });

  it('persists ready state while remaining supported', () => {
    writePasskeyState('ready');
    expect(window.localStorage.getItem(PASSKEY_STATE_STORAGE_KEY)).toBe('ready');
    expect(readPasskeyState()).toBe('ready');
    expect(isPasskeySignInSupported()).toBe(true);
  });

  it('disables passkey support when disabled or overridden by query', () => {
    writePasskeyState('disabled');
    expect(readPasskeyState()).toBe('disabled');
    expect(isPasskeySignInSupported()).toBe(false);

    writePasskeyState('ready');
    window.history.replaceState(null, '', '/?ringPasskey=0');
    expect(isPasskeySignInSupported()).toBe(false);
  });

  it('migrates legacy pubky-ring-passkey-disabled=true even if ready was previously stored', () => {
    window.localStorage.setItem(PASSKEY_STATE_STORAGE_KEY, 'ready');
    window.localStorage.setItem(PASSKEY_LEGACY_DISABLE_STORAGE_KEY, 'true');
    expect(readPasskeyState()).toBe('disabled');
    expect(window.localStorage.getItem(PASSKEY_STATE_STORAGE_KEY)).toBe('disabled');
    expect(window.localStorage.getItem(PASSKEY_LEGACY_DISABLE_STORAGE_KEY)).toBeNull();
  });

  it('resets ready back to unset without overwriting disabled', () => {
    writePasskeyState('ready');
    resetPasskeyReadyState();
    expect(readPasskeyState()).toBe('unset');
    expect(window.localStorage.getItem(PASSKEY_STATE_STORAGE_KEY)).toBeNull();

    writePasskeyState('disabled');
    resetPasskeyReadyState();
    expect(readPasskeyState()).toBe('disabled');
  });

  it('treats unknown stored values and storage errors safely as unset', () => {
    window.localStorage.setItem(PASSKEY_STATE_STORAGE_KEY, 'corrupt');
    expect(readPasskeyState()).toBe('unset');

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    expect(readPasskeyState()).toBe('unset');
    expect(() => writePasskeyState('ready')).not.toThrow();
  });
});

describe('isPasskeyCapableBrowser (per user agent)', () => {
  const definedNavigatorKeys = new Set<string>();

  const setNavigator = (overrides: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(overrides)) {
      Object.defineProperty(window.navigator, key, { configurable: true, value });
      definedNavigatorKeys.add(key);
    }
  };

  beforeEach(() => {
    platformMocks.useReal = true;
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(window, 'PublicKeyCredential', {
      value: function PublicKeyCredential() {},
      configurable: true,
    });
    Object.defineProperty(navigator, 'credentials', { value: { get: vi.fn() }, configurable: true });
  });

  afterEach(() => {
    platformMocks.useReal = false;
    for (const key of definedNavigatorKeys) Reflect.deleteProperty(window.navigator, key);
    definedNavigatorKeys.clear();
  });

  it.each([
    [
      'Chrome on Android',
      {
        userAgent:
          'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
        platform: 'Linux armv8l',
        maxTouchPoints: 5,
      },
    ],
    [
      'Brave on Android',
      {
        userAgent:
          'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36 Brave',
        platform: 'Linux armv8l',
        maxTouchPoints: 5,
      },
    ],
    [
      'Firefox on Android',
      {
        userAgent: 'Mozilla/5.0 (Android 15; Mobile; rv:136.0) Gecko/136.0 Firefox/136.0',
        platform: 'Linux armv8l',
        maxTouchPoints: 5,
      },
    ],
    [
      'Opera on Android',
      {
        userAgent:
          'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36 OPR/85.0.0.0',
        platform: 'Linux armv8l',
        maxTouchPoints: 5,
      },
    ],
    [
      'Samsung Internet on Android',
      {
        userAgent:
          'Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
        platform: 'Linux armv8l',
        maxTouchPoints: 5,
      },
    ],
    [
      'Safari on iOS (iPhone)',
      {
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
        platform: 'iPhone',
        maxTouchPoints: 5,
      },
    ],
    [
      'Safari on iPadOS',
      {
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      },
    ],
  ])('supports %s', (_label, nav) => {
    setNavigator(nav);
    expect(isPasskeyCapableBrowser()).toBe(true);
    expect(isPasskeySignInSupported()).toBe(true);
  });

  it.each([
    [
      'Chrome on desktop Linux',
      {
        userAgent:
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
        platform: 'Linux x86_64',
        maxTouchPoints: 0,
      },
    ],
    [
      'Safari on desktop macOS',
      {
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
        platform: 'MacIntel',
        maxTouchPoints: 0,
      },
    ],
    [
      'Firefox on desktop macOS',
      {
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:136.0) Gecko/20100101 Firefox/136.0',
        platform: 'MacIntel',
        maxTouchPoints: 0,
      },
    ],
  ])('excludes %s', (_label, nav) => {
    setNavigator(nav);
    expect(isPasskeyCapableBrowser()).toBe(false);
    expect(isPasskeySignInSupported()).toBe(false);
  });
});

describe('preparePasskeyRequest', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(window, 'PublicKeyCredential', {
      value: function PublicKeyCredential() {},
      configurable: true,
    });
    Object.defineProperty(navigator, 'credentials', { value: { get: vi.fn() }, configurable: true });
  });

  it('uses immediate UI mode where the capabilities allow it', async () => {
    const { options } = await preparePasskeyRequest({
      authorizationUrl: 'pubkyauth://x',
      relay: 'https://relay.example.com/inbox',
      capabilities: { immediateGet: true },
    });
    expect(options.uiMode).toBe('immediate');
  });

  it('uses the normal sheet without immediateGet', async () => {
    const { options } = await preparePasskeyRequest({
      authorizationUrl: 'pubkyauth://x',
      relay: 'https://relay.example.com/inbox',
    });
    expect(options).not.toHaveProperty('uiMode');
  });

  it('refuses to build a request the capabilities rule out', async () => {
    await expect(
      preparePasskeyRequest({
        authorizationUrl: 'pubkyauth://x',
        relay: 'https://relay.example.com/inbox',
        capabilities: { passkeyPlatformAuthenticator: false, userVerifyingPlatformAuthenticator: false },
      }),
    ).rejects.toMatchObject({ reason: 'unsupported' });
  });

  it('wraps relay failures as a mailbox PasskeyCeremonyError and forwards signal', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 502 }));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    try {
      await expect(
        preparePasskeyRequest({
          authorizationUrl: 'pubkyauth://x',
          relay: 'https://relay.example.com/inbox',
          route: 'mailbox',
          signal: controller.signal,
        }),
      ).rejects.toMatchObject({ reason: 'mailbox' });
      expect(fetchMock).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('association files', () => {
  const SHA256_A = 'AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99';
  const SHA256_B = '11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00';

  it('serve nothing until configured', () => {
    expect(getPasskeyAssetLinks({})).toEqual([]);
    expect(getPasskeyAssetLinks({ PASSKEY_ANDROID_CERT_SHA256: '   ' })).toEqual([]);
    expect(getAppleAppSiteAssociation({})).toEqual({ webcredentials: { apps: [] } });
    expect(getAppleAppSiteAssociation({ PASSKEY_IOS_APP_IDS: '   ' })).toEqual({ webcredentials: { apps: [] } });
  });

  it('list the configured apps with normalised uppercase fingerprints and deduplication', () => {
    expect(
      getPasskeyAssetLinks({
        PASSKEY_ANDROID_CERT_SHA256: `${SHA256_A.toLowerCase()}, ${SHA256_B}, ${SHA256_A}`,
      }),
    ).toEqual([
      {
        relation: ['delegate_permission/common.get_login_creds'],
        target: {
          namespace: 'android_app',
          package_name: 'to.pubky.ring',
          sha256_cert_fingerprints: [SHA256_A, SHA256_B],
        },
      },
    ]);
    expect(
      getPasskeyAssetLinks({
        PASSKEY_ANDROID_PACKAGE: 'to.pubky.ring.staging',
        PASSKEY_ANDROID_CERT_SHA256: SHA256_A,
      }),
    ).toEqual([
      {
        relation: ['delegate_permission/common.get_login_creds'],
        target: {
          namespace: 'android_app',
          package_name: 'to.pubky.ring.staging',
          sha256_cert_fingerprints: [SHA256_A],
        },
      },
    ]);
    expect(
      getAppleAppSiteAssociation({
        PASSKEY_IOS_APP_IDS: 'AB12CD34EF.app.example.ring, AB12CD34EF.app.example.ring, 9876543210.to.pubky.ring-dev',
      }),
    ).toEqual({
      webcredentials: { apps: ['AB12CD34EF.app.example.ring', '9876543210.to.pubky.ring-dev'] },
    });
  });

  it.each([
    'aa:bb',
    `${SHA256_A}:00`,
    SHA256_A.replaceAll(':', ''),
    `GG${SHA256_A.slice(2)}`,
    `${SHA256_A}, invalid`,
    `${SHA256_A},`,
  ])('fails closed on malformed SHA-256 fingerprint %s', (fingerprint) => {
    expect(getPasskeyAssetLinks({ PASSKEY_ANDROID_CERT_SHA256: fingerprint })).toEqual([]);
  });

  it.each(['ring', '123.pubky.ring', 'to.pubky..ring', 'to.pubky-ring', 'to.pubky.ring!'])(
    'fails closed on malformed Android package name %s',
    (pkg) => {
      expect(
        getPasskeyAssetLinks({
          PASSKEY_ANDROID_PACKAGE: pkg,
          PASSKEY_ANDROID_CERT_SHA256: SHA256_A,
        }),
      ).toEqual([]);
    },
  );

  it.each([
    'TEAMID.to.pubky.ring',
    'ab12cd34ef.to.pubky.ring',
    'AB12CD34EF.ring',
    'AB12CD34EF.',
    'AB12CD34EF.to..ring',
    'AB12CD34EF.to.pubky.ring, bad',
    'AB12CD34EF.to.pubky.ring,',
  ])('fails closed on malformed iOS App ID %s', (appIds) => {
    expect(getAppleAppSiteAssociation({ PASSKEY_IOS_APP_IDS: appIds })).toEqual({
      webcredentials: { apps: [] },
    });
  });
});
