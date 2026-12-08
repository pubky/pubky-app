import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getModeratedTags, getModerationId } from '@/config/moderation';
import { getTtlRetryDelayMs, getTtlUserMs, resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { APP_RUNTIME_DEFAULTS } from '@/libs/runtime-config/runtime-config.schema';
import type { Pubky } from '@/models/models.types';
import { ModerationModel } from '@/models/moderation/moderation';
import { ModerationType } from '@/models/moderation/moderation.schema';
import { UserStreamModel } from '@/models/stream/user/userStream';
import { buildUserCompositeId } from '@/models/stream/user/userStream.helper';
import type { UserStreamId } from '@/models/stream/user/userStream.types';
import { UserCountsModel } from '@/models/user/counts/userCounts';
import { UserDetailsModel } from '@/models/user/details/userDetails';
import { UserRelationshipsModel } from '@/models/user/relationships/userRelationships';
import { UserTagsModel } from '@/models/user/tags/userTags';
import { UserTtlModel } from '@/models/user/ttl/userTtl';
import { LocalModerationService } from '@/services/local/moderation/moderation';
import { LocalStreamUsersService } from '@/services/local/stream/users/users';
import { LocalUserService } from '@/services/local/user/user';
import { NexusSocialGraphStatus, type NexusTag, type NexusUser } from '@/services/nexus/nexus.types';
import { markNexusResponseStartedAt } from '@/services/nexus/nexus.utils';
import { asInvalid } from '@/test-utils/type-assertions';

describe('LocalStreamUsersService', () => {
  const targetUserId = 'user-target' as Pubky;
  const VIEWER_ID = 'user-viewer' as Pubky;
  const streamId = buildUserCompositeId({ userId: targetUserId, reach: 'followers' });
  const NON_EXISTENT_STREAM_ID = buildUserCompositeId({ userId: 'non-existent', reach: 'followers' });
  const BASE_TIMESTAMP = 1000000;

  // ============================================================================
  // Test Helpers
  // ============================================================================

  const createMockNexusUser = (userId: Pubky, overrides?: Partial<NexusUser>): NexusUser => ({
    details: {
      id: userId,
      name: `User ${userId}`,
      bio: `Bio for ${userId}`,
      links: null,
      status: null,
      image: null,
      indexed_at: BASE_TIMESTAMP,
      ...overrides?.details,
    },
    counts: {
      tagged: 0,
      tags: 0,
      unique_tags: 0,
      posts: 10,
      replies: 5,
      following: 20,
      followers: 30,
      friends: 15,
      collections: 0,
      bookmarks: 8,
      ...overrides?.counts,
    },
    tags: overrides?.tags ?? [],
    relationship: {
      following: false,
      followed_by: false,
      ...overrides?.relationship,
    },
    ...overrides,
  });

  const createStream = async (userIds: Pubky[], customStreamId?: UserStreamId) => {
    await LocalStreamUsersService.upsert({ streamId: customStreamId || streamId, stream: userIds });
  };

  const verifyStream = async (expectedUserIds: Pubky[], customStreamId?: string) => {
    const result = await UserStreamModel.findById(customStreamId || streamId);
    expect(result).toBeTruthy();
    expect(result!.stream).toEqual(expectedUserIds);
  };

  const verifyStreamDoesNotExist = async (customStreamId?: string) => {
    const result = await UserStreamModel.findById(customStreamId || streamId);
    expect(result).toBeNull();
  };

  const verifyUserPersisted = async (userId: Pubky, expectedName: string) => {
    const details = await UserDetailsModel.findById(userId);
    expect(details).toBeTruthy();
    expect(details?.name).toBe(expectedName);

    const counts = await UserCountsModel.findById(userId);
    expect(counts).toBeTruthy();

    const relationships = await UserRelationshipsModel.findById(userId);
    expect(relationships).toBeTruthy();

    const tags = await UserTagsModel.findById(userId);
    expect(tags).toBeTruthy();

    const ttl = await UserTtlModel.findById(userId);
    expect(ttl).toBeTruthy();
    expect(ttl?.lastUpdatedAt).toBeGreaterThan(0);
  };

  const persistAndVerifyUser = async (userId: Pubky, overrides?: Partial<NexusUser>) => {
    const mockUser = createMockNexusUser(userId, overrides);
    const result = await LocalStreamUsersService.persistUsers([mockUser], { viewerId: VIEWER_ID });

    expect(result).toEqual([userId]);
    return { userId, mockUser };
  };

  beforeEach(async () => {
    // Clear all relevant tables
    await UserStreamModel.table.clear();
    await UserDetailsModel.table.clear();
    await UserCountsModel.table.clear();
    await UserRelationshipsModel.table.clear();
    await UserTagsModel.table.clear();
    await ModerationModel.table.clear();
    await UserTtlModel.table.clear();
  });

  describe('upsert', () => {
    it('should create a new stream with user IDs', async () => {
      const userIds: Pubky[] = ['follower-1', 'follower-2', 'follower-3'];

      await createStream(userIds);

      await verifyStream(userIds);
    });

    it('should update an existing stream with new user IDs', async () => {
      const initialUserIds: Pubky[] = ['follower-1', 'follower-2'];
      const updatedUserIds: Pubky[] = ['follower-3', 'follower-4', 'follower-5'];

      await createStream(initialUserIds);
      await verifyStream(initialUserIds);

      await createStream(updatedUserIds);
      await verifyStream(updatedUserIds);
    });

    it('should handle empty array', async () => {
      await createStream([]);

      await verifyStream([]);
    });

    it('should handle composite IDs (userId:reach format)', async () => {
      const followingStreamId = buildUserCompositeId({ userId: targetUserId, reach: 'following' });
      const userIds: Pubky[] = ['following-1', 'following-2'];

      await createStream(userIds, followingStreamId);
      await verifyStream(userIds, followingStreamId);
    });

    it('should handle different reach types', async () => {
      const followersIds: Pubky[] = ['follower-1'];
      const followingIds: Pubky[] = ['following-1'];
      const friendsIds: Pubky[] = ['friend-1'];

      const followersStreamId = buildUserCompositeId({ userId: targetUserId, reach: 'followers' });
      const followingStreamId = buildUserCompositeId({ userId: targetUserId, reach: 'following' });
      const friendsStreamId = buildUserCompositeId({ userId: targetUserId, reach: 'friends' });

      await createStream(followersIds, followersStreamId);
      await createStream(followingIds, followingStreamId);
      await createStream(friendsIds, friendsStreamId);

      await verifyStream(followersIds, followersStreamId);
      await verifyStream(followingIds, followingStreamId);
      await verifyStream(friendsIds, friendsStreamId);
    });
  });

  describe('findById', () => {
    it('should return stream when it exists', async () => {
      const userIds: Pubky[] = ['follower-1', 'follower-2', 'follower-3'];

      await createStream(userIds);

      const result = await LocalStreamUsersService.findById(streamId);

      expect(result).toBeTruthy();
      expect(result!.stream).toEqual(userIds);
    });

    it('should return null when stream does not exist', async () => {
      const result = await LocalStreamUsersService.findById(NON_EXISTENT_STREAM_ID);

      expect(result).toBeNull();
    });

    it('should handle composite IDs correctly', async () => {
      const followingStreamId = buildUserCompositeId({ userId: targetUserId, reach: 'following' });
      const userIds: Pubky[] = ['following-1', 'following-2'];

      await createStream(userIds, followingStreamId);

      const result = await LocalStreamUsersService.findById(followingStreamId);

      expect(result).toBeTruthy();
      expect(result!.stream).toEqual(userIds);
    });
  });

  describe('deleteById', () => {
    it('should delete an existing stream', async () => {
      const userIds: Pubky[] = ['follower-1', 'follower-2'];

      await createStream(userIds);
      await verifyStream(userIds);

      await LocalStreamUsersService.deleteById(streamId);

      await verifyStreamDoesNotExist();
    });

    it('should not throw error when deleting non-existent stream', async () => {
      await expect(LocalStreamUsersService.deleteById(NON_EXISTENT_STREAM_ID)).resolves.not.toThrow();

      await verifyStreamDoesNotExist(NON_EXISTENT_STREAM_ID);
    });
  });

  describe('persistUsers', () => {
    it('should persist users to normalized tables (details, counts, tags, relationships, ttl)', async () => {
      const userId = 'user-1' as Pubky;
      const { mockUser } = await persistAndVerifyUser(userId);

      await verifyUserPersisted(userId, mockUser.details.name);
    });

    it('should return array of user IDs (Pubky[])', async () => {
      const userIds: Pubky[] = ['user-1', 'user-2', 'user-3'];
      const mockUsers = userIds.map((id) => createMockNexusUser(id));

      const result = await LocalStreamUsersService.persistUsers(mockUsers);

      expect(result).toEqual(userIds);
    });

    it('should fold the social graph status into the details row', async () => {
      const userId = 'user-1' as Pubky;

      await persistAndVerifyUser(userId, { social_graph_status: NexusSocialGraphStatus.ESTABLISHED });

      const details = await UserDetailsModel.findById(userId);
      expect(details?.social_graph_status).toBe(NexusSocialGraphStatus.ESTABLISHED);
    });

    it('should store a null social graph status when Nexus has no ranking', async () => {
      const userId = 'user-1' as Pubky;

      await persistAndVerifyUser(userId, { social_graph_status: null });

      const details = await UserDetailsModel.findById(userId);
      expect(details?.social_graph_status).toBeNull();
    });

    it('should normalize a social graph status this build does not know to null', async () => {
      const userId = 'user-1' as Pubky;
      const mockUser = createMockNexusUser(userId, {
        social_graph_status: asInvalid<NexusSocialGraphStatus>('trusted'),
      });

      await LocalStreamUsersService.persistUsers([mockUser]);

      const details = await UserDetailsModel.findById(userId);
      expect(details?.social_graph_status).toBeNull();
    });

    it('should normalize an absent social graph status (older Nexus) to null', async () => {
      const userId = 'user-1' as Pubky;
      const mockUser = createMockNexusUser(userId);
      expect(mockUser.social_graph_status).toBeUndefined();

      await LocalStreamUsersService.persistUsers([mockUser]);

      const details = await UserDetailsModel.findById(userId);
      expect(details?.social_graph_status).toBeNull();
    });

    it('should handle users with tags', async () => {
      const userId = 'user-1' as Pubky;
      const mockTags: NexusTag[] = [
        {
          label: 'developer',
          taggers: ['tagger-1', 'tagger-2'],
          taggers_count: 2,
          relationship: true,
        },
        {
          label: 'designer',
          taggers: ['tagger-3'],
          taggers_count: 1,
          relationship: false,
        },
      ];

      await persistAndVerifyUser(userId, { tags: mockTags });

      const savedTagsModel = await UserTagsModel.findById(userId);
      expect(savedTagsModel).toBeTruthy();
      const savedTags = savedTagsModel!.tags;
      expect(savedTags).toHaveLength(2);
      expect(savedTags[0].label).toBe('developer');
      expect(savedTags[1].label).toBe('designer');
    });

    it('should handle users with relationships', async () => {
      const userId = 'user-1' as Pubky;
      const mockRelationship = {
        following: true,
        followed_by: true,
      };

      await persistAndVerifyUser(userId, { relationship: mockRelationship });

      const savedRelationship = await UserRelationshipsModel.findById(userId);
      expect(savedRelationship).toBeTruthy();
      expect(savedRelationship!.following).toBe(true);
      expect(savedRelationship!.followed_by).toBe(true);
    });

    it('should convert NexusTag format correctly', async () => {
      const userId = 'user-1' as Pubky;
      const mockUserTags: NexusTag[] = [
        {
          label: 'expert',
          taggers: ['tagger-1'],
          taggers_count: 1,
          relationship: true,
        },
      ];

      await persistAndVerifyUser(userId, { tags: mockUserTags });

      const savedTagsModel = await UserTagsModel.findById(userId);
      expect(savedTagsModel).toBeTruthy();
      const savedTags = savedTagsModel!.tags;
      expect(savedTags[0]).toHaveProperty('label');
      expect(savedTags[0]).toHaveProperty('taggers');
      expect(savedTags[0]).toHaveProperty('taggers_count');
      expect(savedTags[0]).toHaveProperty('relationship');
      expect(savedTags[0].label).toBe('expert');
    });

    it('should handle empty array', async () => {
      const result = await LocalStreamUsersService.persistUsers([]);

      expect(result).toEqual([]);
    });

    it('should bulk save to all 5 tables in parallel (details, counts, tags, relationships, ttl)', async () => {
      const userIds: Pubky[] = ['user-1', 'user-2', 'user-3'];
      const mockUsers = userIds.map((id) => createMockNexusUser(id));

      await LocalStreamUsersService.persistUsers(mockUsers, { viewerId: VIEWER_ID });

      // Verify all tables have data
      for (const userId of userIds) {
        const details = await UserDetailsModel.findById(userId);
        expect(details).toBeTruthy();

        const counts = await UserCountsModel.findById(userId);
        expect(counts).toBeTruthy();

        const relationships = await UserRelationshipsModel.findById(userId);
        expect(relationships).toBeTruthy();

        const tags = await UserTagsModel.findById(userId);
        expect(tags).toBeTruthy();

        const ttl = await UserTtlModel.findById(userId);
        expect(ttl).toBeTruthy();
        expect(ttl?.lastUpdatedAt).toBeGreaterThan(0);
      }
    });

    describe('viewer-relative relationships (#1803)', () => {
      it('should skip relationship rows when no viewerId is supplied', async () => {
        const userId = 'user-1' as Pubky;
        const mockUser = createMockNexusUser(userId, { relationship: { following: false, followed_by: false } });

        const result = await LocalStreamUsersService.persistUsers([mockUser]);

        expect(result).toEqual([userId]);
        expect(await UserDetailsModel.findById(userId)).toBeTruthy();
        expect(await UserTtlModel.findById(userId)).toBeTruthy();
        // No viewer → relationship is not meaningful → left as a cache miss
        expect(await UserRelationshipsModel.findById(userId)).toBeNull();
      });

      it('should skip relationship rows when viewerId is null (guest)', async () => {
        const userId = 'user-1' as Pubky;

        await LocalStreamUsersService.persistUsers([createMockNexusUser(userId)], { viewerId: null });

        expect(await UserRelationshipsModel.findById(userId)).toBeNull();
      });

      it('should keep an existing viewer-relative row when re-persisted without a viewer', async () => {
        const userId = 'user-1' as Pubky;
        await LocalStreamUsersService.persistUsers(
          [createMockNexusUser(userId, { relationship: { following: true, followed_by: false } })],
          { viewerId: VIEWER_ID },
        );

        await LocalStreamUsersService.persistUsers([
          createMockNexusUser(userId, { relationship: { following: false, followed_by: false } }),
        ]);

        const relationship = await UserRelationshipsModel.findById(userId);
        expect(relationship?.following).toBe(true);
      });

      it('should keep a local follow that landed while a viewer-aware refresh was in flight', async () => {
        const userId = 'user-1' as Pubky;
        const fetchStartedAt = Date.now() - 5_000;
        await LocalStreamUsersService.persistUsers(
          [createMockNexusUser(userId, { relationship: { following: false, followed_by: false } })],
          { viewerId: VIEWER_ID },
        );
        await UserRelationshipsModel.update(userId, { following: true });
        await UserTtlModel.upsert({ id: userId, lastUpdatedAt: Date.now() });

        await LocalStreamUsersService.persistUsers(
          [createMockNexusUser(userId, { relationship: { following: false, followed_by: false } })],
          { viewerId: VIEWER_ID, fetchStartedAt },
        );

        expect((await UserRelationshipsModel.findById(userId))?.following).toBe(true);
      });

      it.each([true, false])('keeps a local following=%s write newer than a shared response', async (following) => {
        const userId = 'user-1' as Pubky;
        await UserRelationshipsModel.create({ id: userId, following, followed_by: false });
        await UserTtlModel.upsert({ id: userId, lastUpdatedAt: 1_500 });
        const users = [createMockNexusUser(userId, { relationship: { following: !following, followed_by: false } })];
        markNexusResponseStartedAt(users, 1_000);

        await LocalStreamUsersService.persistUsers(users, { viewerId: VIEWER_ID, fetchStartedAt: 2_000 });

        expect((await UserRelationshipsModel.findById(userId))?.following).toBe(following);
      });

      it.each([
        { callerStartedAt: undefined, responseStartedAt: 1_000 },
        { callerStartedAt: 1_000, responseStartedAt: 2_000 },
      ])('keeps a local follow with request evidence %j', async ({ callerStartedAt, responseStartedAt }) => {
        const userId = 'user-1' as Pubky;
        await UserRelationshipsModel.create({ id: userId, following: true, followed_by: false });
        await UserTtlModel.upsert({ id: userId, lastUpdatedAt: 1_500 });
        const users = [createMockNexusUser(userId, { relationship: { following: false, followed_by: false } })];
        markNexusResponseStartedAt(users, responseStartedAt);

        await LocalStreamUsersService.persistUsers(users, { viewerId: VIEWER_ID, fetchStartedAt: callerStartedAt });

        expect((await UserRelationshipsModel.findById(userId))?.following).toBe(true);
      });

      it('should overwrite the relationship when no local write landed after the fetch started', async () => {
        const userId = 'user-1' as Pubky;
        await LocalStreamUsersService.persistUsers(
          [createMockNexusUser(userId, { relationship: { following: false, followed_by: false } })],
          { viewerId: VIEWER_ID },
        );
        await UserTtlModel.upsert({ id: userId, lastUpdatedAt: 1 });

        await LocalStreamUsersService.persistUsers(
          [createMockNexusUser(userId, { relationship: { following: true, followed_by: false } })],
          { viewerId: VIEWER_ID, fetchStartedAt: Date.now() },
        );

        expect((await UserRelationshipsModel.findById(userId))?.following).toBe(true);
      });
    });

    describe('profile freshness', () => {
      const userId = 'user-edited' as Pubky;
      const otherId = 'user-other' as Pubky;
      const editedAt = Date.now();
      const withDetails = (id: Pubky, details: Partial<NexusUser['details']>): NexusUser => {
        const user = createMockNexusUser(id);
        return { ...user, details: { ...user.details, ...details } };
      };

      beforeEach(async () => {
        // The user just published a new name on top of revision 1
        await UserDetailsModel.upsert({
          ...createMockNexusUser(userId).details,
          name: 'Local edit',
          indexed_at: editedAt,
          nexusIndexedAt: 1,
          localUpdatedAt: editedAt,
        });
        await UserTtlModel.upsert({ id: userId, lastUpdatedAt: editedAt });
      });

      it('keeps a pending local edit and its TTL, while saving the rest of the batch', async () => {
        await LocalStreamUsersService.persistUsers(
          [withDetails(userId, { name: 'Other change', indexed_at: 2 }), createMockNexusUser(otherId)],
          { viewerId: VIEWER_ID, validatedAt: editedAt + 1 },
        );

        expect(await UserDetailsModel.findById(userId)).toMatchObject({ name: 'Local edit', localUpdatedAt: editedAt });
        expect(await UserTtlModel.findById(userId)).toMatchObject({ lastUpdatedAt: editedAt });
        expect(await UserCountsModel.findById(userId)).toBeTruthy();
        expect(await UserRelationshipsModel.findById(userId)).toBeTruthy();
        await verifyUserPersisted(otherId, `User ${otherId}`);
      });

      it('accepts a newer revision that includes the pending edit and clears the marker', async () => {
        await LocalStreamUsersService.persistUsers([withDetails(userId, { name: 'Local edit', indexed_at: 2 })], {
          viewerId: VIEWER_ID,
          validatedAt: editedAt + 1,
        });

        const details = await UserDetailsModel.findById(userId);
        expect(details).toMatchObject({ name: 'Local edit', nexusIndexedAt: 2 });
        expect(details!.localUpdatedAt).toBeUndefined();
      });

      it('never replaces a newer revision with an older one', async () => {
        await UserDetailsModel.upsert({
          ...createMockNexusUser(userId).details,
          name: 'Revision 5',
          nexusIndexedAt: 5,
        });

        await LocalStreamUsersService.persistUsers([withDetails(userId, { name: 'Revision 3', indexed_at: 3 })]);

        expect(await UserDetailsModel.findById(userId)).toMatchObject({ name: 'Revision 5', nexusIndexedAt: 5 });
        expect((await UserTtlModel.findById(userId))?.lastUpdatedAt).toBeGreaterThanOrEqual(editedAt);
      });

      it.each([undefined, editedAt - 300_000])(
        'renews the normal TTL for an older revision without an active edit (%s)',
        async (localUpdatedAt) => {
          const now = editedAt + 1_000;
          vi.useFakeTimers({ toFake: ['Date'], now });
          try {
            await UserDetailsModel.upsert({
              ...createMockNexusUser(userId).details,
              name: 'Revision 5',
              nexusIndexedAt: 5,
              localUpdatedAt,
            });
            await UserTtlModel.upsert({ id: userId, lastUpdatedAt: now - getTtlUserMs() - 1 });
            await LocalStreamUsersService.persistUsers([withDetails(userId, { name: 'Revision 3', indexed_at: 3 })]);
            expect(await UserDetailsModel.findById(userId)).toMatchObject({ name: 'Revision 5', nexusIndexedAt: 5 });
            expect(await UserTtlModel.findById(userId)).toMatchObject({ lastUpdatedAt: now });

            // A later newer revision can still replace the kept row.
            await LocalStreamUsersService.persistUsers([withDetails(userId, { name: 'Revision 6', indexed_at: 6 })]);
            expect(await UserDetailsModel.findById(userId)).toMatchObject({ name: 'Revision 6', nexusIndexedAt: 6 });
          } finally {
            vi.useRealTimers();
          }
        },
      );

      it('keeps the short retry for an older revision while a longer configured edit window is active', async () => {
        const now = editedAt + getTtlUserMs() + 1;
        vi.useFakeTimers({ toFake: ['Date'], now });
        vi.stubEnv('PUBKY_RUNTIME_PROFILE_LOCAL_EDIT_TTL_MS', String(getTtlUserMs() * 3));
        resetRuntimeConfigForTests();
        try {
          await LocalStreamUsersService.persistUsers([withDetails(userId, { name: 'Old revision', indexed_at: 0 })]);
          expect(await UserDetailsModel.findById(userId)).toMatchObject({
            name: 'Local edit',
            localUpdatedAt: editedAt,
          });
          expect(await UserTtlModel.findById(userId)).toMatchObject({
            lastUpdatedAt: now - getTtlUserMs() + getTtlRetryDelayMs(),
          });

          // The next retry confirms the edit, including when protection exceeds the regular TTL.
          vi.setSystemTime(now + getTtlRetryDelayMs() + 1);
          await LocalStreamUsersService.persistUsers([withDetails(userId, { name: 'Local edit', indexed_at: 2 })], {
            validatedAt: Date.now(),
          });
          expect((await UserDetailsModel.findById(userId))?.localUpdatedAt).toBeUndefined();
          expect(await UserTtlModel.findById(userId)).toMatchObject({ lastUpdatedAt: Date.now() });
        } finally {
          vi.useRealTimers();
          vi.unstubAllEnvs();
          resetRuntimeConfigForTests();
        }
      });

      it('waits the retry delay after a rejected refresh instead of refetching on every tick', async () => {
        const isStale = async () => {
          const ttl = await UserTtlModel.findById(userId);
          return !ttl || Date.now() - ttl.lastUpdatedAt > getTtlUserMs();
        };
        vi.useFakeTimers({ toFake: ['Date'], now: editedAt + 1_000 });

        try {
          // A late bootstrap that found the user not yet indexed shortens the edit's TTL
          await LocalUserService.upsertTtlWithDelay(userId, getTtlRetryDelayMs());
          vi.setSystemTime(Date.now() + getTtlRetryDelayMs() + 1);
          expect(await isStale()).toBe(true);

          // The refresh still returns the profile from before the edit, which is rejected
          await LocalStreamUsersService.persistUsers(
            [withDetails(userId, { name: 'Before the edit', indexed_at: 2 })],
            {
              viewerId: VIEWER_ID,
              validatedAt: Date.now(),
            },
          );

          expect(await UserDetailsModel.findById(userId)).toMatchObject({ name: 'Local edit' });
          expect(await isStale()).toBe(false);
          vi.setSystemTime(Date.now() + getTtlRetryDelayMs() + 1);
          expect(await isStale()).toBe(true);
        } finally {
          vi.useRealTimers();
        }
      });
    });

    it('should persist user details correctly', async () => {
      const userId = 'user-1' as Pubky;
      const mockUser = createMockNexusUser(userId, {
        details: {
          id: userId,
          name: 'John Doe',
          bio: 'Software Engineer',
          links: [{ title: 'Website', url: 'https://example.com' }],
          status: 'active',
          image: 'https://example.com/avatar.jpg',
          indexed_at: BASE_TIMESTAMP,
        },
      });

      await LocalStreamUsersService.persistUsers([mockUser]);

      const details = await UserDetailsModel.findById(userId);
      expect(details).toBeTruthy();
      expect(details!.name).toBe('John Doe');
      expect(details!.bio).toBe('Software Engineer');
      expect(details!.links).toEqual([{ title: 'Website', url: 'https://example.com' }]);
      expect(details!.status).toBe('active');
      expect(details!.image).toBe('https://example.com/avatar.jpg');
    });

    it('stores bookmarks as 0 for counts Nexus /v1 serves without the field', async () => {
      const user = createMockNexusUser('v1-user');
      const { bookmarks: _served, ...v1Counts } = user.counts;
      user.counts = v1Counts;

      await LocalStreamUsersService.persistUsers([user], {});

      const counts = await UserCountsModel.findById('v1-user');
      expect(counts?.bookmarks).toBe(0);
      expect(counts?.posts).toBe(user.counts.posts);
    });

    it('should persist user counts correctly', async () => {
      const userId = 'user-1' as Pubky;
      const mockUser = createMockNexusUser(userId, {
        counts: {
          tagged: 5,
          tags: 3,
          unique_tags: 2,
          posts: 100,
          replies: 50,
          following: 200,
          followers: 300,
          friends: 150,
          collections: 0,
          bookmarks: 25,
        },
      });

      await LocalStreamUsersService.persistUsers([mockUser]);

      const counts = await UserCountsModel.findById(userId);
      expect(counts).toBeTruthy();
      expect(counts!.posts).toBe(100);
      expect(counts!.replies).toBe(50);
      expect(counts!.followers).toBe(300);
      expect(counts!.following).toBe(200);
    });

    describe('moderation detection', () => {
      afterEach(() => {
        vi.restoreAllMocks();
      });

      it('should create moderation record for user with moderation tag', async () => {
        const userId = 'user-moderated' as Pubky;
        const moderatedTags: NexusTag[] = [
          {
            label: getModeratedTags()[0],
            taggers: [APP_RUNTIME_DEFAULTS.moderationId],
            taggers_count: 1,
            relationship: true,
          },
        ];

        const mockUser = createMockNexusUser(userId, { tags: moderatedTags });
        await LocalStreamUsersService.persistUsers([mockUser]);

        const moderationRecord = await ModerationModel.findById(userId);
        expect(moderationRecord).toBeTruthy();
        expect(moderationRecord!.type).toBe(ModerationType.PROFILE);
        expect(moderationRecord!.is_blurred).toBe(true);
      });

      it('should not create moderation record for user without moderation tag', async () => {
        const userId = 'user-normal' as Pubky;
        const normalTags: NexusTag[] = [
          {
            label: 'developer',
            taggers: ['tagger-1'],
            taggers_count: 1,
            relationship: true,
          },
        ];

        const mockUser = createMockNexusUser(userId, { tags: normalTags });
        await LocalStreamUsersService.persistUsers([mockUser]);

        const moderationRecord = await ModerationModel.findById(userId);
        expect(moderationRecord).toBeNull();
      });

      it('should not create moderation record when tag has wrong tagger', async () => {
        const userId = 'user-wrong-tagger' as Pubky;
        const tagsWithWrongTagger: NexusTag[] = [
          {
            label: getModeratedTags()[0],
            taggers: ['wrong-tagger-id'],
            taggers_count: 1,
            relationship: true,
          },
        ];

        const mockUser = createMockNexusUser(userId, { tags: tagsWithWrongTagger });
        await LocalStreamUsersService.persistUsers([mockUser]);

        const moderationRecord = await ModerationModel.findById(userId);
        expect(moderationRecord).toBeNull();
      });

      it('should handle mixed moderated and non-moderated users', async () => {
        const moderatedUserId = 'user-moderated' as Pubky;
        const normalUserId = 'user-normal' as Pubky;

        const moderatedUser = createMockNexusUser(moderatedUserId, {
          tags: [
            {
              label: getModeratedTags()[0],
              taggers: [APP_RUNTIME_DEFAULTS.moderationId],
              taggers_count: 1,
              relationship: true,
            },
          ],
        });

        const normalUser = createMockNexusUser(normalUserId, { tags: [] });

        await LocalStreamUsersService.persistUsers([moderatedUser, normalUser]);

        const moderatedRecord = await ModerationModel.findById(moderatedUserId);
        expect(moderatedRecord).toBeTruthy();
        expect(moderatedRecord!.type).toBe(ModerationType.PROFILE);

        const normalRecord = await ModerationModel.findById(normalUserId);
        expect(normalRecord).toBeNull();
      });

      it('preserves revealed moderation state and created_at when re-persisting a moderated user', async () => {
        const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_000);
        const moderationId = getModerationId();
        expect(moderationId).toBeDefined();
        const userId = 'user-revealed' as Pubky;
        const mockUser = createMockNexusUser(userId, {
          tags: [
            {
              label: getModeratedTags()[0],
              taggers: [moderationId!],
              taggers_count: 1,
              relationship: false,
            },
          ],
        });

        await LocalStreamUsersService.persistUsers([mockUser]);

        const initialRecord = await ModerationModel.findById(userId);
        expect(initialRecord).toBeTruthy();
        expect(initialRecord!.type).toBe(ModerationType.PROFILE);
        expect(initialRecord!.is_blurred).toBe(true);
        const originalCreatedAt = initialRecord!.created_at;

        await LocalModerationService.setUnBlur(userId);

        nowSpy.mockReturnValue(5_000);
        await LocalStreamUsersService.persistUsers([mockUser]);

        const afterRepersist = await ModerationModel.findById(userId);
        expect(afterRepersist).toBeTruthy();
        expect(afterRepersist!.is_blurred).toBe(false);
        expect(afterRepersist!.created_at).toBe(originalCreatedAt);
      });

      it('inserts newly moderated users while keeping already revealed ones unblurred in the same batch', async () => {
        const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_000);
        const moderationId = getModerationId();
        expect(moderationId).toBeDefined();
        const revealedUserId = 'user-revealed-batch' as Pubky;
        const newUserId = 'user-new-batch' as Pubky;
        const moderatedTags: NexusTag[] = [
          {
            label: getModeratedTags()[0],
            taggers: [moderationId!],
            taggers_count: 1,
            relationship: false,
          },
        ];

        const revealedUser = createMockNexusUser(revealedUserId, { tags: moderatedTags });
        const newUser = createMockNexusUser(newUserId, { tags: moderatedTags });

        await LocalStreamUsersService.persistUsers([revealedUser]);
        const originalCreatedAt = (await ModerationModel.findById(revealedUserId))!.created_at;
        await LocalModerationService.setUnBlur(revealedUserId);

        nowSpy.mockReturnValue(6_000);
        await LocalStreamUsersService.persistUsers([revealedUser, newUser]);

        const revealedRecord = await ModerationModel.findById(revealedUserId);
        expect(revealedRecord).toBeTruthy();
        expect(revealedRecord!.is_blurred).toBe(false);
        expect(revealedRecord!.created_at).toBe(originalCreatedAt);

        const newRecord = await ModerationModel.findById(newUserId);
        expect(newRecord).toBeTruthy();
        expect(newRecord!.type).toBe(ModerationType.PROFILE);
        expect(newRecord!.is_blurred).toBe(true);
        expect(newRecord!.created_at).toBe(6_000);
      });
    });
  });

  describe('getNotPersistedUsersInCache', () => {
    it('treats missing details as a cache miss', async () => {
      const userId = 'user-1' as Pubky;

      await expect(LocalStreamUsersService.getNotPersistedUsersInCache([userId])).resolves.toEqual([userId]);
    });

    it('treats details without a viewer as a hit even when the relationship row is missing', async () => {
      const userId = 'user-1' as Pubky;
      await LocalStreamUsersService.persistUsers([createMockNexusUser(userId)]);

      await expect(LocalStreamUsersService.getNotPersistedUsersInCache([userId])).resolves.toEqual([]);
    });

    it('treats a missing relationship as a miss when a viewer is present', async () => {
      const userId = 'user-1' as Pubky;
      await LocalStreamUsersService.persistUsers([createMockNexusUser(userId)]);

      await expect(LocalStreamUsersService.getNotPersistedUsersInCache([userId], VIEWER_ID)).resolves.toEqual([userId]);
    });

    it('treats details plus a relationship as a hit when a viewer is present', async () => {
      const userId = 'user-1' as Pubky;
      await LocalStreamUsersService.persistUsers([createMockNexusUser(userId)], { viewerId: VIEWER_ID });

      await expect(LocalStreamUsersService.getNotPersistedUsersInCache([userId], VIEWER_ID)).resolves.toEqual([]);
    });
  });
});
