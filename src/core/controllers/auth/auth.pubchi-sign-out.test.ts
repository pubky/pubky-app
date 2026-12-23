import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApplication } from '@/application/auth/auth';
import { THEME_STORAGE_KEY } from '@/config/theme';
import * as databaseHelpers from '@/database/franky/franky.helpers';
import { getPubchiDatabase } from '@/database/pubchi/pubchi';
import { pendingRetirements } from '@/libs/auth/session.types';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { generateDeviceKey, getDeviceKeys } from '@/libs/pubchi/device-key';
import { readPendingDelegationDeletes } from '@/libs/pubchi/pending-delegation-deletes';
import { delegationUri } from '@/libs/pubchi/schemas/delegation';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { PUBKY_RUNTIME_ENV_NAMES } from '@/libs/runtime-config/runtime-config.schema';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { AUTH_PERSIST_KEY } from '@/stores/persistedKeys';
import { mockGrantReference, mockPubky, mockSession } from '@/test-utils/pubky';
import { asOpaque } from '@/test-utils/type-assertions';
import { AuthController } from './auth';

const OWNER = mockPubky('5a1diz4pghi47ywdfyfzpit5f3bdomzt4pugpbmq4rngdd4iub4y');
const OTHER = mockPubky('o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo');

const httpError = (statusCode: number) =>
  Object.assign(new Error(`${statusCode}`), { name: 'RequestError', data: { statusCode } });

/** The real Pubchi revocation and homeserver writes; only the SDK session is a double. */
describe('AuthController.logout with a Pubchi device', () => {
  const deleteFile = vi.fn<(path: string) => Promise<void>>();
  const session = mockSession({
    info: asOpaque({ publicKey: { z32: () => OWNER }, capabilities: ['/:rw'] }),
    grant: asOpaque({ sessionInfo: async () => mockGrantReference() }),
    storage: asOpaque({ delete: deleteFile }),
  });
  let signer: string;
  let answerDelete: { resolve: () => void; reject: (error: unknown) => void };
  /** What the browser had stored and what the tab still held each time a file was deleted. */
  let atDelete: { path: string; storedPubky: string | null | undefined; tabSession: unknown; signedOut: boolean }[];

  const stored = () => AuthApplication.readPersistedAuth();
  const pendingSigners = () => readPendingDelegationDeletes(OWNER).map((item) => item.signer);
  const devicePath = () => delegationUri(OWNER, signer).replace(`pubky://${OWNER}`, '');
  const deleteStarted = () => vi.waitFor(() => expect(deleteFile).toHaveBeenCalled());
  const storeRecord = (state: Record<string, unknown>) =>
    localStorage.setItem(AUTH_PERSIST_KEY, JSON.stringify({ version: 3, state: { retiringSession: null, ...state } }));

  beforeEach(async () => {
    process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled] = 'true';
    resetRuntimeConfigForTests();
    localStorage.clear();
    sessionStorage.clear();
    await Promise.all(getPubchiDatabase().tables.map((table) => table.clear()));
    vi.stubGlobal('navigator', { locks: { request: async (_name: string, callback: () => unknown) => callback() } });
    const account = {
      generation: 'signed-in',
      currentUserPubky: OWNER,
      sessionReference: mockGrantReference(),
      hasProfile: true,
    };
    useAuthStore.setState({ ...authInitialState, ...account, hasHydrated: true, session, restoreStatus: 'ready' });
    storeRecord(account);

    const generated = await generateDeviceKey();
    signer = generated.signer;
    const now = Math.floor(Date.now() / 1000);
    await getPubchiDatabase().deviceKeys.put({
      id: `${OWNER}:${signer}`,
      owner: OWNER,
      signer,
      key: generated.key,
      created_at: now,
      expires_at: now + 60_000,
    });

    atDelete = [];
    deleteFile.mockReset().mockImplementation((path) => {
      atDelete.push({
        path,
        storedPubky: stored()?.currentUserPubky,
        tabSession: useAuthStore.getState().session,
        signedOut: vi.mocked(HomeserverService.logout).mock.calls.length > 0,
      });
      return new Promise<void>((resolve, reject) => {
        answerDelete = { resolve, reject };
      });
    });
    vi.spyOn(HomeserverService, 'logout').mockResolvedValue(undefined);
    vi.spyOn(HomeserverService, 'logoutLegacyCookie').mockResolvedValue(undefined);
    vi.spyOn(HomeserverService, 'removeSessionRecord').mockResolvedValue(undefined);
    vi.spyOn(databaseHelpers, 'clearDatabase').mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled];
    resetRuntimeConfigForTests();
  });

  it('stores the signed-out record first, then deletes the permission with the outgoing session, then ends it', async () => {
    const logout = AuthController.logout();
    await deleteStarted();

    expect(atDelete).toEqual([{ path: devicePath(), storedPubky: null, tabSession: session, signedOut: false }]);
    expect(stored()).toMatchObject({ currentUserPubky: null, sessionReference: null, hasProfile: null });
    expect(useAuthStore.getState()).toMatchObject({ session, currentUserPubky: OWNER, isLoggingOut: true });

    answerDelete.resolve();
    await logout;

    expect(HomeserverService.logout).toHaveBeenCalledExactlyOnceWith({ session });
    expect(useAuthStore.getState()).toMatchObject({ session: null, currentUserPubky: null, isLoggingOut: false });
    expect(stored()).toMatchObject({ currentUserPubky: null, hasProfile: null });
    expect(pendingRetirements(stored()!)).toEqual([]);
    expect(pendingSigners()).toEqual([]);
    await expect(getDeviceKeys(OWNER)).resolves.toEqual([]);
    expect(databaseHelpers.clearDatabase).toHaveBeenCalledOnce();
  });

  it('keeps the revocation for the next sign-in when the homeserver never answers, within the same time', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let finished = false;
    const onPubchiAccessKept = vi.fn();
    const logout = AuthController.logout(onPubchiAccessKept).then(() => {
      finished = true;
    });
    await vi.waitFor(() => expect(deleteFile).toHaveBeenCalled());
    expect(stored()?.currentUserPubky).toBeNull();

    await vi.advanceTimersByTimeAsync(5_000);
    vi.useRealTimers();
    await logout;

    expect(finished).toBe(true);
    expect(onPubchiAccessKept).toHaveBeenCalledOnce();
    expect(pendingSigners()).toEqual([signer]);
    expect(useAuthStore.getState()).toMatchObject({ session: null, isLoggingOut: false });
    expect(HomeserverService.logout).toHaveBeenCalledExactlyOnceWith({ session });
  });

  it('keeps the revocation for the next sign-in when another tab ended the grant first', async () => {
    const logout = AuthController.logout();
    await deleteStarted();
    answerDelete.reject(httpError(401));

    await expect(logout).resolves.toBeUndefined();

    expect(pendingSigners()).toEqual([signer]);
    expect(databaseHelpers.clearDatabase).toHaveBeenCalledOnce();
  });

  it('finishes when other tabs react to the stored record during the revocation', async () => {
    const logout = AuthController.logout();
    await deleteStarted();

    // Another tab retired the grant: its storage write and the SDK's removal notice both reach this tab.
    await AuthApplication.finishRetirement(mockGrantReference().sessionStoreId);
    await AuthController.syncSessionFromStorage();
    await AuthController.syncRemovedSession(mockGrantReference().sessionStoreId);
    expect(useAuthStore.getState()).toMatchObject({ session, currentUserPubky: OWNER, isLoggingOut: true });

    answerDelete.resolve();
    await expect(logout).resolves.toBeUndefined();

    expect(pendingSigners()).toEqual([]);
    expect(useAuthStore.getState()).toMatchObject({ session: null, currentUserPubky: null, isLoggingOut: false });
    expect(databaseHelpers.clearDatabase).toHaveBeenCalledOnce();
  });

  it('leaves an account alone that another tab signs in to during the revocation', async () => {
    vi.spyOn(AuthApplication, 'restorePersistedSession').mockResolvedValue({ status: 'reauth-required' });
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    const onPubchiAccessKept = vi.fn();
    const logout = AuthController.logout(onPubchiAccessKept);
    await deleteStarted();
    // The new account must not inherit the theme of the one that left.
    expect(localStorage.getItem(THEME_STORAGE_KEY)).not.toBe('light');

    storeRecord({
      generation: 'newer',
      currentUserPubky: OTHER,
      sessionReference: mockGrantReference('newer'),
      hasProfile: true,
    });
    await AuthController.syncSessionFromStorage();
    answerDelete.reject(httpError(403));

    await expect(logout).rejects.toMatchObject({ name: 'AuthFlowCanceled' });
    expect(onPubchiAccessKept).not.toHaveBeenCalled();
    expect(pendingSigners()).toEqual([signer]);
    expect(useAuthStore.getState()).toMatchObject({ generation: 'newer', currentUserPubky: OTHER });
    expect(stored()?.currentUserPubky).toBe(OTHER);
    expect(databaseHelpers.clearDatabase).not.toHaveBeenCalled();
  });

  it('revokes nothing when another tab replaced the account before the sign-out was stored', async () => {
    vi.spyOn(AuthApplication, 'restorePersistedSession').mockResolvedValue({ status: 'reauth-required' });
    storeRecord({
      generation: 'newer',
      currentUserPubky: OTHER,
      sessionReference: mockGrantReference('newer'),
      hasProfile: true,
    });

    await expect(AuthController.logout()).rejects.toMatchObject({ name: 'AuthFlowCanceled' });

    expect(deleteFile).not.toHaveBeenCalled();
    expect(stored()?.currentUserPubky).toBe(OTHER);
  });

  it('completes a second sign-out that starts during the revocation', async () => {
    const first = AuthController.logout().catch((error: unknown) => error);
    await deleteStarted();
    const answerFirst = answerDelete;
    const second = AuthController.logout();
    answerFirst.resolve();
    await vi.waitFor(() => expect(deleteFile).toHaveBeenCalledTimes(2));
    answerDelete.reject(httpError(404));

    await expect(second).resolves.toBeUndefined();
    await expect(first).resolves.toMatchObject({ name: 'AuthFlowCanceled' });
    expect(useAuthStore.getState()).toMatchObject({ session: null, currentUserPubky: null, isLoggingOut: false });
    expect(databaseHelpers.clearDatabase).toHaveBeenCalledOnce();
  });

  it('never leaves the tab signed in when a new sign-in attempt cancels the sign-out', async () => {
    const logout = AuthController.logout();
    await deleteStarted();
    AuthController.cancelActiveAuthFlow();
    answerDelete.resolve();

    await expect(logout).rejects.toMatchObject({ name: 'AuthFlowCanceled' });
    expect(useAuthStore.getState()).toMatchObject({ session: null, currentUserPubky: null, isLoggingOut: false });
    expect(stored()?.currentUserPubky).toBeNull();
  });

  it('still revokes with the outgoing session when the signed-out record cannot be stored', async () => {
    vi.spyOn(AuthApplication, 'commitPersistedAuth').mockRejectedValue(
      Err.database(DatabaseErrorCode.WRITE_FAILED, 'Storage is full', {
        service: ErrorService.Local,
        operation: 'commitAuthReference',
      }),
    );
    const { currentUserPubky, sessionReference } = JSON.parse(localStorage.getItem(AUTH_PERSIST_KEY)!).state;
    const logout = AuthController.logout();
    await deleteStarted();
    expect(atDelete).toMatchObject([{ path: devicePath(), tabSession: session, signedOut: false }]);
    await AuthController.syncSessionFromStorage();
    expect(useAuthStore.getState().session).toBe(session);

    answerDelete.resolve();
    await expect(logout).resolves.toBeUndefined();

    expect(useAuthStore.getState()).toMatchObject({ session: null, currentUserPubky: null, isLoggingOut: false });
    expect(JSON.parse(localStorage.getItem(AUTH_PERSIST_KEY)!).state).toMatchObject({
      currentUserPubky,
      sessionReference,
    });
    expect(pendingSigners()).toEqual([]);
  });

  it('tells the page only when access to the Pubchi could not be removed', async () => {
    const onPubchiAccessKept = vi.fn();
    const failing = AuthController.logout(onPubchiAccessKept);
    await deleteStarted();
    expect(onPubchiAccessKept).not.toHaveBeenCalled();
    answerDelete.reject(httpError(403));
    await failing;
    expect(onPubchiAccessKept).toHaveBeenCalledOnce();

    useAuthStore.setState({ session, currentUserPubky: OWNER, sessionReference: mockGrantReference('again') });
    storeRecord({
      generation: useAuthStore.getState().generation,
      currentUserPubky: OWNER,
      sessionReference: mockGrantReference('again'),
      hasProfile: true,
    });
    deleteFile.mockResolvedValue(undefined);
    await AuthController.logout(onPubchiAccessKept);
    expect(onPubchiAccessKept).toHaveBeenCalledOnce();
    expect(pendingSigners()).toEqual([]);
  });
});
