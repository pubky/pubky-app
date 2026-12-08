import { buildUri, listPrefix } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserStreamApplication } from '@/application/stream/users/users';
import { USER_TAGS_PER_PAGE } from '@/config/tags';
import { db } from '@/database/franky/franky';
import { AppError } from '@/libs/error/error';
import { ClientErrorCode, DatabaseErrorCode, ServerErrorCode, ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { HttpMethod, HttpStatusCode } from '@/libs/http/http.types';
import { Logger } from '@/libs/logger/logger';
import type { Pubky } from '@/models/models.types';
import { UserStreamModel } from '@/models/stream/user/userStream';
import { UserConnectionsModel } from '@/models/user/connections/userConnections';
import { UserCountsModel } from '@/models/user/counts/userCounts';
import { UserRelationshipsModel } from '@/models/user/relationships/userRelationships';
import { UserTtlModel } from '@/models/user/ttl/userTtl';
import { FollowNormalizer } from '@/pipes/follow/follow.normalizer';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { LocalFollowService } from '@/services/local/follow/follow';
import { LocalProfileService } from '@/services/local/profile/profile';
import { LocalStreamUsersService } from '@/services/local/stream/users/users';
import { userStreamMutationRegistry } from '@/services/local/stream/users/userStreamMutationRegistry';
import { LocalTagCacheService } from '@/services/local/tag/tag-cache';
import { LocalUserTagService } from '@/services/local/tag/user/tag.user';
import { LocalUserService } from '@/services/local/user/user';
import { nexusQueryClient } from '@/services/nexus/nexus.query-client';
import {
  NexusSocialGraphStatus,
  type NexusTaggers,
  type NexusUser,
  type NexusUserCounts,
  type NexusUserDetails,
  UserStreamReach,
} from '@/services/nexus/nexus.types';
import { NexusUserStreamService } from '@/services/nexus/stream/users/userStream';
import { NexusUserService } from '@/services/nexus/user/user';
import { withFrozenSpecClock } from '@/test-utils/spec-clock';
import { asInvalid, asOpaque } from '@/test-utils/type-assertions';
import { UserApplication } from './user';
import type { TUserApplicationFollowParams } from './user.types';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('UserApplication.commitFollow', () => {
  const follower = fakeOwner(1);
  const followee = fakeOwner(2);
  const built = FollowNormalizer.to({ follower, followee });
  const deleteUrls = FollowNormalizer.toDeleteUrls({ follower, followee });
  const put: TUserApplicationFollowParams = {
    eventType: HttpMethod.PUT,
    followUrl: built.url,
    followBody: built.body,
    follower,
    followee,
  };
  const unfollow: TUserApplicationFollowParams = { eventType: HttpMethod.DELETE, deleteUrls, follower, followee };
  const homeserverFailure = () =>
    Err.server(ServerErrorCode.SERVICE_UNAVAILABLE, 'homeserver-down', {
      service: ErrorService.Homeserver,
      operation: 'putBlob',
    });

  it('writes the local follow on PUT, then the built bytes at the v1 follow URL', async () => {
    const createSpy = vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const deleteSpy = vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    const putBlob = vi.spyOn(HomeserverService, 'putBlob').mockResolvedValue(undefined);
    const deleteIdempotent = vi.spyOn(HomeserverService, 'deleteIdempotent');

    await UserApplication.commitFollow(put);

    expect(createSpy).toHaveBeenCalledWith({ follower, followee });
    expect(deleteSpy).not.toHaveBeenCalled();
    expect(putBlob).toHaveBeenCalledExactlyOnceWith({ url: built.url, blob: built.body });
    expect(deleteIdempotent).not.toHaveBeenCalled();
  });

  it('removes the local follow on DELETE, then deletes both copies, the 0.x one first', async () => {
    const createSpy = vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const deleteSpy = vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    const putBlob = vi.spyOn(HomeserverService, 'putBlob');
    const deleteIdempotent = vi.spyOn(HomeserverService, 'deleteIdempotent').mockResolvedValue(undefined);

    await UserApplication.commitFollow(unfollow);

    expect(deleteSpy).toHaveBeenCalledWith({ follower, followee });
    expect(createSpy).not.toHaveBeenCalled();
    expect(deleteIdempotent.mock.calls.map(([url]) => url)).toEqual([
      `${listPrefix(follower, 'legacy')}follows/${followee}`,
      buildUri(follower, 'follow', followee),
    ]);
    expect(putBlob).not.toHaveBeenCalled();
  });

  it('should propagate error when local create fails on PUT and not call homeserver', async () => {
    const createSpy = vi.spyOn(LocalFollowService, 'create').mockRejectedValue(new Error('local-fail'));
    const putBlob = vi.spyOn(HomeserverService, 'putBlob').mockResolvedValue(undefined);

    await expect(UserApplication.commitFollow(put)).rejects.toThrow('local-fail');

    expect(createSpy).toHaveBeenCalledOnce();
    expect(putBlob).not.toHaveBeenCalled();
  });

  it('should propagate error when local delete fails on DELETE and not call homeserver', async () => {
    const deleteSpy = vi.spyOn(LocalFollowService, 'delete').mockRejectedValue(new Error('local-delete-fail'));
    const deleteIdempotent = vi.spyOn(HomeserverService, 'deleteIdempotent').mockResolvedValue(undefined);

    await expect(UserApplication.commitFollow(unfollow)).rejects.toThrow('local-delete-fail');

    expect(deleteSpy).toHaveBeenCalledOnce();
    expect(deleteIdempotent).not.toHaveBeenCalled();
  });

  it('rolls back the local follow when the PUT fails and rethrows the original error', async () => {
    const createSpy = vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const deleteSpy = vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    const homeserverError = homeserverFailure();
    const putBlob = vi.spyOn(HomeserverService, 'putBlob').mockRejectedValue(homeserverError);

    await expect(UserApplication.commitFollow(put)).rejects.toBe(homeserverError);

    expect(putBlob).toHaveBeenCalledWith({ url: built.url, blob: built.body });
    expect(createSpy).toHaveBeenCalledOnce();
    expect(deleteSpy).toHaveBeenCalledExactlyOnceWith({ follower, followee });
    expect(createSpy.mock.invocationCallOrder[0]).toBeLessThan(deleteSpy.mock.invocationCallOrder[0]);
  });

  it('rolls back the local unfollow when a copy fails to delete, without touching the next copy', async () => {
    const createSpy = vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const deleteSpy = vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    const homeserverError = homeserverFailure();
    const deleteIdempotent = vi.spyOn(HomeserverService, 'deleteIdempotent').mockRejectedValue(homeserverError);

    await expect(UserApplication.commitFollow(unfollow)).rejects.toBe(homeserverError);

    expect(deleteIdempotent).toHaveBeenCalledExactlyOnceWith(deleteUrls[0]);
    expect(deleteSpy).toHaveBeenCalledOnce();
    expect(createSpy).toHaveBeenCalledExactlyOnceWith({ follower, followee });
    expect(deleteSpy.mock.invocationCallOrder[0]).toBeLessThan(createSpy.mock.invocationCallOrder[0]);
  });

  it('does not roll back a follow whose local write was a no-op', async () => {
    vi.spyOn(LocalFollowService, 'create').mockResolvedValue(false);
    const deleteSpy = vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    const homeserverError = homeserverFailure();
    vi.spyOn(HomeserverService, 'putBlob').mockRejectedValue(homeserverError);

    await expect(UserApplication.commitFollow(put)).rejects.toBe(homeserverError);

    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('does not roll back an unfollow whose local write was a no-op', async () => {
    vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(false);
    const createSpy = vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const homeserverError = homeserverFailure();
    vi.spyOn(HomeserverService, 'deleteIdempotent').mockRejectedValue(homeserverError);

    await expect(UserApplication.commitFollow(unfollow)).rejects.toBe(homeserverError);

    expect(createSpy).not.toHaveBeenCalled();
  });

  it('keeps an unfollow whose copies were already absent: the idempotent delete absorbs the 404', async () => {
    const createSpy = vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const deleteSpy = vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    // What `HomeserverService.deleteIdempotent` does with a 404: resolves as if the copy had been deleted.
    const deleteIdempotent = vi.spyOn(HomeserverService, 'deleteIdempotent').mockResolvedValue(undefined);

    await expect(UserApplication.commitFollow(unfollow)).resolves.toBeUndefined();

    expect(deleteIdempotent).toHaveBeenCalledTimes(2);
    expect(deleteSpy).toHaveBeenCalledOnce();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('still rolls back an unfollow when a NOT_FOUND error reaches it, which the service did not absorb', async () => {
    vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    const createSpy = vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const homeserverError = Err.client(ClientErrorCode.NOT_FOUND, 'Absent', {
      service: ErrorService.Homeserver,
      operation: 'delete',
    });
    vi.spyOn(HomeserverService, 'deleteIdempotent').mockRejectedValue(homeserverError);

    await expect(UserApplication.commitFollow(unfollow)).rejects.toBe(homeserverError);

    expect(createSpy).toHaveBeenCalledExactlyOnceWith({ follower, followee });
  });

  it('still rolls back a follow when the PUT fails with 404', async () => {
    vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const deleteSpy = vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    const homeserverError = Err.client(ClientErrorCode.NOT_FOUND, 'Absent', {
      service: ErrorService.Homeserver,
      operation: 'putBlob',
      context: { statusCode: HttpStatusCode.NOT_FOUND },
    });
    vi.spyOn(HomeserverService, 'putBlob').mockRejectedValue(homeserverError);

    await expect(UserApplication.commitFollow(put)).rejects.toBe(homeserverError);

    expect(deleteSpy).toHaveBeenCalledExactlyOnceWith({ follower, followee });
  });

  it('logs a non-AppError rollback failure and still rethrows the original error', async () => {
    vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const rollbackError = new Error('rollback-fail');
    vi.spyOn(LocalFollowService, 'delete').mockRejectedValue(rollbackError);
    const homeserverError = homeserverFailure();
    vi.spyOn(HomeserverService, 'putBlob').mockRejectedValue(homeserverError);
    const loggerSpy = vi.spyOn(Logger, 'error').mockImplementation(() => {});

    await expect(UserApplication.commitFollow(put)).rejects.toBe(homeserverError);

    expect(loggerSpy).toHaveBeenCalledExactlyOnceWith(
      'Failed to rollback local follow write',
      expect.objectContaining({ eventType: HttpMethod.PUT, follower, followee, rollbackError }),
    );
  });

  it('logs a non-AppError unfollow rollback failure and still rethrows the original error', async () => {
    vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    const rollbackError = new Error('rollback-fail');
    vi.spyOn(LocalFollowService, 'create').mockRejectedValue(rollbackError);
    const homeserverError = homeserverFailure();
    vi.spyOn(HomeserverService, 'deleteIdempotent').mockRejectedValue(homeserverError);
    const loggerSpy = vi.spyOn(Logger, 'error').mockImplementation(() => {});

    await expect(UserApplication.commitFollow(unfollow)).rejects.toBe(homeserverError);

    expect(loggerSpy).toHaveBeenCalledExactlyOnceWith(
      'Failed to rollback local follow write',
      expect.objectContaining({ eventType: HttpMethod.DELETE, follower, followee, rollbackError }),
    );
  });

  it('does not log an AppError rollback failure again and still rethrows the original error', async () => {
    vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    // Built before the spy: the factory already logged this failure once when it was created.
    const rollbackError = Err.database(DatabaseErrorCode.WRITE_FAILED, 'rollback-fail', {
      service: ErrorService.Local,
      operation: 'createFollow',
    });
    vi.spyOn(LocalFollowService, 'create').mockRejectedValue(rollbackError);
    const homeserverError = homeserverFailure();
    vi.spyOn(HomeserverService, 'deleteIdempotent').mockRejectedValue(homeserverError);
    const loggerSpy = vi.spyOn(Logger, 'error').mockImplementation(() => {});

    await expect(UserApplication.commitFollow(unfollow)).rejects.toBe(homeserverError);

    expect(loggerSpy).not.toHaveBeenCalled();
  });

  it('skips the rollback when the session was torn down during the request', async () => {
    const controller = new AbortController();
    const createSpy = vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const deleteSpy = vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    const homeserverError = homeserverFailure();
    vi.spyOn(HomeserverService, 'putBlob').mockImplementation(async () => {
      controller.abort();
      throw homeserverError;
    });

    await expect(UserApplication.commitFollow({ ...put, signal: controller.signal })).rejects.toBe(homeserverError);

    expect(createSpy).toHaveBeenCalledOnce();
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('skips the unfollow rollback when the session was torn down during the request', async () => {
    const controller = new AbortController();
    const createSpy = vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const deleteSpy = vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    const homeserverError = homeserverFailure();
    vi.spyOn(HomeserverService, 'deleteIdempotent').mockImplementation(async () => {
      controller.abort();
      throw homeserverError;
    });

    await expect(UserApplication.commitFollow({ ...unfollow, signal: controller.signal })).rejects.toBe(
      homeserverError,
    );

    expect(deleteSpy).toHaveBeenCalledOnce();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('normalizes an unknown homeserver failure once after rolling back', async () => {
    vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const deleteSpy = vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    const rawError = new Error('homeserver-fail');
    vi.spyOn(HomeserverService, 'putBlob').mockRejectedValue(rawError);

    await expect(UserApplication.commitFollow(put)).rejects.toMatchObject({
      name: 'AppError',
      code: ServerErrorCode.UNKNOWN_ERROR,
      service: ErrorService.Homeserver,
      operation: 'commitFollow',
      cause: rawError,
    });

    expect(deleteSpy).toHaveBeenCalledExactlyOnceWith({ follower, followee });
  });

  it('runs overlapping commits for one pair in order so an older failed sync cannot undo a newer one', async () => {
    const createSpy = vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const deleteSpy = vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    const homeserverError = homeserverFailure();
    let rejectFirst!: (error: unknown) => void;
    const firstRequest = new Promise<never>((_, reject) => {
      rejectFirst = reject;
    });
    const putBlob = vi
      .spyOn(HomeserverService, 'putBlob')
      .mockImplementationOnce(() => firstRequest)
      .mockResolvedValueOnce(undefined);

    const first = UserApplication.commitFollow(put);
    const second = UserApplication.commitFollow(put);
    await vi.waitFor(() => expect(putBlob).toHaveBeenCalledOnce());

    // The second commit waits: no local write while the first sync is still in flight.
    expect(createSpy).toHaveBeenCalledOnce();

    rejectFirst(homeserverError);
    await expect(first).rejects.toBe(homeserverError);
    await expect(second).resolves.toBeUndefined();

    expect(deleteSpy).toHaveBeenCalledOnce();
    expect(createSpy).toHaveBeenCalledTimes(2);
    expect(deleteSpy.mock.invocationCallOrder[0]).toBeLessThan(createSpy.mock.invocationCallOrder[1]);
    expect(putBlob).toHaveBeenCalledTimes(2);
  });

  it('does not make commits for different pairs wait on each other', async () => {
    const otherFollowee = fakeOwner(3);
    const other = FollowNormalizer.to({ follower, followee: otherFollowee });
    const createSpy = vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    const homeserverError = homeserverFailure();
    let rejectFirst!: (error: unknown) => void;
    const firstRequest = new Promise<never>((_, reject) => {
      rejectFirst = reject;
    });
    vi.spyOn(HomeserverService, 'putBlob')
      .mockImplementationOnce(() => firstRequest)
      .mockResolvedValueOnce(undefined);

    const first = UserApplication.commitFollow(put);
    const otherCommit = UserApplication.commitFollow({
      eventType: HttpMethod.PUT,
      followUrl: other.url,
      followBody: other.body,
      follower,
      followee: otherFollowee,
    });

    await expect(otherCommit).resolves.toBeUndefined();
    expect(createSpy).toHaveBeenCalledWith({ follower, followee: otherFollowee });

    rejectFirst(homeserverError);
    await expect(first).rejects.toBe(homeserverError);
  });

  it('invalidates follow stream queries on follow, unfollow, and rollback', async () => {
    vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    const invalidateSpy = vi.spyOn(NexusUserStreamService, 'invalidateFollowStreams');
    vi.spyOn(HomeserverService, 'putBlob').mockResolvedValueOnce(undefined).mockRejectedValueOnce(homeserverFailure());
    vi.spyOn(HomeserverService, 'deleteIdempotent').mockResolvedValue(undefined);

    await UserApplication.commitFollow(put);
    expect(invalidateSpy).toHaveBeenCalledWith({ follower, followee });
    expect(invalidateSpy).toHaveBeenCalledTimes(2);

    invalidateSpy.mockClear();
    await UserApplication.commitFollow(unfollow);
    expect(invalidateSpy).toHaveBeenCalledWith({ follower, followee });
    expect(invalidateSpy).toHaveBeenCalledTimes(2);

    invalidateSpy.mockClear();
    await expect(UserApplication.commitFollow(put)).rejects.toThrow();
    expect(invalidateSpy).toHaveBeenCalledWith({ follower, followee });
    expect(invalidateSpy).toHaveBeenCalledTimes(2);
  });
});

describe('UserApplication.commitFollow - Dexie', () => {
  const follower = fakeOwner(1);
  const followee = fakeOwner(2);
  const built = FollowNormalizer.to({ follower, followee });
  const emptyCounts: NexusUserCounts = {
    tagged: 0,
    tags: 0,
    unique_tags: 0,
    posts: 0,
    replies: 0,
    following: 0,
    followers: 0,
    friends: 0,
    collections: 0,
    bookmarks: 0,
  };
  const homeserverFailure = () =>
    Err.server(ServerErrorCode.SERVICE_UNAVAILABLE, 'homeserver-down', {
      service: ErrorService.Homeserver,
      operation: 'request',
    });
  const commit = (eventType: HttpMethod.PUT | HttpMethod.DELETE) =>
    UserApplication.commitFollow(
      eventType === HttpMethod.PUT
        ? { eventType, followUrl: built.url, followBody: built.body, follower, followee }
        : { eventType, deleteUrls: FollowNormalizer.toDeleteUrls({ follower, followee }), follower, followee },
    );
  const nexusFollowee = (relationship: NexusUser['relationship']): NexusUser => ({
    details: { id: followee, name: 'Followee', bio: '', links: null, status: null, image: null, indexed_at: 1 },
    counts: { ...emptyCounts, followers: 1 },
    tags: [],
    relationship,
  });

  const seedCounts = (counts: { follower?: Partial<NexusUserCounts>; followee?: Partial<NexusUserCounts> }) =>
    db.transaction('rw', [UserCountsModel.table], () =>
      UserCountsModel.table.bulkPut([
        UserCountsModel.toSchema([follower, { ...emptyCounts, ...counts.follower }]),
        UserCountsModel.toSchema([followee, { ...emptyCounts, ...counts.followee }]),
      ]),
    );

  const readState = async () => {
    const [relationship, followerCounts, followeeCounts, ttl, followingStream] = await Promise.all([
      UserRelationshipsModel.table.get(followee),
      UserCountsModel.table.get(follower),
      UserCountsModel.table.get(followee),
      UserTtlModel.table.get(followee),
      UserStreamModel.table.get(`${follower}:${UserStreamReach.FOLLOWING}`),
    ]);
    return {
      following: relationship?.following ?? null,
      followerCounts: { following: followerCounts?.following, friends: followerCounts?.friends },
      followeeCounts: { followers: followeeCounts?.followers, friends: followeeCounts?.friends },
      ttl: ttl?.lastUpdatedAt ?? null,
      inFollowingStream: (followingStream?.stream ?? []).includes(followee),
    };
  };

  beforeEach(async () => {
    nexusQueryClient.clear();
    userStreamMutationRegistry.reset();
    await db.initialize();
    await db.transaction(
      'rw',
      [
        UserCountsModel.table,
        UserConnectionsModel.table,
        UserRelationshipsModel.table,
        UserTtlModel.table,
        UserStreamModel.table,
      ],
      async () => {
        await Promise.all([
          UserCountsModel.table.clear(),
          UserConnectionsModel.table.clear(),
          UserRelationshipsModel.table.clear(),
          UserTtlModel.table.clear(),
          UserStreamModel.table.clear(),
        ]);
      },
    );
    await seedCounts({});
  });

  afterEach(() => {
    nexusQueryClient.clear();
    userStreamMutationRegistry.reset();
  });

  it('a failed follow restores the relationship, counts, friendship and following stream', async () => {
    await UserRelationshipsModel.table.put({ id: followee, following: false, followed_by: true });
    const homeserverError = homeserverFailure();
    vi.spyOn(HomeserverService, 'putBlob').mockRejectedValue(homeserverError);
    const startedAt = Date.now();

    await expect(commit(HttpMethod.PUT)).rejects.toBe(homeserverError);

    const state = await readState();
    expect(state).toMatchObject({
      following: false,
      followerCounts: { following: 0, friends: 0 },
      followeeCounts: { followers: 0, friends: 0 },
      inFollowingStream: false,
    });
    expect(state.ttl).toBeGreaterThanOrEqual(startedAt);
  });

  it('a failed unfollow restores the relationship, counts, friendship and following stream', async () => {
    await UserRelationshipsModel.table.put({ id: followee, following: false, followed_by: true });
    await LocalFollowService.create({ follower, followee });
    const homeserverError = homeserverFailure();
    vi.spyOn(HomeserverService, 'deleteIdempotent').mockRejectedValue(homeserverError);
    const startedAt = Date.now();

    await expect(commit(HttpMethod.DELETE)).rejects.toBe(homeserverError);

    const state = await readState();
    expect(state).toMatchObject({
      following: true,
      followerCounts: { following: 1, friends: 1 },
      followeeCounts: { followers: 1, friends: 1 },
      inFollowingStream: true,
    });
    expect(state.ttl).toBeGreaterThanOrEqual(startedAt);
  });

  it('a failed follow that was already in place locally leaves it untouched', async () => {
    await UserRelationshipsModel.table.put({ id: followee, following: true, followed_by: false });
    await seedCounts({ follower: { following: 5 }, followee: { followers: 5 } });
    const homeserverError = homeserverFailure();
    vi.spyOn(HomeserverService, 'putBlob').mockRejectedValue(homeserverError);

    await expect(commit(HttpMethod.PUT)).rejects.toBe(homeserverError);

    await expect(readState()).resolves.toMatchObject({
      following: true,
      followerCounts: { following: 5 },
      followeeCounts: { followers: 5 },
    });
  });

  it('a successful follow survives a queued duplicate whose sync fails', async () => {
    const homeserverError = homeserverFailure();
    let resolveFirst!: () => void;
    const firstRequest = new Promise<never>((resolve) => {
      resolveFirst = () => resolve(undefined as never);
    });
    const putBlob = vi
      .spyOn(HomeserverService, 'putBlob')
      .mockImplementationOnce(() => firstRequest)
      .mockRejectedValueOnce(homeserverError);

    const first = commit(HttpMethod.PUT);
    const second = commit(HttpMethod.PUT);
    await vi.waitFor(() => expect(putBlob).toHaveBeenCalledOnce());
    resolveFirst();

    await expect(first).resolves.toBeUndefined();
    await expect(second).rejects.toBe(homeserverError);

    await expect(readState()).resolves.toMatchObject({
      following: true,
      followerCounts: { following: 1 },
      followeeCounts: { followers: 1 },
      inFollowingStream: true,
    });
  });

  it('a Nexus response started before the rollback cannot overwrite the rolled-back relationship', async () => {
    const homeserverError = homeserverFailure();
    vi.spyOn(HomeserverService, 'putBlob').mockRejectedValue(homeserverError);
    const fetchStartedAt = Date.now();

    await expect(commit(HttpMethod.PUT)).rejects.toBe(homeserverError);
    await LocalStreamUsersService.persistUsers([nexusFollowee({ following: true, followed_by: false })], {
      viewerId: follower,
      fetchStartedAt,
    });

    await expect(readState()).resolves.toMatchObject({ following: false });
  });

  it('unfollow invalidates the cached Nexus following query so a remount within staleTime does not resurrect the ID (#3268)', async () => {
    vi.spyOn(HomeserverService, 'putBlob').mockResolvedValue(undefined);
    vi.spyOn(HomeserverService, 'deleteIdempotent').mockResolvedValue(undefined);

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify([followee])))
      .mockResolvedValueOnce(new Response(JSON.stringify([])));

    const streamId = `${follower}:${UserStreamReach.FOLLOWING}` as const;

    // 1. Follow and read the Following stream: caches [followee] in nexusQueryClient (20 s staleTime) and Dexie.
    await commit(HttpMethod.PUT);
    const initialSlice = await UserStreamApplication.getOrFetchStreamSlice({
      streamId,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });
    expect(initialSlice.nextPageIds).toEqual([followee]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // 2. Unfollow: removes followee from Dexie and invalidates the cached Nexus stream query.
    await commit(HttpMethod.DELETE);
    expect((await UserStreamModel.table.get(streamId))?.stream).toEqual([]);

    // 3. Remount within the 20 s staleTime window: must hit Nexus instead of returning the stale cached page.
    const remountSlice = await UserStreamApplication.getOrFetchStreamSlice({
      streamId,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(remountSlice.nextPageIds).toEqual([]);
    expect((await UserStreamModel.table.get(streamId))?.stream).toEqual([]);
  });

  it('follow invalidates cached empty Nexus queries for following, followers, and friends streams', async () => {
    vi.spyOn(HomeserverService, 'putBlob').mockResolvedValue(undefined);

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify([])))
      .mockResolvedValueOnce(new Response(JSON.stringify([])))
      .mockResolvedValueOnce(new Response(JSON.stringify([])))
      .mockResolvedValueOnce(new Response(JSON.stringify([followee])))
      .mockResolvedValueOnce(new Response(JSON.stringify([follower])))
      .mockResolvedValueOnce(new Response(JSON.stringify([followee])));

    const followingStream = `${follower}:${UserStreamReach.FOLLOWING}` as const;
    const followersStream = `${followee}:${UserStreamReach.FOLLOWERS}` as const;
    const friendsStream = `${follower}:${UserStreamReach.FRIENDS}` as const;

    // Prime the 20 s Nexus query cache with empty responses before following.
    await UserStreamApplication.getOrFetchStreamSlice({
      streamId: followingStream,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });
    await UserStreamApplication.getOrFetchStreamSlice({
      streamId: followersStream,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });
    await UserStreamApplication.getOrFetchStreamSlice({
      streamId: friendsStream,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    await commit(HttpMethod.PUT);

    const [followingAfter, followersAfter, friendsAfter] = await Promise.all([
      UserStreamApplication.getOrFetchStreamSlice({
        streamId: followingStream,
        skip: 0,
        limit: 20,
        viewerId: follower,
      }),
      UserStreamApplication.getOrFetchStreamSlice({
        streamId: followersStream,
        skip: 0,
        limit: 20,
        viewerId: follower,
      }),
      UserStreamApplication.getOrFetchStreamSlice({
        streamId: friendsStream,
        skip: 0,
        limit: 20,
        viewerId: follower,
      }),
    ]);

    expect(fetchSpy).toHaveBeenCalledTimes(6);
    expect(followingAfter.nextPageIds).toEqual([followee]);
    expect(followersAfter.nextPageIds).toEqual([follower]);
    expect(friendsAfter.nextPageIds).toEqual([followee]);
  });

  it('follow followed by a remount before Nexus indexes the follow keeps the new user in the list and Dexie', async () => {
    vi.spyOn(HomeserverService, 'putBlob').mockResolvedValue(undefined);
    await UserRelationshipsModel.table.put({ id: followee, following: false, followed_by: true });
    const existingFollow = 'existing-follow' as Pubky;

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      // Page 1 remounts before Nexus has indexed `follow.put`
      .mockResolvedValueOnce(new Response(JSON.stringify([existingFollow])))
      .mockResolvedValueOnce(new Response(JSON.stringify([])))
      .mockResolvedValueOnce(new Response(JSON.stringify([])))
      // Subsequent fetch once Nexus has indexed the follow
      .mockResolvedValueOnce(new Response(JSON.stringify([followee, existingFollow])));

    const followingStream = `${follower}:${UserStreamReach.FOLLOWING}` as const;
    const followersStream = `${followee}:${UserStreamReach.FOLLOWERS}` as const;
    const friendsStream = `${follower}:${UserStreamReach.FRIENDS}` as const;

    await commit(HttpMethod.PUT);

    const [followingBeforeIndex, followersBeforeIndex, friendsBeforeIndex] = await Promise.all([
      UserStreamApplication.getOrFetchStreamSlice({
        streamId: followingStream,
        skip: 0,
        limit: 20,
        viewerId: follower,
      }),
      UserStreamApplication.getOrFetchStreamSlice({
        streamId: followersStream,
        skip: 0,
        limit: 20,
        viewerId: follower,
      }),
      UserStreamApplication.getOrFetchStreamSlice({
        streamId: friendsStream,
        skip: 0,
        limit: 20,
        viewerId: follower,
      }),
    ]);

    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(followingBeforeIndex.nextPageIds).toEqual([followee, existingFollow]);
    expect((await UserStreamModel.table.get(followingStream))?.stream).toEqual([followee, existingFollow]);
    expect(followersBeforeIndex.nextPageIds).toEqual([follower]);
    expect((await UserStreamModel.table.get(followersStream))?.stream).toEqual([follower]);
    expect(friendsBeforeIndex.nextPageIds).toEqual([followee]);
    expect((await UserStreamModel.table.get(friendsStream))?.stream).toEqual([followee]);

    // Once Nexus catches up and includes followee, there are no duplicates and the pending intent retires.
    nexusQueryClient.clear();
    const followingAfterIndex = await UserStreamApplication.getOrFetchStreamSlice({
      streamId: followingStream,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });
    expect(followingAfterIndex.nextPageIds).toEqual([followee, existingFollow]);
    expect((await UserStreamModel.table.get(followingStream))?.stream).toEqual([followee, existingFollow]);
  });

  it('unfollow followed by a remount before Nexus indexes the unfollow keeps the user removed', async () => {
    vi.spyOn(HomeserverService, 'putBlob').mockResolvedValue(undefined);
    vi.spyOn(HomeserverService, 'deleteIdempotent').mockResolvedValue(undefined);

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      // Initial fetch after follow
      .mockResolvedValueOnce(new Response(JSON.stringify([followee])))
      // Remount after unfollow before Nexus has indexed `follow.delete`
      .mockResolvedValueOnce(new Response(JSON.stringify([followee])))
      // Later remount once Nexus has indexed `follow.delete`
      .mockResolvedValueOnce(new Response(JSON.stringify([])));

    const followingStream = `${follower}:${UserStreamReach.FOLLOWING}` as const;

    await commit(HttpMethod.PUT);
    await UserStreamApplication.getOrFetchStreamSlice({
      streamId: followingStream,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });

    await commit(HttpMethod.DELETE);

    const remountBeforeIndex = await UserStreamApplication.getOrFetchStreamSlice({
      streamId: followingStream,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });
    expect(remountBeforeIndex.nextPageIds).toEqual([]);
    expect((await UserStreamModel.table.get(followingStream))?.stream).toEqual([]);

    nexusQueryClient.clear();
    const remountAfterIndex = await UserStreamApplication.getOrFetchStreamSlice({
      streamId: followingStream,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(remountAfterIndex.nextPageIds).toEqual([]);
    expect((await UserStreamModel.table.get(followingStream))?.stream).toEqual([]);
  });

  it('a rolled-back follow does not keep the followee alive on the next Nexus fetch', async () => {
    const homeserverError = homeserverFailure();
    vi.spyOn(HomeserverService, 'putBlob').mockRejectedValue(homeserverError);
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify([])));

    const followingStream = `${follower}:${UserStreamReach.FOLLOWING}` as const;

    await expect(commit(HttpMethod.PUT)).rejects.toBe(homeserverError);

    const sliceAfterRollback = await UserStreamApplication.getOrFetchStreamSlice({
      streamId: followingStream,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });

    expect(sliceAfterRollback.nextPageIds).toEqual([]);
    expect((await UserStreamModel.table.get(followingStream))?.stream).toEqual([]);
  });

  it('an in-flight stream fetch started before an unfollow cannot resurrect the unfollowed ID in Dexie', async () => {
    vi.spyOn(HomeserverService, 'deleteIdempotent').mockResolvedValue(undefined);
    await UserRelationshipsModel.table.put({ id: followee, following: true, followed_by: true });
    await LocalStreamUsersService.upsert({
      streamId: `${follower}:${UserStreamReach.FOLLOWING}`,
      stream: [followee],
    });
    await LocalStreamUsersService.upsert({
      streamId: `${followee}:${UserStreamReach.FOLLOWERS}`,
      stream: [follower],
    });
    await LocalStreamUsersService.upsert({
      streamId: `${follower}:${UserStreamReach.FRIENDS}`,
      stream: [followee],
    });

    const preUnfollowFollowing = Promise.withResolvers<Response>();
    const preUnfollowFollowers = Promise.withResolvers<Response>();
    const preUnfollowFriends = Promise.withResolvers<Response>();

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockReturnValueOnce(preUnfollowFollowing.promise)
      .mockReturnValueOnce(preUnfollowFollowers.promise)
      .mockReturnValueOnce(preUnfollowFriends.promise)
      .mockResolvedValueOnce(new Response(JSON.stringify([])));

    const followingStream = `${follower}:${UserStreamReach.FOLLOWING}` as const;
    const followersStream = `${followee}:${UserStreamReach.FOLLOWERS}` as const;
    const friendsStream = `${follower}:${UserStreamReach.FRIENDS}` as const;

    // 1. Start stream fetches BEFORE the unfollow happens.
    const inFlightFollowing = UserStreamApplication.getOrFetchStreamSlice({
      streamId: followingStream,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });
    const inFlightFollowers = UserStreamApplication.getOrFetchStreamSlice({
      streamId: followersStream,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });
    const inFlightFriends = UserStreamApplication.getOrFetchStreamSlice({
      streamId: friendsStream,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });

    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(3));

    // 2. Unfollow while those three requests are still in flight.
    await commit(HttpMethod.DELETE);

    expect((await UserStreamModel.table.get(followingStream))?.stream).toEqual([]);
    expect((await UserStreamModel.table.get(followersStream))?.stream).toEqual([]);
    expect((await UserStreamModel.table.get(friendsStream))?.stream).toEqual([]);

    // 3. A post-unfollow remount while the pre-unfollow request is still pending must wait and refetch.
    const postUnfollowRemount = UserStreamApplication.getOrFetchStreamSlice({
      streamId: followingStream,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });

    // 4. Stale pre-unfollow responses settle with the old IDs still present.
    preUnfollowFollowing.resolve(new Response(JSON.stringify([followee])));
    preUnfollowFollowers.resolve(new Response(JSON.stringify([follower])));
    preUnfollowFriends.resolve(new Response(JSON.stringify([followee])));

    const [followingRes, followersRes, friendsRes, remountRes] = await Promise.all([
      inFlightFollowing,
      inFlightFollowers,
      inFlightFriends,
      postUnfollowRemount,
    ]);

    expect(fetchSpy).toHaveBeenCalledTimes(4);
    expect(followingRes.nextPageIds).toEqual([]);
    expect(followersRes.nextPageIds).toEqual([]);
    expect(friendsRes.nextPageIds).toEqual([]);
    expect(remountRes.nextPageIds).toEqual([]);
    expect((await UserStreamModel.table.get(followingStream))?.stream).toEqual([]);
    expect((await UserStreamModel.table.get(followersStream))?.stream).toEqual([]);
    expect((await UserStreamModel.table.get(friendsStream))?.stream).toEqual([]);
  });

  it('an in-flight stream fetch started before a follow cannot overwrite the new follow in Dexie', async () => {
    vi.spyOn(HomeserverService, 'putBlob').mockResolvedValue(undefined);
    const preFollowFollowing = Promise.withResolvers<Response>();
    const preFollowFriends = Promise.withResolvers<Response>();

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockReturnValueOnce(preFollowFollowing.promise)
      .mockReturnValueOnce(preFollowFriends.promise);

    const followingStream = `${follower}:${UserStreamReach.FOLLOWING}` as const;
    const friendsStream = `${follower}:${UserStreamReach.FRIENDS}` as const;

    const inFlightFollowing = UserStreamApplication.getOrFetchStreamSlice({
      streamId: followingStream,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });
    const inFlightFriends = UserStreamApplication.getOrFetchStreamSlice({
      streamId: friendsStream,
      skip: 0,
      limit: 20,
      viewerId: follower,
    });

    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));

    // Follow while both requests are still in flight (even without cached followed_by).
    await commit(HttpMethod.PUT);
    expect((await UserStreamModel.table.get(followingStream))?.stream).toEqual([followee]);

    // Pre-follow empty responses settle after the follow write.
    preFollowFollowing.resolve(new Response(JSON.stringify([])));
    preFollowFriends.resolve(new Response(JSON.stringify([])));

    const [followingRes, friendsRes] = await Promise.all([inFlightFollowing, inFlightFriends]);

    expect(followingRes.nextPageIds).toEqual([followee]);
    expect(friendsRes.nextPageIds).toEqual([]);
    expect((await UserStreamModel.table.get(followingStream))?.stream).toEqual([followee]);
    expect(await UserStreamModel.table.get(friendsStream)).toBeUndefined();
  });
});

describe('UserApplication.ensureModerationFollow', () => {
  withFrozenSpecClock();
  const follower = '5a1diz4pghi47ywdfyfzpit5f3bdomzt4pugpbmq4rngdd4iub4y' as Pubky;
  const moderationId = 'euwmq57zefw5ynnkhh37b3gcmhs7g3cptdbw1doaxj1pbmzp3wro' as Pubky;
  const previousModerationId = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo' as Pubky;
  const followUrl = buildUri(follower, 'follow', moderationId);
  /** The follow the application builds under the frozen clock: the same bytes it PUTs. */
  let built: ReturnType<typeof FollowNormalizer.to>;

  beforeEach(() => {
    built = FollowNormalizer.to({ follower, followee: moderationId });
  });

  it('probes and writes the v1 follow path only', () => {
    expect(followUrl).toBe(`pubky://${follower}/pub/social/v1/follows/${moderationId}.json`);
    expect(built.url).toBe(followUrl);
  });

  it('skips all work when moderation is disabled', async () => {
    const normalize = vi.spyOn(FollowNormalizer, 'to');
    const exists = vi.spyOn(HomeserverService, 'exists');
    const putBlob = vi.spyOn(HomeserverService, 'putBlob');
    const localCreate = vi.spyOn(LocalFollowService, 'create');

    await UserApplication.ensureModerationFollow({ follower, moderationId: undefined });

    expect(normalize).not.toHaveBeenCalled();
    expect(exists).not.toHaveBeenCalled();
    expect(putBlob).not.toHaveBeenCalled();
    expect(localCreate).not.toHaveBeenCalled();
  });

  it('skips all work instead of following the signed-in account', async () => {
    const normalize = vi.spyOn(FollowNormalizer, 'to');
    const exists = vi.spyOn(HomeserverService, 'exists');
    const putBlob = vi.spyOn(HomeserverService, 'putBlob');
    const localCreate = vi.spyOn(LocalFollowService, 'create');

    await UserApplication.ensureModerationFollow({ follower, moderationId: follower });

    expect(normalize).not.toHaveBeenCalled();
    expect(exists).not.toHaveBeenCalled();
    expect(putBlob).not.toHaveBeenCalled();
    expect(localCreate).not.toHaveBeenCalled();
  });

  it('skips all work when the bootstrap task was already cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    const normalize = vi.spyOn(FollowNormalizer, 'to');
    const exists = vi.spyOn(HomeserverService, 'exists');

    await UserApplication.ensureModerationFollow({ follower, moderationId, signal: controller.signal });

    expect(normalize).not.toHaveBeenCalled();
    expect(exists).not.toHaveBeenCalled();
  });

  it('skips all work when settings already record the current moderation bot', async () => {
    const normalize = vi.spyOn(FollowNormalizer, 'to');
    const exists = vi.spyOn(HomeserverService, 'exists');
    const putBlob = vi.spyOn(HomeserverService, 'putBlob');
    const localCreate = vi.spyOn(LocalFollowService, 'create');

    const result = await UserApplication.ensureModerationFollow({
      follower,
      moderationId,
      moderationBot: moderationId,
    });

    expect(result).toBeUndefined();
    expect(exists).not.toHaveBeenCalled();
    expect(normalize).not.toHaveBeenCalled();
    expect(putBlob).not.toHaveBeenCalled();
    expect(localCreate).not.toHaveBeenCalled();
  });

  it.each([undefined, previousModerationId])(
    'returns the configured bot when the canonical v1 follow already exists for state %s',
    async (moderationBot) => {
      const localCreate = vi.spyOn(LocalFollowService, 'create');
      const exists = vi.spyOn(HomeserverService, 'exists').mockResolvedValue(true);
      const putBlob = vi.spyOn(HomeserverService, 'putBlob');

      const result = await UserApplication.ensureModerationFollow({ follower, moderationId, moderationBot });

      expect(result).toBe(moderationId);
      expect(exists).toHaveBeenCalledExactlyOnceWith(followUrl);
      expect(putBlob).not.toHaveBeenCalled();
      expect(localCreate).not.toHaveBeenCalled();
    },
  );

  it('creates the local and remote follow, then returns the configured bot', async () => {
    const events: string[] = [];
    const localCreate = vi.spyOn(LocalFollowService, 'create').mockImplementation(() => {
      events.push('local-follow');
      return Promise.resolve(true);
    });
    const exists = vi.spyOn(HomeserverService, 'exists').mockImplementation((url) => {
      events.push(`${HttpMethod.GET}:${url}`);
      return Promise.resolve(false);
    });
    const putBlob = vi.spyOn(HomeserverService, 'putBlob').mockImplementation(({ url }) => {
      events.push(`${HttpMethod.PUT}:${url}`);
      return Promise.resolve(undefined);
    });

    const result = await UserApplication.ensureModerationFollow({ follower, moderationId });

    expect(events).toEqual([`${HttpMethod.GET}:${followUrl}`, 'local-follow', `${HttpMethod.PUT}:${followUrl}`]);
    expect(result).toBe(moderationId);
    expect(localCreate).toHaveBeenCalledWith({ follower, followee: moderationId });
    expect(exists).toHaveBeenCalledOnce();
    expect(putBlob).toHaveBeenCalledExactlyOnceWith({ url: followUrl, blob: built.body });
  });

  it('stops after the follow probe when the bootstrap task is cancelled', async () => {
    const controller = new AbortController();
    const exists = vi.spyOn(HomeserverService, 'exists').mockImplementation(() => {
      controller.abort();
      return Promise.resolve(false);
    });
    const localCreate = vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const putBlob = vi.spyOn(HomeserverService, 'putBlob');

    const result = await UserApplication.ensureModerationFollow({
      follower,
      moderationId,
      signal: controller.signal,
    });

    expect(result).toBeUndefined();
    expect(exists).toHaveBeenCalledOnce();
    expect(localCreate).not.toHaveBeenCalled();
    expect(putBlob).not.toHaveBeenCalled();
  });

  it('stops between the local and remote follow writes when cancelled', async () => {
    const controller = new AbortController();
    vi.spyOn(HomeserverService, 'exists').mockResolvedValue(false);
    const localCreate = vi.spyOn(LocalFollowService, 'create').mockImplementation(() => {
      controller.abort();
      return Promise.resolve(true);
    });
    const putBlob = vi.spyOn(HomeserverService, 'putBlob');

    await UserApplication.ensureModerationFollow({ follower, moderationId, signal: controller.signal });

    expect(localCreate).toHaveBeenCalledOnce();
    expect(putBlob).not.toHaveBeenCalled();
  });

  it('does not return processed state when cancelled after the remote follow write and retries safely', async () => {
    const controller = new AbortController();
    vi.spyOn(HomeserverService, 'exists').mockResolvedValue(false);
    vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const putBlob = vi.spyOn(HomeserverService, 'putBlob').mockImplementation(({ url }) => {
      if (url === followUrl) controller.abort();
      return Promise.resolve(undefined);
    });

    const cancelledResult = await UserApplication.ensureModerationFollow({
      follower,
      moderationId,
      signal: controller.signal,
    });

    expect(cancelledResult).toBeUndefined();
    expect(putBlob).toHaveBeenCalledExactlyOnceWith({ url: followUrl, blob: built.body });

    vi.mocked(HomeserverService.exists).mockReset().mockResolvedValueOnce(true);
    putBlob.mockReset().mockResolvedValue(undefined);

    const retryResult = await UserApplication.ensureModerationFollow({ follower, moderationId });

    expect(retryResult).toBe(moderationId);
    expect(putBlob).not.toHaveBeenCalled();
  });

  it('rejects a normalized follow resource owned by a different account', async () => {
    const wrongFollowUrl = buildUri(moderationId, 'follow', moderationId);
    vi.spyOn(FollowNormalizer, 'to').mockReturnValue(
      asOpaque<ReturnType<typeof FollowNormalizer.to>>({ ...built, url: wrongFollowUrl }),
    );
    const exists = vi.spyOn(HomeserverService, 'exists').mockResolvedValue(false);
    const putBlob = vi.spyOn(HomeserverService, 'putBlob');
    const localCreate = vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);

    await expect(UserApplication.ensureModerationFollow({ follower, moderationId })).rejects.toMatchObject({
      category: ErrorCategory.Validation,
      code: ValidationErrorCode.INVALID_INPUT,
    });

    expect(exists).not.toHaveBeenCalled();
    expect(localCreate).not.toHaveBeenCalled();
    expect(putBlob).not.toHaveBeenCalled();
  });

  it('aborts without writes when the follow read fails ambiguously', async () => {
    const failure = new AppError({
      category: ErrorCategory.Server,
      code: ServerErrorCode.SERVICE_UNAVAILABLE,
      message: 'Homeserver unavailable',
      service: ErrorService.Homeserver,
      operation: 'readFollow',
      context: { statusCode: HttpStatusCode.SERVICE_UNAVAILABLE },
    });
    const exists = vi.spyOn(HomeserverService, 'exists').mockRejectedValueOnce(failure);
    const putBlob = vi.spyOn(HomeserverService, 'putBlob');
    const localCreate = vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);

    await expect(UserApplication.ensureModerationFollow({ follower, moderationId })).rejects.toBe(failure);

    expect(exists).toHaveBeenCalledOnce();
    expect(putBlob).not.toHaveBeenCalled();
    expect(localCreate).not.toHaveBeenCalled();
  });

  it('stops before homeserver writes when the local follow fails', async () => {
    const failure = new Error('local follow failed');
    vi.spyOn(LocalFollowService, 'create').mockRejectedValue(failure);
    const exists = vi.spyOn(HomeserverService, 'exists').mockResolvedValue(false);
    const putBlob = vi.spyOn(HomeserverService, 'putBlob');

    await expect(UserApplication.ensureModerationFollow({ follower, moderationId })).rejects.toBe(failure);

    expect(exists).toHaveBeenCalledOnce();
    expect(putBlob).not.toHaveBeenCalled();
  });

  it('propagates a homeserver follow write failure without returning processed state', async () => {
    const failure = Err.server(ServerErrorCode.SERVICE_UNAVAILABLE, 'follow write failed', {
      service: ErrorService.Homeserver,
      operation: 'putBlob',
    });
    vi.spyOn(LocalFollowService, 'create').mockResolvedValue(true);
    const rollback = vi.spyOn(LocalFollowService, 'delete').mockResolvedValue(true);
    vi.spyOn(HomeserverService, 'exists').mockResolvedValue(false);
    const putBlob = vi.spyOn(HomeserverService, 'putBlob').mockRejectedValueOnce(failure);

    await expect(UserApplication.ensureModerationFollow({ follower, moderationId })).rejects.toBe(failure);

    expect(rollback).toHaveBeenCalledExactlyOnceWith({ follower, followee: moderationId });
    expect(putBlob).toHaveBeenCalledExactlyOnceWith({ url: followUrl, blob: built.body });
  });
});

describe('UserApplication.getManyTagsOrFetch', () => {
  const viewerId = 'pubky_viewer' as Pubky;
  const cached = 'pubky_cached' as Pubky;
  const missing = 'pubky_missing' as Pubky;

  it('fetches missing tag windows scoped to the viewer and persists them as that viewer', async () => {
    vi.spyOn(LocalUserTagService, 'getNotPersistedUserTagsInCache').mockResolvedValue([missing]);
    vi.spyOn(LocalTagCacheService, 'captureRevisions').mockResolvedValue(new Map([[missing, null]]));
    const tagsSpy = vi.spyOn(NexusUserService, 'tags').mockResolvedValue([]);
    const upsertSpy = vi.spyOn(LocalUserService, 'upsertTags').mockResolvedValue(undefined);
    const readSpy = vi.spyOn(LocalUserService, 'readBulkTags').mockResolvedValue(new Map());

    await UserApplication.getManyTagsOrFetch({ userIds: [cached, missing], viewerId });

    expect(tagsSpy).toHaveBeenCalledExactlyOnceWith({
      user_id: missing,
      viewer_id: viewerId,
      skip_tags: 0,
      limit_tags: USER_TAGS_PER_PAGE,
    });
    expect(upsertSpy).toHaveBeenCalledExactlyOnceWith(missing, [], expect.objectContaining({ viewerId }));
    expect(readSpy).toHaveBeenCalledWith({ userIds: [cached, missing] });
  });

  it('fetches and stores a viewerless window for guests', async () => {
    vi.spyOn(LocalUserTagService, 'getNotPersistedUserTagsInCache').mockResolvedValue([missing]);
    vi.spyOn(LocalTagCacheService, 'captureRevisions').mockResolvedValue(new Map([[missing, null]]));
    const tagsSpy = vi.spyOn(NexusUserService, 'tags').mockResolvedValue([]);
    const upsertSpy = vi.spyOn(LocalUserService, 'upsertTags').mockResolvedValue(undefined);
    vi.spyOn(LocalUserService, 'readBulkTags').mockResolvedValue(new Map());

    await UserApplication.getManyTagsOrFetch({ userIds: [missing] });

    expect(tagsSpy).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ user_id: missing, viewer_id: undefined }),
    );
    expect(upsertSpy).toHaveBeenCalledExactlyOnceWith(missing, [], expect.objectContaining({ viewerId: undefined }));
  });
});

describe('UserApplication.fetchTaggers', () => {
  const userId = 'pubky_user' as Pubky;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should delegate to NexusUserService with correct params', async () => {
    const mockTaggers: NexusTaggers = { users: [], relationship: false };
    const nexusSpy = vi.spyOn(NexusUserService, 'taggers').mockResolvedValue(mockTaggers);

    const result = await UserApplication.fetchTaggers({
      user_id: userId,
      label: 'rust & wasm',
      skip: 10,
      limit: 5,
    });

    expect(result).toEqual(mockTaggers);
    expect(nexusSpy).toHaveBeenCalledWith({
      user_id: userId,
      label: 'rust & wasm',
      skip: 10,
      limit: 5,
    });
  });

  it('should propagate errors from service layer', async () => {
    vi.spyOn(NexusUserService, 'taggers').mockRejectedValue(new Error('Network error'));

    await expect(
      UserApplication.fetchTaggers({
        user_id: userId,
        label: 'developer',
        skip: 0,
        limit: 10,
      }),
    ).rejects.toThrow('Network error');
  });
});

describe('UserApplication.getOrFetchDetails', () => {
  const userId = 'pubky_user' as Pubky;
  const mockUserDetails: NexusUserDetails = {
    id: userId,
    name: 'Test User',
    bio: 'Test bio',
    image: 'https://example.com/avatar.jpg',
    indexed_at: 1234567890,
    links: [{ title: 'GitHub', url: 'https://github.com/user' }],
    status: 'online',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return user details from local cache when available (local-first)', async () => {
    const localSpy = vi.spyOn(LocalUserService, 'readDetails').mockResolvedValue(mockUserDetails);
    const nexusSpy = vi.spyOn(NexusUserService, 'details').mockResolvedValue(mockUserDetails);
    const upsertSpy = vi.spyOn(LocalProfileService, 'upsertDetails').mockResolvedValue(undefined);

    const result = await UserApplication.getOrFetchDetails({ userId });

    expect(result).toEqual(mockUserDetails);
    expect(localSpy).toHaveBeenCalledWith({ userId });
    expect(nexusSpy).not.toHaveBeenCalled();
    expect(upsertSpy).not.toHaveBeenCalled();
  });

  it('should fetch from Nexus and cache locally when not in local cache', async () => {
    const localSpy = vi
      .spyOn(LocalUserService, 'readDetails')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(mockUserDetails);
    const nexusSpy = vi.spyOn(NexusUserService, 'details').mockResolvedValue(mockUserDetails);
    const upsertSpy = vi.spyOn(LocalProfileService, 'upsertDetails').mockResolvedValue(undefined);

    const result = await UserApplication.getOrFetchDetails({ userId });

    expect(result).toEqual(mockUserDetails);
    expect(localSpy).toHaveBeenCalledTimes(2);
    expect(nexusSpy).toHaveBeenCalledWith({ user_id: userId });
    expect(upsertSpy).toHaveBeenCalledWith(mockUserDetails);
  });

  it('should return null when user not found in local cache or Nexus', async () => {
    const localSpy = vi.spyOn(LocalUserService, 'readDetails').mockResolvedValue(null);
    const nexusSpy = vi.spyOn(NexusUserService, 'details').mockResolvedValue(asInvalid<NexusUserDetails>(undefined));
    const upsertSpy = vi.spyOn(LocalProfileService, 'upsertDetails').mockResolvedValue(undefined);

    const result = await UserApplication.getOrFetchDetails({ userId });

    expect(result).toBeNull();
    expect(localSpy).toHaveBeenCalledTimes(2);
    expect(nexusSpy).toHaveBeenCalledWith({ user_id: userId });
    expect(upsertSpy).toHaveBeenCalledWith(undefined);
  });

  it('should propagate errors from local service', async () => {
    vi.spyOn(LocalUserService, 'readDetails').mockRejectedValue(new Error('Local database error'));
    const nexusSpy = vi.spyOn(NexusUserService, 'details').mockResolvedValue(mockUserDetails);

    await expect(UserApplication.getOrFetchDetails({ userId })).rejects.toThrow('Local database error');

    expect(nexusSpy).not.toHaveBeenCalled();
  });

  it('should propagate errors from Nexus service when local cache is empty', async () => {
    vi.spyOn(LocalUserService, 'readDetails').mockResolvedValue(null);
    vi.spyOn(NexusUserService, 'details').mockRejectedValue(new Error('Network error'));
    const upsertSpy = vi.spyOn(LocalProfileService, 'upsertDetails').mockResolvedValue(undefined);

    await expect(UserApplication.getOrFetchDetails({ userId })).rejects.toThrow('Network error');

    expect(upsertSpy).not.toHaveBeenCalled();
  });

  it('should propagate errors from upsert when caching Nexus data', async () => {
    vi.spyOn(LocalUserService, 'readDetails').mockResolvedValue(null);
    vi.spyOn(NexusUserService, 'details').mockResolvedValue(mockUserDetails);
    vi.spyOn(LocalProfileService, 'upsertDetails').mockRejectedValue(new Error('Cache write error'));

    await expect(UserApplication.getOrFetchDetails({ userId })).rejects.toThrow('Cache write error');
  });
});

describe('UserApplication.fetchDetails', () => {
  const userId = 'pubky_user' as Pubky;
  const mockUserDetails: NexusUserDetails = {
    id: userId,
    name: 'Test User',
    bio: 'Test bio',
    image: 'https://example.com/avatar.jpg',
    indexed_at: 1234567890,
    links: [{ title: 'GitHub', url: 'https://github.com/user' }],
    status: 'online',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should fetch from Nexus, persist, and re-read from local', async () => {
    const nexusSpy = vi.spyOn(NexusUserService, 'details').mockResolvedValue(mockUserDetails);
    const upsertSpy = vi.spyOn(LocalProfileService, 'upsertDetails').mockResolvedValue(undefined);
    const localSpy = vi.spyOn(LocalUserService, 'readDetails').mockResolvedValue(mockUserDetails);

    const result = await UserApplication.fetchDetails({ userId });

    expect(result).toEqual(mockUserDetails);
    expect(nexusSpy).toHaveBeenCalledWith({ user_id: userId });
    expect(upsertSpy).toHaveBeenCalledWith(mockUserDetails);
    expect(localSpy).toHaveBeenCalledTimes(1);
    expect(localSpy).toHaveBeenCalledWith({ userId });
  });

  it('should propagate errors from Nexus service', async () => {
    vi.spyOn(NexusUserService, 'details').mockRejectedValue(new Error('Network error'));
    const upsertSpy = vi.spyOn(LocalProfileService, 'upsertDetails').mockResolvedValue(undefined);

    await expect(UserApplication.fetchDetails({ userId })).rejects.toThrow('Network error');

    expect(upsertSpy).not.toHaveBeenCalled();
  });

  it('should propagate errors from upsert', async () => {
    vi.spyOn(NexusUserService, 'details').mockResolvedValue(mockUserDetails);
    vi.spyOn(LocalProfileService, 'upsertDetails').mockRejectedValue(new Error('Cache write error'));

    await expect(UserApplication.fetchDetails({ userId })).rejects.toThrow('Cache write error');
  });
});

describe('UserApplication.getCounts', () => {
  const userId = 'pubky_user' as Pubky;
  const mockUserCounts: NexusUserCounts = {
    posts: 42,
    replies: 15,
    followers: 100,
    following: 50,
    friends: 25,
    tagged: 10,
    tags: 8,
    unique_tags: 5,
    collections: 0,
    bookmarks: 30,
  };

  const mockCachedCounts = { id: userId, ...mockUserCounts } as UserCountsModel;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return user counts from local cache', async () => {
    const localSpy = vi.spyOn(LocalUserService, 'readCounts').mockResolvedValue(mockCachedCounts);

    const result = await UserApplication.getCounts({ userId });

    expect(result).toEqual(mockCachedCounts);
    expect(localSpy).toHaveBeenCalledWith({ userId });
  });

  it('should return null when user counts not found in local cache (local-only per ADR 0001)', async () => {
    const localSpy = vi.spyOn(LocalUserService, 'readCounts').mockResolvedValue(null);

    const result = await UserApplication.getCounts({ userId });

    expect(result).toBeNull();
    expect(localSpy).toHaveBeenCalledWith({ userId });
  });

  it('should propagate errors from local service', async () => {
    vi.spyOn(LocalUserService, 'readCounts').mockRejectedValue(new Error('Local database error'));

    await expect(UserApplication.getCounts({ userId })).rejects.toThrow('Local database error');
  });
});

describe('UserApplication.getOrFetchCounts', () => {
  const userId = 'pubky_user' as Pubky;
  const mockUserCounts: NexusUserCounts = {
    posts: 42,
    replies: 15,
    followers: 100,
    following: 50,
    friends: 25,
    collections: 0,
    bookmarks: 10,
    tagged: 5,
    tags: 3,
    unique_tags: 2,
  };

  const mockCachedCounts = { id: userId, ...mockUserCounts } as UserCountsModel;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return user counts from local cache when available (local-first)', async () => {
    const localSpy = vi.spyOn(LocalUserService, 'readCounts').mockResolvedValue(mockCachedCounts);
    const nexusSpy = vi.spyOn(NexusUserService, 'counts');

    const result = await UserApplication.getOrFetchCounts({ userId });

    expect(result).toEqual(mockCachedCounts);
    expect(localSpy).toHaveBeenCalledWith({ userId });
    expect(nexusSpy).not.toHaveBeenCalled();
  });

  it('should fetch from Nexus and cache locally when not in local cache', async () => {
    const localSpy = vi.spyOn(LocalUserService, 'readCounts').mockResolvedValue(null);
    const nexusSpy = vi.spyOn(NexusUserService, 'counts').mockResolvedValue(mockUserCounts);
    const upsertSpy = vi.spyOn(LocalProfileService, 'upsertCounts').mockResolvedValue(undefined);

    const result = await UserApplication.getOrFetchCounts({ userId });

    expect(result).toEqual(mockUserCounts);
    expect(localSpy).toHaveBeenCalledWith({ userId });
    expect(nexusSpy).toHaveBeenCalledWith({ user_id: userId });
    expect(upsertSpy).toHaveBeenCalledWith(userId, mockUserCounts);
  });

  it('should return null when Nexus service fails (e.g., user not indexed)', async () => {
    vi.spyOn(LocalUserService, 'readCounts').mockResolvedValue(null);
    vi.spyOn(NexusUserService, 'counts').mockRejectedValue(new Error('Bad Request'));
    const upsertSpy = vi.spyOn(LocalProfileService, 'upsertCounts');

    const result = await UserApplication.getOrFetchCounts({ userId });

    expect(result).toBeNull();
    expect(upsertSpy).not.toHaveBeenCalled();
  });

  it('should propagate errors from local service', async () => {
    vi.spyOn(LocalUserService, 'readCounts').mockRejectedValue(new Error('Local database error'));

    await expect(UserApplication.getOrFetchCounts({ userId })).rejects.toThrow('Local database error');
  });
});

describe('UserApplication.fetchCounts', () => {
  const userId = 'pubky_user' as Pubky;
  const mockUserCounts: NexusUserCounts = {
    posts: 42,
    replies: 15,
    followers: 100,
    following: 50,
    friends: 25,
    collections: 0,
    bookmarks: 10,
    tagged: 5,
    tags: 3,
    unique_tags: 2,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should fetch counts from Nexus and persist', async () => {
    const nexusSpy = vi.spyOn(NexusUserService, 'counts').mockResolvedValue(mockUserCounts);
    const upsertSpy = vi.spyOn(LocalProfileService, 'upsertCounts').mockResolvedValue(undefined);
    const readCountsSpy = vi.spyOn(LocalUserService, 'readCounts');

    const result = await UserApplication.fetchCounts({ userId });

    expect(result).toEqual(mockUserCounts);
    expect(nexusSpy).toHaveBeenCalledWith({ user_id: userId });
    expect(upsertSpy).toHaveBeenCalledWith(userId, mockUserCounts);
    expect(readCountsSpy).not.toHaveBeenCalled();
  });

  it('should return null when Nexus service fails', async () => {
    vi.spyOn(NexusUserService, 'counts').mockRejectedValue(new Error('Bad Request'));
    const upsertSpy = vi.spyOn(LocalProfileService, 'upsertCounts');

    const result = await UserApplication.fetchCounts({ userId });

    expect(result).toBeNull();
    expect(upsertSpy).not.toHaveBeenCalled();
  });
});

describe('UserApplication.getOrFetch', () => {
  const userId = 'pubky_user' as Pubky;
  const viewerId = 'pubky_viewer' as Pubky;
  const mockUserDetails: NexusUserDetails = {
    id: userId,
    name: 'Test User',
    bio: 'Test bio',
    image: 'https://example.com/avatar.jpg',
    indexed_at: 1234567890,
    links: [{ title: 'GitHub', url: 'https://github.com/user' }],
    status: 'online',
  };
  const mockNexusUser: NexusUser = {
    details: mockUserDetails,
    counts: {
      posts: 42,
      replies: 15,
      followers: 100,
      following: 50,
      friends: 25,
      tagged: 10,
      tags: 8,
      unique_tags: 5,
      collections: 0,
      bookmarks: 30,
    },
    tags: [{ label: 'developer', taggers: [], taggers_count: 0, relationship: false }],
    relationship: { following: false, followed_by: false },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(LocalTagCacheService, 'captureRevisions').mockResolvedValue(new Map([[userId, 7]]));
  });

  it('should return user details from local cache when available (local-first)', async () => {
    const localSpy = vi.spyOn(LocalUserService, 'readDetails').mockResolvedValue(mockUserDetails);
    const fetchByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds');
    const persistSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers');

    const result = await UserApplication.getOrFetch({ userId, viewerId });

    expect(result).toEqual(mockUserDetails);
    expect(localSpy).toHaveBeenCalledWith({ userId });
    expect(fetchByIdsSpy).not.toHaveBeenCalled();
    expect(persistSpy).not.toHaveBeenCalled();
  });

  it('should fetch from Nexus batch endpoint and persist when not in local cache', async () => {
    const viewerId = 'pubky_viewer' as Pubky;
    const localSpy = vi
      .spyOn(LocalUserService, 'readDetails')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(mockUserDetails);
    const fetchByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([mockNexusUser]);
    const persistSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers').mockResolvedValue([userId]);

    const result = await UserApplication.getOrFetch({ userId, viewerId });

    expect(result).toEqual(mockUserDetails);
    expect(localSpy).toHaveBeenCalledTimes(2);
    expect(fetchByIdsSpy).toHaveBeenCalledWith({ user_ids: [userId], viewer_id: viewerId });
    expect(LocalTagCacheService.captureRevisions).toHaveBeenCalledWith('user', [userId]);
    expect(LocalTagCacheService.captureRevisions).toHaveBeenCalledBefore(fetchByIdsSpy);
    expect(persistSpy).toHaveBeenCalledWith(
      [mockNexusUser],
      expect.objectContaining({
        revisions: new Map([[userId, 7]]),
        viewerId,
        fetchStartedAt: expect.any(Number),
      }),
    );
  });

  it('should return null when Nexus returns empty array (user not indexed)', async () => {
    vi.spyOn(LocalUserService, 'readDetails').mockResolvedValue(null);
    const fetchByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([]);
    const persistSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers');

    const result = await UserApplication.getOrFetch({ userId });

    expect(result).toBeNull();
    // Guest: no viewer key is sent
    expect(fetchByIdsSpy).toHaveBeenCalledWith({ user_ids: [userId], viewer_id: undefined });
    expect(persistSpy).not.toHaveBeenCalled();
  });

  it('should return null when Nexus fetch fails (graceful degradation)', async () => {
    vi.spyOn(LocalUserService, 'readDetails').mockResolvedValue(null);
    vi.spyOn(NexusUserStreamService, 'fetchByIds').mockRejectedValue(new Error('Network error'));
    const persistSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers');

    const result = await UserApplication.getOrFetch({ userId });

    expect(result).toBeNull();
    expect(persistSpy).not.toHaveBeenCalled();
  });

  it('should propagate errors from local read (not caught)', async () => {
    vi.spyOn(LocalUserService, 'readDetails').mockRejectedValue(new Error('IndexedDB error'));
    const fetchByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds');

    await expect(UserApplication.getOrFetch({ userId })).rejects.toThrow('IndexedDB error');

    expect(fetchByIdsSpy).not.toHaveBeenCalled();
  });

  it('should return null when persist fails (caught by try/catch)', async () => {
    vi.spyOn(LocalUserService, 'readDetails').mockResolvedValue(null);
    vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([mockNexusUser]);
    vi.spyOn(LocalStreamUsersService, 'persistUsers').mockRejectedValue(new Error('Write failed'));

    const result = await UserApplication.getOrFetch({ userId });

    expect(result).toBeNull();
  });

  it('should re-read from local cache after successful persist', async () => {
    const localSpy = vi
      .spyOn(LocalUserService, 'readDetails')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(mockUserDetails);
    vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([mockNexusUser]);
    vi.spyOn(LocalStreamUsersService, 'persistUsers').mockResolvedValue([userId]);

    await UserApplication.getOrFetch({ userId });

    // First call: check local cache (miss). Second call: re-read after persist.
    expect(localSpy).toHaveBeenNthCalledWith(1, { userId });
    expect(localSpy).toHaveBeenNthCalledWith(2, { userId });
  });
});

describe('UserApplication.fetch', () => {
  const userId = 'pubky_user' as Pubky;
  const viewerId = 'pubky_viewer' as Pubky;
  const mockUserDetails: NexusUserDetails = {
    id: userId,
    name: 'Test User',
    bio: 'Test bio',
    image: 'https://example.com/avatar.jpg',
    indexed_at: 1234567890,
    links: [{ title: 'GitHub', url: 'https://github.com/user' }],
    status: 'online',
  };
  const mockNexusUser: NexusUser = {
    details: mockUserDetails,
    counts: {
      posts: 42,
      replies: 15,
      followers: 100,
      following: 50,
      friends: 25,
      tagged: 10,
      tags: 8,
      unique_tags: 5,
      collections: 0,
      bookmarks: 30,
    },
    tags: [{ label: 'developer', taggers: [], taggers_count: 0, relationship: false }],
    relationship: { following: false, followed_by: false },
  };
  const followedNexusUser: NexusUser = {
    ...mockNexusUser,
    relationship: { following: true, followed_by: false },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(LocalTagCacheService, 'captureRevisions').mockResolvedValue(new Map([[userId, 7]]));
  });

  it('should fetch from Nexus batch endpoint and persist', async () => {
    const viewerId = 'pubky_viewer' as Pubky;
    const fetchByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([mockNexusUser]);
    const persistSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers').mockResolvedValue([userId]);
    const localSpy = vi.spyOn(LocalUserService, 'readDetails').mockResolvedValue(mockUserDetails);

    const result = await UserApplication.fetch({ userId, viewerId });

    expect(result).toEqual(mockUserDetails);
    expect(fetchByIdsSpy).toHaveBeenCalledWith({ user_ids: [userId], viewer_id: viewerId });
    expect(LocalTagCacheService.captureRevisions).toHaveBeenCalledWith('user', [userId]);
    expect(LocalTagCacheService.captureRevisions).toHaveBeenCalledBefore(fetchByIdsSpy);
    expect(persistSpy).toHaveBeenCalledWith(
      [mockNexusUser],
      expect.objectContaining({
        revisions: new Map([[userId, 7]]),
        viewerId,
        fetchStartedAt: expect.any(Number),
      }),
    );
    expect(localSpy).toHaveBeenCalledTimes(1);
    expect(localSpy).toHaveBeenCalledWith({ userId });
  });

  it('should send the viewer to Nexus and persist the viewer-relative follow relationship (#1803)', async () => {
    const fetchByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([followedNexusUser]);

    await UserApplication.fetch({ userId, viewerId });

    expect(fetchByIdsSpy.mock.calls[0][0].viewer_id).toBe(viewerId);
    const relationship = await LocalUserService.readRelationships({ userId });
    expect(relationship).toMatchObject({ following: true, followed_by: false });
  });

  it('should not cache a relationship row for a guest fetch (no viewer)', async () => {
    const fetchByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([mockNexusUser]);

    const result = await UserApplication.fetch({ userId, viewerId: undefined });

    expect(fetchByIdsSpy.mock.calls[0][0].viewer_id).toBeUndefined();
    expect(result).toEqual({
      ...mockUserDetails,
      nexusIndexedAt: mockUserDetails.indexed_at,
      social_graph_status: null,
    });
    // Missing row → later signed-in reads are a cache miss and trigger a viewer-aware fetch
    expect(await LocalUserService.readRelationships({ userId })).toBeNull();
  });

  it('should return null when Nexus returns empty array', async () => {
    const fetchByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([]);
    const persistSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers');

    const result = await UserApplication.fetch({ userId, viewerId });

    expect(result).toBeNull();
    expect(fetchByIdsSpy).toHaveBeenCalledWith({ user_ids: [userId], viewer_id: viewerId });
    expect(persistSpy).not.toHaveBeenCalled();
  });

  it('should return null when Nexus fetch fails', async () => {
    vi.spyOn(NexusUserStreamService, 'fetchByIds').mockRejectedValue(new Error('Network error'));
    const persistSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers');

    const result = await UserApplication.fetch({ userId, viewerId });

    expect(result).toBeNull();
    expect(persistSpy).not.toHaveBeenCalled();
  });

  it('should propagate errors from re-read', async () => {
    vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([mockNexusUser]);
    vi.spyOn(LocalStreamUsersService, 'persistUsers').mockResolvedValue([userId]);
    vi.spyOn(LocalUserService, 'readDetails').mockRejectedValue(new Error('IndexedDB error'));

    await expect(UserApplication.fetch({ userId, viewerId })).rejects.toThrow('IndexedDB error');
  });
});

describe('UserApplication.fetch viewer scoping', () => {
  const userId = 'pubky_user' as Pubky;
  const viewerId = 'pubky_viewer' as Pubky;

  beforeEach(() => {
    vi.spyOn(LocalTagCacheService, 'captureRevisions').mockResolvedValue(new Map([[userId, 7]]));
  });

  it('forwards the viewer id so the relationship row is scoped to the viewer', async () => {
    const fetchByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([]);

    await UserApplication.fetch({ userId, viewerId });

    expect(fetchByIdsSpy).toHaveBeenCalledWith({ user_ids: [userId], viewer_id: viewerId });
  });

  it('shares one request and persist between concurrent fetches for the same user and viewer', async () => {
    let resolveFetch: (users: NexusUser[]) => void = () => {};
    const fetchByIdsSpy = vi
      .spyOn(NexusUserStreamService, 'fetchByIds')
      .mockReturnValue(new Promise<NexusUser[]>((resolve) => (resolveFetch = resolve)));
    const persistSpy = vi.spyOn(LocalStreamUsersService, 'persistUsers').mockResolvedValue([userId]);
    vi.spyOn(LocalUserService, 'readDetails').mockResolvedValue(null);

    const first = UserApplication.fetch({ userId, viewerId });
    const second = UserApplication.fetch({ userId, viewerId });
    resolveFetch([]);
    await Promise.all([first, second]);

    expect(fetchByIdsSpy).toHaveBeenCalledTimes(1);
    expect(persistSpy).not.toHaveBeenCalled();

    // Once settled, a later call fetches again
    await UserApplication.fetch({ userId, viewerId });
    expect(fetchByIdsSpy).toHaveBeenCalledTimes(2);
  });

  it('does not share a request between different viewers', async () => {
    const fetchByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([]);

    await Promise.all([UserApplication.fetch({ userId, viewerId }), UserApplication.fetch({ userId })]);

    expect(fetchByIdsSpy).toHaveBeenCalledTimes(2);
  });

  it('getOrFetch forwards the viewer id on a cache miss', async () => {
    vi.spyOn(LocalUserService, 'readDetails').mockResolvedValue(null);
    const fetchByIdsSpy = vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([]);

    await UserApplication.getOrFetch({ userId, viewerId });

    expect(fetchByIdsSpy).toHaveBeenCalledWith({ user_ids: [userId], viewer_id: viewerId });
  });
});

describe('UserApplication.getSocialGraphStatus', () => {
  const userId = 'pubky_user' as Pubky;

  it('should delegate to LocalUserService.readSocialGraphStatus', async () => {
    const readSpy = vi
      .spyOn(LocalUserService, 'readSocialGraphStatus')
      .mockResolvedValue({ status: NexusSocialGraphStatus.NETWORKED });

    const result = await UserApplication.getSocialGraphStatus({ userId });

    expect(result).toEqual({ status: NexusSocialGraphStatus.NETWORKED });
    expect(readSpy).toHaveBeenCalledWith({ userId });
  });

  it('should return null when the tier is unknown locally', async () => {
    vi.spyOn(LocalUserService, 'readSocialGraphStatus').mockResolvedValue(null);

    const result = await UserApplication.getSocialGraphStatus({ userId });

    expect(result).toBeNull();
  });
});

describe('UserApplication session replacement', () => {
  it('starts a separate fetch after re-login and rejects the old response without deleting the new in-flight task', async () => {
    vi.spyOn(LocalTagCacheService, 'captureRevisions').mockResolvedValue(new Map());
    vi.spyOn(LocalUserService, 'readDetails').mockResolvedValue(null);
    const persist = vi.spyOn(LocalStreamUsersService, 'persistUsers').mockResolvedValue([]);
    const older = Promise.withResolvers<NexusUser[]>();
    const newer = Promise.withResolvers<NexusUser[]>();
    const fetch = vi
      .spyOn(NexusUserStreamService, 'fetchByIds')
      .mockReturnValueOnce(older.promise)
      .mockReturnValueOnce(newer.promise);
    let oldSession = true;
    const first = UserApplication.fetch({ userId: 'target', viewerId: 'same-viewer', isCurrent: () => oldSession });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    oldSession = false;
    const second = UserApplication.fetch({ userId: 'target', viewerId: 'same-viewer', isCurrent: () => true });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    older.resolve([asOpaque<NexusUser>({ details: { id: 'target' } })]);
    await first;
    expect(persist).not.toHaveBeenCalled();
    const third = UserApplication.fetch({ userId: 'target', viewerId: 'same-viewer', isCurrent: () => true });
    newer.resolve([asOpaque<NexusUser>({ details: { id: 'target' } })]);
    await Promise.all([second, third]);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(persist).toHaveBeenCalledOnce();
  });
});
