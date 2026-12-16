import { webcrypto } from 'node:crypto';
import { setImmediate } from 'node:timers';
import type { Keypair, PublicKey, Session } from '@synonymdev/pubky';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDefaultHttpRelay } from '@/config/network';
import { AppError } from '@/libs/error/error';
import {
  AuthErrorCode,
  ClientErrorCode,
  DatabaseErrorCode,
  NetworkErrorCode,
  ServerErrorCode,
  TimeoutErrorCode,
  ValidationErrorCode,
} from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { isRetryable } from '@/libs/error/error.utils';
import { HttpMethod } from '@/libs/http/http.types';
import { Logger } from '@/libs/logger/logger';
import { HOMESERVER_EVENT_STREAM_SUBSCRIBE_OPERATION } from '@/libs/observability/sentry.constants';
import { shouldDropAppErrorFromSentry } from '@/libs/observability/sentry.utils';
import { mockGrantReference } from '@/test-utils/pubky';
import { asOpaque } from '@/test-utils/type-assertions';
import { createTestWebLocks } from '@/test-utils/web-locks';

// =============================================================================
// HOISTED MOCKS - Must be hoisted to run before module imports
// =============================================================================

const mockState = vi.hoisted(() => ({
  captureAppError: vi.fn(),
  // Signer methods
  // Session methods
  sessionSignout: vi.fn(),
  // Session storage
  sessionStorageGet: vi.fn(),
  sessionStorageExists: vi.fn(),
  sessionStoragePutJson: vi.fn(),
  sessionStoragePutBytes: vi.fn(),
  sessionStorageDelete: vi.fn(),
  sessionStorageList: vi.fn(),
  // Client methods
  clientFetch: vi.fn(),
  // Public storage
  publicStorageGet: vi.fn(),
  publicStorageExists: vi.fn(),
  publicStorageList: vi.fn(),
  // Pubky methods
  getHomeserverOf: vi.fn(),
  sessionStoreAvailable: vi.fn().mockResolvedValue(true),
  saveGrant: vi.fn(),
  restoreGrant: vi.fn(),
  restoreLegacy: vi.fn(),
  removeGrant: vi.fn(),
  listGrants: vi.fn(),
  startGrantAuthFlow: vi.fn(),
  resumeGrantAuthFlow: vi.fn(),
  resumeDelegatedGrantAuthFlow: vi.fn(),
  authFlowKindSignin: vi.fn(),
  // Auth store session
  currentSession: null as Session | null,
  generation: 'active-generation',
  restoreStatus: 'ready',
}));

vi.mock('@/libs/observability/sentry', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/libs/observability/sentry')>()),
  captureAppError: mockState.captureAppError,
}));

// Mock global fetch for generateSignupToken tests (calls /api/dev/signup-token)
const mockFetch = vi.fn();
global.fetch = mockFetch;

// Mock Logger to suppress console output during tests
vi.mock('@/libs/logger/logger', () => ({
  Logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock useAuthStore to provide session
vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: {
    getState: () => ({
      session: mockState.currentSession,
      generation: mockState.generation,
      restoreStatus: mockState.restoreStatus,
      sessionReference: { sessionStoreId: 'active-record' },
      selectSession: () => {
        // Access mockState.currentSession at call time, not at mock creation time
        return mockState.currentSession;
      },
    }),
  },
}));

// =============================================================================
// MOCK @synonymdev/pubky MODULE
// =============================================================================

vi.mock('@synonymdev/pubky', () => {
  const createMockPubkyInstance = () => ({
    restoreSession: (...args: unknown[]) => mockState.restoreLegacy(...args),
    browserSessionStore: {
      isAvailable: mockState.sessionStoreAvailable,
      save: mockState.saveGrant,
      restore: mockState.restoreGrant,
      remove: mockState.removeGrant,
      list: mockState.listGrants,
    },
    getHomeserverOf: (...args: unknown[]) => mockState.getHomeserverOf(...args),
    startGrantAuthFlow: (...args: unknown[]) => mockState.startGrantAuthFlow(...args),
    resumeGrantAuthFlow: (...args: unknown[]) => mockState.resumeGrantAuthFlow(...args),
    resumeDelegatedGrantAuthFlow: (...args: unknown[]) => mockState.resumeDelegatedGrantAuthFlow(...args),
    client: {
      fetch: (...args: unknown[]) => mockState.clientFetch(...args),
    },
    publicStorage: {
      get: (...args: unknown[]) => mockState.publicStorageGet(...args),
      exists: (...args: unknown[]) => mockState.publicStorageExists(...args),
      list: (...args: unknown[]) => mockState.publicStorageList(...args),
    },
  });

  const MockPubky = vi.fn().mockImplementation(createMockPubkyInstance);
  // @ts-expect-error - Adding static testnet method
  MockPubky.testnet = vi.fn().mockImplementation(createMockPubkyInstance);

  return {
    Pubky: MockPubky,
    PublicKey: {
      from: vi.fn().mockReturnValue({
        z32: () => 'homeserver-public-key-z32',
      }),
    },
    Keypair: {
      random: vi.fn(),
      fromSecret: vi.fn(),
    },
    AuthFlowKind: {
      signin: () => mockState.authFlowKindSignin(),
      signup: vi.fn(() => ({ type: 'signup' })),
    },
    resolvePubky: vi.fn((url: string) => url.replace('pubky://', 'https://')),
  };
});

// =============================================================================
// HELPER FACTORIES
// =============================================================================

/**
 * Creates a mock Session object
 */
const createMockSession = (): Session =>
  asOpaque<Session>({
    info: {
      publicKey: {
        z32: () => 'user',
      },
    },
    storage: {
      get: (...args: unknown[]) => mockState.sessionStorageGet(...args),
      exists: (...args: unknown[]) => mockState.sessionStorageExists(...args),
      putJson: (...args: unknown[]) => mockState.sessionStoragePutJson(...args),
      putBytes: (...args: unknown[]) => mockState.sessionStoragePutBytes(...args),
      delete: (...args: unknown[]) => mockState.sessionStorageDelete(...args),
      list: (...args: unknown[]) => mockState.sessionStorageList(...args),
    },
    signout: (...args: unknown[]) => mockState.sessionSignout(...args),
  });

/**
 * Creates a mock Keypair
 */
const createMockKeypair = (): Keypair =>
  asOpaque<Keypair>({
    publicKey: {
      z32: () => 'test-public-key-z32',
    } as PublicKey,
    secret: vi.fn(() => new Uint8Array(32).fill(1)),
  });

/**
 * Temporarily declare a staging deploy (PUBKY_RUNTIME_ENV=staging) and point
 * runtime config at canonical staging homeserver values.
 */
async function withStagingHomeserverEnv(
  run: () => Promise<void>,
  { keepTestHomeserver = false }: { keepTestHomeserver?: boolean } = {},
): Promise<void> {
  const { resetRuntimeConfigForTests } = await import('@/libs/runtime-config/runtime-config');
  const { NETWORK_RUNTIME_DEFAULTS } = await import('@/libs/runtime-config/runtime-config.schema');

  const previousDeployEnv = process.env.PUBKY_RUNTIME_ENV;
  const previousHomeserver = process.env.PUBKY_RUNTIME_HOMESERVER;
  const previousHomeserverUrl = process.env.PUBKY_RUNTIME_HOMESERVER_URL;
  process.env.PUBKY_RUNTIME_ENV = 'staging';
  if (!keepTestHomeserver) {
    process.env.PUBKY_RUNTIME_HOMESERVER = NETWORK_RUNTIME_DEFAULTS.homeserver;
    process.env.PUBKY_RUNTIME_HOMESERVER_URL = NETWORK_RUNTIME_DEFAULTS.homeserverUrl;
  }
  resetRuntimeConfigForTests();

  try {
    await run();
  } finally {
    process.env.PUBKY_RUNTIME_ENV = previousDeployEnv;
    process.env.PUBKY_RUNTIME_HOMESERVER = previousHomeserver;
    process.env.PUBKY_RUNTIME_HOMESERVER_URL = previousHomeserverUrl;
    resetRuntimeConfigForTests();
  }
}

// =============================================================================
// TEST SUITE
// =============================================================================

describe('HomeserverService', () => {
  let HomeserverService: typeof import('@/services/homeserver/homeserver').HomeserverService;

  beforeEach(async () => {
    // Reset all mocks
    vi.clearAllMocks();
    mockFetch.mockReset();
    mockState.currentSession = null;

    // Setup default successful behaviors
    vi.stubGlobal('crypto', webcrypto);
    vi.stubGlobal('setImmediate', setImmediate);
    vi.stubGlobal('indexedDB', new IDBFactory());
    Object.defineProperty(navigator, 'locks', { configurable: true, value: createTestWebLocks() });
    localStorage.clear();
    sessionStorage.clear();
    mockState.restoreGrant.mockResolvedValue(createMockSession());
    mockState.clientFetch.mockResolvedValue(new Response('{}', { status: 200 }));
    mockState.publicStorageGet.mockResolvedValue(new Response('{}', { status: 200 }));
    mockState.publicStorageExists.mockResolvedValue(true);
    mockState.publicStorageList.mockResolvedValue([]);
    mockState.getHomeserverOf.mockResolvedValue('https://test-homeserver.com');
    mockState.sessionSignout.mockResolvedValue(undefined);
    mockState.sessionStorageGet.mockResolvedValue(new Response('{}', { status: 200 }));
    mockState.sessionStorageExists.mockResolvedValue(true);
    mockState.sessionStoragePutJson.mockResolvedValue(undefined);
    mockState.sessionStoragePutBytes.mockResolvedValue(undefined);
    mockState.sessionStorageDelete.mockResolvedValue(undefined);
    mockState.sessionStorageList.mockResolvedValue([]);
    mockState.startGrantAuthFlow.mockReturnValue({
      saveLocal: () => 'saved-local',
      saveDelegated: () => 'saved-delegated',
      authorizationUrl: 'https://auth.example.com/authorize',
      tryPollOnce: vi.fn().mockResolvedValue(createMockSession()),
      free: vi.fn(),
    });
    mockState.authFlowKindSignin.mockReturnValue('signin-kind');

    // Reset module cache and re-import
    vi.resetModules();
    ({ HomeserverService } = await import('@/services/homeserver/homeserver'));
  });

  afterEach(async () => {
    const { GrantFlowService } = await import('./grant-flow');
    GrantFlowService.clear();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'locks');
  });

  // ===========================================================================
  // API SURFACE
  // ===========================================================================

  describe('API Surface', () => {
    it('should expose the expected public API', () => {
      expect(HomeserverService).toBeDefined();

      const expectedMethods = [
        'verifySignupToken',
        'logout',
        'startGrantFlow',
        'request',
        'putBlob',
        'list',
        'delete',
        'deleteIdempotent',
        'get',
        'exists',
        'generateSignupToken',
        'restoreReference',
        'subscribeUserEventStream',
      ] as const;

      expectedMethods.forEach((method) => {
        expect(typeof HomeserverService[method]).toBe('function');
      });
    });
  });

  // ===========================================================================
  // AUTHENTICATION
  // ===========================================================================

  describe('Authentication', () => {
    describe('verifySignupToken', () => {
      it('should return valid when the homeserver responds with status valid', async () => {
        mockState.clientFetch.mockResolvedValue(new Response(JSON.stringify({ status: 'valid' }), { status: 200 }));

        const result = await HomeserverService.verifySignupToken('YVB2-YFRN-GDY0');

        expect(result).toBe('valid');
        expect(mockState.clientFetch).toHaveBeenCalledWith(expect.stringContaining('/signup_tokens/YVB2-YFRN-GDY0'), {
          method: HttpMethod.GET,
          credentials: 'omit',
        });
      });

      it('should return used when the homeserver responds with status used', async () => {
        mockState.clientFetch.mockResolvedValue(new Response(JSON.stringify({ status: 'used' }), { status: 200 }));

        const result = await HomeserverService.verifySignupToken('YVB2-YFRN-GDY0');

        expect(result).toBe('used');
      });

      it('should return invalid when the homeserver responds with 404', async () => {
        mockState.clientFetch.mockResolvedValue(new Response(null, { status: 404 }));

        const result = await HomeserverService.verifySignupToken('BADC-0DE0-0000');

        expect(result).toBe('invalid');
      });

      it('should return invalid when the homeserver responds with an unexpected payload', async () => {
        mockState.clientFetch.mockResolvedValue(new Response(JSON.stringify({ status: 'unknown' }), { status: 200 }));

        const result = await HomeserverService.verifySignupToken('BADC-0DE0-0000');

        expect(result).toBe('invalid');
      });

      it('should rethrow when the homeserver cannot be reached', async () => {
        mockState.clientFetch.mockRejectedValue(new Error('network error'));

        await expect(HomeserverService.verifySignupToken('YVB2-YFRN-GDY0')).rejects.toThrow('network error');
      });

      it('should URL-encode the signup token', async () => {
        mockState.clientFetch.mockResolvedValue(new Response(JSON.stringify({ status: 'valid' }), { status: 200 }));

        await HomeserverService.verifySignupToken('AB CD/EF');

        expect(mockState.clientFetch).toHaveBeenCalledWith(expect.stringContaining('/signup_tokens/AB%20CD%2FEF'), {
          method: HttpMethod.GET,
          credentials: 'omit',
        });
      });
    });

    describe('assertUserHomeserverAllowed', () => {
      it('should skip homeserver resolution when the deploy is not staging', async () => {
        const keypair = createMockKeypair();

        await HomeserverService.assertUserHomeserverAllowed({ publicKey: keypair.publicKey });

        expect(mockState.getHomeserverOf).not.toHaveBeenCalled();
      });

      it('should reject mismatched homeserver on staging', async () => {
        await withStagingHomeserverEnv(async () => {
          const keypair = createMockKeypair();
          mockState.getHomeserverOf.mockResolvedValue({
            z32: () => 'prod-homeserver-public-key-z32',
          });

          await expect(
            HomeserverService.assertUserHomeserverAllowed({ publicKey: keypair.publicKey }),
          ).rejects.toMatchObject({
            category: ErrorCategory.Auth,
            code: AuthErrorCode.WRONG_ENVIRONMENT_HOMESERVER,
          });
          expect(mockState.getHomeserverOf).toHaveBeenCalledWith(keypair.publicKey);
        });
      });

      it('should reject an absent homeserver record on staging', async () => {
        // Absence cannot prove the key belongs to this deploy — it is rejected
        // like a mismatch (deterministic, non-retryable) rather than surfaced
        // as a transient server error.
        await withStagingHomeserverEnv(async () => {
          const keypair = createMockKeypair();
          mockState.getHomeserverOf.mockResolvedValue(null);

          await expect(
            HomeserverService.assertUserHomeserverAllowed({ publicKey: keypair.publicKey }),
          ).rejects.toMatchObject({
            category: ErrorCategory.Auth,
            code: AuthErrorCode.WRONG_ENVIRONMENT_HOMESERVER,
          });
        });
      });

      it('should surface a failed homeserver resolution on staging as a server error', async () => {
        await withStagingHomeserverEnv(async () => {
          const keypair = createMockKeypair();
          mockState.getHomeserverOf.mockRejectedValue(new Error('PKARR relay unavailable'));

          await expect(
            HomeserverService.assertUserHomeserverAllowed({ publicKey: keypair.publicKey }),
          ).rejects.toMatchObject({
            category: ErrorCategory.Server,
            operation: 'resolveHomeserverRecord',
          });
        });
      });

      it('should surface an SDK PkarrError on staging as retryable, not WRONG_ENVIRONMENT_HOMESERVER', async () => {
        await withStagingHomeserverEnv(async () => {
          const keypair = createMockKeypair();
          mockState.getHomeserverOf.mockRejectedValue({ name: 'PkarrError', message: 'relay unreachable' });

          // The session-restore loop calls the guard directly.
          const guardError = await HomeserverService.assertUserHomeserverAllowed({
            publicKey: keypair.publicKey,
          }).catch((caught: unknown) => caught);
          expect(guardError).toMatchObject({
            category: ErrorCategory.Network,
            code: NetworkErrorCode.CONNECTION_FAILED,
            service: ErrorService.Homeserver,
            operation: 'resolveHomeserverRecord',
          });
          expect(isRetryable(guardError as AppError)).toBe(true);
        });
      });

      it('should allow a key on staging when PKARR homeserver matches configured homeserver', async () => {
        await withStagingHomeserverEnv(async () => {
          const { NETWORK_RUNTIME_DEFAULTS } = await import('@/libs/runtime-config/runtime-config.schema');
          const keypair = createMockKeypair();
          mockState.getHomeserverOf.mockResolvedValue({
            z32: () => NETWORK_RUNTIME_DEFAULTS.homeserver,
          });

          await expect(
            HomeserverService.assertUserHomeserverAllowed({ publicKey: keypair.publicKey }),
          ).resolves.toBeUndefined();
        });
      });

      it('should keep the staging guard active when homeserver config drifts from the canonical defaults', async () => {
        // Regression: the guard is driven by the declared PUBKY_RUNTIME_ENV, not
        // by config equality with the compiled-in staging defaults.
        await withStagingHomeserverEnv(
          async () => {
            const keypair = createMockKeypair();
            mockState.getHomeserverOf.mockResolvedValue({
              z32: () => 'prod-homeserver-public-key-z32',
            });

            await expect(
              HomeserverService.assertUserHomeserverAllowed({ publicKey: keypair.publicKey }),
            ).rejects.toMatchObject({
              category: ErrorCategory.Auth,
              code: AuthErrorCode.WRONG_ENVIRONMENT_HOMESERVER,
            });
          },
          { keepTestHomeserver: true },
        );
      });
    });

    describe('restoreReference', () => {
      it('should forward the saved record ID to the SDK and return the restored session', async () => {
        const expectedSession = createMockSession();
        mockState.restoreGrant.mockResolvedValue(expectedSession);

        const result = await HomeserverService.restoreReference(mockGrantReference());

        expect(mockState.restoreGrant).toHaveBeenCalledWith('test-grant');
        expect(result).toBe(expectedSession);
      });

      it('should map an SDK AuthenticationError to SESSION_EXPIRED', async () => {
        mockState.restoreGrant.mockRejectedValue({ name: 'AuthenticationError', message: 'Session expired' });

        await expect(HomeserverService.restoreReference(mockGrantReference())).rejects.toMatchObject({
          category: ErrorCategory.Auth,
          code: AuthErrorCode.SESSION_EXPIRED,
          service: ErrorService.Homeserver,
          operation: 'restoreGrant',
        });
      });

      it('should map an SDK PkarrError to a retryable Network error tagged restoreGrant', async () => {
        mockState.restoreGrant.mockRejectedValue({ name: 'PkarrError', message: 'relay unreachable' });

        const error = await HomeserverService.restoreReference(mockGrantReference()).catch((caught: unknown) => caught);

        expect(error).toMatchObject({
          category: ErrorCategory.Network,
          code: NetworkErrorCode.CONNECTION_FAILED,
          service: ErrorService.Homeserver,
          operation: 'restoreGrant',
        });
        expect(isRetryable(error as AppError)).toBe(true);
      });

      it('should map a plain Error to a Server error', async () => {
        mockState.restoreGrant.mockRejectedValue(new Error('boom'));

        await expect(HomeserverService.restoreReference(mockGrantReference())).rejects.toMatchObject({
          category: ErrorCategory.Server,
          code: ServerErrorCode.INTERNAL_ERROR,
          operation: 'restoreGrant',
        });
      });
    });

    describe('logout', () => {
      it('revokes the ambient cookie using only the public identity and no bearer', async () => {
        mockState.clientFetch.mockResolvedValue(new Response(null, { status: 204 }));
        await HomeserverService.logoutLegacyCookie('public-account');
        expect(mockState.clientFetch).toHaveBeenCalledExactlyOnceWith(
          'https://_pubky.homeserver-public-key-z32/session',
          { method: HttpMethod.DELETE, credentials: 'include' },
        );
        expect(mockState.restoreGrant).not.toHaveBeenCalled();
        expect(mockState.sessionSignout).not.toHaveBeenCalled();
      });

      it('reports failed cookie revocation instead of treating an HTTP failure as success', async () => {
        mockState.clientFetch.mockResolvedValue(new Response(null, { status: 503 }));
        await expect(HomeserverService.logoutLegacyCookie('public-account')).rejects.toMatchObject({
          category: ErrorCategory.Server,
        });
      });

      it('should sign out using the Session object', async () => {
        const session = createMockSession();

        await HomeserverService.logout({ session });

        expect(mockState.sessionSignout).toHaveBeenCalledOnce();
      });

      it('should throw error when signout fails', async () => {
        const session = createMockSession();
        mockState.sessionSignout.mockRejectedValue(new Error('Network error'));

        await expect(HomeserverService.logout({ session })).rejects.toMatchObject({
          category: ErrorCategory.Server,
          code: ServerErrorCode.INTERNAL_ERROR,
        });
      });
    });

    describe('startGrantFlow', () => {
      it('should return authorizationUrl and awaitApproval promise', async () => {
        const result = await HomeserverService.startGrantFlow({
          purpose: 'signin',
          capabilities: '/pub/pubky.app/:rw',
          generation: '',
        });

        expect(result).toHaveProperty('authorizationUrl');
        expect(result).toHaveProperty('awaitApproval');
        expect(result).toHaveProperty('cancelAuthFlow');
        expect(typeof result.authorizationUrl).toBe('string');
        expect(result.awaitApproval).toBeInstanceOf(Promise);
      });

      it('should cancel polling before first poll when cancelAuthFlow is called immediately', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        try {
          const tryPollOnce = vi.fn().mockResolvedValue(undefined);
          const free = vi.fn();
          mockState.startGrantAuthFlow.mockReturnValue({
            saveLocal: () => 'saved-local',
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'https://auth.example.com/authorize',
            tryPollOnce,
            free,
          });

          const result = await HomeserverService.startGrantFlow({
            purpose: 'signin',
            capabilities: '/pub/pubky.app/:rw',
            generation: '',
          });
          const approvalPromise = result.awaitApproval;
          const rejection = expect(approvalPromise).rejects.toMatchObject({ name: 'AuthFlowCanceled' });

          result.cancelAuthFlow();
          await vi.runAllTimersAsync();

          await rejection;
          expect(tryPollOnce).not.toHaveBeenCalled();
          expect(free).toHaveBeenCalledTimes(1);
        } finally {
          vi.useRealTimers();
        }
      });

      it.each(['local', 'delegated'] as const)(
        'resumes the %s grant on the same relay channel after returning from Ring',
        async (mode) => {
          vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
          const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
          try {
            const session = createMockSession();
            // The SDK gives up on a flow after a few failed relay requests; polling that flow again never recovers it.
            const transportError = new Error('Request failed: HTTP transport error: error sending request');
            transportError.name = 'RequestError';
            const deadFlow = {
              saveLocal: () => 'saved-local',
              saveDelegated: () => {
                if (mode === 'local') throw new Error('Local flow');
                return 'saved-delegated';
              },
              authorizationUrl: 'https://auth.example.com/authorize',
              tryPollOnce: vi.fn().mockRejectedValueOnce(transportError).mockResolvedValue(undefined),
              free: vi.fn(),
            };
            const resumedFlow = { tryPollOnce: vi.fn().mockResolvedValue(session), free: vi.fn() };
            mockState.startGrantAuthFlow.mockReturnValue(deadFlow);
            const resume =
              mode === 'delegated' ? mockState.resumeDelegatedGrantAuthFlow : mockState.resumeGrantAuthFlow;
            resume.mockReturnValue(resumedFlow);

            const result = await HomeserverService.startGrantFlow({
              purpose: 'signin',
              capabilities: '/pub/pubky.app/:rw',
              generation: '',
            });
            await vi.advanceTimersByTimeAsync(0);
            expect(deadFlow.tryPollOnce).toHaveBeenCalledTimes(1);
            // Still in the background: nothing resumes yet.
            await vi.advanceTimersByTimeAsync(5_000);
            expect(resume).not.toHaveBeenCalled();

            // Back from Pubky Ring: the page becomes visible and reconnects to the same channel.
            visibility.mockReturnValue('visible');
            document.dispatchEvent(new Event('visibilitychange'));
            await vi.advanceTimersByTimeAsync(0);

            await expect(result.awaitApproval).resolves.toBe(session);
            expect(resume).toHaveBeenCalledExactlyOnceWith(`saved-${mode}`);
            expect(deadFlow.free).toHaveBeenCalledOnce();
            expect(resumedFlow.free).toHaveBeenCalledOnce();
          } finally {
            visibility.mockRestore();
            vi.useRealTimers();
          }
        },
      );

      it('settles a cancelled approval at once when the relay poll dropped while the page is hidden', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        try {
          const transportError = new Error('Request failed: HTTP transport error: error sending request');
          transportError.name = 'RequestError';
          mockState.startGrantAuthFlow.mockReturnValue({
            saveLocal: () => 'saved-local',
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'https://auth.example.com/authorize',
            tryPollOnce: vi.fn().mockRejectedValue(transportError),
            free: vi.fn(),
          });

          const result = await HomeserverService.startGrantFlow({
            purpose: 'signin',
            capabilities: '/pub/pubky.app/:rw',
            generation: '',
          });
          let settled = false;
          const outcome = result.awaitApproval.then(
            () => 'resolved',
            (error: Error) => {
              settled = true;
              return error.name;
            },
          );
          await vi.advanceTimersByTimeAsync(0);

          // The page stays in the background: cancelling must not wait for it to become visible.
          result.cancelAuthFlow();
          await vi.advanceTimersByTimeAsync(0);

          expect(settled).toBe(true);
          await expect(outcome).resolves.toBe('AuthFlowCanceled');
          expect(mockState.resumeDelegatedGrantAuthFlow).not.toHaveBeenCalled();
        } finally {
          visibility.mockRestore();
          vi.useRealTimers();
        }
      });

      it('does not resume an abandoned grant when the page becomes visible again', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        try {
          const transportError = Object.assign(new Error('HTTP transport error'), { name: 'RequestError' });
          const free = vi.fn();
          mockState.startGrantAuthFlow.mockReturnValue({
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'pubkyauth://abandoned',
            tryPollOnce: vi.fn().mockRejectedValue(transportError),
            free,
          });
          const result = await HomeserverService.startGrantFlow({
            purpose: 'signin',
            capabilities: '/pub/pubky.app/:rw',
            generation: '',
          });
          const rejection = expect(result.awaitApproval).rejects.toMatchObject({ name: 'AuthFlowCanceled' });
          await vi.advanceTimersByTimeAsync(0);
          const { GrantFlowService } = await import('./grant-flow');
          GrantFlowService.clear();
          visibility.mockReturnValue('visible');
          document.dispatchEvent(new Event('visibilitychange'));
          await vi.advanceTimersByTimeAsync(0);
          await rejection;
          expect(mockState.resumeDelegatedGrantAuthFlow).not.toHaveBeenCalled();
          expect(free).toHaveBeenCalledOnce();
        } finally {
          visibility.mockRestore();
          vi.useRealTimers();
        }
      });

      it.each(['cancel', 'clear', 'replace'] as const)(
        'frees a delegated resume that finishes after %s without polling or clearing a newer flow',
        async (action) => {
          vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
          try {
            const transportError = Object.assign(new Error('HTTP transport error'), { name: 'RequestError' });
            const deadFlow = {
              saveDelegated: () => 'saved-delegated',
              authorizationUrl: 'pubkyauth://original',
              tryPollOnce: vi.fn().mockRejectedValue(transportError),
              free: vi.fn(),
            };
            const resumedFlow = { tryPollOnce: vi.fn(), free: vi.fn() };
            let finishResume!: (flow: typeof resumedFlow) => void;
            mockState.startGrantAuthFlow.mockReturnValue(deadFlow);
            mockState.resumeDelegatedGrantAuthFlow.mockImplementationOnce(
              () =>
                new Promise((resolve) => {
                  finishResume = resolve;
                }),
            );
            const result = await HomeserverService.startGrantFlow({
              purpose: 'signin',
              capabilities: '/pub/pubky.app/:rw',
              generation: '',
            });
            const rejection = expect(result.awaitApproval).rejects.toMatchObject({ name: 'AuthFlowCanceled' });
            await vi.advanceTimersByTimeAsync(1_000);
            expect(mockState.resumeDelegatedGrantAuthFlow).toHaveBeenCalledOnce();

            let pending: string | null = null;
            if (action === 'cancel') result.cancelAuthFlow();
            else {
              const { GrantFlowService } = await import('./grant-flow');
              if (action === 'clear') GrantFlowService.clear();
              else {
                mockState.startGrantAuthFlow.mockReturnValue({
                  ...deadFlow,
                  tryPollOnce: vi.fn().mockResolvedValue(createMockSession()),
                  free: vi.fn(),
                });
                const replacement = await HomeserverService.startGrantFlow({
                  purpose: 'signin',
                  capabilities: '/pub/pubky.app/:rw',
                  generation: 'new',
                  fresh: true,
                });
                pending = sessionStorage.getItem('pubky-app-pending-grant-v1');
                await vi.advanceTimersByTimeAsync(0);
                await replacement.awaitApproval;
              }
            }
            finishResume(resumedFlow);
            await rejection;
            expect(resumedFlow.tryPollOnce).not.toHaveBeenCalled();
            expect(resumedFlow.free).toHaveBeenCalledOnce();
            expect(deadFlow.free).toHaveBeenCalledOnce();
            expect(sessionStorage.getItem('pubky-app-pending-grant-v1')).toBe(pending);
          } finally {
            vi.useRealTimers();
          }
        },
      );

      it('gives up after the resume cap while the page stays visible', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        try {
          const transportError = Object.assign(new Error('HTTP transport error'), { name: 'RequestError' });
          const deadFlow = () => ({ tryPollOnce: vi.fn().mockRejectedValue(transportError), free: vi.fn() });
          mockState.startGrantAuthFlow.mockReturnValue({
            saveLocal: () => 'saved-local',
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'https://auth.example.com/authorize',
            ...deadFlow(),
          });
          mockState.resumeDelegatedGrantAuthFlow.mockImplementation(deadFlow);

          const result = await HomeserverService.startGrantFlow({
            purpose: 'signin',
            capabilities: '/pub/pubky.app/:rw',
            generation: '',
          });
          const rejection = expect(result.awaitApproval).rejects.toMatchObject({
            code: ServerErrorCode.INTERNAL_ERROR,
          });
          await vi.advanceTimersByTimeAsync(61_000);

          await rejection;
          expect(mockState.resumeDelegatedGrantAuthFlow).toHaveBeenCalledTimes(60);
        } finally {
          vi.useRealTimers();
        }
      });

      it('rejects with SESSION_EXPIRED when the relay channel cannot be resumed', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        try {
          const transportError = Object.assign(new Error('HTTP transport error'), { name: 'RequestError' });
          const deadFlow = {
            saveLocal: () => 'saved-local',
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'https://auth.example.com/authorize',
            tryPollOnce: vi.fn().mockRejectedValue(transportError),
            free: vi.fn(),
          };
          mockState.startGrantAuthFlow.mockReturnValue(deadFlow);
          mockState.resumeDelegatedGrantAuthFlow.mockRejectedValueOnce(
            Object.assign(new Error('invalid url'), { name: 'AuthenticationError' }),
          );

          const result = await HomeserverService.startGrantFlow({
            purpose: 'signin',
            capabilities: '/pub/pubky.app/:rw',
            generation: '',
          });
          const rejection = expect(result.awaitApproval).rejects.toMatchObject({
            code: AuthErrorCode.SESSION_EXPIRED,
            context: { originalError: 'invalid url' },
          });
          await vi.advanceTimersByTimeAsync(1_000);

          await rejection;
          expect(mockState.resumeDelegatedGrantAuthFlow).toHaveBeenCalledTimes(1);
          expect(deadFlow.free).toHaveBeenCalledOnce();
        } finally {
          vi.useRealTimers();
        }
      });

      it('does not resume once the relay no longer holds the approval when the page is visible again', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        try {
          const transportError = Object.assign(new Error('HTTP transport error'), { name: 'RequestError' });
          mockState.startGrantAuthFlow.mockReturnValue({
            saveLocal: () => 'saved-local',
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'https://auth.example.com/authorize',
            tryPollOnce: vi.fn().mockRejectedValue(transportError),
            free: vi.fn(),
          });

          const result = await HomeserverService.startGrantFlow({
            purpose: 'signin',
            capabilities: '/pub/pubky.app/:rw',
            generation: '',
          });
          const rejection = expect(result.awaitApproval).rejects.toMatchObject({
            code: ServerErrorCode.INTERNAL_ERROR,
          });
          // Away for longer than the relay keeps an approval.
          await vi.advanceTimersByTimeAsync(6 * 60 * 1000);
          visibility.mockReturnValue('visible');
          document.dispatchEvent(new Event('visibilitychange'));
          await vi.advanceTimersByTimeAsync(0);

          await rejection;
          expect(mockState.resumeDelegatedGrantAuthFlow).not.toHaveBeenCalled();
        } finally {
          visibility.mockRestore();
          vi.useRealTimers();
        }
      });

      describe('while the page is hidden', () => {
        const IPHONE_UA =
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
        let visibility: ReturnType<typeof vi.spyOn>;
        let userAgent: ReturnType<typeof vi.spyOn>;

        const hide = () => {
          visibility.mockReturnValue('hidden');
          document.dispatchEvent(new Event('visibilitychange'));
        };
        const show = () => {
          visibility.mockReturnValue('visible');
          document.dispatchEvent(new Event('visibilitychange'));
        };
        const startSignin = () =>
          HomeserverService.startGrantFlow({ purpose: 'signin', capabilities: '/pub/pubky.app/:rw', generation: '' });

        beforeEach(() => {
          vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
          visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
          userAgent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE_UA);
        });

        afterEach(() => {
          userAgent.mockRestore();
          visibility.mockRestore();
          vi.useRealTimers();
        });

        it.each(['local', 'delegated'] as const)(
          'releases the %s flow on iOS and collects the approval on the same channel once visible',
          async (mode) => {
            const session = createMockSession();
            const liveFlow = {
              saveLocal: () => 'saved-local',
              saveDelegated: () => {
                if (mode === 'local') throw new Error('Local flow');
                return 'saved-delegated';
              },
              authorizationUrl: 'https://auth.example.com/authorize',
              tryPollOnce: vi.fn().mockResolvedValue(undefined),
              free: vi.fn(),
            };
            const resumedFlow = { tryPollOnce: vi.fn().mockResolvedValue(session), free: vi.fn() };
            mockState.startGrantAuthFlow.mockReturnValue(liveFlow);
            const resume =
              mode === 'delegated' ? mockState.resumeDelegatedGrantAuthFlow : mockState.resumeGrantAuthFlow;
            resume.mockReset().mockReturnValue(resumedFlow);

            const result = await startSignin();
            await vi.advanceTimersByTimeAsync(250);
            expect(liveFlow.tryPollOnce).toHaveBeenCalled();

            // Handing off to Bitkit: the SDK listener is dropped so it cannot take the approval off the relay.
            hide();
            await vi.advanceTimersByTimeAsync(100);
            const pollsBeforeHandoff = liveFlow.tryPollOnce.mock.calls.length;
            expect(liveFlow.free).toHaveBeenCalledOnce();
            await vi.advanceTimersByTimeAsync(30_000);
            expect(liveFlow.tryPollOnce).toHaveBeenCalledTimes(pollsBeforeHandoff);
            expect(resume).not.toHaveBeenCalled();

            show();
            await vi.advanceTimersByTimeAsync(0);

            await expect(result.awaitApproval).resolves.toBe(session);
            expect(resume).toHaveBeenCalledExactlyOnceWith(`saved-${mode}`);
            expect(resumedFlow.free).toHaveBeenCalledOnce();
          },
        );

        it('frees the flow on iOS when the page hides, without waiting for the poll timer', async () => {
          const session = createMockSession();
          const liveFlow = {
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'https://auth.example.com/authorize',
            tryPollOnce: vi.fn().mockResolvedValue(undefined),
            free: vi.fn(),
          };
          const resumedFlow = { tryPollOnce: vi.fn().mockResolvedValue(session), free: vi.fn() };
          mockState.startGrantAuthFlow.mockReturnValue(liveFlow);
          mockState.resumeDelegatedGrantAuthFlow.mockReset().mockReturnValue(resumedFlow);

          const result = await startSignin();
          await vi.advanceTimersByTimeAsync(250);
          const pollsBeforeHide = liveFlow.tryPollOnce.mock.calls.length;

          // The loop is sleeping between polls; WebKit may hold that timer back for seconds once hidden. The hide
          // triggers one last poll at once, and the empty result frees the flow without advancing any timer.
          hide();
          expect(liveFlow.free).not.toHaveBeenCalled();
          await vi.advanceTimersByTimeAsync(0);
          expect(liveFlow.tryPollOnce).toHaveBeenCalledTimes(pollsBeforeHide + 1);
          expect(liveFlow.free).toHaveBeenCalledOnce();

          // Back before the timer would have fired: the freed handle is never polled again, the channel is resumed.
          show();
          await vi.advanceTimersByTimeAsync(100);

          await expect(result.awaitApproval).resolves.toBe(session);
          expect(liveFlow.tryPollOnce).toHaveBeenCalledTimes(pollsBeforeHide + 1);
          expect(mockState.resumeDelegatedGrantAuthFlow).toHaveBeenCalledExactlyOnceWith('saved-delegated');

          // The settled approval no longer reacts to visibility changes.
          hide();
          show();
          await vi.advanceTimersByTimeAsync(1_000);
          expect(mockState.resumeDelegatedGrantAuthFlow).toHaveBeenCalledOnce();
          expect(resumedFlow.free).toHaveBeenCalledOnce();
        });

        it('frees the flow on iOS as soon as a poll in flight at hide time returns', async () => {
          let finishPoll!: (value: undefined) => void;
          const liveFlow = {
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'https://auth.example.com/authorize',
            tryPollOnce: vi.fn(
              () =>
                new Promise<undefined>((resolve) => {
                  finishPoll = resolve;
                }),
            ),
            free: vi.fn(),
          };
          mockState.startGrantAuthFlow.mockReturnValue(liveFlow);
          mockState.resumeDelegatedGrantAuthFlow.mockReset();

          const result = await startSignin();
          const rejection = expect(result.awaitApproval).rejects.toMatchObject({ name: 'AuthFlowCanceled' });
          await vi.advanceTimersByTimeAsync(0);
          expect(liveFlow.tryPollOnce).toHaveBeenCalledOnce();

          // The poll still borrows the WASM handle, so it is not freed under it.
          hide();
          expect(liveFlow.free).not.toHaveBeenCalled();

          // No poll-interval sleep between the poll returning and the release.
          finishPoll(undefined);
          await vi.advanceTimersByTimeAsync(0);
          expect(liveFlow.free).toHaveBeenCalledOnce();

          await vi.advanceTimersByTimeAsync(30_000);
          expect(liveFlow.tryPollOnce).toHaveBeenCalledOnce();
          result.cancelAuthFlow();
          await rejection;
          expect(mockState.resumeDelegatedGrantAuthFlow).not.toHaveBeenCalled();
          expect(liveFlow.free).toHaveBeenCalledOnce();
        });

        it('polls once and then parks on iOS when the page is hidden from the start', async () => {
          visibility.mockReturnValue('hidden');
          const liveFlow = {
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'https://auth.example.com/authorize',
            tryPollOnce: vi.fn().mockResolvedValue(undefined),
            free: vi.fn(),
          };
          mockState.startGrantAuthFlow.mockReturnValue(liveFlow);
          mockState.resumeDelegatedGrantAuthFlow.mockReset();

          const result = await startSignin();
          const rejection = expect(result.awaitApproval).rejects.toMatchObject({ name: 'AuthFlowCanceled' });
          await vi.advanceTimersByTimeAsync(60_000);

          expect(liveFlow.tryPollOnce).toHaveBeenCalledOnce();
          expect(liveFlow.free).toHaveBeenCalledOnce();
          result.cancelAuthFlow();
          await vi.advanceTimersByTimeAsync(0);
          await rejection;
          expect(mockState.resumeDelegatedGrantAuthFlow).not.toHaveBeenCalled();
          expect(liveFlow.free).toHaveBeenCalledOnce();
        });

        it('exchanges an approval the listener queued between polls on iOS instead of freeing it on hide', async () => {
          const session = createMockSession();
          const liveFlow = {
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'https://auth.example.com/authorize',
            tryPollOnce: vi.fn().mockResolvedValue(undefined),
            free: vi.fn(),
          };
          mockState.startGrantAuthFlow.mockReturnValue(liveFlow);
          mockState.resumeDelegatedGrantAuthFlow.mockReset();

          const result = await startSignin();
          await vi.advanceTimersByTimeAsync(250);
          const pollsBeforeHide = liveFlow.tryPollOnce.mock.calls.length;

          // The listener received and ACKed the approval since the last poll: the live handle holds the only copy.
          liveFlow.tryPollOnce.mockResolvedValue(session);
          hide();
          await vi.advanceTimersByTimeAsync(0);

          await expect(result.awaitApproval).resolves.toBe(session);
          expect(liveFlow.tryPollOnce).toHaveBeenCalledTimes(pollsBeforeHide + 1);
          expect(mockState.resumeDelegatedGrantAuthFlow).not.toHaveBeenCalled();
          expect(liveFlow.free).toHaveBeenCalledOnce();
        });

        it('keeps the flow on iOS when the page hides while the relay ACK is in flight, so the same approval completes', async () => {
          // The listener has the approval and has sent its DELETE; the relay applied it, the response is held.
          let releaseAck!: (response: Response) => void;
          const network = vi.fn(
            () =>
              new Promise<Response>((resolve) => {
                releaseAck = resolve;
              }),
          );
          const originalFetch = globalThis.fetch;
          globalThis.fetch = network;
          let result: Awaited<ReturnType<typeof startSignin>> | undefined;
          try {
            const session = createMockSession();
            const liveFlow = {
              saveDelegated: () => 'saved-delegated',
              authorizationUrl: 'https://auth.example.com/authorize',
              tryPollOnce: vi.fn().mockResolvedValue(undefined),
              free: vi.fn(),
            };
            mockState.startGrantAuthFlow.mockReturnValue(liveFlow);
            mockState.resumeDelegatedGrantAuthFlow.mockReset();

            result = await startSignin();
            await vi.advanceTimersByTimeAsync(250);
            void fetch(new Request(`${getDefaultHttpRelay()}/held-channel`, { method: 'DELETE' }));
            expect(network).toHaveBeenCalledOnce();

            // Not queued yet, so the poll on hide comes back empty, but the relay may no longer hold the approval.
            hide();
            await vi.advanceTimersByTimeAsync(30_000);
            expect(liveFlow.free).not.toHaveBeenCalled();
            expect(mockState.resumeDelegatedGrantAuthFlow).not.toHaveBeenCalled();

            // The ACK settles and the listener queues the approval it already holds.
            releaseAck(new Response(null, { status: 200 }));
            liveFlow.tryPollOnce.mockResolvedValue(session);
            show();
            await vi.advanceTimersByTimeAsync(100);

            await expect(result.awaitApproval).resolves.toBe(session);
            expect(mockState.resumeDelegatedGrantAuthFlow).not.toHaveBeenCalled();
            expect(liveFlow.free).toHaveBeenCalledOnce();
            expect(globalThis.fetch).toBe(network);
          } finally {
            result?.cancelAuthFlow();
            globalThis.fetch = originalFetch;
          }
        });

        it('collects an approval published at the end of a long hidden interval on iOS', async () => {
          const session = createMockSession();
          const liveFlow = {
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'https://auth.example.com/authorize',
            tryPollOnce: vi.fn().mockResolvedValue(undefined),
            free: vi.fn(),
          };
          const resumedFlow = { tryPollOnce: vi.fn().mockResolvedValue(session), free: vi.fn() };
          mockState.startGrantAuthFlow.mockReturnValue(liveFlow);
          mockState.resumeDelegatedGrantAuthFlow.mockReset().mockReturnValue(resumedFlow);

          const result = await startSignin();
          await vi.advanceTimersByTimeAsync(0);
          hide();
          // 310 s in the signer, longer than the relay keeps a message; the approval is published at the end.
          await vi.advanceTimersByTimeAsync(310_000);
          expect(mockState.resumeDelegatedGrantAuthFlow).not.toHaveBeenCalled();
          show();
          await vi.advanceTimersByTimeAsync(0);

          await expect(result.awaitApproval).resolves.toBe(session);
          expect(mockState.resumeDelegatedGrantAuthFlow).toHaveBeenCalledExactlyOnceWith('saved-delegated');
          expect(liveFlow.free).toHaveBeenCalledOnce();
          expect(resumedFlow.free).toHaveBeenCalledOnce();
        });

        it('frees a resume on iOS that finishes after the sign-in was cancelled', async () => {
          const liveFlow = {
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'https://auth.example.com/authorize',
            tryPollOnce: vi.fn().mockResolvedValue(undefined),
            free: vi.fn(),
          };
          const resumedFlow = { tryPollOnce: vi.fn(), free: vi.fn() };
          let finishResume!: (flow: typeof resumedFlow) => void;
          mockState.startGrantAuthFlow.mockReturnValue(liveFlow);
          mockState.resumeDelegatedGrantAuthFlow.mockReset().mockImplementationOnce(
            () =>
              new Promise((resolve) => {
                finishResume = resolve;
              }),
          );

          const result = await startSignin();
          const rejection = expect(result.awaitApproval).rejects.toMatchObject({ name: 'AuthFlowCanceled' });
          await vi.advanceTimersByTimeAsync(0);
          hide();
          await vi.advanceTimersByTimeAsync(100);
          show();
          await vi.advanceTimersByTimeAsync(0);
          expect(mockState.resumeDelegatedGrantAuthFlow).toHaveBeenCalledOnce();

          result.cancelAuthFlow();
          finishResume(resumedFlow);
          await rejection;
          expect(resumedFlow.tryPollOnce).not.toHaveBeenCalled();
          expect(resumedFlow.free).toHaveBeenCalledOnce();
          expect(liveFlow.free).toHaveBeenCalledOnce();
        });

        it('rejects with SESSION_EXPIRED on iOS when the channel cannot be resumed once visible', async () => {
          const liveFlow = {
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'https://auth.example.com/authorize',
            tryPollOnce: vi.fn().mockResolvedValue(undefined),
            free: vi.fn(),
          };
          mockState.startGrantAuthFlow.mockReturnValue(liveFlow);
          mockState.resumeDelegatedGrantAuthFlow
            .mockReset()
            .mockRejectedValueOnce(Object.assign(new Error('invalid url'), { name: 'AuthenticationError' }));

          const result = await startSignin();
          const rejection = expect(result.awaitApproval).rejects.toMatchObject({
            code: AuthErrorCode.SESSION_EXPIRED,
            context: { originalError: 'invalid url' },
          });
          await vi.advanceTimersByTimeAsync(0);
          hide();
          await vi.advanceTimersByTimeAsync(100);
          show();
          await vi.advanceTimersByTimeAsync(0);

          await rejection;
          expect(mockState.resumeDelegatedGrantAuthFlow).toHaveBeenCalledOnce();
        });

        it('keeps the Passport flow polling on iOS because it has no resumable channel', async () => {
          const session = createMockSession();
          const tryPollOnce = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce(session);
          const free = vi.fn();
          mockState.startGrantAuthFlow.mockReturnValue({
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'https://auth.example.com/authorize',
            tryPollOnce,
            free,
          });
          mockState.resumeDelegatedGrantAuthFlow.mockReset();
          visibility.mockReturnValue('hidden');

          const result = await HomeserverService.startGrantFlow({
            purpose: 'signin',
            capabilities: '/pub/pubky.app/:rw',
            generation: '',
            xCallback: { xSource: 'Pubky', xSuccess: 'https://pubky.app/ok' },
          });
          await vi.advanceTimersByTimeAsync(200);

          await expect(result.awaitApproval).resolves.toBe(session);
          expect(tryPollOnce).toHaveBeenCalledTimes(2);
          expect(mockState.resumeDelegatedGrantAuthFlow).not.toHaveBeenCalled();
        });

        it('keeps polling the same flow in a hidden tab outside iOS', async () => {
          userAgent.mockReturnValue(
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
          );
          const session = createMockSession();
          const tryPollOnce = vi.fn().mockResolvedValue(undefined);
          const free = vi.fn();
          mockState.startGrantAuthFlow.mockReturnValue({
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'https://auth.example.com/authorize',
            tryPollOnce,
            free,
          });
          mockState.resumeDelegatedGrantAuthFlow.mockReset();

          const result = await startSignin();
          await vi.advanceTimersByTimeAsync(0);
          hide();
          await vi.advanceTimersByTimeAsync(1_000);
          expect(free).not.toHaveBeenCalled();
          const pollsWhileHidden = tryPollOnce.mock.calls.length;
          expect(pollsWhileHidden).toBeGreaterThan(5);

          // A phone approves the desktop QR while this tab is in the background.
          tryPollOnce.mockResolvedValue(session);
          await vi.advanceTimersByTimeAsync(100);

          await expect(result.awaitApproval).resolves.toBe(session);
          expect(mockState.resumeDelegatedGrantAuthFlow).not.toHaveBeenCalled();
          expect(free).toHaveBeenCalledOnce();
        });
      });

      it('preserves a network failure when grant polling fails', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        try {
          const relayError = { name: 'RequestError', message: 'Gateway Timeout', data: { statusCode: 504 } };
          const tryPollOnce = vi.fn().mockRejectedValue(relayError);
          const free = vi.fn();
          mockState.startGrantAuthFlow.mockReturnValue({
            saveLocal: () => 'saved-local',
            saveDelegated: () => 'saved-delegated',
            authorizationUrl: 'https://auth.example.com/authorize',
            tryPollOnce,
            free,
          });

          const result = await HomeserverService.startGrantFlow({
            purpose: 'signin',
            capabilities: '/pub/pubky.app/:rw',
            generation: '',
          });
          const approvalPromise = result.awaitApproval;
          const rejection = expect(approvalPromise).rejects.toMatchObject({
            code: TimeoutErrorCode.GATEWAY_TIMEOUT,
          });

          await vi.advanceTimersByTimeAsync(0);
          await rejection;

          // Loop must not retry on a dead flow; one throw is terminal.
          expect(tryPollOnce).toHaveBeenCalledTimes(1);
        } finally {
          vi.useRealTimers();
        }
      });

      it('should call startGrantAuthFlow with default capabilities', async () => {
        await HomeserverService.startGrantFlow({
          purpose: 'signin',
          capabilities: '/pub/pubky.app/:rw',
          generation: '',
        });

        expect(mockState.startGrantAuthFlow).toHaveBeenCalledWith(
          '/pub/pubky.app/:rw', // Default capabilities
          'signin-kind', // AuthFlowKind.signin()
          expect.objectContaining({ relay: expect.stringContaining('/inbox'), clientId: expect.any(String) }), // HTTP relay (Pubky 0.7+ inbox endpoint)
        );
      });

      it('should call startGrantAuthFlow with custom capabilities when provided', async () => {
        const customCaps = '/custom/path/:r';

        await HomeserverService.startGrantFlow({ purpose: 'signin', capabilities: customCaps, generation: '' });

        expect(mockState.startGrantAuthFlow).toHaveBeenCalledWith(
          customCaps,
          'signin-kind',
          expect.objectContaining({ relay: expect.stringContaining('/inbox'), clientId: expect.any(String) }),
        );
      });

      it('should throw error when flow fails', async () => {
        mockState.startGrantAuthFlow.mockImplementation(() => {
          throw new Error('Flow initialization failed');
        });

        await expect(
          HomeserverService.startGrantFlow({ purpose: 'signin', capabilities: '/pub/pubky.app/:rw', generation: '' }),
        ).rejects.toMatchObject({
          category: ErrorCategory.Server,
          code: ServerErrorCode.INTERNAL_ERROR,
        });
      });
    });

    describe('Passport grant flow', () => {
      const xCallback = {
        xSource: 'Pubky',
        xSuccess: 'https://app.example.com/passport/return?attempt=a&outcome=success',
        xError: 'https://app.example.com/passport/return?attempt=a&outcome=error',
        xCancel: 'https://app.example.com/passport/return?attempt=a&outcome=cancel',
      };

      it('starts a sign-in grant flow with the x-callback metadata and default capabilities', async () => {
        const result = await HomeserverService.startGrantFlow({
          purpose: 'signin',
          capabilities: '/pub/pubky.app/:rw,/priv/social/:rw,/priv/app.locks/content/:r',
          generation: '',
          xCallback,
        });

        expect(mockState.startGrantAuthFlow).toHaveBeenCalledWith(
          '/pub/pubky.app/:rw,/priv/social/:rw,/priv/app.locks/content/:r',
          'signin-kind',
          expect.objectContaining({ relay: expect.stringContaining('/inbox'), xCallback }),
        );
        expect(typeof result.authorizationUrl).toBe('string');
        expect(result.awaitApproval).toBeInstanceOf(Promise);
        expect(typeof result.cancelAuthFlow).toBe('function');
      });

      it('honors custom capabilities', async () => {
        await HomeserverService.startGrantFlow({
          purpose: 'signin',
          capabilities: '/custom/path/:r',
          generation: '',
          xCallback,
        });

        expect(mockState.startGrantAuthFlow).toHaveBeenCalledWith(
          '/custom/path/:r',
          'signin-kind',
          expect.objectContaining({ relay: expect.stringContaining('/inbox'), xCallback }),
        );
      });

      it('leaves the Pubky Ring flow free of callbacks', async () => {
        await HomeserverService.startGrantFlow({
          purpose: 'signin',
          capabilities: '/pub/pubky.app/:rw',
          generation: '',
        });

        expect(mockState.startGrantAuthFlow).toHaveBeenCalledTimes(1);
        expect(mockState.startGrantAuthFlow.mock.calls[0]?.[2].xCallback).toBeUndefined();
      });

      it('cancels polling when cancelAuthFlow is called', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        try {
          const tryPollOnce = vi.fn().mockResolvedValue(undefined);
          const free = vi.fn();
          mockState.startGrantAuthFlow.mockReturnValue({
            authorizationUrl: 'pubkyauth://signin_grant?caps=x',
            saveDelegated: () => 'saved-delegated',
            saveLocal: () => 'saved-local',
            tryPollOnce,
            free,
          });

          const result = await HomeserverService.startGrantFlow({
            purpose: 'signin',
            capabilities: '/pub/pubky.app/:rw,/priv/social/:rw,/priv/app.locks/content/:r',
            generation: '',
            xCallback,
          });
          const rejection = expect(result.awaitApproval).rejects.toMatchObject({ name: 'AuthFlowCanceled' });

          result.cancelAuthFlow();
          await vi.runAllTimersAsync();

          await rejection;
          expect(free).toHaveBeenCalledTimes(1);
        } finally {
          vi.useRealTimers();
        }
      });

      it('throws an app error when the flow fails to start', async () => {
        mockState.startGrantAuthFlow.mockImplementation(() => {
          throw new Error('Flow initialization failed');
        });

        await expect(
          HomeserverService.startGrantFlow({
            purpose: 'signin',
            capabilities: '/pub/pubky.app/:rw,/priv/social/:rw,/priv/app.locks/content/:r',
            generation: '',
            xCallback,
          }),
        ).rejects.toMatchObject({
          category: ErrorCategory.Server,
          code: ServerErrorCode.INTERNAL_ERROR,
        });
      });
    });
  });

  // ===========================================================================
  // DATA OPERATIONS
  // ===========================================================================

  describe('Data Operations', () => {
    describe('private storage', () => {
      beforeEach(() => {
        mockState.currentSession = createMockSession();
      });

      it.each(['pubky://user', 'pubkyuser', 'https://_pubky.user', ''])(
        'reads owned binary content through the session for %s URLs',
        async (prefix) => {
          mockState.sessionStorageGet.mockResolvedValue(new Response(new Uint8Array([255, 0])));
          await expect(HomeserverService.getBytes(`${prefix}/priv/social/one`)).resolves.toEqual(
            new Uint8Array([255, 0]),
          );
          expect(mockState.sessionStorageGet).toHaveBeenCalledWith('/priv/social/one');
          expect(mockState.clientFetch).not.toHaveBeenCalled();
          expect(mockState.publicStorageGet).not.toHaveBeenCalled();
        },
      );

      it('supports binary writes, listing and deleting private resources', async () => {
        const blob = new Uint8Array([1, 255]);
        await HomeserverService.putBlob({ url: '/priv/social/one', blob });
        await HomeserverService.list({ baseDirectory: 'pubky://user/priv/social' });
        await HomeserverService.delete('/priv/social/one');
        expect(mockState.sessionStoragePutBytes).toHaveBeenCalledWith('/priv/social/one', blob);
        expect(mockState.sessionStorageList).toHaveBeenCalledWith('/priv/social/', null, false, 500, false);
        expect(mockState.sessionStorageDelete).toHaveBeenCalledWith('/priv/social/one');
      });

      it.each(['pubky://other/priv/social/one', '/private/social/one', '/pubky/one'])(
        'rejects a non-owned storage target: %s',
        async (url) => {
          await expect(HomeserverService.getBytesIfExists(url)).rejects.toMatchObject({
            code: AuthErrorCode.UNAUTHORIZED,
          });
          await expect(HomeserverService.putBlob({ url, blob: new Uint8Array([1]) })).rejects.toMatchObject({
            code: ValidationErrorCode.INVALID_INPUT,
          });
          expect(mockState.sessionStorageGet).not.toHaveBeenCalled();
          expect(mockState.sessionStoragePutBytes).not.toHaveBeenCalled();
        },
      );

      it('does not report a missing session as a missing file', async () => {
        mockState.currentSession = null;
        await expect(HomeserverService.getBytesIfExists('/priv/social/one')).rejects.toMatchObject({
          code: AuthErrorCode.UNAUTHORIZED,
        });
        expect(mockState.publicStorageGet).not.toHaveBeenCalled();
      });

      it('returns null for a 404 without logging an error', async () => {
        mockState.sessionStorageGet.mockResolvedValue(new Response(null, { status: 404 }));
        await expect(HomeserverService.getBytesIfExists('/priv/social/one')).resolves.toBeNull();
        expect(Logger.error).not.toHaveBeenCalled();
      });

      it('also handles a 404 rejected by the SDK without logging an error', async () => {
        mockState.sessionStorageGet.mockRejectedValue({
          name: 'RequestError',
          message: 'Not Found',
          data: { statusCode: 404 },
        });
        await expect(HomeserverService.getBytesIfExists('/priv/social/one')).resolves.toBeNull();
        expect(Logger.error).not.toHaveBeenCalled();
      });

      it.each([401, 403, 500])('rejects HTTP %i instead of treating content as absent', async (status) => {
        mockState.sessionStorageGet.mockResolvedValue(new Response(null, { status }));
        await expect(HomeserverService.getBytesIfExists('/priv/social/one')).rejects.toMatchObject({
          name: 'AppError',
        });
      });

      it('preserves transport failures', async () => {
        mockState.sessionStorageGet.mockRejectedValue(new TypeError('Failed to fetch'));
        await expect(HomeserverService.getBytesIfExists('/priv/social/one')).rejects.toMatchObject({
          name: 'AppError',
        });
      });

      it('normalizes a binary response interrupted while reading its body', async () => {
        const body = new ReadableStream({
          start(controller) {
            controller.error(new TypeError('Connection interrupted'));
          },
        });
        mockState.sessionStorageGet.mockResolvedValue(new Response(body));
        await expect(HomeserverService.getBytes('/priv/social/one')).rejects.toMatchObject({ name: 'AppError' });
      });

      it.each([null, 'not a date'])('uses null for unavailable modification time: %s', async (lastModified) => {
        mockState.sessionStorageGet.mockResolvedValue(
          new Response(new Uint8Array([1]), { headers: lastModified ? { 'last-modified': lastModified } : {} }),
        );
        await expect(HomeserverService.getBytesIfExists('/priv/social/one')).resolves.toEqual({
          bytes: new Uint8Array([1]),
          modifiedAt: null,
        });
      });

      it.each([404, 403, 500])('rejects failed binary HTTP reads with status %i', async (status) => {
        mockState.clientFetch.mockResolvedValue(new Response('error page', { status }));
        await expect(HomeserverService.getBytes('https://example.com/file')).rejects.toMatchObject({
          name: 'AppError',
        });
      });
    });

    it('reads private bytes and the server modification time', async () => {
      mockState.currentSession = createMockSession();
      mockState.sessionStorageGet.mockResolvedValue(
        new Response(new Uint8Array([1, 2, 255]), {
          headers: { 'last-modified': 'Mon, 21 Sep 2026 10:00:00 GMT' },
        }),
      );

      await expect(HomeserverService.getBytesIfExists('/priv/social/content/one')).resolves.toEqual({
        bytes: new Uint8Array([1, 2, 255]),
        modifiedAt: Date.parse('2026-09-21T10:00:00Z'),
      });
      expect(mockState.sessionStorageGet).toHaveBeenCalledWith('/priv/social/content/one');
    });

    it('writes an owned private resource through the authenticated session', async () => {
      mockState.currentSession = createMockSession();

      await HomeserverService.request({
        method: HttpMethod.PUT,
        url: 'pubky://user/priv/social/purchases/one.json',
        bodyJson: { unlocked: true },
      });

      expect(mockState.sessionStoragePutJson).toHaveBeenCalledWith('/priv/social/purchases/one.json', {
        unlocked: true,
      });
      expect(mockState.clientFetch).not.toHaveBeenCalled();
    });

    describe('request', () => {
      describe('GET requests', () => {
        it('should return parsed JSON for successful GET', async () => {
          mockState.currentSession = createMockSession();
          const testData = { name: 'test', value: 123 };
          mockState.sessionStorageGet.mockResolvedValue(new Response(JSON.stringify(testData), { status: 200 }));

          const result = await HomeserverService.request<typeof testData>({
            method: HttpMethod.GET,
            url: 'pubky://user/pub/data.json',
          });

          expect(result).toEqual(testData);
          expect(mockState.sessionStorageGet).toHaveBeenCalledWith('/pub/data.json');
        });

        it('should return undefined for empty GET response', async () => {
          mockState.currentSession = createMockSession();
          mockState.sessionStorageGet.mockResolvedValue(new Response('', { status: 200 }));

          const result = await HomeserverService.request({
            method: HttpMethod.GET,
            url: 'pubky://user/pub/empty.json',
          });

          expect(result).toBeUndefined();
        });

        it('should return undefined for invalid JSON response', async () => {
          mockState.currentSession = createMockSession();
          mockState.sessionStorageGet.mockResolvedValue(new Response('not-valid-json', { status: 200 }));

          const result = await HomeserverService.request({
            method: HttpMethod.GET,
            url: 'pubky://user/pub/invalid.json',
          });

          expect(result).toBeUndefined();
        });
      });

      describe('PUT requests', () => {
        it('should send JSON body for PUT request', async () => {
          mockState.currentSession = createMockSession();
          const bodyData = { name: 'new-value' };
          await HomeserverService.request({
            method: HttpMethod.PUT,
            url: 'pubky://user/pub/data.json',
            bodyJson: bodyData,
          });

          expect(mockState.sessionStoragePutJson).toHaveBeenCalledWith('/pub/data.json', bodyData);
        });

        it('should throw INVALID_INPUT when PUT is attempted without a session on a pubky:// address', async () => {
          mockState.currentSession = null;
          await expect(
            HomeserverService.request({
              method: HttpMethod.PUT,
              url: 'pubky://someone/pub/data.json',
              bodyJson: { ok: true },
            }),
          ).rejects.toMatchObject({
            category: ErrorCategory.Validation,
            code: ValidationErrorCode.INVALID_INPUT,
          });
        });

        it('should return undefined for successful PUT', async () => {
          mockState.currentSession = createMockSession();

          const result = await HomeserverService.request({
            method: HttpMethod.PUT,
            url: 'pubky://user/pub/data.json',
            bodyJson: {
              data: 'test',
            },
          });

          expect(result).toBeUndefined();
        });
      });

      describe('DELETE requests', () => {
        it('should send DELETE request without body', async () => {
          mockState.currentSession = createMockSession();

          await HomeserverService.request({ method: HttpMethod.DELETE, url: 'pubky://user/pub/data.json' });

          expect(mockState.sessionStorageDelete).toHaveBeenCalledWith('/pub/data.json');
        });

        it('should resolve a 404 response on a public DELETE with notFoundOk, without an AppError', async () => {
          mockState.clientFetch.mockResolvedValue(new Response('', { status: 404 }));

          await expect(
            HomeserverService.request({ method: HttpMethod.DELETE, url: 'https://example.com/file', notFoundOk: true }),
          ).resolves.toBeUndefined();

          expect(mockState.captureAppError).not.toHaveBeenCalled();
        });

        it('ignores the GET-only notFoundAsNull option on a public DELETE', async () => {
          mockState.clientFetch.mockResolvedValue(new Response('', { status: 404 }));

          await expect(
            HomeserverService.request({
              method: HttpMethod.DELETE,
              url: 'https://example.com/file',
              notFoundAsNull: true,
            }),
          ).rejects.toMatchObject({ code: ClientErrorCode.NOT_FOUND });
        });
      });

      describe('GET with notFoundAsNull', () => {
        // Every Err.* factory captures to Sentry at construction, so no factory call means no report.
        const spyOnErrFactories = async () => {
          const { Err } = await import('@/libs/error/error.factories');
          return (Object.keys(Err) as (keyof typeof Err)[]).map((factory) => vi.spyOn(Err, factory));
        };
        const callsTo = (spies: Awaited<ReturnType<typeof spyOnErrFactories>>) =>
          spies.reduce((total, spy) => total + spy.mock.calls.length, 0);

        it('resolves null for an owned 404 response without creating an error', async () => {
          mockState.currentSession = createMockSession();
          mockState.sessionStorageGet.mockResolvedValue(new Response('Not Found', { status: 404 }));

          const created = await spyOnErrFactories();
          await expect(
            HomeserverService.request({
              method: HttpMethod.GET,
              url: 'pubky://user/pub/missing.json',
              notFoundAsNull: true,
            }),
          ).resolves.toBeNull();
          expect(callsTo(created)).toBe(0);
        });

        it('resolves null for an owned 404 the SDK rejects with, without creating an error', async () => {
          mockState.currentSession = createMockSession();
          mockState.sessionStorageGet.mockRejectedValue({
            name: 'RequestError',
            message: 'Request failed: Server responded with an error: 404 Not Found - Not Found',
            data: { statusCode: 404 },
          });

          const created = await spyOnErrFactories();
          await expect(
            HomeserverService.request({
              method: HttpMethod.GET,
              url: 'pubky://user/pub/missing.json',
              notFoundAsNull: true,
            }),
          ).resolves.toBeNull();
          expect(callsTo(created)).toBe(0);
        });

        it('resolves null for a public 404 without creating an error', async () => {
          mockState.publicStorageGet.mockResolvedValue(new Response('Not Found', { status: 404 }));

          const created = await spyOnErrFactories();
          await expect(
            HomeserverService.request({
              method: HttpMethod.GET,
              url: 'pubky://other/pub/missing.json',
              notFoundAsNull: true,
            }),
          ).resolves.toBeNull();
          expect(callsTo(created)).toBe(0);
        });

        it('still returns the parsed JSON when the resource exists', async () => {
          mockState.currentSession = createMockSession();
          mockState.sessionStorageGet.mockResolvedValue(new Response(JSON.stringify({ a: 1 }), { status: 200 }));

          await expect(
            HomeserverService.request({
              method: HttpMethod.GET,
              url: 'pubky://user/pub/data.json',
              notFoundAsNull: true,
            }),
          ).resolves.toEqual({ a: 1 });
        });

        it.each([403, 500, 503])('still rejects and reports an owned HTTP %i', async (status) => {
          mockState.currentSession = createMockSession();
          mockState.sessionStorageGet.mockResolvedValue(new Response('Error', { status }));
          const created = await spyOnErrFactories();

          await expect(
            HomeserverService.request({
              method: HttpMethod.GET,
              url: 'pubky://user/pub/data.json',
              notFoundAsNull: true,
            }),
          ).rejects.toMatchObject({ name: 'AppError', context: expect.objectContaining({ statusCode: status }) });
          expect(callsTo(created)).toBeGreaterThan(0);
        });

        it('still treats an owned 401 as an expired session', async () => {
          mockState.currentSession = createMockSession();
          mockState.sessionStorageGet.mockResolvedValue(new Response('Unauthorized', { status: 401 }));

          await expect(
            HomeserverService.request({
              method: HttpMethod.GET,
              url: 'pubky://user/pub/data.json',
              notFoundAsNull: true,
            }),
          ).rejects.toMatchObject({ category: ErrorCategory.Auth, code: AuthErrorCode.SESSION_EXPIRED });
        });

        it('still rejects transport failures', async () => {
          mockState.currentSession = createMockSession();
          mockState.sessionStorageGet.mockRejectedValue(new Error('Network error'));

          await expect(
            HomeserverService.request({
              method: HttpMethod.GET,
              url: 'pubky://user/pub/data.json',
              notFoundAsNull: true,
            }),
          ).rejects.toMatchObject({ category: ErrorCategory.Server, code: ServerErrorCode.INTERNAL_ERROR });
        });

        it('still rejects a public 500', async () => {
          mockState.publicStorageGet.mockResolvedValue(new Response('Error', { status: 500 }));

          await expect(
            HomeserverService.request({
              method: HttpMethod.GET,
              url: 'pubky://other/pub/data.json',
              notFoundAsNull: true,
            }),
          ).rejects.toMatchObject({ name: 'AppError', context: expect.objectContaining({ statusCode: 500 }) });
        });
      });

      describe('Error handling', () => {
        it('should throw NOT_FOUND error for 404 response', async () => {
          mockState.currentSession = createMockSession();
          mockState.sessionStorageGet.mockResolvedValue(
            new Response('Not Found', { status: 404, statusText: 'Not Found' }),
          );

          await expect(
            HomeserverService.request({ method: HttpMethod.GET, url: 'pubky://user/pub/missing.json' }),
          ).rejects.toMatchObject({
            category: ErrorCategory.Client,
            code: ClientErrorCode.NOT_FOUND,
          });
        });

        it('should throw SESSION_EXPIRED error for 401 response', async () => {
          mockState.currentSession = createMockSession();
          mockState.sessionStorageGet.mockResolvedValue(
            new Response('Unauthorized', { status: 401, statusText: 'Unauthorized' }),
          );

          await expect(
            HomeserverService.request({ method: HttpMethod.GET, url: 'pubky://user/pub/data.json' }),
          ).rejects.toMatchObject({
            category: ErrorCategory.Auth,
            code: AuthErrorCode.SESSION_EXPIRED,
          });
        });

        it('should throw INTERNAL_ERROR for network errors', async () => {
          mockState.currentSession = createMockSession();
          mockState.sessionStorageGet.mockRejectedValue(new Error('Network error'));

          await expect(
            HomeserverService.request({ method: HttpMethod.GET, url: 'pubky://user/pub/data.json' }),
          ).rejects.toMatchObject({
            category: ErrorCategory.Server,
            code: ServerErrorCode.INTERNAL_ERROR,
          });
        });
      });
    });

    describe('putBlob', () => {
      it('should upload binary data successfully', async () => {
        mockState.currentSession = createMockSession();
        const blobData = new Uint8Array([1, 2, 3, 4, 5]);

        await HomeserverService.putBlob({ url: 'pubky://user/pub/avatar.png', blob: blobData });

        expect(mockState.sessionStoragePutBytes).toHaveBeenCalledWith('/pub/avatar.png', blobData);
      });

      it('should throw PAYLOAD_TOO_LARGE error for 413 response', async () => {
        mockState.currentSession = createMockSession();
        const blobData = new Uint8Array([1, 2, 3]);
        mockState.sessionStoragePutBytes.mockRejectedValue({
          name: 'RequestError',
          message: 'Payload Too Large',
          data: { statusCode: 413 },
        });

        await expect(
          HomeserverService.putBlob({ url: 'pubky://user/pub/large.bin', blob: blobData }),
        ).rejects.toMatchObject({
          category: ErrorCategory.Client,
          code: ClientErrorCode.PAYLOAD_TOO_LARGE,
        });
      });

      it('should throw SESSION_EXPIRED error for 401 response', async () => {
        mockState.currentSession = createMockSession();
        const blobData = new Uint8Array([1, 2, 3]);
        mockState.sessionStoragePutBytes.mockRejectedValue({
          name: 'AuthenticationError',
          message: 'Session expired',
          data: { statusCode: 401 },
        });

        await expect(
          HomeserverService.putBlob({ url: 'pubky://user/pub/avatar.png', blob: blobData }),
        ).rejects.toMatchObject({
          category: ErrorCategory.Auth,
          code: AuthErrorCode.SESSION_EXPIRED,
        });
      });

      it('tells the owned-write listeners the path of each write that landed, and of none that failed', async () => {
        mockState.currentSession = createMockSession();
        const written = vi.fn();
        const unsubscribe = HomeserverService.subscribeOwnedWrites(written);

        await HomeserverService.putBlob({ url: 'pubky://user/pub/a.json', blob: new Uint8Array([1]) });
        await HomeserverService.request({ method: HttpMethod.PUT, url: 'pubky://user/pub/b.json', bodyJson: {} });
        await HomeserverService.request({ method: HttpMethod.DELETE, url: 'pubky://user/pub/c.json' });
        mockState.sessionStoragePutBytes.mockRejectedValueOnce({
          name: 'RequestError',
          message: 'Payload Too Large',
          data: { statusCode: 413 },
        });
        await HomeserverService.putBlob({ url: 'pubky://user/pub/d.json', blob: new Uint8Array([1]) }).catch(
          () => undefined,
        );
        unsubscribe();
        await HomeserverService.putBlob({ url: 'pubky://user/pub/e.json', blob: new Uint8Array([1]) });

        expect(written.mock.calls).toEqual([['/pub/a.json'], ['/pub/b.json'], ['/pub/c.json']]);
      });

      it('should throw INVALID_INPUT when uploading blob without a session to a pubky:// address', async () => {
        mockState.currentSession = null;
        const blobData = new Uint8Array([1, 2, 3]);

        await expect(
          HomeserverService.putBlob({ url: 'pubky://someone/pub/avatar.png', blob: blobData }),
        ).rejects.toMatchObject({
          category: ErrorCategory.Validation,
          code: ValidationErrorCode.INVALID_INPUT,
        });
      });
    });

    describe('list', () => {
      it('should return array of file URLs', async () => {
        const mockFiles = ['file1.json', 'file2.json', 'file3.json'];
        mockState.publicStorageList.mockResolvedValue(mockFiles);

        const result = await HomeserverService.list({ baseDirectory: 'pubky://user/pub/posts/' });

        expect(result).toEqual(mockFiles);
      });

      it('should use session.storage.list for owned directories when session is set', async () => {
        mockState.currentSession = createMockSession();
        const mockFiles = ['pubky://user/pub/posts/file1.json', 'pubky://user/pub/posts/file2.json'];
        mockState.sessionStorageList.mockResolvedValue(mockFiles);

        const result = await HomeserverService.list({ baseDirectory: 'pubky://user/pub/posts/' });

        expect(result).toEqual(mockFiles);
        expect(mockState.sessionStorageList).toHaveBeenCalledWith(
          '/pub/posts/',
          null, // cursor
          false, // reverse
          500, // limit
          false, // shallow
        );
        expect(mockState.publicStorageList).not.toHaveBeenCalled();
      });

      it('should call list with default parameters', async () => {
        mockState.publicStorageList.mockResolvedValue([]);

        await HomeserverService.list({ baseDirectory: 'pubky://user/pub/posts/' });

        expect(mockState.publicStorageList).toHaveBeenCalledWith(
          'pubky://user/pub/posts/',
          null, // cursor
          false, // reverse
          500, // limit
          false, // shallow
        );
      });

      it('should pass pagination parameters to list', async () => {
        mockState.publicStorageList.mockResolvedValue([]);

        await HomeserverService.list({
          baseDirectory: 'pubky://user/pub/posts/',
          cursor: 'cursor123',
          reverse: true,
          limit: 100,
        });

        expect(mockState.publicStorageList).toHaveBeenCalledWith(
          'pubky://user/pub/posts/',
          'cursor123',
          true,
          100,
          false,
        );
      });

      it('should throw INTERNAL_ERROR on list failure', async () => {
        mockState.publicStorageList.mockRejectedValue(new Error('List failed'));

        await expect(HomeserverService.list({ baseDirectory: 'pubky://user/pub/posts/' })).rejects.toMatchObject({
          category: ErrorCategory.Server,
          code: ServerErrorCode.INTERNAL_ERROR,
        });
      });

      it('should return empty array when directory returns 404', async () => {
        mockState.publicStorageList.mockRejectedValue({ data: { statusCode: 404 } });

        const result = await HomeserverService.list({ baseDirectory: 'pubky://user/pub/missing/' });

        expect(result).toEqual([]);
      });
    });

    describe('listAll', () => {
      const baseDirectory = 'pubky://user/pub/posts/';
      const makeFiles = (count: number, offset = 0) =>
        Array.from({ length: count }, (_, i) => `${baseDirectory}file${String(offset + i).padStart(4, '0')}`);

      it('should return all files in a single page when below the page limit', async () => {
        const files = makeFiles(3);
        mockState.publicStorageList.mockResolvedValue(files);

        const result = await HomeserverService.listAll({ baseDirectory });

        expect(result).toEqual(files);
        expect(mockState.publicStorageList).toHaveBeenCalledTimes(1);
        expect(mockState.publicStorageList).toHaveBeenCalledWith(baseDirectory, null, false, 500, false);
      });

      it('should paginate with the last URL as cursor until a short page is returned', async () => {
        const page1 = makeFiles(500);
        const page2 = makeFiles(200, 500);
        mockState.publicStorageList.mockImplementation((_dir: string, cursor: string | null) =>
          Promise.resolve(cursor === null ? page1 : page2),
        );

        const result = await HomeserverService.listAll({ baseDirectory });

        expect(result).toEqual([...page1, ...page2]);
        expect(mockState.publicStorageList).toHaveBeenCalledTimes(2);
        expect(mockState.publicStorageList).toHaveBeenNthCalledWith(2, baseDirectory, page1[499], false, 500, false);
      });

      it('should stop after an empty page when the file count is an exact multiple of the page size', async () => {
        const page1 = makeFiles(500);
        mockState.publicStorageList.mockImplementation((_dir: string, cursor: string | null) =>
          Promise.resolve(cursor === null ? page1 : []),
        );

        const result = await HomeserverService.listAll({ baseDirectory });

        expect(result).toEqual(page1);
        expect(mockState.publicStorageList).toHaveBeenCalledTimes(2);
      });

      it('should propagate list failures', async () => {
        mockState.publicStorageList.mockRejectedValue(new Error('List failed'));

        await expect(HomeserverService.listAll({ baseDirectory })).rejects.toMatchObject({
          category: ErrorCategory.Server,
          code: ServerErrorCode.INTERNAL_ERROR,
        });
      });
    });

    describe('delete', () => {
      it('should call request with DELETE method', async () => {
        mockState.currentSession = createMockSession();

        await HomeserverService.delete('pubky://user/pub/file.json');

        expect(mockState.sessionStorageDelete).toHaveBeenCalledWith('/pub/file.json');
      });

      it('should throw FORBIDDEN error on delete failure with 403', async () => {
        // NOTE: For owned paths, delete uses session.storage.delete
        // handleError extracts status code from error.data.statusCode if available
        mockState.currentSession = createMockSession();
        mockState.sessionStorageDelete.mockRejectedValue({
          name: 'RequestError',
          message: 'Forbidden',
          data: { statusCode: 403 },
        });

        await expect(HomeserverService.delete('pubky://user/pub/protected.json')).rejects.toMatchObject({
          category: ErrorCategory.Auth,
          code: AuthErrorCode.FORBIDDEN,
        });
      });

      describe('notFoundOk', () => {
        const notFound = { name: 'RequestError', message: 'Not Found', data: { statusCode: 404 } };

        beforeEach(() => {
          mockState.currentSession = createMockSession();
        });

        it('should resolve on a 404 without creating an AppError (nothing reaches Sentry)', async () => {
          mockState.sessionStorageDelete.mockRejectedValue(notFound);

          await expect(
            HomeserverService.delete('pubky://user/pub/gone.json', { notFoundOk: true }),
          ).resolves.toBeUndefined();

          expect(mockState.captureAppError).not.toHaveBeenCalled();
        });

        it('should still throw and report NOT_FOUND on a 404 without the option', async () => {
          mockState.sessionStorageDelete.mockRejectedValue(notFound);

          await expect(HomeserverService.delete('pubky://user/pub/gone.json')).rejects.toMatchObject({
            category: ErrorCategory.Client,
            code: ClientErrorCode.NOT_FOUND,
          });

          expect(mockState.captureAppError).toHaveBeenCalledTimes(1);
        });

        it('should still throw and report every other status with the option', async () => {
          mockState.sessionStorageDelete.mockRejectedValue({
            name: 'RequestError',
            message: 'Forbidden',
            data: { statusCode: 403 },
          });

          await expect(
            HomeserverService.delete('pubky://user/pub/protected.json', { notFoundOk: true }),
          ).rejects.toMatchObject({ category: ErrorCategory.Auth, code: AuthErrorCode.FORBIDDEN });

          expect(mockState.captureAppError).toHaveBeenCalledTimes(1);
        });
      });
    });

    describe('deleteIdempotent', () => {
      const testUrl = 'pubky://user/pub/pubky.app/files/file123';

      it('should resolve on a successful first delete', async () => {
        mockState.currentSession = createMockSession();

        await expect(HomeserverService.deleteIdempotent(testUrl)).resolves.toBeUndefined();

        expect(mockState.sessionStorageDelete).toHaveBeenCalledTimes(1);
        expect(mockState.sessionStorageDelete).toHaveBeenCalledWith('/pub/pubky.app/files/file123');
      });

      it('should treat 404 as success without retrying (already gone = desired end state)', async () => {
        mockState.currentSession = createMockSession();
        mockState.sessionStorageDelete.mockRejectedValue({
          name: 'RequestError',
          message: 'Not Found',
          data: { statusCode: 404 },
        });

        await expect(HomeserverService.deleteIdempotent(testUrl)).resolves.toBeUndefined();

        expect(mockState.sessionStorageDelete).toHaveBeenCalledTimes(1);
      });

      it('should not report the absorbed 404 to Sentry (PUBKY-APP-N3)', async () => {
        mockState.currentSession = createMockSession();
        mockState.sessionStorageDelete.mockRejectedValue({
          name: 'RequestError',
          message: 'Not Found',
          data: { statusCode: 404 },
        });

        await HomeserverService.deleteIdempotent(testUrl);

        expect(mockState.captureAppError).not.toHaveBeenCalled();
      });

      it('reports a 404 from credential refresh and rejects after the retry budget', async () => {
        vi.useFakeTimers();
        try {
          mockState.currentSession = createMockSession();
          mockState.sessionStorageDelete.mockRejectedValue({
            name: 'CredentialRefreshError',
            message: 'Grant not found',
            data: { statusCode: 404 },
          });

          await Promise.all([
            expect(HomeserverService.deleteIdempotent(testUrl)).rejects.toMatchObject({
              code: ClientErrorCode.NOT_FOUND,
            }),
            vi.runAllTimersAsync(),
          ]);

          expect(mockState.sessionStorageDelete).toHaveBeenCalledTimes(3);
          expect(mockState.captureAppError).toHaveBeenCalled();
        } finally {
          vi.useRealTimers();
        }
      });

      it('should retry a transient failure and resolve once a later attempt succeeds', async () => {
        vi.useFakeTimers();
        try {
          mockState.currentSession = createMockSession();
          mockState.sessionStorageDelete
            .mockRejectedValueOnce({ name: 'RequestError', message: 'Bad Gateway', data: { statusCode: 502 } })
            .mockResolvedValueOnce(undefined);

          const pending = HomeserverService.deleteIdempotent(testUrl);
          await vi.runAllTimersAsync(); // skips the 500ms backoff between attempts

          await expect(pending).resolves.toBeUndefined();
          expect(mockState.sessionStorageDelete).toHaveBeenCalledTimes(2);
        } finally {
          vi.useRealTimers();
        }
      });

      it('should throw the last error after exhausting all 3 attempts on persistent failure', async () => {
        vi.useFakeTimers();
        try {
          mockState.currentSession = createMockSession();
          mockState.sessionStorageDelete.mockRejectedValue({
            name: 'RequestError',
            message: 'Service Unavailable',
            data: { statusCode: 503 },
          });

          const pending = HomeserverService.deleteIdempotent(testUrl);
          // Attach the rejection expectation before advancing timers so the
          // rejection is never unhandled
          const rejection = expect(pending).rejects.toMatchObject({
            category: ErrorCategory.Server,
            code: ServerErrorCode.SERVICE_UNAVAILABLE,
          });
          await vi.runAllTimersAsync();
          await rejection;

          expect(mockState.sessionStorageDelete).toHaveBeenCalledTimes(3);
        } finally {
          vi.useRealTimers();
        }
      });

      it('should not retry non-transient auth failures beyond the retry budget on 403', async () => {
        // 403 is not 404, so it goes through the retry loop like any other
        // failure and still surfaces after the budget is spent
        vi.useFakeTimers();
        try {
          mockState.currentSession = createMockSession();
          mockState.sessionStorageDelete.mockRejectedValue({
            name: 'RequestError',
            message: 'Forbidden',
            data: { statusCode: 403 },
          });

          const pending = HomeserverService.deleteIdempotent(testUrl);
          const rejection = expect(pending).rejects.toMatchObject({
            category: ErrorCategory.Auth,
            code: AuthErrorCode.FORBIDDEN,
          });
          await vi.runAllTimersAsync();
          await rejection;

          expect(mockState.sessionStorageDelete).toHaveBeenCalledTimes(3);
        } finally {
          vi.useRealTimers();
        }
      });
    });

    describe('deleteUnlessLocked', () => {
      const testUrl = 'pubky://user/priv/app.pubky/v1/index/indexer.lock';

      it('says a path another client holds is locked (423), at once and unreported', async () => {
        mockState.currentSession = createMockSession();
        mockState.sessionStorageDelete.mockRejectedValue({
          name: 'RequestError',
          message: 'Locked',
          data: { statusCode: 423 },
        });

        await expect(HomeserverService.deleteUnlessLocked(testUrl)).resolves.toBe('locked');

        expect(mockState.sessionStorageDelete).toHaveBeenCalledTimes(1);
        expect(mockState.sessionStorageDelete).toHaveBeenCalledWith('/priv/app.pubky/v1/index/indexer.lock');
        expect(mockState.captureAppError).not.toHaveBeenCalled();
      });

      it('counts a missing file as deleted', async () => {
        mockState.currentSession = createMockSession();
        mockState.sessionStorageDelete.mockRejectedValue({
          name: 'RequestError',
          message: 'Not Found',
          data: { statusCode: 404 },
        });

        await expect(HomeserverService.deleteUnlessLocked(testUrl)).resolves.toBe('deleted');
        expect(mockState.captureAppError).not.toHaveBeenCalled();
      });
    });

    describe('get', () => {
      it('should use publicStorage.get for fetching', async () => {
        const testUrl = 'pubky://user/pub/public.json';
        const mockResponse = new Response(JSON.stringify({ data: 'public' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
        mockState.publicStorageGet.mockResolvedValue(mockResponse);

        const result = await HomeserverService.get(testUrl);

        expect(mockState.publicStorageGet).toHaveBeenCalledWith(testUrl);
        expect(result).toBeInstanceOf(Response);
        const jsonData = await result.json();
        expect(jsonData).toEqual({ data: 'public' });
      });

      it('should use session.storage.get for owned paths when session is set', async () => {
        mockState.currentSession = createMockSession();
        const testUrl = 'pubky://user/pub/private.json';
        const mockResponse = new Response(JSON.stringify({ data: 'private' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
        mockState.sessionStorageGet.mockResolvedValue(mockResponse);

        const result = await HomeserverService.get(testUrl);

        expect(mockState.sessionStorageGet).toHaveBeenCalledWith('/pub/private.json');
        expect(mockState.publicStorageGet).not.toHaveBeenCalled();
        expect(result).toBeInstanceOf(Response);
        const jsonData = await result.json();
        expect(jsonData).toEqual({ data: 'private' });
      });

      it('should wrap errors from publicStorage.get as AppError', async () => {
        const testUrl = 'pubky://user/pub/data.json';
        const networkError = new Error('Network request failed');
        mockState.publicStorageGet.mockRejectedValue(networkError);

        await expect(HomeserverService.get(testUrl)).rejects.toMatchObject({
          category: ErrorCategory.Server,
          code: ServerErrorCode.INTERNAL_ERROR,
        });
      });
    });

    describe('getFreshJson', () => {
      const testUrl = 'pubky://user/pub/pubky.app/profile.json';

      it('reads past the browser HTTP cache and returns the parsed body', async () => {
        mockState.clientFetch.mockResolvedValue(
          new Response(JSON.stringify({ name: 'Alice' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );

        await expect(HomeserverService.getFreshJson(testUrl)).resolves.toEqual({ name: 'Alice' });

        expect(mockState.clientFetch).toHaveBeenCalledWith(
          'https://user/pub/pubky.app/profile.json',
          expect.objectContaining({ method: HttpMethod.GET, cache: 'no-store' }),
        );
        expect(mockState.publicStorageGet).not.toHaveBeenCalled();
      });

      it('throws an AppError carrying the HTTP status when the resource is missing', async () => {
        mockState.clientFetch.mockResolvedValue(new Response('', { status: 404 }));

        await expect(HomeserverService.getFreshJson(testUrl)).rejects.toMatchObject({
          context: expect.objectContaining({ statusCode: 404 }),
        });
      });

      it('normalizes a body that breaks off mid-read into an AppError', async () => {
        const readError = new TypeError('terminated');
        const body = new ReadableStream({
          start(controller) {
            controller.error(readError);
          },
        });
        mockState.clientFetch.mockResolvedValue(new Response(body, { status: 200 }));

        await expect(HomeserverService.getFreshJson(testUrl)).rejects.toMatchObject({
          category: ErrorCategory.Server,
          code: ServerErrorCode.UNKNOWN_ERROR,
          service: ErrorService.Homeserver,
          operation: 'getFreshJson',
          cause: readError,
        });
      });
    });

    describe('getFreshBytes', () => {
      const testUrl = 'pubky://user/pub/social/v1/posts/0032PARTQP4G0/0032PARTQP4G1.json';

      it('reads past the browser HTTP cache and returns the body bytes', async () => {
        mockState.clientFetch.mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), { status: 200 }));

        await expect(HomeserverService.getFreshBytes(testUrl)).resolves.toEqual(new Uint8Array([1, 2, 3]));

        expect(mockState.clientFetch).toHaveBeenCalledWith(
          'https://user/pub/social/v1/posts/0032PARTQP4G0/0032PARTQP4G1.json',
          expect.objectContaining({ method: HttpMethod.GET, cache: 'no-store', credentials: 'omit' }),
        );
        expect(mockState.publicStorageGet).not.toHaveBeenCalled();
        expect(mockState.sessionStorageGet).not.toHaveBeenCalled();
      });

      it('rejects a missing resource with an AppError carrying the HTTP status, like getBytes', async () => {
        mockState.clientFetch.mockResolvedValue(new Response('', { status: 404 }));

        await expect(HomeserverService.getFreshBytes(testUrl)).rejects.toMatchObject({
          context: expect.objectContaining({ statusCode: 404 }),
        });
      });

      it('normalizes a body that breaks off mid-read into an AppError', async () => {
        const readError = new TypeError('terminated');
        const body = new ReadableStream({
          start(controller) {
            controller.error(readError);
          },
        });
        mockState.clientFetch.mockResolvedValue(new Response(body, { status: 200 }));

        await expect(HomeserverService.getFreshBytes(testUrl)).rejects.toMatchObject({
          category: ErrorCategory.Server,
          code: ServerErrorCode.UNKNOWN_ERROR,
          service: ErrorService.Homeserver,
          operation: 'getFreshBytes',
          cause: readError,
        });
      });
    });

    describe('getBytesIfExists', () => {
      const OWNED_URL = 'pubky://user/pub/marker.json';

      beforeEach(() => {
        mockState.currentSession = createMockSession();
      });

      it('reports the server write time, so callers can order by it', async () => {
        mockState.sessionStorageGet.mockResolvedValue(
          new Response('bytes', { status: 200, headers: { 'last-modified': 'Wed, 05 Aug 2026 10:00:00 GMT' } }),
        );

        const result = await HomeserverService.getBytesIfExists(OWNED_URL);

        expect(result?.modifiedAt).toBe(Date.UTC(2026, 7, 5, 10, 0, 0));
      });

      it.each([
        ['no last-modified header', {}],
        ['an unparseable last-modified header', { 'last-modified': 'not a date' }],
      ])('still returns the bytes with a null time given %s', async (_label, headers) => {
        mockState.sessionStorageGet.mockResolvedValue(new Response('bytes', { status: 200, headers }));

        const result = await HomeserverService.getBytesIfExists(OWNED_URL);

        expect(result?.modifiedAt).toBeNull();
        expect(new TextDecoder().decode(result?.bytes)).toBe('bytes');
      });

      it('should return the bytes of an owned resource', async () => {
        mockState.sessionStorageGet.mockResolvedValue(new Response('hello', { status: 200 }));

        const result = await HomeserverService.getBytesIfExists(OWNED_URL);

        expect(mockState.sessionStorageGet).toHaveBeenCalledWith('/pub/marker.json');
        expect(new TextDecoder().decode(result?.bytes)).toBe('hello');
      });

      it('should reject missing authentication without treating it as a missing file', async () => {
        mockState.currentSession = null;

        await expect(HomeserverService.getBytesIfExists(OWNED_URL)).rejects.toMatchObject({
          code: AuthErrorCode.UNAUTHORIZED,
        });
        expect(mockState.sessionStorageGet).not.toHaveBeenCalled();
      });

      it('should return null when the resource is absent (404 response)', async () => {
        mockState.sessionStorageGet.mockResolvedValue(new Response('not found', { status: 404 }));

        await expect(HomeserverService.getBytesIfExists(OWNED_URL)).resolves.toBeNull();
      });

      // `storage.get` resolves for any status, so a non-404 failure must not be read as "absent" —
      // the resource may exist and the caller would record a false absence.
      it.each([
        // 401 must classify as SESSION_EXPIRED like every other read (`assertOk`), not UNAUTHORIZED.
        [401, ErrorCategory.Auth, AuthErrorCode.SESSION_EXPIRED],
        [403, ErrorCategory.Auth, AuthErrorCode.FORBIDDEN],
        [500, ErrorCategory.Server, ServerErrorCode.INTERNAL_ERROR],
      ])('should reject on a %i response instead of reporting absence', async (status, category, code) => {
        mockState.sessionStorageGet.mockResolvedValue(new Response('nope', { status }));

        await expect(HomeserverService.getBytesIfExists(OWNED_URL)).rejects.toMatchObject({ category, code });
      });

      it('should return null when the SDK rejects with a 404', async () => {
        mockState.sessionStorageGet.mockRejectedValue(Object.assign(new Error('Not found'), { statusCode: 404 }));

        await expect(HomeserverService.getBytesIfExists(OWNED_URL)).resolves.toBeNull();
      });

      it('should reject when the SDK rejects for any other reason', async () => {
        mockState.sessionStorageGet.mockRejectedValue(new Error('Network request failed'));

        await expect(HomeserverService.getBytesIfExists(OWNED_URL)).rejects.toMatchObject({
          category: ErrorCategory.Server,
          code: ServerErrorCode.INTERNAL_ERROR,
        });
      });
    });

    describe('exists', () => {
      const testUrl = 'pubky://user/pub/resource.json';

      it('should return true for an owned resource that exists', async () => {
        mockState.currentSession = createMockSession();
        mockState.sessionStorageExists.mockResolvedValue(true);

        await expect(HomeserverService.exists(testUrl)).resolves.toBe(true);

        expect(mockState.sessionStorageExists).toHaveBeenCalledWith('/pub/resource.json');
        expect(mockState.publicStorageExists).not.toHaveBeenCalled();
      });

      it('should return false without error logging when an owned resource is missing', async () => {
        mockState.currentSession = createMockSession();
        mockState.sessionStorageExists.mockResolvedValue(false);

        await expect(HomeserverService.exists(testUrl)).resolves.toBe(false);

        expect(Logger.error).not.toHaveBeenCalled();
      });

      it('should normalize unexpected owned-storage failures', async () => {
        mockState.currentSession = createMockSession();
        mockState.sessionStorageExists.mockRejectedValue(new Error('Network failure'));

        await expect(HomeserverService.exists(testUrl)).rejects.toMatchObject({
          category: ErrorCategory.Server,
          code: ServerErrorCode.INTERNAL_ERROR,
        });
      });

      it('should preserve session-expiration handling for owned-storage failures', async () => {
        mockState.currentSession = createMockSession();
        mockState.sessionStorageExists.mockRejectedValue({
          name: 'RequestError',
          message: 'Session expired',
          data: { statusCode: 401 },
        });

        await expect(HomeserverService.exists(testUrl)).rejects.toMatchObject({
          category: ErrorCategory.Auth,
          code: AuthErrorCode.SESSION_EXPIRED,
        });
      });

      it('should use publicStorage.exists when the resource is not owned', async () => {
        mockState.publicStorageExists.mockResolvedValue(true);

        await expect(HomeserverService.exists(testUrl)).resolves.toBe(true);

        expect(mockState.publicStorageExists).toHaveBeenCalledWith(testUrl);
        expect(mockState.sessionStorageExists).not.toHaveBeenCalled();
      });

      it('should return false without error logging when a public resource is missing', async () => {
        mockState.publicStorageExists.mockResolvedValue(false);

        await expect(HomeserverService.exists(testUrl)).resolves.toBe(false);

        expect(Logger.error).not.toHaveBeenCalled();
      });

      it('should normalize unexpected public-storage failures', async () => {
        mockState.publicStorageExists.mockRejectedValue(new Error('Network failure'));

        await expect(HomeserverService.exists(testUrl)).rejects.toMatchObject({
          category: ErrorCategory.Server,
          code: ServerErrorCode.INTERNAL_ERROR,
        });
      });

      it('should return true for a successful HTTP response', async () => {
        const httpUrl = 'https://example.com/resource.json';
        mockState.clientFetch.mockResolvedValue(new Response('{}', { status: 200 }));

        await expect(HomeserverService.exists(httpUrl)).resolves.toBe(true);

        expect(mockState.clientFetch).toHaveBeenCalledWith(httpUrl, { credentials: 'omit' });
      });

      it('should return false without error logging for an HTTP 404', async () => {
        mockState.clientFetch.mockResolvedValue(new Response('', { status: 404 }));

        await expect(HomeserverService.exists('https://example.com/missing.json')).resolves.toBe(false);

        expect(Logger.error).not.toHaveBeenCalled();
      });

      it('should normalize an unexpected HTTP response', async () => {
        mockState.clientFetch.mockResolvedValue(new Response('Server error', { status: 500 }));

        await expect(HomeserverService.exists('https://example.com/broken.json')).rejects.toMatchObject({
          category: ErrorCategory.Server,
          code: ServerErrorCode.INTERNAL_ERROR,
        });
      });

      it('should preserve session-expiration handling for HTTP responses', async () => {
        mockState.clientFetch.mockResolvedValue(new Response('Session expired', { status: 401 }));

        await expect(HomeserverService.exists('https://example.com/private.json')).rejects.toMatchObject({
          category: ErrorCategory.Auth,
          code: AuthErrorCode.SESSION_EXPIRED,
        });
      });
    });
  });

  // ===========================================================================
  // EDGE CASES & ERROR HANDLING
  // ===========================================================================

  describe('Edge Cases & Error Handling', () => {
    describe('handleError (private)', () => {
      it('should re-throw AppError instances without wrapping', async () => {
        const { Err: FreshErr } = await import('@/libs/error/error.factories');
        const appError = FreshErr.auth(AuthErrorCode.UNAUTHORIZED, 'Already an AppError', {
          service: ErrorService.Homeserver,
          operation: 'test',
        });
        mockState.sessionSignout.mockRejectedValue(appError);

        try {
          await HomeserverService.logout({ session: createMockSession() });
          expect.fail('Should have thrown');
        } catch (error) {
          // Should be the exact same error instance (not wrapped)
          expect(error).toBe(appError);
          expect((error as AppError).category).toBe(ErrorCategory.Auth);
          expect((error as AppError).code).toBe(AuthErrorCode.UNAUTHORIZED);
          expect((error as AppError).message).toBe('Already an AppError');
        }
      });
    });

    describe('Session expiration handling', () => {
      it('should include endpoint in SESSION_EXPIRED error context', async () => {
        const testUrl = 'pubky://user/pub/data.json';
        mockState.currentSession = createMockSession();
        mockState.sessionStorageGet.mockResolvedValue(new Response('Session expired', { status: 401 }));

        try {
          await HomeserverService.request({ method: HttpMethod.GET, url: testUrl });
          expect.fail('Should have thrown');
        } catch (error) {
          // Use name check instead of instanceof due to module reset
          expect((error as Error).name).toBe('AppError');
          expect((error as AppError).context?.endpoint).toContain('user/pub/data.json');
        }
      });

      it('should use custom error message from 401 response body', async () => {
        const customMessage = 'Your session has expired, please login again';
        mockState.currentSession = createMockSession();
        mockState.sessionStorageGet.mockResolvedValue(new Response(customMessage, { status: 401 }));

        try {
          await HomeserverService.request({ method: HttpMethod.GET, url: 'pubky://user/pub/data.json' });
          expect.fail('Should have thrown');
        } catch (error) {
          // Use name check instead of instanceof due to module reset
          expect((error as Error).name).toBe('AppError');
          expect((error as AppError).message).toBe(customMessage);
        }
      });
    });

    describe('generateSignupToken (via API route)', () => {
      it('should fetch token from server-side API route', async () => {
        const expectedToken = 'generated-signup-token-123';
        mockFetch.mockResolvedValue(
          new Response(JSON.stringify({ token: expectedToken }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );

        const result = await HomeserverService.generateSignupToken();

        expect(mockFetch).toHaveBeenCalledWith('/api/dev/signup-token', { method: 'GET' });
        expect(result).toBe(expectedToken);
      });

      it('should throw FORBIDDEN error for 403 response', async () => {
        mockFetch.mockResolvedValue(
          new Response(JSON.stringify({ error: 'Forbidden' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          }),
        );

        await expect(HomeserverService.generateSignupToken()).rejects.toMatchObject({
          category: ErrorCategory.Auth,
          code: AuthErrorCode.FORBIDDEN,
        });
      });

      it('should throw UNEXPECTED_ERROR when no token received', async () => {
        mockFetch.mockResolvedValue(
          new Response(JSON.stringify({}), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );

        await expect(HomeserverService.generateSignupToken()).rejects.toMatchObject({
          category: ErrorCategory.Server,
          code: ServerErrorCode.UNKNOWN_ERROR,
        });
      });

      it('should return token from JSON response', async () => {
        const expectedToken = 'token-from-json';
        mockFetch.mockResolvedValue(
          new Response(JSON.stringify({ token: expectedToken }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );

        const result = await HomeserverService.generateSignupToken();

        expect(result).toBe(expectedToken);
      });
    });

    describe('subscribeUserEventStream', () => {
      const MUTES = '/pub/pubky.app/mutes/';
      const LAST_READ = '/pub/pubky.app/last_read';
      const HOMESERVER_Z32 = 'homeserver-z32';
      const USER = 'user-pubky';

      function subscribe(overrides: { cursor?: string | null; paths?: string[]; signal?: AbortSignal } = {}) {
        return HomeserverService.subscribeUserEventStream({
          userZ32: USER,
          cursor: overrides.cursor ?? null,
          paths: overrides.paths ?? [MUTES],
          signal: overrides.signal ?? new AbortController().signal,
        });
      }

      function sseBody(...chunks: string[]): ReadableStream<Uint8Array> {
        const encoder = new TextEncoder();
        return new ReadableStream<Uint8Array>({
          start(controller) {
            for (const chunk of chunks) {
              controller.enqueue(encoder.encode(chunk));
            }
            controller.close();
          },
        });
      }

      function okResponse(body: ReadableStream<Uint8Array>): Response {
        return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
      }

      /** A fetch that waits for response headers until its signal aborts, as the browser's does. */
      function fetchAwaitingHeaders() {
        mockState.clientFetch.mockImplementation(
          (_url: string, init: RequestInit) =>
            new Promise<Response>((_resolve, reject) => {
              init.signal?.addEventListener(
                'abort',
                () => reject(new DOMException('signal is aborted without reason', 'AbortError')),
                { once: true },
              );
            }),
        );
      }

      async function readAll(stream: ReadableStream<unknown>): Promise<unknown[]> {
        const values: unknown[] = [];
        const reader = stream.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) return values;
          values.push(value);
        }
      }

      beforeEach(() => {
        mockState.getHomeserverOf.mockResolvedValue({ z32: () => HOMESERVER_Z32 });
        mockState.clientFetch.mockResolvedValue(okResponse(sseBody()));
      });

      it('sends the SDK’s anonymous events-stream request for the union of paths with the caller’s signal', async () => {
        const abort = new AbortController();

        await subscribe({ cursor: '41', paths: [MUTES, LAST_READ], signal: abort.signal });

        expect(mockState.clientFetch).toHaveBeenCalledOnce();
        const [url, init] = mockState.clientFetch.mock.calls[0] as [string, RequestInit];
        const sent = new URL(url);
        expect(`${sent.origin}${sent.pathname}`).toBe(`https://${HOMESERVER_Z32}/events-stream`);
        expect(sent.searchParams.getAll('user')).toEqual([`${USER}:41`]);
        expect(sent.searchParams.get('live')).toBe('true');
        expect(sent.searchParams.getAll('path')).toEqual([MUTES, LAST_READ]);
        expect(init).toMatchObject({ method: HttpMethod.GET, credentials: 'omit', signal: abort.signal });
      });

      it.each(['/priv/social/v1/mutes/', '/priv/app.pubky/v1/last_read.json'])(
        'refuses the private path %s before any request: a session-bound stream holds the session lock while its headers are outstanding',
        async (privatePath) => {
          const error = (await subscribe({ paths: [MUTES, privatePath] }).catch(
            (caught: unknown) => caught,
          )) as AppError;

          expect(error).toMatchObject({
            category: ErrorCategory.Client,
            code: ClientErrorCode.BAD_REQUEST,
            service: ErrorService.Homeserver,
            operation: 'subscribeUserEventStreamPrivatePath',
          });
          expect(error.message).toContain('ADR-0014');
          expect(shouldDropAppErrorFromSentry(error)).toBe(false);
          expect(mockState.getHomeserverOf).not.toHaveBeenCalled();
          expect(mockState.clientFetch).not.toHaveBeenCalled();
        },
      );

      it('replays from the start without a cursor', async () => {
        await subscribe({ cursor: null });

        const [url] = mockState.clientFetch.mock.calls[0] as [string];
        expect(new URL(url).searchParams.getAll('user')).toEqual([USER]);
      });

      it('decodes PUT and DEL events, across chunk and CRLF boundaries, and skips comments and malformed events', async () => {
        mockState.clientFetch.mockResolvedValue(
          okResponse(
            sseBody(
              ': keep-alive\n\n',
              `event: PUT\ndata: pubky://${USER}${LAST_READ}\ndata: cursor: 7\ndata: content_hash: aGFzaA==\n\n`,
              `event: DEL\r\ndata: pubky://${USER}${MUTES}bob\r`,
              '\ndata: cursor: 8\r\n\r\n',
              `event: MOVE\ndata: pubky://${USER}${MUTES}x\ndata: cursor: 9\n\n`,
              `event: PUT\ndata: pubky://${USER}${MUTES}y\n\n`,
              `event: PUT\ndata: pubky://${USER}${MUTES}z\ndata: cursor: ten\n\n`,
              `event: PUT\ndata: pubky://${USER}${MUTES}carol\ndata: cursor: 11\n\n`,
            ),
          ),
        );

        const events = await readAll(await subscribe());

        expect(events).toEqual([
          { cursor: '7', eventType: 'PUT', path: LAST_READ },
          { cursor: '8', eventType: 'DEL', path: `${MUTES}bob` },
          { cursor: '11', eventType: 'PUT', path: `${MUTES}carol` },
        ]);
      });

      it('aborts a request still waiting for response headers and resolves to a closed stream', async () => {
        fetchAwaitingHeaders();
        const abort = new AbortController();

        const subscribing = subscribe({ signal: abort.signal });
        await vi.waitFor(() => expect(mockState.clientFetch).toHaveBeenCalledOnce());
        abort.abort();
        const stream = await subscribing;

        const [, init] = mockState.clientFetch.mock.calls[0] as [string, RequestInit];
        expect(init.signal?.aborted).toBe(true);
        await expect(stream.getReader().read()).resolves.toEqual({ done: true, value: undefined });
      });

      it('sends no request when the signal aborts while the homeserver is being resolved', async () => {
        let resolveHomeserver!: (homeserver: { z32: () => string }) => void;
        mockState.getHomeserverOf.mockReturnValue(
          new Promise((resolve) => {
            resolveHomeserver = resolve;
          }),
        );
        const abort = new AbortController();

        const subscribing = subscribe({ signal: abort.signal });
        abort.abort();
        resolveHomeserver({ z32: () => HOMESERVER_Z32 });
        const stream = await subscribing;

        expect(mockState.clientFetch).not.toHaveBeenCalled();
        await expect(stream.getReader().read()).resolves.toEqual({ done: true, value: undefined });
      });

      it('cancels the response body when the signal aborts, ending a pending read', async () => {
        const cancel = vi.fn();
        mockState.clientFetch.mockResolvedValue(okResponse(new ReadableStream<Uint8Array>({ cancel })));
        const abort = new AbortController();

        const stream = await subscribe({ signal: abort.signal });
        const pending = stream.getReader().read();
        abort.abort();

        await expect(pending).resolves.toEqual({ done: true, value: undefined });
        expect(cancel).toHaveBeenCalledOnce();
      });

      it('drops a connection failure on subscribe using the SDK reason and operation', async () => {
        mockState.clientFetch.mockRejectedValue(
          Object.assign(new Error('Connection failed'), { name: 'RequestError', data: { reason: 'Connection' } }),
        );

        // beforeEach resets modules, so the service's AppError class is a different instance
        // from this file's static import: assert structurally, like the rest of this file.
        const error = (await subscribe().catch((caught: unknown) => caught)) as AppError;

        expect(error).toMatchObject({
          service: ErrorService.Homeserver,
          operation: HOMESERVER_EVENT_STREAM_SUBSCRIBE_OPERATION,
          category: ErrorCategory.Network,
          code: NetworkErrorCode.CONNECTION_FAILED,
        });
        expect(shouldDropAppErrorFromSentry(error)).toBe(true);
      });

      it('drops a homeserver 503 on subscribe from Sentry like other connect failures', async () => {
        mockState.clientFetch.mockResolvedValue(new Response('', { status: 503 }));

        const error = (await subscribe().catch((caught: unknown) => caught)) as AppError;

        expect(error).toMatchObject({
          service: ErrorService.Homeserver,
          operation: HOMESERVER_EVENT_STREAM_SUBSCRIBE_OPERATION,
          category: ErrorCategory.Server,
          code: ServerErrorCode.SERVICE_UNAVAILABLE,
        });
        expect(shouldDropAppErrorFromSentry(error)).toBe(true);
      });

      it('keeps a homeserver authorization rejection on subscribe reportable', async () => {
        mockState.clientFetch.mockResolvedValue(new Response('', { status: 401 }));

        const error = (await subscribe().catch((caught: unknown) => caught)) as AppError;

        expect(error).toMatchObject({
          service: ErrorService.Homeserver,
          operation: HOMESERVER_EVENT_STREAM_SUBSCRIBE_OPERATION,
          category: ErrorCategory.Auth,
        });
        expect(shouldDropAppErrorFromSentry(error)).toBe(false);
      });

      it('drops PKARR resolution failures on subscribe from Sentry like other connect failures', async () => {
        // The subscribe resolves the user's homeserver from PKARR first; a relay failure there
        // rejects with PkarrError (Network), and the coordinator reconnects with backoff by design.
        mockState.getHomeserverOf.mockRejectedValue({ name: 'PkarrError', message: 'relay unreachable' });

        const error = (await subscribe().catch((caught: unknown) => caught)) as AppError;

        expect(mockState.clientFetch).not.toHaveBeenCalled();
        expect(error).toMatchObject({
          service: ErrorService.Homeserver,
          operation: HOMESERVER_EVENT_STREAM_SUBSCRIBE_OPERATION,
          category: ErrorCategory.Network,
          code: NetworkErrorCode.CONNECTION_FAILED,
        });
        expect(shouldDropAppErrorFromSentry(error)).toBe(true);
      });

      it('fails like a PKARR lookup when the user has no homeserver record', async () => {
        mockState.getHomeserverOf.mockResolvedValue(undefined);

        const error = (await subscribe().catch((caught: unknown) => caught)) as AppError;

        expect(mockState.clientFetch).not.toHaveBeenCalled();
        expect(error).toMatchObject({
          service: ErrorService.Homeserver,
          operation: HOMESERVER_EVENT_STREAM_SUBSCRIBE_OPERATION,
          category: ErrorCategory.Network,
          code: NetworkErrorCode.CONNECTION_FAILED,
        });
        expect(shouldDropAppErrorFromSentry(error)).toBe(true);
      });
    });

    describe('local index reads', () => {
      const HOMESERVER_Z32 = 'homeserver-z32';
      const POSTS = '/pub/social/v1/posts/';
      const encoder = new TextEncoder();

      /** A fetch that waits for response headers until its signal aborts, as the browser's does. */
      function fetchAwaitingHeaders() {
        mockState.clientFetch.mockImplementation(
          (_url: string, init: RequestInit) =>
            new Promise<Response>((_resolve, reject) => {
              init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
            }),
        );
      }

      const LIMITS = { maxBytes: 1024, timeoutMs: 20_000 };

      it('reads one anonymous, non-live page for several users with their own cursors', async () => {
        mockState.currentSession = createMockSession();
        const body = encoder.encode(
          `event: PUT\ndata: pubky://alice${POSTS}0033\ndata: cursor: 12\ndata: content_hash: aGFzaA==\n\n` +
            `event: DEL\ndata: pubky://bob${POSTS}0034\ndata: cursor: 13\n\n` +
            `event: PUT\ndata: pubky://bob${POSTS}0035\ndata: cursor: 14\n`,
        );
        mockState.clientFetch.mockResolvedValue(new Response(body, { status: 200 }));
        const onReceived = vi.fn();

        const events = await HomeserverService.readPublicEventPage({
          homeserverZ32: HOMESERVER_Z32,
          users: [
            { userZ32: 'alice', cursor: '7' },
            { userZ32: 'bob', cursor: null },
          ],
          paths: [POSTS, '/pub/social/v1/profile.json'],
          limit: 500,
          reverse: true,
          onReceived,
        });

        expect(onReceived).toHaveBeenCalledWith(body.byteLength);

        const [url, init] = mockState.clientFetch.mock.calls[0] as [string, RequestInit];
        const sent = new URL(url);
        expect(`${sent.origin}${sent.pathname}`).toBe(`https://${HOMESERVER_Z32}/events-stream`);
        expect(sent.searchParams.getAll('user')).toEqual(['alice:7', 'bob']);
        expect(sent.searchParams.get('limit')).toBe('500');
        expect(sent.searchParams.get('reverse')).toBe('true');
        expect(sent.searchParams.has('live')).toBe(false);
        expect(sent.searchParams.getAll('path')).toEqual([POSTS, '/pub/social/v1/profile.json']);
        expect(init).toMatchObject({ method: HttpMethod.GET, credentials: 'omit' });
        expect(mockState.sessionStorageGet).not.toHaveBeenCalled();
        // The last event never got its closing blank line.
        expect(events).toEqual([
          { owner: 'alice', cursor: '12', eventType: 'PUT', path: `${POSTS}0033`, contentHash: 'aGFzaA==' },
          { owner: 'bob', cursor: '13', eventType: 'DEL', path: `${POSTS}0034` },
        ]);
      });

      it('rejects a 429 with its retry-after, kept out of Sentry', async () => {
        mockState.clientFetch.mockResolvedValue(new Response('', { status: 429, headers: { 'retry-after': '7' } }));

        const error = (await HomeserverService.readPublicEventPage({
          homeserverZ32: HOMESERVER_Z32,
          users: [{ userZ32: 'alice', cursor: null }],
          paths: [POSTS],
          limit: 10,
          reverse: false,
        }).catch((caught: unknown) => caught)) as AppError;

        expect(error).toMatchObject({ service: ErrorService.Homeserver, context: { statusCode: 429, retryAfter: 7 } });
        expect(shouldDropAppErrorFromSentry(error)).toBe(true);
      });

      it('aborts a page the homeserver holds past the read deadline', async () => {
        vi.useFakeTimers();
        try {
          fetchAwaitingHeaders();
          const reading = HomeserverService.readPublicEventPage({
            homeserverZ32: HOMESERVER_Z32,
            users: [{ userZ32: 'alice', cursor: null }],
            paths: [POSTS],
            limit: 10,
            reverse: false,
          }).catch((caught: unknown) => caught);

          await vi.advanceTimersByTimeAsync(20_000);

          const error = (await reading) as AppError;
          const [, init] = mockState.clientFetch.mock.calls[0] as [string, RequestInit];
          expect(init.signal?.aborted).toBe(true);
          expect(error).toMatchObject({ service: ErrorService.Homeserver });
          expect(shouldDropAppErrorFromSentry(error)).toBe(true);
        } finally {
          vi.useRealTimers();
        }
      });

      it('aborts a page when the caller’s signal fires', async () => {
        fetchAwaitingHeaders();
        const abort = new AbortController();

        const reading = HomeserverService.readPublicEventPage({
          homeserverZ32: HOMESERVER_Z32,
          users: [{ userZ32: 'alice', cursor: null }],
          paths: [POSTS],
          limit: 10,
          reverse: false,
          signal: abort.signal,
        }).catch((caught: unknown) => caught);
        await vi.waitFor(() => expect(mockState.clientFetch).toHaveBeenCalledOnce());
        abort.abort();

        await expect(reading).resolves.toMatchObject({ service: ErrorService.Homeserver });
        const [, init] = mockState.clientFetch.mock.calls[0] as [string, RequestInit];
        expect(init.signal?.aborted).toBe(true);
      });

      it('reads a public file anonymously, even the signed-in user’s own, and a 404 as null', async () => {
        mockState.currentSession = createMockSession();
        mockState.clientFetch
          .mockResolvedValueOnce(new Response(encoder.encode('{"name":"alice"}'), { status: 200 }))
          .mockResolvedValueOnce(new Response('', { status: 404 }));

        const bytes = await HomeserverService.getPublicFileBytes({
          url: 'pubky://user/pub/social/v1/profile.json',
          ...LIMITS,
        });
        const missing = await HomeserverService.getPublicFileBytes({
          url: 'pubky://user/pub/social/v1/gone.json',
          ...LIMITS,
        });

        expect(new TextDecoder().decode(bytes ?? new Uint8Array())).toBe('{"name":"alice"}');
        expect(missing).toBeNull();
        expect(mockState.clientFetch).toHaveBeenCalledWith(
          'https://user/pub/social/v1/profile.json',
          expect.objectContaining({ method: HttpMethod.GET, credentials: 'omit' }),
        );
        expect(mockState.sessionStorageGet).not.toHaveBeenCalled();
      });

      it('reads a page at the fetch priority asked', async () => {
        mockState.clientFetch.mockResolvedValueOnce(new Response('', { status: 200 }));

        await HomeserverService.readPublicEventPage({
          homeserverZ32: HOMESERVER_Z32,
          users: [{ userZ32: 'alice', cursor: null }],
          paths: [POSTS],
          limit: 10,
          reverse: false,
          priority: 'low',
        });

        expect(mockState.clientFetch).toHaveBeenCalledWith(
          expect.any(String),
          expect.objectContaining({ priority: 'low' }),
        );
      });

      it('reads a file at the fetch priority asked', async () => {
        mockState.clientFetch.mockResolvedValueOnce(new Response(encoder.encode('{}'), { status: 200 }));

        await HomeserverService.getPublicFileBytes({
          url: 'https://hs/storage/user/pub/social/v1/tags/x',
          ...LIMITS,
          priority: 'low',
        });

        expect(mockState.clientFetch).toHaveBeenCalledWith(
          'https://hs/storage/user/pub/social/v1/tags/x',
          expect.objectContaining({ priority: 'low' }),
        );
      });

      it('reads a file addressed to a homeserver as given', async () => {
        mockState.clientFetch.mockResolvedValueOnce(new Response(encoder.encode('{}'), { status: 200 }));

        await HomeserverService.getPublicFileBytes({
          url: 'https://hs/storage/user/pub/social/v1/profile.json',
          ...LIMITS,
        });

        expect(mockState.clientFetch).toHaveBeenCalledWith(
          'https://hs/storage/user/pub/social/v1/profile.json',
          expect.objectContaining({ method: HttpMethod.GET, credentials: 'omit' }),
        );
      });

      it('rejects a failed file read with an error kept out of Sentry', async () => {
        mockState.clientFetch.mockResolvedValue(new Response('', { status: 503 }));

        const error = (await HomeserverService.getPublicFileBytes({
          url: 'pubky://alice/pub/social/v1/a.json',
          ...LIMITS,
        }).catch((caught: unknown) => caught)) as AppError;

        expect(error).toMatchObject({ service: ErrorService.Homeserver, category: ErrorCategory.Server });
        expect(shouldDropAppErrorFromSentry(error)).toBe(true);
      });

      /** A 200 whose body is `chunks`, counting the chunks the reader pulled, with `Content-Length` when given. */
      function chunkedResponse(chunks: Uint8Array[], contentLength?: number) {
        const state = { pulled: 0, cancelled: false };
        const body = new ReadableStream<Uint8Array>({
          pull(controller) {
            if (state.pulled === chunks.length) {
              controller.close();
              return;
            }
            controller.enqueue(chunks[state.pulled]);
            state.pulled += 1;
          },
          cancel() {
            state.cancelled = true;
          },
        });
        const headers = contentLength === undefined ? undefined : { 'content-length': String(contentLength) };
        return { response: new Response(body, { status: 200, headers }), state };
      }

      it('refuses a file whose stated length is over the cap without reading its body', async () => {
        const { response, state } = chunkedResponse([new Uint8Array(8)], 8);
        mockState.clientFetch.mockResolvedValue(response);

        const error = (await HomeserverService.getPublicFileBytes({
          url: 'pubky://alice/pub/social/v1/files/big.mp4',
          maxBytes: 4,
          timeoutMs: 1000,
        }).catch((caught: unknown) => caught)) as AppError;

        expect(error).toMatchObject({ service: ErrorService.Homeserver, code: ClientErrorCode.PAYLOAD_TOO_LARGE });
        expect(shouldDropAppErrorFromSentry(error)).toBe(true);
        expect(state.pulled).toBeLessThanOrEqual(1);
        expect(state.cancelled).toBe(true);
      });

      it('stops reading a file without a stated length once its bytes pass the cap', async () => {
        const chunks = Array.from({ length: 10 }, () => new Uint8Array(3));
        const { response, state } = chunkedResponse(chunks);
        mockState.clientFetch.mockResolvedValue(response);

        const error = await HomeserverService.getPublicFileBytes({
          url: 'pubky://alice/pub/social/v1/files/big.mp4',
          maxBytes: 7,
          timeoutMs: 1000,
        }).catch((caught: unknown) => caught);

        expect(error).toMatchObject({ code: ClientErrorCode.PAYLOAD_TOO_LARGE });
        expect(state.pulled).toBeLessThan(chunks.length);
        expect(state.cancelled).toBe(true);
      });

      it('reads a file at the cap whole, chunk by chunk', async () => {
        const { response } = chunkedResponse([new Uint8Array([1, 2]), new Uint8Array([3, 4])]);
        mockState.clientFetch.mockResolvedValue(response);

        const bytes = await HomeserverService.getPublicFileBytes({
          url: 'pubky://alice/pub/social/v1/files/a.png',
          maxBytes: 4,
          timeoutMs: 1000,
        });

        expect([...(bytes ?? [])]).toEqual([1, 2, 3, 4]);
      });

      it('aborts a file read past the deadline the caller gives', async () => {
        vi.useFakeTimers();
        try {
          fetchAwaitingHeaders();
          const reading = HomeserverService.getPublicFileBytes({
            url: 'pubky://alice/pub/social/v1/files/a.mp4',
            maxBytes: 10,
            timeoutMs: 60_000,
          }).catch((caught: unknown) => caught);

          await vi.advanceTimersByTimeAsync(59_999);
          const [, init] = mockState.clientFetch.mock.calls[0] as [string, RequestInit];
          expect(init.signal?.aborted).toBe(false);
          await vi.advanceTimersByTimeAsync(1);

          expect(init.signal?.aborted).toBe(true);
          expect(await reading).toMatchObject({ service: ErrorService.Homeserver });
        } finally {
          vi.useRealTimers();
        }
      });

      it('leaves the same failure on the app’s own public reads reportable', async () => {
        mockState.clientFetch.mockResolvedValue(new Response('', { status: 503 }));

        const error = (await HomeserverService.getFreshBytes('pubky://alice/pub/social/v1/a.json').catch(
          (caught: unknown) => caught,
        )) as AppError;

        expect(error).toMatchObject({ service: ErrorService.Homeserver, category: ErrorCategory.Server });
        expect(shouldDropAppErrorFromSentry(error)).toBe(false);
      });
    });

    describe('URL resolution', () => {
      it('should use session storage paths for pubky URLs', async () => {
        mockState.currentSession = createMockSession();
        mockState.sessionStorageGet.mockResolvedValue(new Response('{}', { status: 200 }));

        await HomeserverService.request({ method: HttpMethod.GET, url: 'pubky://user/pub/data.json' });

        expect(mockState.sessionStorageGet).toHaveBeenCalledWith('/pub/data.json');
      });
    });
  });
});

describe('SDK grant session persistence', () => {
  beforeEach(() => vi.clearAllMocks());
  it('stores a grant using the browser store and exposes only a reference and public metadata', async () => {
    const { HomeserverService } = await import('./homeserver');
    const { getAuthClientId } = await import('@/config/auth');
    const metadata = {
      clientId: getAuthClientId(),
      grantId: 'grant-id',
      grantExpiresAt: 2_000_000_000,
      tokenExpiresAt: 1_900_000_000,
    };
    const session = asOpaque<Session>({ grant: { sessionInfo: vi.fn().mockResolvedValue(metadata) }, export: vi.fn() });
    mockState.saveGrant.mockResolvedValue({ id: 'sdk-record' });
    expect(await HomeserverService.saveSession(session)).toEqual({
      kind: 'grant',
      sessionStoreId: 'sdk-record',
      ...metadata,
    });
    expect(mockState.saveGrant).toHaveBeenCalledWith(session);
    expect(session.export).not.toHaveBeenCalled();
  });
  it('does not save a grant bound to another app', async () => {
    const { HomeserverService } = await import('./homeserver');
    const session = asOpaque<Session>({
      grant: { sessionInfo: vi.fn().mockResolvedValue({ clientId: 'another-app' }) },
    });
    await expect(HomeserverService.saveSession(session)).rejects.toMatchObject({ code: AuthErrorCode.UNAUTHORIZED });
    expect(mockState.saveGrant).not.toHaveBeenCalled();
  });
  it('signs out directly without triggering an authenticated storage request', async () => {
    const { HomeserverService } = await import('./homeserver');
    const session = asOpaque<Session>({
      grant: {},
      storage: { get: vi.fn().mockResolvedValue(new Response(null, { status: 404 })) },
      signout: vi.fn(),
    });
    await HomeserverService.logout({ session });
    expect(session.storage.get).not.toHaveBeenCalled();
    expect(session.signout).toHaveBeenCalledOnce();
  });
  it('does not falsely report signout if the SDK rejects its logout proof', async () => {
    const { HomeserverService } = await import('./homeserver');
    const session = asOpaque<Session>({
      grant: {},
      storage: { get: vi.fn().mockResolvedValue(new Response(null, { status: 401 })) },
      signout: vi.fn().mockRejectedValue({ name: 'AuthenticationError', message: 'Invalid proof' }),
    });
    await expect(HomeserverService.logout({ session })).rejects.toMatchObject({ code: AuthErrorCode.SESSION_EXPIRED });
    expect(session.signout).toHaveBeenCalledOnce();
    expect(session.storage.get).not.toHaveBeenCalled();
  });
});

describe('missing SDK grant material', () => {
  const reference = {
    kind: 'grant' as const,
    sessionStoreId: 'missing',
    grantId: 'grant',
    clientId: 'pubky.app',
    grantExpiresAt: 2_000_000_000,
    tokenExpiresAt: 1_900_000_000,
  };
  beforeEach(() => vi.clearAllMocks());
  it('requires reauthorization only when IndexedDB confirms the record is absent', async () => {
    const { HomeserverService } = await import('./homeserver');
    mockState.restoreGrant.mockRejectedValue({
      name: 'ClientStateError',
      message: 'Stored Pubky session not found: missing',
    });
    mockState.listGrants.mockResolvedValue([]);
    await expect(HomeserverService.restoreReference(reference)).rejects.toMatchObject({
      code: AuthErrorCode.SESSION_EXPIRED,
      context: { reason: 'missing_local_grant', material: 'record' },
    });
  });
  it('says when the record survived but its delegated signing key is gone', async () => {
    const { HomeserverService } = await import('./homeserver');
    mockState.restoreGrant.mockRejectedValue({
      name: 'ClientStateError',
      message: 'Delegated grant key not found: proof-key',
    });
    await expect(HomeserverService.restoreReference(reference)).rejects.toMatchObject({
      context: { reason: 'missing_local_grant', material: 'key' },
    });
  });
  it('classifies unavailable IndexedDB as local recovery instead of a retryable server failure', async () => {
    const { HomeserverService } = await import('./homeserver');
    mockState.restoreGrant.mockRejectedValue({ name: 'ClientStateError', message: 'Database unavailable' });
    mockState.listGrants.mockResolvedValue([]);
    await expect(HomeserverService.restoreReference(reference)).rejects.toMatchObject({
      category: ErrorCategory.Database,
      code: 'QUERY_FAILED',
    });
  });
  it('tolerates already-removed owned records during interrupted cleanup', async () => {
    const { HomeserverService } = await import('./homeserver');
    mockState.removeGrant.mockRejectedValue({
      name: 'ClientStateError',
      message: 'Stored Pubky session not found: missing',
    });
    mockState.listGrants.mockResolvedValue([]);
    await expect(HomeserverService.removeSessionRecord(reference)).resolves.toBeUndefined();
  });
});

describe('grant-only SDK boundaries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.sessionStoreAvailable.mockResolvedValue(true);
  });
  afterEach(() => mockState.sessionStoreAvailable.mockResolvedValue(true));
  it('rejects a cookie session without exporting or persisting it', async () => {
    const { HomeserverService } = await import('./homeserver');
    const session = asOpaque<Session>({ export: vi.fn() });
    await expect(HomeserverService.saveSession(session)).rejects.toMatchObject({ code: AuthErrorCode.UNAUTHORIZED });
    expect(session.export).not.toHaveBeenCalled();
    expect(mockState.saveGrant).not.toHaveBeenCalled();
  });
  it('does not attempt grant restore without shared session storage', async () => {
    const { HomeserverService } = await import('./homeserver');
    mockState.sessionStoreAvailable.mockResolvedValue(false);
    await expect(HomeserverService.restoreReference(mockGrantReference())).rejects.toMatchObject({
      code: 'INIT_FAILED',
    });
    expect(mockState.restoreGrant).not.toHaveBeenCalled();
  });
  it.each([
    ['Browser session was signed out.', 'remote_logout_completed'],
    ['Browser session is no longer valid.', 'invalid_grant'],
  ])('classifies terminal SDK restore outcome %s', async (message, reason) => {
    const { HomeserverService } = await import('./homeserver');
    mockState.restoreGrant.mockRejectedValue({ name: 'ClientStateError', message });
    await expect(HomeserverService.restoreReference(mockGrantReference())).rejects.toMatchObject({
      code: AuthErrorCode.SESSION_EXPIRED,
      context: { reason },
    });
    expect(mockState.removeGrant).not.toHaveBeenCalled();
  });
});

describe('revocation-only cookie migration', () => {
  beforeEach(() => vi.clearAllMocks());
  it('restores old metadata only to sign out, without storage calls or adopting it', async () => {
    const { HomeserverService } = await import('./homeserver');
    const session = createMockSession();
    mockState.restoreLegacy.mockResolvedValue(session);
    mockState.sessionSignout.mockResolvedValue(undefined);
    await HomeserverService.revokeLegacyCookieSession('legacy-metadata');
    expect(mockState.restoreLegacy).toHaveBeenCalledWith('legacy-metadata');
    expect(mockState.sessionSignout).toHaveBeenCalledOnce();
    expect(mockState.sessionStorageGet).not.toHaveBeenCalled();
    expect(mockState.saveGrant).not.toHaveBeenCalled();
  });
  it('never revokes a grant found in an obsolete export field', async () => {
    const { HomeserverService } = await import('./homeserver');
    const signout = vi.fn();
    mockState.restoreLegacy.mockResolvedValue(asOpaque<Session>({ grant: {}, signout }));
    await HomeserverService.revokeLegacyCookieSession('grant-secret');
    expect(signout).not.toHaveBeenCalled();
  });
  it('clears SDK-confirmed missing legacy sessions but retries other authentication errors', async () => {
    const { HomeserverService } = await import('./homeserver');
    mockState.restoreLegacy.mockRejectedValueOnce({
      name: 'AuthenticationError',
      message: 'Authentication error: The provided auth request has expired or was cancelled.',
    });
    await expect(HomeserverService.revokeLegacyCookieSession('gone')).resolves.toBeUndefined();
    mockState.restoreLegacy.mockRejectedValueOnce({
      name: 'AuthenticationError',
      message: 'Other authentication failure',
    });
    await expect(HomeserverService.revokeLegacyCookieSession('unknown')).rejects.toThrow();
    expect(mockState.sessionSignout).not.toHaveBeenCalled();
  });
  it('accepts an already rejected cookie but preserves retryable failures', async () => {
    const { HomeserverService } = await import('./homeserver');
    mockState.restoreLegacy.mockResolvedValue(createMockSession());
    mockState.sessionSignout.mockRejectedValueOnce({
      name: 'RequestError',
      message: 'Unauthorized',
      data: { statusCode: 401 },
    });
    await expect(HomeserverService.revokeLegacyCookieSession('old')).resolves.toBeUndefined();
    mockState.sessionSignout.mockRejectedValueOnce({ name: 'NetworkError', message: 'Offline' });
    await expect(HomeserverService.revokeLegacyCookieSession('old')).rejects.toThrow();
  });
});

describe('retention validation', () => {
  beforeEach(() => vi.clearAllMocks());
  it('does not save a rejected candidate under a different client ID', async () => {
    const { HomeserverService } = await import('./homeserver');
    const candidate = asOpaque<Session>({
      grant: { sessionInfo: vi.fn().mockResolvedValue({ clientId: 'another-app' }) },
    });
    await HomeserverService.retainUnusedSession(candidate);
    expect(mockState.saveGrant).not.toHaveBeenCalled();
  });
});

describe('active session failure notifications', () => {
  let service: typeof import('./homeserver').HomeserverService;
  let unsubscribe: () => void;
  const listener = vi.fn();
  beforeEach(async () => {
    vi.clearAllMocks();
    service = (await import('./homeserver')).HomeserverService;
    mockState.currentSession = createMockSession();
    mockState.generation = 'request-generation';
    mockState.restoreStatus = 'ready';
    unsubscribe = service.subscribeSessionFailures(listener);
  });
  afterEach(() => {
    unsubscribe();
  });

  it.each(['put', 'delete', 'get', 'requestGet', 'blob', 'list', 'exists', 'bytes'])(
    'reports an exhausted SDK auth failure for owned %s',
    async (operation) => {
      const failure = { name: 'RequestError', message: 'Unauthorized', data: { statusCode: 401 } };
      for (const mock of [
        mockState.sessionStoragePutJson,
        mockState.sessionStorageDelete,
        mockState.sessionStorageGet,
        mockState.sessionStoragePutBytes,
        mockState.sessionStorageList,
        mockState.sessionStorageExists,
      ])
        mock.mockRejectedValueOnce(failure);
      const url = 'pubky://user/priv/social/test';
      const session = mockState.currentSession;
      const actions: Record<string, () => Promise<unknown>> = {
        put: () => service.request({ method: HttpMethod.PUT, url }),
        delete: () => service.delete(url),
        get: () => service.get(url),
        requestGet: () => service.request({ method: HttpMethod.GET, url }),
        blob: () => service.putBlob({ url, blob: new Uint8Array() }),
        list: () => service.list({ baseDirectory: url }),
        exists: () => service.exists(url),
        bytes: () => service.getBytesIfExists(url),
      };
      await expect(actions[operation]()).rejects.toMatchObject({ code: AuthErrorCode.SESSION_EXPIRED });
      expect(listener).toHaveBeenCalledExactlyOnceWith({ session, generation: 'request-generation' });
      // Clear unused one-shot failures before the next parameterized case.
      for (const mock of [
        mockState.sessionStoragePutJson,
        mockState.sessionStorageDelete,
        mockState.sessionStorageGet,
        mockState.sessionStoragePutBytes,
        mockState.sessionStorageList,
        mockState.sessionStorageExists,
      ])
        mock.mockReset();
    },
  );
  it('handles a final raw GET 401 response, preserving its normal error', async () => {
    mockState.sessionStorageGet.mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));
    await expect(service.get('pubky://user/pub/test')).rejects.toMatchObject({ code: AuthErrorCode.SESSION_EXPIRED });
    expect(listener).toHaveBeenCalledOnce();
  });
  it.each([
    { name: 'RequestError', message: 'Forbidden', data: { statusCode: 403 } },
    { name: 'RequestError', message: 'Unavailable', data: { statusCode: 503 } },
    { name: 'NetworkError', message: 'Offline' },
    { name: 'ClientStateError', message: 'Temporary IndexedDB failure' },
  ])('keeps a nonterminal SDK error out of the auth lifecycle: $message', async (error) => {
    // A 503 is retried; it must stay out of the lifecycle on every attempt.
    const { installHomeserverWriteRetryDependenciesForTests } = await import('./write-retry');
    installHomeserverWriteRetryDependenciesForTests({ sleep: async () => {} });
    mockState.sessionStoragePutJson.mockRejectedValue(error);
    try {
      await expect(service.request({ method: HttpMethod.PUT, url: 'pubky://user/pub/test' })).rejects.toThrow();
      expect(listener).not.toHaveBeenCalled();
    } finally {
      mockState.sessionStoragePutJson.mockReset();
      installHomeserverWriteRetryDependenciesForTests(null);
    }
  });
  it('does not invalidate an active account for a public resource or sign-in failure', async () => {
    const error = { name: 'RequestError', message: 'Unauthorized', data: { statusCode: 401 } };
    mockState.publicStorageGet.mockRejectedValueOnce(error);
    await expect(service.get('pubky://another-user/pub/test')).rejects.toThrow();
    mockState.restoreGrant.mockRejectedValueOnce(error);
    await expect(service.restoreReference(mockGrantReference())).rejects.toThrow();
    expect(listener).not.toHaveBeenCalled();
  });
  it('retains the requesting session and generation when a later login wins', async () => {
    const session = mockState.currentSession;
    let reject!: (error: unknown) => void;
    mockState.sessionStoragePutJson.mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    const request = service.request({ method: HttpMethod.PUT, url: 'pubky://user/pub/test' });
    mockState.currentSession = createMockSession();
    mockState.generation = 'new-login';
    reject({ name: 'RequestError', message: 'Unauthorized', data: { statusCode: 401 } });
    await expect(request).rejects.toThrow();
    expect(listener).toHaveBeenCalledExactlyOnceWith({ session, generation: 'request-generation' });
  });
  it('leaves successful SDK retries alone and stops observing after unsubscribe', async () => {
    mockState.sessionStoragePutJson.mockResolvedValueOnce(undefined);
    await service.request({ method: HttpMethod.PUT, url: 'pubky://user/pub/test' });
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
    mockState.sessionStoragePutJson.mockRejectedValueOnce({ name: 'AuthenticationError', message: 'Expired' });
    await expect(service.request({ method: HttpMethod.PUT, url: 'pubky://user/pub/test' })).rejects.toThrow();
    expect(listener).not.toHaveBeenCalled();
  });
  it('recognizes terminal SDK session state but leaves bootstrap failures to restoration', async () => {
    mockState.sessionStoragePutJson.mockRejectedValueOnce({
      name: 'ClientStateError',
      message: 'Browser session is no longer valid.',
    });
    await expect(service.request({ method: HttpMethod.PUT, url: 'pubky://user/pub/test' })).rejects.toThrow();
    expect(listener).toHaveBeenCalledOnce();
    listener.mockClear();
    mockState.restoreStatus = 'restoring';
    mockState.sessionStoragePutJson.mockRejectedValueOnce({ name: 'AuthenticationError', message: 'Expired' });
    await expect(service.request({ method: HttpMethod.PUT, url: 'pubky://user/pub/test' })).rejects.toThrow();
    expect(listener).not.toHaveBeenCalled();
  });

  it('classifies SDK persistence failures as storage errors', async () => {
    const { getAuthClientId } = await import('@/config/auth');
    const session = asOpaque<Session>({ grant: { sessionInfo: async () => ({ clientId: getAuthClientId() }) } });
    mockState.sessionStoreAvailable.mockResolvedValue(true);
    mockState.saveGrant.mockRejectedValueOnce({ name: 'ClientStateError', message: 'Quota exceeded' });
    await expect(service.saveSession(session)).rejects.toMatchObject({
      code: DatabaseErrorCode.WRITE_FAILED,
      category: ErrorCategory.Database,
      operation: 'saveSession',
    });
  });
});

describe('saved grant telemetry contract', () => {
  it.each([
    ['ClientStateError', 'Stored Pubky session not found: test-grant', true],
    ['ClientStateError', 'Browser session was signed out.', true],
    ['ClientStateError', 'Browser session is no longer valid.', true],
    ['ClientStateError', 'Unsupported stored session version.', false],
    ['ClientStateError', 'Database unavailable', false],
    ['AuthenticationError', 'Invalid proof', false],
  ])('filters only expected restore outcomes: %s / %s', async (name, message, expected) => {
    const { HomeserverService } = await import('./homeserver');
    const { AppError: CurrentAppError } = await import('@/libs/error/error');
    mockState.sessionStoreAvailable.mockResolvedValue(true);
    mockState.restoreGrant.mockRejectedValue({ name, message });
    let caught: unknown;
    try {
      await HomeserverService.restoreReference(mockGrantReference('test-grant'));
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(CurrentAppError);
    if (!(caught instanceof CurrentAppError)) throw caught;
    expect(shouldDropAppErrorFromSentry(caught)).toBe(expected);
  });
});
