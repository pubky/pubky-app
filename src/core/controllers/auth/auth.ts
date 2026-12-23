import type { Capabilities, Session } from '@synonymdev/pubky';
import { validateCapabilities } from '@synonymdev/pubky';
import type { PersistStorage } from 'zustand/middleware';
import { AuthApplication } from '@/application/auth/auth';
import { BootstrapApplication, type BootstrapProgressCallback } from '@/application/bootstrap/bootstrap';
import { NotificationApplication } from '@/application/notification/notification';
import { PubchiApplication } from '@/application/pubchi/pubchi';
import { SettingsApplication } from '@/application/settings/settings';
import { postStreamQueue } from '@/application/stream/posts/muting/post-stream-queue';
import { UserApplication } from '@/application/user/user';
import { APP_CAPABILITIES, LOCKS_CAPABILITIES, SOCIAL_V1_APP_CAPABILITIES } from '@/config/auth';
import { getModerationId } from '@/config/moderation';
import { getHomeserverCapabilities } from '@/config/network';
import type { SessionReadiness } from '@/controllers/auth/auth.types';
import { DraftController } from '@/controllers/draft/draft';
import { LocksController } from '@/controllers/locks/locks';
import { SocialMigrationController, type SocialMigrationEntry } from '@/controllers/social-migration/social-migration';
import { captureViewerSession } from '@/controllers/tag/tag-cache.utils';
import { NotificationCoordinator } from '@/coordinators/notifications/notifications';
import { StreamCoordinator } from '@/coordinators/streams/stream';
import { clearDatabase } from '@/database/franky/franky.helpers';
import { hasCapabilities } from '@/libs/auth/capabilities';
import {
  type ActiveSessionFailure,
  pendingRetirements,
  type PersistedAuth,
  type SessionReference,
} from '@/libs/auth/session.types';
import { reportSavedSessionLoss } from '@/libs/auth/session-loss';
import {
  createAuthApprovalMismatchError,
  createCanceledError,
  isAuthApprovalMismatchError,
  isAuthFlowCanceledError,
} from '@/libs/error/auth-flow-canceled';
import { AuthErrorCode, TimeoutErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { isAppError, isWrongEnvironmentHomeserverError, toAppError } from '@/libs/error/error.utils';
import { Identity } from '@/libs/identity/identity';
import { Logger } from '@/libs/logger/logger';
import { clearNotificationLastReadSyncCursorSessionStorage } from '@/libs/notification-last-read-sync/clear-cursor-session-storage';
import { clearLocalCursors } from '@/libs/pubchi/capabilities-v1';
import { clearProactiveLocalState } from '@/libs/pubchi/proactive';
import { clearAllQueryClients } from '@/libs/query-client/query-client.factory';
import { clearThemePreference } from '@/libs/theme/clear-theme-preference';
import { sleep } from '@/libs/utils/utils';
import type { Pubky } from '@/models/models.types';
import { LastReadNormalizer } from '@/pipes/lastRead/lastRead.normalizer';
import { NotificationNormalizer } from '@/pipes/notification/notification.normalizer';
import { SettingsNormalizer } from '@/pipes/settings/settings.normalizer';
import type { GrantFlowRequest } from '@/services/homeserver/grant-flow';
import type {
  TGenerateAuthUrlResult,
  TGeneratePassportAuthUrlParams,
  THomeserverSessionResult,
} from '@/services/homeserver/homeserver.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useHomeStore } from '@/stores/home/home.store';
import { useHotStore } from '@/stores/hot/hot.store';
import { useLocalFilesStore } from '@/stores/localFiles/localFiles.store';
import { useLocksAuthStore } from '@/stores/locksAuth/locksAuth.store';
import { useMigrationStore } from '@/stores/migration/migration.store';
import { useNotificationStore } from '@/stores/notification/notification.store';
import { useOnboardingStore } from '@/stores/onboarding/onboarding.store';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { useSearchStore } from '@/stores/search/search.store';
import { useSettingsStore } from '@/stores/settings/settings.store';
import type { SettingsState } from '@/stores/settings/settings.types';
import { useSignInStore } from '@/stores/signIn/signIn.store';

/**
 * How long logout waits for the homeserver to end the session. The SDK's `session.signout()`
 * accepts no timeout or AbortSignal, so a homeserver that connects but never replies would
 * otherwise hold logout open for the OS-level TCP timeout. Local cleanup runs either way.
 */
const LOGOUT_TIMEOUT_MS = 5_000;

/** Reset this tab without overwriting the new account's shared persisted stores. */
function resetTabStore<T>(
  store: {
    getState(): { reset(): void };
    persist: {
      getOptions(): { storage?: PersistStorage<T> };
      setOptions(options: { storage?: PersistStorage<T> }): void;
    };
  },
  persist = false,
): void {
  if (persist) {
    try {
      store.getState().reset();
      return;
    } catch {
      // Persistence can fail during logout; this tab must still drop its live state.
    }
  }
  const { storage } = store.persist.getOptions();
  if (!storage) {
    store.getState().reset();
    return;
  }
  store.persist.setOptions({ storage: { ...storage, setItem: () => {}, removeItem: () => {} } });
  try {
    store.getState().reset();
  } finally {
    store.persist.setOptions({ storage });
  }
}

/** Change this tab's auth state without writing it to the record that all tabs share. */
function changeAuthWithoutPersisting(change: () => void): void {
  const { storage } = useAuthStore.persist.getOptions();
  if (!storage) return change();
  useAuthStore.persist.setOptions({ storage: { ...storage, setItem: () => {}, removeItem: () => {} } });
  try {
    change();
  } finally {
    useAuthStore.persist.setOptions({ storage });
  }
}

export class AuthController {
  private constructor() {} // Prevent instantiation

  /** Observe the current restore; never start another SDK restore for a user action. */
  static waitForSession(signal?: AbortSignal): Promise<SessionReadiness> {
    const initial = useAuthStore.getState();
    const classify = (): SessionReadiness | null => {
      const state = useAuthStore.getState();
      if (
        signal?.aborted ||
        state.isLoggingOut ||
        state.generation !== initial.generation ||
        state.currentUserPubky !== initial.currentUserPubky
      )
        return 'canceled';
      if (!state.hasHydrated) return 'unavailable';
      if (state.currentUserPubky && state.session && state.restoreStatus === 'ready') return 'ready';
      if (state.restoreStatus === 'temporary-error') return 'unavailable';
      if (
        state.restoreStatus === 'restoring' ||
        // The migration gate ends in a ready session or a logout; keep waiting like a restore
        state.restoreStatus === 'social-migration' ||
        (state.currentUserPubky && state.sessionReference && state.restoreStatus === 'idle')
      )
        return null;
      return 'sign-in';
    };
    const current = classify();
    if (current) return Promise.resolve(current);
    return new Promise((resolve) => {
      const finish = (result: SessionReadiness) => {
        unsubscribe();
        clearTimeout(timeout);
        signal?.removeEventListener('abort', abort);
        resolve(result);
      };
      const abort = () => finish('canceled');
      const unsubscribe = useAuthStore.subscribe(() => {
        const result = classify();
        if (result) finish(result);
      });
      const timeout = setTimeout(() => finish('unavailable'), 12_000);
      signal?.addEventListener('abort', abort, { once: true });
      const result = classify();
      if (result) finish(result);
    });
  }

  private static activeAuthFlow: {
    key: string;
    token: symbol;
    result: Promise<TGenerateAuthUrlResult>;
    cancel: (() => void) | null;
  } | null = null;
  // Passport stops popup timers after approval, before it asks us to persist/bootstrap the session.
  // Keep the original flow ownership until that second step so a stale popup cannot adopt a session.
  private static pendingSessionAdoptions = new WeakMap<Session, () => Promise<void>>();
  private static epoch = 0;
  private static restoreVersion = 0;
  private static logoutOwner: symbol | null = null;
  private static restorePromise: Promise<boolean> | null = null;
  private static legacyRevocation: { task: Promise<void>; wait: Promise<void> } | null = null;
  private static retirementTasks = new Map<string, Promise<void>>();
  private static profileBootstrap: { generation: string; session: Session; task: Promise<void> } | null = null;
  private static sessionRestore: {
    key: string;
    task: ReturnType<typeof AuthApplication.restorePersistedSession>;
  } | null = null;
  private static accountPreparation: { generation: string; task: Promise<void>; cancel: () => void } | null = null;

  private static async bounded<T>(
    task: Promise<T>,
    operation: string,
    milliseconds = 12_000,
    service = ErrorService.Homeserver,
  ): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        task,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () =>
              reject(
                Err.timeout(
                  TimeoutErrorCode.REQUEST_TIMEOUT,
                  operation === 'bootstrapProfile'
                    ? 'Your session is saved, but account data is still loading. Try again.'
                    : service === ErrorService.Local
                      ? 'Could not finish saving account data. Try again.'
                      : 'Could not reach the homeserver. Try again.',
                  {
                    service,
                    operation,
                  },
                ),
              ),
            milliseconds,
          );
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  static async retireLegacyCookieSessions(): Promise<void> {
    if (this.legacyRevocation) return this.legacyRevocation.wait;
    const task = AuthApplication.revokeLegacyCookieSessions();
    const wait = this.bounded(task, 'revokeLegacyCookieSessions', LOGOUT_TIMEOUT_MS).catch(() => {});
    this.legacyRevocation = { task, wait };
    // One deadline per shared task; a UI timeout does not release ownership of the request.
    void task
      .finally(() => {
        if (this.legacyRevocation?.task === task) this.legacyRevocation = null;
      })
      .catch(() => {});
    await wait;
  }

  /** Checks the durable generation too, before a cross-tab storage event reaches this tab. */
  static isCurrentGeneration(generation: string): boolean {
    try {
      return (
        useAuthStore.getState().generation === generation &&
        (AuthApplication.readPersistedAuth()?.generation ?? '') === generation
      );
    } catch {
      return false;
    }
  }

  private static async prepareAccount(generation: string): Promise<void> {
    if (!AuthApplication.readPersistedAuth()?.needsAccountPreparation) return;
    if (!this.isCurrentGeneration(generation)) throw createCanceledError();
    useAuthStore.getState().setNeedsAccountSync(true);
    if (this.accountPreparation?.generation !== generation) {
      let active = true;
      const task = AuthApplication.prepareAccount(
        generation,
        () => active && this.isCurrentGeneration(generation) && useAuthStore.getState().currentUserPubky !== null,
      );
      this.accountPreparation = {
        generation,
        task,
        cancel: () => {
          active = false;
        },
      };
      // A timeout only stops the UI wait. Keep the shared cleanup alive and reuse it on retry.
      void task
        .finally(() => {
          if (this.accountPreparation?.task === task) this.accountPreparation = null;
        })
        .catch(() => {});
    }
    await this.bounded(this.accountPreparation.task, 'prepareAccount', 12_000, ErrorService.Local);
    if (!this.isCurrentGeneration(generation)) throw createCanceledError();
    useMigrationStore.getState().reset();
  }

  /** An unreadable reference is retryable; only proven supersession can terminate a pending adoption. */
  private static isCurrentAdoption(epoch: number, generation: string): boolean {
    return (
      epoch === this.epoch &&
      useAuthStore.getState().generation === generation &&
      (AuthApplication.readPersistedAuth()?.generation ?? '') === generation
    );
  }

  private static moderationFollowAbortController: AbortController | null = null;

  /** Controller preflight for capability upgrades; feature UI uses the same pure scope matcher. */
  static hasCapabilities(required: readonly string[]): boolean {
    const state = useAuthStore.getState();
    if (state.restoreStatus !== 'ready' || state.isRestoringSession) return false;
    const session = state.selectSession();
    return session !== null && hasCapabilities(session.info.capabilities, required);
  }

  static cancelActiveAuthFlow() {
    this.epoch++;
    const cancel = this.activeAuthFlow?.cancel;
    this.activeAuthFlow = null;
    cancel?.();
    AuthApplication.clearPendingAuthFlow();
  }

  /** Cancel detached moderation-follow work before account-local state changes ownership. */
  static cancelModerationFollow(): void {
    this.moderationFollowAbortController?.abort();
    this.moderationFollowAbortController = null;
  }

  private static clearModerationFollowController(controller: AbortController): void {
    if (this.moderationFollowAbortController === controller) {
      this.moderationFollowAbortController = null;
    }
  }

  /** Start settings-aware moderation follow work without extending the authentication critical path. */
  private static startModerationFollow(pubky: Pubky): void {
    this.cancelModerationFollow();
    const controller = new AbortController();
    this.moderationFollowAbortController = controller;
    void this.ensureModerationFollow(pubky, controller);
  }

  private static async ensureModerationFollow(pubky: Pubky, controller: AbortController): Promise<void> {
    try {
      const moderationId = await UserApplication.ensureModerationFollow({
        follower: pubky,
        moderationId: getModerationId(),
        moderationBot: useSettingsStore.getState().privacy.moderationBot,
        signal: controller.signal,
      });

      // The settings store is account-local; never record processed state against a different session.
      if (!moderationId || controller.signal.aborted || useAuthStore.getState().currentUserPubky !== pubky) return;

      useSettingsStore.getState().setModerationBot(moderationId);
      const settings = SettingsNormalizer.extractState(useSettingsStore.getState());
      await SettingsApplication.commitUpdate(settings, pubky, controller.signal);
    } catch (error) {
      // AppError factories already report at their origin. Only unexpected raw failures need a warning.
      if (!controller.signal.aborted && !isAppError(error)) {
        Logger.warn('Unexpected moderation-follow authentication failure', { error });
      }
    } finally {
      this.clearModerationFollowController(controller);
    }
  }

  /**
   * Restores a persisted session from the auth store.
   * @returns true on success, false on failure
   * @throws Wrong-environment homeserver errors while preserving the saved account for recovery
   */
  static async restorePersistedSession(): Promise<boolean> {
    if (this.restorePromise) return this.restorePromise;
    void this.retireLegacyCookieSessions();
    void this.retrySessionRetirement();
    if (!useAuthStore.getState().sessionReference && useAuthStore.getState().restoreStatus === 'temporary-error') {
      await useAuthStore.persist.rehydrate();
      if (!useAuthStore.getState().sessionReference) {
        try {
          const saved = AuthApplication.readPersistedAuth();
          useAuthStore.getState().setRestoreStatus(saved?.currentUserPubky ? 'reauth-required' : 'idle');
        } catch {
          // Still unreadable; retain recovery and the user's backup material.
        }
        return false;
      }
    }
    // A second caller may have completed hydration while this one was awaiting it.
    if (this.restorePromise) return this.restorePromise;
    const snapshot = useAuthStore.getState();
    const generation = snapshot.generation;
    const version = this.restoreVersion;
    const isCurrent = () => version === this.restoreVersion && this.isCurrentGeneration(generation);
    const task = (async () => {
      snapshot.setRestoreStatus('restoring');
      try {
        let result;
        if (snapshot.session) result = { status: 'restored' as const, session: snapshot.session };
        else {
          const key = JSON.stringify([
            generation,
            version,
            snapshot.sessionReference?.sessionStoreId,
            snapshot.currentUserPubky,
          ]);
          if (this.sessionRestore?.key !== key) {
            const exchange = AuthApplication.restorePersistedSession({
              reference: snapshot.sessionReference,
              expectedPubky: snapshot.currentUserPubky,
            });
            const restore = { key, task: exchange };
            this.sessionRestore = restore;
            void exchange
              .then(
                async (outcome) => {
                  if (outcome.status === 'temporary-error') {
                    if (this.sessionRestore === restore) this.sessionRestore = null;
                    return;
                  }
                  // A late result must leave recovery without requiring another focus event.
                  // Join the current caller first; an on-time result is consumed by it normally.
                  await this.restorePromise?.catch(() => false);
                  if (
                    this.sessionRestore !== restore ||
                    !isCurrent() ||
                    useAuthStore.getState().isLoggingOut ||
                    useAuthStore.getState().restoreStatus !== 'temporary-error'
                  )
                    return;
                  await this.restorePersistedSession();
                },
                () => {
                  if (this.sessionRestore === restore) this.sessionRestore = null;
                },
              )
              .catch(() => {});
          }
          const restore = this.sessionRestore;
          result = await this.bounded(restore.task, 'restoreSession');
          if (this.sessionRestore === restore) this.sessionRestore = null;
        }
        if (!isCurrent()) return false;
        if (result.status !== 'restored') {
          if (snapshot.sessionReference && result.error?.context?.reason === 'missing_local_grant')
            this.reportSavedSessionLoss('restore', snapshot.sessionReference, result.error.context.material);
          useAuthStore.getState().setRestoreStatus(result.status === 'none' ? 'idle' : result.status);
          return false;
        }
        await this.prepareAccount(generation);
        if (!isCurrent()) return false;
        // The gate runs before the session enters the store (ADR-0026): a trusted local record passes at
        // once; otherwise the flag is read, a run resumes, or the account is signed out (D2).
        const gate = await SocialMigrationController.ensureMigrated({
          session: result.session,
          generation,
          entry: 'restore',
          isCurrent,
        });
        if (!isCurrent()) return false;
        if (gate === 'canceled') throw createCanceledError();
        // The /migration screen signs the account out; `restoreStatus` stays `social-migration`.
        if (gate === 'reauth-required') return false;
        const current = useAuthStore.getState();
        current.init({
          session: result.session,
          currentUserPubky: snapshot.currentUserPubky,
          hasProfile: current.hasProfile,
          sessionReference: snapshot.sessionReference,
          generation,
          retiringSession: current.retiringSession,
          pendingRetirements: current.pendingRetirements,
          restoreStatus: 'restoring',
        });
        useAuthStore.getState().setRestoreStatus('restoring');
        void this.retrySessionRetirement();
        if (!isCurrent()) return false;
        if (useAuthStore.getState().hasProfile === null || useAuthStore.getState().needsAccountSync)
          await this.bootstrapProfile(result.session, generation, true);
        // The bootstrap fetches drafts and a restore skips it: drafts other devices saved come in at each restore
        else if (useAuthStore.getState().hasProfile) void DraftController.fetchDrafts();
        if (isCurrent()) useAuthStore.getState().setRestoreStatus('ready');
        if (isCurrent()) void this.retryPubchiRevocations(snapshot.currentUserPubky);
        return isCurrent();
      } catch (error) {
        if (isCurrent()) {
          // The retained session needs a fresh sign-in: clear the primed progress steps so /sign-in offers choices.
          useSignInStore.getState().reset();
          useAuthStore
            .getState()
            .setRestoreStatus(isWrongEnvironmentHomeserverError(error) ? 'reauth-required' : 'temporary-error');
        }
        if (isWrongEnvironmentHomeserverError(error)) throw error;
        return false;
      }
    })();
    this.restorePromise = task;
    try {
      return await task;
    } finally {
      if (this.restorePromise === task) this.restorePromise = null;
      // A storage event may have happened before this tab installed its listener.
      // Logout owns the transition while it revokes feature devices and commits the
      // signed-out record. A canceled restore must not adopt that intermediate record.
      if (!useAuthStore.getState().isLoggingOut && useAuthStore.getState().generation === generation) {
        try {
          if ((AuthApplication.readPersistedAuth()?.generation ?? '') !== generation) {
            await this.syncSessionFromStorage();
          }
        } catch {
          // Storage sync may have adopted a newer generation; leave that flow's state alone.
          if (useAuthStore.getState().generation === generation) {
            useSignInStore.getState().reset();
            useAuthStore.getState().setRestoreStatus('temporary-error');
          }
        }
      }
    }
  }

  static subscribeSessionFailures(listener: (failure: ActiveSessionFailure) => void): () => void {
    return AuthApplication.subscribeSessionFailures(listener);
  }

  /** Drop an unusable live handle without deleting account data or canceling a newer sign-in. */
  static requireSessionReauthentication({ generation, session }: { generation: string; session?: Session }): boolean {
    const snapshot = useAuthStore.getState();
    if (
      !snapshot.session ||
      snapshot.isLoggingOut ||
      snapshot.generation !== generation ||
      (session && snapshot.session !== session) ||
      !this.isCurrentGeneration(generation)
    )
      return false;
    ++this.restoreVersion;
    this.sessionRestore = null;
    SocialMigrationController.cancel();
    this.cancelModerationFollow();
    useSignInStore.getState().reset();
    // Set the status first so clearing the handle cannot trigger automatic startup restoration.
    snapshot.setRestoreStatus('reauth-required');
    snapshot.setSession(null);
    return true;
  }

  /** Diagnostics for #2942; a removal this tab's own logout caused is expected and not reported. */
  private static reportSavedSessionLoss(
    trigger: 'removed' | 'cleared' | 'restore',
    reference: SessionReference,
    material?: unknown,
  ): void {
    if (useAuthStore.getState().isLoggingOut) return;
    reportSavedSessionLoss({
      trigger,
      sessionStoreId: reference.sessionStoreId,
      ...((material === 'record' || material === 'key') && { material }),
      localRetirement: this.retirementTasks.has(reference.sessionStoreId),
      grantExpiresInS: Math.round(reference.grantExpiresAt - Date.now() / 1000),
    });
  }

  /** SDK notifications also cover removal outside this app's localStorage transitions. */
  static async syncRemovedSession(id: string | null): Promise<void> {
    await this.syncSessionFromStorage();
    const snapshot = useAuthStore.getState();
    if (!snapshot.sessionReference || (id !== null && snapshot.sessionReference.sessionStoreId !== id)) return;
    this.reportSavedSessionLoss(id === null ? 'cleared' : 'removed', snapshot.sessionReference);
    this.cancelActiveAuthFlow();
    // A gate paused on Retry or Continue would otherwise hold the restore awaited below behind a loading screen.
    SocialMigrationController.cancel();
    const version = ++this.restoreVersion;
    this.sessionRestore = null;
    const previousRestore = this.restorePromise;
    snapshot.setSession(null);
    snapshot.setRestoreStatus('restoring');
    await previousRestore?.catch(() => false);
    if (this.restoreVersion !== version || !this.isCurrentGeneration(snapshot.generation)) return;
    // Recheck the SDK record: a delayed notification may refer to an earlier removal.
    await this.restorePersistedSession();
  }

  static async syncSessionFromStorage(): Promise<void> {
    const incoming = AuthApplication.readPersistedAuth();
    const previous = useAuthStore.getState();
    if (incoming?.generation === previous.generation) {
      // Logout holds the account and session until Pubchi access is revoked, then adopts its own record.
      if (previous.isLoggingOut && previous.session) return;
      await useAuthStore.persist.rehydrate();
      if (!useAuthStore.getState().currentUserPubky) usePubchiStore.getState().clear();
      return;
    }
    this.cancelActiveAuthFlow();
    this.cancelModerationFollow();
    const epoch = this.epoch;
    const previousRestore = this.restorePromise;
    this.sessionRestore = null;
    // Cleared in the same step as the account changes. React renders before the code after this `await` runs, and that
    // render would give the new account the Pubchi of the old one.
    const stopClearing = useAuthStore.subscribe(({ currentUserPubky }) => {
      if (!currentUserPubky || currentUserPubky !== previous.currentUserPubky) usePubchiStore.getState().clear();
    });
    try {
      await useAuthStore.persist.rehydrate();
    } finally {
      stopClearing();
    }
    if (epoch !== this.epoch) return;
    if (!incoming) {
      useAuthStore.getState().init({
        session: null,
        currentUserPubky: null,
        hasProfile: null,
        sessionReference: null,
        generation: crypto.randomUUID(),
        retiringSession: null,
      });
    }
    const current = useAuthStore.getState();
    if (!current.currentUserPubky || previous.currentUserPubky !== current.currentUserPubky)
      usePubchiStore.getState().clear();
    if (previous.currentUserPubky !== current.currentUserPubky) {
      clearAllQueryClients();
      postStreamQueue.clear();
      clearNotificationLastReadSyncCursorSessionStorage();
      useLocalFilesStore.getState().reset();
      useSignInStore.getState().reset();
      resetTabStore(useSettingsStore);
      resetTabStore(useNotificationStore);
      resetTabStore(useOnboardingStore);
      resetTabStore(useHomeStore);
      resetTabStore(useHotStore);
      resetTabStore(useSearchStore);
      LocksController.clearLocalSession();
      current.setNeedsAccountSync(current.currentUserPubky !== null);
      if (current.currentUserPubky) await useLocksAuthStore.persist.rehydrate();
      if (epoch !== this.epoch) return;
      // Another tab may hold recovery keys from the former in-browser sign-up that still need a backup.
      await useOnboardingStore.persist.rehydrate();
      if (epoch !== this.epoch) return;
      const onboarding = useOnboardingStore.getState();
      let onboardingPubky = onboarding.signupAttempt?.pubky;
      if (!onboardingPubky && onboarding.secretKey)
        onboardingPubky = Identity.tryZ32FromSecret(onboarding.secretKey) ?? undefined;
      if (!current.currentUserPubky || onboardingPubky !== current.currentUserPubky) resetTabStore(useOnboardingStore);
    }
    if (previousRestore) await previousRestore.catch(() => false);
    if (epoch !== this.epoch) return;
    if (useAuthStore.getState().sessionReference) await this.restorePersistedSession();
  }

  /**
   * Bootstrap data to initialize the application snapshot.
   * @param params - Object containing session and pubky data from authentication
   * @param params.session - The user session data
   * @param params.pubky - The user's public key identifier
   */
  private static async hydrateMeImAlive({ pubky }: { pubky: Pubky }) {
    const isCurrent = captureViewerSession();
    // A boundary already in the store may have been hydrated from storage another account's tab wrote: it has no owner.
    const lastReadBeforeBootstrap = useNotificationStore.getState().selectLastRead();
    const signInStore = useSignInStore.getState();
    const url = LastReadNormalizer.buildUrl(pubky);

    // Progress callback to update signInStore from Controller layer (respecting architecture rules)
    const onProgress: BootstrapProgressCallback = (step) => {
      if (!isCurrent()) return;
      switch (step) {
        case 'bootstrapFetched':
          signInStore.setBootstrapFetched(true); // Step 3 complete (60%)
          break;
        case 'dataPersisted':
          signInStore.setDataPersisted(true); // Step 4 complete (80%)
          break;
        case 'homeserverSynced':
          signInStore.setHomeserverSynced(true); // Step 5 complete (100%)
          break;
      }
    };

    const localSettings = SettingsNormalizer.extractState(useSettingsStore.getState());

    // Sync settings before bootstrap; failures fall back locally and suppress default-follow work for this session.
    const { remoteSettings, succeeded: settingsSyncSucceeded } = await this.syncSettings(pubky, localSettings);

    // Resolve final preferences: remote settings win if available, otherwise use local
    const preferences = (remoteSettings ?? localSettings).notifications;
    const allowedTypes = NotificationNormalizer.toEnabledTypes(preferences);

    if (!isCurrent()) return;
    const notification = await BootstrapApplication.initialize(
      { pubky, lastReadUrl: url, allowedTypes, isCurrent },
      onProgress,
    );
    if (!isCurrent()) return;
    // The last_read sync or a mark may have set a newer boundary for this session while bootstrap ran: never move it
    // back, recount instead. Only a value written after bootstrap started counts; the earlier one is dropped.
    let state = notification;
    const adoptedDuringBootstrap = () => {
      const current = useNotificationStore.getState().selectLastRead();
      return current !== lastReadBeforeBootstrap && current > state.lastRead;
    };
    while (adoptedDuringBootstrap()) {
      const lastRead = useNotificationStore.getState().selectLastRead();
      const unread = await NotificationApplication.countFilteredUnreadSince(lastRead, allowedTypes);
      if (!isCurrent()) return;
      state = { ...state, lastRead, unread };
    }
    useNotificationStore.getState().setState(state);

    // Apply remote settings to store (store mutation stays in Controller layer)
    if (remoteSettings) {
      useSettingsStore.getState().loadFromHomeserver(remoteSettings);
      Logger.info('Settings loaded from homeserver', { pubky });
    }

    if (settingsSyncSucceeded) {
      this.startModerationFollow(pubky);
    }
  }

  /**
   * Session initialization shared by all sign-in flows; assumes the environment
   * guard already passed for this session.
   */
  private static async completeAuthenticatedSession(
    { session }: THomeserverSessionResult,
    {
      epoch = this.epoch,
      expectedPubky,
      required = [APP_CAPABILITIES],
      preserveContext = false,
      entry = preserveContext ? 'upgrade' : 'signin',
    }: {
      epoch?: number;
      expectedPubky?: string;
      required?: readonly string[];
      preserveContext?: boolean;
      /** How the migration gate treats the session; a signup runs inline on its empty tree. */
      entry?: SocialMigrationEntry;
    } = {},
  ): Promise<boolean> {
    const previous = useAuthStore.getState();
    const pubky = Identity.z32FromSession({ session });
    const wrongAccount = Boolean(expectedPubky) && pubky !== expectedPubky;
    const missingCapabilities = !hasCapabilities(session.info.capabilities, required);
    if (wrongAccount || missingCapabilities || !session.grant) {
      await AuthApplication.retainUnusedSession(session);
      throw createAuthApprovalMismatchError(!wrongAccount && missingCapabilities ? 'capabilities' : 'identity');
    }
    const persistence = AuthApplication.saveSession(session);
    let reference;
    try {
      reference = await persistence;
    } catch (error) {
      if (!this.isCurrentAdoption(epoch, previous.generation)) {
        await AuthApplication.retainUnusedSession(session, persistence);
        throw createCanceledError();
      }
      await AuthApplication.retainUnusedSession(session, persistence);
      throw error;
    }
    if (!this.isCurrentAdoption(epoch, previous.generation)) {
      await AuthApplication.retainUnusedSession(session, persistence);
      throw createCanceledError();
    }
    const persisted = AuthApplication.readPersistedAuth();
    // currentUserPubky alone does not prove an authenticated account (the former in-browser key step set it early).
    const sameAccount =
      previous.currentUserPubky === pubky &&
      (previous.session !== null || previous.sessionReference !== null || persisted?.currentUserPubky === pubky);
    const needsAccountPreparation =
      !sameAccount || AuthApplication.readPersistedAuth()?.needsAccountPreparation === true;
    const generation = crypto.randomUUID();
    const record: PersistedAuth = {
      currentUserPubky: pubky,
      sessionReference: reference,
      hasProfile: sameAccount ? previous.hasProfile : null,
      generation,
      retiringSession: null,
      needsAccountPreparation,
    };
    // Admitted before the record publishes the reference: another tab restoring it then reads an admitted grant
    // (ADR-0026). A commit that fails leaves an admitted id no tab can restore, among the record's few kept ids.
    SocialMigrationController.admitGrant(pubky, reference.sessionStoreId);
    try {
      await AuthApplication.commitPersistedAuth(record, previous.generation, () => epoch === this.epoch);
    } catch (error) {
      if (isAuthFlowCanceledError(error) || !this.isCurrentAdoption(epoch, previous.generation)) {
        await AuthApplication.retainUnusedSession(session, persistence);
        throw createCanceledError();
      }
      await AuthApplication.retainUnusedSession(session, persistence);
      throw error;
    }
    const committed = AuthApplication.readPersistedAuth();
    if (!committed || committed.generation !== generation) {
      await AuthApplication.retainUnusedSession(session, persistence);
      await this.syncSessionFromStorage();
      throw createCanceledError();
    }
    // Once the reference is durable, this tab must adopt it even if UI cancellation arrives late.
    this.sessionRestore = null;
    // The migration gate runs before the session enters the store (ADR-0026): the committed identity
    // is visible to logout and the route guard, the session is not. An upgrade of an account that
    // passed the gate in this browser keeps its context, as before; its grant was admitted above.
    const gated = !(preserveContext && SocialMigrationController.hasPassedLocally(pubky));
    previous.init({
      ...committed,
      session: gated ? null : session,
      restoreStatus: !gated && preserveContext && !needsAccountPreparation ? 'ready' : 'restoring',
    });
    // Keep browser recovery keys until a replacement account is durably accepted.
    // A same-account reauthorization must not erase its still-unconfirmed backup.
    const onboarding = useOnboardingStore.getState();
    const onboardingPubky = onboarding.secretKey
      ? Identity.tryZ32FromSecret(onboarding.secretKey)
      : onboarding.signupAttempt?.pubky;
    if (onboardingPubky !== pubky) resetTabStore(useOnboardingStore, true);
    void this.retireLegacyCookieSessions();
    if (needsAccountPreparation) useAuthStore.getState().setNeedsAccountSync(true);
    if (gated || !preserveContext || needsAccountPreparation) useAuthStore.getState().setRestoreStatus('restoring');
    let placed = !gated;
    try {
      if (!sameAccount) {
        this.cancelModerationFollow();
        clearAllQueryClients();
        resetTabStore(useSettingsStore, true);
        resetTabStore(useNotificationStore, true);
        LocksController.clearLocalSession();
        if (previous.currentUserPubky) {
          await this.clearPubchiOwnerState(previous.currentUserPubky, () => this.isCurrentGeneration(generation));
        }
      }
      if (gated) {
        // Before account preparation: a failed cleanup then retains the admitted session for its retry.
        const gate = await SocialMigrationController.ensureMigrated({
          session,
          generation,
          entry,
          isCurrent: () => this.isCurrentGeneration(generation),
        });
        if (!this.isCurrentGeneration(generation) || gate === 'canceled') throw createCanceledError();
        // The /migration screen signs the account out; the grant stays durable for its retirement.
        if (gate === 'reauth-required') return false;
        // One write: a session beside a `social-migration` status would read as the account for a tick.
        useAuthStore.setState({ session, restoreStatus: 'restoring', isRestoringSession: true });
        placed = true;
      }
      await this.prepareAccount(generation);
      if (!this.isCurrentGeneration(generation)) throw createCanceledError();
      void this.retryPubchiRevocations(pubky);
      void this.retrySessionRetirement(previous.session);
      if (!this.isCurrentGeneration(generation)) throw createCanceledError();
      if (
        needsAccountPreparation ||
        (!preserveContext && (!sameAccount || previous.hasProfile === null)) ||
        previous.needsAccountSync
      )
        await this.bootstrapProfile(session, generation);
      if (this.isCurrentGeneration(generation) && useAuthStore.getState().session === session)
        useAuthStore.getState().setRestoreStatus('ready');
      return true;
    } catch (error) {
      // The replacement is already durable. Never resurrect the previous session or erase this grant.
      // Before the gate placed the session the store holds none; the failure is still this adoption's.
      const state = useAuthStore.getState();
      if (state.generation === generation && (state.session === session || (!placed && state.session === null))) {
        // The retained session needs a fresh sign-in: clear the primed progress steps so /sign-in offers choices.
        useSignInStore.getState().reset();
        useAuthStore.getState().setRestoreStatus('temporary-error');
      }
      throw error;
    }
  }

  private static async finishProfileBootstrap(session: Session, generation: string, restoring = false): Promise<void> {
    if (!this.isCurrentGeneration(generation) || useAuthStore.getState().session !== session)
      throw createCanceledError();
    const signInStore = useSignInStore.getState();
    signInStore.reset();
    signInStore.setAuthUrlResolved(true);
    const pubky = Identity.z32FromSession({ session });
    const isSignedUp = restoring
      ? await AuthApplication.resolveUserIsSignedUp({ pubky })
      : await AuthApplication.userIsSignedUp({ pubky });
    if (isSignedUp === null) {
      throw Err.timeout(TimeoutErrorCode.REQUEST_TIMEOUT, 'Could not determine the account profile. Try again.', {
        service: ErrorService.Homeserver,
        operation: 'restoreProfile',
      });
    }
    if (!this.isCurrentGeneration(generation) || useAuthStore.getState().session !== session)
      throw createCanceledError();
    signInStore.setProfileChecked(true);
    if (isSignedUp) await this.hydrateMeImAlive({ pubky });
    if (!this.isCurrentGeneration(generation) || useAuthStore.getState().session !== session)
      throw createCanceledError();
    useAuthStore.getState().setHasProfile(isSignedUp);
    useAuthStore.getState().setNeedsAccountSync(false);
  }

  /** Share bootstrap across UI deadlines and retries, retaining ownership until it really settles. */
  private static async bootstrapProfile(session: Session, generation: string, restoring = false): Promise<void> {
    if (this.profileBootstrap?.generation !== generation || this.profileBootstrap.session !== session) {
      const task = this.finishProfileBootstrap(session, generation, restoring).then(() => {
        if (this.isCurrentGeneration(generation) && useAuthStore.getState().session === session)
          useAuthStore.getState().setRestoreStatus('ready');
      });
      this.profileBootstrap = { generation, session, task };
      void task
        .finally(() => {
          if (this.profileBootstrap?.task === task) this.profileBootstrap = null;
        })
        .catch(() => {});
    }
    await this.bounded(this.profileBootstrap.task, 'bootstrapProfile');
  }

  /** Best-effort revocation never gates an otherwise usable grant. Failed credentials remain durable. */
  static async retrySessionRetirement(livePrevious?: Session | null): Promise<void> {
    let snapshot: PersistedAuth | null;
    try {
      snapshot = AuthApplication.readPersistedAuth();
    } catch {
      return;
    }
    const references = pendingRetirements(snapshot ?? useAuthStore.getState());
    if (references.length === 0) return;
    await Promise.allSettled(references.map((reference) => this.retireSession(reference, livePrevious)));
    let latest: PersistedAuth | null;
    try {
      latest = AuthApplication.readPersistedAuth();
    } catch {
      return;
    }
    if (latest && this.isCurrentGeneration(latest.generation)) {
      useAuthStore.setState({ retiringSession: latest.retiringSession, pendingRetirements: latest.pendingRetirements });
    }
  }

  private static retireSession(reference: SessionReference, livePrevious?: Session | null): Promise<void> {
    const existing = this.retirementTasks.get(reference.sessionStoreId);
    if (existing) return existing;
    if ((reference.retirementRetryAt ?? 0) > Date.now()) return Promise.resolve();
    const task = (async () => {
      if (AuthApplication.readPersistedAuth()?.sessionReference?.sessionStoreId === reference.sessionStoreId) return;
      let session: Session | null = null;
      try {
        // A live predecessor is only reusable when it belongs to this exact grant.
        const info = await livePrevious?.grant?.sessionInfo();
        session =
          info?.grantId === reference.grantId
            ? (livePrevious ?? null)
            : await AuthApplication.restoreReference(reference);
        if (AuthApplication.readPersistedAuth()?.sessionReference?.sessionStoreId === reference.sessionStoreId) return;
        if (session) await AuthApplication.logout({ session });
      } catch (error) {
        const terminal =
          isAppError(error) &&
          (error.context?.reason === 'missing_local_grant' || error.context?.reason === 'remote_logout_completed');
        const reason = isAppError(error) ? error.context?.reason : undefined;
        const expired = reference.grantExpiresAt <= Date.now() / 1000;
        // Neither a rejected proof nor an unreadable SDK record proves remote revocation.
        // Keep its credentials and share a one-hour retry delay across reloads and tabs.
        // Unsupported records cannot be removed by this SDK, even after grant expiry.
        if (reason === 'unsupported_stored_session' || (reason === 'invalid_grant' && !expired)) {
          await AuthApplication.deferRetirement(reference.sessionStoreId, Date.now() + 60 * 60 * 1000);
          throw error;
        }
        if (!terminal && !expired) throw error;
      }
      if (AuthApplication.readPersistedAuth()?.sessionReference?.sessionStoreId === reference.sessionStoreId) return;
      await AuthApplication.removeSessionRecord(reference);
      await AuthApplication.finishRetirement(reference.sessionStoreId);
    })();
    this.retirementTasks.set(reference.sessionStoreId, task);
    void task
      .finally(() => {
        if (this.retirementTasks.get(reference.sessionStoreId) === task)
          this.retirementTasks.delete(reference.sessionStoreId);
      })
      .catch(() => {});
    return task;
  }

  /**
   * Owns a Ring flow across UI unmounts and shares it across Strict Mode subscribers.
   * @param request - The bound authorization purpose, identity and scopes
   * @returns Promise resolving to the generated authentication URL with wrapped approval
   */
  private static async wrapAuthFlow(request: GrantFlowRequest, deferAdoption = false): Promise<TGenerateAuthUrlResult> {
    const key = JSON.stringify({ ...request, fresh: false });
    if (!request.fresh && this.activeAuthFlow?.key === key) return this.activeAuthFlow.result;
    // Preserve the pending serialization when resuming after page reload.
    this.activeAuthFlow?.cancel?.();
    const epoch = ++this.epoch;
    const token = Symbol('grant-flow');
    const result = (async () => {
      const flow = await AuthApplication.startGrantFlow(request);
      if (epoch !== this.epoch) {
        flow.reportDecryptKey?.fill(0);
        void flow.awaitApproval.then((session) => AuthApplication.retainUnusedSession(session)).catch(() => {});
        flow.cancelAuthFlow();
        throw createCanceledError();
      }
      if (this.activeAuthFlow?.token === token) this.activeAuthFlow.cancel = flow.cancelAuthFlow;
      const awaitApproval = flow.awaitApproval
        .then(async (session) => {
          const assertCurrent = async () => {
            if (!this.isCurrentAdoption(epoch, request.generation)) {
              await AuthApplication.retainUnusedSession(session);
              flow.completeAuthFlow?.();
              throw createCanceledError();
            }
          };
          await assertCurrent();
          const adopt = async () => {
            await assertCurrent();
            try {
              await AuthApplication.assertUserHomeserverAllowed({ publicKey: session.info.publicKey });
            } catch (error) {
              await assertCurrent();
              await AuthApplication.retainUnusedSession(session);
              flow.completeAuthFlow?.();
              throw error;
            }
            await assertCurrent();
            let completed = false;
            try {
              // The outcome is not needed here: a gate sign-out ends the attempt below (`social-migration`), and the
              // page learns it from the route guard, which already sent the tab to `/migration`.
              await this.completeAuthenticatedSession(
                { session },
                {
                  epoch,
                  expectedPubky: request.expectedPubky,
                  required: request.capabilities.split(','),
                  preserveContext: request.purpose === 'upgrade',
                  entry: request.purpose,
                },
              );
            } catch (error) {
              completed = isAuthFlowCanceledError(error) || isAuthApprovalMismatchError(error);
              throw error;
            } finally {
              // The gate's forced sign-out also ends the attempt: the session never reaches the store.
              const state = useAuthStore.getState();
              if (completed || state.session === session || state.restoreStatus === 'social-migration')
                flow.completeAuthFlow?.();
            }
          };
          if (deferAdoption) this.pendingSessionAdoptions.set(session, adopt);
          else await adopt();
          return session;
        })
        .finally(() => {
          if (this.activeAuthFlow?.token === token) this.activeAuthFlow = null;
        });
      // Consumers may unmount during Ring handoff. Adoption still runs; prevent an unhandled rejection.
      void awaitApproval.catch(() => {});
      return {
        ...flow,
        awaitApproval,
        cancelAuthFlow: () => {
          if (this.activeAuthFlow?.token === token) this.cancelActiveAuthFlow();
          else flow.cancelAuthFlow();
        },
      };
    })();
    this.activeAuthFlow = { key, token, result, cancel: null };
    void result.catch(() => {
      if (this.activeAuthFlow?.token === token) this.activeAuthFlow = null;
    });
    return result;
  }

  /**
   * Centralizes all local state cleanup: resets every Zustand store,
   * IndexedDB, query cache, singletons, in-memory stream pagination queues, persisted localStorage keys,
   * and the last_read-sync `sessionStorage` cursors.
   * Used after explicit logout. Failed restoration never clears account data.
   */
  private static async cleanupLocalState(isCurrent: () => boolean, persist = true, pubchiOwner?: string) {
    if (!isCurrent()) return;
    this.cancelModerationFollow();
    // The last_read SSE cursor lives in sessionStorage; clear before the next account might reuse the same tab.
    clearNotificationLastReadSyncCursorSessionStorage();

    // Reset singletons. CoordinatorManager owns TTL lifetime; its auth listener clears session work.
    StreamCoordinator.resetInstance();
    NotificationCoordinator.resetInstance();

    // Clear in-memory feed stream queues
    postStreamQueue.clear();

    // Cancel and clear all query clients (nexus, homegate, exchangerate, and any future ones)
    clearAllQueryClients();

    // Reset all Zustand stores.
    resetTabStore(useOnboardingStore, persist);
    resetTabStore(useAuthStore, persist);
    useSignInStore.getState().reset();
    useLocalFilesStore.getState().reset();
    resetTabStore(useHomeStore, persist);
    resetTabStore(useHotStore, persist);
    resetTabStore(useSearchStore, persist);
    resetTabStore(useNotificationStore, persist);
    resetTabStore(useSettingsStore, persist);

    // Unified logout: tear down the Locks session (Lock Server signout + local store) alongside the
    // homeserver session, so the user can never stay logged into Locks after leaving pubky.app.
    await LocksController.logout(persist);

    if (!persist || !isCurrent()) return;
    if (pubchiOwner) await this.clearPubchiOwnerState(pubchiOwner, isCurrent);
    if (!isCurrent()) return;
    // Credential logout is already complete; cache cleanup cannot turn it into a failed sign-out.
    await this.bounded(clearDatabase(isCurrent), 'clearAccount', LOGOUT_TIMEOUT_MS, ErrorService.Local).catch(
      (error) => {
        if (!isAppError(error)) toAppError(error, ErrorService.Local, 'clearAccount');
      },
    );
    if (!isCurrent()) return;
    // Skip post-migration resync — full cleanup resets all state
    useMigrationStore.getState().reset();
  }

  /** Keep failed device revocations for this account's next usable session. */
  private static async retryPubchiRevocations(owner: string | null): Promise<void> {
    if (!owner) return;
    try {
      await PubchiApplication.unpublishKnownDelegations(owner, { attemptRemote: true, includeLocalKeys: false });
    } catch (error) {
      if (!isAppError(error)) toAppError(error, ErrorService.Pubchi, 'retryDeviceRevocations');
    }
  }

  private static async clearPubchiOwnerState(owner: string, isCurrent: () => boolean): Promise<void> {
    if (!isCurrent()) return;
    await this.bounded(
      PubchiApplication.clearOwnerData(owner, isCurrent),
      'clearPubchiOwner',
      LOGOUT_TIMEOUT_MS,
      ErrorService.Pubchi,
    ).catch((error) => {
      if (!isAppError(error)) toAppError(error, ErrorService.Pubchi, 'clearPubchiOwner');
    });
    if (isCurrent()) {
      clearLocalCursors(owner);
      clearProactiveLocalState(owner);
    }
  }

  /**
   * Generates an authentication URL for external authentication flows.
   * @returns Promise resolving to the generated authentication URL
   */
  static async getAuthUrl(fresh = false, expectedPubky?: string): Promise<TGenerateAuthUrlResult> {
    const state = useAuthStore.getState();
    return this.wrapAuthFlow({
      purpose: 'signin',
      expectedPubky,
      expectedSigner: expectedPubky,
      capabilities: getHomeserverCapabilities(),
      generation: state.generation,
      fresh,
    });
  }

  static async getSignupAuthUrl(inviteCode: string, fresh = false): Promise<TGenerateAuthUrlResult> {
    return this.wrapAuthFlow({
      purpose: 'signup',
      capabilities: getHomeserverCapabilities(),
      generation: useAuthStore.getState().generation,
      inviteCode,
      fresh,
    });
  }

  /** Feature UI displays the returned QR/deeplink and awaits approval before resuming its action. */
  static async requestCapabilities(
    required: readonly string[] = LOCKS_CAPABILITIES,
    fresh = false,
  ): Promise<TGenerateAuthUrlResult | null> {
    void this.retrySessionRetirement();
    const state = useAuthStore.getState();
    if (this.hasCapabilities(required)) return null;
    if (!state.currentUserPubky)
      throw Err.auth(AuthErrorCode.UNAUTHORIZED, 'Sign in before requesting permissions.', {
        service: ErrorService.Local,
        operation: 'requestCapabilities',
      });
    const capabilities = validateCapabilities(
      [APP_CAPABILITIES, ...SOCIAL_V1_APP_CAPABILITIES, ...(state.session?.info.capabilities ?? []), ...required].join(
        ',',
      ),
    ) as Capabilities;
    return this.wrapAuthFlow({
      purpose: 'upgrade',
      capabilities,
      fresh,
      generation: state.generation,
      expectedPubky: state.currentUserPubky,
      expectedSigner: state.currentUserPubky,
    });
  }

  /**
   * Generates the sign-in authentication URL handed to Pubky Passport ("Continue with Google").
   * Shares the single-active-flow tracking with the Pubky Ring flows, so starting Passport cancels
   * a pending Ring request and vice versa.
   * @param params - x-callback-url metadata (source label and same-origin callbacks)
   * @returns Promise resolving to the generated authentication URL with wrapped approval
   */
  static async getPassportAuthUrl(
    params: TGeneratePassportAuthUrlParams & { expectedPubky?: string },
  ): Promise<TGenerateAuthUrlResult> {
    const state = useAuthStore.getState();
    return this.wrapAuthFlow(
      {
        purpose: 'signin',
        expectedPubky: params.expectedPubky,
        capabilities: params.caps || getHomeserverCapabilities(),
        generation: state.generation,
        xCallback: params.xCallback,
        fresh: true,
      },
      true,
    );
  }

  /**
   * Generates the sign-in request handed to Pubky Ring through a WebAuthn passkey request.
   * Adoption is deferred like Passport's: the caller first checks that the passkey's userHandle
   * names the pubky that approved, then calls `initializeAuthenticatedSession`.
   */
  static async getPasskeyAuthUrl(expectedPubky?: string): Promise<TGenerateAuthUrlResult> {
    const state = useAuthStore.getState();
    return this.wrapAuthFlow(
      {
        purpose: 'signin',
        expectedPubky,
        expectedSigner: expectedPubky,
        capabilities: getHomeserverCapabilities(),
        generation: state.generation,
        fresh: true,
        passkey: true,
      },
      true,
    );
  }

  /** Completes the specific Passport or passkey approval after its hook has run its own checks. */
  static async initializeAuthenticatedSession({ session }: THomeserverSessionResult): Promise<void> {
    const adopt = this.pendingSessionAdoptions.get(session);
    this.pendingSessionAdoptions.delete(session);
    if (!adopt) throw createCanceledError();
    await adopt();
  }

  /** Retains an unadopted deferred approval in SDK storage and drops its pending adoption. */
  static async retainUnusedSession({ session }: THomeserverSessionResult): Promise<void> {
    this.pendingSessionAdoptions.delete(session);
    await AuthApplication.retainUnusedSession(session);
  }

  /** Uses the grant upgrade while keeping the merged Locks UI's entry point. */
  static async getUpgradeAuthUrl(fresh = false): Promise<TGenerateAuthUrlResult | null> {
    return this.requestCapabilities(LOCKS_CAPABILITIES, fresh);
  }

  /** The network or the tab came back while a migration run waits on a homeserver it could not reach. */
  static retrySocialMigration(): void {
    SocialMigrationController.retryAfterReconnect();
  }

  /** Retry durable Shop cleanup after an absent iframe or interrupted signed-out cleanup. */
  static async retryShopCleanup(): Promise<void> {
    try {
      const record = AuthApplication.readPersistedAuth();
      if (!record?.currentUserPubky && record?.shopCleanupEpoch)
        await AuthApplication.cleanupEmbeddedShop(record.generation, record.shopCleanupEpoch);
    } catch {
      // The durable host epoch remains pending when storage is temporarily unavailable.
    }
  }

  /**
   * Logs out the current user from both the homeserver and local application state.
   * @param onPubchiAccessKept - Called when this browser's access to the Pubchi could not be removed, so that the page
   * can say it in the user's language. The removal stays queued for the account's next sign-in here.
   */
  static async logout(onPubchiAccessKept?: () => void): Promise<void> {
    const owner = Symbol('logout');
    this.restoreVersion++;
    this.sessionRestore = null;
    this.accountPreparation?.cancel();
    this.accountPreparation = null;
    this.cancelActiveAuthFlow();
    SocialMigrationController.cancel();
    this.cancelModerationFollow();
    const epoch = this.epoch;
    const snapshot = useAuthStore.getState();
    const generation = crypto.randomUUID();
    let record: PersistedAuth = {
      currentUserPubky: null,
      hasProfile: null,
      sessionReference: null,
      retiringSession: null,
      pendingRetirements: pendingRetirements({
        retiringSession: snapshot.sessionReference,
        pendingRetirements: pendingRetirements(snapshot),
      }),
      generation,
    };
    let canCommit = true;
    let persisted = false;
    let localGeneration = generation;
    try {
      // Inside the try: only the owner's finally clears the flag, and RouteGuardProvider hides pages while it is set.
      this.logoutOwner = owner;
      snapshot.setIsLoggingOut(true);
      try {
        await this.bounded(
          AuthApplication.commitPersistedAuth(
            record,
            snapshot.generation,
            () => canCommit && this.epoch === epoch && useAuthStore.getState().generation === snapshot.generation,
          ),
          'persistLogout',
          LOGOUT_TIMEOUT_MS,
          ErrorService.Local,
        );
        persisted = true;
      } catch {
        canCommit = false;
        if (this.epoch !== epoch || useAuthStore.getState().generation !== snapshot.generation)
          throw createCanceledError();
        let current: PersistedAuth | null = null;
        try {
          current = AuthApplication.readPersistedAuth();
        } catch {
          // Unreadable storage must not prevent this tab from signing out.
        }
        if (current && current.generation !== snapshot.generation) {
          await this.syncSessionFromStorage();
          throw createCanceledError();
        }
        localGeneration = snapshot.generation;
        AuthApplication.suppressLocalAuthRestore(localGeneration);
        Logger.warn('Local sign-out could not be saved. This tab will not restore the discarded session.');
      } finally {
        canCommit = false;
      }
      if (persisted) {
        const committed = AuthApplication.readPersistedAuth();
        if (
          committed?.generation !== generation ||
          this.epoch !== epoch ||
          useAuthStore.getState().generation !== snapshot.generation
        ) {
          await this.syncSessionFromStorage();
          throw createCanceledError();
        }
        // The locked commit may have recovered revocation obligations hidden by a previous tab-only logout.
        record = committed;
      }
      const isCurrent = () =>
        this.epoch === epoch &&
        useAuthStore.getState().generation === localGeneration &&
        (!persisted || this.isCurrentGeneration(localGeneration));
      const signedOut = { ...record, generation: localGeneration, session: null };
      const signOutTab = () => {
        // The tab-only fallback must never enqueue metadata over the retained durable credentials.
        if (persisted) snapshot.init(signedOut);
        else changeAuthWithoutPersisting(() => snapshot.init(signedOut));
      };
      // Before the remote waits: a sign-in from another tab meanwhile would skip cleanup and inherit the preference.
      clearThemePreference();
      // Only the outgoing session can revoke this browser's Pubchi access. The sign-out is stored before this wait, so
      // closing the tab cannot undo it. The tab adopts the stored record now, so that a reaction of another tab does
      // not look like a newer sign-in, but it holds the account and session until the homeserver answers.
      if (snapshot.currentUserPubky) {
        const { session, currentUserPubky, hasProfile, restoreStatus } = snapshot;
        changeAuthWithoutPersisting(() =>
          snapshot.init({ ...signedOut, session, currentUserPubky, hasProfile, restoreStatus }),
        );
        // The application records pending revocations before touching the network.
        await this.bounded(
          PubchiApplication.unpublishKnownDelegations(currentUserPubky, { attemptRemote: true }),
          'revokePubchiDevices',
          LOGOUT_TIMEOUT_MS,
          ErrorService.Pubchi,
        )
          .then(({ failed }) => {
            if (failed.length && isCurrent()) onPubchiAccessKept?.();
          })
          .catch(() => {});
        if (!isCurrent()) {
          // A canceled sign-out must not leave this tab with a session that the stored record no longer has.
          if (useAuthStore.getState().generation === localGeneration) signOutTab();
          await this.syncSessionFromStorage();
          throw createCanceledError();
        }
      }
      signOutTab();
      const remote = Promise.allSettled([
        ...pendingRetirements(record).map((ref) => this.retireSession(ref, snapshot.session)),
        this.retireLegacyCookieSessions(),
        persisted && record.shopCleanupEpoch
          ? AuthApplication.cleanupEmbeddedShop(localGeneration, record.shopCleanupEpoch)
          : Promise.resolve(),
        snapshot.currentUserPubky ? AuthApplication.logoutLegacyCookie(snapshot.currentUserPubky) : Promise.resolve(),
      ]);
      if (persisted)
        await this.bounded(remote, 'logout', LOGOUT_TIMEOUT_MS)
          .then((outcomes) => {
            if (outcomes.some((outcome) => outcome.status === 'rejected'))
              Logger.warn('Local sign-out completed; remote revocation could not be confirmed.');
          })
          .catch(() => {});
      await this.cleanupLocalState(isCurrent, persisted, snapshot.currentUserPubky ?? undefined);
      if (!isCurrent()) {
        await this.syncSessionFromStorage();
        throw createCanceledError();
      }
    } finally {
      if (this.logoutOwner === owner) {
        this.logoutOwner = null;
        useAuthStore.getState().setIsLoggingOut(false);
      }
    }
  }

  /**
   * Initializes the application bootstrap after profile creation.
   * Waits for Nexus to index the user's profile.json, then bootstraps notifications and data.
   */
  static async bootstrapWithDelay() {
    const authStore = useAuthStore.getState();
    const pubky = authStore.selectCurrentUserPubky();
    // Wait 5 seconds before bootstrap to let Nexus index the user
    Logger.info(`Waiting 5 seconds to index ${pubky} profile.json in Nexus before bootstrap...`);
    await sleep(5000);
    await this.hydrateMeImAlive({ pubky });
    authStore.setHasProfile(true);
  }

  /**
   * Syncs user settings with the homeserver.
   * Returns remote settings if newer, null otherwise, plus whether synchronization succeeded.
   * Failures are non-blocking but suppress moderation follow for this session because opt-out state is unknown.
   */
  private static async syncSettings(
    pubky: Pubky,
    localSettings: SettingsState,
  ): Promise<{ remoteSettings: SettingsState | null; succeeded: boolean }> {
    try {
      return {
        remoteSettings: await SettingsApplication.initializeSettings(pubky, localSettings),
        succeeded: true,
      };
    } catch (error) {
      Logger.error('Failed to initialize settings during bootstrap', { error, pubky });
      return { remoteSettings: null, succeeded: false };
    }
  }

  /**
   * Generates a signup token for user registration. This is just for testing environments
   * @returns Promise resolving to the generated signup token
   */
  static async generateSignupToken() {
    return await AuthApplication.generateSignupToken();
  }

  /**
   * Verifies an invite code (signup token) against the homeserver before applying it.
   * @param inviteCode - The invite code to verify
   * @returns `'valid'`, `'used'`, or `'invalid'` depending on the homeserver response
   */
  static async verifySignupToken(inviteCode: string) {
    return await AuthApplication.verifySignupToken(inviteCode);
  }
}
