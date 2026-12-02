import { AuthController } from '@/controllers/auth/auth';
import type { ActiveSessionFailure } from '@/libs/auth/session.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useOnboardingStore } from '@/stores/onboarding/onboarding.store';
import { AUTH_PERSIST_KEY, ONBOARDING_PERSIST_KEY } from '@/stores/persistedKeys';

const AUTO_RECOVERY_COOLDOWN_MS = 10_000;

/** Own app lifecycle events; bearer refresh and cross-tab bearer sharing remain SDK responsibilities. */
export class AuthCoordinator {
  private static instance: AuthCoordinator | null = null;
  private unsubscribe: (() => void) | null = null;
  private unsubscribeSessionFailures: (() => void) | null = null;
  private failureChannel: BroadcastChannel | null = null;
  private retiredLegacy = false;
  private nextRecoveryAt = 0;
  private nextOnlineCleanupAt = 0;
  private onRestoreError: ((error: unknown) => void) | undefined;

  static getInstance(): AuthCoordinator {
    return (this.instance ??= new AuthCoordinator());
  }

  private restore = () => {
    this.nextRecoveryAt = Date.now() + AUTO_RECOVERY_COOLDOWN_MS;
    void AuthController.restorePersistedSession().catch((error) => this.onRestoreError?.(error));
  };

  private retryCleanup = () => {
    void AuthController.retireLegacyCookieSessions();
    void AuthController.retrySessionRetirement();
    void AuthController.retryShopCleanup();
  };

  private onAuthChange = () => {
    const state = useAuthStore.getState();
    if (!state.hasHydrated) return;
    if (!this.retiredLegacy) {
      this.retiredLegacy = true;
      this.retryCleanup();
    }
    if (!state.session && state.sessionReference && state.restoreStatus === 'idle' && !state.isLoggingOut)
      this.restore();
  };

  private synchronize = (event: StorageEvent) => {
    if (event.key === AUTH_PERSIST_KEY || event.key === null)
      void AuthController.syncSessionFromStorage().catch(() => {});
    if (event.key === ONBOARDING_PERSIST_KEY || event.key === null) AuthController.syncOnboardingFromStorage();
  };

  private recover = () => {
    const state = useAuthStore.getState();
    if (document.visibilityState === 'hidden' || !state.hasHydrated || state.isLoggingOut) return;
    if (Date.now() < this.nextRecoveryAt) return;
    if (state.restoreStatus === 'temporary-error') this.restore();
    else if (state.restoreStatus === 'social-migration') this.retryMigration();
  };

  /** A migration run blocked on an unreachable homeserver retries when the tab or the network comes back. */
  private retryMigration = () => {
    this.nextRecoveryAt = Date.now() + AUTO_RECOVERY_COOLDOWN_MS;
    AuthController.retrySocialMigration();
  };

  private canRetryOnline(): boolean {
    const state = useAuthStore.getState();
    if (!state.hasHydrated || state.isLoggingOut || Date.now() < this.nextOnlineCleanupAt) return false;
    this.nextOnlineCleanupAt = Date.now() + AUTO_RECOVERY_COOLDOWN_MS;
    return true;
  }

  /** A hydrated guest with outstanding cleanup only needs the startup and network-return retries. */
  watchGuestCleanup(): () => void {
    this.retryCleanup();
    const onOnline = () => {
      if (this.canRetryOnline()) this.retryCleanup();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }

  private online = () => {
    if (!this.canRetryOnline()) return;
    const { restoreStatus } = useAuthStore.getState();
    if (restoreStatus === 'temporary-error' || restoreStatus === 'social-migration') {
      // A real network return gets an immediate retry, even during the focus cooldown.
      // Recovery owns metadata validation and cleanup; don't read corrupt metadata three times.
      this.nextRecoveryAt = 0;
      this.recover();
      return;
    }
    this.retryCleanup();
  };

  private sessionRemoved = (event: Event) => {
    if (!(event instanceof CustomEvent)) return;
    const detail: unknown = event.detail;
    if (!detail || typeof detail !== 'object' || !('action' in detail) || !('id' in detail)) return;
    if (detail.action === 'removed' && typeof detail.id === 'string')
      void AuthController.syncRemovedSession(detail.id).catch(() => {});
    else if (detail.action === 'cleared' && detail.id === null)
      void AuthController.syncRemovedSession(null).catch(() => {});
  };

  private sessionFailed = (failure: ActiveSessionFailure) => {
    if (AuthController.requireSessionReauthentication(failure)) {
      this.failureChannel?.postMessage({ generation: failure.generation });
    }
  };

  private remoteSessionFailed = (event: MessageEvent<unknown>) => {
    const data = event.data;
    if (!data || typeof data !== 'object' || !('generation' in data) || typeof data.generation !== 'string') return;
    AuthController.requireSessionReauthentication({ generation: data.generation });
  };

  start(onRestoreError?: (error: unknown) => void): void {
    this.onRestoreError = onRestoreError;
    if (this.unsubscribe) return;
    this.unsubscribe = useAuthStore.subscribe(this.onAuthChange);
    this.unsubscribeSessionFailures = AuthController.subscribeSessionFailures(this.sessionFailed);
    // Share only the public auth generation; bearer and refresh coordination stay in the SDK.
    if (typeof BroadcastChannel !== 'undefined') {
      this.failureChannel = new BroadcastChannel('pubky-app-session-failures');
      this.failureChannel.onmessage = this.remoteSessionFailed;
    }
    window.addEventListener('storage', this.synchronize);
    window.addEventListener('pubky-session-changed', this.sessionRemoved);
    window.addEventListener('online', this.online);
    document.addEventListener('visibilitychange', this.recover);
    // Stopped, this tab heard no storage, online or visibility events: a public document renders outside
    // RouteGuardProvider, and another tab may have signed in or out meanwhile, or the network may have come back after a
    // temporary restore failure. A hydrated store adopts what was persisted since, then retries a failure that is still
    // temporary; one still hydrating reads storage itself.
    if (useOnboardingStore.getState().hasHydrated) AuthController.syncOnboardingFromStorage();
    if (useAuthStore.getState().hasHydrated)
      void AuthController.syncSessionFromStorage()
        .catch(() => {})
        .then(() => {
          if (this.unsubscribe) this.recover();
        });
    this.onAuthChange();
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.unsubscribeSessionFailures?.();
    this.unsubscribeSessionFailures = null;
    this.failureChannel?.close();
    this.failureChannel = null;
    this.onRestoreError = undefined;
    this.retiredLegacy = false;
    this.nextRecoveryAt = 0;
    this.nextOnlineCleanupAt = 0;
    window.removeEventListener('storage', this.synchronize);
    window.removeEventListener('pubky-session-changed', this.sessionRemoved);
    window.removeEventListener('online', this.online);
    document.removeEventListener('visibilitychange', this.recover);
  }
}
