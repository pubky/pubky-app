import { BookmarkApplication } from '@/application/bookmark/bookmark';
import type { TBootstrapParams } from '@/application/bootstrap/bootstrap.types';
import { DraftApplication } from '@/application/draft/draft';
import { FeedApplication } from '@/application/feed/feed';
import { FileApplication } from '@/application/file/file';
import { MuteApplication } from '@/application/mute/mute';
import { NotificationApplication } from '@/application/notification/notification';
import { TtlCoordinator } from '@/coordinators/ttl/ttl';
import { parseJsonBytesOrUndefined } from '@/libs/http/response.utils';
import { Logger } from '@/libs/logger/logger';
import { getTtlRetryDelayMs } from '@/libs/runtime-config/runtime-config';
import { buildHotTagsId } from '@/models/hot/hot.helper';
import type { NotificationType } from '@/models/notification/notification.types';
import { PostStreamTypes } from '@/models/stream/post/postStream.types';
import { TagStreamTypes } from '@/models/stream/tag/tagStream.types';
import { UserStreamTypes } from '@/models/stream/user/userStream.types';
import { LastReadNormalizer } from '@/pipes/lastRead/lastRead.normalizer';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { LocalHotService } from '@/services/local/hot/hot';
import { LocalStreamPostsService } from '@/services/local/stream/posts/posts';
import { LocalStreamTagsService } from '@/services/local/stream/tags/tags';
import { LocalStreamUsersService } from '@/services/local/stream/users/users';
import { LocalUserService } from '@/services/local/user/user';
import { NexusBootstrapService } from '@/services/nexus/bootstrap/bootstrap';
import { UserStreamTimeframe } from '@/services/nexus/nexus.types';
import { getNexusResponseStartedAt } from '@/services/nexus/nexus.utils';
import type { NotificationState } from '@/stores/notification/notification.types';

/**
 * Callback type for reporting bootstrap progress to the Controller layer.
 * This allows the Controller to update stores without violating architecture rules.
 */
export type BootstrapProgressCallback = (step: 'bootstrapFetched' | 'dataPersisted' | 'homeserverSynced') => void;

export class BootstrapApplication {
  private constructor() {}

  /**
   * Initialize application state from Nexus and notifications in parallel.
   *
   * @param params, Bootstrap parameters
   * @param params.pubky, The user's public key identifier
   * @param params.lastReadUrl, URL to fetch user's last read timestamp from homeserver
   * @param onProgress, Optional callback to report progress to the Controller layer
   * @returns Promise resolving to notification state with preference-filtered unread count
   */
  static async initialize(
    params: TBootstrapParams & { allowedTypes: NotificationType[] },
    onProgress?: BootstrapProgressCallback,
  ): Promise<NotificationState> {
    const pubky = params.pubky;
    // Not awaited: a fetch that reads every draft's media must not hold up sign-in, and the app works
    // without drafts
    DraftApplication.fetchDrafts(pubky, { isCurrent: params.isCurrent }).catch((error: unknown) =>
      Logger.warn('[BootstrapApplication] Could not fetch drafts', { error }),
    );
    const [bootstrapData, userLastRead] = await Promise.all([
      NexusBootstrapService.fetch(pubky),
      this.fetchOrPutLastRead(params),
      // The private trees, which Nexus never sees; each fetch persists its own rows and skips the
      // write once the account it started for is gone.
      MuteApplication.fetchMutedUsers(pubky, { isCurrent: params.isCurrent }),
      FeedApplication.fetchFeeds(pubky, { isCurrent: params.isCurrent }),
      BookmarkApplication.fetchBookmarks(pubky, { isCurrent: params.isCurrent }),
    ]);
    if (params.isCurrent && !params.isCurrent())
      return { unread: 0, lastRead: userLastRead, lastPolledTimestamp: undefined };
    onProgress?.('bootstrapFetched'); // Step 3 complete (60%)

    if (!bootstrapData.indexed) {
      // Tell Nexus this user exists (best-effort, never rejects; see NexusBootstrapService.ingest).
      void NexusBootstrapService.ingest(pubky);

      const retryDelayMs = getTtlRetryDelayMs();
      Logger.warn('User is not indexed in Nexus. Scheduling TTL retry', {
        pubky,
        retryDelayMs,
      });

      // Write TTL record to become stale after configured retry delay
      await LocalUserService.upsertTtlWithDelay(pubky, retryDelayMs);

      // Subscribe to TTL coordinator for periodic staleness checks
      TtlCoordinator.getInstance().retryUserIndexing({ pubky });
    }

    // One file-details request for the page's 0.x attachments before the posts land: a timeline card
    // then finds its rows instead of asking for its own on every sign-in (`/v1` serves no `files`).
    await FileApplication.fetchFilesForPosts(bootstrapData.posts);
    if (params.isCurrent && !params.isCurrent())
      return { unread: 0, lastRead: userLastRead, lastPolledTimestamp: undefined };

    const [{ unread, nextPollCursor }] = await Promise.all([
      NotificationApplication.persistAndSummarize({
        notifications: bootstrapData.notifications,
        isCurrent: params.isCurrent,
        lastRead: userLastRead,
        allowedTypes: params.allowedTypes,
      }),
      LocalStreamUsersService.persistUsers(bootstrapData.users, {
        revisions: new Map(),
        viewerId: pubky,
        isCurrent: params.isCurrent,
        validatedAt: getNexusResponseStartedAt(bootstrapData),
      }),
      LocalStreamPostsService.persistPosts({
        posts: bootstrapData.posts,
        tagGuard: {
          revisions: new Map(),
          viewerId: pubky,
          isCurrent: params.isCurrent,
          validatedAt: getNexusResponseStartedAt(bootstrapData),
        },
      }),
      LocalStreamPostsService.upsert({
        streamId: PostStreamTypes.TIMELINE_ALL_ALL,
        stream: bootstrapData.ids.stream,
      }),
      // The bootstrap page is the stream head now; ids an earlier head poll collected are
      // at or below it, and merging them on top would put them above newer posts.
      LocalStreamPostsService.clearUnreadStream({ streamId: PostStreamTypes.TIMELINE_ALL_ALL }),
      LocalStreamUsersService.upsert({
        streamId: UserStreamTypes.TODAY_INFLUENCERS_ALL,
        stream: bootstrapData.ids.influencers,
      }),
      LocalStreamUsersService.upsert({
        streamId: UserStreamTypes.RECOMMENDED,
        stream: bootstrapData.ids.recommended,
      }),
      // Both features: hot tags and tag streams
      LocalHotService.upsert(buildHotTagsId(UserStreamTimeframe.TODAY, 'all'), bootstrapData.ids.hot_tags),
      LocalStreamTagsService.upsert(TagStreamTypes.TODAY_ALL, bootstrapData.ids.hot_tags),
    ]);
    onProgress?.('dataPersisted'); // Step 4 complete (80%)
    // TODO: We will not have that step, but we will add HomeserverSignIn step before step 1 to catch errors
    onProgress?.('homeserverSynced'); // Step 5 complete (100%)

    return { unread, lastRead: userLastRead, lastPolledTimestamp: nextPollCursor };
  }

  /**
   * Retrieves the user's last read timestamp from the homeserver: the v1 file, else the 0.x one
   * (which the migrator does not copy), else a cursor at the current time. When the v1 file is
   * missing it is created with the value returned, so the first bootstrap after the migration
   * gate carries the 0.x cursor over; the 0.x file is left in place.
   *
   * The copy runs in the background through the forward-only `last_read` writer
   * (`NotificationApplication.markAllAsRead`): it re-reads the v1 file right before every write,
   * the first included, and keeps a value another device wrote meanwhile when it is not older, so
   * a mark-all-read that lands between this read and the copy is never moved back. It never
   * rejects: a refused write is logged and the next bootstrap finds the file missing again.
   *
   * @private
   * @param params, Bootstrap parameters
   * @param params.pubky, The user's public key identifier
   * @param params.lastReadUrl, URL of the user's v1 last read file on the homeserver
   * @returns Promise resolving to the last read timestamp
   */
  private static async fetchOrPutLastRead({ pubky, lastReadUrl }: TBootstrapParams): Promise<number> {
    const stored = await this.fetchLastReadAt(lastReadUrl);
    if (stored !== null) return stored;

    const legacy = await this.fetchLastReadAt(LastReadNormalizer.buildLegacyUrl(pubky));
    if (legacy !== null) {
      Logger.info('Last read file found at its 0.x path only, copying it...', { pubky });
      this.publishMissingLastRead(lastReadUrl, legacy);
      return legacy;
    }

    Logger.info('Last read file not found, creating new one...', { pubky });
    const { lastRead } = LastReadNormalizer.to(pubky);
    this.publishMissingLastRead(lastReadUrl, lastRead.timestamp);
    return lastRead.timestamp;
  }

  /** Writes the cursor a read just found missing through the forward-only writer, in the background. */
  private static publishMissingLastRead(url: string, timestamp: number): void {
    void NotificationApplication.markAllAsRead({ url, lastRead: { timestamp } }).catch((error: unknown) =>
      Logger.warn('Failed to create the missing last read file', { url, error }),
    );
  }

  /** The cursor stored at `url`, or null when the file is absent. Any other failure rejects. */
  private static async fetchLastReadAt(url: string): Promise<number | null> {
    // A 404 is the usual answer until the first write (a new or just-migrated account), so it is
    // read as absent without reporting an error; network errors, timeouts, server errors, etc.
    // bubble up (already reported by the homeserver service)
    const stored = await HomeserverService.getBytesIfExists(url);
    if (!stored) return null;
    const lastRead = parseJsonBytesOrUndefined<{ timestamp?: unknown } | null>(stored.bytes);
    if (typeof lastRead?.timestamp === 'number') return lastRead.timestamp;
    Logger.warn('Last read file holds no timestamp', { url });
    return null;
  }
}
