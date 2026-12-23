import { PubchiController } from '@/controllers/pubchi/pubchi';
import { Logger } from '@/libs/logger/logger';
import { isPubchiEnabled, isPubchiPanelEnabled } from '@/libs/pubchi/flags';
import {
  isAppForeground,
  isQuietHour,
  localHour,
  nextCapResetMs,
  nextEligibleWindowMs,
  quietHoursFromConfig,
} from '@/libs/pubchi/proactive';
import type { Pubky } from '@/models/models.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';

export class PubchiCoordinator {
  private static instance: PubchiCoordinator | null = null;

  private authStoreUnsubscribe: (() => void) | null = null;
  private databaseUnsubscribe: (() => void) | null = null;
  private savedRulesUnsubscribe: (() => void) | null = null;
  private isStarted = false;
  private loadingOwner: Pubky | null = null;
  private loadAgain = false;
  private tickingOwner: Pubky | null = null;
  private wakeTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly onVisibilityChange = (): void => {
    // Loads the Pubchi again when the first try failed. Otherwise this only checks for a suggestion.
    if (document.visibilityState === 'visible') this.loadForCurrentOwner();
  };

  private constructor() {
    this.authStoreUnsubscribe = useAuthStore.subscribe((state, prevState) => {
      if (state.currentUserPubky !== prevState.currentUserPubky) {
        if (!state.currentUserPubky) this.clearWake();
        this.loadForCurrentOwner();
      } else if (state.session && state.session !== prevState.session) {
        // A page load has the owner before the session, and the daily question needs both. The session also ends a
        // load that began without it.
        this.loadForCurrentOwner();
      }
    });
  }

  public static getInstance(): PubchiCoordinator {
    if (!PubchiCoordinator.instance) {
      PubchiCoordinator.instance = new PubchiCoordinator();
    }
    return PubchiCoordinator.instance;
  }

  public static resetInstance(): void {
    PubchiCoordinator.instance?.destroy();
    PubchiCoordinator.instance = null;
  }

  public start(): void {
    if (this.isStarted) return;
    this.isStarted = true;
    this.databaseUnsubscribe = PubchiController.subscribeDatabaseBlocked();
    this.savedRulesUnsubscribe = PubchiController.subscribeSavedRulesChanged();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.loadForCurrentOwner();
  }

  public stop(): void {
    this.isStarted = false;
    this.databaseUnsubscribe?.();
    this.databaseUnsubscribe = null;
    this.savedRulesUnsubscribe?.();
    this.savedRulesUnsubscribe = null;
    this.clearWake();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  public destroy(): void {
    this.stop();
    this.authStoreUnsubscribe?.();
    this.authStoreUnsubscribe = null;
  }

  private loadForCurrentOwner(): void {
    if (!this.isStarted || !isPubchiEnabled()) return;

    const owner = useAuthStore.getState().currentUserPubky;
    if (!owner) return;
    if (this.isLoaded(owner)) {
      this.tickProactive();
      return;
    }
    if (owner === this.loadingOwner) {
      this.loadAgain = true;
      return;
    }

    this.loadingOwner = owner;
    this.loadAgain = false;
    void PubchiController.fetchPubchi()
      .then(() => {
        if (this.isLoaded(owner)) this.tickProactive();
      })
      .catch((error) => {
        Logger.warn('Pubchi bootstrap load failed', { error, owner });
      })
      .finally(() => {
        if (this.loadingOwner !== owner) return;
        this.loadingOwner = null;
        // The panel can have finished its own load meanwhile. Then this only starts the daily question.
        if (this.loadAgain) this.loadForCurrentOwner();
      });
  }

  /** The store is the only record of a finished load: signing out and in again clears it for the same owner too. */
  private isLoaded(owner: Pubky): boolean {
    const store = usePubchiStore.getState();
    return useAuthStore.getState().currentUserPubky === owner && store.ownerPubky === owner && store.pubchiLoaded;
  }

  private tickProactive(): void {
    if (!this.isStarted || !isPubchiEnabled() || !isPubchiPanelEnabled()) return;
    const owner = useAuthStore.getState().currentUserPubky;
    if (!owner || this.tickingOwner === owner || !isAppForeground()) return;

    this.tickingOwner = owner;
    void PubchiController.runAppOpenProactive()
      .catch((error) => {
        Logger.warn('Pubchi app-open proactive tick failed', { error, owner });
      })
      .finally(() => {
        if (this.tickingOwner === owner) this.tickingOwner = null;
        this.scheduleWake();
      });
  }

  private scheduleWake(): void {
    this.clearWake();
    if (!this.isStarted || typeof window === 'undefined') return;
    const owner = useAuthStore.getState().currentUserPubky;
    if (!owner) return;
    const nowMs = Date.now();
    const quiet = quietHoursFromConfig(usePubchiStore.getState().config, nowMs);
    const next = isQuietHour(localHour(nowMs), quiet)
      ? nextEligibleWindowMs(nowMs, quiet)
      : nextCapResetMs(nowMs, quiet);
    this.wakeTimer = setTimeout(() => this.tickProactive(), Math.max(1_000, next - nowMs));
  }

  private clearWake(): void {
    if (this.wakeTimer !== null) {
      clearTimeout(this.wakeTimer);
      this.wakeTimer = null;
    }
  }
}
