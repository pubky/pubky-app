import { AUTH_ROUTES } from '@/app/routes';
import { NotificationController } from '@/controllers/notification/notification';
import { ReadSourceController } from '@/controllers/read-source/read-source';
import { Coordinator } from '@/coordinators/base/coordinator';
import { routeToRegex } from '@/coordinators/base/coordinators.utils';
import type {
  NotificationCoordinatorConfig,
  NotificationCoordinatorState,
} from '@/coordinators/notifications/notifications.types';
import { Logger } from '@/libs/logger/logger';
import { useAuthStore } from '@/stores/auth/auth.store';

/**
 * NotificationCoordinator
 *
 * Centralized coordinator for managing notification polling lifecycle.
 * Handles authentication state, route changes, page visibility, and polling intervals.
 *
 * This is a singleton coordinator that should be accessed via getInstance().
 * Typically managed by CoordinatorsManager component in the app layout.
 *
 * The coordinator polls and updates indexdb. UI components query notification store using useNotificationStore to
 * get the latest unread count. When reads move to other sources, it forgets the poll the sources before answered.
 */
export class NotificationCoordinator extends Coordinator<NotificationCoordinatorConfig, NotificationCoordinatorState> {
  private static instance: NotificationCoordinator | null = null;

  // Extended configuration
  private notificationConfig: Required<Pick<NotificationCoordinatorConfig, 'disabledRoutes'>> = {
    disabledRoutes: [routeToRegex('/onboarding'), routeToRegex(AUTH_ROUTES.LOGOUT), routeToRegex(AUTH_ROUTES.SIGN_IN)],
  };

  /** The read source generation the poll's cursor and count were read under. */
  private readSourceGeneration = 0;
  private stopFollowingReadSource: (() => void) | null = null;

  private constructor() {
    super();
  }

  // ============================================================================
  // Public API
  // ============================================================================

  /**
   * Get the singleton instance of NotificationCoordinator
   */
  public static getInstance(): NotificationCoordinator {
    if (!NotificationCoordinator.instance) {
      NotificationCoordinator.instance = new NotificationCoordinator();
    }
    return NotificationCoordinator.instance;
  }

  /**
   * Reset the singleton instance (useful for testing)
   */
  public static resetInstance(): void {
    if (NotificationCoordinator.instance) {
      NotificationCoordinator.instance.destroy();
      NotificationCoordinator.instance = null;
    }
  }

  /**
   * Configure the polling coordinator at runtime.
   *
   * Updates polling settings (interval, disabled routes, etc.) without recreating the instance.
   * If the polling interval changes while polling is active, it will restart with the new interval.
   *
   * @param config - Partial configuration to merge with existing settings
   *
   * @example
   * ```typescript
   * coordinator.configure({ intervalMs: 10000 }); // Change to 10 second polling
   * coordinator.configure({ disabledRoutes: [/^\/admin/] }); // Add admin route
   * ```
   */
  public configure(config: Partial<NotificationCoordinatorConfig>): void {
    // Update base config
    super.configure(config);

    // Update notification-specific config
    if (config.disabledRoutes) {
      this.notificationConfig.disabledRoutes = config.disabledRoutes;
    }
  }

  public async start(): Promise<void> {
    if (this.stopFollowingReadSource === null) {
      this.readSourceGeneration = ReadSourceController.getReadSourceGeneration();
      this.stopFollowingReadSource = ReadSourceController.subscribeReadSource(this.forgetPollOnSwitch);
    }
    await super.start();
  }

  public stop(): void {
    this.stopFollowingReadSource?.();
    this.stopFollowingReadSource = null;
    super.stop();
  }

  private forgetPollOnSwitch = (): void => {
    const generation = ReadSourceController.getReadSourceGeneration();
    if (generation === this.readSourceGeneration) return;
    this.readSourceGeneration = generation;
    NotificationController.forgetPoll();
  };

  // ============================================================================
  // Protected API (abstract method implementations)
  // ============================================================================

  /**
   * Execute a single poll operation
   */
  protected async poll(): Promise<void> {
    try {
      // Get current user ID
      const userId = useAuthStore.getState().selectCurrentUserPubky();

      Logger.debug('Polling notifications', { userId });

      // Coordinator calls controller to fetch notifications
      await NotificationController.fetchNotifications({ userId });
    } catch (error) {
      Logger.error('Error polling notifications', { error });
      // Don't stop polling on error - just log and continue
    }
  }

  /**
   * Check if current route is allowed (not in disabled routes list)
   */
  protected isRouteAllowed(): boolean {
    const state = this.getState();
    return !this.notificationConfig.disabledRoutes.some((pattern) => pattern.test(state.currentRoute));
  }
}
