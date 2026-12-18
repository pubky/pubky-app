import { webcrypto } from 'node:crypto';
import { AuthFlowKind, ChildGrantRequest, Keypair, Pubky, PublicKey, validateCapabilities } from '@synonymdev/pubky';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_CAPABILITIES, getAuthClientId } from '@/config/auth';
import { getDefaultHttpRelay, getHomeserverCapabilities } from '@/config/network';
import { accountsSignInSearch } from '@/libs/auth/accounts';
import { isAuthApprovalMismatchError } from '@/libs/error/auth-flow-canceled';
import { AuthErrorCode } from '@/libs/error/error.codes';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { getShopSessionSnapshot, shopSignInReturn } from '@/libs/shop-embed/bridge';
import { authInitialState } from '@/stores/auth/auth.types';
import { createTestWebLocks } from '@/test-utils/web-locks';
import { type GrantFlowRequest, GrantFlowService } from './grant-flow';
import { HomeserverService } from './homeserver';

// Public signed routing fixtures: zero-seed user -> one-seed homeserver -> legacy-cookie.test.
// These are the same synthetic identities used in session-store.contract.test.ts, not live accounts.
const USER = '8pinxxgqs41n4aididenw5apqp1urfmzdztr8jt4abrkdn435ewo';
const HOMESERVER = 'tkrq8zmwb8a3m9k15csu3q17qmfgqnp9dskbrg9uq1rydpyxp7qy';
const routingPackets: Record<string, string> = {
  [USER]:
    'XTDocF4Xf6HpVOBIowal9ggCGKv383XHTY9OHqmQRvRPd+0uJDBTxrKwIUzoaERgl/4+DWme0M3YTe3XfM1wBAAGZRcomIAAAACAAAAAAAEAAAAABl9wdWJreTQ4cGlueHhncXM0MW40YWlkaWRlbnc1YXBxcDF1cmZtemR6dHI4anQ0YWJya2RuNDM1ZXdvAABBAAEAAA4QADgAADR0a3JxOHptd2I4YTNtOWsxNWNzdTNxMTdxbWZncW5wOWRza2JyZzl1cTFyeWRweXhwN3F5AA==',
  [HOMESERVER]:
    'FSgcCvQf4IDHyAtpTkQvSSCN3RsLYv7QC1vNT3qOf9nhNFbL89xLKYGT7LAfAeBLX723CTWU1v5jzB2PCWZnDwAGZRcomIAAAACAAAAAAAEAAAAANHRrcnE4em13YjhhM205azE1Y3N1M3ExN3FtZmdxbnA5ZHNrYnJnOXVxMXJ5ZHB5eHA3cXkAAEEAAQAADhAAFgABDWxlZ2FjeS1jb29raWUEdGVzdAA=',
};

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

type GrantClaims = { iss: string; cnf: string; client_id: string; caps: string[]; jti: string; exp: number };
const decodeClaims = (jws: string): GrantClaims => JSON.parse(Buffer.from(jws.split('.')[1], 'base64url').toString());
const response = (url: string, body: BodyInit | null, status = 200) =>
  Object.defineProperty(new Response(body, { status, headers: { 'Content-Type': 'application/json' } }), 'url', {
    value: url,
  });

/** In-memory HTTP boundary; signing, encryption, SDK state, PKARR validation and PoP signing remain real. */
function createRelayFixture(exchangeRejection?: string) {
  const queued = new Map<string, ArrayBuffer>();
  const waiting = new Map<string, (body: ArrayBuffer) => void>();
  const requests: { method: string; url: string; aborted: boolean }[] = [];
  const exchanges: { grant: string; pop: string }[] = [];
  let session: object | undefined;
  const relay = `${getDefaultHttpRelay().replace(/\/+$/, '')}/`;
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const entry = { method: request.method, url: request.url, aborted: false };
    requests.push(entry);
    if (request.url.startsWith(relay)) {
      if (request.method === 'POST') {
        const payload = await request.arrayBuffer();
        queued.set(request.url, payload);
        waiting.get(request.url)?.(payload);
        return response(request.url, null);
      }
      if (request.method === 'DELETE') {
        queued.delete(request.url);
        return response(request.url, null);
      }
      expect(request.method).toBe('GET');
      const payload = queued.get(request.url);
      if (payload) return response(request.url, payload);
      return new Promise<Response>((resolve, reject) => {
        const deliver = (body: ArrayBuffer) => {
          waiting.delete(request.url);
          resolve(response(request.url, body));
        };
        waiting.set(request.url, deliver);
        const abort = () => {
          entry.aborted = true;
          if (waiting.get(request.url) === deliver) waiting.delete(request.url);
          reject(new DOMException('Fixture page terminated its relay request', 'AbortError'));
        };
        if (request.signal.aborted) abort();
        else request.signal.addEventListener('abort', abort, { once: true });
      });
    }
    const packet = routingPackets[new URL(request.url).pathname.slice(1)];
    if (packet) return response(request.url, Buffer.from(packet, 'base64'));
    if (request.method === 'GET' && request.url === 'https://legacy-cookie.test/info')
      return response(request.url, JSON.stringify({ features: ['grant-proof-logout'] }));
    if (request.method === 'DELETE' && request.url === 'https://legacy-cookie.test/auth/grant/session')
      return response(request.url, null, 204);
    if (request.method === 'GET' && session && request.url === 'https://legacy-cookie.test/auth/grant/session')
      return response(request.url, JSON.stringify(session));
    expect(request.method).toBe('POST');
    expect(request.url).toBe('https://legacy-cookie.test/auth/grant/session');
    const body: { grant: string; pop: string } = await request.json();
    exchanges.push(body);
    const grant = decodeClaims(body.grant);
    const [header, payload, signature] = body.pop.split('.');
    const publicKey = PublicKey.from(grant.cnf);
    try {
      const key = await crypto.subtle.importKey('raw', new Uint8Array(publicKey.toUint8Array()), 'Ed25519', false, [
        'verify',
      ]);
      // The restored SDK really used the original non-extractable PoP key, not just its serialized public key.
      expect(
        await crypto.subtle.verify(
          'Ed25519',
          key,
          Buffer.from(signature, 'base64url'),
          new TextEncoder().encode(`${header}.${payload}`),
        ),
      ).toBe(true);
      expect(JSON.parse(Buffer.from(payload, 'base64url').toString())).toMatchObject({
        aud: HOMESERVER,
        gid: grant.jti,
      });
    } finally {
      publicKey.free();
    }
    if (exchangeRejection) return response(request.url, exchangeRejection, 401);
    const now = Math.floor(Date.now() / 1_000);
    session = {
      homeserver: HOMESERVER,
      pubky: grant.iss,
      client_id: grant.client_id,
      capabilities: grant.caps,
      grant_id: grant.jti,
      token_expires_at: now + 3_600,
      grant_expires_at: grant.exp,
      created_at: now,
    };
    return response(request.url, JSON.stringify({ token: 'synthetic-offline-bearer', session }));
  };
  return { fetch, requests, exchanges, queued };
}

let visibility: 'visible' | 'hidden';
const setVisibility = (next: 'visible' | 'hidden') => {
  visibility = next;
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  visibility = 'visible';
  sessionStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('isSecureContext', true);
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE_UA);
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: createTestWebLocks(),
  });
});

afterEach(() => {
  GrantFlowService.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'locks');
});

describe('Pubky Account redirect (real SDK)', () => {
  const origin = 'https://preview.example';
  const callback = `${origin}/auth/callback`;
  const launch = `${callback}?launch=1`;
  const localLaunch = `${launch}&account=local`;
  const parentAppUrl = 'https://accounts.example/authorize';
  const localAppUrl = 'https://localhost:5173/authorize';
  const returnTo = '/shop/item/42?color=blue#details';

  beforeEach(() => {
    vi.stubEnv('PUBKY_RUNTIME_ENV', 'staging');
    vi.stubEnv('PUBKY_RUNTIME_ACCOUNTS_AUTHORIZATION_URL', parentAppUrl);
    resetRuntimeConfigForTests();
    vi.stubGlobal('location', new URL(launch));
    vi.stubGlobal('history', {
      replaceState: (_state: unknown, _title: string, url: string) => {
        location.href = new URL(url, origin).href;
      },
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    resetRuntimeConfigForTests();
  });

  it.each([
    '/sign-in',
    '/sign-in?provider=accounts',
    '/onboarding/join',
    '/sign-in?launch=1',
    '/auth/callback',
    '/auth/callback?returnTo=%2Fshop',
    '/auth/callback?launch=1#state=stale',
    '/auth/callback?launch=1&account=https://other.example/authorize',
    '/auth/callback?launch=1&account=local&account=local',
  ])('does not start a child grant from %s even when configured', async (path) => {
    location.href = new URL(path, origin).href;
    await expect(HomeserverService.startRedirectAuthFlow('', null)).rejects.toMatchObject({
      name: 'AuthFlowCanceled',
    });
    expect(await new Pubky().redirectAuthFlow(callback)).toBeUndefined();
  });

  it.each([
    ['production', parentAppUrl],
    ['staging', ''],
  ])('keeps the local override disabled on %s with endpoint "%s"', async (env, endpoint) => {
    vi.stubEnv('PUBKY_RUNTIME_ENV', env);
    vi.stubEnv('PUBKY_RUNTIME_ACCOUNTS_AUTHORIZATION_URL', endpoint);
    resetRuntimeConfigForTests();
    location.href = localLaunch;
    await expect(HomeserverService.startRedirectAuthFlow('', null)).rejects.toMatchObject({ name: 'AuthFlowCanceled' });
    expect(await new Pubky().redirectAuthFlow(callback)).toBeUndefined();
  });

  async function approve(expectedEndpoint = parentAppUrl) {
    const sdk = new Pubky();
    const flow = await sdk.startGrantAuthFlow('/pub/:rw,/priv/:rw', AuthFlowKind.signin(), {
      clientId: 'accounts',
      relay: getDefaultHttpRelay(),
      parentGrant: true,
    });
    const signer = sdk.signer(Keypair.fromSecret(new Uint8Array(32)));
    await signer.approveAuthRequest(flow.authorizationUrl);
    const parent = await flow.awaitParentGrant();
    const url = await HomeserverService.startRedirectAuthFlow('original', returnTo);
    expect(url.startsWith(`${expectedEndpoint}?`)).toBe(true);
    const request = ChildGrantRequest.parse(url, 'staging.pubky.app', callback);
    expect(request.capabilities.join(',')).toBe(validateCapabilities(getHomeserverCapabilities()));
    expect(shopSignInReturn(accountsSignInSearch())).toBe(returnTo);
    location.href = await parent.issueChild(request);
    signer.free();
    parent.free();
  }

  it('exchanges one child for App and Shop, scrubs the fragment and restores the saved grant', async () => {
    const relay = createRelayFixture();
    vi.stubGlobal('fetch', relay.fetch);
    await approve();
    const approval = HomeserverService.completeRedirectAuthFlow('original');
    expect(location.hash).toBe('');
    const { session, storedId, generation } = await approval;
    expect(generation).toBe('original');
    const reference = await HomeserverService.saveSession(session, storedId);
    expect(reference.sessionStoreId).toBe(storedId);
    expect(reference.clientId).toBe('staging.pubky.app');
    const snapshot = getShopSessionSnapshot({
      ...authInitialState,
      hasHydrated: true,
      currentUserPubky: USER,
      session,
      sessionReference: reference,
      restoreStatus: 'ready',
      generation: 'adopted',
    });
    expect(snapshot).toMatchObject({
      status: 'ready',
      pubky: USER,
      sessionStoreId: storedId,
      grantId: reference.grantId,
    });
    const restored = await new Pubky().browserSessionStore.restore(storedId);
    expect(restored.info.publicKey.z32()).toBe(USER);
    expect((await restored.grant?.sessionInfo())?.grantId).toBe(reference.grantId);
    expect(relay.exchanges).toHaveLength(1);
  });

  async function interruptExchange() {
    const relay = createRelayFixture();
    vi.stubGlobal('fetch', relay.fetch);
    location.href = localLaunch;
    await approve(localAppUrl);
    vi.stubGlobal('fetch', async (input: Request) =>
      input.method === 'POST' ? response(input.url, null, 503) : relay.fetch(input),
    );
    await expect(HomeserverService.completeRedirectAuthFlow('original')).rejects.toMatchObject({
      operation: 'completeRedirectAuthFlow',
    });
    expect(location.href).toBe(callback);
    vi.stubGlobal('fetch', relay.fetch);
    return relay;
  }

  it('resumes a local exchange on the shared callback without another approval', async () => {
    const relay = await interruptExchange();
    location.href = localLaunch;
    location.href = await HomeserverService.startRedirectAuthFlow('original', returnTo);
    expect(location.href).toBe(callback);
    await expect(HomeserverService.completeRedirectAuthFlow('original')).resolves.toMatchObject({
      generation: 'original',
    });
    expect(relay.exchanges).toHaveLength(1);
  });

  it('starts a new request when switching from an interrupted local exchange to the configured endpoint', async () => {
    const relay = await interruptExchange();
    location.href = launch;
    const url = await HomeserverService.startRedirectAuthFlow('original', returnTo);
    expect(relay.requests).toContainEqual(
      expect.objectContaining({
        method: 'DELETE',
        url: 'https://legacy-cookie.test/auth/grant/session',
      }),
    );
    expect(url.startsWith(`${parentAppUrl}?`)).toBe(true);
    expect((await new Pubky().redirectAuthFlow(callback))?.status).toBe('awaitingCallback');
  });

  it.each([
    [launch, parentAppUrl, 'https://other.example/authorize'],
    [localLaunch, localAppUrl, ''],
  ])('rejects the callback from %s if its signer is no longer enabled', async (link, signer, nextEndpoint) => {
    const relay = createRelayFixture();
    vi.stubGlobal('fetch', relay.fetch);
    location.href = link;
    await approve(signer);
    vi.stubEnv('PUBKY_RUNTIME_ACCOUNTS_AUTHORIZATION_URL', nextEndpoint);
    resetRuntimeConfigForTests();
    await expect(HomeserverService.completeRedirectAuthFlow('original')).rejects.toMatchObject({
      code: AuthErrorCode.INVALID_TOKEN,
    });
    expect(location.href).toBe(callback);
    expect(relay.exchanges).toHaveLength(0);
  });

  it.each([
    [launch, 'login'],
    [localLaunch, null],
  ] as const)('requests a fresh login only at the original endpoint after expiry: %s', async (retryLaunch, prompt) => {
    const relay = createRelayFixture('Grant expired');
    vi.stubGlobal('fetch', relay.fetch);
    await approve();
    await expect(HomeserverService.completeRedirectAuthFlow('original')).rejects.toMatchObject({
      code: AuthErrorCode.SESSION_EXPIRED,
    });
    expect(location.hash).toBe('');
    location.href = retryLaunch;
    const retry = await HomeserverService.startRedirectAuthFlow('original', returnTo);
    expect(new URL(retry).searchParams.get('prompt')).toBe(prompt);
  });

  it.each([
    { reason: 'insecure protocol', changes: { protocol: 'http:' } },
    { reason: 'wrong path', changes: { pathname: '/sign-in' } },
    { reason: 'unexpected query', changes: { search: '?returnTo=/shop' } },
    { reason: 'wrong state', changes: { hash: 'error=cancelled&state=other' } },
    { reason: 'missing fragment', changes: { hash: '' } },
    { reason: 'stale generation', changes: {}, generation: 'new' },
  ])('rejects a callback before exchange ($reason)', async ({ changes, generation = 'original' }) => {
    const url = await HomeserverService.startRedirectAuthFlow('original', returnTo);
    const request = ChildGrantRequest.parse(url, getAuthClientId(), callback);
    location.href = request.declinedUrl('cancelled');
    Object.assign(location, changes);
    const path = location.pathname;

    await expect(HomeserverService.completeRedirectAuthFlow(generation)).rejects.toMatchObject({
      code: AuthErrorCode.INVALID_TOKEN,
    });
    expect(location.pathname).toBe(path);
    expect(location.search).toBe('');
    expect(location.hash).toBe('');
    expect((await new Pubky().redirectAuthFlow(callback))?.status).toBe('awaitingCallback');
  });

  it.each([
    ['cancelled', { name: 'AuthFlowCanceled' }],
    ['access_denied', { code: AuthErrorCode.FORBIDDEN }],
    ['insufficient_permissions', { name: 'AuthApprovalMismatch', reason: 'capabilities' }],
  ] as const)('handles %s without a session', async (reason, expected) => {
    const url = await HomeserverService.startRedirectAuthFlow('', null);
    const request = ChildGrantRequest.parse(url, getAuthClientId(), callback);
    location.href = request.declinedUrl(reason);
    await expect(HomeserverService.completeRedirectAuthFlow('')).rejects.toMatchObject(expected);
    expect(location.hash).toBe('');
    expect(await new Pubky().browserSessionStore.list()).toEqual([]);
  });
});

describe('pending grant recovery after page storage is lost (real SDK)', () => {
  it('exchanges an uninterrupted approval using a real signer and a verified delegated PoP', async () => {
    const relay = createRelayFixture();
    vi.stubGlobal('fetch', relay.fetch);
    const sdk = new Pubky();
    const flow = await GrantFlowService.start(sdk, {
      purpose: 'signin',
      capabilities: APP_CAPABILITIES,
      generation: '',
      fresh: true,
    });
    const signer = sdk.signer(Keypair.fromSecret(new Uint8Array(32)));
    try {
      await signer.approveAuthRequest(flow.authorizationUrl);
      const session = await flow.awaitApproval;
      try {
        expect(session.info.publicKey.z32()).toBe(USER);
        expect(relay.exchanges).toHaveLength(1);
        flow.completeAuthFlow?.();
      } finally {
        session.free();
      }
    } finally {
      flow.cancelAuthFlow();
      signer.free();
    }
  });

  it('uses the same relay channel and delegated key to consume an approval queued while the page was gone', async () => {
    const relay = createRelayFixture();
    vi.stubGlobal('fetch', relay.fetch);
    const sdk = new Pubky();
    const request: GrantFlowRequest = { purpose: 'signin', capabilities: APP_CAPABILITIES, generation: '' };
    const original = await GrantFlowService.start(sdk, { ...request, fresh: true });
    // Recreating the page invalidates the first caller; observe its cancellation rather than leaking a rejection.
    const oldOutcome = original.awaitApproval.catch(() => null);
    let resumed: Awaited<ReturnType<typeof GrantFlowService.start>> | undefined;
    const signer = sdk.signer(Keypair.fromSecret(new Uint8Array(32)));
    try {
      const originalUrl = new URL(original.authorizationUrl);
      expect(originalUrl.searchParams.get('cpk')).toBeTruthy();
      expect(JSON.parse(sessionStorage.getItem('pubky-app-pending-grant-v1') ?? 'null').mode).toBe('delegated');
      await vi.waitFor(() => expect(relay.requests.filter(({ method }) => method === 'GET')).toHaveLength(1));
      const originalChannel = relay.requests[0].url;
      // Release the real SDK listener without executing the user-cancel cleanup, as on a hidden iOS page.
      setVisibility('hidden');
      await vi.waitFor(() => expect(relay.requests[0].aborted).toBe(true));
      sessionStorage.clear();
      expect(sessionStorage.length).toBe(0);

      // One real signer approval; it remains queued until the recreated App can find its original channel.
      await signer.approveAuthRequest(original.authorizationUrl);
      expect(relay.queued.has(originalChannel)).toBe(true);
      resumed = await GrantFlowService.start(new Pubky(), request);
      const outcome = resumed.awaitApproval;
      void outcome.catch(() => undefined);
      expect(resumed.authorizationUrl).toBe(original.authorizationUrl);
      setVisibility('visible');
      const session = await outcome;
      try {
        const info = await session.grant?.sessionInfo();
        expect(info?.clientId).toBe(getAuthClientId());
        expect(session.info.publicKey.z32()).toBe(USER);
        expect(relay.requests.filter(({ method }) => method === 'POST')).toHaveLength(2);
        expect(relay.requests.filter(({ method, url }) => method === 'GET' && url.includes('/inbox/'))).toEqual([
          expect.objectContaining({ url: originalChannel, aborted: true }),
          expect.objectContaining({ url: originalChannel }),
        ]);
        expect(relay.exchanges).toHaveLength(1);
        expect(decodeClaims(relay.exchanges[0].grant).cnf).toBe(originalUrl.searchParams.get('cpk'));
        expect(relay.queued.size).toBe(0);
        resumed.completeAuthFlow?.();
      } finally {
        session.free();
      }
    } finally {
      resumed?.cancelAuthFlow();
      original.cancelAuthFlow();
      setVisibility('visible');
      await oldOutcome;
      signer.free();
    }
  }, 10_000);
});

describe('the homeserver rejects the approval proof (real SDK)', () => {
  it.each([
    ['Invalid PoP proof: PoP timestamp out of range', AuthErrorCode.DEVICE_CLOCK_SKEW],
    ['PoP nonce already used', AuthErrorCode.SESSION_EXPIRED],
  ])('maps a 401 with %s to %s', async (reason, code) => {
    const relay = createRelayFixture(reason);
    vi.stubGlobal('fetch', relay.fetch);
    const sdk = new Pubky();
    const flow = await GrantFlowService.start(sdk, {
      purpose: 'signin',
      capabilities: APP_CAPABILITIES,
      generation: '',
      fresh: true,
    });
    const signer = sdk.signer(Keypair.fromSecret(new Uint8Array(32)));
    try {
      await signer.approveAuthRequest(flow.authorizationUrl);
      await expect(flow.awaitApproval).rejects.toMatchObject({ code, operation: 'awaitApproval' });
      expect(relay.exchanges).toHaveLength(1);
    } finally {
      flow.cancelAuthFlow();
      signer.free();
    }
  });
});

describe('an approval from another key on a link that names the signer (real SDK)', () => {
  it('rejects as an approval mismatch, not an expired session, and drops the pending flow', async () => {
    const relay = createRelayFixture();
    vi.stubGlobal('fetch', relay.fetch);
    const sdk = new Pubky();
    const flow = await GrantFlowService.start(sdk, {
      purpose: 'signin',
      capabilities: APP_CAPABILITIES,
      generation: '',
      fresh: true,
      expectedSigner: USER,
    });
    expect(sessionStorage.getItem('pubky-app-pending-grant-v1')).not.toBeNull();
    // An older Ring or Bitkit ignores `spk` and approves with the key it holds; a current signer refuses the link.
    const unhinted = flow.authorizationUrl.replace(/([?&])spk=[^&]*(&|$)/, (_, lead: string, tail: string) =>
      tail ? lead : '',
    );
    expect(unhinted).not.toBe(flow.authorizationUrl);
    expect(unhinted).not.toContain('spk=');
    const signer = sdk.signer(Keypair.fromSecret(new Uint8Array(32).fill(1)));
    try {
      await signer.approveAuthRequest(unhinted);
      const error = await flow.awaitApproval.then(
        () => null,
        (rejection: unknown) => rejection,
      );
      expect(isAuthApprovalMismatchError(error)).toBe(true);
      expect(relay.exchanges).toHaveLength(0);
      expect(sessionStorage.getItem('pubky-app-pending-grant-v1')).toBeNull();
    } finally {
      flow.cancelAuthFlow();
      signer.free();
    }
  });
});
