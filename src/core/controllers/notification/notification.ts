import { NotificationApplication } from '@/application/notification/notification';
import type {
  TFetchNotificationsResult,
  TGetOrFetchNotificationsResponse,
} from '@/application/notification/notification.types';
import { NEXUS_NOTIFICATIONS_LIMIT } from '@/config/nexus';
import type { TGetNotificationsParams } from '@/controllers/notification/notification.types';
import type { TReadProfileParams } from '@/controllers/profile/profile.types';
import { captureViewer, captureViewerSession } from '@/controllers/tag/tag-cache.utils';
import { isAppError } from '@/libs/error/error.utils';
import { Logger } from '@/libs/logger/logger';
import type { Pubky } from '@/models/models.types';
import { type FlatNotification, NotificationType } from '@/models/notification/notification.types';
import { LastReadNormalizer } from '@/pipes/lastRead/lastRead.normalizer';
import { NotificationNormalizer } from '@/pipes/notification/notification.normalizer';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useNotificationStore } from '@/stores/notification/notification.store';
import { useSettingsStore } from '@/stores/settings/settings.store';

export class NotificationController {
  private constructor() {} // Prevent instantiation

  /**
   * Refreshes unread notifications for the current user.
   * Uses lastPolledTimestamp as the Nexus polling cursor and lastRead as the read/unread boundary.
   * After fetching, advances lastPolledTimestamp to the newest notification timestamp.
   * When lastRead moved forward during the fetch, the unread count is recomputed against the new boundary.
   *
   * @param userId - The user ID to fetch notifications for
   * @returns Promise resolving when notifications are updated
   */
  static async fetchNotifications({ userId }: TReadProfileParams) {
    const isCurrent = captureViewer();
    const notificationStore = useNotificationStore.getState();
    const lastPolledTimestamp = notificationStore.selectLastPolledTimestamp();
    const lastRead = notificationStore.selectLastRead();
    const preferences = useSettingsStore.getState().notifications;

    const allowedTypes = NotificationNormalizer.toEnabledTypes(preferences);
    const { unread, nextPollCursor } = await NotificationApplication.fetchNotifications({
      userId,
      lastPolledTimestamp,
      lastRead,
      allowedTypes,
      isCurrent,
    });

    await this.adoptSummary({
      unread,
      nextPollCursor,
      lastRead,
      polledFrom: lastPolledTimestamp,
      allowedTypes,
      isCurrent,
    });
  }

  /**
   * Takes in what a read of notifications found: a poll's, or the index's bootstrap answer whenever it lands. The
   * count was made against `lastRead` with the notifications stored when the read started from `polledFrom`, the poll
   * cursor then. A boundary that moved forward meanwhile is counted again, and so is a cursor another read moved: that
   * read stored notifications this count misses. The poll cursor only moves forward.
   */
  static async adoptSummary({
    unread,
    nextPollCursor,
    lastRead,
    polledFrom,
    allowedTypes,
    isCurrent,
  }: TFetchNotificationsResult & {
    lastRead: number;
    polledFrom: number | undefined;
    allowedTypes: NotificationType[];
    isCurrent: () => boolean;
  }) {
    if (!isCurrent()) return;
    const notificationStore = useNotificationStore.getState();
    // The count above used the boundary read before the request. If another device's last_read
    // (or a local mark) moved it forward meanwhile, that count includes notifications already read.
    let boundary = lastRead;
    let count = unread;
    let missesNewer = notificationStore.selectLastPolledTimestamp() !== polledFrom;
    while (missesNewer || notificationStore.selectLastRead() > boundary) {
      missesNewer = false;
      boundary = Math.max(boundary, notificationStore.selectLastRead());
      count = await NotificationApplication.countFilteredUnreadSince(boundary, allowedTypes);
      if (!isCurrent()) return;
    }
    notificationStore.setUnread(count);

    const currentCursor = notificationStore.selectLastPolledTimestamp();
    if (nextPollCursor !== undefined && (currentCursor === undefined || nextPollCursor > currentCursor)) {
      notificationStore.setLastPolledTimestamp(nextPollCursor);
    }
  }

  /**
   * Marks all notifications as read by persisting the lastRead timestamp on the homeserver
   * and resetting the local unread count.
   *
   * Requires a restored session, since the write targets the session's own private
   * `/priv/app.pubky/v1/last_read.json` (`LastReadNormalizer.buildUrl`).
   * Only updates the local store after the write succeeds, so a failed write never clears the
   * badge while the server still reports unread notifications.
   */
  static async markAllAsRead(): Promise<void> {
    const authStore = useAuthStore.getState();
    const pubky = authStore.currentUserPubky;
    const session = authStore.selectSession();

    // Need a restored, owned session to perform the write.
    if (!pubky || !session) return;

    // Skip if there are no unread notifications
    const notificationStore = useNotificationStore.getState();
    if (notificationStore.selectUnread() === 0) return;

    try {
      // Create new lastRead with current timestamp using normalizer
      const lastRead = LastReadNormalizer.to(pubky);
      const published = await NotificationApplication.markAllAsRead(lastRead);
      // The store holds the signed-in account's boundary: a sign-out or account switch during the write
      // must not leave this account's timestamp behind for the next one.
      if (!NotificationController.isSameAccountSession(pubky)) return;
      // Never move the local boundary backward: a newer mark may have landed while this one waited.
      notificationStore.setLastRead(Math.max(useNotificationStore.getState().lastRead, published));
      notificationStore.setUnread(0);
    } catch (error) {
      if (!isAppError(error)) {
        Logger.warn('Failed to mark notifications as read on homeserver', { error });
      }
    }
  }

  /**
   * Reads the published `last_read` from the homeserver and adopts it when another session moved it forward,
   * recounting the unread badge against the new boundary.
   *
   * Only a newer remote value is applied, and it is checked again after the unread count: a local
   * mark-as-read that lands during the count must not be rolled back.
   * A same-account session change replays the read instead of dropping it, so the caller never stores the
   * event cursor for a discarded result.
   *
   * @param pubky - The user whose `last_read` changed
   */
  static async fetchLastReadFromHomeserver(pubky: Pubky): Promise<void> {
    while (true) {
      const isCurrent = captureViewerSession();
      if (!NotificationController.isSameAccountSession(pubky)) return;
      const remoteLastRead = await NotificationApplication.fetchLastReadFromHomeserver(
        LastReadNormalizer.buildUrl(pubky),
      );
      if (remoteLastRead === null) return;
      if (!isCurrent()) {
        if (NotificationController.isSameAccountSession(pubky)) continue;
        return;
      }

      const notificationStore = useNotificationStore.getState();
      if (remoteLastRead <= notificationStore.selectLastRead()) return;

      const allowedTypes = NotificationNormalizer.toEnabledTypes(useSettingsStore.getState().notifications);
      const unread = await NotificationApplication.countFilteredUnreadSince(remoteLastRead, allowedTypes);

      if (!isCurrent()) {
        if (NotificationController.isSameAccountSession(pubky)) continue;
        return;
      }
      if (remoteLastRead <= useNotificationStore.getState().selectLastRead()) return;
      notificationStore.setLastRead(remoteLastRead);
      notificationStore.setUnread(unread);
      return;
    }
  }

  /** True while `pubky` is still the signed-in account and holds a session. */
  private static isSameAccountSession(pubky: Pubky): boolean {
    const { currentUserPubky, session } = useAuthStore.getState();
    return currentUserPubky === pubky && !!session;
  }

  /**
   * Retrieves notifications from cache if available, otherwise fetches from Nexus.
   * Uses timestamp-based pagination.
   *
   * All notifications are stored unfiltered in IndexedDB.
   * The controller reads NotificationPreferences from the settings store and computes
   * allowedTypes, then delegates filtering-aware pagination to NotificationApplication.
   * This keeps store access in the Controller layer (ADR-0004) while keeping fetch
   * orchestration in the Application layer.
   *
   * @param params.olderThan - Unix timestamp to get notifications older than.
   *                           Defaults to Infinity for initial load (most recent notifications).
   *                           Use the timestamp of the last notification for pagination.
   * @param params.limit - Maximum number of notifications to return. Defaults to NEXUS_NOTIFICATIONS_LIMIT.
   *
   * @returns Promise resolving to filtered notifications and next timestamp for pagination
   */
  static async getOrFetchNotifications({
    olderThan = Infinity,
    limit = NEXUS_NOTIFICATIONS_LIMIT,
  }: TGetNotificationsParams): Promise<TGetOrFetchNotificationsResponse> {
    const userId = useAuthStore.getState().selectCurrentUserPubky();
    const preferences = useSettingsStore.getState().notifications;
    const allowedTypes = NotificationNormalizer.toEnabledTypes(preferences);
    const shouldFilterByPreferences = allowedTypes.length < Object.values(NotificationType).length;

    return await NotificationApplication.getOrFetchNotifications({
      userId,
      olderThan,
      limit,
      allowedTypes: shouldFilterByPreferences ? allowedTypes : undefined,
      isCurrent: captureViewer(),
    });
  }

  /**
   * Retrieves all notifications from the local database without preference filtering.
   * Currently unused since filtered-notification was introduced, but kept for future use.
   *
   * @returns Promise resolving to all notifications ordered by timestamp descending
   */
  static async getAllFromCache(): Promise<FlatNotification[]> {
    return await NotificationApplication.getAllFromCache();
  }

  static getNotificationsCountsNow(): number {
    const notificationStore = useNotificationStore.getState();
    return notificationStore.selectUnread();
  }
}
