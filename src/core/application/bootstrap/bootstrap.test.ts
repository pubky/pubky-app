import { buildUri } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { BookmarkApplication } from '@/application/bookmark/bookmark';
import type { TBootstrapParams } from '@/application/bootstrap/bootstrap.types';
import { DraftApplication } from '@/application/draft/draft';
import { FeedApplication } from '@/application/feed/feed';
import { FileApplication } from '@/application/file/file';
import { MuteApplication } from '@/application/mute/mute';
import { NotificationApplication } from '@/application/notification/notification';
import { PostStreamApplication } from '@/application/stream/posts/post';
import { TtlCoordinator } from '@/coordinators/ttl/ttl';
import { AuthErrorCode, ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpStatusCodeToError } from '@/libs/error/error.http';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { HttpMethod, HttpStatusCode } from '@/libs/http/http.types';
import { Logger } from '@/libs/logger/logger';
import { getTtlRetryDelayMs, resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { buildHotTagsId } from '@/models/hot/hot.helper';
import type { Pubky } from '@/models/models.types';
import { type FlatNotification, NotificationType } from '@/models/notification/notification.types';
import { PostStreamTypes } from '@/models/stream/post/postStream.types';
import { TagStreamTypes } from '@/models/stream/tag/tagStream.types';
import { UserStreamTypes } from '@/models/stream/user/userStream.types';
import { LastReadNormalizer } from '@/pipes/lastRead/lastRead.normalizer';
import { NotificationNormalizer } from '@/pipes/notification/notification.normalizer';
import { HomeserverService } from '@/services/homeserver/homeserver';
import type { THomeserverBytesResult } from '@/services/homeserver/homeserver.types';
import {
  HOMESERVER_PUBLISH_CONFLICT_MESSAGE,
  installHomeserverWriteRetryDependenciesForTests,
} from '@/services/homeserver/write-retry';
import { LocalHotService } from '@/services/local/hot/hot';
import { LocalNotificationService } from '@/services/local/notification/notification';
import { LocalStreamPostsService } from '@/services/local/stream/posts/posts';
import { LocalStreamTagsService } from '@/services/local/stream/tags/tags';
import { LocalStreamUsersService } from '@/services/local/stream/users/users';
import { LocalUserService } from '@/services/local/user/user';
import { NexusBootstrapService } from '@/services/nexus/bootstrap/bootstrap';
import type { NexusBootstrapResponse } from '@/services/nexus/bootstrap/bootstrap.types';
import { NexusFileService } from '@/services/nexus/file/file';
import { type NexusNotification, UserStreamTimeframe } from '@/services/nexus/nexus.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { asOpaque } from '@/test-utils/type-assertions';
import { BootstrapApplication, type BootstrapIndexAnswer } from './bootstrap';

const TEST_PUBKY = '5a1diz4pghi47ywdfyfzpit5f3bdomzt4pugpbmq4rngdd4iub4y';
const MOCK_LAST_READ_URL = `pubky://${TEST_PUBKY}/priv/app.pubky/v1/last_read.json`;
const LEGACY_LAST_READ_URL = LastReadNormalizer.buildLegacyUrl(TEST_PUBKY);
const MOCK_LAST_READ = 1234567890;
const MOCK_ALLOWED_TYPES = [NotificationType.Follow, NotificationType.Reply];

const emptyBootstrap = (): NexusBootstrapResponse => ({
  users: [],
  posts: [],
  ids: { stream: [], influencers: [], recommended: [], hot_tags: [] },
  indexed: true,
  notifications: [],
});

const createMockBootstrapData = (): NexusBootstrapResponse => ({
  users: [
    {
      details: {
        id: 'user-1',
        name: 'Test User',
        bio: 'Test bio',
        image: null,
        links: null,
        status: null,
        indexed_at: Date.now(),
      },
      counts: {
        followers: 10,
        following: 5,
        posts: 20,
        tagged: 0,
        tags: 0,
        unique_tags: 0,
        replies: 0,
        friends: 0,
        collections: 0,
        bookmarks: 0,
      },
      relationship: { following: false, followed_by: false },
      tags: [],
    },
  ],
  posts: [
    {
      details: {
        id: 'post-1',
        content: 'Test post content',
        kind: 'short',
        attachments: [],
        uri: 'pubky://user-1/pub/pubky.app/posts/post-1',
        indexed_at: Date.now(),
        author: 'user-1',
      },
      counts: { replies: 0, reposts: 0, tags: 0, unique_tags: 0 },
      relationships: { reposted: null, replied: null, mentioned: [] },
      bookmark: null,
      tags: [],
    },
  ],
  ids: {
    stream: ['post-1'],
    influencers: ['user-1'],
    recommended: ['user-2'],
    hot_tags: [{ label: 'technology', taggers_id: ['user-1'], tagged_count: 1, taggers_count: 1 }],
  },
  indexed: true,
  notifications: [],
});

const createMockNotification = (): NexusNotification => ({
  timestamp: Date.now(),
  body: { type: 'like', user_id: 'user-2', post_id: 'post-1' },
});

const createFlatNotification = (timestamp: number): FlatNotification =>
  ({
    type: NotificationType.Follow,
    timestamp,
    followed_by: `user-${timestamp}`,
  }) as FlatNotification;

const getBootstrapParams = (pubky: string): TBootstrapParams & { allowedTypes: Promise<NotificationType[]> } => ({
  pubky,
  lastReadUrl: MOCK_LAST_READ_URL,
  allowedTypes: Promise.resolve(MOCK_ALLOWED_TYPES),
});

/** Signs in and waits for the index's answer to be persisted too. */
const bootstrapAnswered = async (
  params: Parameters<typeof BootstrapApplication.initialize>[0] = getBootstrapParams(TEST_PUBKY),
  onProgress?: Parameters<typeof BootstrapApplication.initialize>[1],
) => {
  let answered!: (answer: BootstrapIndexAnswer) => void;
  const landed = new Promise<BootstrapIndexAnswer>((resolve) => {
    answered = resolve;
  });
  const notification = await BootstrapApplication.initialize({ ...params, onIndexAnswer: answered }, onProgress);
  return { notification, answer: await landed };
};

/** Persists the index's answer alone, the homeserver's last read given. */
const persistAnswer = () =>
  BootstrapApplication.persistIndexAnswer({
    ...getBootstrapParams(TEST_PUBKY),
    lastRead: Promise.resolve(MOCK_LAST_READ),
  });

/** `doc` stored as a JSON file, as the homeserver read returns it. */
const storedJson = (doc: unknown): THomeserverBytesResult => ({
  bytes: new TextEncoder().encode(JSON.stringify(doc)),
  modifiedAt: null,
});

/** A homeserver holding only the 0.x lastRead `legacy` (when given): every other read is absent (404). */
const legacyOnly = (legacy?: number) => async (url: string) =>
  url === LEGACY_LAST_READ_URL && legacy !== undefined ? storedJson({ timestamp: legacy }) : null;

/**
 * The v1 lastRead as the forward-only writer's re-read (a GET request) finds it: `published(n)` answers the
 * n-th re-read (0-based), null while the file is absent. A PUT passes the write fence first, as
 * `HomeserverService.request` does on its first attempt, then `put(n)` answers the n-th PUT (stored by default).
 */
const lastReadServer = ({
  published,
  put = async () => undefined,
}: {
  published: (reread: number) => number | null | Promise<number | null>;
  put?: (attempt: number) => Promise<undefined>;
}) => {
  const puts: unknown[] = [];
  let rereads = 0;
  const spy = vi.spyOn(HomeserverService, 'request').mockImplementation(async ({ method, bodyJson, fence }) => {
    if (method === HttpMethod.GET) {
      const timestamp = await published(rereads++);
      return timestamp === null ? null : { timestamp };
    }
    fence?.assertCurrent();
    puts.push(bodyJson);
    return await put(puts.length - 1);
  });
  return { spy, puts, rereads: () => rereads };
};

/** The read and request calls in order: `['read', url]` for a read, `[method, url]` for a request. */
const homeserverCalls = (
  readSpy: MockInstance<typeof HomeserverService.getBytesIfExists>,
  requestSpy: MockInstance<typeof HomeserverService.request>,
) =>
  [
    ...readSpy.mock.calls.map(([url], i) => ({ at: readSpy.mock.invocationCallOrder[i], call: ['read', url] })),
    ...requestSpy.mock.calls.map(([params], i) => ({
      at: requestSpy.mock.invocationCallOrder[i],
      call: [params.method, params.url],
    })),
  ]
    .sort((a, b) => a.at - b.at)
    .map(({ call }) => call);

type MockConfig = {
  bootstrapData?: NexusBootstrapResponse | null;
  bootstrapError?: Error;
  homeserverError?: Error;
  unreadCount?: number;
  persistUsersError?: Error;
  persistPostsError?: Error;
  keepNewerPostsError?: Error;
  upsertInfluencersError?: Error;
  upsertTagsError?: Error;
  persistFilesError?: Error;
  bulkSaveError?: Error;
  countFilteredError?: Error;
  mutedUsers?: Pubky[];
  fetchMutedUsersError?: Error;
  fetchFeedsError?: Error;
  fetchBookmarksError?: Error;
  fetchDraftsError?: Error;
};

type ServiceMocks = {
  nexusFetch: unknown;
  homeserverRead: unknown;
  homeserverRequest: unknown;
  fetchMutedUsers: unknown;
  fetchFeeds: unknown;
  fetchBookmarks: unknown;
  fetchDrafts: unknown;
  persistUsers: unknown;
  persistPosts: unknown;
  fetchFilesForPosts: unknown;
  keepNewerPosts: unknown;
  upsertInfluencersStream: unknown;
  upsertHotTags: unknown;
  upsertTagsStream: unknown;
  bulkSave: unknown;
  countFilteredUnreadSince: unknown;
};

const setupMocks = (config: MockConfig = {}): ServiceMocks => {
  const {
    bootstrapData = emptyBootstrap(),
    bootstrapError,
    homeserverError,
    unreadCount = 0,
    persistUsersError,
    persistPostsError,
    keepNewerPostsError,
    upsertInfluencersError,
    upsertTagsError,
    persistFilesError,
    bulkSaveError,
    countFilteredError,
    mutedUsers = [],
    fetchMutedUsersError,
    fetchFeedsError,
    fetchBookmarksError,
    fetchDraftsError,
  } = config;

  vi.clearAllMocks();

  return {
    nexusFetch: vi
      .spyOn(NexusBootstrapService, 'fetch')
      .mockImplementation(
        bootstrapError
          ? () => Promise.reject(bootstrapError)
          : () => Promise.resolve(bootstrapData as NexusBootstrapResponse),
      ),
    homeserverRead: vi
      .spyOn(HomeserverService, 'getBytesIfExists')
      .mockImplementation(
        homeserverError
          ? () => Promise.reject(homeserverError)
          : () => Promise.resolve(storedJson({ timestamp: MOCK_LAST_READ })),
      ),
    homeserverRequest: vi.spyOn(HomeserverService, 'request').mockResolvedValue(undefined),
    fetchMutedUsers: vi
      .spyOn(MuteApplication, 'fetchMutedUsers')
      .mockImplementation(
        fetchMutedUsersError ? () => Promise.reject(fetchMutedUsersError) : () => Promise.resolve(mutedUsers),
      ),
    fetchFeeds: vi
      .spyOn(FeedApplication, 'fetchFeeds')
      .mockImplementation(fetchFeedsError ? () => Promise.reject(fetchFeedsError) : () => Promise.resolve([])),
    fetchBookmarks: vi
      .spyOn(BookmarkApplication, 'fetchBookmarks')
      .mockImplementation(fetchBookmarksError ? () => Promise.reject(fetchBookmarksError) : () => Promise.resolve([])),
    fetchDrafts: vi
      .spyOn(DraftApplication, 'fetchDrafts')
      .mockImplementation(fetchDraftsError ? () => Promise.reject(fetchDraftsError) : () => Promise.resolve()),
    persistUsers: vi
      .spyOn(LocalStreamUsersService, 'persistUsers')
      .mockImplementation(persistUsersError ? () => Promise.reject(persistUsersError) : () => Promise.resolve([])),
    persistPosts: vi
      .spyOn(LocalStreamPostsService, 'persistPosts')
      .mockImplementation(persistPostsError ? () => Promise.reject(persistPostsError) : () => Promise.resolve()),
    fetchFilesForPosts: vi
      .spyOn(FileApplication, 'fetchFilesForPosts')
      .mockImplementation(
        persistFilesError ? () => Promise.reject(persistFilesError) : () => Promise.resolve(undefined),
      ),
    keepNewerPosts: vi
      .spyOn(PostStreamApplication, 'keepNewerPosts')
      .mockImplementation(
        keepNewerPostsError ? () => Promise.reject(keepNewerPostsError) : () => Promise.resolve(undefined),
      ),
    upsertInfluencersStream: vi
      .spyOn(LocalStreamUsersService, 'upsert')
      .mockImplementation(
        upsertInfluencersError ? () => Promise.reject(upsertInfluencersError) : () => Promise.resolve(undefined),
      ),
    upsertHotTags: vi.spyOn(LocalHotService, 'upsert').mockResolvedValue(undefined),
    upsertTagsStream: vi
      .spyOn(LocalStreamTagsService, 'upsert')
      .mockImplementation(upsertTagsError ? () => Promise.reject(upsertTagsError) : () => Promise.resolve(undefined)),
    bulkSave: vi
      .spyOn(LocalNotificationService, 'bulkSave')
      .mockImplementation(bulkSaveError ? () => Promise.reject(bulkSaveError) : () => Promise.resolve(undefined)),
    countFilteredUnreadSince: vi
      .spyOn(LocalNotificationService, 'countFilteredUnreadSince')
      .mockImplementation(
        countFilteredError ? () => Promise.reject(countFilteredError) : () => Promise.resolve(unreadCount),
      ),
  };
};

const assertCommonCalls = (mocks: ServiceMocks, bootstrapData: NexusBootstrapResponse) => {
  expect(mocks.nexusFetch).toHaveBeenCalledWith(TEST_PUBKY);
  expect(mocks.homeserverRead).toHaveBeenCalledWith(MOCK_LAST_READ_URL);
  expect(mocks.fetchMutedUsers).toHaveBeenCalledWith(TEST_PUBKY, { isCurrent: undefined });
  expect(mocks.fetchFeeds).toHaveBeenCalledWith(TEST_PUBKY, { isCurrent: undefined });
  expect(mocks.fetchBookmarks).toHaveBeenCalledWith(TEST_PUBKY, { isCurrent: undefined });
  expect(mocks.fetchDrafts).toHaveBeenCalledWith(TEST_PUBKY, { isCurrent: undefined });
  expect(mocks.persistUsers).toHaveBeenCalledWith(
    bootstrapData.users,
    expect.objectContaining({ revisions: expect.any(Map), viewerId: TEST_PUBKY }),
  );
  expect(mocks.persistPosts).toHaveBeenCalledWith({
    posts: bootstrapData.posts,
    tagGuard: expect.objectContaining({ revisions: expect.any(Map) }),
  });
  // The page reaches the Home stream as any later read of its top does.
  expect(mocks.keepNewerPosts).toHaveBeenCalledWith({
    streamId: PostStreamTypes.TIMELINE_ALL_ALL,
    postIds: bootstrapData.ids.stream,
  });
  expect(mocks.upsertInfluencersStream).toHaveBeenCalledWith({
    streamId: UserStreamTypes.TODAY_INFLUENCERS_ALL,
    stream: bootstrapData.ids.influencers,
  });
  expect(mocks.upsertInfluencersStream).toHaveBeenCalledWith({
    streamId: UserStreamTypes.RECOMMENDED,
    stream: bootstrapData.ids.recommended,
  });
  expect(mocks.upsertHotTags).toHaveBeenCalledWith(
    buildHotTagsId(UserStreamTimeframe.TODAY, 'all'),
    bootstrapData.ids.hot_tags,
  );
  expect(mocks.upsertTagsStream).toHaveBeenCalledWith(TagStreamTypes.TODAY_ALL, bootstrapData.ids.hot_tags);
  expect(mocks.fetchFilesForPosts).toHaveBeenCalledExactlyOnceWith(bootstrapData.posts);
  const flatNotifications = bootstrapData.notifications.map((n) => createFlatNotification(n.timestamp));
  expect(mocks.bulkSave).toHaveBeenCalledWith({ flatNotifications });
  expect(mocks.countFilteredUnreadSince).toHaveBeenCalledWith(MOCK_LAST_READ, MOCK_ALLOWED_TYPES);
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('BootstrapApplication', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(NotificationNormalizer, 'toFlatNotification').mockImplementation((n) =>
      createFlatNotification(n.timestamp),
    );
  });

  describe('read', () => {
    it('should successfully fetch and persist bootstrap data with notifications', async () => {
      const bootstrapData = createMockBootstrapData();
      const notification = createMockNotification();
      bootstrapData.notifications = [notification];
      const mocks = setupMocks({ bootstrapData, unreadCount: 1 });

      const onProgress = vi.fn();

      const { answer } = await bootstrapAnswered(getBootstrapParams(TEST_PUBKY), onProgress);

      assertCommonCalls(mocks, bootstrapData);
      expect(answer).toEqual({ unread: 1, lastRead: MOCK_LAST_READ, nextPollCursor: notification.timestamp + 1 });
      expect(onProgress).toHaveBeenCalledExactlyOnceWith('bootstrapFetched');
    });

    it('signs in on the homeserver reads while the index has not answered, and persists its answer when it lands', async () => {
      const bootstrapData = createMockBootstrapData();
      const notification = createMockNotification();
      bootstrapData.notifications = [notification];
      const mocks = setupMocks({ unreadCount: 2 });
      let respond!: (data: NexusBootstrapResponse) => void;
      vi.mocked(NexusBootstrapService.fetch).mockImplementation(
        () =>
          new Promise((resolve) => {
            respond = resolve;
          }),
      );
      const onIndexAnswer = vi.fn();
      const onProgress = vi.fn();

      const result = await BootstrapApplication.initialize(
        { ...getBootstrapParams(TEST_PUBKY), onIndexAnswer },
        onProgress,
      );

      // The stored notifications count until the answer lands
      expect(result).toEqual({ unread: 2, lastRead: MOCK_LAST_READ, lastPolledTimestamp: undefined });
      expect(onProgress).toHaveBeenCalledExactlyOnceWith('bootstrapFetched');
      expect(mocks.persistPosts).not.toHaveBeenCalled();
      expect(mocks.keepNewerPosts).not.toHaveBeenCalled();
      expect(onIndexAnswer).not.toHaveBeenCalled();

      respond(bootstrapData);

      await vi.waitFor(() =>
        expect(onIndexAnswer).toHaveBeenCalledExactlyOnceWith({
          unread: 2,
          lastRead: MOCK_LAST_READ,
          nextPollCursor: notification.timestamp + 1,
        }),
      );
      assertCommonCalls(mocks, bootstrapData);
    });

    it('signs in when the index answer fails, which it only logs', async () => {
      const failure = new Error('Network error');
      const mocks = setupMocks({ bootstrapError: failure });
      const onIndexAnswer = vi.fn();
      const loggerWarnSpy = vi.spyOn(Logger, 'warn').mockImplementation(() => {});

      const result = await BootstrapApplication.initialize({ ...getBootstrapParams(TEST_PUBKY), onIndexAnswer });

      expect(result.lastRead).toBe(MOCK_LAST_READ);
      await vi.waitFor(() =>
        expect(loggerWarnSpy).toHaveBeenCalledWith('The bootstrap answer of the index could not be persisted', {
          pubky: TEST_PUBKY,
          error: failure,
        }),
      );
      expect(onIndexAnswer).not.toHaveBeenCalled();
      expect(mocks.persistUsers).not.toHaveBeenCalled();
    });

    it('should work without progress callback', async () => {
      const bootstrapData = createMockBootstrapData();
      const notification = createMockNotification();
      bootstrapData.notifications = [notification];
      const mocks = setupMocks({ bootstrapData, unreadCount: 1 });

      const { answer } = await bootstrapAnswered();

      assertCommonCalls(mocks, bootstrapData);
      expect(answer).toEqual({ unread: 1, lastRead: MOCK_LAST_READ, nextPollCursor: notification.timestamp + 1 });
    });

    it('should throw error when NexusBootstrapService fails', async () => {
      const mocks = setupMocks({ bootstrapError: new Error('Network error') });

      await expect(persistAnswer()).rejects.toThrow('Network error');

      expect(mocks.nexusFetch).toHaveBeenCalledWith(TEST_PUBKY);
      expect(mocks.persistUsers).not.toHaveBeenCalled();
    });

    it('should throw error when LocalPersistenceService fails', async () => {
      const bootstrapData = emptyBootstrap();
      const mocks = setupMocks({ bootstrapData, persistUsersError: new Error('Database error') });

      await expect(persistAnswer()).rejects.toThrow('Database error');

      expect(mocks.persistUsers).toHaveBeenCalledWith(
        bootstrapData.users,
        expect.objectContaining({ revisions: expect.any(Map), viewerId: TEST_PUBKY }),
      );
    });

    it('should handle empty bootstrap data', async () => {
      const bootstrapData = emptyBootstrap();
      const mocks = setupMocks({ bootstrapData });

      const { notification, answer } = await bootstrapAnswered();

      assertCommonCalls(mocks, bootstrapData);
      expect(notification).toEqual({ unread: 0, lastRead: MOCK_LAST_READ, lastPolledTimestamp: undefined });
      expect(answer).toEqual({ unread: 0, lastRead: MOCK_LAST_READ, nextPollCursor: undefined });
    });

    it('reads the v1 lastRead without touching the 0.x file', async () => {
      const mocks = setupMocks({ bootstrapData: emptyBootstrap() });

      const result = await BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY));

      expect(mocks.homeserverRead).toHaveBeenCalledExactlyOnceWith(MOCK_LAST_READ_URL);
      expect(mocks.homeserverRequest).not.toHaveBeenCalled();
      expect(result.lastRead).toBe(MOCK_LAST_READ);
    });

    describe('when creating the missing lastRead hits the publish conflict', () => {
      const MOCK_NORMALIZED_TIMESTAMP = 9876543210;
      const LEGACY_TIMESTAMP = 1234;
      const publishConflict = () =>
        httpStatusCodeToError(
          409,
          `Request failed: Server responded with an error: 409 Conflict - ${HOMESERVER_PUBLISH_CONFLICT_MESSAGE}`,
          ErrorService.Homeserver,
          'request',
          MOCK_LAST_READ_URL,
        );

      /** The copy's first PUT is refused; the retry's re-read then finds `publishedAfterConflict`. */
      const run = async (publishedAfterConflict: number | null, legacy?: number) => {
        setupMocks({ bootstrapData: emptyBootstrap() });
        vi.spyOn(HomeserverService, 'getBytesIfExists').mockImplementation(legacyOnly(legacy));
        const server = lastReadServer({
          published: (reread) => (reread === 0 ? null : publishedAfterConflict),
          put: async (attempt) => {
            if (attempt === 0) throw publishConflict();
            return undefined;
          },
        });
        vi.spyOn(LastReadNormalizer, 'to').mockReturnValue({
          url: MOCK_LAST_READ_URL,
          lastRead: { timestamp: MOCK_NORMALIZED_TIMESTAMP },
        });
        vi.spyOn(Logger, 'info').mockImplementation(() => {});

        const result = await BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY));
        await vi.waitFor(() => expect(server.rereads()).toBe(2));
        await new Promise((resolve) => setTimeout(resolve, 0));
        return {
          result,
          puts: server.spy.mock.calls.filter(([params]) => params.method === HttpMethod.PUT),
        };
      };

      beforeEach(() => {
        installHomeserverWriteRetryDependenciesForTests({ sleep: async () => {}, random: () => 0 });
      });

      afterEach(() => {
        installHomeserverWriteRetryDependenciesForTests(null);
      });

      it('keeps a newer lastRead another client wrote meanwhile instead of overwriting it', async () => {
        const { puts } = await run(MOCK_NORMALIZED_TIMESTAMP + 1);

        expect(puts).toHaveLength(1);
        expect(puts[0][0]).toMatchObject({ url: MOCK_LAST_READ_URL, fence: expect.anything() });
      });

      it('writes again when the lastRead is still missing', async () => {
        const { puts } = await run(null);

        expect(puts).toHaveLength(2);
        expect(puts[1][0]).toEqual(puts[0][0]);
      });

      it('keeps a v1 lastRead another client wrote before the retried copy of the 0.x one', async () => {
        const { result, puts } = await run(5000, LEGACY_TIMESTAMP);

        expect(result.lastRead).toBe(LEGACY_TIMESTAMP);
        expect(puts).toHaveLength(1);
        expect(puts[0][0]).toMatchObject({ url: MOCK_LAST_READ_URL, bodyJson: { timestamp: LEGACY_TIMESTAMP } });
      });
    });

    describe('when the copy of the 0.x lastRead re-reads the v1 file before it writes', () => {
      const LEGACY_TIMESTAMP = 1234;

      const run = async (publishedAtCopy: number | null) => {
        setupMocks({ bootstrapData: emptyBootstrap() });
        vi.spyOn(HomeserverService, 'getBytesIfExists').mockImplementation(legacyOnly(LEGACY_TIMESTAMP));
        const server = lastReadServer({ published: () => publishedAtCopy });
        const copy = vi.spyOn(NotificationApplication, 'markAllAsRead');
        vi.spyOn(Logger, 'info').mockImplementation(() => {});

        const result = await BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY));
        // The background copy resolves with the timestamp now published
        const published = await copy.mock.results[0].value;
        return { result, puts: server.puts, published };
      };

      it('keeps a newer v1 lastRead written between the 0.x read and the copy', async () => {
        // Another device marked everything read after this bootstrap found the v1 file missing
        const { result, puts, published } = await run(5000);

        expect(puts).toEqual([]);
        expect(published).toBe(5000);
        expect(result.lastRead).toBe(LEGACY_TIMESTAMP);
      });

      it('writes the 0.x cursor when the re-read finds v1 still absent', async () => {
        const { puts } = await run(null);

        expect(puts).toEqual([{ timestamp: LEGACY_TIMESTAMP }]);
      });

      it('writes the 0.x cursor over an older v1 lastRead the re-read finds', async () => {
        const { puts } = await run(1000);

        expect(puts).toEqual([{ timestamp: LEGACY_TIMESTAMP }]);
      });

      it('writes nothing when the re-read finds the same v1 lastRead', async () => {
        const { puts, published } = await run(LEGACY_TIMESTAMP);

        expect(puts).toEqual([]);
        expect(published).toBe(LEGACY_TIMESTAMP);
      });

      it('sends nothing once the session ends before the copy writes: the first pass is guarded', async () => {
        setupMocks({ bootstrapData: emptyBootstrap() });
        vi.spyOn(HomeserverService, 'getBytesIfExists').mockImplementation(legacyOnly(LEGACY_TIMESTAMP));
        let releaseReread!: () => void;
        const reread = new Promise<void>((resolve) => {
          releaseReread = resolve;
        });
        const server = lastReadServer({
          published: async () => {
            await reread;
            return null;
          },
        });
        vi.spyOn(Logger, 'info').mockImplementation(() => {});
        vi.spyOn(Logger, 'error').mockImplementation(() => {});
        const loggerWarnSpy = vi.spyOn(Logger, 'warn').mockImplementation(() => {});

        try {
          const result = await BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY));
          await vi.waitFor(() => expect(server.rereads()).toBe(1));
          // Logout begins while the copy is still reading the v1 file
          useAuthStore.setState({ isLoggingOut: true });
          releaseReread();

          await vi.waitFor(() =>
            expect(loggerWarnSpy).toHaveBeenCalledWith('Failed to create the missing last read file', {
              url: MOCK_LAST_READ_URL,
              error: expect.objectContaining({ code: AuthErrorCode.SESSION_EXPIRED }),
            }),
          );
          expect(server.puts).toEqual([]);
          expect(result.lastRead).toBe(LEGACY_TIMESTAMP);
        } finally {
          useAuthStore.setState({ isLoggingOut: false });
        }
      });
    });

    describe('when creating the missing lastRead fails', () => {
      const MOCK_NORMALIZED_TIMESTAMP = 9876543210;
      const LEGACY_TIMESTAMP = 1234;

      it.each([
        ['a fresh cursor', undefined, MOCK_NORMALIZED_TIMESTAMP],
        ['the copy of the 0.x cursor', LEGACY_TIMESTAMP, LEGACY_TIMESTAMP],
      ])('warns and finishes the bootstrap with %s', async (_name, legacy, expectedLastRead) => {
        setupMocks({ bootstrapData: emptyBootstrap() });
        vi.spyOn(HomeserverService, 'getBytesIfExists').mockImplementation(legacyOnly(legacy));
        const failure = new Error('put-refused');
        const server = lastReadServer({
          published: () => null,
          put: async () => {
            throw failure;
          },
        });
        vi.spyOn(LastReadNormalizer, 'to').mockReturnValue({
          url: MOCK_LAST_READ_URL,
          lastRead: { timestamp: MOCK_NORMALIZED_TIMESTAMP },
        });
        vi.spyOn(Logger, 'info').mockImplementation(() => {});
        const loggerWarnSpy = vi.spyOn(Logger, 'warn').mockImplementation(() => {});

        const result = await BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY));

        expect(result.lastRead).toBe(expectedLastRead);
        await vi.waitFor(() =>
          expect(loggerWarnSpy).toHaveBeenCalledWith('Failed to create the missing last read file', {
            url: MOCK_LAST_READ_URL,
            error: failure,
          }),
        );
        expect(server.puts).toHaveLength(1);
      });
    });

    it('copies the 0.x lastRead to the v1 file when only the 0.x one exists', async () => {
      const LEGACY_TIMESTAMP = 1234;
      const mocks = setupMocks({ bootstrapData: emptyBootstrap() });
      const homeserverReadSpy = vi
        .spyOn(HomeserverService, 'getBytesIfExists')
        .mockImplementation(legacyOnly(LEGACY_TIMESTAMP));
      const homeserverRequestSpy = vi.spyOn(HomeserverService, 'request').mockResolvedValue(undefined);
      mocks.homeserverRead = homeserverReadSpy;
      mocks.homeserverRequest = homeserverRequestSpy;
      const lastReadNormalizerSpy = vi.spyOn(LastReadNormalizer, 'to');
      const loggerInfoSpy = vi.spyOn(Logger, 'info').mockImplementation(() => {});

      const result = await BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY));

      expect(loggerInfoSpy).toHaveBeenCalledWith('Last read file found at its 0.x path only, copying it...', {
        pubky: TEST_PUBKY,
      });
      expect(lastReadNormalizerSpy).not.toHaveBeenCalled();
      // The copy re-reads the v1 file right before it writes (the forward-only last_read writer), in the background
      await vi.waitFor(() => expect(homeserverRequestSpy).toHaveBeenCalledTimes(2));
      expect(homeserverCalls(homeserverReadSpy, homeserverRequestSpy)).toEqual([
        ['read', MOCK_LAST_READ_URL],
        ['read', LEGACY_LAST_READ_URL],
        [HttpMethod.GET, MOCK_LAST_READ_URL],
        [HttpMethod.PUT, MOCK_LAST_READ_URL],
      ]);
      expect(homeserverRequestSpy).toHaveBeenLastCalledWith({
        method: HttpMethod.PUT,
        url: MOCK_LAST_READ_URL,
        bodyJson: { timestamp: LEGACY_TIMESTAMP },
        fence: expect.anything(),
      });
      expect(mocks.countFilteredUnreadSince).toHaveBeenCalledWith(LEGACY_TIMESTAMP, MOCK_ALLOWED_TYPES);
      expect(result.lastRead).toBe(LEGACY_TIMESTAMP);
    });

    it('should handle 404 homeserver error gracefully and create new lastRead', async () => {
      const bootstrapData = emptyBootstrap();
      const MOCK_NORMALIZED_TIMESTAMP = 9876543210;

      const mocks = setupMocks({ bootstrapData });
      const homeserverReadSpy = vi.spyOn(HomeserverService, 'getBytesIfExists').mockResolvedValue(null);
      const homeserverRequestSpy = vi.spyOn(HomeserverService, 'request').mockResolvedValue(undefined);
      mocks.homeserverRead = homeserverReadSpy;
      mocks.homeserverRequest = homeserverRequestSpy;

      const lastReadNormalizerSpy = vi
        .spyOn(LastReadNormalizer, 'to')
        .mockReturnValue({ url: MOCK_LAST_READ_URL, lastRead: { timestamp: MOCK_NORMALIZED_TIMESTAMP } });
      const loggerInfoSpy = vi.spyOn(Logger, 'info').mockImplementation(() => {});

      const { notification: result } = await bootstrapAnswered();

      expect(loggerInfoSpy).toHaveBeenCalledWith('Last read file not found, creating new one...', {
        pubky: TEST_PUBKY,
      });
      expect(lastReadNormalizerSpy).toHaveBeenCalledWith(TEST_PUBKY);
      expect(homeserverReadSpy).toHaveBeenCalledWith(MOCK_LAST_READ_URL);
      expect(homeserverReadSpy).toHaveBeenCalledWith(LEGACY_LAST_READ_URL);
      expect(homeserverRequestSpy).toHaveBeenCalledWith({
        method: HttpMethod.PUT,
        url: MOCK_LAST_READ_URL,
        bodyJson: { timestamp: MOCK_NORMALIZED_TIMESTAMP },
        fence: expect.anything(),
      });

      expect(mocks.persistUsers).toHaveBeenCalledWith(
        bootstrapData.users,
        expect.objectContaining({ revisions: expect.any(Map), viewerId: TEST_PUBKY }),
      );
      expect(mocks.persistPosts).toHaveBeenCalledWith({
        posts: bootstrapData.posts,
        tagGuard: expect.objectContaining({ revisions: expect.any(Map) }),
      });
      expect(result).toEqual({
        unread: 0,
        lastRead: MOCK_NORMALIZED_TIMESTAMP,
        lastPolledTimestamp: undefined,
      });
    });

    it('reads a missing lastRead (404) as absent without creating an error', async () => {
      const MOCK_NORMALIZED_TIMESTAMP = 9876543210;
      const mocks = setupMocks({ bootstrapData: emptyBootstrap() });
      const homeserverReadSpy = vi.spyOn(HomeserverService, 'getBytesIfExists').mockResolvedValue(null);
      mocks.homeserverRead = homeserverReadSpy;
      vi.spyOn(LastReadNormalizer, 'to').mockReturnValue({
        url: MOCK_LAST_READ_URL,
        lastRead: { timestamp: MOCK_NORMALIZED_TIMESTAMP },
      });
      vi.spyOn(Logger, 'info').mockImplementation(() => {});
      // Every Err.* factory logs through Logger.error before it reports
      const loggerErrorSpy = vi.spyOn(Logger, 'error').mockImplementation(() => {});

      const result = await BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY));

      expect(loggerErrorSpy).not.toHaveBeenCalled();
      expect(homeserverReadSpy.mock.calls.map(([url]) => url)).toEqual([MOCK_LAST_READ_URL, LEGACY_LAST_READ_URL]);
      expect(result.lastRead).toBe(MOCK_NORMALIZED_TIMESTAMP);
      expect(mocks.countFilteredUnreadSince).toHaveBeenCalledWith(MOCK_NORMALIZED_TIMESTAMP, MOCK_ALLOWED_TYPES);
    });

    it('warns and falls back when the v1 lastRead holds no timestamp', async () => {
      setupMocks({ bootstrapData: emptyBootstrap() }).homeserverRead = vi
        .spyOn(HomeserverService, 'getBytesIfExists')
        .mockImplementation(async (url) =>
          url === MOCK_LAST_READ_URL ? { bytes: new TextEncoder().encode('{"timest'), modifiedAt: null } : null,
        );
      vi.spyOn(Logger, 'info').mockImplementation(() => {});
      const loggerWarnSpy = vi.spyOn(Logger, 'warn').mockImplementation(() => {});
      const loggerErrorSpy = vi.spyOn(Logger, 'error').mockImplementation(() => {});

      await BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY));

      expect(loggerWarnSpy).toHaveBeenCalledWith('Last read file holds no timestamp', { url: MOCK_LAST_READ_URL });
      expect(loggerErrorSpy).not.toHaveBeenCalled();
    });

    it('rejects with a 500 on the 0.x lastRead read instead of reading it as absent', async () => {
      const mocks = setupMocks({ bootstrapData: emptyBootstrap() });
      const serverError = httpStatusCodeToError(
        500,
        'Internal server error',
        ErrorService.Homeserver,
        'getBytesIfExists',
        LEGACY_LAST_READ_URL,
      );
      const homeserverReadSpy = vi.spyOn(HomeserverService, 'getBytesIfExists').mockImplementation(async (url) => {
        if (url === LEGACY_LAST_READ_URL) throw serverError;
        return null;
      });
      const homeserverRequestSpy = vi.spyOn(HomeserverService, 'request').mockResolvedValue(undefined);
      mocks.homeserverRead = homeserverReadSpy;
      mocks.homeserverRequest = homeserverRequestSpy;
      vi.spyOn(Logger, 'error').mockImplementation(() => {});

      await expect(BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY))).rejects.toBe(serverError);

      expect(homeserverReadSpy.mock.calls.map(([url]) => url)).toEqual([MOCK_LAST_READ_URL, LEGACY_LAST_READ_URL]);
      // The cursor is unknown, so no lastRead file is created over it
      expect(homeserverRequestSpy).not.toHaveBeenCalled();
      expect(mocks.persistUsers).not.toHaveBeenCalled();
    });

    it('should throw error when homeserver returns 500 error', async () => {
      const bootstrapData = emptyBootstrap();
      const mocks = setupMocks({ bootstrapData });

      const homeserverReadSpy = vi.spyOn(HomeserverService, 'getBytesIfExists').mockImplementation((url) =>
        Promise.reject(
          Err.server(ServerErrorCode.INTERNAL_ERROR, 'Internal server error', {
            service: ErrorService.Homeserver,
            operation: 'getBytesIfExists',
            context: { statusCode: HttpStatusCode.INTERNAL_SERVER_ERROR, url },
          }),
        ),
      );
      const homeserverRequestSpy = vi.spyOn(HomeserverService, 'request').mockResolvedValue(undefined);
      mocks.homeserverRead = homeserverReadSpy;
      mocks.homeserverRequest = homeserverRequestSpy;

      const loggerErrorSpy = vi.spyOn(Logger, 'error').mockImplementation(() => {});

      await expect(BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY))).rejects.toMatchObject({
        category: ErrorCategory.Server,
        code: ServerErrorCode.INTERNAL_ERROR,
        message: 'Internal server error',
      });

      // The error factory already reported the failure; bootstrap does not log it again
      expect(loggerErrorSpy).not.toHaveBeenCalledWith('Failed to fetch last read timestamp', expect.anything());
      expect(homeserverReadSpy).toHaveBeenCalledExactlyOnceWith(MOCK_LAST_READ_URL);
      expect(homeserverRequestSpy).not.toHaveBeenCalled();

      // fetchOrPutLastRead fails in the first Promise.all, so persistence is never reached
      expect(mocks.persistUsers).not.toHaveBeenCalled();
    });

    it('should throw error when homeserver returns network error', async () => {
      const bootstrapData = emptyBootstrap();
      const mocks = setupMocks({ bootstrapData });

      const homeserverReadSpy = vi
        .spyOn(HomeserverService, 'getBytesIfExists')
        .mockRejectedValue(new Error('Network timeout'));
      const homeserverRequestSpy = vi.spyOn(HomeserverService, 'request').mockResolvedValue(undefined);
      mocks.homeserverRead = homeserverReadSpy;
      mocks.homeserverRequest = homeserverRequestSpy;

      const loggerErrorSpy = vi.spyOn(Logger, 'error').mockImplementation(() => {});

      await expect(BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY))).rejects.toThrow('Network timeout');

      expect(loggerErrorSpy).not.toHaveBeenCalledWith('Failed to fetch last read timestamp', expect.anything());
      expect(homeserverReadSpy).toHaveBeenCalledExactlyOnceWith(MOCK_LAST_READ_URL);
      expect(homeserverRequestSpy).not.toHaveBeenCalled();

      // fetchOrPutLastRead fails in the first Promise.all, so persistence is never reached
      expect(mocks.persistUsers).not.toHaveBeenCalled();
    });

    it('should throw error when persistPosts fails', async () => {
      const bootstrapData = emptyBootstrap();
      const mocks = setupMocks({ bootstrapData, persistPostsError: new Error('Posts persistence error') });

      await expect(persistAnswer()).rejects.toThrow('Posts persistence error');

      expect(mocks.persistPosts).toHaveBeenCalledWith({
        posts: bootstrapData.posts,
        tagGuard: expect.objectContaining({ revisions: expect.any(Map) }),
      });
    });

    it('should throw error when the Home stream cannot take the page in', async () => {
      const bootstrapData = emptyBootstrap();
      const mocks = setupMocks({ bootstrapData, keepNewerPostsError: new Error('Stream upsert error') });

      await expect(persistAnswer()).rejects.toThrow('Stream upsert error');

      expect(mocks.keepNewerPosts).toHaveBeenCalledWith({
        streamId: PostStreamTypes.TIMELINE_ALL_ALL,
        postIds: bootstrapData.ids.stream,
      });
    });

    it('should throw error when bulkSave fails', async () => {
      const bootstrapData = emptyBootstrap();
      const mocks = setupMocks({
        bootstrapData,
        bulkSaveError: new Error('Notification persistence error'),
      });

      await expect(persistAnswer()).rejects.toThrow('Notification persistence error');

      expect(mocks.bulkSave).toHaveBeenCalledWith({ flatNotifications: [] });
    });

    it('should throw error when countFilteredUnreadSince fails', async () => {
      const bootstrapData = emptyBootstrap();
      const mocks = setupMocks({
        bootstrapData,
        countFilteredError: new Error('Count unread error'),
      });

      await expect(BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY))).rejects.toThrow(
        'Count unread error',
      );

      expect(mocks.countFilteredUnreadSince).toHaveBeenCalledWith(MOCK_LAST_READ, MOCK_ALLOWED_TYPES);
    });

    it('should throw error when upsert influencers stream fails', async () => {
      const bootstrapData = emptyBootstrap();
      const mocks = setupMocks({
        bootstrapData,
        upsertInfluencersError: new Error('Influencers stream upsert error'),
      });

      await expect(persistAnswer()).rejects.toThrow('Influencers stream upsert error');

      expect(mocks.upsertInfluencersStream).toHaveBeenCalledWith({
        streamId: UserStreamTypes.TODAY_INFLUENCERS_ALL,
        stream: bootstrapData.ids.influencers,
      });
    });

    it('should throw error when upsert tags stream fails', async () => {
      const bootstrapData = emptyBootstrap();
      const mocks = setupMocks({
        bootstrapData,
        upsertTagsError: new Error('Tags stream upsert error'),
      });

      await expect(persistAnswer()).rejects.toThrow('Tags stream upsert error');

      expect(mocks.upsertTagsStream).toHaveBeenCalledWith(TagStreamTypes.TODAY_ALL, bootstrapData.ids.hot_tags);
    });

    it('fetches the page file metadata in one call before the posts are persisted', async () => {
      const bootstrapData = createMockBootstrapData();
      bootstrapData.posts[0].details.attachments = ['pubky://user-1/pub/pubky.app/files/image-1'];
      const mocks = setupMocks({ bootstrapData, unreadCount: 0 });

      await bootstrapAnswered();

      const fetchFiles = vi.mocked(FileApplication.fetchFilesForPosts);
      expect(fetchFiles).toHaveBeenCalledExactlyOnceWith(bootstrapData.posts);
      expect(fetchFiles.mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(LocalStreamPostsService.persistPosts).mock.invocationCallOrder[0],
      );
      expect(mocks.persistPosts).toHaveBeenCalledWith(expect.objectContaining({ posts: bootstrapData.posts }));
    });

    it('persists the page when the file metadata fetch fails: the cards fetch their own rows', async () => {
      const bootstrapData = createMockBootstrapData();
      bootstrapData.posts[0].details.attachments = ['pubky://user-1/pub/pubky.app/files/image-1'];
      const mocks = setupMocks({ bootstrapData, unreadCount: 0 });
      // The real seam, with Nexus refusing the file-details request
      vi.mocked(FileApplication.fetchFilesForPosts).mockRestore();
      const fetchFiles = vi.spyOn(NexusFileService, 'fetchFiles').mockRejectedValue(new Error('rate limited'));
      const persistFiles = vi.spyOn(FileApplication, 'persistFiles');

      await bootstrapAnswered();

      expect(fetchFiles).toHaveBeenCalledExactlyOnceWith(['pubky://user-1/pub/pubky.app/files/image-1']);
      expect(persistFiles).not.toHaveBeenCalled();
      expect(mocks.persistPosts).toHaveBeenCalledWith(expect.objectContaining({ posts: bootstrapData.posts }));
    });

    it('does not persist the page when the file metadata cannot be stored', async () => {
      const bootstrapData = createMockBootstrapData();
      const failure = new Error('file storage unavailable');
      const mocks = setupMocks({ bootstrapData, unreadCount: 0, persistFilesError: failure });

      await expect(persistAnswer()).rejects.toBe(failure);

      expect(mocks.persistPosts).not.toHaveBeenCalled();
    });

    it('should handle empty muted users list in bootstrap response', async () => {
      const bootstrapData = emptyBootstrap();
      const mocks = setupMocks({ bootstrapData });

      const result = await BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY));

      expect(mocks.fetchMutedUsers).toHaveBeenCalledWith(TEST_PUBKY, { isCurrent: undefined });
      expect(result).toEqual({
        unread: 0,
        lastRead: MOCK_LAST_READ,
        lastPolledTimestamp: undefined,
      });
    });

    it('should fetch muted users during bootstrap (persist is inside fetchMutedUsers)', async () => {
      const bootstrapData = emptyBootstrap();
      const mutedUsers = ['muted-user-1', 'muted-user-2'] as Pubky[];
      const mocks = setupMocks({ bootstrapData, mutedUsers });

      const result = await BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY));

      expect(mocks.fetchMutedUsers).toHaveBeenCalledWith(TEST_PUBKY, { isCurrent: undefined });
      expect(result).toEqual({
        unread: 0,
        lastRead: MOCK_LAST_READ,
        lastPolledTimestamp: undefined,
      });
    });

    it('should throw error when MuteApplication.fetchMutedUsers fails', async () => {
      const bootstrapData = emptyBootstrap();
      const mocks = setupMocks({
        bootstrapData,
        fetchMutedUsersError: new Error('Mute fetch error'),
      });

      await expect(BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY))).rejects.toThrow('Mute fetch error');

      expect(mocks.fetchMutedUsers).toHaveBeenCalledWith(TEST_PUBKY, { isCurrent: undefined });
    });

    it('should throw error when BookmarkApplication.fetchBookmarks fails', async () => {
      const mocks = setupMocks({ fetchBookmarksError: new Error('Bookmark list error') });

      await expect(BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY))).rejects.toThrow(
        'Bookmark list error',
      );

      expect(mocks.fetchBookmarks).toHaveBeenCalledWith(TEST_PUBKY, { isCurrent: undefined });
    });

    it('finishes the bootstrap when the drafts fetch fails', async () => {
      const mocks = setupMocks({ fetchDraftsError: new Error('Draft list error') });
      const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => {});

      await expect(BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY))).resolves.toBeDefined();

      expect(mocks.persistUsers).toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith('[BootstrapApplication] Could not fetch drafts', expect.anything());
    });

    it('does not wait for the drafts fetch', async () => {
      const mocks = setupMocks();
      vi.mocked(mocks.fetchDrafts as typeof DraftApplication.fetchDrafts).mockReturnValue(new Promise(() => {}));

      await expect(BootstrapApplication.initialize(getBootstrapParams(TEST_PUBKY))).resolves.toBeDefined();
    });

    it('passes the account guard to every private fetch: mutes, feeds, bookmarks and drafts', async () => {
      const mocks = setupMocks();
      const isCurrent = () => true;

      await BootstrapApplication.initialize({ ...getBootstrapParams(TEST_PUBKY), isCurrent });

      expect(mocks.fetchMutedUsers).toHaveBeenCalledWith(TEST_PUBKY, { isCurrent });
      expect(mocks.fetchFeeds).toHaveBeenCalledWith(TEST_PUBKY, { isCurrent });
      expect(mocks.fetchBookmarks).toHaveBeenCalledWith(TEST_PUBKY, { isCurrent });
      expect(mocks.fetchDrafts).toHaveBeenCalledWith(TEST_PUBKY, { isCurrent });
    });

    describe('with the real mute fetch', () => {
      const MUTEE = fakeOwner(2);

      /** Bootstraps with `MuteApplication.fetchMutedUsers` unmocked over a homeserver listing one mute. */
      const bootstrapListingOneMute = async (isCurrent: () => boolean) => {
        const mocks = setupMocks();
        vi.mocked(MuteApplication.fetchMutedUsers).mockRestore();
        vi.spyOn(HomeserverService, 'listAll').mockResolvedValue([buildUri(TEST_PUBKY, 'mute', MUTEE)]);

        await BootstrapApplication.initialize({ ...getBootstrapParams(TEST_PUBKY), isCurrent });
        return mocks;
      };

      it('writes the MUTED stream while the account is still the current one', async () => {
        const mocks = await bootstrapListingOneMute(() => true);

        expect(mocks.upsertInfluencersStream).toHaveBeenCalledWith({
          streamId: UserStreamTypes.MUTED,
          stream: [MUTEE],
        });
      });

      it('writes no MUTED stream once the account the fetch started for is gone', async () => {
        const mocks = await bootstrapListingOneMute(() => false);

        expect(mocks.upsertInfluencersStream).not.toHaveBeenCalledWith(
          expect.objectContaining({ streamId: UserStreamTypes.MUTED }),
        );
      });
    });
  });

  describe('non-indexed user handling', () => {
    it('should subscribe to TTL coordinator and write TTL record when user is not indexed', async () => {
      const bootstrapData = emptyBootstrap();
      bootstrapData.indexed = false;

      const mocks = setupMocks({ bootstrapData });

      const ingestSpy = vi.spyOn(NexusBootstrapService, 'ingest').mockResolvedValue(undefined);
      const upsertTtlSpy = vi.spyOn(LocalUserService, 'upsertTtlWithDelay').mockResolvedValue(undefined);
      const mockSubscribeUser = vi.fn();
      const mockGetInstance = vi.spyOn(TtlCoordinator, 'getInstance').mockReturnValue(
        asOpaque<TtlCoordinator>({
          retryUserIndexing: mockSubscribeUser,
        }),
      );
      const loggerWarnSpy = vi.spyOn(Logger, 'warn').mockImplementation(() => {});

      await bootstrapAnswered();

      expect(ingestSpy).toHaveBeenCalledWith(TEST_PUBKY);
      expect(loggerWarnSpy).toHaveBeenCalledWith('User is not indexed in Nexus. Scheduling TTL retry', {
        pubky: TEST_PUBKY,
        retryDelayMs: getTtlRetryDelayMs(),
      });
      expect(upsertTtlSpy).toHaveBeenCalledWith(TEST_PUBKY, getTtlRetryDelayMs());
      expect(mockGetInstance).toHaveBeenCalled();
      expect(mockSubscribeUser).toHaveBeenCalledWith({ pubky: TEST_PUBKY });
      expect(mocks.persistUsers).toHaveBeenCalled();
      expect(mocks.persistPosts).toHaveBeenCalled();
    });

    it('should not subscribe to TTL coordinator when user is indexed', async () => {
      const bootstrapData = emptyBootstrap();
      bootstrapData.indexed = true;

      setupMocks({ bootstrapData });

      const ingestSpy = vi.spyOn(NexusBootstrapService, 'ingest').mockResolvedValue(undefined);
      const upsertTtlSpy = vi.spyOn(LocalUserService, 'upsertTtlWithDelay').mockResolvedValue(undefined);
      const mockSubscribeUser = vi.fn();
      vi.spyOn(TtlCoordinator, 'getInstance').mockReturnValue(
        asOpaque<TtlCoordinator>({
          retryUserIndexing: mockSubscribeUser,
        }),
      );
      const loggerWarnSpy = vi.spyOn(Logger, 'warn').mockImplementation(() => {});

      await bootstrapAnswered();

      expect(ingestSpy).not.toHaveBeenCalled();
      expect(loggerWarnSpy).not.toHaveBeenCalled();
      expect(upsertTtlSpy).not.toHaveBeenCalled();
      expect(mockSubscribeUser).not.toHaveBeenCalled();
    });

    it('neither tells Nexus nor retries when the local index answers during its first sync', async () => {
      process.env.PUBKY_RUNTIME_INDEXER_SOURCES = 'local,nexus';
      resetRuntimeConfigForTests();
      try {
        const bootstrapData = emptyBootstrap();
        bootstrapData.indexed = false;
        const mocks = setupMocks({ bootstrapData });
        const ingestSpy = vi.spyOn(NexusBootstrapService, 'ingest').mockResolvedValue(undefined);
        const upsertTtlSpy = vi.spyOn(LocalUserService, 'upsertTtlWithDelay').mockResolvedValue(undefined);
        const mockSubscribeUser = vi.fn();
        vi.spyOn(TtlCoordinator, 'getInstance').mockReturnValue(
          asOpaque<TtlCoordinator>({
            retryUserIndexing: mockSubscribeUser,
          }),
        );

        await bootstrapAnswered();

        expect(ingestSpy).not.toHaveBeenCalled();
        expect(upsertTtlSpy).not.toHaveBeenCalled();
        expect(mockSubscribeUser).not.toHaveBeenCalled();
        expect(mocks.persistPosts).toHaveBeenCalled();
      } finally {
        delete process.env.PUBKY_RUNTIME_INDEXER_SOURCES;
        resetRuntimeConfigForTests();
      }
    });
  });
});
