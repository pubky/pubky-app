import { webcrypto } from 'node:crypto';
import { type GrantSession, Pubky, verifyCustomGrantPop } from '@synonymdev/pubky';
import { Pulse } from '@synonymdev/pubky-pulse-web';
import { fakeOwner } from 'pubky-social-specs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAuthClientId } from '@/config/auth';
import type { SessionReference } from '@/libs/auth/session.types';
import { Logger } from '@/libs/logger/logger';
import { captureAppError } from '@/libs/observability/sentry';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { mockSession } from '@/test-utils/pubky';
import { asOpaque } from '@/test-utils/type-assertions';
import { createTestWebLocks } from '@/test-utils/web-locks';
import grantAuth015 from './grant-auth-0.15.fixture.json';
import { HomeserverService } from './homeserver';

vi.mock('@/libs/observability/sentry', () => ({ captureAppError: vi.fn() }));

const ALICE = fakeOwner(1);
const BOB = fakeOwner(2);
const DATA = { aud: 'pubky-moderation', method: 'GET', path: '/v1/decisions' };
/** Matches pubky-moderation's `decisions::auth::is_compact_jws` (three non-empty base64url segments). */
const COMPACT_JWS_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

const sessionFor = (pubky: string, createCustomPop = vi.fn()) =>
  mockSession({
    info: asOpaque({ publicKey: { z32: () => pubky }, capabilities: ['/:rw'] }),
    grant: asOpaque<GrantSession>({ createCustomPop }),
  });

describe('HomeserverService.createCustomPop', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  let errorLog: ReturnType<typeof vi.spyOn>;
  let pulseCapture: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState(authInitialState);
    warn = vi.spyOn(Logger, 'warn').mockImplementation(() => {});
    errorLog = vi.spyOn(Logger, 'error').mockImplementation(() => {});
    pulseCapture = vi.spyOn(Pulse, 'captureException').mockImplementation(() => {});
  });

  afterEach(() => {
    useAuthStore.setState(authInitialState);
    vi.restoreAllMocks();
  });

  it('is null when nobody is signed in', async () => {
    await expect(HomeserverService.createCustomPop(DATA, { pubky: ALICE })).resolves.toBeNull();
  });

  it('is null for a session that has no grant, such as a restored cookie session', async () => {
    useAuthStore.setState({
      currentUserPubky: ALICE,
      generation: 'gen-1',
      session: mockSession({
        info: asOpaque({ publicKey: { z32: () => ALICE }, capabilities: ['/:rw'] }),
        grant: undefined,
      }),
    });

    await expect(HomeserverService.createCustomPop(DATA, { pubky: ALICE, generation: 'gen-1' })).resolves.toBeNull();
  });

  it('refuses to sign when logging out, when pubky mismatches store/session, or when generation mismatches', async () => {
    const createCustomPop = vi.fn().mockResolvedValue({ grant: 'aaa.bbb.ccc', pop: 'ddd.eee.fff' });

    // Logging out
    useAuthStore.setState({
      currentUserPubky: ALICE,
      generation: 'gen-1',
      isLoggingOut: true,
      session: sessionFor(ALICE, createCustomPop),
    });
    await expect(HomeserverService.createCustomPop(DATA, { pubky: ALICE, generation: 'gen-1' })).resolves.toBeNull();

    // Store pubky differs from expected pubky
    useAuthStore.setState({
      currentUserPubky: BOB,
      generation: 'gen-1',
      isLoggingOut: false,
      session: sessionFor(BOB, createCustomPop),
    });
    await expect(HomeserverService.createCustomPop(DATA, { pubky: ALICE, generation: 'gen-1' })).resolves.toBeNull();

    // Session's cryptographic key differs from expected pubky even if store.currentUserPubky matches
    useAuthStore.setState({
      currentUserPubky: ALICE,
      generation: 'gen-1',
      isLoggingOut: false,
      session: sessionFor(BOB, createCustomPop),
    });
    await expect(HomeserverService.createCustomPop(DATA, { pubky: ALICE, generation: 'gen-1' })).resolves.toBeNull();

    // Generation mismatch
    useAuthStore.setState({
      currentUserPubky: ALICE,
      generation: 'gen-2',
      isLoggingOut: false,
      session: sessionFor(ALICE, createCustomPop),
    });
    await expect(HomeserverService.createCustomPop(DATA, { pubky: ALICE, generation: 'gen-1' })).resolves.toBeNull();

    expect(createCustomPop).not.toHaveBeenCalled();
  });

  it('discards credentials if the session or logout state changes while signing', async () => {
    let finish!: (value: { grant: string; pop: string }) => void;
    const createCustomPop = vi.fn().mockReturnValue(
      new Promise<{ grant: string; pop: string }>((resolve) => {
        finish = resolve;
      }),
    );
    useAuthStore.setState({
      currentUserPubky: ALICE,
      generation: 'gen-1',
      isLoggingOut: false,
      session: sessionFor(ALICE, createCustomPop),
    });

    const pending = HomeserverService.createCustomPop(DATA, { pubky: ALICE, generation: 'gen-1' });
    useAuthStore.setState({ currentUserPubky: BOB, generation: 'gen-2', session: sessionFor(BOB) });
    finish({ grant: 'aaa.bbb.ccc', pop: 'ddd.eee.fff' });

    await expect(pending).resolves.toBeNull();
  });

  it('signs the given data with the matching grant session and returns the grant and proof', async () => {
    const createCustomPop = vi.fn().mockResolvedValue({ grant: 'aaa.bbb.ccc', pop: 'ddd.eee.fff' });
    useAuthStore.setState({
      currentUserPubky: ALICE,
      generation: 'gen-1',
      isLoggingOut: false,
      session: sessionFor(ALICE, createCustomPop),
    });

    await expect(HomeserverService.createCustomPop(DATA, { pubky: ALICE, generation: 'gen-1' })).resolves.toEqual({
      grant: 'aaa.bbb.ccc',
      pop: 'ddd.eee.fff',
    });
    expect(createCustomPop).toHaveBeenCalledWith(DATA);
  });

  it('returns null without reporting to Sentry or Pulse and logs only the error name when signing fails', async () => {
    const createCustomPop = vi.fn().mockRejectedValue(new TypeError('grant expired secret-token-aaa.bbb.ccc'));
    useAuthStore.setState({
      currentUserPubky: ALICE,
      generation: 'gen-1',
      isLoggingOut: false,
      session: sessionFor(ALICE, createCustomPop),
    });

    await expect(HomeserverService.createCustomPop(DATA, { pubky: ALICE, generation: 'gen-1' })).resolves.toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('[HomeserverService:createCustomPop] failed', { name: 'TypeError' });
    expect(errorLog).not.toHaveBeenCalled();
    expect(captureAppError).not.toHaveBeenCalled();
    expect(pulseCapture).not.toHaveBeenCalled();
  });
});

describe('HomeserverService.createCustomPop (pinned SDK 0.18.0 contract)', () => {
  const USER = '8pinxxgqs41n4aididenw5apqp1urfmzdztr8jt4abrkdn435ewo';
  const HOMESERVER_ORIGIN = 'https://legacy-cookie.test';
  const routingPackets: Record<string, string> = {
    [USER]:
      'XTDocF4Xf6HpVOBIowal9ggCGKv383XHTY9OHqmQRvRPd+0uJDBTxrKwIUzoaERgl/4+DWme0M3YTe3XfM1wBAAGZRcomIAAAACAAAAAAAEAAAAABl9wdWJreTQ4cGlueHhncXM0MW40YWlkaWRlbnc1YXBxcDF1cmZtemR6dHI4anQ0YWJya2RuNDM1ZXdvAABBAAEAAA4QADgAADR0a3JxOHptd2I4YTNtOWsxNWNzdTNxMTdxbWZncW5wOWRza2JyZzl1cTFyeWRweXhwN3F5AA==',
    tkrq8zmwb8a3m9k15csu3q17qmfgqnp9dskbrg9uq1rydpyxp7qy:
      'FSgcCvQf4IDHyAtpTkQvSSCN3RsLYv7QC1vNT3qOf9nhNFbL89xLKYGT7LAfAeBLX723CTWU1v5jzB2PCWZnDwAGZRcomIAAAACAAAAAAAEAAAAANHRrcnE4em13YjhhM205azE1Y3N1M3ExN3FtZmdxbnA5ZHNrYnJnOXVxMXJ5ZHB5eHA3cXkAAEEAAQAADhAAFgABDWxlZ2FjeS1jb29raWUEdGVzdAA=',
  };
  const stored = grantAuth015.local.storedSession;
  const NOW_MS = (stored.sharedSession.response.session.token_expires_at - 3_600) * 1_000;
  const reference: SessionReference = {
    kind: 'grant',
    sessionStoreId: stored.id,
    grantId: stored.grantId,
    clientId: getAuthClientId(),
    grantExpiresAt: stored.grantExpiresAt,
    tokenExpiresAt: stored.sharedSession.response.session.token_expires_at,
  };

  beforeEach(async () => {
    vi.stubGlobal('crypto', webcrypto);
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('navigator', { locks: createTestWebLocks() });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW_MS);
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const raw = input instanceof Request ? input : new Request(input, init);
      const url = new URL(raw.url);
      const respond = (response: Response) => Object.defineProperty(response, 'url', { value: raw.url });
      const packet = routingPackets[url.pathname.slice(1)];
      if (packet) return respond(new Response(Buffer.from(packet, 'base64')));
      if (url.origin === HOMESERVER_ORIGIN && url.pathname === '/auth/grant/session' && raw.method === 'GET') {
        return respond(
          new Response(JSON.stringify(stored.sharedSession.response.session), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        );
      }
      return respond(new Response('unexpected', { status: 501 }));
    });
    expect(await new Pubky().browserSessionStore.isAvailable()).toBe(true);
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('pubky-auth');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('storedSessions', 'readwrite');
        tx.objectStore('storedSessions').put(stored);
        tx.oncomplete = () => resolve();
        tx.onerror = tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
    const session = await HomeserverService.restoreReference(reference);
    useAuthStore.setState({
      session,
      currentUserPubky: USER,
      generation: 'gen-contract',
      isLoggingOut: false,
      sessionReference: reference,
      restoreStatus: 'ready',
    });
  });

  afterEach(() => {
    useAuthStore.setState(authInitialState);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('mints three-segment compact-JWS credentials that verify offline with the exact signed data', async () => {
    const credentials = await HomeserverService.createCustomPop(DATA, { pubky: USER, generation: 'gen-contract' });

    expect(credentials).not.toBeNull();
    if (!credentials) return;
    expect(credentials.grant).toMatch(COMPACT_JWS_PATTERN);
    expect(credentials.pop).toMatch(COMPACT_JWS_PATTERN);

    const verified = verifyCustomGrantPop(credentials);
    expect(verified.identity).toBe(USER);
    expect(verified.data).toEqual(DATA);
    expect(verified.grantClaims.client_id).toBe(stored.clientId);
  });
});
